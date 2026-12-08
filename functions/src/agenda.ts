import { dateStamp, validTimezone, zonedInstant } from './assistant';

interface Rule { frequency: string; interval: number; daysOfWeek?: number[]; dayOfMonth?: number; weekOfMonth?: number; endType: string; endDate?: string; endCount?: number }
export interface AgendaEvent { id: string; title: string; startDate: string; endDate: string; calendarId: string; isAllDay?: boolean; isDeleted?: boolean; timezone?: string; location?: string | null; recurrenceRule?: Rule | null; isRecurrenceException?: boolean; seriesMasterId?: string; originalDate?: string }
export interface CalendarData { events?: AgendaEvent[]; calendars?: { id: string; isVisible: boolean }[] }
const dayMs = 86400000;
const utcStamp = (d: Date) => dateStamp(d, 'UTC');

/** Expand in the event's own timezone; then overlap the listener's local day. */
export function agendaToday(data: CalendarData, imported: AgendaEvent[], timezone: string, now = new Date()): AgendaEvent[] {
  const today = dateStamp(now, timezone);
  const start = zonedInstant(today, '00:00', timezone).getTime();
  const tomorrow = utcStamp(new Date(Date.parse(`${today}T12:00:00Z`) + dayMs));
  const end = zonedInstant(tomorrow, '00:00', timezone).getTime();
  const events = [...(data.events ?? []), ...imported];
  const hidden = new Set((data.calendars ?? []).filter((c) => !c.isVisible).map((c) => c.id));
  const deleted = new Set(events.filter((e) => e.isDeleted && !e.isRecurrenceException).map((e) => e.id));
  const exceptions = new Set(events.filter((e) => e.isRecurrenceException && e.originalDate).map((e) => `${e.seriesMasterId}|${Date.parse(e.originalDate!)}`));
  const result: AgendaEvent[] = [];
  const append = (e: AgendaEvent) => { if (Date.parse(e.startDate) < end && Date.parse(e.endDate) > start) result.push(e); };
  for (const event of events) {
    if (event.isDeleted || hidden.has(event.calendarId) || (event.seriesMasterId && deleted.has(event.seriesMasterId))) continue;
    const rule = event.recurrenceRule;
    if (!rule || event.isRecurrenceException) { append(event); continue; }
    if (!Number.isInteger(rule.interval) || rule.interval < 1) continue;
    const zone = validTimezone(event.timezone) ? event.timezone : timezone;
    const anchor = new Date(event.startDate), duration = Date.parse(event.endDate) - anchor.getTime();
    if (!Number.isFinite(duration) || duration < 0) continue;
    const anchorDay = new Date(`${dateStamp(anchor, zone)}T00:00:00Z`);
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(anchor);
    const weekdays = rule.daysOfWeek?.length ? rule.daysOfWeek : [anchorDay.getUTCDay()];
    const max = rule.endType === 'after_count' ? rule.endCount ?? 0 : Infinity;
    let count = 0;
    // Bounded scan counts occurrences from the anchor, so COUNT never resets by month.
    const daysToEnd = Math.ceil((end - anchorDay.getTime()) / dayMs) + 2;
    for (let n = 0; n <= Math.min(daysToEnd, 366 * 150) && count < max; n++) {
      const d = new Date(anchorDay.getTime() + n * dayMs), stamp = utcStamp(d);
      if (rule.endType === 'on_date' && rule.endDate && stamp > rule.endDate.slice(0, 10)) break;
      const months = (d.getUTCFullYear() - anchorDay.getUTCFullYear()) * 12 + d.getUTCMonth() - anchorDay.getUTCMonth();
      let matches = false;
      if (rule.frequency === 'daily') matches = n % rule.interval === 0;
      if (rule.frequency === 'weekly') matches = Math.floor((n + (anchorDay.getUTCDay() + 6) % 7) / 7) % rule.interval === 0 && weekdays.includes(d.getUTCDay());
      if (rule.frequency === 'monthly') matches = months % rule.interval === 0 && (rule.weekOfMonth ? Math.floor((d.getUTCDate() - 1) / 7) + 1 === rule.weekOfMonth && d.getUTCDay() === weekdays[0] : d.getUTCDate() === (rule.dayOfMonth ?? anchorDay.getUTCDate()));
      if (rule.frequency === 'yearly') matches = (d.getUTCFullYear() - anchorDay.getUTCFullYear()) % rule.interval === 0 && d.getUTCMonth() === anchorDay.getUTCMonth() && d.getUTCDate() === anchorDay.getUTCDate();
      if (!matches) continue;
      count++;
      if (d.getTime() + duration < start - 2 * dayMs) continue;
      let occurrence: Date;
      try { occurrence = new Date(zonedInstant(stamp, clock, zone).getTime() + anchor.getUTCSeconds() * 1000 + anchor.getUTCMilliseconds()); } catch { continue; }
      if (exceptions.has(`${event.id}|${occurrence.getTime()}`)) continue;
      let occurrenceEnd = new Date(occurrence.getTime() + duration);
      if (event.isAllDay) {
        const calendarDays = Math.round((Date.parse(`${dateStamp(new Date(event.endDate), zone)}T00:00:00Z`) - anchorDay.getTime()) / dayMs);
        if (calendarDays > 0) occurrenceEnd = zonedInstant(utcStamp(new Date(d.getTime() + calendarDays * dayMs)), clock, zone);
      }
      append({ ...event, startDate: occurrence.toISOString(), endDate: occurrenceEnd.toISOString() });
    }
  }
  return result.sort((a, b) => Date.parse(a.startDate) - Date.parse(b.startDate));
}
