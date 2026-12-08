import { describe, expect, it } from 'vitest';
import { generateRecurrences, getEventsForDate, resolveCalendarEvent } from './calendar';
import type { CalendarEvent, RecurrenceRule } from '../types/calendar';
import { getDateStamp } from './date';
import { useCalendarStore } from '../store/useCalendarStore';

function recurring(start: Date, rule: RecurrenceRule): CalendarEvent {
  return { id: 'series', calendarId: 'personal', title: 'Training', startDate: start.toISOString(),
    endDate: new Date(start.getTime() + 3_600_000).toISOString(), recurrenceRule: rule,
    isAllDay: false, timezone: 'Europe/Istanbul', alerts: [], attendees: [], availabilityStatus: 'busy',
    createdAt: '', updatedAt: '', isDeleted: false };
}
const dates = (events: CalendarEvent[]) => events.map((event) => getDateStamp(new Date(event.startDate)));

describe('Calendar recurrence and navigation', () => {
  it('soft-deletes one occurrence, including the first, without deleting the repeating series', () => {
    useCalendarStore.getState().resetStore();
    const event = recurring(new Date(2026, 9, 4, 9), { frequency: 'daily', interval: 1, endType: 'never' });
    useCalendarStore.setState({ events: [event] });
    useCalendarStore.getState().deleteEventOccurrence(event);
    expect(getEventsForDate(useCalendarStore.getState().events, new Date(2026, 9, 4), new Set(['personal']))).toHaveLength(0);
    expect(getEventsForDate(useCalendarStore.getState().events, new Date(2026, 9, 5), new Set(['personal']))).toHaveLength(1);
    useCalendarStore.getState().deleteEvent('series_20261005');
    expect(getEventsForDate(useCalendarStore.getState().events, new Date(2026, 9, 5), new Set(['personal']))).toHaveLength(0);
    expect(useCalendarStore.getState().events.filter((item) => item.isDeleted)).toHaveLength(2);
    expect(useCalendarStore.getState().events.find((item) => item.id === 'series')?.isDeleted).toBe(false);
  });
  it('honors selected weekdays even when the original date is not one of them', () => {
    const event = recurring(new Date(2026, 9, 4, 9), { frequency: 'weekly', interval: 1, daysOfWeek: [1, 3], endType: 'after_count', endCount: 3 });
    expect(dates(generateRecurrences(event, new Date(2026, 9, 1), new Date(2026, 9, 31)))).toEqual(['2026-10-05', '2026-10-07', '2026-10-12']);
  });
  it('anchors monthly dates without drifting after a short month', () => {
    const event = recurring(new Date(2026, 0, 31, 9), { frequency: 'monthly', interval: 1, endType: 'never' });
    expect(dates(generateRecurrences(event, new Date(2026, 0, 1), new Date(2026, 4, 1)))).toEqual(['2026-01-31', '2026-03-31']);
  });
  it('expands the second Tuesday of each month', () => {
    const event = recurring(new Date(2026, 8, 8, 9), { frequency: 'monthly', interval: 1, daysOfWeek: [2], weekOfMonth: 2, endType: 'never' });
    expect(dates(generateRecurrences(event, new Date(2026, 8, 1), new Date(2026, 10, 30)))).toEqual(['2026-09-08', '2026-10-13', '2026-11-10']);
  });
  it('keeps long-running daily recurrences visible beyond 500 past occurrences', () => {
    const event = recurring(new Date(2020, 0, 1, 9), { frequency: 'daily', interval: 1, endType: 'never' });
    expect(dates(generateRecurrences(event, new Date(2026, 9, 4), new Date(2026, 9, 4, 23, 59)))).toEqual(['2026-10-04']);
  });
  it('replaces an occurrence with its exception and respects deleted exceptions', () => {
    const event = recurring(new Date(2026, 9, 4, 9), { frequency: 'daily', interval: 1, endType: 'never' });
    const exception = { ...event, id: 'exception', recurrenceRule: null, isRecurrenceException: true, seriesMasterId: event.id,
      originalDate: new Date(2026, 9, 5, 9).toISOString(), startDate: new Date(2026, 9, 5, 10).toISOString(), endDate: new Date(2026, 9, 5, 11).toISOString() };
    expect(getEventsForDate([event, exception], new Date(2026, 9, 5), new Set(['personal'])).map((item) => item.id)).toEqual(['exception']);
    expect(getEventsForDate([event, { ...exception, isDeleted: true }], new Date(2026, 9, 5), new Set(['personal']))).toEqual([]);
    expect(getEventsForDate([{ ...event, isDeleted: true }, exception], new Date(2026, 9, 5), new Set(['personal']))).toEqual([]);
  });
  it('resolves a generated occurrence for the detail screen', () => {
    const event = recurring(new Date(2026, 9, 4, 9), { frequency: 'daily', interval: 1, endType: 'never' });
    const resolved = resolveCalendarEvent([event], 'series_20261005');
    expect(resolved?.startDate).toBe(new Date(2026, 9, 5, 9).toISOString());
    expect(resolveCalendarEvent([event], 'series_20269999')).toBeUndefined();
  });
  it('handles invalid intervals without hanging and includes the full recurrence end date', () => {
    const invalid = recurring(new Date(2026, 9, 4, 9), { frequency: 'daily', interval: 0, endType: 'never' });
    expect(generateRecurrences(invalid, new Date(2026, 9, 1), new Date(2026, 9, 9))).toEqual([]);
    const valid = { ...invalid, recurrenceRule: { frequency: 'daily' as const, interval: 1, endType: 'on_date' as const, endDate: '2026-10-05' } };
    expect(dates(generateRecurrences(valid, new Date(2026, 9, 1), new Date(2026, 9, 9)))).toEqual(['2026-10-04', '2026-10-05']);
  });
});
