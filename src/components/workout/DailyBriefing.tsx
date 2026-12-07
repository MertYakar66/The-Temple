import { Link, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { ArrowRight, CheckCircle2, Play, CalendarDays, HeartPulse } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { useToday } from '../../hooks/useToday';
import { useAppCalendar } from '../../hooks/useAppCalendar';
import { parseDateStamp } from '../../utils/date';
import { completedScheduledSession, plannedWorkoutStatus, overlappingEvents } from '../../utils/training';
import { getEventsForDate } from '../../utils/calendar';
import { cardioPlannedOn, isCardioSession } from '../../utils/cardio';
import { IphoneCalendarStatus } from '../calendar/IphoneCalendarStatus';
import { TodayReminders } from './TodayReminders';

export function DailyBriefing() {
  const today = useToday();
  const navigate = useNavigate();
  const plans = useStore((state) => state.trainingPlans);
  const sessions = useStore((state) => state.workoutSessions);
  const openSession = useStore((state) => state.currentSession);
  const cardioPlan = useStore((state) => state.cardioPlan);
  const routines = useStore((state) => state.routines);
  // Morning cardio is its own lane (CardioCard): an open cardio session is not
  // the lifting workout, so this card keeps presenting today's lift.
  const cardioOpen = isCardioSession(openSession);
  const current = cardioOpen ? null : openSession;
  const { events, calendars } = useAppCalendar();
  const plan = plans.find((item) => !item.archivedAt);
  const todaysWorkouts = plan?.workouts.filter((workout) => workout.date === today && !workout.skipped) ?? [];
  const due = todaysWorkouts.find((workout) => !completedScheduledSession(sessions, workout.id));
  const completedToday = todaysWorkouts.length > 0 && todaysWorkouts.every((workout) => completedScheduledSession(sessions, workout.id));
  const missed = plan?.workouts.filter((workout) => plannedWorkoutStatus(workout, sessions, today) === 'missed') ?? [];
  const next = plan?.workouts.filter((workout) => workout.date > today && plannedWorkoutStatus(workout, sessions, today) === 'planned').sort((a, b) => a.date.localeCompare(b.date))[0];
  const routine = !plan ? routines.find((item) => item.dayOfWeek?.includes(parseDateStamp(today).getDay()) && !sessions.some((session) => session.completed && session.routineId === item.id && session.date === today)) : undefined;
  const dayEvents = getEventsForDate(events, parseDateStamp(today), new Set(calendars.filter((calendar) => calendar.isVisible).map((calendar) => calendar.id)));
  const agenda = dayEvents.filter((event) => !event.id.startsWith('training-'));
  const slot = due ? events.find((event) => event.id === `training-${due.id}`) : undefined;
  const conflicts = due ? overlappingEvents(due, slot && !dayEvents.includes(slot) ? [...dayEvents, slot] : dayEvents) : [];
  const eveningLift = !current && Boolean(due || routine) && (cardioOpen || cardioPlannedOn(cardioPlan, today));
  const title = current ? current.name : due ? due.title : completedToday ? 'Training complete for today' : routine ? routine.name : plan ? 'A little room to recover' : 'Give your next goal a plan';

  return <section aria-label="Daily briefing" className="space-y-3">
    <IphoneCalendarStatus />
    <div className="rounded-2xl bg-gradient-to-br from-primary-600 to-primary-800 text-white p-5 shadow-sm">
      <p className="text-xs uppercase tracking-wider text-primary-100">{current ? 'Pick up where you left off' : eveningLift ? 'Evening · Lifting' : due || routine ? 'Your training today' : 'Today, at a glance'}</p>
      <h2 className="text-2xl font-bold mt-2">{title}</h2>
      <p className="text-sm text-primary-100 mt-2">{current ? 'Your logged sets are saved. Continue when you are ready.' : due ? `${plan?.programName} · Week ${due.weekNumber}${slot && !slot.isAllDay ? ` · ${format(new Date(slot.startDate), 'HH:mm')}` : ''} · ${due.exercises.length} exercises` : completedToday ? 'Your session is logged in TheTemple. Run iPhone sync to send its summary to Apple Calendar.' : routine ? `${routine.exercises.length} exercises · From your scheduled routines` : next ? `Next: ${next.title} on ${format(parseDateStamp(next.date), 'EEEE, MMM d')}.` : plan ? 'No session scheduled today. Review your plan or start a freestyle workout.' : 'Build a program or schedule one from your library. Your next session will appear here.'}</p>
      {cardioOpen && (due || routine) ? <button type="button" className="mt-4 rounded-xl border border-white/40 bg-white/10 text-white/90 font-semibold px-4 py-3 flex items-center justify-center gap-2 w-full min-h-11" onClick={() => navigate('/workout')}><HeartPulse className="w-4 h-4" aria-hidden="true" />Finish your morning cardio first</button> : (current || due || routine) ? <button className="mt-4 rounded-xl bg-white text-primary-800 font-semibold px-4 py-3 flex items-center justify-center gap-2 w-full" onClick={() => {
        if (current) { navigate('/workout'); return; }
        if (due) useStore.getState().startScheduledWorkout(due.id);
        else if (routine) useStore.getState().startWorkoutFromRoutine(routine.id);
        navigate('/workout');
      }}><Play className="w-4 h-4" />{current ? 'Resume workout' : 'Start workout'}</button> : completedToday ? <Link to={`/history?date=${today}`} className="mt-4 flex items-center gap-2 font-medium text-sm"><CheckCircle2 className="w-5 h-5" />Review your session<ArrowRight className="w-4 h-4" /></Link> : <Link to={next ? `/training/${next.id}` : '/programs'} className="mt-4 flex items-center gap-2 font-medium text-sm">{next ? 'Preview next workout' : 'Open Programs'}<ArrowRight className="w-4 h-4" /></Link>}
      {due && <Link to={`/training/${due.id}`} className="block text-center text-sm text-primary-100 mt-3">Preview or reschedule</Link>}
    </div>
    {conflicts.length > 0 && due && <Link to={`/training/${due.id}`} className="block rounded-xl p-3 bg-amber-50 dark:bg-amber-900/20 text-sm text-amber-800 dark:text-amber-200">Your workout overlaps with {conflicts.map((event) => event.title).join(', ')}. Find another time →</Link>}
    {missed.length > 0 && <Link to={`/training/${missed[0].id}`} className="block rounded-xl p-3 bg-gray-100 dark:bg-gray-800 text-sm text-gray-700 dark:text-gray-200">{missed.length} missed {missed.length === 1 ? 'session' : 'sessions'} waiting for a decision. Reschedule or skip →</Link>}
    {agenda.length > 0 && <div className="card space-y-3"><div className="flex justify-between items-center"><h3 className="font-semibold text-gray-900 dark:text-white flex gap-2 items-center"><CalendarDays className="w-4 h-4" />Also on your calendar</h3><Link to={`/calendar?date=${today}`} className="text-xs text-primary-600 dark:text-primary-400">View all</Link></div>{agenda.slice(0, 3).map((event) => <Link className="flex gap-3 text-sm" key={event.id} to={`/calendar/event?id=${encodeURIComponent(event.id)}&date=${today}`}><span className="text-gray-500 dark:text-gray-400 shrink-0">{event.isAllDay ? 'All day' : format(new Date(event.startDate), 'HH:mm')}</span><span className="text-gray-900 dark:text-white">{event.title}</span></Link>)}</div>}
    <TodayReminders />
  </section>;
}
