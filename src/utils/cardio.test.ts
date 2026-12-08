import { describe, expect, it } from 'vitest';
import type { CardioPlan, CardioTarget, Exercise, WorkoutExercise, WorkoutSession, WorkoutSet } from '../types';
import { defaultExercises } from '../data/exercises';
import {
  buildCardioSession,
  CARDIO_METRICS,
  CARDIO_SESSION_NAME,
  CARDIO_SETTINGS,
  cardioPlannedOn,
  cardioSetFromTarget,
  cardioSettingsOf,
  cardioTotals,
  DEFAULT_CARDIO_PLAN,
  displayToKm,
  distanceUnit,
  effectiveCardioPlan,
  formatCardioSet,
  formatCardioTime,
  formatDistance,
  isCardioExercise,
  isCardioRow,
  isCardioSession,
  KM_PER_MILE,
  kmToDisplay,
  leanExercise,
  leanSession,
  liftingSessions,
  normalizeCardioPlan,
  speedUnit,
  validateCardioPlan,
  validCardioValue,
} from './cardio';

/** Every path holding `undefined` (Firestore rejects them; invariants #1/#10). */
function undefinedPaths(value: unknown, path = ''): string[] {
  if (value === undefined) return [path || '<root>'];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, item]) => undefinedPaths(item, path ? `${path}.${key}` : key));
}

const library = defaultExercises;
const byId = (id: string) => library.find((exercise) => exercise.id === id)!;
const target = (overrides: Partial<CardioTarget> = {}): CardioTarget => ({
  id: 't1', exerciseId: 'incline-treadmill-walk', minutes: 30, distanceKm: null, inclinePercent: 10, speedKmh: 5, level: null, ...overrides,
});
const plan = (overrides: Partial<CardioPlan> = {}): CardioPlan => ({
  enabled: true, days: [1, 3, 5], exercises: [target()], updatedAt: '2026-12-07T07:00:00.000Z', ...overrides,
});
const set = (overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({ id: 's', reps: 0, weight: 0, completed: true, ...overrides });
const row = (exerciseId: string, sets: WorkoutSet[], trackingType?: WorkoutExercise['trackingType']): WorkoutExercise => ({
  id: `row-${exerciseId}`, exerciseId, exercise: byId(exerciseId), sets, restSeconds: 0, ...(trackingType ? { trackingType } : {}),
});
const session = (exercises: WorkoutExercise[], overrides: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id: 'session', name: 'Session', date: '2026-12-07', startTime: '2026-12-07T07:00:00.000Z', exercises, completed: true, ...overrides,
});
const liftingId = library.find((exercise) => !exercise.category && exercise.variations?.length && exercise.instructions.length)!.id;

describe('cardio library and markers', () => {
  it('ships the eight cardio entries, each with library text that the cloud copy must drop', () => {
    const cardio = library.filter(isCardioExercise).map((exercise) => exercise.id);
    expect(cardio).toEqual(['incline-treadmill-walk', 'treadmill-run', 'outdoor-run', 'outdoor-walk', 'stationary-bike', 'stair-climber', 'rowing-machine', 'elliptical']);
    for (const id of cardio) expect(byId(id).instructions.length).toBeGreaterThan(0);
  });

  it('recognises cardio exercises, rows and sessions; missing kind means lifting', () => {
    expect(isCardioExercise(byId('elliptical'))).toBe(true);
    expect(isCardioExercise(byId(liftingId))).toBe(false);
    expect(isCardioExercise(null)).toBe(false);
    expect(isCardioExercise(undefined)).toBe(false);
    expect(isCardioRow(row('rowing-machine', []))).toBe(true);
    expect(isCardioRow(row(liftingId, []))).toBe(false);
    expect(isCardioSession({ kind: 'cardio' })).toBe(true);
    expect(isCardioSession({})).toBe(false);
    expect(isCardioSession(null)).toBe(false);
    const cardio = session([], { id: 'c', kind: 'cardio' });
    const lifting = session([], { id: 'l' });
    expect(liftingSessions([cardio, lifting])).toEqual([lifting]);
  });

  it('treats a never-configured plan as the default every-day incline walk', () => {
    expect(effectiveCardioPlan(null)).toBe(DEFAULT_CARDIO_PLAN);
    expect(effectiveCardioPlan(undefined)).toBe(DEFAULT_CARDIO_PLAN);
    const saved = plan();
    expect(effectiveCardioPlan(saved)).toBe(saved);
    expect(DEFAULT_CARDIO_PLAN.days).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(validateCardioPlan(DEFAULT_CARDIO_PLAN, library)).toBeNull();
    expect(undefinedPaths(DEFAULT_CARDIO_PLAN)).toEqual([]);
  });

  it('lists every metric and only the machine settings as carry-over fields', () => {
    expect(CARDIO_METRICS).toEqual(['distanceKm', 'inclinePercent', 'speedKmh', 'level', 'avgHeartRate', 'calories']);
    expect([...CARDIO_SETTINGS]).toEqual(['inclinePercent', 'speedKmh', 'level']);
  });
});

