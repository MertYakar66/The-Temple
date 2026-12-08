import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from './useStore';
import type { BlockProgram } from '../data/minMaxProgram';
import { powerbuildingProgram } from '../data/powerbuildingProgram';

// A small built-in program whose "code" the tests can change, like a seed update.
const builtIn = vi.hoisted(() => ({ program: null as BlockProgram | null }));
vi.mock('../data/blockPrograms', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../data/blockPrograms')>();
  return {
    ...actual,
    getBlockProgram: (id: string) => (id === 'test-builtin' ? builtIn.program ?? undefined : actual.getBlockProgram(id)),
  };
});

const exercise = { name: 'Back Squat', sets: 3, repRange: '5', rirS1: '2', rirS2: 'N/A', rest: '3 min', warmup: '2', lastSetIntensity: '80% 1RM', note: 'Old note.' };
const week = (weekNumber: number) => ({
  weekNumber, label: `Week ${weekNumber}`, days: [
    { dayName: 'Leg Day', exercises: [{ ...exercise }] },
    { dayName: 'Upper Day', exercises: [{ ...exercise, name: 'Bench Press' }] },
  ],
});
const program: BlockProgram = {
  id: 'test-builtin', name: 'Refresh cycle', frequency: '2 days / week', programNotes: [], warmupProtocol: '',
  blocks: [{ blockNumber: 1, blockName: 'Strength', weeks: [week(1), week(2)] }],
};

function undefinedPaths(value: unknown, path = ''): string[] {
  if (value === undefined) return [path];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, item]) => undefinedPaths(item, `${path}.${key}`));
}

function logWorkout(workoutId: string) {
  expect(useStore.getState().startScheduledWorkout(workoutId)).toBe(true);
  const session = useStore.getState().currentSession!;
  useStore.getState().toggleSetComplete(session.exercises[0].id, session.exercises[0].sets[0].id);
  useStore.getState().endWorkout();
}

/** Ship a new version of the built-in program: corrected notes and a third week. */
function updateBuiltIn() {
  const edited = structuredClone(program);
  edited.blocks[0].weeks.forEach((w) => w.days.forEach((day) => day.exercises.forEach((e) => { e.note = 'Corrected note.'; })));
  edited.blocks[0].weeks.push(week(3));
  builtIn.program = edited;
}

describe('refreshing an active plan from its program', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 4, 12)); // Sun Oct 4
    builtIn.program = structuredClone(program);
    useStore.getState().resetStore();
    useStore.getState().scheduleProgram(program.id, { startDate: '2026-10-04', weekdays: [0, 3] }); // Sun + Wed
  });
  afterEach(() => vi.useRealTimers());

  it('updates only upcoming, unlogged workouts, keeps ids and dates, and adds new weeks on the usual days', () => {
    const plan = useStore.getState().trainingPlans[0];
    logWorkout(plan.workouts[0].id); // Week 1 Leg Day, logged on Oct 4
    vi.setSystemTime(new Date(2026, 9, 12, 12)); // Mon Oct 12: Week 2 Leg Day (Oct 11) is now missed
    updateBuiltIn();
    const sessionsBefore = structuredClone(useStore.getState().workoutSessions);

    const result = useStore.getState().refreshTrainingPlan(plan.id);
    const after = useStore.getState().trainingPlans[0];

    expect(result.updated.map((w) => w.date)).toEqual(['2026-10-14']); // only Week 2 Upper Day
    expect(result.appended.map((w) => [w.date, w.title, w.weekNumber])).toEqual([
      ['2026-10-18', 'Leg Day', 3],
      ['2026-10-21', 'Upper Day', 3],
    ]);
    expect(result.appended.every((w) => w.time === null && w.durationMinutes === null)).toBe(true);
    // Existing workouts keep their identity and dates; past/logged/missed ones keep their exercises.
    expect(after.workouts.slice(0, 4).map((w) => [w.id, w.date])).toEqual(plan.workouts.map((w) => [w.id, w.date]));
    expect(after.workouts[0].exercises[0].note).toBe('Old note.'); // logged
    expect(after.workouts[1].exercises[0].note).toBe('Old note.'); // past (Oct 7)
    expect(after.workouts[2].exercises[0].note).toBe('Old note.'); // missed (Oct 11)
    expect(after.workouts[3].exercises[0].note).toBe('Corrected note.');
    // Logged sessions are untouched and the cloud payload stays Firestore-safe.
    expect(useStore.getState().workoutSessions).toEqual(sessionsBefore);
    expect(undefinedPaths(useStore.getState().getCloudSyncData())).toEqual([]);
    // Nothing left to do afterwards.
    const again = useStore.getState().previewTrainingPlanRefresh(plan.id);
    expect(again.updated).toHaveLength(0);
    expect(again.appended).toHaveLength(0);
  });

  it('leaves customized weeks alone and refuses to run during a workout', () => {
    const plan = useStore.getState().trainingPlans[0];
    updateBuiltIn();
    useStore.setState((state) => ({
      blockCustomizations: { ...state.blockCustomizations, weekOverrides: { [`${program.id}-0-1`]: structuredClone(program.blocks[0].weeks[1].days) } },
    }));
    const preview = useStore.getState().previewTrainingPlanRefresh(plan.id);
    expect(preview.skippedCustomized.map((w) => w.weekNumber)).toEqual([2, 2]);
    expect(preview.updated.map((w) => w.weekNumber)).toEqual([1, 1]);
    expect(useStore.getState().trainingPlans[0]).toBe(plan); // preview writes nothing

    useStore.getState().startScheduledWorkout(plan.workouts[1].id);
    expect(() => useStore.getState().refreshTrainingPlan(plan.id)).toThrow(/current workout/);
  });

  it('moves an added workout to the next free training day instead of dropping it, and reports what cannot be placed', () => {
    const plan = useStore.getState().trainingPlans[0];
    updateBuiltIn(); // adds week 3: Sun Oct 18 + Wed Oct 21
    useStore.getState().rescheduleWorkout(plan.workouts[3].id, '2026-10-18'); // week 2 Upper Day now sits on week 3's first day
    const result = useStore.getState().refreshTrainingPlan(plan.id);
    expect(result.appended.map((w) => [w.title, w.date])).toEqual([['Leg Day', '2026-10-21']]);
    expect(result.unplaced).toEqual([{ title: 'Upper Day', weekNumber: 3, reason: 'every training day of week 3 is already taken' }]);
  });

  it('adds days that are already past as missed workouts rather than losing them', () => {
    const plan = useStore.getState().trainingPlans[0];
    vi.setSystemTime(new Date(2026, 9, 20, 12)); // Tue Oct 20, inside week 3
    updateBuiltIn();
    const result = useStore.getState().refreshTrainingPlan(plan.id);
    expect(result.appended.map((w) => w.date)).toEqual(['2026-10-18', '2026-10-21']);
    expect(useStore.getState().previewTrainingPlanRefresh(plan.id).appended).toHaveLength(0);
  });

  it('does nothing when the plan already matches its program', () => {
    const plan = useStore.getState().trainingPlans[0];
    const result = useStore.getState().refreshTrainingPlan(plan.id);
    expect(result.updated).toHaveLength(0);
    expect(result.appended).toHaveLength(0);
    expect(useStore.getState().trainingPlans[0]).toBe(plan);
  });
});

