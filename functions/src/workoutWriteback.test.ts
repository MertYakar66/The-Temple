import { describe, expect, it } from 'vitest';
import { parseCalendarImport } from './calendarImport';
import { workoutWritebacks } from './workoutWriteback';
import { workoutCalendar, workoutBriefing, type WorkoutData } from './assistant';

const timezone = 'Europe/Istanbul';
const now = new Date('2026-10-05T09:00:00Z');
const event = { title: 'Workout', calendarName: 'Gym', startDate: '2026-10-05T20:00:00+03:00', endDate: '2026-10-05T21:00:00+03:00', isAllDay: false };
const payload = { windowStart: '2026-10-04T00:00:00+03:00', windowEnd: '2026-10-10T00:00:00+03:00', events: [event] };
const session = { date: '2026-10-05', completed: true, name: 'Leg day', origin: { workoutId: 'original-planned-date' }, exercises: [
  { exercise: { name: 'Back Squat' }, sets: [{ completed: true, reps: 5 }, { completed: true, reps: 5 }, { completed: false, reps: 8 }] },
  { exercise: { name: 'Bench Press' }, sets: [{ completed: true, reps: 8 }, { completed: true, reps: 6 }] },
  { exercise: { name: 'Calf Raise' }, sets: [{ completed: true, reps: 12 }] },
] };
const imported = (events = [event]) => parseCalendarImport({ ...payload, events }, timezone, [], now).events;

describe('existing Apple Workout occurrence summaries', () => {
  it('summarizes logged main lifts only, matching the actual training date', () => {
    const [update] = workoutWritebacks({ workoutSessions: [session] }, imported(), timezone);
    expect(update).toMatchObject({ calendarName: 'Gym', title: 'Workout', startDate: '2026-10-05T17:00:00.000Z', date: '2026-10-05' });
    expect(update.notesBlock).toContain('Completed');
    expect(update.notesBlock).toContain('Back Squat: 2 × 5');
    expect(update.notesBlock).toContain('Bench Press: 2 sets (8, 6)');
    expect(update.notesBlock).not.toContain('Calf');
    expect(workoutWritebacks({ workoutSessions: [{ ...session, date: '2026-10-04' }] }, imported(), timezone)).toEqual([]);
  });
  it('skips duplicates, ambiguous matches, missing slots and unfinished logs', () => {
    for (const events of [[], [event, event], [event, { ...event, calendarName: 'Work' }], [{ ...event, title: 'Cardio' }]]) {
      expect(workoutWritebacks({ workoutSessions: [session] }, imported(events), timezone)).toEqual([]);
    }
    expect(workoutWritebacks({ workoutSessions: [{ ...session, completed: false }] }, imported(), timezone)).toEqual([]);
    expect(workoutWritebacks({ workoutSessions: [{ ...session, exercises: [] }] }, imported(), timezone)).toEqual([]);
  });
  it('ignores morning cardio: the iPhone Workout event is the evening lift', () => {
    const cardio = { date: '2026-10-05', completed: true, name: 'Morning cardio', kind: 'cardio', exercises: [
      { exercise: { name: 'Incline Treadmill Walk' }, sets: [{ completed: true, reps: 0, durationSeconds: 1800 }] },
    ] };
    expect(workoutWritebacks({ workoutSessions: [cardio] }, imported(), timezone)).toEqual([]);
    const [update] = workoutWritebacks({ workoutSessions: [cardio, session] }, imported(), timezone);
    expect(update.notesBlock).toContain('Back Squat: 2 × 5');
    expect(update.notesBlock).not.toContain('Morning cardio');
    expect(update.notesBlock).not.toContain('Treadmill');
  });
  it('returns a stable replaceable block and excludes tomorrow', () => {
    const events = imported([event, { ...event, startDate: '2026-10-06T20:00:00+03:00', endDate: '2026-10-06T21:00:00+03:00' }]);
    const result = workoutWritebacks({ workoutSessions: [session] }, events, timezone);
    expect(result).toHaveLength(1);
    expect(workoutWritebacks({ workoutSessions: [session] }, events, timezone)).toEqual(result);
    expect(result[0].notesBlock.startsWith(result[0].markerStart)).toBe(true);
    expect(result[0].notesBlock.endsWith(result[0].markerEnd)).toBe(true);
  });
});

describe('today-only Reminders import', () => {
  const reminder = { title: 'Pack gym bag', listName: 'To-Do', dueDate: '2026-10-05T00:00:00+03:00', completed: false };
  it('distinguishes no access, empty today, and reminders with completion state', () => {
    expect(parseCalendarImport(payload, timezone, [], now).reminders).toBeNull();
    expect(parseCalendarImport({ ...payload, reminders: [], remindersDate: '2026-10-05' }, timezone, [], now).reminders).toEqual([]);
    const snapshot = parseCalendarImport({ ...payload, reminders: [reminder, { ...reminder, completed: true }], remindersDate: '2026-10-05' }, timezone, [], now);
    expect(snapshot.reminders).toHaveLength(2);
    expect(snapshot.reminders![1].completed).toBe(true);
    expect(snapshot.remindersDate).toBe('2026-10-05');
  });
  it('rejects stale snapshots, reminders outside today, invalid booleans and excessive input', () => {
    for (const extra of [
      { reminders: [], remindersDate: '2026-10-04' },
      { reminders: [{ ...reminder, dueDate: '2026-10-04T22:00:00-07:00' }], remindersDate: '2026-10-04' },
      { reminders: [{ ...reminder, dueDate: '2026-10-06T00:00:00+03:00' }], remindersDate: '2026-10-05' },
      { reminders: [{ ...reminder, completed: 'false' }], remindersDate: '2026-10-05' },
      { reminders: Array(501).fill(reminder), remindersDate: '2026-10-05' },
    ]) expect(() => parseCalendarImport({ ...payload, ...extra }, timezone, [], now)).toThrow();
  });
});

it('keeps date-only plans out of the subscription and speaks them without invented times', () => {
  const data: WorkoutData = { trainingPlans: [{ id: 'p', programName: 'Strength', createdAt: now.toISOString(), workouts: [{ id: 'w', date: '2026-10-05', title: 'Leg Day', time: null, durationMinutes: null, weekNumber: 1, skipped: false, exercises: [] }] }] };
  expect(workoutCalendar(data, timezone, now)).not.toContain('BEGIN:VEVENT');
  const speech = workoutBriefing(data, timezone, now).text;
  expect(speech).toContain('Leg Day'); expect(speech).not.toContain('null'); expect(speech).not.toContain('18:00');
});
