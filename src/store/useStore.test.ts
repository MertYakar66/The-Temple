import { describe, it, expect, beforeEach } from 'vitest';
import { useStore } from './useStore';
import type { Exercise } from '../types';

function findUndefinedPaths(obj: unknown, path = ''): string[] {
  if (obj === undefined) return [path || '<root>'];
  if (obj === null || typeof obj !== 'object') return [];
  const paths: string[] = [];
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => paths.push(...findUndefinedPaths(v, `${path}[${i}]`)));
  } else {
    for (const [k, v] of Object.entries(obj)) {
      paths.push(...findUndefinedPaths(v, path ? `${path}.${k}` : k));
    }
  }
  return paths;
}

const STUB_EXERCISE: Exercise = {
  id: 'stub-exercise',
  name: 'Stub Exercise',
  description: '',
  muscleGroups: ['chest'],
  equipment: [],
  instructions: [],
  tips: [],
};

describe('weight history stays consistent with profile weight', () => {
  beforeEach(() => {
    useStore.getState().resetStore();
    useStore.getState().setUser({ id: 'qa', name: 'QA', height: 180, weight: 85, age: 30, trainingGoal: 'strength', experienceLevel: 'advanced', equipment: 'full_gym', unitSystem: 'metric', onboardingCompleted: true, createdAt: '', updatedAt: '' });
    useStore.getState().addWeightEntry(85, undefined, '2026-10-04');
    useStore.getState().addWeightEntry(84.5, undefined, '2026-10-05');
  });
  it('updates the profile when the latest entry weight is corrected', () => {
    useStore.getState().updateWeightEntry(useStore.getState().weightEntries[0].id, { weight: 84.2 });
    expect(useStore.getState().user?.weight).toBe(84.2);
  });
  it('keeps the latest weight when correcting older entries or notes', () => {
    useStore.getState().updateWeightEntry(useStore.getState().weightEntries[1].id, { weight: 83 });
    expect(useStore.getState().user?.weight).toBe(84.5);
    useStore.getState().updateUser({ weight: 84 });
    useStore.getState().updateWeightEntry(useStore.getState().weightEntries[0].id, { notes: 'Morning' });
    expect(useStore.getState().user?.weight).toBe(84);
  });
  it('uses the new latest entry after moving a date or deleting the latest entry', () => {
    const latestId = useStore.getState().weightEntries[0].id;
    useStore.getState().updateWeightEntry(latestId, { date: '2026-10-03' });
    expect(useStore.getState().user?.weight).toBe(85);
    useStore.getState().deleteWeightEntry(useStore.getState().weightEntries[0].id);
    expect(useStore.getState().user?.weight).toBe(84.5);
  });
});

