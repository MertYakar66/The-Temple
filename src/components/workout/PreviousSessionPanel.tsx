import type { ReactNode } from 'react';
import { format } from 'date-fns';
import type { UnitSystem } from '../../types';
import { getWeightUnit } from '../../utils/weight';
import { displayLoad } from '../../utils/liftMaxes';
import { parseDateStamp } from '../../utils/date';
import { formatPrescription, getPrescription, numberedCompletedSets, sameTarget, type PreviousExerciseSession } from '../../utils/previousSession';
import { correspondingPreviousRow, prescriptionRole, type WorkoutExerciseEntry } from '../../utils/workoutGroups';
import { formatCardioSet, isCardioRow } from '../../utils/cardio';

interface PreviousSessionPanelProps {
  previous: PreviousExerciseSession | null;
  entries: WorkoutExerciseEntry[];
  weekNumber: number | null;
  unitSystem: UnitSystem;
  children?: ReactNode;
}

/** Quiet summary by default; each historical row and completed set appears once in Details. */
export function PreviousSessionPanel({ previous, entries, weekNumber, unitSystem, children }: PreviousSessionPanelProps) {
  const unit = getWeightUnit(unitSystem);
  const same = previous && entries.every((entry) => {
    const row = correspondingPreviousRow(previous, entry);
    const today = getPrescription(entry.exercise);
    return row && today && sameTarget(getPrescription(row), today);
  });
  const cardio = entries.some((entry) => isCardioRow(entry.exercise));
  const comparison = previous?.instances.some((instance) => getPrescription(instance)) ? (same ? 'Same target' : 'Different target') : 'Target not recorded';
  return <details className="border-t border-gray-100 dark:border-gray-700 mb-2 group/history">
    <summary className="min-h-11 flex items-center justify-between gap-2 list-none cursor-pointer [&::-webkit-details-marker]:hidden">
      <span className="text-[11px] text-gray-500 dark:text-gray-400">{previous
        ? `Last: ${format(parseDateStamp(previous.session.date), 'd MMM')} · ${comparison}`
        : 'No previous sets yet'}</span>
      <span className="text-xs text-primary-600 dark:text-primary-400 whitespace-nowrap"><span className="group-open/history:hidden">Details</span><span className="hidden group-open/history:inline">Hide details</span></span>
    </summary>
    <div className="pb-3 space-y-3 text-xs text-gray-500 dark:text-gray-400">
      {previous && <>
        <p>{previous.session.name}{weekNumber ? ` · Week ${weekNumber}` : ''} · {format(parseDateStamp(previous.session.date), 'd MMM yyyy')}</p>
        {previous.instances.map((instance, index) => {
          const prescription = getPrescription(instance);
          const cardioRow = cardio || isCardioRow(instance);
          // A cardio target is its routineTarget.prescription ("1 × 30 min"); anything else would read as "1 sets".
          const target = cardioRow ? (instance.routineTarget?.prescription && prescription ? formatPrescription(prescription) : null)
            : prescription ? formatPrescription(prescription) : null;
          return <div key={instance.id} className="space-y-1">
            {previous.instances.length > 1 && <p className="font-medium text-gray-700 dark:text-gray-200">{prescriptionRole(prescription) ?? `Row ${index + 1}`}</p>}
            <p>Target then: {target ?? 'Not recorded'}{!cardioRow && prescription?.weightKg ? ` · ${displayLoad(prescription.weightKg, unitSystem)} ${unit}` : ''}</p>
            <ol className="space-y-1">{numberedCompletedSets(instance).map(({ set, number }) => <li key={set.id}>
              <span className="text-gray-700 dark:text-gray-200">Set {number}: {cardioRow ? formatCardioSet(set, unitSystem)
                : `${displayLoad(set.weight, unitSystem)} ${unit} × ${(instance.trackingType ?? 'reps') === 'duration' ? `${set.durationSeconds ?? 0}s` : set.reps}${set.rir != null ? ` · RIR ${set.rir}` : ''}`}</span>
              {set.notes && <p className="break-words mt-0.5">“{set.notes}”</p>}
            </li>)}</ol>
            {prescription?.note && <p className="break-words">Note then: {prescription.note}</p>}
          </div>;
        })}
      </>}
      {children}
    </div>
  </details>;
}
