/** Pure, timezone-explicit server projections of the app's dated workout data. */
export function validTimezone(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: value }).format(); return true; } catch { return false; }
}

export function dateStamp(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Convert a wall-clock time to UTC. Reject nonexistent DST times rather than shifting workouts. */
export function zonedInstant(date: string, time: string, timezone: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !validTimezone(timezone)) throw new Error('Invalid workout time');
  const target = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(target)) throw new Error('Invalid workout date');
  const wall = (instant: number) => {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(instant);
    const v = (type: string) => p.find((item) => item.type === type)!.value;
    return Date.parse(`${v('year')}-${v('month')}-${v('day')}T${v('hour')}:${v('minute')}:00Z`);
  };
  let value = target;
  for (let i = 0; i < 4; i++) value += target - wall(value);
  if (wall(value) !== target || dateStamp(new Date(value), timezone) !== date) throw new Error('This time does not exist in the selected timezone');
  return new Date(value);
}

export interface PlannedWorkout { id: string; date: string; time: string | null; title: string; weekNumber: number; durationMinutes: number | null; skipped: boolean; exercises: { name?: string; exerciseName?: string }[] }
export interface Plan { id: string; programName: string; createdAt: string; archivedAt?: string | null; workouts: PlannedWorkout[] }
interface Session { date: string; name?: string; routineId?: string | null; completed: boolean; kind?: string | null; origin?: { workoutId?: string | null } | null; exercises?: { exercise?: { name: string }; sets?: { completed?: boolean; reps?: number; durationSeconds?: number }[] }[] }
interface Routine { id: string; name: string; dayOfWeek?: number[] }
export interface WorkoutData { trainingPlans?: Plan[]; workoutSessions?: Session[]; currentSession?: Session | null; routines?: Routine[] }

/** Morning cardio (`kind: 'cardio'`) is its own lane: it never completes, or counts as, the lifting workout. */
// Cardio never carries a plan origin or a routine. A cached pre-cardio client can
// leave a stale `kind: 'cardio'` on a lift's merged currentSession, so those win.
export const isLiftingSession = (session: { kind?: string | null; origin?: unknown; routineId?: string | null }) =>
  session.kind !== 'cardio' || !!session.origin || !!session.routineId;

export const isCompleted = (data: WorkoutData, id: string) => (data.workoutSessions ?? []).some((s) => isLiftingSession(s) && s.completed && s.origin?.workoutId === id && s.exercises?.some((e) => e.sets?.some((set) => set.completed)));

export function workoutBriefing(data: WorkoutData, timezone: string, now = new Date()) {
  const today = dateStamp(now, timezone);
  const dateText = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'long', month: 'long', day: 'numeric' }).format(now);
  const prefix = `Today is ${dateText}.`;
  const plan = data.trainingPlans?.find((p) => !p.archivedAt);
  const workouts = (plan?.workouts ?? []).filter((w) => w.date === today && !w.skipped).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  const current = data.currentSession;
  // An open cardio session is mentioned, but the briefing still reports the lifting plan.
  const cardioOpen = !!current && !current.completed && !isLiftingSession(current);
  const lead = current && cardioOpen ? `${prefix} ${current.name || 'Cardio'} is in progress; open TheTemple to resume it.` : prefix;
  if (current && !current.completed && !cardioOpen) return { text: `${prefix} You have ${current.name || 'a workout'} in progress. Open TheTemple to resume.${workouts.length ? ` Today's plan is ${workouts.map((w) => w.title).join(' and ')}.` : ''}`, date: today, status: 'in_progress', url: 'https://thetemple.web.app/workout' };
  if (workouts.length) {
    const next = workouts.find((w) => !isCompleted(data, w.id));
    return { text: `${lead} ${workouts.map((w) => isCompleted(data, w.id) ? `You have completed ${w.title}.` : `We have ${w.title}, week ${w.weekNumber} of ${plan!.programName}${w.time ? `, at ${w.time}` : ''}.`).join(' ')}${next ? ' Open TheTemple when you are ready to start.' : cardioOpen ? ' Your lifting is done for today.' : ' Your training is complete for today.'}`, date: today, status: next ? 'planned' : 'completed', url: next ? `https://thetemple.web.app/training/${encodeURIComponent(next.id)}` : cardioOpen ? 'https://thetemple.web.app/workout' : `https://thetemple.web.app/history?date=${today}` };
  }
  if (!plan) {
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
    const routines = (data.routines ?? []).filter((r) => r.dayOfWeek?.includes(weekday));
    if (routines.length) return { text: `${lead} ${routines.map((r) => (data.workoutSessions ?? []).some((s) => isLiftingSession(s) && s.completed && s.date === today && s.routineId === r.id) ? `You have completed ${r.name}.` : `We have ${r.name}.`).join(' ')}`, date: today, status: 'routine', url: 'https://thetemple.web.app/' };
  }
  const next = plan?.workouts.filter((w) => !w.skipped && w.date > today && !isCompleted(data, w.id)).sort((a, b) => a.date.localeCompare(b.date))[0];
  const missed = plan?.workouts.filter((w) => !w.skipped && w.date < today && !isCompleted(data, w.id)).length ?? 0;
  return { text: `${lead} No workout is scheduled today.${next ? ` Next is ${next.title} on ${next.date}.` : ''}${missed ? ` You have ${missed} missed session${missed === 1 ? '' : 's'}. Open TheTemple to reschedule or skip; your schedule has stayed fixed.` : ''}`, date: today, status: 'rest', url: 'https://thetemple.web.app/' };
}

const escapeIcs = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n|\r/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
const icsDate = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
/** RFC 5545 folds by UTF-8 octets, without splitting a multi-byte character. */
export function foldIcs(line: string): string {
  let result = ''; let length = 0;
  for (const char of line) { const size = Buffer.byteLength(char); if (length + size > 75) { result += '\r\n '; length = 1; } result += char; length += size; }
  return result;
}
export function workoutCalendar(data: WorkoutData, timezone: string, now = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TheTemple//Workout Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:TheTemple Workouts', `X-WR-TIMEZONE:${timezone}`];
  for (const plan of data.trainingPlans ?? []) for (const workout of plan.workouts) {
    const completed = isCompleted(data, workout.id);
    if (plan.archivedAt && !completed) continue;
    // Date-only plans use existing Apple events; never export duplicate placeholders.
    if (!workout.time || !workout.durationMinutes) continue;
    // Historical and future occurrences retain the same UID after a reschedule.
    const start = zonedInstant(workout.date, workout.time, timezone);
    const duration = Number.isFinite(workout.durationMinutes) && workout.durationMinutes > 0 ? workout.durationMinutes : 60;
    lines.push('BEGIN:VEVENT', `UID:${encodeURIComponent(plan.id)}-${encodeURIComponent(workout.id)}@thetemple.web.app`, `DTSTAMP:${icsDate(now)}`, `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(new Date(start.getTime() + duration * 60000))}`, `SUMMARY:${escapeIcs(`${completed ? 'Completed: ' : ''}${workout.title}`)}`, `DESCRIPTION:${escapeIcs(`${plan.programName} • Week ${workout.weekNumber}. ${completed ? 'Workout logged.' : 'Open TheTemple to start or reschedule.'}`)}`, `URL:https://thetemple.web.app/training/${encodeURIComponent(workout.id)}`, `STATUS:${workout.skipped ? 'CANCELLED' : 'CONFIRMED'}`, `TRANSP:${workout.skipped ? 'TRANSPARENT' : 'OPAQUE'}`, 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(foldIcs).join('\r\n') + '\r\n';
}