describe('cardio display formatting', () => {
  it('formats time as whole minutes or m:ss', () => {
    expect(formatCardioTime(0)).toBe('0 min');
    expect(formatCardioTime(59)).toBe('0:59 min');
    expect(formatCardioTime(61)).toBe('1:01 min');
    expect(formatCardioTime(30 * 60)).toBe('30 min');
    expect(formatCardioTime(30 * 60 + 30)).toBe('30:30 min');
    expect(formatCardioTime(90 * 60)).toBe('90 min');
    expect(formatCardioTime(59.6)).toBe('1 min');
    expect(formatCardioTime(-5)).toBe('0 min');
  });

  it('converts and formats distance and speed in km or miles', () => {
    expect(distanceUnit('metric')).toBe('km');
    expect(distanceUnit('imperial')).toBe('mi');
    expect(speedUnit('metric')).toBe('km/h');
    expect(speedUnit('imperial')).toBe('mph');
    expect(formatDistance(5, 'metric')).toBe('5 km');
    expect(formatDistance(3.456, 'metric')).toBe('3.46 km');
    expect(formatDistance(KM_PER_MILE, 'imperial')).toBe('1 mi');
    expect(formatDistance(10, 'imperial')).toBe('6.21 mi');
    expect(kmToDisplay(3.2, 'metric')).toBe(3.2);
    expect(displayToKm(3.2, 'metric')).toBe(3.2);
    expect(displayToKm(1, 'imperial')).toBeCloseTo(1.609344, 10);
    for (const km of [0, 1, 3.2, 21.0975, 42.195]) {
      expect(displayToKm(kmToDisplay(km, 'imperial'), 'imperial')).toBeCloseTo(km, 10);
      expect(kmToDisplay(displayToKm(km, 'imperial'), 'imperial')).toBeCloseTo(km, 10);
    }
  });

  it('formats a set with only the values that were recorded', () => {
    const full = set({ durationSeconds: 1800, distanceKm: 3.2, inclinePercent: 10, speedKmh: 5.5, level: 8, avgHeartRate: 142, calories: 310 });
    expect(formatCardioSet(full, 'metric')).toBe('30 min · 3.2 km · 10% incline · 5.5 km/h · Level 8 · 142 bpm · 310 kcal');
    expect(formatCardioSet(full, 'imperial')).toBe('30 min · 1.99 mi · 10% incline · 3.4 mph · Level 8 · 142 bpm · 310 kcal');
    expect(formatCardioSet(set({ durationSeconds: 1830 }), 'metric')).toBe('30:30 min');
    // Cleared (null) metrics are not shown; a missing time reads as 0 min.
    expect(formatCardioSet(set({ durationSeconds: 1200, distanceKm: null, inclinePercent: null, speedKmh: null, level: null, avgHeartRate: null, calories: null }), 'metric')).toBe('20 min');
    expect(formatCardioSet(set({ level: 4 }), 'metric')).toBe('0 min · Level 4');
    expect(formatCardioSet(set({ durationSeconds: 600, distanceKm: 0 }), 'metric')).toBe('10 min · 0 km');
  });
});

