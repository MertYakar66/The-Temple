import type { WorkoutExercise } from '../types';
import { getPrescription, matchPreviousInstance, type ExercisePrescription, type PreviousExerciseSession } from './previousSession';

export interface WorkoutExerciseEntry {
  exercise: WorkoutExercise;
  occurrence: number;
  instanceCount: number;
}

export interface WorkoutExerciseGroup {
  id: string;
  entries: WorkoutExerciseEntry[];
}

/** Presentation only: preserve source IDs, set positions and the order of supersets. */
export function groupWorkoutExercises(exercises: WorkoutExercise[]): WorkoutExerciseGroup[] {
  const totals = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const exercise of exercises) totals.set(exercise.exerciseId, (totals.get(exercise.exerciseId) ?? 0) + 1);
  const groups: WorkoutExerciseGroup[] = [];
  for (const exercise of exercises) {
    const occurrence = (seen.get(exercise.exerciseId) ?? 0) + 1;
    seen.set(exercise.exerciseId, occurrence);
    const entry = { exercise, occurrence, instanceCount: totals.get(exercise.exerciseId)! };
    const last = groups.at(-1);
    const previous = last?.entries[0].exercise;
    if (previous?.exerciseId === exercise.exerciseId && (previous.trackingType ?? 'reps') === (exercise.trackingType ?? 'reps')) last!.entries.push(entry);
    else groups.push({ id: exercise.id, entries: [entry] });
  }
  return groups;
}

export function prescriptionRole(prescription: ExercisePrescription | null): 'Top set' | 'Back-off' | null {
  if (/^top set/i.test(prescription?.note ?? '')) return 'Top set';
  if (/^back-off/i.test(prescription?.note ?? '')) return 'Back-off';
  return null;
}

/** A fallback remains available in Details, but must not masquerade as a corresponding set. */
export function correspondingPreviousRow(previous: PreviousExerciseSession | null, entry: WorkoutExerciseEntry): WorkoutExercise | null {
  if (!previous) return null;
  const today = getPrescription(entry.exercise);
  const match = matchPreviousInstance(previous, today, entry.occurrence, entry.instanceCount);
  const row = previous.instances[match.index];
  if ((row.trackingType ?? 'reps') !== (entry.exercise.trackingType ?? 'reps')) return null;
  const todayRole = prescriptionRole(today);
  const oldRole = prescriptionRole(getPrescription(row));
  if (todayRole && oldRole && todayRole !== oldRole) return null;
  const comparable = match.exact || (todayRole && todayRole === oldRole) || previous.instances.length === entry.instanceCount;
  return comparable ? row : null;
}
