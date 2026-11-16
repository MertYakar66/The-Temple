import { useState } from 'react';
import type { UnitSystem } from '../../types';
import { useStore } from '../../store/useStore';
import { displayToKg, getWeightUnit, kgToDisplay } from '../../utils/weight';

export function ExerciseGoalEditor({ exerciseId, unitSystem, onClose }: { exerciseId: string; unitSystem: UnitSystem; onClose: () => void }) {
  const goal = useStore((state) => state.getExerciseGoal(exerciseId));
  const saveGoal = useStore((state) => state.setExerciseGoal);
  const [weight, setWeight] = useState(goal?.targetWeight ? String(Math.round(kgToDisplay(goal.targetWeight, unitSystem) * 10) / 10) : '');
  const [reps, setReps] = useState(goal?.targetReps ? String(goal.targetReps) : '');
  const [rir, setRir] = useState(goal?.targetRIR != null ? String(goal.targetRIR) : '');
  const [sets, setSets] = useState(goal?.targetSets ? String(goal.targetSets) : '');
  const [notes, setNotes] = useState(goal?.notes ?? '');
  return <form className="mt-3 border-t border-gray-100 dark:border-gray-700 pt-3 space-y-3" aria-label="Exercise goal" onSubmit={(event) => {
    event.preventDefault();
    saveGoal({ exerciseId, targetWeight: displayToKg(parseFloat(weight) || 0, unitSystem), targetReps: parseInt(reps) || 0,
      targetRIR: rir && Number.isFinite(parseFloat(rir)) ? Math.min(10, Math.max(0, Math.round(parseFloat(rir) * 2) / 2)) : null,
      targetSets: sets ? parseInt(sets) : null, notes });
    onClose();
  }}>
    <p className="text-sm font-medium text-gray-900 dark:text-white">Goal for next session</p>
    <div className="grid grid-cols-2 gap-3">
      <label className="text-xs text-gray-500 dark:text-gray-400">Weight ({getWeightUnit(unitSystem)})<input className="input mt-1" type="number" min="0" step="any" value={weight} onChange={(event) => setWeight(event.target.value)} /></label>
      <label className="text-xs text-gray-500 dark:text-gray-400">Reps<input className="input mt-1" type="number" min="0" value={reps} onChange={(event) => setReps(event.target.value)} /></label>
      <label className="text-xs text-gray-500 dark:text-gray-400">RIR<input className="input mt-1" type="number" min="0" max="10" step="0.5" value={rir} onChange={(event) => setRir(event.target.value)} /></label>
      <label className="text-xs text-gray-500 dark:text-gray-400">Sets<input className="input mt-1" type="number" min="0" value={sets} onChange={(event) => setSets(event.target.value)} /></label>
    </div>
    <label className="block text-xs text-gray-500 dark:text-gray-400">Goal notes<input className="input mt-1" value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
    <div className="flex gap-2"><button type="button" className="btn-secondary flex-1" onClick={onClose}>Cancel</button><button type="submit" className="btn-primary flex-1">Save goal</button></div>
  </form>;
}
