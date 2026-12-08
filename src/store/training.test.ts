import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';
import { useStore } from './useStore';
import type { BlockProgram } from '../data/minMaxProgram';
import { completedScheduledSession, plannedWorkoutStatus, trainingCalendarEvents, buildTrainingPlan, parseRestSeconds, trainingDates, overlappingEvents } from '../utils/training';
import { blockPrograms } from '../data/blockPrograms';

const exercise = { name: 'Back Squat', sets: 3, repRange: '5-8', rirS1: '2', rirS2: '1', rest: '90 sec', warmup: '2', lastSetIntensity: 'N/A' };
export const testProgram: BlockProgram = {
  id: 'custom-test', name: 'Athlete cycle', frequency: '2 days / week', programNotes: [], warmupProtocol: '',
  blocks: [{ blockNumber: 1, blockName: 'Strength', weeks: [1, 2].map((weekNumber) => ({
    weekNumber, label: `Week ${weekNumber}`, days: [
      { dayName: 'Leg Day', exercises: [{ ...exercise }] },
      { dayName: 'Rest', exercises: [] },
      { dayName: 'Upper Day', exercises: [{ ...exercise, name: 'Bench Press' }] },
    ],
  })) }],
};
const options = { startDate: '2026-10-04', weekdays: [0, 3], time: '18:00', durationMinutes: 60 };

function schedule() {
  useStore.getState().saveProgram(testProgram);
  useStore.getState().scheduleProgram(testProgram.id, options);
  return useStore.getState().trainingPlans[0];
}
function finish() {
  const session = useStore.getState().currentSession!;
  useStore.getState().toggleSetComplete(session.exercises[0].id, session.exercises[0].sets[0].id);
  useStore.getState().endWorkout();
}
function undefinedPaths(value: unknown, path = ''): string[] {
  if (value === undefined) return [path];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, item]) => undefinedPaths(item, `${path}.${key}`));
}