describe('useStore — Batch 1 null-emit invariants', () => {
  beforeEach(() => {
    useStore.getState().resetStore();
  });

  it('setExerciseGoal({ targetRIR: null }) clears any prior targetRIR/targetSets', () => {
    // First save with concrete values.
    useStore.getState().setExerciseGoal({
      exerciseId: 'ex-1',
      targetWeight: 100,
      targetReps: 8,
      targetRIR: 2,
      targetSets: 4,
      notes: '',
    });
    expect(useStore.getState().getExerciseGoal('ex-1')?.targetRIR).toBe(2);
    expect(useStore.getState().getExerciseGoal('ex-1')?.targetSets).toBe(4);

    // Re-save with null in the optional fields (matches WorkoutExerciseCard
    // post-Batch 1: goalRIR ? parseInt(goalRIR) : null).
    useStore.getState().setExerciseGoal({
      exerciseId: 'ex-1',
      targetWeight: 100,
      targetReps: 8,
      targetRIR: null,
      targetSets: null,
      notes: '',
    });
    const cleared = useStore.getState().getExerciseGoal('ex-1');
    expect(cleared?.targetRIR).toBeNull();
    expect(cleared?.targetSets).toBeNull();
    expect(cleared?.targetRIR).not.toBe(undefined);
    expect(cleared?.targetRIR).not.toBe(2);
  });

  it('updateSet({ rir: null }) clears the field', () => {
    useStore.getState().startWorkout('Test workout');
    useStore.getState().addExerciseToSession(STUB_EXERCISE);
    const session = useStore.getState().currentSession!;
    const exercise = session.exercises[0];
    const setId = exercise.sets[0].id;

    useStore.getState().updateSet(exercise.id, setId, { rir: 3 });
    expect(useStore.getState().currentSession!.exercises[0].sets[0].rir).toBe(3);

    // SetRow's clear path post-Batch 1: e.target.value === '' ? null : parseInt(...).
    useStore.getState().updateSet(exercise.id, setId, { rir: null });
    const cleared = useStore.getState().currentSession!.exercises[0].sets[0];
    expect(cleared.rir).toBeNull();
    expect(cleared.rir).not.toBe(undefined);
    expect(cleared.rir).not.toBe(3);
  });

  it('getCloudSyncData() output contains no undefined values after null-emit edits', () => {
    useStore.getState().setExerciseGoal({
      exerciseId: 'ex-1',
      targetWeight: 100,
      targetReps: 8,
      targetRIR: null,
      targetSets: null,
      notes: '',
    });
    // Pass an explicit routineId. This sidesteps a separate Batch-1-class
    // finding surfaced while writing this test: useStore.startWorkout sets
    // currentSession.routineId from its second parameter, which means
    // calling it without a routineId leaves currentSession.routineId =
    // undefined and would fail Firestore sync. Not in scope for Batch 1
    // (audit covered startWorkoutFromBlock but not startWorkout); flag for
    // a future cleanup batch.
    useStore.getState().startWorkout('Test', 'test-routine');
    useStore.getState().addExerciseToSession(STUB_EXERCISE);
    const exId = useStore.getState().currentSession!.exercises[0].id;
    const setId = useStore.getState().currentSession!.exercises[0].sets[0].id;
    useStore.getState().updateSet(exId, setId, { rir: null });

    const cloudData = useStore.getState().getCloudSyncData();
    const undefinedPaths = findUndefinedPaths(cloudData);
    expect(undefinedPaths, 'Firestore would reject these paths').toEqual([]);

    const roundtripped = JSON.parse(JSON.stringify(cloudData));
    expect(roundtripped).toStrictEqual(cloudData);
  });
});

describe('useStore — completed block days', () => {
  beforeEach(() => {
    useStore.getState().resetStore();
  });

  it('toggleBlockDayDone adds then removes a namespaced day key', () => {
    expect(useStore.getState().completedBlockDays).toEqual([]);

    useStore.getState().toggleBlockDayDone('powerbuilding', 0, 0, 'Full Body 1');
    expect(useStore.getState().completedBlockDays).toEqual([
      'powerbuilding-0-0-Full Body 1',
    ]);

    useStore.getState().toggleBlockDayDone('powerbuilding', 0, 0, 'Full Body 1');
    expect(useStore.getState().completedBlockDays).toEqual([]);
  });

  it('keeps each program/week/day independent', () => {
    useStore.getState().toggleBlockDayDone('powerbuilding', 0, 0, 'Full Body 1');
    useStore.getState().toggleBlockDayDone('minmax', 0, 0, 'Upper 1');
    useStore.getState().toggleBlockDayDone('powerbuilding', 0, 1, 'Lower 1');
    expect(useStore.getState().completedBlockDays).toHaveLength(3);

    useStore.getState().toggleBlockDayDone('powerbuilding', 0, 0, 'Full Body 1');
    expect(useStore.getState().completedBlockDays).toEqual([
      'minmax-0-0-Upper 1',
      'powerbuilding-0-1-Lower 1',
    ]);
  });

  it('includes completedBlockDays in the cloud projection and resetStore clears it', () => {
    useStore.getState().toggleBlockDayDone('powerbuilding', 0, 0, 'Full Body 1');
    expect(useStore.getState().getCloudSyncData().completedBlockDays).toEqual([
      'powerbuilding-0-0-Full Body 1',
    ]);
    useStore.getState().resetStore();
    expect(useStore.getState().completedBlockDays).toEqual([]);
  });
});