describe('cardio validation', () => {
  it('accepts values inside the inclusive bounds and null for optional metrics', () => {
    expect(validCardioValue('minutes', 1)).toBe(true);
    expect(validCardioValue('minutes', 600)).toBe(true);
    expect(validCardioValue('minutes', 22.5)).toBe(true);
    expect(validCardioValue('distanceKm', 0)).toBe(true);
    expect(validCardioValue('distanceKm', 500)).toBe(true);
    expect(validCardioValue('inclinePercent', -10)).toBe(true);
    expect(validCardioValue('inclinePercent', 40)).toBe(true);
    expect(validCardioValue('speedKmh', 50)).toBe(true);
    expect(validCardioValue('level', 100)).toBe(true);
    expect(validCardioValue('avgHeartRate', 30)).toBe(true);
    expect(validCardioValue('avgHeartRate', 240)).toBe(true);
    expect(validCardioValue('calories', 0)).toBe(true);
    expect(validCardioValue('calories', 10000)).toBe(true);
    for (const field of CARDIO_METRICS) expect(validCardioValue(field, null)).toBe(true);
  });

  it('rejects out-of-range, fractional whole-number metrics, non-numbers and a null time', () => {
    expect(validCardioValue('minutes', null)).toBe(false);
    expect(validCardioValue('minutes', 0)).toBe(false);
    expect(validCardioValue('minutes', 601)).toBe(false);
    expect(validCardioValue('distanceKm', -0.1)).toBe(false);
    expect(validCardioValue('distanceKm', 500.1)).toBe(false);
    expect(validCardioValue('inclinePercent', -10.5)).toBe(false);
    expect(validCardioValue('inclinePercent', 41)).toBe(false);
    expect(validCardioValue('speedKmh', 51)).toBe(false);
    expect(validCardioValue('level', 101)).toBe(false);
    expect(validCardioValue('avgHeartRate', 29)).toBe(false);
    expect(validCardioValue('avgHeartRate', 241)).toBe(false);
    expect(validCardioValue('avgHeartRate', 142.5)).toBe(false);
    expect(validCardioValue('calories', 310.5)).toBe(false);
    expect(validCardioValue('calories', -1)).toBe(false);
    for (const bad of [NaN, Infinity, -Infinity, '5', undefined, {}, true]) {
      for (const field of [...CARDIO_METRICS, 'minutes' as const]) expect(validCardioValue(field, bad)).toBe(false);
    }
  });

  it('reports the first problem in a plan, or null for a plan that can be saved', () => {
    expect(validateCardioPlan(plan(), library)).toBeNull();
    expect(validateCardioPlan(plan({ enabled: false, days: [], exercises: [] }), library)).toBeNull();
    expect(validateCardioPlan(plan({ exercises: [target({ distanceKm: 3, inclinePercent: -2, speedKmh: 12, level: 5 })] }), library)).toBeNull();
    for (const days of [[7], [-1], [1.5], [1, 1], [0, 3, 3]]) {
      expect(validateCardioPlan(plan({ days }), library)).toMatch(/valid days/);
    }
    expect(validateCardioPlan(plan({ enabled: 'yes' as unknown as boolean }), library)).toMatch(/morning cardio is on/);
    expect(validateCardioPlan(plan({ exercises: [target({ exerciseId: 'not-in-library' })] }), library)).toMatch(/library/);
    expect(validateCardioPlan(plan({ exercises: [target({ minutes: 0 })] }), library)).toMatch(/1–600 minutes/);
    expect(validateCardioPlan(plan({ exercises: [target({ minutes: 601 })] }), library)).toMatch(/1–600 minutes/);
    expect(validateCardioPlan(plan({ exercises: [target({ minutes: NaN })] }), library)).toMatch(/1–600 minutes/);
    expect(validateCardioPlan(plan({ exercises: [target({ distanceKm: NaN })] }), library)).toMatch(/distance/);
    expect(validateCardioPlan(plan({ exercises: [target({ inclinePercent: 45 })] }), library)).toMatch(/incline/);
    expect(validateCardioPlan(plan({ exercises: [target({ speedKmh: undefined as unknown as null })] }), library)).toMatch(/speed/);
    expect(validateCardioPlan(plan({ exercises: Array.from({ length: 11 }, (_, i) => target({ id: `t${i}` })) }), library)).toMatch(/up to 10/);
  });
});

