import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import { CheckCircle2, Play, CalendarDays } from 'lucide-react';
import { useStore } from '../store/useStore';
import { useAppCalendar } from '../hooks/useAppCalendar';
import { useToday } from '../hooks/useToday';
import { parseDateStamp } from '../utils/date';
import { completedScheduledSession, overlappingEvents, plannedWorkoutStatus } from '../utils/training';
import { getEventsForDate } from '../utils/calendar';
import { IphoneCalendarStatus } from '../components/calendar/IphoneCalendarStatus';
import type { CustomBlockExercise, WorkoutSession } from '../types';
import { kgToDisplay, getWeightUnit } from '../utils/weight';
import {
  blockExerciseId,
  completedSets,
  findPreviousExerciseSession,
  formatPrescription,
  getPrescription,
  matchPreviousInstance,
  prescriptionFromBlock,
  sameTarget,
} from '../utils/previousSession';

export function ScheduledWorkout() {
  const { id } = useParams();
  return <WorkoutOccurrence key={id} id={id || ''} />;
}

/** One planned exercise: its full target, coaching note and what was done last time. */
function PlannedExerciseRow({ exercise, index, all, loggedAs }: {
  exercise: CustomBlockExercise; index: number; all: CustomBlockExercise[];
  /** The session that completed this workout: "last time" is then the time before it. */
  loggedAs?: WorkoutSession;
}) {
  const library = useStore((state) => state.exercises);
  const sessions = useStore((state) => state.workoutSessions);
  const unitSystem = useStore((state) => state.user?.unitSystem ?? 'metric');
  const id = blockExerciseId(exercise, library);
  const target = prescriptionFromBlock(exercise);
  const previous = findPreviousExerciseSession(sessions, id, undefined, loggedAs);
  const sameId = all.map((row) => blockExerciseId(row, library) === id);
  const occurrence = sameId.slice(0, index + 1).filter(Boolean).length;
  const matched = previous ? previous.instances[matchPreviousInstance(previous, target, occurrence, sameId.filter(Boolean).length).index] : null;
  const unit = getWeightUnit(unitSystem);
  const lastSets = matched ? completedSets(matched).map((set) => `${set.durationSeconds !== undefined ? `${set.durationSeconds} s` : set.reps} × ${set.weight ? `${Math.round(kgToDisplay(set.weight, unitSystem) * 10) / 10} ${unit}` : 'BW'}`) : [];
  const thenTarget = matched ? getPrescription(matched) : null;
  const thenLabel = thenTarget && formatPrescription(thenTarget) ? ` · ${sameTarget(thenTarget, target) ? 'same target' : formatPrescription(thenTarget)}` : '';
  return <div className="border-t border-gray-100 dark:border-gray-700 pt-3">
    <p className="text-sm font-medium">{exercise.name}</p>
    <p className="text-xs text-gray-500 dark:text-gray-400">{formatPrescription(target)} · Rest {exercise.rest}</p>
    {exercise.note && <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{exercise.note}</p>}
    {previous && lastSets.length > 0 && <p className="text-xs text-blue-700 dark:text-blue-300 mt-1">Last time ({format(parseDateStamp(previous.session.date), 'EEE, MMM d')}{thenLabel}): {lastSets.join(', ')}</p>}
  </div>;
}

