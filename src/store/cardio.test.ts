import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from './useStore';
import type { CardioPlan, CardioTarget, WorkoutSession, WorkoutSet } from '../types';
import type { BlockProgram } from '../data/minMaxProgram';
import { CARDIO_SESSION_NAME, cardioTotals, DEFAULT_CARDIO_PLAN } from '../utils/cardio';
import { completedScheduledSession, plannedWorkoutStatus, trainingDates } from '../utils/training';

/** Every path holding `undefined` (Firestore rejects them; invariants #1/#10). */
function undefinedPaths(value: unknown, path = ''): string[] {
  if (value === undefined) return [path || '<root>'];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, item]) => undefinedPaths(item, path ? `${path}.${key}` : key));
}

// Monday, Dec 7 2026, 07:00 local — the morning cardio slot.
const NOW = new Date(2026, 11, 7, 7, 0);
const TODAY = '2026-12-07';

const state = () => useStore.getState();
const row = (index = 0) => state().currentSession!.exercises[index];
const firstSet = (index = 0) => row(index).sets[0];
const exercise = (id: string) => state().getExercise(id)!;
const update = (updates: Partial<WorkoutSet>, index = 0, setIndex = 0) =>
  state().updateSet(row(index).id, row(index).sets[setIndex].id, updates);
const toggle = (index = 0, setIndex = 0) => state().toggleSetComplete(row(index).id, row(index).sets[setIndex].id);
const liftingExercise = () => state().exercises.find((item) => !item.category && item.instructions.length > 0)!;
type CloudPayload = { workoutSessions: WorkoutSession[]; currentSession: WorkoutSession | null; cardioPlan: CardioPlan | null };
const cloudPayload = () => state().getCloudSyncData() as CloudPayload;

/** Logs and finishes one cardio session from the plan. */
function logCardio(date?: string, updates?: Partial<WorkoutSet>) {
  expect(state().startCardioSession(date)).toBe(true);
  if (updates) update(updates);
  toggle();
  state().endWorkout();
  return state().workoutSessions[state().workoutSessions.length - 1];
}

/** Logs and finishes one lifting session with one ticked set. */
function logLift(name = 'Evening lift') {
  state().startWorkout(name);
  state().addExerciseToSession(liftingExercise());
  toggle();
  state().endWorkout();
  return state().workoutSessions[state().workoutSessions.length - 1];
}

const bikeTarget: CardioTarget = { id: 'bike', exerciseId: 'stationary-bike', minutes: 45, distanceKm: null, inclinePercent: null, speedKmh: null, level: 8 };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  useStore.getState().resetStore();
});
afterEach(() => vi.useRealTimers());

describe('startCardioSession', () => {
  it('starts today from the default plan when none is saved', () => {
    expect(state().cardioPlan).toBeNull();
    expect(state().startCardioSession()).toBe(true);
    const session = state().currentSession!;
    expect(session).toMatchObject({ kind: 'cardio', name: CARDIO_SESSION_NAME, date: TODAY, startTime: NOW.toISOString(), completed: false });
    for (const key of ['origin', 'routineId']) expect(key in session).toBe(false);
    expect(session.exercises).toHaveLength(1);
    expect(session.exercises[0]).toMatchObject({ exerciseId: 'incline-treadmill-walk', trackingType: 'duration', restSeconds: 0 });
    expect(session.exercises[0].sets).toEqual([{ id: expect.any(String), reps: 0, weight: 0, durationSeconds: 1800, inclinePercent: 10, speedKmh: 5, completed: false }]);
    expect(undefinedPaths(session)).toEqual([]);
  });

  it('uses the saved plan', () => {
    state().setCardioPlan({ enabled: true, days: [1], exercises: [bikeTarget] });
    expect(state().startCardioSession()).toBe(true);
    expect(row()).toMatchObject({ exerciseId: 'stationary-bike', trackingType: 'duration', restSeconds: 0 });
    expect(firstSet()).toMatchObject({ durationSeconds: 2700, level: 8 });
  });

  it('accepts an earlier date and rejects future or invalid dates', () => {
    for (const bad of ['2026-12-08', '2027-01-01', '2026-02-30', 'yesterday', '']) {
      expect(state().startCardioSession(bad)).toBe(false);
      expect(state().currentSession).toBeNull();
    }
    expect(state().startCardioSession('2026-12-01')).toBe(true);
    expect(state().currentSession?.date).toBe('2026-12-01');
  });

  it('returns false and changes nothing while any session is open', () => {
    state().startWorkout('Evening lift');
    const lifting = state().currentSession;
    expect(state().startCardioSession()).toBe(false);
    expect(state().currentSession).toBe(lifting);
    state().cancelWorkout();

    expect(state().startCardioSession()).toBe(true);
    const cardio = state().currentSession;
    expect(state().startCardioSession('2026-12-01')).toBe(false);
    expect(state().currentSession).toBe(cardio);
    // ...and the evening lift cannot replace an unfinished morning session.
    state().startWorkout('Evening lift');
    expect(state().currentSession).toBe(cardio);
  });
});

