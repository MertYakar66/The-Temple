import { beforeEach, expect, it } from 'vitest';
import { useStore } from './useStore';
import { powerbuildingSourceProgram } from '../data/powerbuildingProgram';
import { buildTrainingPlan } from '../utils/training';
import { replacePowerbuildingState } from '../utils/powerbuildingState';

beforeEach(() => useStore.getState().resetStore());

function oldPlan() {
  return buildTrainingPlan(powerbuildingSourceProgram,
    { startDate: '2026-11-16', weekdays: [1, 2, 3, 4, 5, 6], useProgramRestDays: true },
    (block, week) => structuredClone(powerbuildingSourceProgram.blocks[block].weeks[week].days));
}

it('repairs saved active plans and customized weeks, keeping dates, IDs, loading, and unrelated plans', () => {
  const plan = oldPlan();
  const archived = { ...structuredClone(plan), id: 'archived', archivedAt: '2026-11-15T12:00:00Z' };
  const other = { ...structuredClone(plan), id: 'other', programId: 'custom-other' };
  const days = structuredClone(powerbuildingSourceProgram.blocks[0].weeks[0].days);
  days[0].exercises[3].sets = 7;
  const data = { trainingPlans: [plan, archived, other],
    blockCustomizations: { weekOverrides: { 'powerbuilding-0-0': days, 'minmax-0-0': days }, updatedAt: '2026-11-15T12:00:00Z' } };
  useStore.getState().loadFromCloud(data);
  useStore.getState().applyPowerbuildingReplacements();
  const state = useStore.getState();
  const fixed = state.trainingPlans[0];
  expect(fixed.workouts).toHaveLength(56);
  fixed.workouts.forEach((workout, index) => {
    expect({ ...workout, exercises: [] }).toEqual({ ...plan.workouts[index], exercises: [] });
    workout.exercises.forEach((row, e) => {
      const original = plan.workouts[index].exercises[e];
      for (const key of ['sets', 'warmup', 'repRange', 'rirS1', 'rirS2', 'lastSetIntensity', 'rest'] as const) expect(row[key]).toBe(original[key]);
    });
  });
  expect(JSON.stringify(fixed)).not.toMatch(/Glute Ham Raise|Nordic Ham Curl|Good Morning|Helms Row|Pendlay Row|Incline (DB|Dumbbell) Curl|Single-Arm Lat Pull|Incline Shrug/i);
  expect(state.trainingPlans[1]).toBe(archived);
  expect(state.trainingPlans[2]).toBe(other);
  expect(state.getBlockWeekDays('powerbuilding', 0, 0)[0].exercises[3]).toMatchObject({ name: 'Hyper Extensions', sets: 7 });
  expect(state.blockCustomizations.weekOverrides['minmax-0-0']).toBe(days);
  expect(replacePowerbuildingState(state)).toBe(state);
  const payload = state.getCloudSyncData();
  state.resetStore(); useStore.getState().loadFromCloud(payload);
  expect(useStore.getState().trainingPlans[0]).toEqual(fixed);
});

it('leaves completed sessions and their scheduled snapshots intact', () => {
  const plan = oldPlan();
  useStore.getState().loadFromCloud({ trainingPlans: [plan] });
  useStore.getState().startScheduledWorkout(plan.workouts[0].id);
  const exercise = useStore.getState().currentSession!.exercises[3];
  useStore.getState().toggleSetComplete(exercise.id, exercise.sets[0].id);
  useStore.getState().endWorkout();
  const history = useStore.getState().workoutSessions;
  useStore.getState().applyPowerbuildingReplacements();
  expect(useStore.getState().workoutSessions).toBe(history);
  expect(history[0].exercises[3].exercise.name).toBe('Glute Ham Raise');
  expect(useStore.getState().trainingPlans[0].workouts[0]).toBe(plan.workouts[0]);
  expect(useStore.getState().trainingPlans[0].workouts[3].exercises[2].name).toBe('Smith Machine Rows');
});

it('updates unlogged current exercises with new history identities while retaining set IDs, weights, comments and completed rows', () => {
  const plan = oldPlan();
  useStore.getState().loadFromCloud({ trainingPlans: [plan] });
  useStore.getState().startScheduledWorkout(plan.workouts[0].id);
  const session = useStore.getState().currentSession!;
  const ghr = session.exercises[3];
  useStore.getState().updateSet(ghr.id, ghr.sets[0].id, { weight: 15, notes: 'Keep this comment' });
  const helms = session.exercises[4];
  useStore.getState().toggleSetComplete(helms.id, helms.sets[0].id);
  const before = useStore.getState().currentSession!;
  useStore.getState().applyPowerbuildingReplacements();
  const after = useStore.getState().currentSession!;
  expect(after.id).toBe(before.id);
  expect(after.origin).toBe(before.origin);
  expect(after.exercises[3]).toMatchObject({ id: ghr.id, exerciseId: 'block-hyper-extensions', exercise: { name: 'Hyper Extensions' } });
  expect(after.exercises[3].sets).toBe(before.exercises[3].sets);
  expect(after.exercises[3].sets[0]).toMatchObject({ weight: 15, notes: 'Keep this comment' });
  expect(after.exercises[4]).toBe(before.exercises[4]);
});

it('repairs local persisted state and explicit exercise IDs without introducing undefined fields', () => {
  const plan = oldPlan();
  plan.workouts[0].exercises[3].exerciseId = 'old-ghr';
  const merged = useStore.persist.getOptions().merge!({ trainingPlans: [plan] }, useStore.getState());
  expect(merged.trainingPlans[0].workouts[0].exercises[3]).toMatchObject({
    name: 'Hyper Extensions', exerciseId: 'block-hyper-extensions', substitutions: null,
  });
  const findUndefined = (value: unknown): boolean => value === undefined ||
    (value !== null && typeof value === 'object' && Object.values(value).some(findUndefined));
  expect(findUndefined(merged.trainingPlans)).toBe(false);
});
