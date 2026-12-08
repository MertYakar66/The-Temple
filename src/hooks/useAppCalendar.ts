import { useMemo } from 'react';
import { useStore } from '../store/useStore';
import { useCalendarStore } from '../store/useCalendarStore';
import { TRAINING_CALENDAR_ID, trainingCalendarEvents } from '../utils/training';
import type { CalendarContainer } from '../types/calendar';
import { IPHONE_CALENDAR_ID, useIphoneCalendar } from '../contexts/IphoneCalendarContext';

/** Workout entries are projections, never a second copy in the calendar store. */
export function useAppCalendar() {
  const { snapshot } = useIphoneCalendar();
  const storedEvents = useCalendarStore((state) => state.events);
  const storedCalendars = useCalendarStore((state) => state.calendars);
  const showTraining = useCalendarStore((state) => state.settings.showTrainingSchedule !== false);
  const plans = useStore((state) => state.trainingPlans);
  const sessions = useStore((state) => state.workoutSessions);
  const events = useMemo(() => {
    const imported = snapshot?.events ?? [];
    const training = trainingCalendarEvents(plans, sessions, imported);
    const matched = new Set(showTraining ? training.map((event) => event.sourceEventId).filter(Boolean) : []);
    return [...storedEvents, ...imported.filter((event) => !matched.has(event.id)), ...training];
  }, [storedEvents, snapshot, plans, sessions, showTraining]);
  const calendars = useMemo<CalendarContainer[]>(() => [...storedCalendars, {
    id: TRAINING_CALENDAR_ID, name: 'Workout plan', color: '#10B981', type: 'personal',
    isVisible: showTraining, isReadOnly: true, isDefault: false, sortOrder: 99,
    createdAt: '', updatedAt: '',
  }, ...(snapshot ? [{ id: IPHONE_CALENDAR_ID, name: 'iPhone Calendar', color: '#8B5CF6', type: 'subscribed' as const,
    isVisible: true, isReadOnly: true, isDefault: false, sortOrder: 100, createdAt: snapshot.syncedAt, updatedAt: snapshot.syncedAt }] : [])], [storedCalendars, showTraining, snapshot]);
  return { events, calendars };
}
