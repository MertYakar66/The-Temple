import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TodayReminders } from './TodayReminders';
import { useAppCalendar } from '../../hooks/useAppCalendar';
import { useStore } from '../../store/useStore';
import { useCalendarStore } from '../../store/useCalendarStore';
import type { CalendarEvent } from '../../types/calendar';
import type { IphoneReminder } from '../../contexts/IphoneCalendarContext';
const mock = vi.hoisted(() => ({ state: { connected: true, fromCache: false, error: null, snapshot: {
  syncedAt: '2026-10-05T10:00:00Z', remindersDate: '2026-10-05' as string | null, reminders: [] as IphoneReminder[] | null, events: [] as CalendarEvent[],
} } }));
vi.mock('../../contexts/IphoneCalendarContext', () => ({ IPHONE_CALENDAR_ID: 'temple-iphone', useIphoneCalendar: () => mock.state }));
vi.mock('../../hooks/useToday', () => ({ useToday: () => '2026-10-05' }));
afterEach(() => cleanup());
describe('iPhone daily assistant data', () => {
  it('distinguishes a successful empty sync from missing or yesterday’s reminders', () => {
    mock.state.snapshot.remindersDate = '2026-10-05'; mock.state.snapshot.reminders = [];
    const view = render(<MemoryRouter><TodayReminders /></MemoryRouter>);
    expect(screen.getByText(/No reminders due today in the last sync/)).toBeInTheDocument();
    mock.state.snapshot.remindersDate = '2026-10-04';
    view.rerender(<MemoryRouter><TodayReminders /></MemoryRouter>);
    expect(screen.getByText(/haven’t been received/)).toBeInTheDocument();
    mock.state.snapshot.remindersDate = null; mock.state.snapshot.reminders = null;
    view.rerender(<MemoryRouter><TodayReminders /></MemoryRouter>);
    expect(screen.getByText(/haven’t been received/)).toBeInTheDocument();
  });
  it('shows completion without an action that could change Apple Reminders', () => {
    mock.state.snapshot.remindersDate = '2026-10-05';
    mock.state.snapshot.reminders = [{ id: 'r', title: 'Pack gym bag', listName: 'To-Do', dueDate: '2026-10-05T10:00:00Z', completed: true }];
    render(<MemoryRouter><TodayReminders /></MemoryRouter>);
    expect(screen.getByText('✓ Pack gym bag')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
  it('merges a matched iPhone occurrence into the training entry without duplicate events', () => {
    useStore.getState().resetStore(); useCalendarStore.getState().resetStore();
    const startDate = new Date(2026, 9, 5, 20).toISOString(), endDate = new Date(2026, 9, 5, 21).toISOString();
    mock.state.snapshot.events = [{ id: 'phone', calendarId: 'temple-iphone', title: 'Workout', startDate, endDate, isAllDay: false, timezone: 'Europe/Istanbul', alerts: [], attendees: [], availabilityStatus: 'busy', createdAt: startDate, updatedAt: startDate, isDeleted: false }];
    useStore.setState({ trainingPlans: [{ id: 'p', programId: 'test', programName: 'Strength', createdAt: startDate, startDate: '2026-10-05', archivedAt: null, workouts: [{ id: 'w', date: '2026-10-05', title: 'Leg Day', time: null, durationMinutes: null, blockIndex: 0, weekIndex: 0, dayIndex: 0, weekNumber: 1, exercises: [], skipped: false }] }] });
    function Agenda() { const { events } = useAppCalendar(); return <>{events.filter((e) => !e.isDeleted).map((e) => <p key={e.id}>{e.title} {e.startDate}</p>)}</>; }
    render(<Agenda />);
    expect(screen.getByText(`Leg Day ${startDate}`)).toBeInTheDocument();
    expect(screen.queryByText(`Workout ${startDate}`)).not.toBeInTheDocument();
    act(() => useCalendarStore.setState((state) => ({ settings: { ...state.settings, showTrainingSchedule: false } })));
    expect(screen.getByText(`Workout ${startDate}`)).toBeInTheDocument();
  });
});
