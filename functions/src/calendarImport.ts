import { createHash } from 'node:crypto';
import { dateStamp } from './assistant';

export const IPHONE_CALENDAR_ID = 'temple-iphone';
export interface ImportedEvent {
  id: string; calendarId: string; title: string; startDate: string; endDate: string; isAllDay: boolean;
  timezone: string; alerts: never[]; attendees: never[]; availabilityStatus: 'busy';
  notes: string; createdAt: string; updatedAt: string; isDeleted: boolean;
  sourceCalendarName: string;
}
export interface ImportedReminder { id: string; title: string; listName: string; dueDate: string; completed: boolean }
export interface ImportSnapshot { events: ImportedEvent[]; windowStart: string; windowEnd: string; syncedAt: string; reminders: ImportedReminder[] | null; remindersDate: string | null }
const instant = (value: unknown): string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T.+(Z|[+-]\d{2}:?\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) throw new Error('Dates must be ISO 8601 timestamps with a timezone offset.');
  return new Date(value).toISOString();
};
export function parseCalendarImport(raw: unknown, timezone: string, previous: ImportedEvent[] = [], now = new Date()): ImportSnapshot {
  if (!raw || typeof raw !== 'object') throw new Error('A JSON object is required.');
  const body = raw as Record<string, unknown>;
  const windowStart = instant(body.windowStart), windowEnd = instant(body.windowEnd);
  const span = Date.parse(windowEnd) - Date.parse(windowStart);
  if (span <= 0 || span > 32 * 86400000) throw new Error('Send a calendar window of at most 32 days.');
  if (Date.parse(windowStart) > now.getTime() || Date.parse(windowEnd) <= now.getTime()) throw new Error('The calendar window must cover today.');
  if (!Array.isArray(body.events) || body.events.length > 500) throw new Error('Send all events in the window, up to 500. Narrow the window if needed.');
  const syncedAt = now.toISOString();
  const byId = new Map<string, ImportedEvent>();
  for (const rawEvent of body.events) {
    if (!rawEvent || typeof rawEvent !== 'object') throw new Error('Every event must be an object.');
    const e = rawEvent as Record<string, unknown>;
    const startDate = instant(e.startDate), endDate = instant(e.endDate);
    if (endDate <= startDate || endDate <= windowStart || startDate >= windowEnd) throw new Error('Events must overlap the supplied window and end after they start.');
    if (typeof e.isAllDay !== 'boolean') throw new Error('isAllDay must be true or false.');
    if (typeof e.calendarName !== 'string' || !e.calendarName.trim() || e.calendarName.length > 200) throw new Error('Each event needs its source calendarName (max 200 characters).');
    if (/thetemple workouts/i.test(e.calendarName)) throw new Error('Exclude the TheTemple Workouts subscription to avoid importing your own workouts.');
    if (e.title != null && (typeof e.title !== 'string' || e.title.length > 300)) throw new Error('Titles must be text, at most 300 characters.');
    const title = typeof e.title === 'string' && e.title.trim() ? e.title.trim() : 'Busy';
    const baseId = `iphone-${createHash('sha256').update(JSON.stringify([e.calendarName, startDate, endDate, title])).digest('hex')}`;
    let id = baseId, duplicate = 1;
    // Keep indistinguishable occurrences separate, so matching never hides ambiguity.
    while (byId.has(id)) id = `${baseId}-${++duplicate}`;
    byId.set(id, { id, calendarId: IPHONE_CALENDAR_ID, sourceCalendarName: e.calendarName.trim(), title, startDate, endDate, isAllDay: e.isAllDay, timezone, alerts: [], attendees: [], availabilityStatus: 'busy', notes: `From iPhone calendar: ${e.calendarName}. Edit on your iPhone, then run Sync Temple Calendar.`, createdAt: previous.find((p) => p.id === id)?.createdAt ?? syncedAt, updatedAt: syncedAt, isDeleted: false });
  }
  // The Shortcut sends a complete snapshot, so moved/deleted appointments disappear.
  // Keep bounded tombstones; imported events never enter the device-owned calendar document.
  const removed = previous.filter((e) => !byId.has(e.id)).slice(-500).map((e) => ({ ...e, isDeleted: true, updatedAt: e.isDeleted ? e.updatedAt : syncedAt }));
  const reminders = parseReminders(body.reminders, body.remindersDate, timezone, now);
  return { events: [...removed, ...byId.values()], windowStart, windowEnd, syncedAt,
    reminders, remindersDate: reminders === null ? null : dateStamp(now, timezone) };
}

function parseReminders(raw: unknown, day: unknown, timezone: string, now: Date): ImportedReminder[] | null {
  if (raw === undefined) return null; // Older Shortcuts have not granted Reminders access.
  if (!Array.isArray(raw) || raw.length > 500) throw new Error('Send all reminders due today, up to 500.');
  if (day !== dateStamp(now, timezone)) throw new Error('remindersDate must be today in your connection timezone.');
  return raw.map((value, index) => {
    if (!value || typeof value !== 'object') throw new Error('Each reminder must be an object.');
    const r = value as Record<string, unknown>;
    if (typeof r.title !== 'string' || !r.title.trim() || r.title.length > 300 || typeof r.listName !== 'string' || !r.listName.trim() || r.listName.length > 200 || typeof r.completed !== 'boolean') throw new Error('Reminders need title, listName and completed (Boolean).');
    const dueDate = instant(r.dueDate);
    if (dateStamp(new Date(dueDate), timezone) !== day) throw new Error('Only reminders due today may be imported.');
    const id = `reminder-${createHash('sha256').update(JSON.stringify([r.title, r.listName, dueDate, index])).digest('hex')}`;
    return { id, title: r.title.trim(), listName: r.listName.trim(), dueDate, completed: r.completed };
  });
}