describe('setCurrentSessionDate', () => {
  it('re-dates an open cardio session to today or earlier only', () => {
    state().setCurrentSessionDate('2026-12-06'); // no session: no-op
    expect(state().currentSession).toBeNull();
    state().startCardioSession();
    state().setCurrentSessionDate('2026-12-06');
    expect(state().currentSession?.date).toBe('2026-12-06');
    for (const bad of ['2026-12-08', '2026-13-01', 'today']) {
      const before = state().currentSession;
      state().setCurrentSessionDate(bad);
      expect(state().currentSession).toBe(before);
    }
    const before = state().currentSession;
    state().setCurrentSessionDate('2026-12-06');
    expect(state().currentSession).toBe(before);
    state().setCurrentSessionDate(TODAY);
    expect(state().currentSession?.date).toBe(TODAY);
  });

  it('ignores a lifting session', () => {
    state().startWorkout('Evening lift');
    const lifting = state().currentSession;
    state().setCurrentSessionDate('2026-12-06');
    expect(state().currentSession).toBe(lifting);
    expect(state().currentSession?.date).toBe(TODAY);
  });
});

describe('finishing a cardio session', () => {
  it('saves it as cardio and never creates personal records', () => {
    expect(state().startCardioSession()).toBe(true);
    // A weighted vest still never turns timed cardio into a weight × reps PR.
    update({ weight: 20, reps: 1, distanceKm: 3.1, avgHeartRate: 138 });
    toggle();
    state().endWorkout();
    const saved = state().workoutSessions[0];
    expect(saved).toMatchObject({ kind: 'cardio', name: CARDIO_SESSION_NAME, completed: true, date: TODAY, endTime: NOW.toISOString() });
    expect(saved.exercises[0].sets[0]).toMatchObject({ completed: true, distanceKm: 3.1, avgHeartRate: 138, durationSeconds: 1800 });
    expect(state().personalRecords).toEqual([]);
    expect(state().newPRs).toEqual([]);
    expect(state().currentSession).toBeNull();
    expect(undefinedPaths(saved)).toEqual([]);
  });

  it('does not save a cardio session with nothing ticked', () => {
    state().startCardioSession();
    state().endWorkout();
    expect(state().workoutSessions).toEqual([]);
    expect(state().currentSession?.kind).toBe('cardio');
  });

  it('never completes the PowerBuilding plan workout scheduled for the same day', () => {
    const program: BlockProgram = {
      id: 'custom-cardio-test', name: 'Evening lifting', frequency: '1 day / week', programNotes: [], warmupProtocol: '',
      blocks: [{ blockNumber: 1, blockName: 'Strength', weeks: [{ weekNumber: 1, label: 'Week 1', days: [{ dayName: 'Leg Day', exercises: [
        { name: 'Back Squat', sets: 3, repRange: '5-8', rirS1: '2', rirS2: '1', rest: '90 sec', warmup: '2', lastSetIntensity: 'N/A' },
      ] }] }] }],
    };
    state().saveProgram(program);
    state().scheduleProgram(program.id, { startDate: TODAY, weekdays: [1] });
    const workout = state().trainingPlans[0].workouts[0];
    expect(workout.date).toBe(TODAY);

    state().startCardioSession();
    // Only one open session: the evening lift waits for the cardio to finish.
    expect(state().startScheduledWorkout(workout.id)).toBe(false);
    toggle();
    state().endWorkout();

    const sessions = state().workoutSessions;
    expect('origin' in sessions[0]).toBe(false);
    expect(completedScheduledSession(sessions, workout.id)).toBeUndefined();
    expect(plannedWorkoutStatus(workout, sessions, TODAY)).toBe('planned');
    expect(state().startScheduledWorkout(workout.id)).toBe(true);
    expect(state().currentSession?.origin?.workoutId).toBe(workout.id);
    expect(state().currentSession?.kind).toBeUndefined();
  });
});

