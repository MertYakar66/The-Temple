import { Plus, Trash2, ChevronDown, ChevronUp, Target, Edit3, Info } from 'lucide-react';
import { useState } from 'react';
import type { WorkoutExercise, WorkoutSet, UnitSystem } from '../../types';
import { SetRow } from './SetRow';
import { PreviousSessionPanel } from './PreviousSessionPanel';
import { useStore } from '../../store/useStore';
import { kgToDisplay, displayToKg, getWeightUnit } from '../../utils/weight';
import { getBlockProgram } from '../../data/blockPrograms';
import { displayLoad, suggestedWeight } from '../../utils/liftMaxes';
import { Link } from 'react-router-dom';
import {
  findPreviousExerciseSession,
  formatPrescription,
  getPrescription,
  matchPreviousInstance,
  sessionWeekNumber,
} from '../../utils/previousSession';

interface WorkoutExerciseCardProps {
  workoutExercise: WorkoutExercise;
  onAddSet: () => void;
  onUpdateSet: (setId: string, updates: Partial<WorkoutSet>) => void;
  onRemoveSet: (setId: string) => void;
  onToggleSetComplete: (setId: string) => void;
  onRemove: () => void;
  unitSystem: UnitSystem;
  /**
   * 1-based position of this exercise among same-exercise instances in the
   * current session. Distinguishes repeats of the same movement in one day
   * (e.g. a heavy + a back-off Squat) so each tracks its own history.
   */
  occurrence?: number;
  /** Total count of same-exercise instances in the current session. */
  instanceCount?: number;
}

