import { useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, X, Clock, Save, Play, Layers, Dumbbell, ChevronDown, ChevronRight, Edit2, History } from 'lucide-react';
import { useStore } from '../store/useStore';
import { blockPrograms, getBlockProgram } from '../data/blockPrograms';

import type { Exercise, Routine } from '../types';
import { ExerciseSelector } from '../components/workout/ExerciseSelector';
import { WorkoutExerciseCard } from '../components/workout/WorkoutExerciseCard';
import { RestTimer } from '../components/workout/RestTimer';
import { getCompletedSetCount, getTotalSetCount } from '../utils/workoutMetrics';
import { RoutineGroupEditModal } from '../components/workout/RoutineGroupEditModal';
import { pluralize } from '../utils/pluralize';
import { DailyBriefing } from '../components/workout/DailyBriefing';
import { FinishWorkoutDialog } from '../components/workout/FinishWorkoutDialog';
import { useKeyboardOpen } from '../hooks/useKeyboardOpen';
import { groupWorkoutExercises } from '../utils/workoutGroups';
import { sessionWeekNumber } from '../utils/previousSession';
import { CardioCard } from '../components/workout/CardioCard';
import { isCardioRow, isCardioSession } from '../utils/cardio';
import { useToday } from '../hooks/useToday';

function ProgramAccordion({
  programName,
  routines,
  onStartRoutine,
}: {
  programName: string;
  routines: Routine[];
  onStartRoutine: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const totalExercises = routines.reduce((sum, r) => sum + r.exercises.length, 0);

  const handleEditProgram = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsEditing(true);
  };

  return (
    <div className="rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
      {/* Header row: the expand toggle, edit, and chevron are sibling buttons —
          never nested (a <button> inside a <button> is invalid HTML and
          ambiguous for assistive tech). */}
      <div className="flex items-center pr-2">
        <button
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          className="flex-1 flex items-center gap-3 px-4 py-4 text-left hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
        >
          <div className="w-10 h-10 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center flex-shrink-0">
            <Dumbbell className="w-5 h-5 text-primary-600 dark:text-primary-400" />
          </div>
          <div className="flex-1 text-left">
            <h3 className="font-bold text-gray-900 dark:text-white text-base">
              {programName}
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {pluralize(routines.length, 'day')} &middot; {pluralize(totalExercises, 'exercise')}
            </p>
          </div>
        </button>
        <button
          onClick={handleEditProgram}
          className="p-2 flex-shrink-0 text-gray-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700"
          title="Edit Routine Name"
        >
          <Edit2 className="w-4 h-4" />
        </button>
        <button
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          aria-label={expanded ? 'Collapse program' : 'Expand program'}
          className="p-1 flex-shrink-0 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
        >
          {expanded ? (
            <ChevronDown className="w-5 h-5 text-gray-400 dark:text-gray-500" />
          ) : (
            <ChevronRight className="w-5 h-5 text-gray-400 dark:text-gray-500" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="px-4 pb-4 space-y-2">
          {routines.map((routine) => (
            <button
              key={routine.id}
              onClick={() => onStartRoutine(routine.id)}
              className="w-full flex items-center gap-4 p-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
            >
              <div className="w-10 h-10 bg-accent-100 dark:bg-accent-900/30 rounded-lg flex items-center justify-center">
                <Clock className="w-5 h-5 text-accent-600 dark:text-accent-400" />
              </div>
              <div className="text-left flex-1">
                <h4 className="font-semibold text-gray-900 dark:text-white text-sm">{routine.name}</h4>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {pluralize(routine.exercises.length, 'exercise')}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      {isEditing && (
        <RoutineGroupEditModal
          programName={programName}
          routines={routines}
          onClose={() => setIsEditing(false)}
        />
      )}
    </div>
  );
}

export function Workout() {
  const navigate = useNavigate();
  // Fixed bars float over the fields on iOS while the keyboard is up; hide them while typing.
  const typing = useKeyboardOpen();
  const today = useToday();
  const currentSession = useStore((state) => state.currentSession);
  const routines = useStore((state) => state.routines);
  const user = useStore((state) => state.user);
  const startWorkout = useStore((state) => state.startWorkout);
  const endWorkout = useStore((state) => state.endWorkout);
  const cancelWorkout = useStore((state) => state.cancelWorkout);
  const addExerciseToSession = useStore((state) => state.addExerciseToSession);
  const removeExerciseFromSession = useStore((state) => state.removeExerciseFromSession);
  const addSetToExercise = useStore((state) => state.addSetToExercise);
  const updateSet = useStore((state) => state.updateSet);
  const removeSet = useStore((state) => state.removeSet);
  const toggleSetComplete = useStore((state) => state.toggleSetComplete);
  const setCurrentSessionDate = useStore((state) => state.setCurrentSessionDate);
  const startWorkoutFromRoutine = useStore((state) => state.startWorkoutFromRoutine);
  const customPrograms = useStore((state) => state.customPrograms);
  const trainingPlans = useStore((state) => state.trainingPlans);
  const [expandedExercise, setExpandedExercise] = useState<{ sessionId: string; groupId: string | null } | null>(null);

  // A session started here (name, routine or the daily briefing) replaces the
  // start screen on the same route, so ScrollToTop does not fire; open it at the top.
  const sessionId = currentSession?.id;
  const previousSessionId = useRef(sessionId);
  useLayoutEffect(() => {
    if (sessionId && !previousSessionId.current) window.scrollTo(0, 0);
    previousSessionId.current = sessionId;
  }, [sessionId]);

  // Get user's preferred unit system, default to metric
  const unitSystem = user?.unitSystem || 'metric';

  const [showExerciseSelector, setShowExerciseSelector] = useState(false);
  const [showRestTimer, setShowRestTimer] = useState(false);
  const [restSeconds, setRestSeconds] = useState(90);
  const [restTimerKey, setRestTimerKey] = useState(0);
  const [workoutName, setWorkoutName] = useState('');
  const [showNameInput, setShowNameInput] = useState(false);
  const [finishError, setFinishError] = useState('');
  const [showFinish, setShowFinish] = useState(false);

  const handleStartEmptyWorkout = () => {
    setShowNameInput(true);
  };

  const handleConfirmStartWorkout = () => {
    if (workoutName.trim()) {
      startWorkout(workoutName.trim());
      setShowNameInput(false);
      setWorkoutName('');
    }
  };

  const handleStartFromRoutine = (routineId: string) => {
    startWorkoutFromRoutine(routineId);
  };



  const handleAddExercise = (exercise: Exercise) => {
    addExerciseToSession(exercise);
    setShowExerciseSelector(false);
  };

  const handleEndWorkout = () => {
    const completed = currentSession ? getCompletedSetCount(currentSession.exercises) : 0;
    if (!completed) { setFinishError('Complete at least one set to save this workout. Use Cancel if you did not train.'); return; }
    setFinishError('');
    setShowRestTimer(false);
    setShowFinish(true);
  };

  const handleCancelWorkout = () => {
    if (window.confirm('Cancel this workout? Progress will be lost.')) {
      cancelWorkout();
    }
  };

  // No active session - show start options
  if (!currentSession) {
    return (
      <div className="px-4 py-6">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Start Workout</h1>
          <button
            onClick={() => navigate('/history')}
            className="flex items-center gap-1.5 text-sm font-medium text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 transition-colors"
          >
            <History className="w-4 h-4" />
            History
          </button>
        </div>

        {/* Morning cardio, then the evening lifting briefing */}
        <div className="mb-5"><CardioCard /></div>
        <div className="mb-5"><DailyBriefing /></div>
        <button className="btn-secondary w-full mb-5 flex items-center justify-between" onClick={() => navigate('/programs')}><span>Programs · Create, edit & schedule</span><ChevronRight className="w-4 h-4" /></button>
        {/* Name input modal */}
        {showNameInput && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-gray-800 rounded-xl p-6 w-full max-w-sm">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Name Your Workout</h2>
              <input
                type="text"
                value={workoutName}
                onChange={(e) => setWorkoutName(e.target.value)}
                placeholder="e.g., Push Day, Leg Day..."
                className="input mb-4"
                autoFocus
              />
              <div className="flex gap-3">
                <button
                  onClick={() => setShowNameInput(false)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmStartWorkout}
                  disabled={!workoutName.trim()}
                  className="btn-primary flex-1"
                >
                  Start
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Start empty workout */}
        <button
          onClick={handleStartEmptyWorkout}
          className="w-full card flex items-center gap-4 mb-6 hover:shadow-md transition-shadow"
        >
          <div className="w-14 h-14 bg-primary-100 dark:bg-primary-900/30 rounded-xl flex items-center justify-center">
            <Play className="w-7 h-7 text-primary-600 dark:text-primary-400" />
          </div>
          <div className="text-left flex-1">
            <h3 className="font-semibold text-gray-900 dark:text-white">Empty Workout</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400">Start from scratch and add exercises</p>
          </div>
        </button>

        {/* Start from routine */}
        {routines.length > 0 && (
          <div>
            <h2 className="font-semibold text-gray-900 dark:text-white mb-3">Start from Routine</h2>
            <div className="space-y-3">
              {/* Group routines by program */}
              {(() => {
                const groups: Record<string, typeof routines> = {};
                const ungrouped: typeof routines = [];
                routines.forEach((r) => {
                  if (r.program) {
                    if (!groups[r.program]) groups[r.program] = [];
                    groups[r.program].push(r);
                  } else {
                    ungrouped.push(r);
                  }
                });

                return (
                  <>
                    {Object.entries(groups).map(([programName, programRoutines]) => (
                      <ProgramAccordion
                        key={programName}
                        programName={programName}
                        routines={programRoutines}
                        onStartRoutine={handleStartFromRoutine}
                      />
                    ))}
                    {ungrouped.map((routine) => (
                      <button
                        key={routine.id}
                        onClick={() => handleStartFromRoutine(routine.id)}
                        className="w-full card flex items-center gap-4 hover:shadow-md transition-shadow"
                      >
                        <div className="w-12 h-12 bg-accent-100 dark:bg-accent-900/30 rounded-xl flex items-center justify-center">
                          <Clock className="w-6 h-6 text-accent-600 dark:text-accent-400" />
                        </div>
                        <div className="text-left flex-1">
                          <h3 className="font-semibold text-gray-900 dark:text-white">{routine.name}</h3>
                          <p className="text-sm text-gray-500 dark:text-gray-400">
                            {pluralize(routine.exercises.length, 'exercise')}
                          </p>
                        </div>
                      </button>
                    ))}
                  </>
                );
              })()}
            </div>

            {/* Create Routine Button (always visible if they have routines) */}
            <button
              onClick={() => navigate('/routines/new')}
              className="w-full mt-4 py-3 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl text-gray-600 dark:text-gray-400 hover:border-primary-500 hover:text-primary-600 dark:hover:text-primary-400 transition-colors flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" />
              Create a Routine
            </button>
          </div>
        )}

        {routines.length === 0 && (
          <div className="text-center py-8">
            <p className="text-gray-500 dark:text-gray-400 mb-4">
              Create routines to quickly start pre-planned workouts
            </p>
            <button
              onClick={() => navigate('/routines/new')}
              className="btn-primary w-full max-w-xs mx-auto flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" />
              Create a Routine
            </button>
          </div>
        )}

        {/* Blocks */}
        <div className="mt-6">
          <h2 className="font-semibold text-gray-900 dark:text-white mb-3">Program library</h2>
          <div className="space-y-3">
            {[...customPrograms, ...blockPrograms].map((p) => (
              <button key={p.id} onClick={() => navigate(`/blocks?program=${p.id}`)} className="card w-full flex items-center gap-3 text-left"><Layers className="w-5 h-5 text-primary-500 shrink-0" /><span className="flex-1"><strong className="block text-gray-900 dark:text-white">{p.name}</strong><span className="text-xs text-gray-500 dark:text-gray-400">{p.blocks.reduce((count, block) => count + block.weeks.length, 0)} weeks · {p.frequency}</span></span><ChevronRight className="w-4 h-4" /></button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Active session - show workout logging
  const totalCompletedSets = getCompletedSetCount(currentSession.exercises);
  const totalSets = getTotalSetCount(currentSession.exercises);
  const groups = groupWorkoutExercises(currentSession.exercises);
  const expandedId = expandedExercise?.sessionId === currentSession.id ? expandedExercise.groupId
    : groups.find((group) => group.entries.some((entry) => entry.exercise.sets.some((set) => !set.completed)))?.id ?? groups[0]?.id;
  const weekNumber = sessionWeekNumber(currentSession, trainingPlans, (id) => customPrograms.find((program) => program.id === id) || getBlockProgram(id));
  const cardioSession = isCardioSession(currentSession);

  return (
    <div className="px-3 sm:px-4 py-5 pb-40">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          {weekNumber && currentSession.origin && <p className="text-[11px] uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">Week {weekNumber} · Day {currentSession.origin.dayIndex + 1}</p>}
          {cardioSession && <p className="text-[11px] uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-1">Morning cardio</p>}
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">{currentSession.name}</h1>
          {/* Cardio can be logged later in the day (or another day) against the date it was done. */}
          {cardioSession && <label className="mt-1 flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">Date
            <input type="date" value={currentSession.date} max={today} onChange={(event) => setCurrentSessionDate(event.target.value)}
              className="h-11 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-2 text-base text-gray-900 dark:text-white" />
          </label>}
          {finishError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{finishError}</p>}
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {totalCompletedSets}/{totalSets} sets completed
          </p>
        </div>
        <button
          onClick={handleCancelWorkout}
          aria-label="Cancel workout"
          className="p-2 text-gray-500 hover:text-red-600 dark:hover:text-red-400 transition-colors"
        >
          <X className="w-6 h-6" />
        </button>
      </div>
      <div role="progressbar" aria-label="Completed sets" aria-valuemin={0} aria-valuemax={totalSets || 1} aria-valuenow={totalCompletedSets} className="h-1 rounded-full bg-gray-200 dark:bg-gray-700 mb-5 overflow-hidden"><div className="h-full bg-primary-600 rounded-full" style={{ width: `${totalSets ? totalCompletedSets / totalSets * 100 : 0}%` }} /></div>

      {/* Exercises */}
      {currentSession.exercises.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-gray-500 dark:text-gray-400 mb-4">No exercises added yet</p>
          <button
            onClick={() => setShowExerciseSelector(true)}
            className="btn-primary"
          >
            <Plus className="w-5 h-5 mr-2" />
            Add Exercise
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map((group) => {
            return (
              <WorkoutExerciseCard
                key={group.id}
                group={group}
                expanded={group.id === expandedId}
                onToggleExpanded={() => setExpandedExercise({ sessionId: currentSession.id, groupId: group.id === expandedId ? null : group.id })}
                onAddSet={addSetToExercise}
                onUpdateSet={updateSet}
                onRemoveSet={removeSet}
                onToggleSetComplete={(exerciseId, setId) => {
                  const we = currentSession.exercises.find((exercise) => exercise.id === exerciseId)!;
                  const wasCompleted = we.sets.find((set) => set.id === setId)?.completed;
                  toggleSetComplete(we.id, setId);
                  const completed = useStore.getState().currentSession?.exercises.find((exercise) => exercise.id === we.id)?.sets.find((set) => set.id === setId)?.completed;
                  if (!wasCompleted && completed) {
                    setFinishError('');
                    // Cardio has no rest between sets; ordinary rows in a cardio session still rest.
                    if (isCardioRow(we)) return;
                    setRestSeconds(we.restSeconds || 90);
                    setRestTimerKey((key) => key + 1);
                    setShowRestTimer(true);
                  }
                }}
                onRemove={() => group.entries.forEach((entry) => removeExerciseFromSession(entry.exercise.id))}
                unitSystem={unitSystem}
              />
            );
          })}
        </div>
      )}

      {/* Add exercise button */}
      {currentSession.exercises.length > 0 && (
        <button
          onClick={() => setShowExerciseSelector(true)}
          className="mt-4 w-full py-3 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl text-gray-600 dark:text-gray-400 hover:border-primary-500 hover:text-primary-600 dark:hover:text-primary-400 transition-colors flex items-center justify-center gap-2"
        >
          <Plus className="w-5 h-5" />
          Add Exercise
        </button>
      )}

      {/* Exercise selector modal */}
      {showExerciseSelector && (
        <ExerciseSelector
          onSelect={handleAddExercise}
          onClose={() => setShowExerciseSelector(false)}
        />
      )}

      {/* Rest timer */}
      {showFinish && <FinishWorkoutDialog
        completed={getCompletedSetCount(currentSession.exercises)}
        total={getTotalSetCount(currentSession.exercises)}
        scheduled={!!currentSession.origin?.workoutId}
        cardio={cardioSession}
        onClose={() => setShowFinish(false)}
        onSave={() => { endWorkout(); navigate('/'); }}
      />}
      {showRestTimer && (
        // Hidden, not unmounted, while typing so the countdown keeps running.
        <div hidden={typing}>
          <RestTimer key={restTimerKey} defaultSeconds={restSeconds} onClose={() => setShowRestTimer(false)} />
        </div>
      )}

      {/* Bottom action bar */}
      {currentSession.exercises.length > 0 && (
        <div hidden={typing} className="fixed bottom-20 left-0 right-0 z-30 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 p-4">
          <div className="max-w-lg mx-auto flex gap-3">
            <button
              onClick={() => setShowRestTimer(true)}
              aria-label="Rest Timer"
              className="btn-secondary flex-1 flex items-center justify-center gap-2"
            >
              <Clock className="w-5 h-5" />
              Rest
            </button>
            <button
              onClick={handleEndWorkout}
              aria-label="Finish Workout"
              className="btn-primary flex-1 flex items-center justify-center gap-2"
            >
              <Save className="w-5 h-5" />
              Finish
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