describe('cardio rows in the logger', () => {
  it('adds a cardio exercise as one timed set with no rest, falling back to 30 minutes', () => {
    state().startWorkout('Evening lift');
    state().addExerciseToSession(exercise('stationary-bike'));
    expect(row()).toMatchObject({ exerciseId: 'stationary-bike', trackingType: 'duration', restSeconds: 0 });
    expect(row().sets).toEqual([{ id: expect.any(String), reps: 0, weight: 0, durationSeconds: 1800, completed: false }]);
    expect(undefinedPaths(state().currentSession)).toEqual([]);
  });

  it('starts a cardio exercise without history from its plan target', () => {
    state().setCardioPlan({ enabled: true, days: [1], exercises: [bikeTarget] });
    state().startWorkout('Evening lift');
    state().addExerciseToSession(exercise('stationary-bike'));
    expect(row().sets).toEqual([{ id: expect.any(String), reps: 0, weight: 0, durationSeconds: 2700, level: 8, completed: false }]);
    // The default plan target applies when no plan is saved.
    state().cancelWorkout();
    state().resetStore();
    state().startWorkout('Evening lift');
    state().addExerciseToSession(exercise('incline-treadmill-walk'));
    expect(firstSet()).toMatchObject({ durationSeconds: 1800, inclinePercent: 10, speedKmh: 5 });
  });

  it('carries last time\'s time and machine settings, not distance, heart rate, calories or comments', () => {
    logCardio('2026-12-06', { durationSeconds: 2400, distanceKm: 3, inclinePercent: 12, speedKmh: 5.5, level: 3, avgHeartRate: 140, calories: 300, notes: 'Hard', rir: 2 });
    state().startWorkout('Evening lift');
    state().addExerciseToSession(exercise('incline-treadmill-walk'));
    expect(row()).toMatchObject({ trackingType: 'duration', restSeconds: 0 });
    expect(row().sets).toEqual([{ id: expect.any(String), reps: 0, weight: 0, durationSeconds: 2400, inclinePercent: 12, speedKmh: 5.5, level: 3, completed: false }]);
    for (const key of ['distanceKm', 'avgHeartRate', 'calories', 'notes', 'rir']) expect(key in firstSet()).toBe(false);
  });

  it('adds ordinary exercises to a cardio session like lifting', () => {
    state().startCardioSession();
    state().addExerciseToSession(liftingExercise());
    expect(row(1)).toMatchObject({ restSeconds: 90 });
    expect(row(1).trackingType).toBeUndefined();
    expect(row(1).sets).toHaveLength(3);
    expect(row(1).sets[0]).toEqual({ id: expect.any(String), reps: 10, weight: 0, completed: false });
  });

  it('a new set on a cardio row carries the time and machine settings only', () => {
    state().startCardioSession();
    update({ durationSeconds: 1200, inclinePercent: 12, speedKmh: 6, level: 4, distanceKm: 2, avgHeartRate: 150, calories: 200, notes: 'Warm-up' });
    state().addSetToExercise(row().id);
    const added = row().sets[1];
    expect(added).toEqual({ id: expect.any(String), reps: 0, weight: 0, durationSeconds: 1200, inclinePercent: 12, speedKmh: 6, level: 4, completed: false });

    // A cleared setting is not carried forward.
    update({ inclinePercent: null }, 0, 1);
    state().addSetToExercise(row().id);
    expect(row().sets[2]).toEqual({ id: expect.any(String), reps: 0, weight: 0, durationSeconds: 1200, speedKmh: 6, level: 4, completed: false });
    expect(undefinedPaths(state().currentSession)).toEqual([]);
  });
});

