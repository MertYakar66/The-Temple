import { dateStamp, isCompleted, isLiftingSession, type WorkoutData } from './assistant';
import type { ImportSnapshot } from './calendarImport';

export function freshIphoneSnapshot(snapshot: Partial<ImportSnapshot>, now: Date): boolean {
  const synced = Date.parse(snapshot.syncedAt ?? '');
  return Number.isFinite(synced) && synced <= now.getTime() && now.getTime() - synced <= 86400000 &&
    Date.parse(snapshot.windowStart ?? '') <= now.getTime() && Date.parse(snapshot.windowEnd ?? '') > now.getTime();
}

/** Use the same unambiguous Apple occurrence as the app, without changing the saved plan. */
export function withIphoneWorkoutTime(data: WorkoutData, snapshot: Partial<ImportSnapshot>, timezone: string, now: Date): WorkoutData {
  if (!freshIphoneSnapshot(snapshot, now)) return data;
  const today = dateStamp(now, timezone);
  const planned = (data.trainingPlans ?? []).filter((p) => !p.archivedAt).flatMap((p) => p.workouts).filter((w) => !w.skipped && w.date === today);
  const matches = (snapshot.events ?? []).filter((e) => !e.isDeleted && e.title.trim().toLowerCase() === 'workout' && dateStamp(new Date(e.startDate), timezone) === today);
  if (planned.length !== 1 || matches.length !== 1 || matches[0].isAllDay) return data;
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(matches[0].startDate));
  return { ...data, trainingPlans: data.trainingPlans?.map((p) => ({ ...p, workouts: p.workouts.map((w) => w === planned[0] ? { ...w, time } : w) })) };
}

/** Training-day targets follow the lifting lane only, like the app's `trainingDates`; cardio never counts. */
export function nutritionTargets(goals: Record<string, unknown>, workout: WorkoutData, today: string) {
  const training = (workout.workoutSessions ?? []).some((s) => isLiftingSession(s) && s.completed && s.date === today) ||
    (workout.trainingPlans ?? []).some((p) => !p.archivedAt && p.workouts.some((w) => !w.skipped && w.date === today && !isCompleted(workout, w.id)));
  const number = (key: string) => typeof goals[key] === 'number' && Number.isFinite(goals[key]) ? goals[key] as number : 0;
  return {
    calories: number('dailyCalories') + (training ? number('trainingDayCalorieAdjustment') : 0),
    protein: number('dailyProtein') + (training ? number('trainingDayProteinAdjustment') : 0),
  };
}