describe('normalizeCardioPlan (cloud data)', () => {
  it('turns garbage into null', () => {
    for (const raw of [null, undefined, 'plan', 42, true, [], {}, { days: [1] }, { exercises: [] }, { days: 'mon', exercises: [] }, { days: [1], exercises: {} }]) {
      expect(normalizeCardioPlan(raw)).toBeNull();
    }
  });

  it('keeps a well-formed plan unchanged', () => {
    const saved = plan({ enabled: false, exercises: [target(), target({ id: 't2', exerciseId: 'stationary-bike', minutes: 20, distanceKm: 8, inclinePercent: null, speedKmh: null, level: 7 })] });
    expect(normalizeCardioPlan(saved)).toEqual(saved);
    expect(validateCardioPlan(normalizeCardioPlan(saved)!, library)).toBeNull();
  });

  it('drops invalid days and targets, nulls invalid metrics, and never emits undefined', () => {
    const normalized = normalizeCardioPlan({
      days: [1, 7, -1, 2.5, '3', 3],
      exercises: [
        target(),
        { exerciseId: 'elliptical', minutes: 0 },
        { exerciseId: 'elliptical', minutes: 601 },
        { minutes: 30 },
        null,
        5,
        { exerciseId: 'elliptical', minutes: 20, distanceKm: NaN, inclinePercent: 99, speedKmh: '5', level: 5 },
      ],
    });
    expect(normalized).not.toBeNull();
    expect(normalized!.enabled).toBe(true);
    expect(normalized!.days).toEqual([1, 3]);
    expect(normalized!.updatedAt).toBe('1970-01-01T00:00:00.000Z');
    expect(normalized!.exercises).toHaveLength(2);
    expect(normalized!.exercises[0]).toEqual(target());
    expect(normalized!.exercises[1]).toEqual({
      id: expect.any(String), exerciseId: 'elliptical', minutes: 20, distanceKm: null, inclinePercent: null, speedKmh: null, level: 5,
    });
    expect(undefinedPaths(normalized)).toEqual([]);
    expect(validateCardioPlan(normalized!, library)).toBeNull();
  });
});

describe('cardioPlannedOn', () => {
  // 2026-12-06 is a Sunday, 2026-12-07 a Monday, 2026-12-12 a Saturday.
  it('maps date stamps to 0=Sun..6=Sat weekdays', () => {
    expect(cardioPlannedOn(plan({ days: [1] }), '2026-12-07')).toBe(true);
    expect(cardioPlannedOn(plan({ days: [1] }), '2026-12-06')).toBe(false);
    expect(cardioPlannedOn(plan({ days: [1] }), '2026-12-08')).toBe(false);
    expect(cardioPlannedOn(plan({ days: [0] }), '2026-12-06')).toBe(true);
    expect(cardioPlannedOn(plan({ days: [6] }), '2026-12-12')).toBe(true);
    expect(cardioPlannedOn(plan({ days: [] }), '2026-12-07')).toBe(false);
  });

  it('uses the every-day default when never configured, and is off when disabled or empty', () => {
    expect(cardioPlannedOn(null, '2026-12-07')).toBe(true);
    expect(cardioPlannedOn(undefined, '2026-12-12')).toBe(true);
    expect(cardioPlannedOn(plan({ days: [1], enabled: false }), '2026-12-07')).toBe(false);
    expect(cardioPlannedOn(plan({ days: [1], exercises: [] }), '2026-12-07')).toBe(false);
    expect(cardioPlannedOn(plan({ days: [1] }), 'not-a-date')).toBe(false);
  });
});