describe('updateSet with cardio metrics', () => {
  beforeEach(() => { state().startCardioSession(); });

  it('stores valid values and clears with null', () => {
    update({ distanceKm: 3.2, inclinePercent: -5, speedKmh: 6.5, level: 0, avgHeartRate: 142, calories: 310 });
    expect(firstSet()).toMatchObject({ distanceKm: 3.2, inclinePercent: -5, speedKmh: 6.5, level: 0, avgHeartRate: 142, calories: 310 });
    update({ distanceKm: null, avgHeartRate: null });
    expect(firstSet().distanceKm).toBeNull();
    expect(firstSet().avgHeartRate).toBeNull();
    expect('distanceKm' in firstSet()).toBe(true);
    expect(firstSet().calories).toBe(310);
  });

  it('ignores the whole update when any cardio metric is invalid', () => {
    update({ distanceKm: 3 });
    for (const bad of [
      { avgHeartRate: 500 }, { avgHeartRate: 142.5 }, { avgHeartRate: 500, distanceKm: 2 }, { calories: -1 }, { calories: 12.5 },
      { inclinePercent: 41 }, { speedKmh: NaN }, { level: Infinity }, { distanceKm: -1 }, { distanceKm: '4' as unknown as number },
    ] as Partial<WorkoutSet>[]) {
      const before = state().currentSession;
      update(bad);
      expect(state().currentSession).toBe(before);
    }
    expect(firstSet().distanceKm).toBe(3);
    expect('avgHeartRate' in firstSet()).toBe(false);
  });

  it('never writes an undefined key', () => {
    update({ notes: undefined });
    expect('notes' in firstSet()).toBe(false);
    update({ notes: 'Felt easy', calories: undefined, distanceKm: undefined });
    expect(firstSet().notes).toBe('Felt easy');
    for (const key of ['calories', 'distanceKm']) expect(key in firstSet()).toBe(false);
    update({ notes: null });
    expect(firstSet().notes).toBeNull();
    expect(undefinedPaths(state().currentSession)).toEqual([]);
    expect(undefinedPaths(state().getCloudSyncData())).toEqual([]);
  });

  it('can only tick a timed set with time recorded', () => {
    update({ durationSeconds: 0 });
    toggle();
    expect(firstSet().completed).toBe(false);
    update({ durationSeconds: -60 });
    expect(firstSet().durationSeconds).toBe(0);
    update({ durationSeconds: 60 });
    toggle();
    expect(firstSet().completed).toBe(true);
    toggle();
    expect(firstSet().completed).toBe(false);
  });
});

describe('setCardioPlan', () => {
  const plan = { enabled: true, days: [5, 1, 3], exercises: [bikeTarget] };

  it('sorts days, copies targets and stamps updatedAt', () => {
    state().setCardioPlan(plan);
    const saved = state().cardioPlan!;
    expect(saved).toEqual({ enabled: true, days: [1, 3, 5], exercises: [bikeTarget], updatedAt: NOW.toISOString() });
    expect(saved.exercises[0]).not.toBe(bikeTarget);
    expect(plan.days).toEqual([5, 1, 3]);
    expect(undefinedPaths(saved)).toEqual([]);
  });

  it('saves a disabled or empty plan', () => {
    state().setCardioPlan({ enabled: false, days: [], exercises: [] });
    expect(state().cardioPlan).toMatchObject({ enabled: false, days: [], exercises: [] });
  });

  it('throws a user-facing message and keeps the previous plan when invalid', () => {
    state().setCardioPlan(plan);
    const saved = state().cardioPlan;
    const cases: [typeof plan, RegExp][] = [
      [{ ...plan, days: [7] }, /valid days/],
      [{ ...plan, days: [1, 1] }, /valid days/],
      [{ ...plan, exercises: [{ ...bikeTarget, exerciseId: 'unknown' }] }, /library/],
      [{ ...plan, exercises: [{ ...bikeTarget, minutes: 0 }] }, /1–600 minutes/],
      [{ ...plan, exercises: [{ ...bikeTarget, minutes: 601 }] }, /1–600 minutes/],
      [{ ...plan, exercises: [{ ...bikeTarget, distanceKm: NaN }] }, /distance/],
      [{ ...plan, exercises: [{ ...bikeTarget, level: undefined as unknown as null }] }, /level/],
    ];
    for (const [input, message] of cases) {
      expect(() => state().setCardioPlan(input)).toThrow(message);
      expect(state().cardioPlan).toBe(saved);
    }
  });
});