describe('Dated training plans', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 9, 4, 12)); useStore.getState().resetStore(); });
  afterEach(() => vi.useRealTimers());

  it('maps training days onto local calendar weeks, skips rest days, and preserves source indexes', () => {
    const plan = schedule();
    expect(plan.workouts.map((workout) => workout.date)).toEqual(['2026-10-04', '2026-10-07', '2026-10-11', '2026-10-14']);
    expect(plan.workouts.map((workout) => workout.dayIndex)).toEqual([0, 2, 0, 2]);
    expect(plan.workouts.map((workout) => workout.weekNumber)).toEqual([1, 1, 2, 2]);
    expect(new Set(plan.workouts.map((workout) => workout.id)).size).toBe(4);
  });
  it('creates date-only plans without a hidden time or duration and round-trips them', () => {
    useStore.getState().saveProgram(testProgram);
    useStore.getState().scheduleProgram(testProgram.id, { startDate: options.startDate, weekdays: options.weekdays });
    const plan = useStore.getState().trainingPlans[0];
    expect(plan.workouts[0]).toMatchObject({ time: null, durationMinutes: null });
    expect(trainingCalendarEvents([plan], [])[0].isAllDay).toBe(true);
    const payload = useStore.getState().getCloudSyncData();
    expect(undefinedPaths(payload)).toEqual([]);
    useStore.getState().resetStore(); useStore.getState().loadFromCloud(payload);
    expect(useStore.getState().trainingPlans[0].workouts[0].time).toBeNull();
  });
  it('uses one imported Workout slot, ignores deleted slots, and never guesses between duplicates', () => {
    const plan = schedule();
    plan.workouts.forEach((workout) => { workout.time = null; workout.durationMinutes = null; });
    const slot = { ...trainingCalendarEvents([plan], [])[0], id: 'iphone-slot', sourceEventId: undefined, calendarId: 'temple-iphone', title: 'Workout', isAllDay: false,
      startDate: new Date(2026, 9, 4, 20).toISOString(), endDate: new Date(2026, 9, 4, 21).toISOString() };
    expect(trainingCalendarEvents([plan], [], [slot])[0]).toMatchObject({ sourceEventId: slot.id, startDate: slot.startDate, isAllDay: false });
    const projected = trainingCalendarEvents([plan], [], [slot])[0];
    const meeting = { ...slot, id: 'meeting', title: 'Meeting' };
    expect(overlappingEvents(plan.workouts[0], [slot, projected, meeting])).toEqual([meeting]);
    expect(trainingCalendarEvents([plan], [], [slot, { ...slot, id: 'other' }])[0].isAllDay).toBe(true);
    expect(trainingCalendarEvents([plan], [], [{ ...slot, isDeleted: true }])[0].isAllDay).toBe(true);
    const duplicatePlan = { ...plan, id: 'other-plan' };
    expect(trainingCalendarEvents([plan, duplicatePlan], [], [slot])[0].sourceEventId).toBeUndefined();
  });
  it('validates insufficient slots, invalid dates, time and duration', () => {
    const days = (block: number, week: number) => testProgram.blocks[block].weeks[week].days;
    expect(() => buildTrainingPlan(testProgram, { ...options, weekdays: [1] }, days)).toThrow('at least');
    expect(() => buildTrainingPlan(testProgram, { ...options, startDate: '2026-02-30' }, days)).toThrow('date');
    expect(() => buildTrainingPlan(testProgram, { ...options, time: '25:10' }, days)).toThrow('time');
    expect(() => buildTrainingPlan(testProgram, { ...options, durationMinutes: NaN }, days)).toThrow('duration');
  });
  it('finishing a workout completes only its occurrence and updates the calendar projection', () => {
    const plan = schedule();
    expect(useStore.getState().startScheduledWorkout(plan.workouts[0].id)).toBe(true);
    expect(useStore.getState().currentSession?.origin?.planId).toBe(plan.id);
    finish();
    const sessions = useStore.getState().workoutSessions;
    expect(plannedWorkoutStatus(plan.workouts[0], sessions, '2026-10-04')).toBe('completed');
    expect(plannedWorkoutStatus(plan.workouts[2], sessions, '2026-10-11')).toBe('planned');
    expect(trainingCalendarEvents([plan], sessions)[0].title).toBe('✓ Leg Day');
    expect(useStore.getState().startScheduledWorkout(plan.workouts[0].id)).toBe(false);
  });
  it('does not complete empty or cancelled sessions, and protects an active workout', () => {
    const plan = schedule();
    useStore.getState().startScheduledWorkout(plan.workouts[0].id);
    const originalId = useStore.getState().currentSession!.id;
    useStore.getState().endWorkout();
    expect(useStore.getState().workoutSessions).toHaveLength(0);
    useStore.getState().startWorkout('Accidental replacement');
    expect(useStore.getState().currentSession!.id).toBe(originalId);
    expect(useStore.getState().startScheduledWorkout(plan.workouts[1].id)).toBe(false);
    useStore.getState().cancelWorkout();
    expect(plannedWorkoutStatus(plan.workouts[0], [], '2026-10-05')).toBe('missed');
  });
  it('new runs start fresh while old sessions remain linked to their original run', () => {
    const plan = schedule();
    useStore.getState().startScheduledWorkout(plan.workouts[0].id); finish();
    useStore.getState().scheduleProgram(testProgram.id, { ...options, startDate: '2026-11-01' });
    const state = useStore.getState();
    expect(state.trainingPlans[0].archivedAt).not.toBeNull();
    expect(state.trainingPlans[1].id).not.toBe(plan.id);
    expect(completedScheduledSession(state.workoutSessions, state.trainingPlans[1].workouts[0].id)).toBeUndefined();
    expect(state.workoutSessions).toHaveLength(1);
  });
  it('reschedules just one missed occurrence and skips/restores without shifting the plan', () => {
    const plan = schedule();
    useStore.getState().rescheduleWorkout(plan.workouts[0].id, '2026-10-06', '17:30');
    useStore.getState().skipPlannedWorkout(plan.workouts[1].id, true);
    let workouts = useStore.getState().trainingPlans[0].workouts;
    expect(workouts.map((workout) => workout.date)).toEqual(['2026-10-06', '2026-10-07', '2026-10-11', '2026-10-14']);
    expect(trainingCalendarEvents(useStore.getState().trainingPlans, [])).toHaveLength(3);
    expect(useStore.getState().startScheduledWorkout(workouts[1].id)).toBe(false);
    useStore.getState().skipPlannedWorkout(workouts[1].id, false);
    workouts = useStore.getState().trainingPlans[0].workouts;
    expect(workouts[1].skipped).toBe(false);
  });
  it('keeps scheduled prescriptions stable after editing the original program', () => {
    const plan = schedule();
    const edited = structuredClone(testProgram); edited.blocks[0].weeks[0].days[0].exercises[0].sets = 5;
    useStore.getState().saveProgram(edited);
    expect(plan.workouts[0].exercises[0].sets).toBe(3);
    expect(useStore.getState().getBlockWeekDays(testProgram.id, 0, 0)[0].exercises[0].sets).toBe(5);
  });
  it('round-trips programs, plans and session origins through cloud projection and reset', () => {
    const plan = schedule(); useStore.getState().startScheduledWorkout(plan.workouts[0].id); finish();
    const payload = useStore.getState().getCloudSyncData();
    expect(undefinedPaths(payload)).toEqual([]);
    useStore.getState().resetStore();
    expect(useStore.getState().customPrograms).toEqual([]); expect(useStore.getState().trainingPlans).toEqual([]);
    useStore.getState().loadFromCloud(JSON.parse(JSON.stringify(payload)));
    expect(useStore.getState().customPrograms).toHaveLength(1);
    expect(completedScheduledSession(useStore.getState().workoutSessions, plan.workouts[0].id)).toBeDefined();
  });
  it('undoes completion when its actual workout log is deleted', () => {
    const plan = schedule(); useStore.getState().startScheduledWorkout(plan.workouts[0].id); finish();
    useStore.getState().deleteWorkoutSession(useStore.getState().workoutSessions[0].id);
    expect(plannedWorkoutStatus(plan.workouts[0], useStore.getState().workoutSessions, '2026-10-04')).toBe('planned');
  });
  it('parses rest units correctly and produces Firestore-safe freestyle and routine workouts', () => {
    expect(parseRestSeconds('90 sec')).toBe(90); expect(parseRestSeconds('1.5 min')).toBe(90); expect(parseRestSeconds('2-3 min')).toBe(120);
    useStore.getState().startWorkout('Freestyle'); expect(undefinedPaths(useStore.getState().getCloudSyncData())).toEqual([]);
    useStore.getState().cancelWorkout();
    useStore.getState().startWorkoutFromRoutine(useStore.getState().routines[0].id);
    expect(undefinedPaths(useStore.getState().currentSession)).toEqual([]);
  });
  it('copies and schedules every built-in program without invalid prescriptions or undefined values', () => {
    for (const original of blockPrograms) {
      const copy = { ...structuredClone(original), id: `custom-${original.id}` };
      useStore.getState().saveProgram(copy);
      useStore.getState().scheduleProgram(copy.id, { ...options, weekdays: [0, 1, 2, 3, 4, 5, 6] });
    }
    expect(undefinedPaths(useStore.getState().getCloudSyncData())).toEqual([]);
  });
  it('rejects backwards rep ranges and keeps separate lifts separate in history', () => {
    const invalid = structuredClone(testProgram); invalid.blocks[0].weeks[0].days[0].exercises[0].repRange = '8-5';
    expect(() => useStore.getState().saveProgram(invalid)).toThrow('rep target');
    useStore.getState().startWorkoutFromBlock('Paused legs', [{ ...exercise, name: 'Paused Back Squat' }]);
    expect(useStore.getState().currentSession?.exercises[0].exercise.name).toBe('Paused Back Squat');
  });
  it('rejects nonfinite or negative set values and does not complete a set with no reps', () => {
    const plan = schedule(); useStore.getState().startScheduledWorkout(plan.workouts[0].id);
    const ex = useStore.getState().currentSession!.exercises[0], id = ex.sets[0].id;
    for (const updates of [{ weight: -5 }, { weight: Infinity }, { reps: -1 }, { rir: NaN }]) useStore.getState().updateSet(ex.id, id, updates);
    expect(useStore.getState().currentSession!.exercises[0].sets[0]).toEqual(ex.sets[0]);
    useStore.getState().updateSet(ex.id, id, { reps: 0 });
    useStore.getState().toggleSetComplete(ex.id, id);
    expect(useStore.getState().currentSession!.exercises[0].sets[0].completed).toBe(false);
  });
  it('uses planned training targets today, but actual training for past missed dates', () => {
    const plan = schedule();
    expect(trainingDates([plan], [], '2026-10-04').has('2026-10-04')).toBe(true);
    expect(trainingDates([plan], [], '2026-10-05').has('2026-10-04')).toBe(false);
    useStore.getState().skipPlannedWorkout(plan.workouts[0].id, true);
    expect(trainingDates(useStore.getState().trainingPlans, [], '2026-10-04').has('2026-10-04')).toBe(false);
  });
  it('migrates old completion ticks without treating them as logged sessions', async () => {
    const legacy = { completedBlockDays: ['minmax-0-0-0'], workoutSessions: [], routines: useStore.getState().routines };
    const migrated = await useStore.persist.getOptions().migrate!(legacy, 4);
    expect(migrated).toMatchObject({ customPrograms: [], trainingPlans: [], completedBlockDays: legacy.completedBlockDays, workoutSessions: [] });
  });
  it('logs timed holds as seconds without turning them into rep records', () => {
    useStore.getState().startWorkoutFromBlock('Hold', [{ ...exercise, name: 'Squat Walk-out', sets: 1, repRange: '10s' }]);
    const ex = useStore.getState().currentSession!.exercises[0];
    expect(ex.trackingType).toBe('duration');
    expect(ex.sets[0]).toMatchObject({ durationSeconds: 10, reps: 0 });
    useStore.getState().updateSet(ex.id, ex.sets[0].id, { weight: 100, durationSeconds: 12 });
    useStore.getState().toggleSetComplete(ex.id, ex.sets[0].id); useStore.getState().endWorkout();
    expect(useStore.getState().workoutSessions[0].exercises[0].sets[0].durationSeconds).toBe(12);
    expect(useStore.getState().personalRecords).toHaveLength(0);
  });
  it('retains AMRAP and hybrid targets without inventing ten reps', () => {
    useStore.getState().startWorkoutFromBlock('Accessories', [{ ...exercise, repRange: 'AMRAP' }, { ...exercise, repRange: '3/3' }]);
    const [amrap, hybrid] = useStore.getState().currentSession!.exercises;
    expect(amrap.routineTarget?.prescription).toBe('AMRAP'); expect(amrap.sets[0].reps).toBe(0);
    expect(hybrid.routineTarget?.prescription).toBe('3/3'); expect(hybrid.sets[0].reps).toBe(6);
  });
});
