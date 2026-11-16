import { ChevronDown, ChevronUp, History } from 'lucide-react';
import { useState } from 'react';
import { differenceInCalendarDays, format } from 'date-fns';
import type { UnitSystem } from '../../types';
import { kgToDisplay, getWeightUnit } from '../../utils/weight';
import { parseDateStamp } from '../../utils/date';
import {
  formatPrescription,
  getPrescription,
  numberedCompletedSets,
  sameNote,
  sameTarget,
  type ExercisePrescription,
  type PreviousExerciseSession,
  type PreviousInstanceMatch,
} from '../../utils/previousSession';

interface PreviousSessionPanelProps {
  previous: PreviousExerciseSession;
  /** Which of previous.instances lines up with the current card. */
  match: PreviousInstanceMatch;
  today: ExercisePrescription | null;
  /** Program week of the previous session, when it came from a program. */
  weekNumber: number | null;
  unitSystem: UnitSystem;
}

function whenLabel(date: string): string {
  const day = parseDateStamp(date);
  const ago = differenceInCalendarDays(new Date(), day);
  const relative = ago <= 0 ? 'today' : ago === 1 ? 'yesterday' : `${ago} days ago`;
  return `${format(day, 'EEE, MMM d')} (${relative})`;
}

function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** "Last time" for one exercise: what was prescribed then (if it differs) and every completed set. */
export function PreviousSessionPanel({ previous, match, today, weekNumber, unitSystem }: PreviousSessionPanelProps) {
  const [open, setOpen] = useState(true);
  const { session, instances } = previous;
  const weightUnit = getWeightUnit(unitSystem);
  const kg = (value: number) => `${Math.round(kgToDisplay(value, unitSystem) * 10) / 10} ${weightUnit}`;
  const matchedIndex = match.index;
  const matchedPrescription = getPrescription(instances[matchedIndex]);
  const targetSame = !!today && !!matchedPrescription && sameTarget(matchedPrescription, today);
  const noteSame = sameNote(matchedPrescription, today);
  // List the matched instance first so the most relevant numbers lead.
  const ordered = [matchedIndex, ...instances.map((_, i) => i).filter((i) => i !== matchedIndex)];

  return (
    <div className="mb-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="w-full flex items-start gap-2 px-3 py-2 text-left"
      >
        <History className="w-4 h-4 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
        <span className="flex-1 min-w-0">
          <span className="block text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">Last time</span>
          <span className="block text-sm text-blue-900 dark:text-blue-100">
            {whenLabel(session.date)} · {session.name}{weekNumber ? ` · Week ${weekNumber}` : ''}
          </span>
        </span>
        {open ? <ChevronUp className="w-4 h-4 text-blue-500 mt-1" /> : <ChevronDown className="w-4 h-4 text-blue-500 mt-1" />}
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-3">
          {targetSame && (
            <p className="text-xs text-blue-700 dark:text-blue-300">
              {noteSame ? 'Same target and notes as today.' : 'Same target as today. The note was different:'}
            </p>
          )}
          {!targetSame && <p className="text-xs font-medium text-blue-700 dark:text-blue-300">{matchedPrescription ? 'Different target last time — compare the completed sets below.' : 'Previous target was not recorded.'}</p>}
          {ordered.map((index) => {
            const instance = instances[index];
            const prescription = getPrescription(instance);
            const matchedRow = index === matchedIndex;
            // The matching row repeats only what differs from today; other rows show their target.
            const target = prescription ? formatPrescription(prescription) : '';
            const showTarget = !!target;
            const showNote = matchedRow && !noteSame && (!!prescription?.note || !!today?.note);
            return (
              <div
                key={instance.id}
                className={instances.length > 1 && matchedRow ? 'border-l-2 border-blue-500 pl-2' : ''}
              >
                {instances.length > 1 && (
                  <p className="text-xs font-medium text-blue-700 dark:text-blue-300 mb-0.5">
                    {matchedRow
                      ? (match.exact ? 'Matching target' : `Previous row ${index + 1} of ${instances.length} · different target`)
                      : `Also that day (row ${index + 1} of ${instances.length})`}
                  </p>
                )}
                {showTarget && (
                  <p className="text-sm text-blue-900 dark:text-blue-100">
                    <span className="font-medium">Target then:</span> {target}
                    {prescription?.weightKg ? ` × ${kg(prescription.weightKg)}` : ''}
                  </p>
                )}
                {showNote && (
                  <p className="text-xs text-blue-800 dark:text-blue-200 mt-0.5">
                    <span className="font-medium">Note then:</span> {prescription?.note || 'none'}
                  </p>
                )}
                <ol className="mt-1 space-y-0.5">
                  {numberedCompletedSets(instance).map(({ set, number }) => (
                    <li key={set.id} className="text-sm text-gray-800 dark:text-gray-200">
                      <span className="font-medium">{ordinal(number)} set:</span>{' '}
                      {set.durationSeconds !== undefined ? `${set.durationSeconds} s` : `${set.reps} reps`}
                      {' · '}
                      {set.weight ? kg(set.weight) : 'bodyweight'}
                      {set.rir !== undefined && set.rir !== null && ` · RIR ${set.rir}`}
                      {set.notes && <span className="block text-xs italic text-gray-500 dark:text-gray-400">“{set.notes}”</span>}
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
