import { dateStamp, isLiftingSession, type WorkoutData } from './assistant';
import type { ImportedEvent } from './calendarImport';

/**
 * A response for the on-device Shortcut, not proof that Apple accepted an edit.
 * The iPhone "Workout" event is the evening lift, so morning cardio is never written back.
 */
export function workoutWritebacks(data: WorkoutData, events: ImportedEvent[], timezone: string) {
  const sessions = (data.workoutSessions ?? []).filter((s) => isLiftingSession(s) && s.completed && s.exercises?.some((e) => e.sets?.some((set) => set.completed)));
  const days = [...new Set(sessions.map((s) => s.date))];
  return days.flatMap((day) => {
    const matches = events.filter((e) => !e.isDeleted && e.title.trim().toLowerCase() === 'workout' && dateStamp(new Date(e.startDate), timezone) === day);
    if (matches.length !== 1 || !matches[0].sourceCalendarName) return [];
    const event = matches[0];
    const summaries = sessions.filter((s) => s.date === day).map((session) => {
      const logged = (session.exercises ?? []).filter((e) => e.exercise?.name && e.sets?.some((set) => set.completed));
      const main = logged.filter((e) => /\b(bench|squat|deadlift)\b/i.test(e.exercise!.name));
      const lifts = (main.length ? main : logged.slice(0, 3)).map((e) => {
        const sets = e.sets!.filter((set) => set.completed);
        const reps = sets.map((set) => set.durationSeconds ? `${set.durationSeconds}s` : `${set.reps ?? 0}`);
        return `${e.exercise!.name}: ${reps.every((rep) => rep === reps[0]) ? `${sets.length} × ${reps[0]}` : `${sets.length} sets (${reps.join(', ')})`}`;
      });
      return [session.name || 'Workout', ...lifts].join('\n');
    });
    return [{ date: day, calendarName: event.sourceCalendarName, title: event.title,
      startDate: event.startDate, endDate: event.endDate,
      markerStart: '[TheTemple workout log]', markerEnd: '[/TheTemple workout log]',
      notesBlock: `[TheTemple workout log]\nCompleted · ${day}\n${summaries.join('\n\n')}\n[/TheTemple workout log]`,
    }];
  });
}
