import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
const mocks = vi.hoisted(() => ({ user: { uid: 'mert' } as { uid: string } | null, listeners: new Map<string, { next: (snap: unknown) => void; fail: () => void; stop: ReturnType<typeof vi.fn> }>() }));
vi.mock('./AuthContext', () => ({ useAuth: () => ({ currentUser: mocks.user }) }));
vi.mock('../lib/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...parts: string[]) => parts.join('/'),
  onSnapshot: (path: string, ...args: unknown[]) => {
    const offset = typeof args[0] === 'function' ? 0 : 1;
    const listener = { next: args[offset] as (snap: unknown) => void, fail: args[offset + 1] as () => void, stop: vi.fn() };
    mocks.listeners.set(path, listener); return listener.stop;
  },
}));
import { IphoneCalendarProvider, useIphoneCalendar } from './IphoneCalendarContext';
import { useAppCalendar } from '../hooks/useAppCalendar';
import { IphoneCalendarStatus } from '../components/calendar/IphoneCalendarStatus';
import { CalendarEventDetail } from '../pages/CalendarEventDetail';
import { useCalendarStore } from '../store/useCalendarStore';
import { useStore } from '../store/useStore';
import type { CalendarEvent } from '../types/calendar';
const event: CalendarEvent = { id: 'iphone-123', calendarId: 'temple-iphone', title: 'Private appointment', startDate: '2026-10-04T15:00:00Z', endDate: '2026-10-04T16:00:00Z', isAllDay: false, timezone: 'Europe/Istanbul', alerts: [], attendees: [], availabilityStatus: 'busy', notes: 'Edit on iPhone', createdAt: '', updatedAt: '', isDeleted: false };
const snapshot = { events: [event], syncedAt: '2026-10-04T09:00:00Z', windowStart: '2026-10-03T21:00:00Z', windowEnd: '2026-11-02T21:00:00Z' };
function emit(doc: string, value: unknown, uid = 'mert', fromCache = false) {
  act(() => mocks.listeners.get(`users/${uid}/data/${doc}`)!.next({ exists: () => value !== null, data: () => value, metadata: { fromCache } }));
}
function Probe() {
  const { events } = useAppCalendar();
  const { error } = useIphoneCalendar();
  return <><p>{events.filter((e) => !e.isDeleted).map((e) => e.title).join(', ')}</p>{error && <p>{error}</p>}<IphoneCalendarStatus /></>;
}
const tree = () => <MemoryRouter><IphoneCalendarProvider><Probe /></IphoneCalendarProvider></MemoryRouter>;
beforeEach(() => { mocks.user = { uid: 'mert' }; mocks.listeners.clear(); useCalendarStore.getState().resetStore(); useStore.getState().resetStore(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-04T10:00:00Z')); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe('iPhone calendar isolation and freshness', () => {
  it('projects read-only cloud appointments without changing synced calendar state', () => {
    render(tree()); emit('calendarConnection', {}); emit('calendarImport', snapshot);
    expect(screen.getByText('Private appointment')).toBeInTheDocument();
    expect(useCalendarStore.getState().events).toHaveLength(0);
    expect(screen.getByText(/last received/)).toBeInTheDocument();
  });
  it('hides previous account data immediately and ignores late callbacks', () => {
    const { rerender } = render(tree()); emit('calendarConnection', {}); emit('calendarImport', snapshot);
    const oldListener = mocks.listeners.get('users/mert/data/calendarImport')!;
    mocks.user = { uid: 'another' }; rerender(tree());
    expect(screen.queryByText('Private appointment')).not.toBeInTheDocument(); expect(oldListener.stop).toHaveBeenCalled();
    act(() => oldListener.next({ exists: () => true, data: () => snapshot, metadata: { fromCache: false } }));
    expect(screen.queryByText('Private appointment')).not.toBeInTheDocument();
    mocks.user = null; rerender(tree()); expect(screen.queryByText('Private appointment')).not.toBeInTheDocument();
  });
  it('hides disconnected snapshots and warns on stale/cached/failed reads', () => {
    render(tree()); emit('calendarImport', snapshot); expect(screen.queryByText('Private appointment')).not.toBeInTheDocument();
    emit('calendarConnection', {}); emit('calendarImport', snapshot, 'mert', true);
    expect(screen.getByText(/may be out of date/)).toBeInTheDocument();
    emit('calendarImport', snapshot); act(() => vi.advanceTimersByTime(25 * 3600000));
    expect(screen.getByText(/may be out of date/)).toBeInTheDocument();
    act(() => mocks.listeners.get('users/mert/data/calendarImport')!.fail());
    expect(screen.getAllByText(/could not be loaded/).length).toBeGreaterThan(0);
  });
  it('opens imported appointment detail with no edit/delete actions', () => {
    render(<MemoryRouter initialEntries={['/calendar/event?id=iphone-123']}><IphoneCalendarProvider><CalendarEventDetail /></IphoneCalendarProvider></MemoryRouter>);
    emit('calendarConnection', {}); emit('calendarImport', snapshot);
    expect(screen.getByRole('heading', { name: 'Private appointment' })).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1); // Back only
    expect(screen.getByText('Edit on iPhone')).toBeInTheDocument();
  });
});
