import { describe, it, expect } from 'vitest';
import { dateStamp, zonedInstant, workoutBriefing, workoutCalendar, isLiftingSession, foldIcs, type WorkoutData, type Plan } from './assistant';
import { parseCalendarImport } from './calendarImport';
import { agendaToday, type AgendaEvent } from './agenda';

const now = new Date('2026-10-04T09:00:00Z');
const plan: Plan = { id: 'plan', programName: 'My program', createdAt: now.toISOString(), archivedAt: null, workouts: [
  { id: 'leg-1', title: 'Leg Day', date: '2026-10-04', time: '18:00', durationMinutes: 75, weekNumber: 1, exercises: [], skipped: false },
  { id: 'leg-2', title: 'Leg Day', date: '2026-10-11', time: '18:00', durationMinutes: 75, weekNumber: 2, exercises: [], skipped: false },
] };
const data: WorkoutData = { trainingPlans: [plan], workoutSessions: [] };
describe('timezone and Siri workout projections', () => {
  it('uses the local date across UTC midnight', () => {
    expect(dateStamp(new Date('2026-10-03T22:00:00Z'), 'Europe/Istanbul')).toBe('2026-10-04');
    expect(dateStamp(new Date('2026-10-04T02:00:00Z'), 'America/New_York')).toBe('2026-10-03');
  });
  it('speaks the dated plan and correct weekday', () => {
    const result = workoutBriefing(data, 'Europe/Istanbul', now);
    expect(result.text).toContain('Sunday, October 4'); expect(result.text).toContain('Leg Day, week 1');
    expect(result.url).toContain('/training/leg-1');
  });
  it('tracks completion by occurrence, requiring an actually logged set', () => {
    const sessions = [{ date: '2026-10-04', completed: true, origin: { workoutId: 'leg-1' }, exercises: [{ sets: [{ completed: true }] }] }];
    expect(workoutBriefing({ ...data, workoutSessions: sessions }, 'Europe/Istanbul', now).status).toBe('completed');
    expect(workoutBriefing({ ...data, workoutSessions: sessions }, 'Europe/Istanbul', new Date('2026-10-11T09:00:00Z')).status).toBe('planned');
    expect(workoutBriefing({ ...data, workoutSessions: [{ ...sessions[0], exercises: [] }] }, 'Europe/Istanbul', now).status).toBe('planned');
  });
  it('resumes in-progress sessions and keeps missed dates fixed', () => {
    expect(workoutBriefing({ ...data, currentSession: { date: '2026-10-03', name: 'Upper', completed: false } }, 'Europe/Istanbul', now).text).toContain('Upper in progress');
    const missed = workoutBriefing(data, 'Europe/Istanbul', new Date('2026-10-05T09:00:00Z'));
    expect(missed.status).toBe('rest'); expect(missed.text).toContain('1 missed session'); expect(missed.text).toContain('2026-10-11');
  });
  it('does not fall back to routines on a program rest day', () => {
    expect(workoutBriefing({ ...data, routines: [{ id: 'r', name: 'Wrong routine', dayOfWeek: [1] }] }, 'Europe/Istanbul', new Date('2026-10-05T09:00:00Z')).text).not.toContain('Wrong routine');
  });
  it('converts DST and fractional offset zones; rejects DST gaps', () => {
    expect(zonedInstant('2026-07-04', '18:00', 'America/New_York').toISOString()).toBe('2026-07-04T22:00:00.000Z');
    expect(zonedInstant('2026-12-04', '18:00', 'America/New_York').toISOString()).toBe('2026-12-04T23:00:00.000Z');
    expect(zonedInstant('2026-10-04', '18:00', 'Asia/Kathmandu').toISOString()).toBe('2026-10-04T12:15:00.000Z');
    expect(() => zonedInstant('2026-03-08', '02:30', 'America/New_York')).toThrow();
  });
});
describe('morning cardio is not the lifting workout', () => {
  const tz = 'Europe/Istanbul';
  const cardio = { date: '2026-10-04', name: 'Morning cardio', kind: 'cardio', completed: true, exercises: [{ exercise: { name: 'Incline Treadmill Walk' }, sets: [{ completed: true, durationSeconds: 1800 }] }] };
  it('never completes a planned lift from a cardio session', () => {
    const sessions = [cardio];
    const result = workoutBriefing({ ...data, workoutSessions: sessions }, tz, now);
    expect(result.status).toBe('planned'); expect(result.text).toContain('Leg Day, week 1'); expect(result.text).not.toContain('completed');
    expect(workoutCalendar({ ...data, workoutSessions: sessions }, tz, now)).not.toContain('Completed: ');
  });
  it('treats a cardio marker on a session with a plan origin as a stale merge: it is the lift', () => {
    // Cardio never has an origin; a cached pre-cardio client can leave kind: 'cardio' on its lift.
    const sessions = [{ ...cardio, name: 'Leg Day', origin: { workoutId: 'leg-1' } }];
    expect(isLiftingSession(sessions[0])).toBe(true);
    expect(workoutBriefing({ ...data, workoutSessions: sessions }, tz, now).status).toBe('completed');
  });
  it('says the lifting is done, not all training, while cardio is still open', () => {
    const lift = { date: '2026-10-04', name: 'Leg Day', completed: true, origin: { workoutId: 'leg-1' }, exercises: [{ exercise: { name: 'Squat' }, sets: [{ completed: true, reps: 5 }] }] };
    const result = workoutBriefing({ ...data, workoutSessions: [lift], currentSession: { ...cardio, completed: false } }, tz, now);
    expect(result.text).toContain('Morning cardio is in progress');
    expect(result.text).toContain('Your lifting is done for today.');
    expect(result.text).not.toContain('Your training is complete');
    expect(result.url).toBe('https://thetemple.web.app/workout');
  });
  it('mentions an open cardio session but still reports the lifting plan', () => {
    const result = workoutBriefing({ ...data, currentSession: { ...cardio, completed: false } }, tz, now);
    expect(result.status).toBe('planned');
    expect(result.text).toContain('Morning cardio is in progress; open TheTemple to resume it.');
    expect(result.text).toContain('We have Leg Day, week 1 of My program');
    expect(result.url).toContain('/training/leg-1');
    const lifting = workoutBriefing({ ...data, currentSession: { date: '2026-10-04', name: 'Leg Day', completed: false } }, tz, now);
    expect(lifting.status).toBe('in_progress');
  });
  it('does not mark a routine done from a cardio session', () => {
    const routines = [{ id: 'r', name: 'Push Day', dayOfWeek: [0] }];
    expect(workoutBriefing({ routines, workoutSessions: [cardio] }, tz, now).text).toContain('We have Push Day.');
    expect(workoutBriefing({ routines, workoutSessions: [{ ...cardio, kind: undefined, routineId: 'r' }] }, tz, now).text).toContain('You have completed Push Day.');
    // A routine id means a lift: a stale cardio marker from an old-client merge does not hide it.
    expect(workoutBriefing({ routines, workoutSessions: [{ ...cardio, routineId: 'r' }] }, tz, now).text).toContain('You have completed Push Day.');
  });
});
describe('iCalendar subscription', () => {
  it('emits UTC times, stable UIDs, CRLF and links after rescheduling', () => {
    const original = workoutCalendar(data, 'Europe/Istanbul', now);
    const moved = workoutCalendar({ trainingPlans: [{ ...plan, workouts: [{ ...plan.workouts[0], date: '2026-10-06' }] }] }, 'Europe/Istanbul', now);
    expect(original).toContain('DTSTART:20261004T150000Z\r\nDTEND:20261004T161500Z');
    expect(moved).toContain('UID:plan-leg-1@thetemple.web.app'); expect(moved).toContain('DTSTART:20261006T150000Z');
    expect(original).toContain('URL:https://thetemple.web.app/training/leg-1');
  });
  it('cancels skipped workouts and excludes archived unfinished plans', () => {
    expect(workoutCalendar({ trainingPlans: [{ ...plan, workouts: [{ ...plan.workouts[0], skipped: true }] }] }, 'UTC', now)).toContain('STATUS:CANCELLED');
    expect(workoutCalendar({ trainingPlans: [{ ...plan, archivedAt: now.toISOString() }] }, 'UTC', now)).not.toContain('BEGIN:VEVENT');
  });
  it('escapes calendar injection and folds by UTF-8 bytes', () => {
    const output = workoutCalendar({ trainingPlans: [{ ...plan, workouts: [{ ...plan.workouts[0], title: 'Leg; Day,\nBEGIN:VEVENT' }] }] }, 'UTC', now);
    expect(output).toContain('SUMMARY:Leg\\; Day\\,\\nBEGIN:VEVENT');
    const folded = foldIcs('SUMMARY:' + '🏋️İ'.repeat(50));
    expect(folded.split('\r\n').every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe('SUMMARY:' + '🏋️İ'.repeat(50));
  });
});
const appointment = { startDate: '2026-10-04T18:00:00+03:00', endDate: '2026-10-04T19:00:00+03:00', title: 'Meeting', calendarName: 'Personal', isAllDay: false };
const payload = { windowStart: '2026-10-04T00:00:00+03:00', windowEnd: '2026-11-03T00:00:00+03:00', events: [appointment] };
describe('appointment snapshots', () => {
  it('rejects a future window or one that has already ended before replacing today’s snapshot', () => {
    expect(() => parseCalendarImport({ ...payload, events: [], windowStart: '2026-10-04T12:00:00Z' }, 'UTC', [], now)).toThrow('must cover today');
    expect(() => parseCalendarImport({ ...payload, events: [], windowEnd: now.toISOString() }, 'UTC', [], now)).toThrow('must cover today');
  });
  it('normalizes dates, deduplicates retries and soft-deletes removed/moved appointments', () => {
    const first = parseCalendarImport(payload, 'Europe/Istanbul', [], now);
    const second = parseCalendarImport(payload, 'Europe/Istanbul', first.events, now);
    expect(second.events).toHaveLength(1); expect(second.events[0].startDate).toBe('2026-10-04T15:00:00.000Z');
    const moved = parseCalendarImport({ ...payload, events: [{ ...appointment, startDate: '2026-10-04T18:30:00+03:00' }] }, 'Europe/Istanbul', first.events, now);
    expect(moved.events.filter((e) => !e.isDeleted)).toHaveLength(1); expect(moved.events[0].isDeleted).toBe(true);
    expect(parseCalendarImport({ ...payload, events: [] }, 'Europe/Istanbul', first.events, now).events[0].isDeleted).toBe(true);
  });
  it('defaults to Busy without importing private notes', () => {
    const out = parseCalendarImport({ ...payload, events: [{ ...appointment, title: null, notes: 'SECRET' }] }, 'Europe/Istanbul', [], now);
    expect(out.events[0].title).toBe('Busy'); expect(JSON.stringify(out)).not.toContain('SECRET');
  });
  it.each([
    { ...payload, events: [{ ...appointment, calendarName: 'TheTemple Workouts' }] },
    { ...payload, events: [{ ...appointment, startDate: '2026-10-04T18:00:00' }] },
    { ...payload, events: [{ ...appointment, endDate: '2026-10-03T18:00:00Z' }] },
    { ...payload, events: [{ ...appointment, isAllDay: 'false' }] },
    { ...payload, events: '[]' },
    { ...payload, events: Array(501).fill(appointment) },
    { ...payload, windowEnd: '2027-10-04T00:00:00Z' },
  ])('rejects malformed, oversized and looped imports', (body) => expect(() => parseCalendarImport(body, 'UTC', [], now)).toThrow());
});
const event: AgendaEvent = { id: 'e', title: 'Appointment', calendarId: 'c', startDate: '2026-09-27T15:00:00Z', endDate: '2026-09-27T16:00:00Z', timezone: 'Europe/Istanbul', recurrenceRule: { frequency: 'weekly', interval: 1, daysOfWeek: [0], endType: 'never' } };
describe('server agenda', () => {
  it('expands repeats and honors deleted exceptions and hidden calendars', () => {
    expect(agendaToday({ events: [event] }, [], 'Europe/Istanbul', now)[0].startDate).toBe('2026-10-04T15:00:00.000Z');
    expect(agendaToday({ events: [event, { ...event, id: 'exception', isRecurrenceException: true, isDeleted: true, seriesMasterId: 'e', originalDate: '2026-10-04T15:00:00.000Z' }] }, [], 'Europe/Istanbul', now)).toHaveLength(0);
    expect(agendaToday({ events: [event], calendars: [{ id: 'c', isVisible: false }] }, [], 'Europe/Istanbul', now)).toHaveLength(0);
  });
  it('honors count and until without resetting on new weeks', () => {
    expect(agendaToday({ events: [{ ...event, recurrenceRule: { ...event.recurrenceRule!, endType: 'after_count', endCount: 1 } }] }, [], 'Europe/Istanbul', now)).toHaveLength(0);
    expect(agendaToday({ events: [{ ...event, recurrenceRule: { ...event.recurrenceRule!, endType: 'on_date', endDate: '2026-10-03' } }] }, [], 'Europe/Istanbul', now)).toHaveLength(0);
  });
  it('includes overlapping overnight appointments and excludes exclusive all-day ends', () => {
    const external = [{ ...event, recurrenceRule: null, startDate: '2026-10-03T22:00:00Z', endDate: '2026-10-03T23:00:00Z' }];
    expect(agendaToday({}, external, 'Europe/Istanbul', now)).toHaveLength(1);
    expect(agendaToday({}, [{ ...external[0], endDate: '2026-10-03T21:00:00Z' }], 'Europe/Istanbul', now)).toHaveLength(0);
  });
  it('keeps recurring all-day ends at midnight over daylight saving changes', () => {
    const allDay = { ...event, timezone: 'America/New_York', isAllDay: true, startDate: '2026-03-01T05:00:00Z', endDate: '2026-03-02T05:00:00Z' };
    const result = agendaToday({ events: [allDay] }, [], 'America/New_York', new Date('2026-03-08T12:00:00Z'));
    expect(result[0].startDate).toBe('2026-03-08T05:00:00.000Z');
    expect(result[0].endDate).toBe('2026-03-09T04:00:00.000Z');
  });
});
