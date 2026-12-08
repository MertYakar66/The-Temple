import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from './AuthContext';
import type { CalendarEvent } from '../types/calendar';

export const IPHONE_CALENDAR_ID = 'temple-iphone';
export interface IphoneReminder { id: string; title: string; listName: string; dueDate: string; completed: boolean }
interface Snapshot { events: CalendarEvent[]; syncedAt: string; windowStart: string; windowEnd: string; reminders?: IphoneReminder[] | null; remindersDate?: string | null }
interface State { snapshot: Snapshot | null; error: string | null; connected: boolean; fromCache: boolean }
const empty: State = { snapshot: null, error: null, connected: false, fromCache: false };
const Context = createContext<State>(empty);
// Read-only cloud snapshot: never persisted/debounced back into the calendar store.
export function IphoneCalendarProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useAuth();
  const uid = currentUser?.uid;
  const [state, setState] = useState<State & { uid?: string }>(empty);
  useEffect(() => {
    if (!uid) return;
    let active = true;
    const fail = () => { if (active) setState({ ...empty, uid, error: 'iPhone appointments could not be loaded. Check your connection.' }); };
    const unsubscribe = onSnapshot(doc(db, 'users', uid, 'data', 'calendarImport'), { includeMetadataChanges: true }, (snap) => {
      if (active) setState((prev) => ({ ...(prev.uid === uid ? prev : empty), uid, snapshot: snap.exists() ? snap.data() as Snapshot : null, fromCache: snap.metadata.fromCache }));
    }, fail);
    const stopConfig = onSnapshot(doc(db, 'users', uid, 'data', 'calendarConnection'), (snap) => {
      if (active) setState((prev) => ({ ...(prev.uid === uid ? prev : empty), uid, connected: snap.exists() }));
    }, fail);
    return () => { active = false; unsubscribe(); stopConfig(); };
  }, [uid]);
  const value = state.uid === uid ? { ...state, snapshot: state.connected ? state.snapshot : null } : empty;
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
// eslint-disable-next-line react-refresh/only-export-components
export const useIphoneCalendar = () => useContext(Context);
