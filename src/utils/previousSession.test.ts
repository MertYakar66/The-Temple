import { describe, it, expect } from 'vitest';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../types';
import type { TrainingPlan } from '../types/training';
import { minMaxProgram } from '../data/minMaxProgram';
import {
  blockExerciseId,
  completedSets,
  findPreviousExerciseSession,
  formatBlockNotes,
  formatPrescription,
  getPrescription,
  matchPreviousInstance,
  numberedCompletedSets,
  parseBlockNotes,
  prescriptionFromBlock,
  samePrescription,
  sameTarget,
  sessionWeekNumber,
} from './previousSession';

const set = (reps: number, weight: number, completed = true, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: `s-${reps}-${weight}-${Math.random()}`, reps, weight, completed, ...extra,
});

const squat = (sets: WorkoutSet[], extra: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  id: `we-${Math.random()}`,
  exerciseId: 'block-back-squat',
  exercise: { id: 'block-back-squat', name: 'Back Squat', description: '', muscleGroups: [], equipment: [], instructions: [], tips: [] },
  sets,
  restSeconds: 180,
  ...extra,
});

const session = (id: string, date: string, exercises: WorkoutExercise[], extra: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id, name: id, date, startTime: `${date}T18:00:00.000Z`, exercises, completed: true, ...extra,
});

const p = (extra: Partial<ReturnType<typeof prescriptionFromBlock>> = {}) => ({
  sets: 3, reps: '4', intensity: '80% 1RM', rir: null, note: 'Tight back.', weightKg: null, ...extra,
});

describe('parseBlockNotes', () => {
  it('splits the block notes string', () => {
    expect(parseBlockNotes('RIR: 2.5 | Last set: 75-80% 1RM | Sit back and down.')).toEqual({
      rir: '2.5', intensity: '75-80% 1RM', note: 'Sit back and down.',
    });
  });

  it('treats a plain note as the note, and empty RIR / intensity parts as empty', () => {
    expect(parseBlockNotes('Felt strong')).toEqual({ rir: null, intensity: null, note: 'Felt strong' });
    expect(parseBlockNotes(undefined)).toEqual({ rir: null, intensity: null, note: null });
    expect(parseBlockNotes('RIR:  | Last set:  | Cue')).toEqual({ rir: null, intensity: null, note: 'Cue' });
  });
});

describe('getPrescription', () => {
  it('reads the prescription back from the logged target and notes', () => {
    const legacy = squat([], {
      notes: 'Last set: 70% 1RM | Hold the same back angle.',
      routineTarget: { prescription: '8', sets: 2, reps: 8 },
    });
    expect(getPrescription(legacy)).toEqual({ sets: 2, reps: '8', intensity: '70% 1RM', rir: null, note: 'Hold the same back angle.', weightKg: null });
  });

  it('keeps a routine target weight and returns null for freestyle exercises', () => {
    expect(getPrescription(squat([], { routineTarget: { sets: 3, reps: 10, weight: 50 } }))?.weightKg).toBe(50);
    expect(getPrescription(squat([]))).toBeNull();
  });
});

describe('samePrescription / sameTarget / formatPrescription', () => {
  const a = p();

  it('ignores case and whitespace but not content', () => {
    expect(samePrescription(a, { ...a, note: '  tight   back. ' })).toBe(true);
    expect(samePrescription(a, { ...a, sets: 4 })).toBe(false);
    expect(samePrescription(a, { ...a, intensity: '75% 1RM' })).toBe(false);
    expect(samePrescription(a, null)).toBe(false);
  });

  it('treats a changed routine target weight as a different target', () => {
    expect(sameTarget(p({ weightKg: 45 }), p({ weightKg: 50 }))).toBe(false);
    expect(sameTarget(p({ weightKg: 50 }), p({ weightKg: 50, note: 'other' }))).toBe(true);
  });

  it('labels %1RM as applying to every set and other intensities as last-set techniques', () => {
    expect(formatPrescription(a)).toBe('3 × 4 @ 80% 1RM');
    expect(formatPrescription({ ...a, intensity: 'Failure', rir: '1-2' })).toBe('3 × 4 · Last set: Failure · RIR 1-2');
  });
});

describe('findPreviousExerciseSession', () => {
  const monday = session('mon', '2026-10-05', [squat([set(4, 100), set(4, 100), set(4, 100), set(4, 100)])]);
  const thursday = session('thu', '2026-10-08', [squat([set(5, 95), set(5, 95), set(5, 95)])]);

  it('picks the latest completed session by date, not array order', () => {
    expect(findPreviousExerciseSession([thursday, monday], 'block-back-squat')?.session.id).toBe('thu');
  });

  it('skips the session being logged, unfinished sessions and sessions with no completed sets of the exercise', () => {
    const inProgress = session('now', '2026-10-09', [squat([set(5, 100)])], { completed: false });
    const skipped = session('skip', '2026-10-09', [squat([set(5, 0, false)])]);
    expect(findPreviousExerciseSession([monday, thursday, inProgress, skipped], 'block-back-squat', 'thu')?.session.id).toBe('mon');
  });

  it('looks back from a given session when reviewing a completed workout', () => {
    expect(findPreviousExerciseSession([monday, thursday], 'block-back-squat', undefined, thursday)?.session.id).toBe('mon');
    expect(findPreviousExerciseSession([monday, thursday], 'block-back-squat', undefined, monday)).toBeNull();
  });

  it('returns every instance of the exercise from that session', () => {
    const fb1 = session('fb1', '2026-10-05', [squat([set(5, 110)]), squat([set(8, 95), set(8, 95)])]);
    expect(findPreviousExerciseSession([fb1], 'block-back-squat')?.instances).toHaveLength(2);
    expect(findPreviousExerciseSession([fb1], 'deadlift')).toBeNull();
  });
});

