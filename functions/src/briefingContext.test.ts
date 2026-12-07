import { describe, expect, it } from 'vitest';
import { freshIphoneSnapshot, nutritionTargets, withIphoneWorkoutTime } from './briefingContext';
import { parseCalendarImport } from './calendarImport';
import type { WorkoutData } from './assistant';
const now = new Date('2026-10-05T12:00:00Z');
const zone = 'Europe/Istanbul';
const data: WorkoutData = { trainingPlans: [{ id: 'p', programName: 'Test', createdAt: now.toISOString(), workouts: [{ id: 'w', title: 'Leg Day', date: '2026-10-05', time: null, durationMinutes: null, weekNumber: 1, skipped: false, exercises: [] }] }] };
const payload = { windowStart: '2026-10-01T00:00:00Z', windowEnd: '2026-10-10T00:00:00Z', events: [{ title: 'Workout', calendarName: 'Gym', startDate: '2026-10-05T20:00:00+03:00', endDate: '2026-10-05T21:00:00+03:00', isAllDay: false }] };
const snapshot = parseCalendarImport(payload, zone, [], now);
describe('Siri iPhone context', () => {
  it('matches the unique Workout slot without mutating the saved date-only plan', () => {
    expect(withIphoneWorkoutTime(data, snapshot, zone, now).trainingPlans![0].workouts[0].time).toBe('20:00');
    expect(data.trainingPlans![0].workouts[0].time).toBeNull();
  });
  it('never guesses ambiguous, all-day, deleted or stale slots', () => {
    for (const value of [
      { ...snapshot, events: [...snapshot.events, ...snapshot.events] },
      { ...snapshot, events: snapshot.events.map(e => ({ ...e, isAllDay: true })) },
      { ...snapshot, events: snapshot.events.map(e => ({ ...e, isDeleted: true })) },
      { ...snapshot, syncedAt: '2026-10-01T00:00:00Z' },
      { ...snapshot, syncedAt: 'invalid' },
    ]) expect(withIphoneWorkoutTime(data, value, zone, now)).toBe(data);
    const multiple = { ...data, trainingPlans: [...data.trainingPlans!, ...data.trainingPlans!] };
    expect(withIphoneWorkoutTime(multiple, snapshot, zone, now)).toBe(multiple);
  });
  it('rejects future or non-covering snapshots', () => {
    expect(freshIphoneSnapshot({ ...snapshot, syncedAt: '2026-10-06T12:00:00Z' }, now)).toBe(false);
    expect(freshIphoneSnapshot({ ...snapshot, windowStart: '2026-10-06T00:00:00Z' }, now)).toBe(false);
    expect(freshIphoneSnapshot({ ...snapshot, windowEnd: now.toISOString() }, now)).toBe(false);
  });
});
describe('Siri nutrition targets', () => {
  const goals = { dailyCalories: 2500, dailyProtein: 180, trainingDayCalorieAdjustment: 300, trainingDayProteinAdjustment: 20 };
  it('agrees with training and rest-day targets and handles older settings', () => {
    expect(nutritionTargets(goals, data, '2026-10-05')).toEqual({ calories: 2800, protein: 200 });
    expect(nutritionTargets(goals, data, '2026-10-06')).toEqual({ calories: 2500, protein: 180 });
    expect(nutritionTargets({ dailyCalories: 2500, dailyProtein: 180 }, data, '2026-10-05')).toEqual({ calories: 2500, protein: 180 });
    expect(nutritionTargets(goals, { workoutSessions: [{ date: '2026-10-06', completed: true }] }, '2026-10-06').calories).toBe(2800);
  });
  it('never makes a day a training day from morning cardio alone', () => {
    const cardio = { date: '2026-10-06', completed: true, kind: 'cardio', exercises: [{ sets: [{ completed: true }] }] };
    expect(nutritionTargets(goals, { workoutSessions: [cardio] }, '2026-10-06')).toEqual({ calories: 2500, protein: 180 });
    // A cardio log never completes the planned lift, so the plan still makes today a training day.
    expect(nutritionTargets(goals, { ...data, workoutSessions: [{ ...cardio, date: '2026-10-05' }] }, '2026-10-05').calories).toBe(2800);
    expect(nutritionTargets(goals, { workoutSessions: [cardio, { date: '2026-10-06', completed: true }] }, '2026-10-06').calories).toBe(2800);
  });
  it('does not count a workout completed on a different day as training today', () => {
    const early = { ...data, workoutSessions: [{ date: '2026-10-04', completed: true, origin: { workoutId: 'w' }, exercises: [{ sets: [{ completed: true }] }] }] };
    expect(nutritionTargets(goals, early, '2026-10-05').calories).toBe(2500);
  });
});
