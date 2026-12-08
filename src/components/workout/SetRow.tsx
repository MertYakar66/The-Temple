import { Check, MessageSquare, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import type { WorkoutSet, UnitSystem } from '../../types';
import { kgToDisplay, displayToKg, getWeightUnit } from '../../utils/weight';

interface SetRowProps {
  trackingType?: 'reps' | 'duration';
  set: WorkoutSet;
  index: number;
  label?: string;
  onUpdate: (updates: Partial<WorkoutSet>) => void;
  onRemove: () => void;
  onToggleComplete: () => void;
  unitSystem: UnitSystem;
  previousSet?: WorkoutSet;
}

export function SetRow({ set, index, label, onUpdate, onRemove, onToggleComplete, unitSystem, previousSet, trackingType = 'reps' }: SetRowProps) {
  const [showDetails, setShowDetails] = useState(false);
  const detailsId = useId();
  const timed = trackingType === 'duration';
  const quantity = timed ? set.durationSeconds ?? 0 : set.reps;
  const weightUnit = getWeightUnit(unitSystem);
  const displayWeight = (weight: number) => Math.round(kgToDisplay(weight, unitSystem) * 10) / 10;
  const previous = previousSet?.completed ? previousSet : undefined;
  const inputClass = 'w-full min-w-0 h-11 px-0.5 text-base text-center border border-gray-200 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white disabled:opacity-60';

  return (
    <div className="py-1" data-set-id={set.id}>
      <div className="workout-set-grid">
        <span className="text-[11px] text-gray-500 dark:text-gray-400">{label ?? index + 1}</span>
        <div className="text-xs text-gray-600 dark:text-gray-300 tabular-nums" aria-label={`Set ${index + 1} last time`}>
          {previous ? <span className="flex flex-wrap gap-x-1"><span>{displayWeight(previous.weight)}</span><span>× {timed ? `${previous.durationSeconds ?? 0}s` : previous.reps}</span></span> : '—'}
        </div>
        <input type="number" inputMode="decimal" aria-label={`Set ${index + 1} weight in ${weightUnit}`} min="0" step="any"
          value={set.weight ? displayWeight(set.weight) : ''} placeholder="—" disabled={set.completed} className={inputClass}
          onChange={(event) => onUpdate({ weight: displayToKg(parseFloat(event.target.value) || 0, unitSystem) })} />
        <input type="number" inputMode="numeric" aria-label={`Set ${index + 1} ${timed ? 'seconds' : 'reps'}`} min="0" step="1"
          value={quantity || ''} placeholder="—" disabled={set.completed} className={inputClass}
          onChange={(event) => onUpdate(timed ? { durationSeconds: parseInt(event.target.value) || 0 } : { reps: parseInt(event.target.value) || 0 })} />
        <button type="button" onClick={() => setShowDetails(!showDetails)} aria-expanded={showDetails} aria-controls={detailsId}
          aria-label={`${set.notes ? 'Edit' : 'Add'} comment for set ${index + 1}`} title="Comment and RIR"
          className={`h-11 w-11 flex items-center justify-center rounded-lg ${set.notes ? 'text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/20' : 'text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'}`}>
          <MessageSquare className={`w-4 h-4 ${set.notes ? 'fill-current' : ''}`} />
        </button>
        <button type="button" onClick={onToggleComplete} aria-label={`${set.completed ? 'Undo' : 'Complete'} set ${index + 1}`} aria-pressed={set.completed}
          disabled={!set.completed && quantity < 1} title={quantity < 1 ? `Enter ${timed ? 'seconds' : 'reps'} before completing this set` : undefined}
          className={`w-11 h-11 rounded-lg flex items-center justify-center disabled:opacity-40 ${set.completed ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'}`}>
          <Check className="w-4 h-4" />
        </button>
      </div>
      {showDetails && <div id={detailsId} className="mt-2 mb-2 space-y-3 rounded-lg border border-gray-200 dark:border-gray-700 p-3">
        <label className="block text-xs text-gray-500 dark:text-gray-400">Comment · set {index + 1}
          <textarea aria-label={`Comment for set ${index + 1}`} value={set.notes ?? ''} rows={2}
            onChange={(event) => onUpdate({ notes: event.target.value || null })}
            placeholder="How did this set feel?" className="input mt-1 resize-y text-base" />
        </label>
        {previous?.notes && <p className="text-xs text-gray-500 dark:text-gray-400 break-words">Last comment: “{previous.notes}”</p>}
        <div className="flex items-end justify-between gap-3">
          <label className="text-xs text-gray-500 dark:text-gray-400">RIR
            <input type="number" aria-label={`Set ${index + 1} RIR`} value={set.rir ?? ''} inputMode="decimal" min="0" max="10" step="0.5"
              onChange={(event) => { const value = parseFloat(event.target.value); onUpdate({ rir: event.target.value === '' || !Number.isFinite(value) ? null : Math.min(10, Math.max(0, Math.round(value * 2) / 2)) }); }}
              placeholder={previous?.rir != null ? String(previous.rir) : '—'} className="input block mt-1 w-20 text-base" />
          </label>
          <button type="button" onClick={onRemove} aria-label={`Remove set ${index + 1}`} className="min-h-11 flex items-center gap-1 text-xs text-red-600 dark:text-red-400"><Trash2 className="w-3.5 h-3.5" />Remove set</button>
        </div>
      </div>}
    </div>
  );
}
