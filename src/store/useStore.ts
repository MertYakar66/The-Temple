/**
 * useStore — workout/weight/PR/blocks Zustand store. The largest store
 * Persisted at `version: 8` under `workout-tracker-storage` (v8 adds `cardioPlan`).
 *
 * Cloud sync ships a LEAN projection: `getCloudSyncData()` strips the
 * static `exercises` array down to `{id, name}` (the full data is bundled
 * with the app — see `src/data/exercises.ts`). Don't reintroduce the full
 * payload to cloud (docs/DATA_POLICY.md §6).
 *
 * Adding a new persisted slice requires updating five places: the type,
 * `loadFromCloud`, `getCloudSyncData`, `resetStore`, and the equality
 * check in `AuthContext.startSync` (otherwise it won't sync OR will cause
 * write storms). See docs/DATA_POLICY.md §5.
 *
 * Tests: src/store/useStore.test.ts (Batch 1 null-emit invariants).
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import type {
  UserProfile,
  WorkoutSession,
  WorkoutExercise,
  WorkoutSet,
  Routine,
  RoutineExercise,
  PersonalRecord,
  LiftMaxEntry,
  MainLift,
  Exercise,
  WeightEntry,
  ExerciseGoal,
  BlockCustomizations,
  CustomBlockExercise,
  CustomBlockDay,
  CardioPlan,
} from '../types';
import { defaultExercises } from '../data/exercises';
import { defaultRoutines } from '../data/defaultRoutines';
import type { BlockExercise, BlockProgram } from '../data/minMaxProgram';
import type { TrainingPlan, ScheduleOptions, WorkoutOrigin } from '../types/training';
import { buildTrainingPlan, completedScheduledSession, parseRestSeconds, refreshPlanFromProgram, validDateStamp, validRepRange } from '../utils/training';
import type { PlanRefresh } from '../utils/training';
import {
  blockExerciseSlugId,
  completedSets,
  findBlockLibraryExercise,
  findPreviousExerciseSession,
  formatBlockNotes,
  prescriptionFromBlock,
} from '../utils/previousSession';
import { getBlockProgram, LEGACY_PROGRAM_ID } from '../data/blockPrograms';
import { getDateStamp, isDateStampInRange, parseDateStamp } from '../utils/date';
import { replacePowerbuildingState } from '../utils/powerbuildingState';
import { isPowerbuilding, replacePowerbuildingExercise } from '../data/powerbuildingReplacements';
import {
  buildCardioSession,
  CARDIO_METRICS,
  cardioRoutineTarget,
  cloudCurrentSession,
  currentSessionFromCloud,
  cardioSetFromTarget,
  cardioSettingsOf,
  effectiveCardioPlan,
  isCardioExercise,
  isCardioRow,
  isCardioSession,
  leanSession,
  normalizeCardioPlan,
  validateCardioPlan,
  validCardioValue,
} from '../utils/cardio';

// Legacy block-customization keys were `"${block}-${week}"` (no program id).
// The v3 migration namespaces them; any legacy-shaped key is remapped onto the
// original Min Max program. Applied in both `migrate` and `loadFromCloud`,
// since a cloud doc written before v3 may still hold legacy keys.
function normalizeBlockKeys(
  overrides: Record<string, CustomBlockDay[]>,
): Record<string, CustomBlockDay[]> {
  const out: Record<string, CustomBlockDay[]> = {};
  for (const [key, value] of Object.entries(overrides ?? {})) {
    out[/^\d+-\d+$/.test(key) ? `${LEGACY_PROGRAM_ID}-${key}` : key] = value;
  }
  return out;
}

function normalizeLoadedCustomizations(raw: unknown): BlockCustomizations | undefined {
  const bc = raw as BlockCustomizations | undefined;
  if (!bc) return undefined;
  return { ...bc, weekOverrides: normalizeBlockKeys(bc.weekOverrides) };
}

interface AppState {
  applyPowerbuildingReplacements: () => void;
  // User
  user: UserProfile | null;
  setUser: (user: UserProfile) => void;
  updateUser: (updates: Partial<UserProfile>) => void;
  completeOnboarding: () => void;

  // Exercises
  exercises: Exercise[];
  getExercise: (id: string) => Exercise | undefined;

  // Workout Sessions
  workoutSessions: WorkoutSession[];
  currentSession: WorkoutSession | null;
  startWorkout: (name: string, routineId?: string) => void;
  endWorkout: () => void;
  cancelWorkout: () => void;
  addExerciseToSession: (exercise: Exercise) => void;
  removeExerciseFromSession: (workoutExerciseId: string) => void;
  addSetToExercise: (workoutExerciseId: string) => void;
  updateSet: (workoutExerciseId: string, setId: string, updates: Partial<WorkoutSet>) => void;
  removeSet: (workoutExerciseId: string, setId: string) => void;
  toggleSetComplete: (workoutExerciseId: string, setId: string) => void;

  // Morning cardio (its own lane; never linked to a training plan)
  /** null = never configured; the UI then uses DEFAULT_CARDIO_PLAN. */
  cardioPlan: CardioPlan | null;
  /** Validates and saves the plan; throws with a user-facing message. */
  setCardioPlan: (plan: Omit<CardioPlan, 'updatedAt'>) => void;
  /** Starts a cardio session from the plan for today or an earlier date. False if a session is open. */
  startCardioSession: (date?: string) => boolean;
  /** Re-dates the open cardio session (today or earlier) — e.g. logging this morning's cardio tonight. */
  setCurrentSessionDate: (date: string) => void;

  // Routines
  routines: Routine[];
  addRoutine: (routine: Omit<Routine, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateRoutine: (id: string, updates: Partial<Routine>) => void;
  deleteRoutine: (id: string) => void;
  addExerciseToRoutine: (routineId: string, exercise: Omit<RoutineExercise, 'id'>) => void;
  removeExerciseFromRoutine: (routineId: string, exerciseId: string) => void;
  startWorkoutFromRoutine: (routineId: string) => void;
  startWorkoutFromBlock: (dayName: string, exercises: BlockExercise[] | CustomBlockExercise[], origin?: WorkoutOrigin) => void;
  customPrograms: BlockProgram[];
  trainingPlans: TrainingPlan[];
  saveProgram: (program: BlockProgram) => void;
  deleteProgram: (id: string) => void;
  scheduleProgram: (id: string, options: ScheduleOptions) => string;
  /** What refreshTrainingPlan would change — pure, writes nothing. */
  previewTrainingPlanRefresh: (planId: string) => PlanRefresh;
  /** Update upcoming, not-started workouts of the active plan from its program; never touches logged ones. */
  refreshTrainingPlan: (planId: string) => PlanRefresh;
  archiveTrainingPlan: (id: string) => void;
  rescheduleWorkout: (id: string, date: string, time?: string) => void;
  skipPlannedWorkout: (id: string, skipped: boolean) => void;
  startScheduledWorkout: (id: string) => boolean;
  startProgramWorkout: (id: string, block: number, week: number, day: number) => void;

  // Personal Records
  liftMaxes: LiftMaxEntry[];
  recordLiftMax: (lift: MainLift, weightKg: number | null) => void;
  personalRecords: PersonalRecord[];
  checkAndUpdatePR: (exerciseId: string, exerciseName: string, weight: number, reps: number, sessionId: string) => void;

  // History
  getWorkoutsByDate: (date: string) => WorkoutSession[];
  getWorkoutsInRange: (startDate: string, endDate: string) => WorkoutSession[];
  deleteWorkoutSession: (id: string) => void;

  // Stats
  getTotalWorkouts: () => number;
  getWeeklyWorkoutCount: () => number;
  getExerciseHistory: (exerciseId: string) => { date: string; maxWeight: number; totalVolume: number }[];

  // Body Weight Tracking
  weightEntries: WeightEntry[];
  addWeightEntry: (weight: number, notes?: string, date?: string) => void;
  updateWeightEntry: (id: string, updates: { weight?: number; date?: string; notes?: string | null }) => void;
  deleteWeightEntry: (id: string) => void;
  getLatestWeight: () => WeightEntry | null;
  getWeightHistory: (days?: number) => WeightEntry[];

  // New PR tracking
  newPRs: PersonalRecord[];
  clearNewPRs: () => void;

  // Exercise Goals
  exerciseGoals: ExerciseGoal[];
  setExerciseGoal: (goal: Omit<ExerciseGoal, 'createdAt' | 'updatedAt'>) => void;
  getExerciseGoal: (exerciseId: string) => ExerciseGoal | undefined;
  getLastWorkoutForExercise: (exerciseId: string, occurrence?: number) => WorkoutExercise | undefined;

  // Block Customizations
  blockCustomizations: BlockCustomizations;
  getBlockWeekDays: (programId: string, blockIdx: number, weekIdx: number) => CustomBlockDay[];
  addDayToWeek: (programId: string, blockIdx: number, weekIdx: number, afterDayIdx: number, day: CustomBlockDay) => void;
  removeDayFromWeek: (programId: string, blockIdx: number, weekIdx: number, dayIdx: number) => void;
  updateDayInWeek: (programId: string, blockIdx: number, weekIdx: number, dayIdx: number, updates: Partial<CustomBlockDay>) => void;
  addExerciseToDay: (programId: string, blockIdx: number, weekIdx: number, dayIdx: number, exercise: CustomBlockExercise) => void;
  removeExerciseFromDay: (programId: string, blockIdx: number, weekIdx: number, dayIdx: number, exerciseIdx: number) => void;
  updateExerciseInDay: (programId: string, blockIdx: number, weekIdx: number, dayIdx: number, exerciseIdx: number, updates: Partial<CustomBlockExercise>) => void;
  reorderExercisesInDay: (programId: string, blockIdx: number, weekIdx: number, dayIdx: number, fromIdx: number, toIdx: number) => void;
  resetWeekToDefault: (programId: string, blockIdx: number, weekIdx: number) => void;

  // Completed block workouts — manually ticked on the Blocks screen.
  // Each entry is a key `"${programId}-${blockIdx}-${weekIdx}-${dayName}"`.
  completedBlockDays: string[];
  toggleBlockDayDone: (programId: string, blockIdx: number, weekIdx: number, dayName: string) => void;

  // Cloud sync
  loadFromCloud: (data: Record<string, unknown>) => void;
  getCloudSyncData: () => Record<string, unknown>;

  // Reset store (for logout/user switch)
  resetStore: () => void;
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      // User
      user: null,
      setUser: (user) => set({ user }),
      updateUser: (updates) =>
        set((state) => ({
          user: state.user
            ? { ...state.user, ...updates, updatedAt: new Date().toISOString() }
            : null,
        })),
      completeOnboarding: () =>
        set((state) => ({
          user: state.user
            ? { ...state.user, onboardingCompleted: true, updatedAt: new Date().toISOString() }
            : null,
        })),

      // Exercises
      exercises: defaultExercises,
      getExercise: (id) => get().exercises.find((e) => e.id === id),

      // Workout Sessions
      workoutSessions: [],
      currentSession: null,

      startWorkout: (name, routineId) => {
        if (get().currentSession) return;
        const session: WorkoutSession = {
          id: uuidv4(),
          name,
          date: getDateStamp(),
          startTime: new Date().toISOString(),
          exercises: [],
          completed: false,
          ...(routineId ? { routineId } : {}),
        };

        // If starting from a routine, pre-populate exercises
        if (routineId) {
          const routine = get().routines.find((r) => r.id === routineId);
          if (routine) {
            const workoutExercises: WorkoutExercise[] = [];
            routine.exercises.forEach((re) => {
              const exercise = get().getExercise(re.exerciseId);
              if (exercise) {
                workoutExercises.push({
                  id: uuidv4(),
                  exerciseId: re.exerciseId,
                  exercise,
                  sets: Array.from({ length: re.targetSets }, () => ({
                    id: uuidv4(),
                    reps: re.targetReps,
                    weight: re.targetWeight || 0,
                    completed: false,
                  })),
                  restSeconds: re.restSeconds,
                  ...(re.notes ? { notes: re.notes } : {}),
                  routineTarget: {
                    sets: re.targetSets,
                    reps: re.targetReps,
                    ...(re.targetWeight != null ? { weight: re.targetWeight } : {}),
                  },
                });
              }
            });
            session.exercises = workoutExercises;
          }
        }

        set({ currentSession: session });
      },

      endWorkout: () => {
        const session = get().currentSession;
        if (!session) return;
        if (!session.exercises.some((exercise) => exercise.sets.some((set) => set.completed))) return;

        const completedSession: WorkoutSession = {
          ...session,
          endTime: new Date().toISOString(),
          completed: true,
        };

        // Check for PRs
        session.exercises.forEach((we) => {
          we.sets.forEach((s) => {
            // Timed and cardio work never becomes a weight × reps PR.
            if (s.completed && s.weight > 0 && s.durationSeconds === undefined && we.trackingType !== 'duration' && !isCardioRow(we)) {
              get().checkAndUpdatePR(
                we.exerciseId,
                we.exercise.name,
                s.weight,
                s.reps,
                session.id
              );
            }
          });
        });

        set((state) => ({
          workoutSessions: [...state.workoutSessions, completedSession],
          currentSession: null,
        }));
      },

      cancelWorkout: () => set({ currentSession: null }),

      addExerciseToSession: (exercise) => {
        set((state) => {
          if (!state.currentSession) return state;

          // Suggest the sets actually performed the last time this exercise was
          // done (completed sets of the latest completed session). Only reps,
          // weight and duration carry over — last time's RIR and set notes are
          // not today's and must not be saved as if they were entered now.
          const previous = findPreviousExerciseSession(state.workoutSessions, exercise.id);
          // Adding the exercise a second time today (e.g. back-off work) mirrors last time's second row.
          const occurrence = state.currentSession.exercises.filter((we) => we.exerciseId === exercise.id).length;
          const source = previous ? previous.instances[Math.min(occurrence, previous.instances.length - 1)] : undefined;
          const lastSets = source ? completedSets(source) : [];
          const cardio = isCardioExercise(exercise);
          // Cardio with no history starts from its plan target (or 30 min).
          const planTarget = cardio ? effectiveCardioPlan(state.cardioPlan).exercises.find((target) => target.exerciseId === exercise.id) : undefined;
          const suggestedSets: WorkoutSet[] = lastSets.length
            ? lastSets.map((s) => ({
                id: uuidv4(),
                reps: s.reps,
                weight: s.weight,
                ...(s.durationSeconds !== undefined ? { durationSeconds: s.durationSeconds } : {}),
                // Machine settings carry over; results (distance, HR, calories) are today's to enter.
                ...(cardio ? cardioSettingsOf(s) : {}),
                completed: false,
              }))
            : cardio
              ? [cardioSetFromTarget(planTarget ?? { minutes: 30 })]
              : Array.from({ length: 3 }, () => ({ id: uuidv4(), reps: 10, weight: 0, completed: false }));

          const workoutExercise: WorkoutExercise = {
            id: uuidv4(),
            exerciseId: exercise.id,
            exercise,
            // A timed hold last time is logged in seconds again; cardio is always timed.
            ...(cardio ? { trackingType: 'duration' as const } : lastSets.length && source?.trackingType ? { trackingType: source.trackingType } : {}),
            sets: suggestedSets,
            restSeconds: cardio ? 0 : 90,
            ...(planTarget ? { routineTarget: cardioRoutineTarget(planTarget) } : {}),
          };

          return {
            currentSession: {
              ...state.currentSession,
              exercises: [...state.currentSession.exercises, workoutExercise],
            },
          };
        });
      },

      removeExerciseFromSession: (workoutExerciseId) => {
        set((state) => {
          if (!state.currentSession) return state;
          return {
            currentSession: {
              ...state.currentSession,
              exercises: state.currentSession.exercises.filter(
                (e) => e.id !== workoutExerciseId
              ),
            },
          };
        });
      },

      addSetToExercise: (workoutExerciseId) => {
        set((state) => {
          if (!state.currentSession) return state;

          return {
            currentSession: {
              ...state.currentSession,
              exercises: state.currentSession.exercises.map((we) => {
                if (we.id !== workoutExerciseId) return we;

                const lastSet = we.sets[we.sets.length - 1];
                return {
                  ...we,
                  sets: [
                    ...we.sets,
                    {
                      id: uuidv4(),
                      reps: we.trackingType === 'duration' ? 0 : lastSet?.reps ?? 10,
                      ...(we.trackingType === 'duration' ? { durationSeconds: lastSet?.durationSeconds ?? 0 } : {}),
                      ...(isCardioRow(we) && lastSet ? cardioSettingsOf(lastSet) : {}),
                      weight: lastSet?.weight || 0,
                      completed: false,
                    },
                  ],
                };
              }),
            },
          };
        });
      },

      updateSet: (workoutExerciseId, setId, rawUpdates) => {
        // Firestore rejects undefined (invariants #1/#10): clearing a field must send null.
        const updates = Object.fromEntries(Object.entries(rawUpdates).filter(([, value]) => value !== undefined)) as Partial<WorkoutSet>;
        if (CARDIO_METRICS.some((field) => field in updates && !validCardioValue(field, updates[field]))) return;
        if (updates.durationSeconds !== undefined && (!Number.isFinite(updates.durationSeconds) || updates.durationSeconds < 0 || updates.durationSeconds > 36000)) return;
        if ((updates.weight !== undefined && (!Number.isFinite(updates.weight) || updates.weight < 0)) ||
          (updates.reps !== undefined && (!Number.isInteger(updates.reps) || updates.reps < 0)) ||
          // RIR in half steps: programs prescribe e.g. RIR 2.5 (RPE 7.5).
          (updates.rir !== undefined && updates.rir !== null && (!Number.isInteger(updates.rir * 2) || updates.rir < 0 || updates.rir > 10))) return;
        set((state) => {
          if (!state.currentSession) return state;

          return {
            currentSession: {
              ...state.currentSession,
              exercises: state.currentSession.exercises.map((we) => {
                if (we.id !== workoutExerciseId) return we;
                return {
                  ...we,
                  sets: we.sets.map((s) =>
                    s.id === setId ? { ...s, ...updates } : s
                  ),
                };
              }),
            },
          };
        });
      },

      removeSet: (workoutExerciseId, setId) => {
        set((state) => {
          if (!state.currentSession) return state;

          return {
            currentSession: {
              ...state.currentSession,
              exercises: state.currentSession.exercises.map((we) => {
                if (we.id !== workoutExerciseId) return we;
                return {
                  ...we,
                  sets: we.sets.filter((s) => s.id !== setId),
                };
              }),
            },
          };
        });
      },

      toggleSetComplete: (workoutExerciseId, setId) => {
        set((state) => {
          if (!state.currentSession) return state;

          return {
            currentSession: {
              ...state.currentSession,
              exercises: state.currentSession.exercises.map((we) => {
                if (we.id !== workoutExerciseId) return we;
                return {
                  ...we,
                  // Cardio rows are timed whatever their trackingType: the cardio logger has no reps field.
                  sets: we.sets.map((s) =>
                    s.id === setId && (s.completed || (((we.trackingType === 'duration' || isCardioRow(we)) ? (s.durationSeconds ?? 0) > 0 : s.reps > 0 && Number.isInteger(s.reps)) && Number.isFinite(s.weight) && s.weight >= 0)) ? { ...s, completed: !s.completed } : s
                  ),
                };
              }),
            },
          };
        });
      },

      // Morning cardio
      cardioPlan: null,

      setCardioPlan: (plan) => {
        const next: CardioPlan = { enabled: plan.enabled, days: [...plan.days].sort((a, b) => a - b), exercises: plan.exercises.map((target) => ({ ...target })), updatedAt: new Date().toISOString() };
        const error = validateCardioPlan(next, get().exercises);
        if (error) throw new Error(error);
        set({ cardioPlan: next });
      },

      startCardioSession: (date) => {
        if (get().currentSession) return false;
        const stamp = date ?? getDateStamp();
        if (!validDateStamp(stamp) || stamp > getDateStamp()) return false;
        set({ currentSession: buildCardioSession(effectiveCardioPlan(get().cardioPlan), get().exercises, stamp, new Date().toISOString()) });
        return true;
      },

      setCurrentSessionDate: (date) => {
        const session = get().currentSession;
        if (!session || !isCardioSession(session) || !validDateStamp(date) || date > getDateStamp() || session.date === date) return;
        set({ currentSession: { ...session, date } });
      },

      // Routines
      routines: defaultRoutines,

      addRoutine: (routineData) => {
        const routine: Routine = {
          ...routineData,
          id: uuidv4(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        set((state) => ({ routines: [...state.routines, routine] }));
      },

      updateRoutine: (id, updates) => {
        set((state) => ({
          routines: state.routines.map((r) =>
            r.id === id
              ? { ...r, ...updates, updatedAt: new Date().toISOString() }
              : r
          ),
        }));
      },

      deleteRoutine: (id) => {
        set((state) => ({
          routines: state.routines.filter((r) => r.id !== id),
        }));
      },

      addExerciseToRoutine: (routineId, exercise) => {
        set((state) => ({
          routines: state.routines.map((r) => {
            if (r.id !== routineId) return r;
            return {
              ...r,
              exercises: [
                ...r.exercises,
                { ...exercise, id: uuidv4() },
              ],
              updatedAt: new Date().toISOString(),
            };
          }),
        }));
      },

      removeExerciseFromRoutine: (routineId, exerciseId) => {
        set((state) => ({
          routines: state.routines.map((r) => {
            if (r.id !== routineId) return r;
            return {
              ...r,
              exercises: r.exercises.filter((e) => e.id !== exerciseId),
              updatedAt: new Date().toISOString(),
            };
          }),
        }));
      },

      startWorkoutFromRoutine: (routineId) => {
        const routine = get().routines.find((r) => r.id === routineId);
        if (routine) {
          get().startWorkout(routine.name, routineId);
        }
      },

      startWorkoutFromBlock: (dayName, blockExercises, origin) => {
        if (get().currentSession) return;
        const allExercises = get().exercises;

        // Parse rest string like "3-5 min" or "1-2 min" to seconds (use lower bound)
        const parseRest = parseRestSeconds;

        // Parse rep range like "6-8" to a number (use upper bound as target)
        const parseReps = (repRange: string): number => {
          if (repRange.includes('/')) return repRange.split('/').reduce((sum, part) => sum + Number(part), 0);
          const parts = repRange.split(/[-–]/);
          return parseInt(parts[parts.length - 1]) || 0;
        };

        const session: WorkoutSession = {
          id: uuidv4(),
          name: dayName,
          date: getDateStamp(),
          startTime: new Date().toISOString(),
          exercises: [],
          completed: false,
          ...(origin ? { origin } : {}),
        };

        const workoutExercises: WorkoutExercise[] = [];

        blockExercises.forEach((be) => {
          const matched = findBlockLibraryExercise(be, allExercises);
          const exercise: Exercise = matched || {
            id: blockExerciseSlugId(be.name),
            name: be.name,
            description: '',
            muscleGroups: [],
            equipment: [],
            instructions: [],
            tips: [],
          };

          // A program row that resolves to a cardio library entry is logged in minutes, never reps.
          const timed = (!!matched && isCardioExercise(matched)) || /^\d+\s*(s|sec|seconds)$/i.test(be.repRange.trim()) || (be.repRange === 'N/A' && /hang|hold|plank/i.test(be.name));
          const targetReps = timed ? 0 : parseReps(be.repRange);
          const restSeconds = parseRest(be.rest);

          // Build notes from block metadata ("RIR: x | Last set: y | note").
          // The previous-session panel parses this back, so keep the format.
          const notes = formatBlockNotes(prescriptionFromBlock(be));

          workoutExercises.push({
            id: uuidv4(),
            exerciseId: exercise.id,
            exercise,
            trackingType: timed ? 'duration' : 'reps',
            sets: Array.from({ length: be.sets }, () => ({
              id: uuidv4(),
              reps: targetReps,
              ...(timed ? { durationSeconds: parseInt(be.repRange) || 0 } : {}),
              weight: 0,
              completed: false,
            })),
            restSeconds,
            ...(notes ? { notes } : {}),
            routineTarget: {
              prescription: be.repRange,
              sets: be.sets,
              reps: targetReps,
            },
          });
        });

        session.exercises = workoutExercises;
        set({ currentSession: session });
      },

      customPrograms: [],
      trainingPlans: [],
      saveProgram: (program) => {
        if (!program.id.startsWith('custom-')) throw new Error('Make a copy to edit a built-in program.');
        if (!program.name.trim() || !program.blocks.length || program.blocks.some((block) => !block.weeks.length)) {
          throw new Error('Give your program a name and at least one week.');
        }
        const weeks = program.blocks.flatMap((block) => block.weeks);
        if (weeks.length > 52 || weeks.some((week) => week.days.length > 7)) throw new Error('Use up to 52 weeks and 7 days per week.');
        if (weeks.some((week) => week.days.some((day) => !day.dayName.trim() || day.exercises.some((exercise) =>
          !exercise.name.trim() || !Number.isInteger(exercise.sets) || exercise.sets < 1 || exercise.sets > 20 ||
          !validRepRange(exercise.repRange))))) {
          throw new Error('Name each day and exercise. Use 1–20 sets and a rep target or range (1–100), AMRAP, N/A, a hybrid such as 3/3, or a duration such as 30s.');
        }
        set((state) => ({
          customPrograms: [...state.customPrograms.filter((item) => item.id !== program.id), structuredClone(program)],
          blockCustomizations: { ...state.blockCustomizations, updatedAt: new Date().toISOString(),
            weekOverrides: Object.fromEntries(Object.entries(state.blockCustomizations.weekOverrides).filter(([key]) => !key.startsWith(`${program.id}-`))) },
        }));
      },
      deleteProgram: (id) => {
        if (get().trainingPlans.some((plan) => plan.programId === id && !plan.archivedAt)) {
          throw new Error('Stop the active schedule before deleting its program.');
        }
        set((state) => ({ customPrograms: state.customPrograms.filter((program) => program.id !== id) }));
      },
      scheduleProgram: (id, options) => {
        const program = get().customPrograms.find((item) => item.id === id) || getBlockProgram(id);
        if (!program) throw new Error('Program not found.');
        if (get().currentSession) throw new Error('Finish or cancel your current workout before changing the schedule.');
        const plan = buildTrainingPlan(program, options, (block, week) => get().getBlockWeekDays(id, block, week));
        const now = new Date().toISOString();
        set((state) => ({ trainingPlans: [...state.trainingPlans.map((item) => item.archivedAt ? item : { ...item, archivedAt: now }), plan] }));
        return plan.id;
      },

      previewTrainingPlanRefresh: (planId) => {
        const state = get();
        const plan = state.trainingPlans.find((item) => item.id === planId);
        if (!plan || plan.archivedAt) throw new Error('This schedule is no longer active.');
        // Built-in programs only: their weeks are only ever appended, so a plan's
        // block/week/day indexes keep pointing at the same program days. A custom
        // program can delete or reorder weeks, which would shift prescriptions
        // between weeks; those plans keep "schedule again to use edits".
        const program = getBlockProgram(plan.programId);
        if (!program) {
          return { plan, updated: [], skippedCustomized: [], skippedMismatch: [], appended: [], unplaced: [], appendBlocked: null };
        }
        return refreshPlanFromProgram(
          plan,
          program,
          (block, week) => state.getBlockWeekDays(plan.programId, block, week),
          (block, week) => !!state.blockCustomizations.weekOverrides[`${plan.programId}-${block}-${week}`],
          state.workoutSessions,
          state.currentSession?.origin?.workoutId ?? null,
          getDateStamp(),
        );
      },

      refreshTrainingPlan: (planId) => {
        if (get().currentSession) throw new Error('Finish or cancel your current workout before updating the schedule.');
        const result = get().previewTrainingPlanRefresh(planId);
        const before = get().trainingPlans.find((item) => item.id === planId);
        // One atomic replacement of this plan only; sessions and other plans are untouched.
        if (result.plan !== before) {
          set((state) => ({ trainingPlans: state.trainingPlans.map((item) => item.id === planId ? result.plan : item) }));
        }
        return result;
      },
      archiveTrainingPlan: (id) => {
        if (get().currentSession?.origin?.planId === id) throw new Error('Finish or cancel your current workout first.');
        set((state) => ({ trainingPlans: state.trainingPlans.map((plan) => plan.id === id ? { ...plan, archivedAt: new Date().toISOString() } : plan) }));
      },
      rescheduleWorkout: (id, date, time) => {
        if (!validDateStamp(date) || (time !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) throw new Error('Choose a valid date.');
        if (completedScheduledSession(get().workoutSessions, id) || get().currentSession?.origin?.workoutId === id) {
          throw new Error('A started or completed workout cannot be rescheduled.');
        }
        set((state) => ({ trainingPlans: state.trainingPlans.map((plan) => plan.archivedAt ? plan : {
          ...plan, workouts: plan.workouts.map((workout) => workout.id === id ? { ...workout, date, time: time ?? null, durationMinutes: time ? workout.durationMinutes : null, skipped: false } : workout),
        }) }));
      },
      skipPlannedWorkout: (id, skipped) => {
        if (completedScheduledSession(get().workoutSessions, id) || get().currentSession?.origin?.workoutId === id) {
          throw new Error('A started or completed workout cannot be skipped.');
        }
        set((state) => ({ trainingPlans: state.trainingPlans.map((plan) => plan.archivedAt ? plan : {
          ...plan, workouts: plan.workouts.map((workout) => workout.id === id ? { ...workout, skipped } : workout),
        }) }));
      },
      startScheduledWorkout: (id) => {
        if (get().currentSession) return false;
        const plan = get().trainingPlans.find((item) => !item.archivedAt && item.workouts.some((workout) => workout.id === id));
        const workout = plan?.workouts.find((item) => item.id === id);
        if (!plan || !workout || workout.skipped || completedScheduledSession(get().workoutSessions, id)) return false;
        get().startWorkoutFromBlock(workout.title, workout.exercises, {
          programId: plan.programId, blockIndex: workout.blockIndex, weekIndex: workout.weekIndex, dayIndex: workout.dayIndex,
          planId: plan.id, workoutId: workout.id,
        });
        return true;
      },
      startProgramWorkout: (id, block, week, day) => {
        const plan = get().trainingPlans.find((item) => !item.archivedAt && item.programId === id);
        const scheduled = plan?.workouts.find((item) => item.blockIndex === block && item.weekIndex === week && item.dayIndex === day);
        if (scheduled) { get().startScheduledWorkout(scheduled.id); return; }
        const source = get().getBlockWeekDays(id, block, week)[day];
        if (!source?.exercises.length) return;
        get().startWorkoutFromBlock(source.dayName, source.exercises, {
          programId: id, blockIndex: block, weekIndex: week, dayIndex: day, planId: null, workoutId: null,
        });
      },

      // Personal Records
      liftMaxes: [],
      recordLiftMax: (lift, weightKg) => {
        if (!['bench', 'squat', 'deadlift', 'ohp'].includes(lift)
          || (weightKg !== null && (!Number.isFinite(weightKg) || weightKg <= 0))) {
          throw new Error('Enter a positive weight or leave it blank to clear.');
        }
        set((state) => ({ liftMaxes: [...state.liftMaxes, {
          id: uuidv4(), lift, weightKg, date: getDateStamp(), recordedAt: new Date().toISOString(),
        }] }));
      },
      personalRecords: [],

      checkAndUpdatePR: (exerciseId, exerciseName, weight, reps, sessionId) => {
        set((state) => {
          const existingPR = state.personalRecords.find(
            (pr) => pr.exerciseId === exerciseId && pr.reps === reps
          );

          if (!existingPR || weight > existingPR.weight) {
            const newPR: PersonalRecord = {
              exerciseId,
              exerciseName,
              weight,
              reps,
              date: getDateStamp(),
              workoutSessionId: sessionId,
            };

            return {
              personalRecords: existingPR
                ? state.personalRecords.map((pr) =>
                  pr.exerciseId === exerciseId && pr.reps === reps
                    ? newPR
                    : pr
                )
                : [...state.personalRecords, newPR],
              // Track new PRs for celebration
              newPRs: [...state.newPRs, newPR],
            };
          }

          return state;
        });
      },

      // History
      getWorkoutsByDate: (date) => {
        return get().workoutSessions.filter((ws) => ws.date === date);
      },

      getWorkoutsInRange: (startDate, endDate) => {
        const start = parseDateStamp(startDate);
        const end = parseDateStamp(endDate);
        return get().workoutSessions.filter((ws) =>
          isDateStampInRange(ws.date, start, end)
        );
      },

      deleteWorkoutSession: (id) =>
        set((state) => ({
          workoutSessions: state.workoutSessions.filter((ws) => ws.id !== id),
        })),

      // Stats
      getTotalWorkouts: () => get().workoutSessions.length,

      getWeeklyWorkoutCount: () => {
        const now = new Date();
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        // Lifting sessions; cardio is reported separately (cardioTotals).
        return get().workoutSessions.filter((ws) =>
          !isCardioSession(ws) && isDateStampInRange(ws.date, weekAgo, now)
        ).length;
      },

      getExerciseHistory: (exerciseId) => {
        const sessions = get().workoutSessions;
        const history: { date: string; maxWeight: number; totalVolume: number }[] = [];

        sessions.forEach((session) => {
          const exercise = session.exercises.find(
            (e) => e.exerciseId === exerciseId
          );
          if (exercise) {
            let maxWeight = 0;
            let totalVolume = 0;

            exercise.sets.forEach((set) => {
              if (set.completed) {
                if (set.weight > maxWeight) maxWeight = set.weight;
                totalVolume += set.weight * set.reps;
              }
            });

            if (maxWeight > 0 || totalVolume > 0) {
              history.push({
                date: session.date,
                maxWeight,
                totalVolume,
              });
            }
          }
        });

        return history.sort(
          (a, b) => parseDateStamp(a.date).getTime() - parseDateStamp(b.date).getTime()
        );
      },

      // Body Weight Tracking
      weightEntries: [],

      addWeightEntry: (weight, notes, date) => {
        const entry: WeightEntry = {
          id: uuidv4(),
          date: date || getDateStamp(),
          weight,
          createdAt: new Date().toISOString(),
        };
        // Only add notes if provided (Firestore doesn't accept undefined)
        if (notes) {
          entry.notes = notes;
        }

        // Determine "is latest" before mutating the store, so back-filling
        // an older date never overwrites the user's current profile weight.
        const otherEntries = get().weightEntries.filter((e) => e.date !== entry.date);
        const isLatest = otherEntries.every(
          (e) => parseDateStamp(entry.date).getTime() >= parseDateStamp(e.date).getTime()
        );

        set((state) => {
          // Remove existing entry for the same date if exists
          const filtered = state.weightEntries.filter((e) => e.date !== entry.date);
          return {
            weightEntries: [...filtered, entry].sort(
              (a, b) => parseDateStamp(b.date).getTime() - parseDateStamp(a.date).getTime()
            ),
          };
        });

        if (isLatest) {
          const user = get().user;
          if (user) {
            get().updateUser({ weight });
          }
        }
      },

      updateWeightEntry: (id, updates) => {
        const previousLatest = get().getLatestWeight();
        set((state) => {
          const updated = state.weightEntries.map((e) => {
            if (e.id !== id) return e;
            return { ...e, ...updates };
          });
          // If date changed, remove any other entry with the same date
          if (updates.date) {
            const target = updated.find((e) => e.id === id);
            if (target) {
              const deduped = updated.filter((e) => e.id === id || e.date !== target.date);
              return {
                weightEntries: deduped.sort(
                  (a, b) => parseDateStamp(b.date).getTime() - parseDateStamp(a.date).getTime()
                ),
              };
            }
          }
          return {
            weightEntries: updated.sort(
              (a, b) => parseDateStamp(b.date).getTime() - parseDateStamp(a.date).getTime()
            ),
          };
        });
        const latest = get().getLatestWeight();
        if (latest && (latest.id !== previousLatest?.id || latest.weight !== previousLatest?.weight)) {
          get().updateUser({ weight: latest.weight });
        }
      },

      deleteWeightEntry: (id) => {
        const wasLatest = get().getLatestWeight()?.id === id;
        set((state) => ({
          weightEntries: state.weightEntries.filter((e) => e.id !== id),
        }));
        const latest = get().getLatestWeight();
        if (wasLatest && latest) get().updateUser({ weight: latest.weight });
      },

      getLatestWeight: () => {
        const entries = get().weightEntries;
        return entries.length > 0 ? entries[0] : null;
      },

      getWeightHistory: (days = 30) => {
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - days);
        return get().weightEntries.filter((e) =>
          parseDateStamp(e.date).getTime() >= cutoff.getTime()
        );
      },

      // New PR tracking for celebrations
      newPRs: [],

      clearNewPRs: () => {
        set({ newPRs: [] });
      },

      // Exercise Goals
      exerciseGoals: [],

      setExerciseGoal: (goalData) => {
        const now = new Date().toISOString();
        set((state) => {
          const existingIndex = state.exerciseGoals.findIndex(
            (g) => g.exerciseId === goalData.exerciseId
          );

          if (existingIndex >= 0) {
            // Update existing goal
            const updated = [...state.exerciseGoals];
            updated[existingIndex] = {
              ...goalData,
              createdAt: state.exerciseGoals[existingIndex].createdAt,
              updatedAt: now,
            };
            return { exerciseGoals: updated };
          }

          // Add new goal
          return {
            exerciseGoals: [
              ...state.exerciseGoals,
              { ...goalData, createdAt: now, updatedAt: now },
            ],
          };
        });
      },

      getExerciseGoal: (exerciseId) => {
        return get().exerciseGoals.find((g) => g.exerciseId === exerciseId);
      },

      getLastWorkoutForExercise: (exerciseId, occurrence = 1) => {
        const sessions = get().workoutSessions;
        // Go through sessions in reverse (most recent first).
        //
        // The same exercise can appear multiple times in one day with
        // different intensities (e.g. a heavy top-set Squat + a back-off
        // Squat) — they share the same exerciseId. `occurrence` (1-based)
        // selects WHICH instance to track, by its position among same-id
        // exercises within a day, so each card resolves its own history
        // instead of both collapsing onto the first match. Position is
        // stable across repeats of the same day, and computed at read time
        // so it works retroactively on existing sessions. occurrence = 1
        // reproduces the original behaviour for every non-duplicated
        // exercise and every other caller.
        for (let i = sessions.length - 1; i >= 0; i--) {
          const matches = sessions[i].exercises.filter(
            (e) => e.exerciseId === exerciseId
          );
          if (matches.length >= occurrence) {
            return matches[occurrence - 1];
          }
        }
        return undefined;
      },

      // Block Customizations
      blockCustomizations: { weekOverrides: {}, updatedAt: new Date().toISOString() },

      getBlockWeekDays: (programId, blockIdx, weekIdx) => {
        const key = `${programId}-${blockIdx}-${weekIdx}`;
        const overrides = get().blockCustomizations.weekOverrides[key];
        if (overrides) return isPowerbuilding(programId)
          ? overrides.map((day) => ({ ...day, exercises: day.exercises.map(replacePowerbuildingExercise) }))
          : overrides;
        // Fall back to the default program
        const program = get().customPrograms.find((item) => item.id === programId) || getBlockProgram(programId);
        const block = program?.blocks[blockIdx];
        if (!block) return [];
        const week = block.weeks[weekIdx];
        if (!week) return [];
        return week.days.map((d) => ({
          dayName: d.dayName,
          exercises: d.exercises.map((e) => ({ ...e })),
        }));
      },

      addDayToWeek: (programId, blockIdx, weekIdx, afterDayIdx, day) => {
        const days = [...get().getBlockWeekDays(programId, blockIdx, weekIdx)];
        days.splice(afterDayIdx + 1, 0, { ...day, isCustom: true });
        const key = `${programId}-${blockIdx}-${weekIdx}`;
        set((state) => ({
          blockCustomizations: {
            ...state.blockCustomizations,
            weekOverrides: { ...state.blockCustomizations.weekOverrides, [key]: days },
            updatedAt: new Date().toISOString(),
          },
        }));
      },

      removeDayFromWeek: (programId, blockIdx, weekIdx, dayIdx) => {
        const days = [...get().getBlockWeekDays(programId, blockIdx, weekIdx)];
        days.splice(dayIdx, 1);
        const key = `${programId}-${blockIdx}-${weekIdx}`;
        set((state) => ({
          blockCustomizations: {
            ...state.blockCustomizations,
            weekOverrides: { ...state.blockCustomizations.weekOverrides, [key]: days },
            updatedAt: new Date().toISOString(),
          },
        }));
      },

      updateDayInWeek: (programId, blockIdx, weekIdx, dayIdx, updates) => {
        const days = [...get().getBlockWeekDays(programId, blockIdx, weekIdx)];
        days[dayIdx] = { ...days[dayIdx], ...updates };
        const key = `${programId}-${blockIdx}-${weekIdx}`;
        set((state) => ({
          blockCustomizations: {
            ...state.blockCustomizations,
            weekOverrides: { ...state.blockCustomizations.weekOverrides, [key]: days },
            updatedAt: new Date().toISOString(),
          },
        }));
      },

      addExerciseToDay: (programId, blockIdx, weekIdx, dayIdx, exercise) => {
        const days = get().getBlockWeekDays(programId, blockIdx, weekIdx).map((d) => ({ ...d, exercises: [...d.exercises] }));
        days[dayIdx].exercises.push(exercise);
        const key = `${programId}-${blockIdx}-${weekIdx}`;
        set((state) => ({
          blockCustomizations: {
            ...state.blockCustomizations,
            weekOverrides: { ...state.blockCustomizations.weekOverrides, [key]: days },
            updatedAt: new Date().toISOString(),
          },
        }));
      },

      removeExerciseFromDay: (programId, blockIdx, weekIdx, dayIdx, exerciseIdx) => {
        const days = get().getBlockWeekDays(programId, blockIdx, weekIdx).map((d) => ({ ...d, exercises: [...d.exercises] }));
        days[dayIdx].exercises.splice(exerciseIdx, 1);
        const key = `${programId}-${blockIdx}-${weekIdx}`;
        set((state) => ({
          blockCustomizations: {
            ...state.blockCustomizations,
            weekOverrides: { ...state.blockCustomizations.weekOverrides, [key]: days },
            updatedAt: new Date().toISOString(),
          },
        }));
      },

      updateExerciseInDay: (programId, blockIdx, weekIdx, dayIdx, exerciseIdx, updates) => {
        const days = get().getBlockWeekDays(programId, blockIdx, weekIdx).map((d) => ({ ...d, exercises: [...d.exercises] }));
        days[dayIdx].exercises[exerciseIdx] = { ...days[dayIdx].exercises[exerciseIdx], ...updates };
        const key = `${programId}-${blockIdx}-${weekIdx}`;
        set((state) => ({
          blockCustomizations: {
            ...state.blockCustomizations,
            weekOverrides: { ...state.blockCustomizations.weekOverrides, [key]: days },
            updatedAt: new Date().toISOString(),
          },
        }));
      },

      reorderExercisesInDay: (programId, blockIdx, weekIdx, dayIdx, fromIdx, toIdx) => {
        const days = get().getBlockWeekDays(programId, blockIdx, weekIdx).map((d) => ({ ...d, exercises: [...d.exercises] }));
        const exercises = days[dayIdx].exercises;
        const [moved] = exercises.splice(fromIdx, 1);
        exercises.splice(toIdx, 0, moved);
        const key = `${programId}-${blockIdx}-${weekIdx}`;
        set((state) => ({
          blockCustomizations: {
            ...state.blockCustomizations,
            weekOverrides: { ...state.blockCustomizations.weekOverrides, [key]: days },
            updatedAt: new Date().toISOString(),
          },
        }));
      },

      resetWeekToDefault: (programId, blockIdx, weekIdx) => {
        const key = `${programId}-${blockIdx}-${weekIdx}`;
        set((state) => {
          const overrides = { ...state.blockCustomizations.weekOverrides };
          delete overrides[key];
          return {
            blockCustomizations: {
              weekOverrides: overrides,
              updatedAt: new Date().toISOString(),
            },
          };
        });
      },

      // Completed block workouts
      completedBlockDays: [],

      toggleBlockDayDone: (programId, blockIdx, weekIdx, dayName) => {
        const key = `${programId}-${blockIdx}-${weekIdx}-${dayName}`;
        set((state) => ({
          completedBlockDays: state.completedBlockDays.includes(key)
            ? state.completedBlockDays.filter((k) => k !== key)
            : [...state.completedBlockDays, key],
        }));
      },

      // Cloud sync
      // Called after the cloud hydration and sync subscription, so saved plans
      // receive the correction on other devices as well as in this browser.
      applyPowerbuildingReplacements: () => set((state) => replacePowerbuildingState(state)),
      loadFromCloud: (data) => {
        set({
          liftMaxes: (data.liftMaxes as LiftMaxEntry[]) ?? [],
          customPrograms: (data.customPrograms as BlockProgram[]) ?? [],
          trainingPlans: (data.trainingPlans as TrainingPlan[]) ?? [],
          user: (data.user as UserProfile) ?? get().user,
          workoutSessions: (data.workoutSessions as WorkoutSession[]) ?? get().workoutSessions,
          currentSession: currentSessionFromCloud(data.currentSession as WorkoutSession | null | undefined) ?? get().currentSession,
          routines: (data.routines as Routine[]) ?? get().routines,
          personalRecords: (data.personalRecords as PersonalRecord[]) ?? get().personalRecords,
          weightEntries: (data.weightEntries as WeightEntry[]) ?? get().weightEntries,
          exerciseGoals: (data.exerciseGoals as ExerciseGoal[]) ?? get().exerciseGoals,
          blockCustomizations: normalizeLoadedCustomizations(data.blockCustomizations) ?? get().blockCustomizations,
          completedBlockDays: (data.completedBlockDays as string[]) ?? get().completedBlockDays,
          cardioPlan: data.cardioPlan === undefined ? get().cardioPlan : normalizeCardioPlan(data.cardioPlan),
        });
      },

      getCloudSyncData: () => {
        const state = get();
        // `exercises` is static default data (120+ entries). `loadFromCloud`
        // never restores it — the app always uses the in-code defaults. The
        // only consumer in the cloud is the Siri function, which only reads
        // `id` and `name`. Ship a lean projection to cut sync payload size.
        const leanExercises = state.exercises.map((e) => ({ id: e.id, name: e.name }));
        return {
          user: state.user,
          customPrograms: state.customPrograms,
          trainingPlans: state.trainingPlans,
          // Lean exercise copies: the full text is bundled (see leanSession).
          workoutSessions: state.workoutSessions.map(leanSession),
          // Explicit nulls for optional keys: setDoc merge must not keep the previous session's kind/origin.
          currentSession: cloudCurrentSession(state.currentSession),
          routines: state.routines,
          exercises: leanExercises,
          personalRecords: state.personalRecords,
          liftMaxes: state.liftMaxes,
          weightEntries: state.weightEntries,
          exerciseGoals: state.exerciseGoals,
          blockCustomizations: state.blockCustomizations,
          completedBlockDays: state.completedBlockDays,
          cardioPlan: state.cardioPlan,
        };
      },

      // Reset store to initial state (for logout/user switch)
      resetStore: () => {
        set({
          customPrograms: [],
          trainingPlans: [],
          user: null,
          workoutSessions: [],
          currentSession: null,
          routines: defaultRoutines,
          exercises: defaultExercises,
          personalRecords: [],
          liftMaxes: [],
          weightEntries: [],
          exerciseGoals: [],
          newPRs: [],
          blockCustomizations: { weekOverrides: {}, updatedAt: new Date().toISOString() },
          completedBlockDays: [],
          cardioPlan: null,
        });
      },
    }),
    {
      name: 'workout-tracker-storage',
      version: 8,
      migrate: (persistedState: unknown, version: number) => {
        let state = persistedState as Partial<AppState>;
        if (version < 8) state = { ...state, cardioPlan: null };
        if (version < 7) state = { ...state, liftMaxes: [] };
        if (version < 5) state = { ...state, customPrograms: [], trainingPlans: [] };
        if (version < 6) state = { ...state, trainingPlans: (state.trainingPlans ?? []).map((plan) => ({ ...plan,
          workouts: plan.workouts.map((workout) => ({ ...workout, time: workout.time ?? null, durationMinutes: workout.durationMinutes ?? null })),
        })) };
        if (version < 2) {
          // v2: Ensure routines use English names with program grouping
          state = { ...state, routines: defaultRoutines };
        }
        if (version < 3 && state.blockCustomizations) {
          // v3: namespace block-customization keys by program id
          state = {
            ...state,
            blockCustomizations: {
              ...state.blockCustomizations,
              weekOverrides: normalizeBlockKeys(state.blockCustomizations.weekOverrides),
            },
          };
        }
        return state as AppState;
      },
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<AppState> | undefined;
        return replacePowerbuildingState({
          ...currentState,
          ...persisted,
          // Always use latest exercises from code
          exercises: currentState.exercises,
        });
      },
    }
  )
);