describe('matchPreviousInstance', () => {
  const topTarget = { notes: 'RIR: 2.5 | Last set: 75-80% 1RM | Top set.', routineTarget: { prescription: '5', sets: 1, reps: 5 } };
  const backOffTarget = { notes: 'Last set: 70% 1RM | Back-off.', routineTarget: { prescription: '8', sets: 2, reps: 8 } };
  const top = squat([set(5, 110)], topTarget);
  const backOff = squat([set(8, 95)], backOffTarget);
  const previous = { session: session('fb1', '2026-10-05', [top, backOff]), instances: [top, backOff] };

  it('matches by position when both days have the same number of instances', () => {
    expect(matchPreviousInstance(previous, null, 2, 2)).toEqual({ index: 1, exact: true });
  });

  it('otherwise matches the same prescription, then the same loading, and flags a fallback', () => {
    expect(matchPreviousInstance(previous, getPrescription(squat([], backOffTarget)), 1, 1)).toEqual({ index: 1, exact: true });
    const reworded = { ...getPrescription(squat([], backOffTarget))!, note: 'New wording.' };
    expect(matchPreviousInstance(previous, reworded, 1, 1)).toEqual({ index: 1, exact: true });
    expect(matchPreviousInstance(previous, p(), 1, 1)).toEqual({ index: 0, exact: false });
  });

  it('prefers matching targets to position and does not call a changed single row an exact match', () => {
    const reversed = { ...previous, instances: [backOff, top] };
    expect(matchPreviousInstance(reversed, getPrescription(top), 1, 2)).toEqual({ index: 1, exact: true });
    expect(matchPreviousInstance({ ...previous, instances: [top] }, getPrescription(backOff), 1, 1)).toEqual({ index: 0, exact: false });
  });

  it('keeps top sets with top sets when loading changes and rows are reordered', () => {
    const reversed = { ...previous, instances: [backOff, top] };
    expect(matchPreviousInstance(reversed, { ...getPrescription(top)!, intensity: '85% 1RM' }, 1, 2)).toEqual({ index: 1, exact: false });
  });
});

describe('program rows', () => {
  const row = { name: 'Back Squat', sets: 1, repRange: '5', lastSetIntensity: '75-80% 1RM', rirS1: '2.5', rirS2: 'N/A', note: 'Top set.' };

  it('round-trips the notes string a block session stores', () => {
    const prescription = prescriptionFromBlock(row);
    expect(prescription).toEqual({ sets: 1, reps: '5', intensity: '75-80% 1RM', rir: '2.5', note: 'Top set.', weightKg: null });
    expect(formatBlockNotes(prescription)).toBe('RIR: 2.5 | Last set: 75-80% 1RM | Top set.');
    expect(parseBlockNotes(formatBlockNotes(prescription))).toEqual({ rir: '2.5', intensity: '75-80% 1RM', note: 'Top set.' });
    expect(formatBlockNotes(prescriptionFromBlock({ ...row, lastSetIntensity: 'N/A', rirS1: 'N/A', note: null }))).toBeNull();
    expect(prescriptionFromBlock({ ...row, rirS1: '1', rirS2: '2' }).rir).toBe('1-2');
  });

  it('writes exactly what the app wrote before for empty customized values', () => {
    // The previous inline code tested only !== 'N/A', so empty values still produced "RIR: " / "Last set: ".
    expect(formatBlockNotes(prescriptionFromBlock({ ...row, rirS1: '', lastSetIntensity: '', note: null }))).toBe('RIR:  | Last set: ');
  });

  it('resolves the same exercise id a logged session gets', () => {
    const library = [{ id: 'bench-press', name: 'Barbell Bench Press', description: '', muscleGroups: [], equipment: [], instructions: [], tips: [] }];
    expect(blockExerciseId({ name: 'barbell bench press ' }, library)).toBe('bench-press');
    expect(blockExerciseId({ name: 'T-Bar / Pendlay Row' }, library)).toBe('block-t-bar-pendlay-row');
    expect(blockExerciseId({ name: 'Back Squat', exerciseId: 'bench-press' }, library)).toBe('bench-press');
  });
});

describe('set numbering and program weeks', () => {
  it('drops skipped sets but keeps the original set numbers', () => {
    const we = squat([set(5, 100), set(5, 0, false), set(5, 100)]);
    expect(completedSets(we)).toHaveLength(2);
    expect(numberedCompletedSets(we).map((item) => item.number)).toEqual([1, 3]);
  });

  it('counts program weeks across blocks and prefers the dated plan week', () => {
    const origin = { programId: 'minmax', blockIndex: 1, weekIndex: 1, dayIndex: 0, planId: null, workoutId: null };
    const fromBlock2 = session('b2', '2026-10-05', [], { origin });
    expect(sessionWeekNumber(fromBlock2, [], () => minMaxProgram)).toBe(minMaxProgram.blocks[0].weeks.length + 2);
    const plan = { id: 'p', workouts: [{ id: 'w1', weekNumber: 7 }] } as unknown as TrainingPlan;
    const planned = session('pl', '2026-10-05', [], { origin: { ...origin, planId: 'p', workoutId: 'w1' } });
    expect(sessionWeekNumber(planned, [plan], () => minMaxProgram)).toBe(7);
    expect(sessionWeekNumber(session('free', '2026-10-05', []), [plan], () => undefined)).toBeNull();
  });
});
