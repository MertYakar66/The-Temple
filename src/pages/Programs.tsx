import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronRight, Copy, HeartPulse, Plus, Layers } from 'lucide-react';
import { format } from 'date-fns';
import { blockPrograms } from '../data/blockPrograms';
import type { BlockProgram } from '../data/minMaxProgram';
import { useStore } from '../store/useStore';
import { useToday } from '../hooks/useToday';
import { buildTrainingPlan, currentPlanWeek, plannedWorkoutStatus } from '../utils/training';
import { getDateStamp, parseDateStamp } from '../utils/date';
import { useDialog } from '../hooks/useDialog';
import { effectiveCardioPlan } from '../utils/cardio';

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function Programs() {
  const customPrograms = useStore((state) => state.customPrograms);
  const plans = useStore((state) => state.trainingPlans);
  const sessions = useStore((state) => state.workoutSessions);
  const [params, setParams] = useSearchParams();
  const [error, setError] = useState('');
  const today = useToday();
  const programs = [...customPrograms, ...blockPrograms];
  const active = plans.find((plan) => !plan.archivedAt);
  const scheduling = programs.find((program) => program.id === params.get('schedule'));
  const next = active?.workouts.filter((workout) => !['completed', 'skipped'].includes(plannedWorkoutStatus(workout, sessions, today)))
    .sort((a, b) => a.date.localeCompare(b.date));
  const finished = active?.workouts.filter((workout) => plannedWorkoutStatus(workout, sessions, today) === 'completed').length ?? 0;

  return <div className="px-4 py-6 space-y-6 pb-24">
    <div className="flex items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold text-gray-900 dark:text-white">Programs</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Build your training. Give every session a place.</p></div>
      <Link className="btn-primary flex items-center gap-1 shrink-0" to="/programs/new"><Plus className="w-4 h-4" /> Create</Link>
    </div>
    {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    {active && <section className="card border border-primary-200 dark:border-primary-800 space-y-3">
      <div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wide text-primary-600 dark:text-primary-400">Your active schedule</p>
        <h2 className="font-semibold text-gray-900 dark:text-white mt-1">{active.programName}</h2></div>
        <CalendarDays className="w-6 h-6 text-primary-500 shrink-0" /></div>
      <p className="text-sm text-gray-600 dark:text-gray-300">{today < active.startDate ? `Starts ${format(parseDateStamp(active.startDate), 'MMM d')}` : `Week ${Math.min(currentPlanWeek(active, today), Math.max(...active.workouts.map((workout) => workout.weekNumber)))}`} · {finished} of {active.workouts.length} workouts logged</p>
      <div className="h-2 rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden"><div className="h-full bg-primary-500" style={{ width: `${finished / active.workouts.length * 100}%` }} /></div>
      {next?.slice(0, 4).map((workout) => <Link key={workout.id} to={`/training/${workout.id}`} className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 dark:bg-gray-700/50 p-3">
        <div><p className="font-medium text-sm text-gray-900 dark:text-white">{workout.title}</p><p className="text-xs text-gray-500 dark:text-gray-400">Week {workout.weekNumber} · {format(parseDateStamp(workout.date), 'EEE, MMM d')}{workout.date < today ? ' · Missed — reschedule or skip' : ''}</p></div><ChevronRight className="w-4 h-4 shrink-0" />
      </Link>)}
      {!next?.length && <p className="text-sm text-green-600 dark:text-green-400">This run is complete. Schedule it again for a fresh start.</p>}
      <PlanUpdateNotice planId={active.id} />
      <div className="flex justify-between gap-3 text-sm"><Link className="text-primary-600 dark:text-primary-400 font-medium" to="/calendar">View calendar</Link>
        <button className="text-gray-500 dark:text-gray-400" onClick={() => {
          if (!window.confirm('Stop this schedule? Logged workouts stay in your history. Future sessions will leave the calendar.')) return;
          try { useStore.getState().archiveTrainingPlan(active.id); } catch (e) { setError((e as Error).message); }
        }}>Stop schedule</button></div>
    </section>}
    <CardioPlanCard />
    <div className="flex gap-3 text-sm"><Link to="/routines" className="btn-secondary">My routines</Link><Link to="/templates" className="btn-secondary">Routine templates</Link></div>
    {!active && <div className="rounded-xl p-4 bg-primary-50 dark:bg-primary-900/20 text-sm text-primary-800 dark:text-primary-200">Choose a program and training days. Your next workout will greet you on Home. Finish it to log that day’s session; run iPhone sync to send its summary to Apple Calendar.</div>}
    <section className="space-y-3"><h2 className="font-semibold text-gray-900 dark:text-white">Your library</h2>
      {programs.map((program) => <article key={program.id} className="card space-y-3">
        <Link to={`/blocks?program=${encodeURIComponent(program.id)}`} className="flex items-center gap-3">
          <div className="rounded-xl bg-primary-50 dark:bg-primary-900/30 p-3"><Layers className="w-5 h-5 text-primary-600 dark:text-primary-400" /></div>
          <div className="flex-1 min-w-0"><h3 className="font-semibold text-gray-900 dark:text-white">{program.name}</h3><p className="text-xs text-gray-500 dark:text-gray-400">{program.blocks.reduce((count, block) => count + block.weeks.length, 0)} weeks · {program.frequency} · {program.id.startsWith('custom-') ? 'Your program' : 'Built in'}</p></div><ChevronRight className="w-4 h-4 shrink-0" />
        </Link>
        <div className="flex flex-wrap gap-2"><button className="btn-primary text-sm" onClick={() => setParams({ schedule: program.id })}>Schedule program</button>
          {program.id.startsWith('custom-') && <><Link className="btn-secondary text-sm" to={`/programs/${program.id}/edit`}>Edit weeks & days</Link><button className="btn-secondary text-sm" onClick={() => {
            if (!window.confirm(`Delete ${program.name} from your library? Logged workouts remain in History.`)) return;
            try { useStore.getState().deleteProgram(program.id); setError(''); } catch (e) { setError((e as Error).message); }
          }}>Delete</button></>}
          <Link className="btn-secondary text-sm flex items-center gap-1" to={`/programs/new?from=${program.id}`}><Copy className="w-4 h-4" /> Make a copy</Link>
        </div>
      </article>)}
    </section>
    {scheduling && <ScheduleProgram key={scheduling.id} program={scheduling} onClose={() => setParams({})} />}
  </div>;
}

/** The morning cardio lane: never part of a training plan, edited at /cardio. */
function CardioPlanCard() {
  const plan = effectiveCardioPlan(useStore((state) => state.cardioPlan));
  const exercises = useStore((state) => state.exercises);
  const planned = [1, 2, 3, 4, 5, 6, 0].filter((day) => plan.days.includes(day));
  const days = planned.length === 7 ? 'Every day' : planned.length ? planned.map((day) => WEEKDAY_NAMES[day]).join(', ') : 'No days chosen';

  return <section className="card space-y-2" aria-labelledby="morning-cardio-title">
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="rounded-xl bg-orange-50 dark:bg-orange-900/30 p-2.5 shrink-0"><HeartPulse className="w-5 h-5 text-orange-600 dark:text-orange-400" aria-hidden="true" /></div>
        <div className="min-w-0">
          <h2 id="morning-cardio-title" className="font-semibold text-gray-900 dark:text-white">Morning cardio</h2>
          <p className="text-sm text-gray-600 dark:text-gray-300">{plan.enabled ? days : 'Off'}</p>
        </div>
      </div>
      <Link to="/cardio" aria-label="Edit morning cardio" className="btn-secondary text-sm min-h-11 flex items-center shrink-0">Edit</Link>
    </div>
    {plan.exercises.length
      ? <ul className="text-sm text-gray-600 dark:text-gray-300 space-y-0.5">{plan.exercises.map((target) => <li key={target.id} className="break-words">
        {exercises.find((exercise) => exercise.id === target.exerciseId)?.name ?? 'Unknown exercise'} · {target.minutes} min
      </li>)}</ul>
      : <p className="text-sm text-gray-500 dark:text-gray-400">No exercises yet</p>}
  </section>;
}

/**
 * Offered when the program has changed since this plan was scheduled (e.g.
 * corrected notes or new weeks). Shows exactly what would change before
 * anything is written; past, logged and customized workouts are never touched.
 */
function PlanUpdateNotice({ planId }: { planId: string }) {
  // Re-render when anything the preview depends on changes.
  useStore((state) => state.trainingPlans);
  useStore((state) => state.workoutSessions);
  useStore((state) => state.blockCustomizations);
  useStore((state) => state.customPrograms);
  const inWorkout = useStore((state) => !!state.currentSession);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const preview = (() => {
    try { return useStore.getState().previewTrainingPlanRefresh(planId); } catch { return null; }
  })();

  if (message) return <p role="status" className="text-sm text-green-600 dark:text-green-400">{message}</p>;
  if (!preview || (!preview.updated.length && !preview.appended.length)) return null;
  const weeks = [...new Set(preview.appended.map((workout) => workout.weekNumber))];
  const pastAdded = preview.appended.filter((workout) => workout.date < getDateStamp()).length;

  return <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-3 space-y-2 text-sm text-amber-900 dark:text-amber-100">
    <p className="font-semibold">This program has been updated since you scheduled it</p>
    <ul className="list-disc pl-5 space-y-1">
      {preview.updated.length > 0 && <li>{preview.updated.length} upcoming workout{preview.updated.length === 1 ? '' : 's'} will get the latest exercises, targets and notes. Dates stay the same.</li>}
      {preview.appended.length > 0 && <li>{preview.appended.length} workout{preview.appended.length === 1 ? '' : 's'} will be added for week{weeks.length === 1 ? '' : 's'} {weeks.join(' & ')}, starting {format(parseDateStamp(preview.appended[0].date), 'EEE, MMM d')} on your usual training days.</li>}
      {pastAdded > 0 && <li>{pastAdded} of the added workout{pastAdded === 1 ? ' is' : 's are'} already in the past and will show as missed; reschedule or skip {pastAdded === 1 ? 'it' : 'them'}.</li>}
      {preview.skippedCustomized.length > 0 && <li>{preview.skippedCustomized.length} workout{preview.skippedCustomized.length === 1 ? '' : 's'} in weeks you customized stay as you edited them.</li>}
      {preview.skippedMismatch.length > 0 && <li>{preview.skippedMismatch.length} workout{preview.skippedMismatch.length === 1 ? '' : 's'} no longer line up with the program's weeks and stay unchanged. Schedule the program again to use its new layout.</li>}
      {preview.unplaced.map((item) => <li key={`${item.weekNumber}-${item.title}`}>{item.title} (week {item.weekNumber}) can't be added: {item.reason}. Start it from the program page instead.</li>)}
      {preview.appendBlocked && <li>{preview.appendBlocked}</li>}
      <li>Past, missed and logged workouts are not changed.</li>
    </ul>
    {error && <p role="alert" className="text-red-600 dark:text-red-400">{error}</p>}
    <button type="button" disabled={inWorkout} className="btn-primary w-full text-sm disabled:opacity-50" onClick={() => {
      try {
        const result = useStore.getState().refreshTrainingPlan(planId);
        setError('');
        setMessage(`Schedule updated: ${result.updated.length} workout${result.updated.length === 1 ? '' : 's'} refreshed, ${result.appended.length} added.`);
      } catch (e) { setError((e as Error).message); }
    }}>{inWorkout ? 'Finish your workout to update' : 'Update upcoming workouts'}</button>
  </div>;
}

function ScheduleProgram({ program, onClose }: { program: BlockProgram; onClose: () => void }) {
  const navigate = useNavigate();
  const getDays = useStore((state) => state.getBlockWeekDays);
  useStore((state) => state.blockCustomizations);
  const today = useToday();
  const [startDate, setStartDate] = useState(today);
  const supportsProgramRest = ['powerbuilding', 'powerbuilding-v2'].includes(program.id);
  const [useProgramRestDays, setUseProgramRestDays] = useState(supportsProgramRest);
  const dialogRef = useDialog(onClose);
  const maxDays = Math.max(...program.blocks.flatMap((block, blockIndex) => block.weeks.map((_week, weekIndex) => getDays(program.id, blockIndex, weekIndex).filter((day) => day.exercises.length).length)));
  let weekNumber = 0;
  const emptyWeeks = program.blocks.flatMap((block, blockIndex) => block.weeks.flatMap((_week, weekIndex) => {
    weekNumber++;
    return getDays(program.id, blockIndex, weekIndex).some((day) => day.exercises.length) ? [] : [weekNumber];
  }));
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6, 0].slice(0, maxDays));
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const replacing = useStore((state) => state.trainingPlans.some((plan) => !plan.archivedAt));
  const [error, setError] = useState('');
  const preview = (() => {
    try { return { plan: buildTrainingPlan(program, { startDate, weekdays, useProgramRestDays }, (block, week) => getDays(program.id, block, week)), error: '' }; }
    catch (e) { return { plan: null, error: (e as Error).message }; }
  })();

  return <div ref={dialogRef} className="fixed inset-0 z-50 bg-black/50 p-3 flex items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="schedule-title">
    <form className="bg-white dark:bg-gray-800 rounded-2xl p-5 w-full max-w-lg max-h-[90dvh] overflow-y-auto space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (replacing && !replaceConfirmed) { setError('Confirm replacing the active schedule before continuing.'); return; }
      try { useStore.getState().scheduleProgram(program.id, { startDate, weekdays, useProgramRestDays }); onClose(); navigate('/'); }
      catch (e) { setError((e as Error).message); }
    }}>
      <h2 id="schedule-title" className="text-xl font-bold text-gray-900 dark:text-white">Schedule {program.name}</h2>
      <p className="text-sm text-gray-500 dark:text-gray-400">Workouts follow their program order on your chosen days. Each training week spans seven days from your start date.</p>
      {!!emptyWeeks.length && <p className="text-sm text-amber-700 dark:text-amber-300">Weeks without workouts: {emptyWeeks.join(', ')}. No sessions will be added for these weeks. Add exercises in the program editor if they are not intended as rest weeks.</p>}
      <label className="block text-sm text-gray-700 dark:text-gray-200">Week 1 starts<input required type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="input mt-1 w-full" /></label>
      {supportsProgramRest && <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200"><input type="checkbox" checked={useProgramRestDays} onChange={(event) => setUseProgramRestDays(event.target.checked)} className="mt-1" /><span>Follow the program’s rest days. Full Body weeks rest after days 2 and 5; Upper/Lower weeks rest after day 6. Max tests and the deload are spaced out.</span></label>}
      {!useProgramRestDays && <fieldset><legend className="text-sm text-gray-700 dark:text-gray-200 mb-2">Training days · choose at least {maxDays}</legend>
        <div className="grid grid-cols-7 gap-1">{[1, 2, 3, 4, 5, 6, 0].map((day) => <button type="button" key={day} aria-pressed={weekdays.includes(day)} onClick={() => setWeekdays((days) => days.includes(day) ? days.filter((value) => value !== day) : [...days, day])} className={`rounded-lg py-3 text-xs font-medium ${weekdays.includes(day) ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}>{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day]}</button>)}</div>
      </fieldset>}
      <div className="rounded-xl bg-primary-50 dark:bg-primary-900/20 p-3 text-sm text-primary-800 dark:text-primary-200">Your iPhone Calendar sets the time. After syncing, each training day uses its existing <strong>Workout</strong> event. No extra event is created. <Link to="/settings/calendar" className="underline">Set up iPhone sync</Link></div>
      {preview.plan && <div className="rounded-xl bg-gray-50 dark:bg-gray-700/50 p-3 text-sm space-y-2 text-gray-700 dark:text-gray-200"><p className="font-semibold">First week preview</p>{preview.plan.workouts.filter((workout) => workout.weekNumber === 1).map((workout) => <p key={workout.id}>{format(parseDateStamp(workout.date), 'EEE, MMM d')} · {workout.title}</p>)}<p className="text-xs">{preview.plan.workouts.length} dated workouts. Completion is tracked separately for each week and each new run.</p></div>}
      {(error || preview.error) && <p role="alert" className="text-red-600 dark:text-red-400 text-sm">{error || preview.error}</p>}
      {replacing && <label className="flex gap-2 items-start text-sm text-gray-700 dark:text-gray-200"><input type="checkbox" className="mt-1" checked={replaceConfirmed} onChange={(event) => setReplaceConfirmed(event.target.checked)} /><span>Replace my active schedule. My logged workouts stay in History; unfinished future sessions are removed from the calendar.</span></label>}
      <div className="flex gap-3"><button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button><button disabled={!preview.plan} className="btn-primary flex-1 disabled:opacity-50">Use this schedule</button></div>
    </form>
  </div>;
}
