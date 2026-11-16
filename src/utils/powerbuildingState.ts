import type { BlockCustomizations, CustomBlockDay, WorkoutExercise, WorkoutSession } from '../types';
import type { TrainingPlan } from '../types/training';
import { defaultExercises } from '../data/exercises';
import { isPowerbuilding, replacePowerbuildingExercise, replacePowerbuildingReferences } from '../data/powerbuildingReplacements';
import { blockExerciseId, parseBlockNotes, formatBlockNotes } from './previousSession';

interface PowerbuildingState {
  trainingPlans?: TrainingPlan[];
  blockCustomizations?: BlockCustomizations;
  workoutSessions?: WorkoutSession[];
  currentSession?: WorkoutSession | null;
}

function mapChanged<T>(items: T[], update: (item: T) => T): T[] {
  const next = items.map(update);
  return next.some((item, index) => item !== items[index]) ? next : items;
}

function replaceDays(days: CustomBlockDay[]): CustomBlockDay[] {
  return mapChanged(days, (day) => {
    const exercises = mapChanged(day.exercises, replacePowerbuildingExercise);
    return exercises === day.exercises ? day : { ...day, exercises };
  });
}

function replaceUnloggedExercise(row: WorkoutExercise): WorkoutExercise {
  // Logged sets describe what was actually performed, never a new movement.
  if (row.sets.some((set) => set.completed)) return row;
  const name = replacePowerbuildingReferences(row.exercise.name);
  if (name === row.exercise.name) {
    const notes = row.notes ? replacePowerbuildingReferences(row.notes) : row.notes;
    return notes === row.notes ? row : { ...row, ...(notes !== undefined ? { notes } : {}) };
  }
  const exerciseId = blockExerciseId({ name }, defaultExercises);
  const exercise = defaultExercises.find((item) => item.id === exerciseId) ?? {
    id: exerciseId, name, description: '', muscleGroups: [], equipment: [], instructions: [], tips: [],
  };
  const prescription = parseBlockNotes(row.notes);
  const replaced = replacePowerbuildingExercise({
    name: row.exercise.name, sets: row.sets.length, repRange: row.routineTarget?.prescription ?? '',
    warmup: '0', rest: '', lastSetIntensity: 'N/A', rirS1: 'N/A', rirS2: 'N/A', note: prescription.note,
  });
  const notes = formatBlockNotes({ ...prescription, note: replaced.note ?? null });
  return { ...row, exerciseId, exercise, ...(notes ? { notes } : {}) };
}

/** Repair saved copies as well as templates. Keep calendar IDs, dates and logged history. */
export function replacePowerbuildingState<T extends PowerbuildingState>(state: T): T {
  let next = state;
  const completedIds = new Set((state.workoutSessions ?? [])
    .filter((session) => session.completed && session.exercises.some((row) => row.sets.some((set) => set.completed)))
    .map((session) => session.origin?.workoutId).filter(Boolean));
  if (state.trainingPlans) {
    const trainingPlans = mapChanged(state.trainingPlans, (plan) => {
      if (plan.archivedAt || !isPowerbuilding(plan.programId)) return plan;
      const workouts = mapChanged(plan.workouts, (workout) => {
        if (completedIds.has(workout.id)) return workout;
        const exercises = mapChanged(workout.exercises, replacePowerbuildingExercise);
        return exercises === workout.exercises ? workout : { ...workout, exercises };
      });
      return workouts === plan.workouts ? plan : { ...plan, workouts };
    });
    if (trainingPlans !== state.trainingPlans) next = { ...next, trainingPlans };
  }
  if (state.blockCustomizations) {
    const entries = Object.entries(state.blockCustomizations.weekOverrides).map(([key, days]) =>
      [key, /^powerbuilding(?:-v2)?-\d+-\d+$/.test(key) ? replaceDays(days) : days] as const);
    if (entries.some(([key, days]) => days !== state.blockCustomizations!.weekOverrides[key])) {
      next = { ...next, blockCustomizations: { ...state.blockCustomizations, weekOverrides: Object.fromEntries(entries) } };
    }
  }
  const session = state.currentSession;
  if (session && !session.completed && isPowerbuilding(session.origin?.programId)) {
    const exercises = mapChanged(session.exercises, replaceUnloggedExercise);
    if (exercises !== session.exercises) next = { ...next, currentSession: { ...session, exercises } };
  }
  return next;
}