function WorkoutOccurrence({ id }: { id: string }) {
  const plans = useStore((state) => state.trainingPlans);
  const sessions = useStore((state) => state.workoutSessions);
  const current = useStore((state) => state.currentSession);
  const plan = plans.find((item) => item.workouts.some((workout) => workout.id === id));
  const workout = plan?.workouts.find((item) => item.id === id);
  const [date, setDate] = useState(workout?.date || '');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const { events, calendars } = useAppCalendar();
  const navigate = useNavigate();
  const today = useToday();
  if (!workout || !plan) return <div className="p-6"><p>Workout not found.</p><Link to="/programs" className="btn-primary mt-4">Programs</Link></div>;
  const completed = completedScheduledSession(sessions, id);
  const status = plannedWorkoutStatus(workout, sessions, today);
  const slot = events.find((event) => event.id === `training-${id}`);
  const dayEvents = getEventsForDate(events, parseDateStamp(workout.date), new Set(calendars.filter((calendar) => calendar.isVisible).map((calendar) => calendar.id)));
  const conflicts = overlappingEvents(workout, slot && !dayEvents.includes(slot) ? [...dayEvents, slot] : dayEvents);
  const action = (fn: () => void, success: string) => { try { fn(); setError(''); setMessage(success); } catch (e) { setError((e as Error).message); } };

  return <div className="max-w-xl mx-auto px-4 py-5 space-y-5 text-gray-900 dark:text-white">
    <IphoneCalendarStatus />
    <Link to={`/calendar?date=${workout.date}`} className="text-sm text-primary-600 dark:text-primary-400">← Calendar</Link>
    <div className="rounded-2xl bg-gradient-to-br from-primary-600 to-primary-800 text-white p-5 space-y-2">
      <p className="text-sm text-primary-100">{plan.programName} · Week {workout.weekNumber}</p>
      <h1 className="text-2xl font-bold">{workout.title}</h1>
      <p className="flex items-center gap-2 text-sm"><CalendarDays className="w-4 h-4" />{format(parseDateStamp(workout.date), 'EEEE, MMMM do')}{slot && !slot.isAllDay ? ` · ${format(new Date(slot.startDate), 'HH:mm')}` : ''}</p>
      <p className="text-sm text-primary-100">{workout.exercises.length} exercises · {workout.exercises.reduce((total, exercise) => total + exercise.sets, 0)} working sets</p>
      <p className="text-xs text-primary-100">{slot?.sourceEventId ? 'Time from your iPhone Workout event. Change the time in Apple Calendar, then sync.' : 'Waiting for one matching Workout event on this date. Sync iPhone Calendar to load its time.'}</p>
    </div>
    {completed ? <div className="card space-y-2"><p className="flex gap-2 items-center font-semibold text-green-600 dark:text-green-400"><CheckCircle2 className="w-5 h-5" />Completed {format(parseDateStamp(completed.date), 'MMM d')}</p><Link className="text-sm text-primary-600 dark:text-primary-400" to={`/history?date=${completed.date}`}>Review logged sets →</Link></div> : <>
      {status === 'missed' && <p className="text-sm text-amber-700 dark:text-amber-300">This session is overdue. You can train it now, choose another date, or skip it. The rest of your schedule stays in place.</p>}
      {workout.skipped && <p className="text-sm text-gray-500 dark:text-gray-400">This session is skipped.</p>}
      {!plan.archivedAt && !workout.skipped && <button className="btn-primary w-full flex justify-center gap-2 items-center" onClick={() => {
        if (current) { navigate('/workout'); return; }
        if (workout.date > today && !window.confirm(`Train this ${format(parseDateStamp(workout.date), 'MMM d')} session today? Its completion will stay linked to this planned workout.`)) return;
        if (useStore.getState().startScheduledWorkout(id)) navigate('/workout'); else setError('This session is no longer available to start.');
      }}><Play className="w-4 h-4" />{current ? `Resume ${current.name}` : 'Start workout'}</button>}
    </>}
    {conflicts.length > 0 && !completed && <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 p-3 text-sm text-amber-800 dark:text-amber-200">Overlaps with {conflicts.map((event) => event.title).join(', ')}. Adjust your Workout event in Apple Calendar, then sync.</div>}
    <section className="card space-y-3"><h2 className="font-semibold">Your session</h2>{workout.exercises.map((exercise, index) => <PlannedExerciseRow key={index} exercise={exercise} index={index} all={workout.exercises} loggedAs={completed} />)}</section>
    {!completed && !plan.archivedAt && current?.origin?.workoutId !== id && <form className="card space-y-3" onSubmit={(event) => { event.preventDefault(); action(() => useStore.getState().rescheduleWorkout(id, date), 'Session rescheduled. Your other workouts have not moved.'); }}>
      <h2 className="font-semibold">Make room for training</h2><label className="block text-sm">Date<input required className="input w-full mt-1" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
      <p className="text-xs text-gray-500 dark:text-gray-400">Move this session to another day’s Workout event. Apple Calendar controls its time.</p>
      <button className="btn-primary w-full">Reschedule session</button>
      <button type="button" className="btn-secondary w-full" onClick={() => action(() => useStore.getState().skipPlannedWorkout(id, !workout.skipped), workout.skipped ? 'Session restored.' : 'Session skipped. Other workouts stay in place.')}>{workout.skipped ? 'Restore session' : 'Skip this session'}</button>
    </form>}
    {plan.archivedAt && <p className="text-sm text-gray-500 dark:text-gray-400">This schedule has ended. Its logged workouts remain in History.</p>}
    {error && <p role="alert" className="text-red-600 dark:text-red-400 text-sm">{error}</p>}{message && <p role="status" className="text-green-600 dark:text-green-400 text-sm">{message}</p>}
    <Link to="/programs" className="block text-center text-sm text-primary-600 dark:text-primary-400 pb-6">Manage programs</Link>
  </div>;
}