describe('cardio is not lifting', () => {
  it('weekly workout count excludes cardio', () => {
    logCardio();
    logCardio('2026-12-05');
    expect(state().getWeeklyWorkoutCount()).toBe(0);
    logLift();
    expect(state().getWeeklyWorkoutCount()).toBe(1);
    expect(cardioTotals(state().workoutSessions)).toEqual({ sessions: 2, seconds: 3600, distanceKm: 0 });
  });

  it('training dates exclude cardio-only days', () => {
    logCardio('2026-12-05');
    logCardio(TODAY);
    expect(trainingDates([], state().workoutSessions, TODAY).size).toBe(0);
    logLift();
    const dates = trainingDates([], state().workoutSessions, TODAY);
    expect(dates.has(TODAY)).toBe(true);
    expect(dates.has('2026-12-05')).toBe(false);
  });
});

describe('cloud sync of cardio', () => {
  const plan = { enabled: true, days: [1, 3], exercises: [bikeTarget] };

  it('ships lean sessions, the cardio plan, and no undefined values', () => {
    logCardio(undefined, { distanceKm: 3, avgHeartRate: 140 });
    state().startCardioSession();
    state().addExerciseToSession(liftingExercise());
    let payload = cloudPayload();
    expect(payload.cardioPlan).toBeNull();

    const loggedExercise = payload.workoutSessions[0].exercises[0].exercise;
    const walk = exercise('incline-treadmill-walk');
    expect(loggedExercise).toEqual({ id: walk.id, name: walk.name, description: '', muscleGroups: walk.muscleGroups, equipment: walk.equipment, instructions: [], tips: [], category: 'cardio' });
    expect(payload.workoutSessions[0]).toMatchObject({ kind: 'cardio', completed: true });
    expect(payload.workoutSessions[0].exercises[0].sets[0]).toMatchObject({ distanceKm: 3, avgHeartRate: 140, completed: true });
    expect(payload.currentSession!.exercises.map((item) => item.exercise.instructions)).toEqual([[], []]);
    expect(payload.currentSession!.exercises[1].exercise).not.toHaveProperty('variations');

    const json = JSON.stringify(payload);
    for (const text of [...walk.instructions, ...walk.tips, walk.description, ...liftingExercise().instructions]) expect(json).not.toContain(text);
    expect(undefinedPaths(payload)).toEqual([]);

    // The local store keeps the full library copy.
    expect(state().workoutSessions[0].exercises[0].exercise.instructions.length).toBeGreaterThan(0);
    expect(state().currentSession!.exercises[1].exercise.instructions.length).toBeGreaterThan(0);
    // Unchanged sessions are projected once.
    expect(cloudPayload().workoutSessions[0]).toBe(payload.workoutSessions[0]);

    state().setCardioPlan(plan);
    payload = cloudPayload();
    expect(payload.cardioPlan).toEqual(state().cardioPlan);
    expect(undefinedPaths(payload)).toEqual([]);
  });

  it('round-trips the plan and cardio sessions through the cloud payload', () => {
    state().setCardioPlan(plan);
    logCardio(undefined, { distanceKm: 8 });
    const payload = JSON.parse(JSON.stringify(state().getCloudSyncData()));
    state().resetStore();
    state().loadFromCloud(payload);
    expect(state().cardioPlan).toEqual({ ...plan, updatedAt: NOW.toISOString() });
    expect(state().workoutSessions[0]).toMatchObject({ kind: 'cardio', name: CARDIO_SESSION_NAME });
    expect(state().workoutSessions[0].exercises[0].sets[0].distanceKm).toBe(8);
    expect(state().getWeeklyWorkoutCount()).toBe(0);
  });

  it('loadFromCloud keeps the plan when missing, accepts null and drops garbage', () => {
    state().setCardioPlan(plan);
    const saved = state().cardioPlan;
    state().loadFromCloud({});
    expect(state().cardioPlan).toBe(saved);
    state().loadFromCloud({ cardioPlan: saved });
    expect(state().cardioPlan).toEqual(saved);
    state().loadFromCloud({ cardioPlan: null });
    expect(state().cardioPlan).toBeNull();
    state().setCardioPlan(plan);
    state().loadFromCloud({ cardioPlan: 'garbage' });
    expect(state().cardioPlan).toBeNull();
    state().loadFromCloud({ cardioPlan: { days: 'mon', exercises: [] } });
    expect(state().cardioPlan).toBeNull();
    state().loadFromCloud({ cardioPlan: { ...saved, exercises: [...saved!.exercises, { exerciseId: 'elliptical', minutes: 0 }, null] } });
    expect(state().cardioPlan).toEqual(saved);
  });

  it('resetStore clears the plan', () => {
    state().setCardioPlan(plan);
    state().resetStore();
    expect(state().cardioPlan).toBeNull();
    expect(cloudPayload().cardioPlan).toBeNull();
  });
});

