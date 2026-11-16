import type { BlockProgram } from '../data/minMaxProgram';
import type { CustomBlockExercise, Exercise, WorkoutExercise, WorkoutSession, WorkoutSet } from '../types';
import type { TrainingPlan } from '../types/training';

// Previous-session lookup for the workout logger: "what did I do the last time
// I trained this exercise, and was it prescribed the same way as today?"
//
// Every logged exercise already carries its prescription: `routineTarget`
// holds sets, the rep range and (for routines) a target weight, and
// startWorkoutFromBlock writes the rest into the notes string
// ("RIR: 2.5 | Last set: 75-80% 1RM | <coaching note>"). It is read back from
// there, so old and new sessions work the same way and the persisted shape (and
// the size of the synced workout document) is unchanged.

/** What a program prescribed for one exercise row. Missing parts are null. */
export interface ExercisePrescription {
  sets: number | null;
  reps: string | null; // rep range text: "6-8", "AMRAP", "3/3", "10s"
  intensity: string | null; // e.g. "75-80% 1RM" (Min Max: a last-set technique)
  rir: string | null; // e.g. "2", "1.5", "1-2"
  note: string | null;
  weightKg: number | null; // routine target weight
}

const NOTE_SEPARATOR = ' | ';

type PlannedExercise = Pick<CustomBlockExercise, 'exerciseId' | 'name' | 'sets' | 'repRange' | 'lastSetIntensity' | 'rirS1' | 'rirS2' | 'note'>;

/** The library exercise a program row logs against: explicit id first, then exact name. */
export function findBlockLibraryExercise(row: Pick<CustomBlockExercise, 'exerciseId' | 'name'>, library: Exercise[]): Exercise | undefined {
  // Similar names can mean different lifts and must not share PRs.
  return (row.exerciseId ? library.find((exercise) => exercise.id === row.exerciseId) : undefined)
    || library.find((exercise) => exercise.name.trim().toLowerCase() === row.name.trim().toLowerCase());
}

