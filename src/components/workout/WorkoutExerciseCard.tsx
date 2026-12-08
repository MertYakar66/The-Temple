import { ChevronDown, MoreHorizontal, Plus, Target, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { WorkoutSet, UnitSystem } from '../../types';
import { SetRow } from './SetRow';
import { CardioSetRow } from './CardioSetRow';
import { PreviousSessionPanel } from './PreviousSessionPanel';
import { ExerciseGoalEditor } from './ExerciseGoalEditor';
import { useStore } from '../../store/useStore';
import { getWeightUnit } from '../../utils/weight';
import { getBlockProgram } from '../../data/blockPrograms';
import { displayLoad, suggestedWeight } from '../../utils/liftMaxes';
import { findPreviousExerciseSession, formatPrescription, getPrescription, sessionWeekNumber } from '../../utils/previousSession';
import { correspondingPreviousRow, prescriptionRole, type WorkoutExerciseGroup } from '../../utils/workoutGroups';
import { distanceUnit, formatCardioTime, isCardioRow } from '../../utils/cardio';

interface WorkoutExerciseCardProps {
  group: WorkoutExerciseGroup;
  expanded: boolean;
  onToggleExpanded: () => void;
  onAddSet: (exerciseId: string) => void;
  onUpdateSet: (exerciseId: string, setId: string, updates: Partial<WorkoutSet>) => void;
  onRemoveSet: (exerciseId: string, setId: string) => void;
  onToggleSetComplete: (exerciseId: string, setId: string) => void;
  onRemove: () => void;
  unitSystem: UnitSystem;
}

export function WorkoutExerciseCard({ group, expanded, onToggleExpanded, onAddSet, onUpdateSet, onRemoveSet, onToggleSetComplete, onRemove, unitSystem }: WorkoutExerciseCardProps) {
  const [showGoalEditor, setShowGoalEditor] = useState(false);
  const bodyId = useId();
  const menu = useRef<HTMLDetailsElement>(null);
  const workoutSessions = useStore((state) => state.workoutSessions);
  const trainingPlans = useStore((state) => state.trainingPlans);
  const customPrograms = useStore((state) => state.customPrograms);
  const currentSession = useStore((state) => state.currentSession);
  const liftMaxes = useStore((state) => state.liftMaxes);
  const exercise = group.entries[0].exercise;
  const goal = useStore((state) => state.getExerciseGoal(exercise.exerciseId));
  const unit = getWeightUnit(unitSystem);
  // Cardio rows log minutes and distance: no 1RM suggestion, no exercise goal.
  const cardio = isCardioRow(exercise);
  const previous = findPreviousExerciseSession(workoutSessions, exercise.exerciseId, currentSession?.id, currentSession ?? undefined);
  const previousWeek = previous ? sessionWeekNumber(previous.session, trainingPlans, (id) => customPrograms.find((program) => program.id === id) || getBlockProgram(id)) : null;
  const rows = group.entries.map((entry, rowIndex) => {
    const today = getPrescription(entry.exercise);
    const suggestion = cardio ? null : suggestedWeight(exercise.exercise.name, today?.intensity ?? null, liftMaxes);
    const role = prescriptionRole(today);
    return { ...entry, today, suggestion, role, label: role ?? (group.entries.length > 1 ? `Group ${rowIndex + 1}` : cardio ? 'Target' : 'Working sets'), previousRow: correspondingPreviousRow(previous, entry) };
  });
  const sets = rows.flatMap((row) => row.exercise.sets.map((set, index) => ({ row, set, index })));
  const done = sets.filter(({ set }) => set.completed).length;
  const suggestionText = (suggestion: NonNullable<ReturnType<typeof suggestedWeight>>) => suggestion.lowKg !== null && suggestion.highKg !== null
    ? `${displayLoad(suggestion.lowKg, unitSystem)}${suggestion.lowKg !== suggestion.highKg ? `–${displayLoad(suggestion.highKg, unitSystem)}` : ''} ${unit}` : null;
  // Cardio targets are recorded as routineTarget.prescription ("30 min"); a row
  // added from the library has none, so describe its sets instead.
  const cardioTarget = (row: typeof rows[number]) => row.exercise.routineTarget?.prescription && row.today ? formatPrescription(row.today)
    : row.exercise.sets.length && row.exercise.sets.every((set) => set.durationSeconds === row.exercise.sets[0].durationSeconds)
      ? `${row.exercise.sets.length} × ${formatCardioTime(row.exercise.sets[0].durationSeconds ?? 0)}` : `${row.exercise.sets.length} ${row.exercise.sets.length === 1 ? 'set' : 'sets'}`;
  const subtitle = rows.length > 1 ? `${rows.map((row) => row.label).join(' + ')} · ${sets.length} sets`
    : cardio ? cardioTarget(rows[0])
    : `${rows[0].today?.sets ?? sets.length} × ${rows[0].today?.reps ?? (exercise.trackingType === 'duration' ? 'seconds' : 'reps')}${rows[0].suggestion && suggestionText(rows[0].suggestion) ? ` · Suggested ${suggestionText(rows[0].suggestion!)}` : rows[0].today?.rir ? ` · RIR ${rows[0].today.rir}` : ''}`;
  const menuAction = (action: () => void) => { if (menu.current) menu.current.open = false; action(); };

  return <section aria-label={exercise.exercise.name} className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
    <div className="flex items-center gap-1 px-3">
      <button type="button" onClick={onToggleExpanded} aria-expanded={expanded} aria-controls={bodyId} className="min-w-0 flex-1 flex items-center gap-2 py-4 text-left">
        <span className="min-w-0 flex-1"><h3 className="font-semibold text-[15px] text-gray-900 dark:text-white">{exercise.exercise.name}</h3>{!expanded && <span className="block mt-0.5 text-xs text-gray-500 dark:text-gray-400">{subtitle}</span>}</span>
        <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{done}/{sets.length}</span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-gray-400 ${expanded ? 'rotate-180' : ''}`} />
      </button>
      <details ref={menu} className="relative" onKeyDown={(event) => { if (event.key === 'Escape' && menu.current) menu.current.open = false; }}>
        <summary aria-label={`${exercise.exercise.name} options`} className="h-11 w-8 flex items-center justify-center list-none cursor-pointer text-gray-400 [&::-webkit-details-marker]:hidden"><MoreHorizontal className="w-5 h-5" /></summary>
        <div className="absolute right-0 top-full w-56 max-w-[75vw] rounded-xl border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 shadow-lg p-1 z-20 text-sm">
          {rows.map((row) => <button type="button" key={row.exercise.id} onClick={() => menuAction(() => onAddSet(row.exercise.id))} className="w-full min-h-11 px-3 flex items-center gap-2 text-left hover:bg-gray-50 dark:hover:bg-gray-700 rounded-lg"><Plus className="w-4 h-4 shrink-0" />Add {rows.length > 1 ? `${row.label.toLowerCase()} ` : ''}set</button>)}
          {!cardio && <button type="button" onClick={() => menuAction(() => { if (!expanded) onToggleExpanded(); setShowGoalEditor(true); })} className="w-full min-h-11 px-3 flex items-center gap-2 text-left hover:bg-gray-50 dark:hover:bg-gray-700 rounded-lg"><Target className="w-4 h-4" />{goal ? 'Edit' : 'Set'} exercise goal</button>}
          <button type="button" onClick={() => menuAction(onRemove)} className="w-full min-h-11 px-3 flex items-center gap-2 text-left text-red-600 dark:text-red-400 hover:bg-gray-50 dark:hover:bg-gray-700 rounded-lg"><Trash2 className="w-4 h-4" />Remove exercise</button>
        </div>
      </details>
    </div>
    <div id={bodyId} hidden={!expanded} className="px-3 pb-3">
      <div className="space-y-3 pb-3">{rows.map((row) => <div key={row.exercise.id} className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-xs text-gray-500 dark:text-gray-400">{row.label}</p><p className="text-xs text-gray-700 dark:text-gray-200 mt-0.5">{cardio ? cardioTarget(row) : row.today ? formatPrescription(row.today).replace(/% 1RM/g, '%') : `${row.exercise.sets.length} sets`}{row.today?.weightKg ? ` · ${displayLoad(row.today.weightKg, unitSystem)} ${unit}` : ''}</p></div>
        {row.suggestion && <div className="text-right shrink-0"><p className="text-[11px] text-gray-500 dark:text-gray-400">Suggested</p><p className="text-sm font-medium text-primary-600 dark:text-primary-400">{suggestionText(row.suggestion) ?? <Link className="underline text-xs" to="/progress">Set your {row.suggestion.liftName} 1RM</Link>}</p></div>}
      </div>)}</div>
      <PreviousSessionPanel previous={previous} entries={group.entries} weekNumber={previousWeek} unitSystem={unitSystem}>
        {rows.map((row) => <div key={row.exercise.id} className="space-y-1">
          {row.today?.note && <p className="break-words"><span className="font-medium">Today · {row.label}:</span> {row.today.note}</p>}
          {row.suggestion?.maxKg != null && <p>Suggested weight based on {row.suggestion.liftName} 1RM: {displayLoad(row.suggestion.maxKg, unitSystem)} {unit}.</p>}
        </div>)}
        {goal && !cardio && <p>Exercise goal: {displayLoad(goal.targetWeight, unitSystem)} {unit} × {goal.targetReps}{goal.targetRIR != null ? ` · RIR ${goal.targetRIR}` : ''}{goal.targetSets ? ` · ${goal.targetSets} sets` : ''}{goal.notes ? ` · ${goal.notes}` : ''}</p>}
      </PreviousSessionPanel>
      {cardio ? <>
        <div className="cardio-set-grid text-[11px] uppercase text-gray-500 dark:text-gray-400 mb-1" aria-hidden="true"><span>Set</span><span>Last</span><span className="text-center">Min</span><span className="text-center">{distanceUnit(unitSystem)}</span><span className="text-center">More</span><span className="text-center">Done</span></div>
        {sets.map(({ row, set, index }, ordinal) => <CardioSetRow key={set.id} set={set} index={ordinal}
          onUpdate={(updates) => onUpdateSet(row.exercise.id, set.id, updates)} onRemove={() => onRemoveSet(row.exercise.id, set.id)} onToggleComplete={() => onToggleSetComplete(row.exercise.id, set.id)}
          unitSystem={unitSystem} previousSet={row.previousRow?.sets[index]?.completed ? row.previousRow.sets[index] : undefined} />)}
      </> : <>
        <div className="workout-set-grid text-[11px] uppercase text-gray-500 dark:text-gray-400 mb-1" aria-hidden="true"><span>Set</span><span>Last ({unit})</span><span className="text-center">{unit}</span><span className="text-center">{exercise.trackingType === 'duration' ? 'Sec' : 'Reps'}</span><span className="text-center">Note</span><span className="text-center">Done</span></div>
        {sets.map(({ row, set, index }, ordinal) => <SetRow key={set.id} set={set} index={ordinal}
          label={rows.length > 1 ? row.role === 'Top set' ? (row.exercise.sets.length === 1 ? 'Top' : `T${index + 1}`) : row.role === 'Back-off' ? `B${index + 1}` : String(ordinal + 1) : undefined}
          onUpdate={(updates) => onUpdateSet(row.exercise.id, set.id, updates)} onRemove={() => onRemoveSet(row.exercise.id, set.id)} onToggleComplete={() => onToggleSetComplete(row.exercise.id, set.id)}
          unitSystem={unitSystem} trackingType={row.exercise.trackingType} previousSet={row.previousRow?.sets[index]?.completed ? row.previousRow.sets[index] : undefined} />)}
      </>}
      {showGoalEditor && !cardio && <ExerciseGoalEditor exerciseId={exercise.exerciseId} unitSystem={unitSystem} onClose={() => setShowGoalEditor(false)} />}
    </div>
  </section>;
}