describe('plans of custom programs', () => {
  afterEach(() => vi.useRealTimers());

  it('are never refreshed: deleting or reordering their weeks would shift prescriptions', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 4, 12));
    useStore.getState().resetStore();
    const custom = { ...structuredClone(program), id: 'custom-cycle' };
    useStore.getState().saveProgram(custom);
    useStore.getState().scheduleProgram(custom.id, { startDate: '2026-10-04', weekdays: [0, 3] });
    const plan = useStore.getState().trainingPlans[0];
    const edited = structuredClone(custom);
    edited.blocks[0].weeks.push(week(3));
    edited.blocks[0].weeks[2].days.forEach((day) => day.exercises.forEach((e) => { e.sets = 5; }));
    edited.blocks[0].weeks.splice(1, 1); // delete week 2: old week 3 slides into its place with the same day names
    useStore.getState().saveProgram(edited);

    const result = useStore.getState().refreshTrainingPlan(plan.id);
    expect(result.updated).toHaveLength(0);
    expect(result.appended).toHaveLength(0);
    expect(useStore.getState().trainingPlans[0]).toBe(plan);
  });
});

describe('refreshing a PowerBuilding plan scheduled before weeks 10-11 existed', () => {
  afterEach(() => vi.useRealTimers());

  it('adds Weeks 10 and 11 on the same days a fresh schedule would use, and refreshes stale notes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 6, 12)); // Tue Oct 6
    useStore.getState().resetStore();
    useStore.getState().scheduleProgram('powerbuilding', { startDate: '2026-10-05', weekdays: [1, 2, 3, 4, 5, 6] });
    const fresh = useStore.getState().trainingPlans[0];
    // Recreate the owner's situation: an old snapshot without weeks 10/11 and with older notes.
    const old = {
      ...fresh,
      programName: 'Jeff Nippard 5-6x PowerBuilding Phase 1',
      workouts: fresh.workouts.filter((w) => w.weekNumber <= 9).map((w) => ({
        ...w, exercises: w.exercises.map((e) => ({ ...e, note: 'Old generic note.' })),
      })),
    };
    useStore.setState({ trainingPlans: [old] });

    const result = useStore.getState().refreshTrainingPlan(old.id);
    const expected = fresh.workouts.filter((w) => w.weekNumber >= 10);
    expect(result.appended.map((w) => [w.date, w.title, w.weekNumber])).toEqual(expected.map((w) => [w.date, w.title, w.weekNumber]));
    expect(result.appended.map((w) => w.title)).toEqual(['Squat Test', 'Bench Test', 'Deadlift Test', 'Lower 1', 'Upper 1', 'Lower 2', 'Upper 2']);
    expect(result.unplaced).toEqual([]);
    const after = useStore.getState().trainingPlans[0];
    expect(after.programName).toBe(powerbuildingProgram.name);
    // Monday's (past) workout keeps its old snapshot; today's and later get the program's notes.
    expect(after.workouts[0].exercises[0].note).toBe('Old generic note.');
    expect(after.workouts[1].exercises[0].note).toBe(powerbuildingProgram.blocks[0].weeks[0].days[1].exercises[0].note);
    expect(undefinedPaths(useStore.getState().getCloudSyncData())).toEqual([]);
  });
});
