import { useId } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, HeartPulse, Play, Plus } from 'lucide-react';
import { format } from 'date-fns';
import { useStore } from '../../store/useStore';
import { useToday } from '../../hooks/useToday';
import { parseDateStamp } from '../../utils/date';
import { pluralize } from '../../utils/pluralize';
import {
  cardioPlannedOn,
  cardioTotals,
  effectiveCardioPlan,
  formatCardioSet,
  formatCardioTime,
  formatDistance,
  isCardioRow,
  isCardioSession,
} from '../../utils/cardio';
import type { WorkoutSession } from '../../types';

const hasCompletedCardio = (session: WorkoutSession) =>
  isCardioSession(session) || session.exercises.some((row) => isCardioRow(row) && row.sets.some((set) => set.completed));

const actionClass = 'min-h-11 inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300 disabled:opacity-50 disabled:cursor-not-allowed';
const primaryClass = 'w-full min-h-11 rounded-xl bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-gray-900 font-semibold px-4 py-3 flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-amber-500';

/**
 * Home's morning session: cardio is its own lane, shown above the evening
 * lifting briefing. Start / Resume / Done for today, from the cardio plan.
 */
export function CardioCard() {
  const today = useToday();
  const navigate = useNavigate();
  const hintId = useId();
  const current = useStore((state) => state.currentSession);
  const sessions = useStore((state) => state.workoutSessions);
  const cardioPlan = useStore((state) => state.cardioPlan);
  const exercises = useStore((state) => state.exercises);
  const unitSystem = useStore((state) => state.user?.unitSystem ?? 'metric');

  const plan = effectiveCardioPlan(cardioPlan);
  const inProgress = isCardioSession(current);
  const liftingOpen = !!current && !inProgress;
  const doneToday = sessions.filter((session) => session.completed && session.date === today && hasCompletedCardio(session));
  const planned = cardioPlannedOn(cardioPlan, today);

  if (!inProgress && doneToday.length === 0 && !plan.enabled) return null;

  const start = () => {
    if (useStore.getState().startCardioSession()) navigate('/workout');
  };
  const hint = liftingOpen ? <p id={hintId} className="text-xs text-gray-500 dark:text-gray-400">Finish your current workout first</p> : null;

  let body;
  if (inProgress && current) {
    const rows = current.exercises.length;
    body = <>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">In progress</h2>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        {pluralize(rows, 'exercise')}{current.date !== today ? ` · Logging for ${format(parseDateStamp(current.date), 'EEE, MMM d')}` : ''} · Your logged work is saved.
      </p>
      <button type="button" className={primaryClass} onClick={() => navigate('/workout')}>
        <Play className="w-4 h-4" aria-hidden="true" />Resume cardio
      </button>
    </>;
  } else if (doneToday.length > 0) {
    const totals = cardioTotals(doneToday);
    const parts = [
      ...(doneToday.length > 1 ? [pluralize(doneToday.length, 'session')] : []),
      ...(totals.seconds > 0 ? [formatCardioTime(totals.seconds)] : []),
      ...(totals.distanceKm > 0 ? [formatDistance(totals.distanceKm, unitSystem)] : []),
    ];
    body = <>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
        <CheckCircle2 className="w-5 h-5 text-success-500 shrink-0" aria-hidden="true" />Cardio done
      </h2>
      <p className="text-sm text-gray-600 dark:text-gray-300">{parts.length ? parts.join(' · ') : 'Logged today'}</p>
      <div className="flex flex-wrap items-center gap-x-5">
        <Link to={`/history?date=${today}`} className={actionClass}>Review<ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
        {!current && <button type="button" className={actionClass} onClick={start}><Plus className="w-4 h-4" aria-hidden="true" />Log another</button>}
      </div>
    </>;
  } else if (planned) {
    const targets = plan.exercises.flatMap((target) => {
      const exercise = exercises.find((item) => item.id === target.exerciseId);
      return exercise ? [{ target, name: exercise.name }] : [];
    });
    const minutes = plan.exercises.reduce((sum, target) => sum + target.minutes, 0);
    body = <>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{formatCardioTime(minutes * 60)} planned</h2>
      {targets.length > 0 && <ul className="space-y-2" aria-label="Today's cardio">
        {targets.map(({ target, name }) => <li key={target.id}>
          <p className="font-medium text-gray-900 dark:text-white">{name}</p>
          <p className="text-sm text-gray-500 dark:text-gray-400">{formatCardioSet({
            id: target.id, reps: 0, weight: 0, completed: false,
            durationSeconds: target.minutes * 60,
            distanceKm: target.distanceKm, inclinePercent: target.inclinePercent, speedKmh: target.speedKmh, level: target.level,
          }, unitSystem)}</p>
        </li>)}
      </ul>}
      <button type="button" className={primaryClass} disabled={liftingOpen} aria-describedby={liftingOpen ? hintId : undefined} onClick={start}>
        <Play className="w-4 h-4" aria-hidden="true" />Start cardio
      </button>
      {hint}
    </>;
  } else {
    body = <>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-gray-600 dark:text-gray-300">No cardio planned today</p>
        <button type="button" className={`${actionClass} shrink-0 px-2 -mr-2`} disabled={liftingOpen} aria-describedby={liftingOpen ? hintId : undefined} onClick={start}>
          <Plus className="w-4 h-4" aria-hidden="true" />Log cardio
        </button>
      </div>
      {hint}
    </>;
  }

  // Slim off-day card. space-y-2 keeps the header's 44px Edit plan target (-my-2) clear of Log cardio.
  const slim = !inProgress && doneToday.length === 0 && !planned;
  return <section aria-label="Morning cardio" className={`card border-l-4 border-l-amber-500 dark:border-l-amber-400 ${slim ? 'py-2 space-y-2' : 'space-y-3'}`}>
    <div className="flex items-center justify-between gap-3">
      <p className="flex items-center gap-2 text-xs uppercase tracking-wider font-semibold text-amber-700 dark:text-amber-400">
        <HeartPulse className="w-4 h-4 shrink-0" aria-hidden="true" />Morning · Cardio
      </p>
      <Link to="/cardio" className="min-h-11 -my-2 flex items-center text-xs font-medium text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200">Edit plan</Link>
    </div>
    {body}
  </section>;
}
