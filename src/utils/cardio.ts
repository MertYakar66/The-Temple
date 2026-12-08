/**
 * Morning cardio: plan defaults, session building, validation, display
 * formatting and the lean cloud projection of logged sessions.
 *
 * Cardio is its own lane. A cardio session (`kind: 'cardio'`) never carries a
 * plan `origin`, so it can never complete a PowerBuilding workout, and its rows
 * reuse `trackingType: 'duration'` + `durationSeconds` for time so an older
 * app bundle can still read and tick them. Extra metrics are optional,
 * nullable `WorkoutSet` fields (null clears; never write undefined).
 */
import { v4 as uuidv4 } from 'uuid';
import type { CardioPlan, CardioTarget, Exercise, UnitSystem, WorkoutExercise, WorkoutSession, WorkoutSet } from '../types';
import { parseDateStamp } from './date';

export const CARDIO_SESSION_NAME = 'Morning cardio';
export const KM_PER_MILE = 1.609344;

export type CardioMetric = 'distanceKm' | 'inclinePercent' | 'speedKmh' | 'level' | 'avgHeartRate' | 'calories';
export const CARDIO_METRICS: CardioMetric[] = ['distanceKm', 'inclinePercent', 'speedKmh', 'level', 'avgHeartRate', 'calories'];
/** Machine settings carried to the next set / next time (results such as HR and calories are not). */
export const CARDIO_SETTINGS = ['inclinePercent', 'speedKmh', 'level'] as const;

/** Inclusive bounds; heart rate and calories are whole numbers. */
export const CARDIO_LIMITS: Record<CardioMetric | 'minutes', { min: number; max: number; integer?: boolean }> = {
  minutes: { min: 1, max: 600 },
  distanceKm: { min: 0, max: 500 },
  inclinePercent: { min: -10, max: 40 },
  speedKmh: { min: 0, max: 50 },
  level: { min: 0, max: 100 },
  avgHeartRate: { min: 30, max: 240, integer: true },
  calories: { min: 0, max: 10000, integer: true },
};

export const DEFAULT_CARDIO_PLAN: CardioPlan = {
  enabled: true,
  days: [0, 1, 2, 3, 4, 5, 6],
  exercises: [{ id: 'default-incline-walk', exerciseId: 'incline-treadmill-walk', minutes: 30, distanceKm: null, inclinePercent: 10, speedKmh: 5, level: null }],
  updatedAt: '1970-01-01T00:00:00.000Z',
};

export const isCardioExercise = (exercise?: Pick<Exercise, 'category'> | null) => exercise?.category === 'cardio';
export const isCardioRow = (row: Pick<WorkoutExercise, 'exercise'>) => isCardioExercise(row.exercise);
export const isCardioSession = (session?: Pick<WorkoutSession, 'kind'> | null) => session?.kind === 'cardio';
/** Lifting sessions only: workout counts, frequency, nutrition training days, iPhone writeback. */
export const liftingSessions = <T extends Pick<WorkoutSession, 'kind'>>(sessions: T[]) => sessions.filter((session) => !isCardioSession(session));

/** `null` (never configured) means the default plan: every day, 30 min incline walk. */
export const effectiveCardioPlan = (plan: CardioPlan | null | undefined): CardioPlan => plan ?? DEFAULT_CARDIO_PLAN;

/** Whether the plan schedules cardio on this date stamp. */
export const cardioPlannedOn = (plan: CardioPlan | null | undefined, date: string) => {
  const effective = effectiveCardioPlan(plan);
  return effective.enabled && effective.exercises.length > 0 && effective.days.includes(parseDateStamp(date).getDay());
};

export function validCardioValue(field: CardioMetric | 'minutes', value: unknown): boolean {
  if (value === null) return field !== 'minutes';
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  const limit = CARDIO_LIMITS[field];
  return value >= limit.min && value <= limit.max && (!limit.integer || Number.isInteger(value));
}

/** Error message for an invalid plan, or null when it can be saved. */
export function validateCardioPlan(plan: CardioPlan, library: Exercise[]): string | null {
  if (typeof plan.enabled !== 'boolean') return 'Choose whether morning cardio is on.';
  if (!Array.isArray(plan.days) || plan.days.some((day) => !Number.isInteger(day) || day < 0 || day > 6) || new Set(plan.days).size !== plan.days.length) {
    return 'Choose valid days.';
  }
  if (!Array.isArray(plan.exercises) || plan.exercises.length > 10) return 'Use up to 10 exercises.';
  for (const target of plan.exercises) {
    if (!library.some((exercise) => exercise.id === target.exerciseId && isCardioExercise(exercise))) return 'Choose a cardio exercise from the library.';
    if (!validCardioValue('minutes', target.minutes)) return 'Use 1–600 minutes for each exercise.';
    for (const field of ['distanceKm', 'inclinePercent', 'speedKmh', 'level'] as const) {
      if (!validCardioValue(field, target[field])) return 'Check the distance, incline, speed and level values.';
    }
  }
  return null;
}