describe('useStore — getLastWorkoutForExercise occurrence disambiguation', () => {
  beforeEach(() => {
    useStore.getState().resetStore();
  });

  // Build a WorkoutExercise carrying a recognisable note, for the same
  // underlying exercise id (simulating two Squats with different intensities
  // in one day).
  function we(note: string) {
    return {
      id: `we-${note}`,
      exerciseId: 'squat',
      exercise: { ...STUB_EXERCISE, id: 'squat', name: 'Squat' },
      sets: [{ id: `s-${note}`, reps: 5, weight: 100, completed: true }],
      restSeconds: 180,
      notes: note,
    };
  }

  function session(id: string, notes: string[]) {
    return {
      id,
      name: 'Lower 1',
      date: '2026-05-01',
      exercises: notes.map(we),
      completed: true,
    };
  }

  it('returns the matching occurrence, not always the first, for duplicates in a day', () => {
    // A past Lower-1 day with a heavy Squat then a back-off Squat.
    useStore.setState({ workoutSessions: [session('sess-1', ['heavy', 'backoff'])] });

    const first = useStore.getState().getLastWorkoutForExercise('squat', 1);
    const second = useStore.getState().getLastWorkoutForExercise('squat', 2);

    expect(first?.notes).toBe('heavy');
    expect(second?.notes).toBe('backoff');
  });

  it('defaults to the first occurrence (original behaviour) when no occurrence is given', () => {
    useStore.setState({ workoutSessions: [session('sess-1', ['heavy', 'backoff'])] });
    expect(useStore.getState().getLastWorkoutForExercise('squat')?.notes).toBe('heavy');
  });

  it('skips back to an older session that actually has the requested occurrence', () => {
    // Most recent day had a single Squat; the older day had two. Occurrence 2
    // must skip the single-squat day and resolve from the two-squat day.
    useStore.setState({
      workoutSessions: [
        session('old', ['old-heavy', 'old-backoff']),
        session('recent', ['recent-single']),
      ],
    });

    expect(useStore.getState().getLastWorkoutForExercise('squat', 1)?.notes).toBe('recent-single');
    expect(useStore.getState().getLastWorkoutForExercise('squat', 2)?.notes).toBe('old-backoff');
  });

  it('returns undefined when no session has that many occurrences', () => {
    useStore.setState({ workoutSessions: [session('sess-1', ['only-one'])] });
    expect(useStore.getState().getLastWorkoutForExercise('squat', 2)).toBeUndefined();
  });
});

describe('useStore — logging against previous numbers', () => {
  beforeEach(() => {
    useStore.getState().resetStore();
  });

  it('accepts RIR in half steps and rejects anything finer', () => {
    useStore.getState().startWorkout('Test workout');
    useStore.getState().addExerciseToSession(STUB_EXERCISE);
    const exercise = useStore.getState().currentSession!.exercises[0];
    const setId = exercise.sets[0].id;

    useStore.getState().updateSet(exercise.id, setId, { rir: 2.5 });
    expect(useStore.getState().currentSession!.exercises[0].sets[0].rir).toBe(2.5);
    useStore.getState().updateSet(exercise.id, setId, { rir: 2.3 });
    expect(useStore.getState().currentSession!.exercises[0].sets[0].rir).toBe(2.5);
  });

  it('pre-fills a manually added exercise from the last completed sets only, without old RIR or notes', () => {
    const exercise = { ...STUB_EXERCISE, id: 'squat', name: 'Squat' };
    useStore.setState({
      workoutSessions: [
        {
          id: 'mon', name: 'Full Body 1', date: '2026-10-05', completed: true,
          exercises: [{
            id: 'we-mon', exerciseId: 'squat', exercise, restSeconds: 180,
            sets: [
              { id: 's1', reps: 5, weight: 110, completed: true, rir: 2, notes: 'grindy' },
              { id: 's2', reps: 5, weight: 0, completed: false },
            ],
          }],
        },
        {
          // Newer, but the squat was never actually performed.
          id: 'thu', name: 'Full Body 3', date: '2026-10-08', completed: true,
          exercises: [{
            id: 'we-thu', exerciseId: 'squat', exercise, restSeconds: 180,
            sets: [{ id: 's3', reps: 4, weight: 0, completed: false }],
          }],
        },
      ],
    });

    useStore.getState().startWorkout('Freestyle');
    useStore.getState().addExerciseToSession(exercise);
    const sets = useStore.getState().currentSession!.exercises[0].sets;
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ reps: 5, weight: 110, completed: false });
    expect(sets[0]).not.toHaveProperty('rir');
    expect(sets[0]).not.toHaveProperty('notes');
    expect(findUndefinedPaths(useStore.getState().getCloudSyncData())).toEqual([]);
  });
});