/** Id for program rows with no library match; history and PRs follow it, so it must stay stable. */
export function blockExerciseSlugId(name: string): string {
  return `block-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

export function blockExerciseId(row: Pick<CustomBlockExercise, 'exerciseId' | 'name'>, library: Exercise[]): string {
  return findBlockLibraryExercise(row, library)?.id ?? blockExerciseSlugId(row.name);
}

/** The prescription of a program row, exactly as a session started from it will record it. */
export function prescriptionFromBlock(row: PlannedExercise): ExercisePrescription {
  // Only 'N/A' means "not prescribed" — an empty customized value is still written (as before).
  const rir = row.rirS1 !== 'N/A' ? (row.rirS2 !== 'N/A' ? `${row.rirS1}-${row.rirS2}` : row.rirS1) : null;
  return {
    sets: row.sets,
    reps: row.repRange,
    intensity: row.lastSetIntensity !== 'N/A' ? row.lastSetIntensity : null,
    rir,
    note: row.note || null,
    weightKg: null,
  };
}

/** The notes string startWorkoutFromBlock stores; parseBlockNotes is its inverse. */
export function formatBlockNotes(p: Pick<ExercisePrescription, 'rir' | 'intensity' | 'note'>): string | null {
  const parts: string[] = [];
  if (p.rir !== null) parts.push(`RIR: ${p.rir}`);
  if (p.intensity !== null) parts.push(`Last set: ${p.intensity}`);
  if (p.note) parts.push(p.note);
  return parts.length ? parts.join(NOTE_SEPARATOR) : null;
}

/** Split the block notes string into its RIR / intensity / free-text parts. */
export function parseBlockNotes(notes?: string | null): Pick<ExercisePrescription, 'rir' | 'intensity' | 'note'> {
  let rir: string | null = null;
  let intensity: string | null = null;
  let sawRir = false;
  let sawIntensity = false;
  const rest: string[] = [];
  for (const part of (notes ?? '').split(NOTE_SEPARATOR)) {
    const text = part.trim();
    if (!text) continue;
    const rirMatch = !sawRir && text.match(/^RIR:\s*(.*)$/);
    const intensityMatch = !sawIntensity && text.match(/^Last set:\s*(.*)$/);
    if (rirMatch) { sawRir = true; rir = rirMatch[1].trim() || null; }
    else if (intensityMatch) { sawIntensity = true; intensity = intensityMatch[1].trim() || null; }
    else rest.push(text);
  }
  return { rir, intensity, note: rest.length ? rest.join(NOTE_SEPARATOR) : null };
}

/** The prescription an exercise was logged against, or null for freestyle work. */
export function getPrescription(we: WorkoutExercise): ExercisePrescription | null {
  const parsed = parseBlockNotes(we.notes);
  const target = we.routineTarget;
  const reps = target ? target.prescription ?? (target.reps ? String(target.reps) : null) : null;
  const rir = parsed.rir ?? (target?.rir != null ? String(target.rir) : null);
  if (!target && !rir && !parsed.intensity && !parsed.note) return null;
  return {
    sets: target?.sets ?? null, reps, intensity: parsed.intensity, rir, note: parsed.note,
    weightKg: target?.weight ? target.weight : null,
  };
}

const norm = (value: string | number | null | undefined) =>
  value === null || value === undefined ? '' : String(value).trim().replace(/\s+/g, ' ').toLowerCase();

/** Same sets, reps, intensity, RIR and target weight (the coaching note is compared separately). */
export function sameTarget(a: ExercisePrescription | null, b: ExercisePrescription | null): boolean {
  if (!a || !b) return a === b;
  return norm(a.sets) === norm(b.sets)
    && norm(a.reps) === norm(b.reps)
    && norm(a.intensity) === norm(b.intensity)
    && norm(a.rir) === norm(b.rir)
    && (a.weightKg ?? 0) === (b.weightKg ?? 0);
}

/** Same coaching note, ignoring case and spacing. */
export function sameNote(a: ExercisePrescription | null, b: ExercisePrescription | null): boolean {
  return norm(a?.note) === norm(b?.note);
}

/** True when two prescriptions would read identically to the lifter. */
export function samePrescription(a: ExercisePrescription | null, b: ExercisePrescription | null): boolean {
  if (!a || !b) return a === b;
  return sameTarget(a, b) && sameNote(a, b);
}

/** "%1RM" intensities apply to every working set; anything else (Min Max) describes the last set. */
export function isPercentIntensity(intensity: string | null): boolean {
  return !!intensity && /%\s*1RM$/i.test(intensity.trim());
}

/** Compact one-line summary, e.g. "3 × 4 @ 80% 1RM · RIR 2" (target weight is shown by the caller, in the user's unit). */
export function formatPrescription(p: ExercisePrescription): string {
  const parts: string[] = [];
  if (p.sets !== null && p.reps) parts.push(`${p.sets} × ${p.reps}`);
  else if (p.reps) parts.push(p.reps);
  else if (p.sets !== null) parts.push(`${p.sets} sets`);
  let line = parts.join('');
  if (p.intensity) line += isPercentIntensity(p.intensity) ? ` @ ${p.intensity}` : `${line ? ' · ' : ''}Last set: ${p.intensity}`;
  if (p.rir) line += `${line ? ' · ' : ''}RIR ${p.rir}`;
  return line;
}

const sessionTime = (session: WorkoutSession) => `${session.date}T${session.startTime ?? session.endTime ?? ''}`;

export interface PreviousExerciseSession {
  session: WorkoutSession;
  /** Every instance of the exercise in that session (e.g. a top set and its back-off sets). */
  instances: WorkoutExercise[];
}

/**
 * The most recent COMPLETED session — by date, then start time, never array
 * order — in which this exercise has at least one completed set. The session
 * being logged now is excluded, and `before` (a session to look back from)
 * limits the search to sessions that started earlier.
 */
export function findPreviousExerciseSession(
  sessions: WorkoutSession[],
  exerciseId: string,
  excludeSessionId?: string,
  before?: WorkoutSession,
): PreviousExerciseSession | null {
  const limit = before ? sessionTime(before) : null;
  let best: PreviousExerciseSession | null = null;
  for (const session of sessions) {
    if (!session.completed || session.id === excludeSessionId || session.id === before?.id) continue;
    if (limit !== null && sessionTime(session) >= limit) continue;
    const instances = session.exercises.filter(
      (we) => we.exerciseId === exerciseId && we.sets.some((set) => set.completed),
    );
    if (!instances.length) continue;
    if (!best || sessionTime(session) > sessionTime(best.session)) best = { session, instances };
  }
  return best;
}

export interface PreviousInstanceMatch {
  index: number;
  /** False when nothing lined up and the first row is shown as a fallback. */
  exact: boolean;
}

/**
 * Which previous instance lines up with the current card. When the previous
 * Match the prescription, loading, then top/back-off role. Position breaks
 * ties and handles legacy rows without role notes. The first-row fallback is
 * for full history only; compact set comparisons require a corresponding row.
 */
export function matchPreviousInstance(
  previous: PreviousExerciseSession,
  today: ExercisePrescription | null,
  occurrence: number,
  instanceCount: number,
): PreviousInstanceMatch {
  const { instances } = previous;
  const find = (predicate: (we: WorkoutExercise) => boolean) => {
    const position = occurrence - 1;
    if (instances.length === instanceCount && instances[position] && predicate(instances[position])) return position;
    return instances.findIndex(predicate);
  };
  const same = find((we) => samePrescription(getPrescription(we), today));
  if (same >= 0) return { index: same, exact: true };
  const similar = today ? find((we) => sameTarget(getPrescription(we), today)) : -1;
  if (similar >= 0) return { index: similar, exact: true };
  const role = (p: ExercisePrescription | null) => /^top set/i.test(p?.note ?? '') ? 'top' : /^back-off/i.test(p?.note ?? '') ? 'back-off' : null;
  const todayRole = role(today);
  const sameRole = todayRole ? find((we) => role(getPrescription(we)) === todayRole) : -1;
  if (sameRole >= 0) return { index: sameRole, exact: false };
  if (instances.length === instanceCount && occurrence <= instances.length) return { index: occurrence - 1, exact: !today };
  return { index: 0, exact: false };
}

/** Completed sets only — skipped sets keep their pre-filled targets and would mislead. */
export function completedSets(we: WorkoutExercise): WorkoutSet[] {
  return we.sets.filter((set) => set.completed);
}

/** Completed sets with their original set number, so an unticked middle set doesn't renumber the rest. */
export function numberedCompletedSets(we: WorkoutExercise): { set: WorkoutSet; number: number }[] {
  return we.sets.flatMap((set, index) => (set.completed ? [{ set, number: index + 1 }] : []));
}

/**
 * The program week a session belonged to, counted across blocks (Min Max week
 * 8 is block 2 / week index 1). Prefers the dated plan's own week number.
 */
export function sessionWeekNumber(
  session: WorkoutSession,
  plans: TrainingPlan[],
  findProgram: (id: string) => BlockProgram | undefined,
): number | null {
  const origin = session.origin;
  if (!origin) return null;
  if (origin.workoutId) {
    for (const plan of plans) {
      const workout = plan.workouts.find((item) => item.id === origin.workoutId);
      if (workout) return workout.weekNumber;
    }
  }
  const program = findProgram(origin.programId);
  if (!program) return origin.blockIndex === 0 ? origin.weekIndex + 1 : null;
  const earlier = program.blocks.slice(0, origin.blockIndex).reduce((count, block) => count + block.weeks.length, 0);
  return earlier + origin.weekIndex + 1;
}