describe('building cardio sessions', () => {
  it('copies only real machine settings', () => {
    expect(cardioSettingsOf({ inclinePercent: 10, speedKmh: null, level: NaN, distanceKm: 3, avgHeartRate: 140, calories: 200 })).toEqual({ inclinePercent: 10 });
    expect(cardioSettingsOf(target({ inclinePercent: 0, speedKmh: 6, level: 3 }))).toEqual({ inclinePercent: 0, speedKmh: 6, level: 3 });
    expect(cardioSettingsOf({})).toEqual({});
  });

  it('turns a target into one unticked timed set', () => {
    const fromTarget = cardioSetFromTarget(target({ minutes: 12.5, distanceKm: 2 }));
    expect(fromTarget).toEqual({ id: expect.any(String), reps: 0, weight: 0, durationSeconds: 750, distanceKm: 2, inclinePercent: 10, speedKmh: 5, completed: false });
    expect(cardioSetFromTarget({ minutes: 30 })).toEqual({ id: expect.any(String), reps: 0, weight: 0, durationSeconds: 1800, completed: false });
    expect(cardioSetFromTarget({ minutes: 30 }).id).not.toBe(cardioSetFromTarget({ minutes: 30 }).id);
  });

  it('builds an unstarted cardio session with no plan origin and skips unknown exercises', () => {
    const now = '2026-12-07T06:30:00.000Z';
    const built = buildCardioSession(plan({ exercises: [
      target(),
      target({ id: 't-unknown', exerciseId: 'removed-machine' }),
      target({ id: 't-bike', exerciseId: 'stationary-bike', minutes: 15, distanceKm: 6, inclinePercent: null, speedKmh: null, level: 7 }),
    ] }), library, '2026-12-06', now);

    expect(built).toMatchObject({ name: CARDIO_SESSION_NAME, date: '2026-12-06', startTime: now, completed: false, kind: 'cardio' });
    expect(built.id).toEqual(expect.any(String));
    for (const key of ['origin', 'routineId', 'endTime', 'notes']) expect(key in built).toBe(false);
    expect(built.exercises.map((item) => item.exerciseId)).toEqual(['incline-treadmill-walk', 'stationary-bike']);

    const [walk, bike] = built.exercises;
    expect(walk).toMatchObject({ trackingType: 'duration', restSeconds: 0, routineTarget: { prescription: '30 min', sets: 1 } });
    expect(walk.exercise).toBe(byId('incline-treadmill-walk'));
    expect(walk.sets).toEqual([{ id: expect.any(String), reps: 0, weight: 0, durationSeconds: 1800, inclinePercent: 10, speedKmh: 5, completed: false }]);
    expect(bike).toMatchObject({ trackingType: 'duration', restSeconds: 0, routineTarget: { prescription: '15 min' } });
    expect(bike.sets).toEqual([{ id: expect.any(String), reps: 0, weight: 0, durationSeconds: 900, distanceKm: 6, level: 7, completed: false }]);
    expect(new Set(built.exercises.map((item) => item.id)).size).toBe(2);

    expect(undefinedPaths(built)).toEqual([]);
    expect(JSON.parse(JSON.stringify(built))).toEqual(built);
  });

  it('builds an empty cardio session when no plan exercise is in the library', () => {
    const built = buildCardioSession(plan({ exercises: [target({ exerciseId: 'gone' })] }), library, '2026-12-07', '2026-12-07T07:00:00.000Z');
    expect(built.exercises).toEqual([]);
    expect(built.kind).toBe('cardio');
  });
});

