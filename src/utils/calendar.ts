/**
 * calendar utils — recurrence engine + view-grid helpers.
 *
 * Expansion honors weekday selections, monthly anchors, bounded series,
 * and edited/deleted occurrences. The same projection feeds views and Home.
 *
 * Cloud Functions don't currently call this; Batch 5 will either share
 * it or extract a server-safe variant.
 */
import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  addDays,
  addWeeks,
  addMonths,
  addMinutes,
  format,
  parseISO,
  setHours,
  setMinutes,
  differenceInMinutes,
  differenceInCalendarDays, startOfDay, endOfDay, isValid,
} from 'date-fns';
import type { CalendarEvent } from '../types/calendar';

/**
 * Get all dates to display in a month grid (includes days from prev/next months)
 */
export function getMonthGridDates(year: number, month: number, weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6 = 1): Date[] {
  const monthStart = startOfMonth(new Date(year, month));
  const monthEnd = endOfMonth(monthStart);
  const gridStart = startOfWeek(monthStart, { weekStartsOn });
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn });
  return eachDayOfInterval({ start: gridStart, end: gridEnd });
}

/**
 * Get week dates from a reference date
 */
export function getWeekDates(date: Date, weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6 = 1): Date[] {
  const start = startOfWeek(date, { weekStartsOn });
  return eachDayOfInterval({ start, end: addDays(start, 6) });
}

/**
 * Get weekday headers
 */
export function getWeekdayHeaders(weekStartsOn: number = 1): string[] {
  const base = new Date(2024, 0, 7); // Known Sunday
  const headers: string[] = [];
  for (let i = 0; i < 7; i++) {
    headers.push(format(addDays(base, (weekStartsOn + i) % 7), 'EEE'));
  }
  return headers;
}

/**
 * Generate occurrences of a recurring event within a date range
 */
export function generateRecurrences(event: CalendarEvent, rangeStart: Date, rangeEnd: Date, maxOccurrences = 500): CalendarEvent[] {
  const rule = event.recurrenceRule;
  if (!rule) return [event];
  const anchor = parseISO(event.startDate);
  const duration = parseISO(event.endDate).getTime() - anchor.getTime();
  if (!isValid(anchor) || !isValid(rangeStart) || !isValid(rangeEnd) || !Number.isInteger(rule.interval) || rule.interval < 1 || duration < 0 || !Number.isFinite(duration)) return [];
  const until = rule.endType === 'on_date' && rule.endDate ? endOfDay(parseISO(rule.endDate)) : null;
  const limit = rule.endType === 'after_count' ? Math.max(0, rule.endCount ?? 0) : Infinity;
  const occurrences: CalendarEvent[] = [];
  let count = 0;
  // For unbounded series, skip directly near the visible range. Count-limited
  // series still count from DTSTART, so selecting another month never resets it.
  const elapsed = Math.max(0, differenceInCalendarDays(new Date(rangeStart.getTime() - duration), anchor));
  let period = rule.endType === 'after_count' ? 0 : Math.max(0, Math.floor(elapsed / (rule.frequency === 'daily' ? rule.interval : rule.frequency === 'weekly' ? 7 * rule.interval : rule.frequency === 'monthly' ? 31 * rule.interval : 366 * rule.interval)) - 1);
  const clock = (date: Date) => { date.setHours(anchor.getHours(), anchor.getMinutes(), anchor.getSeconds(), anchor.getMilliseconds()); return date; };
  while (occurrences.length < maxOccurrences && count < limit) {
    let candidates: Date[];
    let periodStart: Date;
    if (rule.frequency === 'daily') {
      periodStart = addDays(anchor, period * rule.interval); candidates = [periodStart];
    } else if (rule.frequency === 'weekly') {
      periodStart = addWeeks(startOfWeek(anchor, { weekStartsOn: 1 }), period * rule.interval);
      const weekdays = [...new Set(rule.daysOfWeek?.length ? rule.daysOfWeek : [anchor.getDay()])].filter((day) => Number.isInteger(day) && day >= 0 && day < 7).sort((a, b) => (a + 6) % 7 - (b + 6) % 7);
      if (!weekdays.length) return [];
      candidates = weekdays.map((day) => clock(addDays(periodStart, (day + 6) % 7)));
    } else if (rule.frequency === 'monthly') {
      periodStart = addMonths(startOfMonth(anchor), period * rule.interval);
      const month = periodStart.getMonth();
      let date: Date;
      if (rule.weekOfMonth) {
        const weekday = rule.daysOfWeek?.[0] ?? anchor.getDay();
        date = addDays(periodStart, (weekday - periodStart.getDay() + 7) % 7 + (rule.weekOfMonth - 1) * 7);
      } else {
        date = addDays(periodStart, (rule.dayOfMonth ?? anchor.getDate()) - 1);
      }
      candidates = date.getMonth() === month ? [clock(date)] : [];
    } else if (rule.frequency === 'yearly') {
      periodStart = new Date(anchor.getFullYear() + period * rule.interval, 0, 1);
      const date = new Date(periodStart.getFullYear(), anchor.getMonth(), anchor.getDate());
      candidates = date.getMonth() === anchor.getMonth() ? [clock(date)] : [];
    } else return [];
    if (!isValid(periodStart) || periodStart > rangeEnd || (until && periodStart > until)) break;
    for (const current of candidates) {
      if (current < anchor || current > rangeEnd || (until && current > until)) continue;
      if (count >= limit || occurrences.length >= maxOccurrences) break;
      count++;
      const end = new Date(current.getTime() + duration);
      if (end < rangeStart) continue;
      occurrences.push({ ...event, id: current.getTime() === anchor.getTime() ? event.id : event.id + '_' + format(current, 'yyyyMMdd'),
        startDate: current.toISOString(), endDate: end.toISOString(), seriesMasterId: event.id, originalDate: current.toISOString() });
    }
    period++;
  }
  return occurrences;
}