describe('persist migration to v8', () => {
  it('adds cardioPlan: null to older saved state without touching sessions', () => {
    const options = useStore.persist.getOptions();
    expect(options.version).toBe(8);
    const migrate = options.migrate!;
    const sessions = [{ id: 's', name: 'Old lift', date: '2026-10-01', exercises: [], completed: true }];
    expect(migrate({ workoutSessions: sessions, liftMaxes: [] }, 7)).toEqual({ workoutSessions: sessions, liftMaxes: [], cardioPlan: null });
    expect(migrate({ workoutSessions: [], trainingPlans: [] }, 6)).toMatchObject({ cardioPlan: null, liftMaxes: [] });
    expect(DEFAULT_CARDIO_PLAN.exercises[0].exerciseId).toBe('incline-treadmill-walk');
  });
});

describe('cloud currentSession replaces, never merges, optional keys', () => {
  it('writes kind/origin/routineId/notes/endTime as explicit nulls when absent', () => {
    state().startWorkout('Evening lift');
    const payload = state().getCloudSyncData() as { currentSession: Record<string, unknown> };
    for (const key of ['kind', 'origin', 'routineId', 'notes', 'endTime']) expect(payload.currentSession[key]).toBeNull();
    state().cancelWorkout();
    state().startCardioSession();
    expect((state().getCloudSyncData() as { currentSession: Record<string, unknown> }).currentSession.kind).toBe('cardio');
  });

  it('a firestore-style deep merge of a cardio session over a lift keeps no stale origin', () => {
    const merge = (base: Record<string, unknown>, next: Record<string, unknown>) => ({ ...base, ...next });
    state().startWorkout('Lift with origin');
    const liftCloud = { ...(state().getCloudSyncData() as { currentSession: Record<string, unknown> }).currentSession, origin: { workoutId: 'planned-1' } };
    state().cancelWorkout();
    state().startCardioSession();
    const merged = merge(liftCloud, (state().getCloudSyncData() as { currentSession: Record<string, unknown> }).currentSession);
    expect(merged.origin).toBeNull();
    state().loadFromCloud({ currentSession: merged });
    expect(state().currentSession).not.toHaveProperty('origin');
    expect(state().currentSession!.kind).toBe('cardio');
  });

  it('loadFromCloud drops null optional keys so a lift is never read as cardio', () => {
    state().loadFromCloud({ currentSession: { id: 's', name: 'Lift', date: TODAY, exercises: [], completed: false, kind: null, origin: null, routineId: null, notes: null, endTime: null } });
    const loaded = state().currentSession!;
    for (const key of ['kind', 'origin', 'routineId', 'notes', 'endTime']) expect(loaded).not.toHaveProperty(key);
    // Round trip is stable: the same document is written back.
    expect((state().getCloudSyncData() as { currentSession: Record<string, unknown> }).currentSession).toMatchObject({ id: 's', kind: null, origin: null });
  });

  // A cached pre-cardio bundle writes its session without `kind`, so the merge keeps the cloud's 'cardio'.
  const oldBundleLift = (extra: Record<string, unknown>) => {
    state().startCardioSession();
    const cardioCloud = (state().getCloudSyncData() as { currentSession: Record<string, unknown> }).currentSession;
    state().cancelWorkout();
    return { ...cardioCloud, id: 'old-bundle', name: 'Full Body 1', startTime: '18:00', exercises: [], completed: false, ...extra };
  };

  it('a stale kind: cardio merged onto an old-bundle plan lift is read as lifting', () => {
    state().loadFromCloud({ currentSession: oldBundleLift({ origin: { programId: 'p', planId: 'plan', workoutId: 'w1', blockIndex: 0, weekIndex: 0, dayIndex: 0 } }) });
    expect(state().currentSession).not.toHaveProperty('kind');
    expect(state().currentSession!.origin?.workoutId).toBe('w1');
    // The next write sends an explicit null, which repairs the cloud copy.
    expect((state().getCloudSyncData() as { currentSession: Record<string, unknown> }).currentSession.kind).toBeNull();
  });

  it('a stale kind: cardio on an old-bundle routine or ad-hoc lift is dropped too', () => {
    state().loadFromCloud({ currentSession: oldBundleLift({ routineId: 'r1', name: CARDIO_SESSION_NAME }) }); // routine alone decides
    expect(state().currentSession).not.toHaveProperty('kind');
    state().resetStore();
    state().loadFromCloud({ currentSession: oldBundleLift({ name: 'Workout' }) });
    expect(state().currentSession).not.toHaveProperty('kind');
  });

  it('a genuine cloud cardio session stays cardio', () => {
    state().startCardioSession();
    const cloud = (state().getCloudSyncData() as { currentSession: Record<string, unknown> }).currentSession;
    state().resetStore();
    state().loadFromCloud({ currentSession: cloud });
    expect(state().currentSession!.kind).toBe('cardio');
    expect(state().currentSession!.name).toBe(CARDIO_SESSION_NAME);
  });
});