describe('cardioTotals', () => {
  it('counts completed cardio work only, including cardio rows logged in a lifting session', () => {
    const lift = row(liftingId, [set({ reps: 5, weight: 100 })]);
    const sessions = [
      session([row('incline-treadmill-walk', [set({ durationSeconds: 1800, distanceKm: 3 }), set({ durationSeconds: 600, distanceKm: 1, completed: false })], 'duration')], { id: 'a', kind: 'cardio' }),
      session([lift, row('stationary-bike', [set({ durationSeconds: 900, distanceKm: null })], 'duration')], { id: 'b' }),
      session([lift], { id: 'c' }),
      session([row('elliptical', [set({ durationSeconds: 1200, completed: false })], 'duration')], { id: 'd', kind: 'cardio' }),
      session([row('rowing-machine', [set({ distanceKm: 2 })], 'duration')], { id: 'e', kind: 'cardio' }),
    ];
    expect(cardioTotals(sessions)).toEqual({ sessions: 3, seconds: 2700, distanceKm: 5 });
    expect(cardioTotals([])).toEqual({ sessions: 0, seconds: 0, distanceKm: 0 });
  });
});

describe('lean cloud projection', () => {
  it('strips the library text from an exercise and keeps what the app reads', () => {
    const full: Exercise = { ...byId(liftingId), imageUrl: 'https://example.test/a.png', videoUrl: 'https://example.test/a.mp4' };
    const lean = leanExercise(full);
    expect(lean).toEqual({ id: full.id, name: full.name, description: '', muscleGroups: full.muscleGroups, equipment: full.equipment, instructions: [], tips: [] });
    expect(Object.keys(lean).sort()).toEqual(['description', 'equipment', 'id', 'instructions', 'muscleGroups', 'name', 'tips']);
    expect('category' in lean).toBe(false);
    expect(full.instructions.length).toBeGreaterThan(0);

    const cardio = leanExercise(byId('incline-treadmill-walk'));
    expect(cardio).toEqual({ id: 'incline-treadmill-walk', name: 'Incline Treadmill Walk', description: '', muscleGroups: ['glutes', 'calves', 'hamstrings'], equipment: ['treadmill'], instructions: [], tips: [], category: 'cardio' });

    const legacy = leanExercise({ id: 'x', name: 'Old row' } as unknown as Exercise);
    expect(legacy).toEqual({ id: 'x', name: 'Old row', description: '', muscleGroups: [], equipment: [], instructions: [], tips: [] });
    for (const item of [lean, cardio, legacy]) expect(undefinedPaths(item)).toEqual([]);
  });

  it('projects each session once, keeps sets and leaves the stored session untouched', () => {
    const logged = session([
      row('incline-treadmill-walk', [set({ durationSeconds: 1800, distanceKm: 3, avgHeartRate: 140 })], 'duration'),
      row(liftingId, [set({ reps: 5, weight: 100 })]),
    ], { kind: 'cardio' });
    const lean = leanSession(logged);

    expect(leanSession(logged)).toBe(lean);
    expect(leanSession({ ...logged })).not.toBe(lean);
    expect(lean).not.toBe(logged);
    expect(lean).toMatchObject({ id: logged.id, kind: 'cardio', date: logged.date, completed: true });
    expect(lean.exercises[0].sets).toBe(logged.exercises[0].sets);
    expect(lean.exercises.map((item) => item.exercise.instructions)).toEqual([[], []]);
    expect(lean.exercises.map((item) => item.exercise.description)).toEqual(['', '']);
    expect(lean.exercises[0].exercise.category).toBe('cardio');
    expect(lean.exercises[1].exercise).not.toHaveProperty('variations');
    expect(logged.exercises[0].exercise).toBe(byId('incline-treadmill-walk'));
    expect(logged.exercises[1].exercise.instructions.length).toBeGreaterThan(0);
    expect(undefinedPaths(lean)).toEqual([]);
    for (const text of [...byId(liftingId).instructions, ...byId('incline-treadmill-walk').tips]) {
      expect(JSON.stringify(lean)).not.toContain(text);
    }
  });

  it('tolerates legacy rows and sessions without exercises', () => {
    const bare = { ...session([]), exercises: undefined } as unknown as WorkoutSession;
    expect(leanSession(bare).exercises).toEqual([]);
    const noExercise = { id: 'r', exerciseId: 'x', sets: [], restSeconds: 0 } as unknown as WorkoutExercise;
    expect(leanSession(session([noExercise])).exercises[0]).toBe(noExercise);
  });
});