/** Cloud data is not migrated by `persist`; keep only a well-formed plan. */
export function normalizeCardioPlan(raw: unknown): CardioPlan | null {
  const plan = raw as Partial<CardioPlan> | null | undefined;
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.days) || !Array.isArray(plan.exercises)) return null;
  return {
    enabled: plan.enabled !== false,
    // Same rules as validateCardioPlan, so a loaded plan can always be saved again.
    days: [...new Set(plan.days.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort((a, b) => a - b),
    exercises: plan.exercises.filter((target) => target && typeof target.exerciseId === 'string' && validCardioValue('minutes', target.minutes)).slice(0, 10).map((target) => ({
      id: typeof target.id === 'string' ? target.id : uuidv4(),
      exerciseId: target.exerciseId,
      minutes: target.minutes,
      distanceKm: validCardioValue('distanceKm', target.distanceKm ?? null) ? target.distanceKm ?? null : null,
      inclinePercent: validCardioValue('inclinePercent', target.inclinePercent ?? null) ? target.inclinePercent ?? null : null,
      speedKmh: validCardioValue('speedKmh', target.speedKmh ?? null) ? target.speedKmh ?? null : null,
      level: validCardioValue('level', target.level ?? null) ? target.level ?? null : null,
    })),
    updatedAt: typeof plan.updatedAt === 'string' ? plan.updatedAt : new Date(0).toISOString(),
  };
}

/** Keys with a real number only — Firestore rejects undefined, and absent reads as "not recorded". */
export function cardioSettingsOf(set: Partial<WorkoutSet> | CardioTarget): Partial<WorkoutSet> {
  const out: Partial<WorkoutSet> = {};
  for (const field of CARDIO_SETTINGS) {
    const value = set[field];
    if (typeof value === 'number' && Number.isFinite(value)) out[field] = value;
  }
  return out;
}

export function cardioSetFromTarget(target: Pick<CardioTarget, 'minutes'> & Partial<CardioTarget>): WorkoutSet {
  return {
    id: uuidv4(),
    reps: 0,
    weight: 0,
    durationSeconds: Math.round(target.minutes * 60),
    ...(typeof target.distanceKm === 'number' ? { distanceKm: target.distanceKm } : {}),
    ...cardioSettingsOf(target as CardioTarget),
    completed: false,
  };
}

/** The plan target as recorded on a logged row (compared by the "Last time" panel). */
export const cardioRoutineTarget = (target: Pick<CardioTarget, 'minutes'>) => ({ prescription: `${target.minutes} min`, sets: 1, reps: 0 });

export function cardioWorkoutExercise(exercise: Exercise, sets: WorkoutSet[], target?: CardioTarget): WorkoutExercise {
  return {
    id: uuidv4(),
    exerciseId: exercise.id,
    exercise,
    trackingType: 'duration',
    sets,
    restSeconds: 0,
    ...(target ? { routineTarget: cardioRoutineTarget(target) } : {}),
  };
}

/** A fresh, unstarted cardio session from the plan (unknown library ids are skipped). */
export function buildCardioSession(plan: CardioPlan, library: Exercise[], date: string, now: string): WorkoutSession {
  return {
    id: uuidv4(),
    name: CARDIO_SESSION_NAME,
    date,
    startTime: now,
    exercises: plan.exercises.flatMap((target) => {
      const exercise = library.find((item) => item.id === target.exerciseId);
      return exercise ? [cardioWorkoutExercise(exercise, [cardioSetFromTarget(target)], target)] : [];
    }),
    completed: false,
    kind: 'cardio',
  };
}

// ── Display ────────────────────────────────────────────────────────────────

export const distanceUnit = (unitSystem: UnitSystem) => unitSystem === 'imperial' ? 'mi' : 'km';
export const speedUnit = (unitSystem: UnitSystem) => unitSystem === 'imperial' ? 'mph' : 'km/h';
export const kmToDisplay = (km: number, unitSystem: UnitSystem) => unitSystem === 'imperial' ? km / KM_PER_MILE : km;
export const displayToKm = (value: number, unitSystem: UnitSystem) => unitSystem === 'imperial' ? value * KM_PER_MILE : value;
const round = (value: number, places = 1) => Math.round(value * 10 ** places) / 10 ** places;

export function formatCardioTime(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest ? `${minutes}:${String(rest).padStart(2, '0')} min` : `${minutes} min`;
}

export const formatDistance = (km: number, unitSystem: UnitSystem) => `${round(kmToDisplay(km, unitSystem), 2)} ${distanceUnit(unitSystem)}`;

/** "30 min · 3.2 km · 10% incline · 5.5 km/h · Level 8 · 142 bpm · 310 kcal" — only recorded values. */
export function formatCardioSet(set: WorkoutSet, unitSystem: UnitSystem): string {
  const parts = [formatCardioTime(set.durationSeconds ?? 0)];
  if (set.distanceKm != null) parts.push(formatDistance(set.distanceKm, unitSystem));
  if (set.inclinePercent != null) parts.push(`${round(set.inclinePercent)}% incline`);
  if (set.speedKmh != null) parts.push(`${round(kmToDisplay(set.speedKmh, unitSystem))} ${speedUnit(unitSystem)}`);
  if (set.level != null) parts.push(`Level ${round(set.level)}`);
  if (set.avgHeartRate != null) parts.push(`${set.avgHeartRate} bpm`);
  if (set.calories != null) parts.push(`${set.calories} kcal`);
  return parts.join(' · ');
}

/**
 * Completed cardio work in these sessions. A session counts when it is a
 * cardio session with any completed set (e.g. only core work) or has a
 * completed cardio row; time and distance come from cardio rows only.
 */
export function cardioTotals(sessions: WorkoutSession[]) {
  let seconds = 0;
  let distanceKm = 0;
  let count = 0;
  for (const session of sessions) {
    let any = false;
    for (const row of session.exercises) {
      const cardioRow = isCardioRow(row);
      for (const set of row.sets) {
        if (!set.completed) continue;
        if (cardioRow || isCardioSession(session)) any = true;
        if (!cardioRow) continue;
        seconds += set.durationSeconds ?? 0;
        distanceKm += set.distanceKm ?? 0;
      }
    }
    if (any) count++;
  }
  return { sessions: count, seconds, distanceKm };
}

// ── Lean cloud projection ──────────────────────────────────────────────────

/**
 * Logged rows embed a full library `Exercise` (description, instructions,
 * tips) — about 40% of the workout document. The app only reads `name` (and
 * `category`) from that copy; the text lives in the bundled library. The cloud
 * gets this lean copy, which still satisfies the `Exercise` shape so older
 * bundles reading it cannot crash on a missing array.
 */
export function leanExercise(exercise: Exercise): Exercise {
  return {
    id: exercise.id,
    name: exercise.name,
    description: '',
    muscleGroups: exercise.muscleGroups ?? [],
    equipment: exercise.equipment ?? [],
    instructions: [],
    tips: [],
    ...(exercise.category ? { category: exercise.category } : {}),
  };
}

/**
 * The workout document is written with `setDoc(..., { merge: true })`, which
 * deep-merges the `currentSession` map. When one open session replaces another
 * within one write (finish cardio, start the lift within the 2 s debounce, or a
 * replayed pending snapshot), keys the new session lacks would survive from the
 * old one — a lift could keep `kind: 'cardio'`, or cardio a cancelled lift's
 * `origin` and complete it. Writing these optional keys as explicit nulls
 * replaces them; `loadFromCloud` drops the nulls again (stripNullSessionKeys).
 */
export const CURRENT_SESSION_OPTIONAL_KEYS = ['origin', 'routineId', 'notes', 'kind', 'endTime'] as const;

export function cloudCurrentSession(session: WorkoutSession | null): Record<string, unknown> | null {
  if (!session) return null;
  return { ...Object.fromEntries(CURRENT_SESSION_OPTIONAL_KEYS.map((key) => [key, null])), ...leanSession(session) };
}

/** Inverse of cloudCurrentSession for loaded data: null optional keys are absent keys. */
export function stripNullSessionKeys(session: WorkoutSession | null | undefined): WorkoutSession | null | undefined {
  if (!session) return session;
  const loaded = session as unknown as Record<string, unknown>;
  if (!CURRENT_SESSION_OPTIONAL_KEYS.some((key) => key in loaded && loaded[key] === null)) return session;
  return Object.fromEntries(Object.entries(loaded).filter(([key, value]) => !(value === null && (CURRENT_SESSION_OPTIONAL_KEYS as readonly string[]).includes(key)))) as unknown as WorkoutSession;
}

/**
 * The cloud `currentSession` as the store should hold it. The explicit nulls
 * only help writers that send them: a cached pre-cardio bundle writes its lift
 * without a `kind` key, so the merge can leave `kind: 'cardio'` on that lift.
 * Cardio sessions are always named CARDIO_SESSION_NAME and never carry a plan
 * origin or a routine, so a "cardio" session that breaks this is a lift. The
 * next write (explicit nulls) then repairs the cloud copy.
 */
export function currentSessionFromCloud(session: WorkoutSession | null | undefined): WorkoutSession | null | undefined {
  const loaded = stripNullSessionKeys(session);
  if (!loaded || loaded.kind !== 'cardio') return loaded;
  if (!loaded.origin && !loaded.routineId && loaded.name === CARDIO_SESSION_NAME) return loaded;
  const lift = { ...loaded };
  delete lift.kind;
  return lift;
}

const leanCache = new WeakMap<WorkoutSession, WorkoutSession>();

/** Sessions are replaced, never mutated, so the projection is cached per object. */
export function leanSession(session: WorkoutSession): WorkoutSession {
  const cached = leanCache.get(session);
  if (cached) return cached;
  const lean = { ...session, exercises: (session.exercises ?? []).map((row) => row.exercise ? { ...row, exercise: leanExercise(row.exercise) } : row) };
  leanCache.set(session, lean);
  return lean;
}
