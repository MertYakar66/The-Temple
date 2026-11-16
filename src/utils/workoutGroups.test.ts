import { describe, expect, it } from 'vitest';
import { groupWorkoutExercises, correspondingPreviousRow } from './workoutGroups';
import type { WorkoutExercise, WorkoutSession } from '../types';
import { defaultExercises } from '../data/exercises';

const row = (id: string, exerciseId = 'squat', note = '', trackingType: 'reps' | 'duration' = 'reps'): WorkoutExercise => ({
  id, exerciseId, exercise: { ...defaultExercises[0], id: exerciseId }, trackingType, restSeconds: 90,
  sets: [{ id: `${id}-1`, reps: 5, weight: 100, completed: true }], notes: note,
});
const prior = (instances: WorkoutExercise[]) => ({ session: { id: 'old' } as WorkoutSession, instances });

describe('compact exercise grouping', () => {
  it('combines adjacent rows without changing IDs or moving a superset partner', () => {
    const rows = [row('top'), row('back'), row('press', 'ohp'), row('later')];
    const groups = groupWorkoutExercises(rows);
    expect(groups.map((group) => group.entries.map((entry) => entry.exercise.id))).toEqual([['top', 'back'], ['press'], ['later']]);
    expect(groups[0].entries[1]).toEqual({ exercise: rows[1], occurrence: 2, instanceCount: 3 });
    expect(groups[2].entries[0].exercise).toBe(rows[3]);
    expect(groupWorkoutExercises([])).toEqual([]);
  });
  it('keeps duration rows separate from repetitions', () => {
    expect(groupWorkoutExercises([row('rep'), row('timed', 'squat', '', 'duration')])).toHaveLength(2);
  });
  it('uses distinct historical rows for repeated identical targets', () => {
    const current = groupWorkoutExercises([row('one'), row('two')])[0];
    const previous = prior([row('old-one'), row('old-two')]);
    expect(correspondingPreviousRow(previous, current.entries[0])?.id).toBe('old-one');
    expect(correspondingPreviousRow(previous, current.entries[1])?.id).toBe('old-two');
  });
  it('matches the top/back-off role even when historical rows were reordered', () => {
    const current = groupWorkoutExercises([row('top', 'squat', 'Top set.'), row('back', 'squat', 'Back-off sets.')])[0];
    const old = prior([row('old-back', 'squat', 'Last set: 80% 1RM | Back-off sets.'), row('old-top', 'squat', 'Last set: 85% 1RM | Top set.')]);
    expect(correspondingPreviousRow(old, current.entries[0])?.id).toBe('old-top');
    expect(correspondingPreviousRow(old, current.entries[1])?.id).toBe('old-back');
  });
  it('does not fill a missing back-off comparison with a top set or a duration result', () => {
    const current = groupWorkoutExercises([row('top', 'squat', 'Top set.'), row('back', 'squat', 'Back-off sets.')])[0];
    expect(correspondingPreviousRow(prior([row('old', 'squat', 'Top set.')]), current.entries[1])).toBeNull();
    expect(correspondingPreviousRow(prior([row('old', 'squat', '', 'duration')]), current.entries[0])).toBeNull();
  });
});