export function getEventsInRange(events: CalendarEvent[], rangeStart: Date, rangeEnd: Date, visibleCalendarIds: Set<string>): CalendarEvent[] {
  const exceptionKeys = new Set(events.filter((event) => event.isRecurrenceException && event.seriesMasterId && event.originalDate)
    .map((event) => event.seriesMasterId + '|' + event.originalDate));
  const deletedMasters = new Set(events.filter((event) => event.isDeleted && !event.isRecurrenceException).map((event) => event.id));
  return events.flatMap((event) => {
    if (event.isDeleted || !visibleCalendarIds.has(event.calendarId) || (event.seriesMasterId && deletedMasters.has(event.seriesMasterId))) return [];
    if (event.recurrenceRule && !event.isRecurrenceException) {
      return generateRecurrences(event, rangeStart, rangeEnd).filter((occurrence) => !exceptionKeys.has(event.id + '|' + occurrence.originalDate));
    }
    const start = parseISO(event.startDate), end = parseISO(event.endDate);
    return start <= rangeEnd && end > rangeStart ? [event] : [];
  }).sort((a, b) => parseISO(a.startDate).getTime() - parseISO(b.startDate).getTime());
}

export function getEventsForDate(events: CalendarEvent[], date: Date, visibleCalendarIds: Set<string>): CalendarEvent[] {
  return getEventsInRange(events, startOfDay(date), endOfDay(date), visibleCalendarIds)
    .sort((a, b) => Number(b.isAllDay) - Number(a.isAllDay) || parseISO(a.startDate).getTime() - parseISO(b.startDate).getTime());
}

export function resolveCalendarEvent(events: CalendarEvent[], id: string): CalendarEvent | undefined {
  const direct = events.find((event) => event.id === id && !event.isDeleted);
  if (direct) return direct;
  const match = id.match(/_(\d{4})(\d{2})(\d{2})$/);
  if (!match) return undefined;
  const date = parseISO(match[1] + '-' + match[2] + '-' + match[3]);
  if (!isValid(date)) return undefined;
  return getEventsForDate(events, date, new Set(events.map((event) => event.calendarId))).find((event) => event.id === id);
}

/**
 * Get the top position (in %) for a timed event on a day grid
 */
export function getEventTopPercent(event: CalendarEvent): number {
  const start = parseISO(event.startDate);
  return ((start.getHours() * 60 + start.getMinutes()) / 1440) * 100;
}

/**
 * Get the height (in %) for a timed event on a day grid
 */
export function getEventHeightPercent(event: CalendarEvent): number {
  const start = parseISO(event.startDate);
  const end = parseISO(event.endDate);
  const mins = differenceInMinutes(end, start);
  return Math.max((mins / 1440) * 100, 1.4); // minimum ~20min visible
}

/**
 * Create a default start/end datetime from a date and optional hour
 */
export function createDefaultEventTimes(date: Date, hour?: number, durationMinutes: number = 60) {
  const start = hour !== undefined
    ? setMinutes(setHours(new Date(date), hour), 0)
    : setMinutes(setHours(new Date(date), new Date().getHours() + 1), 0);
  const end = addMinutes(start, durationMinutes);
  return { start, end };
}

/**
 * Format time for display
 */
export function formatEventTime(dateStr: string, use24Hour: boolean = false): string {
  const date = parseISO(dateStr);
  return format(date, use24Hour ? 'HH:mm' : 'h:mm a');
}

/**
 * Search events by text
 */
export function searchEvents(events: CalendarEvent[], query: string): CalendarEvent[] {
  const lower = query.toLowerCase();
  return events.filter((e) => {
    if (e.isDeleted) return false;
    return (
      e.title.toLowerCase().includes(lower) ||
      (e.location?.toLowerCase().includes(lower)) ||
      (e.notes?.toLowerCase().includes(lower)) ||
      e.attendees.some((a) => a.name.toLowerCase().includes(lower) || a.email.toLowerCase().includes(lower))
    );
  });
}