export function WorkoutExerciseCard({
  workoutExercise,
  onAddSet,
  onUpdateSet,
  onRemoveSet,
  onToggleSetComplete,
  onRemove,
  unitSystem,
  occurrence = 1,
  instanceCount = 1,
}: WorkoutExerciseCardProps) {
  const [expanded, setExpanded] = useState(true);
  const [showGoalEditor, setShowGoalEditor] = useState(false);

  const workoutSessions = useStore((state) => state.workoutSessions);
  const trainingPlans = useStore((state) => state.trainingPlans);
  const customPrograms = useStore((state) => state.customPrograms);
  const currentSession = useStore((state) => state.currentSession);
  const liftMaxes = useStore((state) => state.liftMaxes);
  const getExerciseGoal = useStore((state) => state.getExerciseGoal);
  const setExerciseGoal = useStore((state) => state.setExerciseGoal);

  const weightUnit = getWeightUnit(unitSystem);

  const doneSets = workoutExercise.sets.filter((s) => s.completed).length;
  const isDuplicate = instanceCount > 1;
  const today = getPrescription(workoutExercise);
  const suggestion = suggestedWeight(workoutExercise.exercise.name, today?.intensity ?? null, liftMaxes);
  const role = /^top set/i.test(today?.note ?? '') ? 'Top set' : /^back-off/i.test(today?.note ?? '') ? 'Back-off sets' : null;
  // The last completed session that included this exercise, and which of its
  // rows (top set, back-off, ...) lines up with this card.
  const previous = findPreviousExerciseSession(workoutSessions, workoutExercise.exerciseId, currentSession?.id, currentSession ?? undefined);
  const match = previous ? matchPreviousInstance(previous, today, occurrence, instanceCount) : null;
  const previousRow = previous && match ? previous.instances[match.index] : null;
  const previousWeek = previous
    ? sessionWeekNumber(previous.session, trainingPlans, (id) => customPrograms.find((program) => program.id === id) || getBlockProgram(id))
    : null;
  const currentGoal = getExerciseGoal(workoutExercise.exerciseId);

  // Goal editor state
  const [goalWeight, setGoalWeight] = useState(currentGoal?.targetWeight?.toString() || '');
  const [goalReps, setGoalReps] = useState(currentGoal?.targetReps?.toString() || '');
  const [goalRIR, setGoalRIR] = useState(currentGoal?.targetRIR?.toString() || '');
  const [goalSets, setGoalSets] = useState(currentGoal?.targetSets?.toString() || '');
  const [goalNotes, setGoalNotes] = useState(currentGoal?.notes || '');

  const handleSaveGoal = () => {
    // Convert display weight back to kg for storage
    const weightInKg = displayToKg(parseFloat(goalWeight) || 0, unitSystem);
    setExerciseGoal({
      exerciseId: workoutExercise.exerciseId,
      targetWeight: weightInKg,
      targetReps: parseInt(goalReps) || 0,
      // Half steps like the set rows (programs prescribe e.g. RIR 2.5).
      targetRIR: goalRIR && Number.isFinite(parseFloat(goalRIR)) ? Math.min(10, Math.max(0, Math.round(parseFloat(goalRIR) * 2) / 2)) : null,
      targetSets: goalSets ? parseInt(goalSets) : null,
      notes: goalNotes,
    });
    setShowGoalEditor(false);
  };

  return (
    <div className="card">
      <div className="flex items-start justify-between mb-3">
        <button
          onClick={() => setExpanded(!expanded)}
          className="flex-1 flex items-center gap-2 text-left"
        >
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-gray-900 dark:text-white">
                {workoutExercise.exercise.name}
              </h3>
              {isDuplicate && (
                <span className="text-xs font-medium bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded-full whitespace-nowrap">
                  {role ?? `${occurrence} of ${instanceCount}`}
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {doneSets}/{workoutExercise.sets.length} sets completed
            </p>
          </div>
          {expanded ? (
            <ChevronUp className="w-5 h-5 text-gray-400 ml-auto" />
          ) : (
            <ChevronDown className="w-5 h-5 text-gray-400 ml-auto" />
          )}


        </button>

        <button
          onClick={onRemove}
          className="p-2 -mr-2 text-gray-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
        >
          <Trash2 className="w-5 h-5" />
        </button>
      </div>

      {expanded && (
        <>
          {/* Today's prescription + coaching note */}
          {today && (
            <div className="mb-3 px-3 py-2 bg-amber-50 dark:bg-amber-900/20 rounded-lg border border-amber-200 dark:border-amber-800">
              {formatPrescription(today) && (
                <div className="flex items-start gap-2">
                  <Target className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                  <span className="text-sm font-medium text-amber-800 dark:text-amber-200">
                    Today: {formatPrescription(today)}
                    {workoutExercise.routineTarget?.weight ? ` × ${Math.round(kgToDisplay(workoutExercise.routineTarget.weight, unitSystem) * 10) / 10}${weightUnit}` : ''}
                  </span>
                </div>
              )}
              {today.note && (
                <div className={`flex items-start gap-2 ${formatPrescription(today) ? 'mt-1' : ''}`}>
                  <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                  <span className="text-sm text-amber-800 dark:text-amber-200">{today.note}</span>
                </div>
              )}
            </div>
          )}

          {suggestion && <div className="mb-3 rounded-lg bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 px-3 py-2">
            <p className="text-sm font-semibold text-primary-800 dark:text-primary-200">Suggested weight: {suggestion.lowKg !== null && suggestion.highKg !== null
              ? `${displayLoad(suggestion.lowKg, unitSystem)}${suggestion.lowKg !== suggestion.highKg ? `–${displayLoad(suggestion.highKg, unitSystem)}` : ''} ${weightUnit}`
              : <Link className="underline" to="/progress">Set your {suggestion.liftName} 1RM</Link>}</p>
            {suggestion.maxKg !== null && <p className="text-xs text-primary-700 dark:text-primary-300 mt-0.5">Based on {suggestion.liftName} 1RM · {displayLoad(suggestion.maxKg, unitSystem)} {weightUnit}</p>}
          </div>}

          {/* Last time: target/notes then (when different from today) and every completed set */}
          {previous && match && (
            <PreviousSessionPanel
              previous={previous}
              match={match}
              today={today}
              weekNumber={previousWeek}
              unitSystem={unitSystem}
            />
          )}
          {!previous && <p className="mb-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 p-3 text-sm text-blue-800 dark:text-blue-200">Last time: no completed sets recorded for this exercise yet.</p>}

          {/* Goal Display */}
          {currentGoal && !showGoalEditor && (
            <div className="mb-3 p-3 bg-primary-50 dark:bg-primary-900/20 rounded-lg border border-primary-200 dark:border-primary-800">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                  <span className="text-sm font-medium text-primary-700 dark:text-primary-300">Goal for Today</span>
                </div>
                <button
                  onClick={() => {
                    // Convert stored kg to display unit for editing
                    const displayWeight = currentGoal.targetWeight
                      ? (Math.round(kgToDisplay(currentGoal.targetWeight, unitSystem) * 10) / 10).toString()
                      : '';
                    setGoalWeight(displayWeight);
                    setGoalReps(currentGoal.targetReps?.toString() || '');
                    setGoalRIR(currentGoal.targetRIR?.toString() || '');
                    setGoalSets(currentGoal.targetSets?.toString() || '');
                    setGoalNotes(currentGoal.notes || '');
                    setShowGoalEditor(true);
                  }}
                  className="p-1 text-primary-600 dark:text-primary-400 hover:bg-primary-100 dark:hover:bg-primary-800/30 rounded"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              </div>
              <div className="text-sm text-primary-800 dark:text-primary-200">
                <span className="font-semibold">{Math.round(kgToDisplay(currentGoal.targetWeight, unitSystem) * 10) / 10}{weightUnit}</span> x{' '}
                <span className="font-semibold">{currentGoal.targetReps} reps</span>
                {currentGoal.targetRIR != null && (
                  <span> @ RIR {currentGoal.targetRIR}</span>
                )}
                {currentGoal.targetSets && (
                  <span> ({currentGoal.targetSets} sets)</span>
                )}
              </div>
              {currentGoal.notes && (
                <p className="text-xs text-primary-600 dark:text-primary-400 mt-1">{currentGoal.notes}</p>
              )}
            </div>
          )}

          {/* Goal Editor */}
          {showGoalEditor && (
            <div className="mb-3 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
              <div className="flex items-center gap-2 mb-3">
                <Target className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Set Goal for Next Session</span>
              </div>
              <div className="grid grid-cols-4 gap-2 mb-2">
                <div>
                  <label className="text-xs text-gray-500 dark:text-gray-400">Weight ({weightUnit})</label>
                  <input
                    type="number"
                    value={goalWeight}
                    onChange={(e) => setGoalWeight(e.target.value)}
                    placeholder={weightUnit}
                    className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500 dark:text-gray-400">Reps</label>
                  <input
                    type="number"
                    value={goalReps}
                    onChange={(e) => setGoalReps(e.target.value)}
                    placeholder="reps"
                    className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500 dark:text-gray-400">RIR</label>
                  <input
                    type="number"
                    value={goalRIR}
                    onChange={(e) => setGoalRIR(e.target.value)}
                    placeholder="0-5"
                    inputMode="decimal"
                    min="0"
                    max="10"
                    step="0.5"
                    className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500 dark:text-gray-400">Sets</label>
                  <input
                    type="number"
                    value={goalSets}
                    onChange={(e) => setGoalSets(e.target.value)}
                    placeholder="#"
                    className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="mb-2">
                <label className="text-xs text-gray-500 dark:text-gray-400">Notes</label>
                <input
                  type="text"
                  value={goalNotes}
                  onChange={(e) => setGoalNotes(e.target.value)}
                  placeholder="e.g., Increase weight if hit all reps..."
                  className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowGoalEditor(false)}
                  className="flex-1 py-1.5 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-600 rounded"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveGoal}
                  className="flex-1 py-1.5 text-sm bg-primary-600 text-white rounded hover:bg-primary-700"
                >
                  Save Goal
                </button>
              </div>
            </div>
          )}

          {/* Set Goal Button (if no goal exists) */}
          {!currentGoal && !showGoalEditor && (
            <button
              onClick={() => setShowGoalEditor(true)}
              className="mb-3 flex items-center gap-2 text-sm text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300"
            >
              <Target className="w-4 h-4" />
              <span>Set goal for this exercise</span>
            </button>
          )}

          <div className="border-t border-gray-100 dark:border-gray-700 pt-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 mb-2 px-1">
              <span className="w-6 text-center">Set</span>
              <span className="w-14 text-center">Weight</span>
              <span className="w-3" />
              <span className="w-12 text-center">{workoutExercise.trackingType === 'duration' ? 'Seconds' : 'Reps'}</span>
              <span className="w-3" />
              <span className="w-10 text-center">RIR</span>
            </div>

            <div className="space-y-1">
              {workoutExercise.sets.map((set, index) => (
                <SetRow
                  key={set.id}
                  set={set}
                  index={index}
                  onUpdate={(updates) => onUpdateSet(set.id, updates)}
                  onRemove={() => onRemoveSet(set.id)}
                  onToggleComplete={() => onToggleSetComplete(set.id)}
                  unitSystem={unitSystem}
                  trackingType={workoutExercise.trackingType}
                  previousSet={previousRow?.sets[index]?.completed ? previousRow.sets[index] : undefined}
                />
              ))}
            </div>
          </div>

          <button
            onClick={onAddSet}
            className="mt-3 w-full py-2 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg text-gray-600 dark:text-gray-400 hover:border-primary-500 hover:text-primary-600 dark:hover:text-primary-400 transition-colors flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Add Set
          </button>
        </>
      )}
    </div>
  );
}