describe('cardio plan targets and totals', () => {
  it('a cardio exercise added from the library records the plan target', () => {
    state().setCardioPlan({ enabled: true, days: [1], exercises: [bikeTarget] });
    state().startWorkout('Freestyle');
    state().addExerciseToSession(exercise('stationary-bike'));
    expect(row().routineTarget).toEqual({ prescription: '45 min', sets: 1, reps: 0 });
  });

  it('only cardio library exercises can be saved in the plan', () => {
    expect(() => state().setCardioPlan({ enabled: true, days: [1], exercises: [{ ...bikeTarget, exerciseId: liftingExercise().id }] })).toThrow(/cardio exercise/);
  });

  it('a loaded plan with duplicate days can be saved again', () => {
    state().loadFromCloud({ cardioPlan: { enabled: true, days: [3, 1, 1], exercises: [bikeTarget], updatedAt: 'x' } });
    expect(state().cardioPlan!.days).toEqual([1, 3]);
    expect(() => state().setCardioPlan(state().cardioPlan!)).not.toThrow();
  });

  it('a cardio session with only core work still counts as a cardio session', () => {
    state().startCardioSession();
    state().removeExerciseFromSession(row().id);
    state().addExerciseToSession(liftingExercise());
    toggle();
    state().endWorkout();
    expect(cardioTotals(state().workoutSessions)).toEqual({ sessions: 1, seconds: 0, distanceKm: 0 });
  });
});

describe('cardio rows in programs and routines complete on minutes', () => {
  const blockRow = { sets: 1, rirS1: 'N/A', rirS2: 'N/A', rest: '1 min', warmup: '0', lastSetIntensity: 'N/A' };

  it('a program row that resolves to a cardio exercise is timed, so Done works', () => {
    for (const repRange of ['N/A', 'AMRAP']) {
      state().startWorkoutFromBlock('Conditioning', [{ ...blockRow, name: 'Stationary Bike', exerciseId: 'stationary-bike', repRange }]);
      expect(row()).toMatchObject({ exerciseId: 'stationary-bike', trackingType: 'duration' });
      expect(firstSet()).toMatchObject({ reps: 0, durationSeconds: 0 });
      toggle();
      expect(firstSet().completed).toBe(false); // nothing entered yet
      update({ durationSeconds: 20 * 60 });
      toggle();
      expect(firstSet().completed).toBe(true);
      state().cancelWorkout();
    }
  });

  it('a cardio row stored with reps tracking (e.g. from a routine) still completes on minutes', () => {
    state().startWorkout('Routine');
    state().addExerciseToSession(exercise('rowing-machine'));
    // Simulate a row created as reps-tracked: Done must follow the cardio logger, which has no reps field.
    useStore.setState((s) => ({ currentSession: { ...s.currentSession!, exercises: [{ ...row(), trackingType: 'reps', sets: [{ ...firstSet(), reps: 0, durationSeconds: 600 }] }] } }));
    toggle();
    expect(firstSet().completed).toBe(true);
  });
});
