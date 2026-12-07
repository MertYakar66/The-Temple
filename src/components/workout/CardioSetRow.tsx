import { Check, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useId, useState, type ChangeEvent } from 'react';
import type { UnitSystem, WorkoutSet } from '../../types';
import { CARDIO_LIMITS, distanceUnit, displayToKm, formatCardioSet, kmToDisplay, speedUnit, type CardioMetric } from '../../utils/cardio';

interface CardioSetRowProps {
  set: WorkoutSet;
  index: number;
  label?: string;
  onUpdate: (updates: Partial<WorkoutSet>) => void;
  onRemove: () => void;
  onToggleComplete: () => void;
  unitSystem: UnitSystem;
  previousSet?: WorkoutSet;
}

type DrawerMetric = 'inclinePercent' | 'speedKmh' | 'level' | 'avgHeartRate' | 'calories';
type FieldKey = 'minutes' | 'distanceKm' | DrawerMetric;

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;
const clamp = (field: CardioMetric | 'minutes', value: number) => Math.min(CARDIO_LIMITS[field].max, Math.max(CARDIO_LIMITS[field].min, value));
/** Number inputs report '' for empty or unparseable text. */
const parse = (raw: string) => { const value = parseFloat(raw); return raw.trim() === '' || !Number.isFinite(value) ? null : value; };

/**
 * One cardio set: minutes and distance on the main row; machine settings,
 * results and the comment in the drawer. Cleared fields emit null, never
 * undefined (Firestore invariants #1/#10). Values are clamped to CARDIO_LIMITS
 * so the store's validation never silently drops an edit.
 */
export function CardioSetRow({ set, index, label, onUpdate, onRemove, onToggleComplete, unitSystem, previousSet }: CardioSetRowProps) {
  const [showDetails, setShowDetails] = useState(false);
  // While a field is being typed in, show the raw text: re-formatting (or
  // clamping a heart rate of "1" up to 30) mid-entry would fight the keyboard.
  const [drafts, setDrafts] = useState<Partial<Record<FieldKey, string>>>({});
  const detailsId = useId();
  const n = index + 1;
  const distance = distanceUnit(unitSystem);
  const speed = speedUnit(unitSystem);
  const seconds = set.durationSeconds ?? 0;
  const previous = previousSet?.completed ? previousSet : undefined;
  const hasDetails = !!set.notes || (['inclinePercent', 'speedKmh', 'level', 'avgHeartRate', 'calories'] as const).some((field) => set[field] != null);
  const inputClass = 'w-full min-w-0 h-11 px-0.5 text-base text-center border border-gray-200 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white disabled:opacity-60';

  const bind = (key: FieldKey, formatted: string, emit: (value: number | null) => void) => ({
    value: drafts[key] ?? formatted,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const raw = event.target.value;
      setDrafts((current) => ({ ...current, [key]: raw }));
      emit(parse(raw));
    },
    onBlur: () => setDrafts((current) => { const next = { ...current }; delete next[key]; return next; }),
  });
  const shown = (value: number | null | undefined, places: number, convert = false) =>
    value == null ? '' : String(round(convert ? kmToDisplay(value, unitSystem) : value, places));

  const drawerFields: { field: DrawerMetric; label: string; aria: string; places: number; convert?: boolean }[] = [
    { field: 'inclinePercent', label: 'Incline (%)', aria: 'incline percent', places: 1 },
    { field: 'speedKmh', label: `Speed (${speed})`, aria: `speed in ${speed}`, places: 2, convert: true },
    { field: 'level', label: 'Level', aria: 'level', places: 1 },
    { field: 'avgHeartRate', label: 'Avg HR (bpm)', aria: 'average heart rate in bpm', places: 0 },
    { field: 'calories', label: 'Calories (kcal)', aria: 'calories in kcal', places: 0 },
  ];
  const toStored = (field: DrawerMetric, value: number, convert?: boolean) => {
    const limit = CARDIO_LIMITS[field];
    const base = convert ? displayToKm(value, unitSystem) : value;
    return limit.integer ? clamp(field, Math.round(base)) : round(clamp(field, base), convert ? 2 : 1);
  };
  const limitShown = (field: DrawerMetric, bound: 'min' | 'max', convert?: boolean) => {
    const value = CARDIO_LIMITS[field][bound];
    return convert ? round(kmToDisplay(value, unitSystem), 1) : value;
  };

  return (
    <div className="py-1" data-set-id={set.id}>
      <div className="cardio-set-grid">
        <span className="text-[11px] text-gray-500 dark:text-gray-400">{label ?? n}</span>
        <div className="text-xs text-gray-600 dark:text-gray-300 tabular-nums" aria-label={`Set ${n} last time`}>
          {previous ? `${round((previous.durationSeconds ?? 0) / 60, 1)}m${previous.distanceKm != null ? ` · ${round(kmToDisplay(previous.distanceKm, unitSystem), 1)}` : ''}` : '—'}
        </div>
        <input type="number" inputMode="decimal" aria-label={`Set ${n} minutes`} min="0" max={CARDIO_LIMITS.minutes.max} step="any"
          placeholder="—" disabled={set.completed} className={inputClass}
          {...bind('minutes', seconds ? String(round(seconds / 60, 1)) : '', (value) =>
            // Empty means "not entered yet" (0), which keeps Done disabled.
            onUpdate({ durationSeconds: Math.round(Math.min(CARDIO_LIMITS.minutes.max, Math.max(0, value ?? 0)) * 60) }))} />
        <input type="number" inputMode="decimal" aria-label={`Set ${n} distance in ${distance}`} min="0" step="any"
          placeholder="—" disabled={set.completed} className={inputClass}
          {...bind('distanceKm', shown(set.distanceKm, 2, true), (value) =>
            onUpdate({ distanceKm: value === null ? null : round(clamp('distanceKm', displayToKm(value, unitSystem)), 3) }))} />
        {/* Drawer fields unmount without a blur event, so drop any half-typed text with them. */}
        <button type="button" onClick={() => { setShowDetails(!showDetails); setDrafts({}); }} aria-expanded={showDetails} aria-controls={detailsId}
          aria-label={`${hasDetails ? 'Edit' : 'Add'} details for set ${n}`} title="Incline, speed, heart rate and comment"
          className={`h-11 w-11 flex items-center justify-center rounded-lg ${hasDetails ? 'text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/20' : 'text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700'}`}>
          <SlidersHorizontal className="w-4 h-4" />
        </button>
        <button type="button" onClick={onToggleComplete} aria-label={`${set.completed ? 'Undo' : 'Complete'} set ${n}`} aria-pressed={set.completed}
          disabled={!set.completed && seconds <= 0} title={seconds <= 0 ? 'Enter minutes before completing this set' : undefined}
          className={`w-11 h-11 rounded-lg flex items-center justify-center disabled:opacity-40 ${set.completed ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'}`}>
          <Check className="w-4 h-4" />
        </button>
      </div>
      {showDetails && <div id={detailsId} className="mt-2 mb-2 space-y-3 rounded-lg border border-gray-200 dark:border-gray-700 p-3">
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          {drawerFields.map(({ field, label: fieldLabel, aria, places, convert }) => <label key={field} className="block min-w-0 text-xs text-gray-500 dark:text-gray-400">{fieldLabel}
            {/* iOS's decimal pad has no minus key, so a (possibly negative) incline keeps the numbers-and-punctuation keyboard. */}
            <input type="number" inputMode={field === 'inclinePercent' ? undefined : places ? 'decimal' : 'numeric'} aria-label={`Set ${n} ${aria}`} step={places ? 'any' : '1'}
              min={limitShown(field, 'min', convert)} max={limitShown(field, 'max', convert)} placeholder="—" className="input block mt-1 h-11 px-3 text-base"
              {...bind(field, shown(set[field], places, convert), (value) => onUpdate({ [field]: value === null ? null : toStored(field, value, convert) }))} />
          </label>)}
        </div>
        <label className="block text-xs text-gray-500 dark:text-gray-400">Comment · set {n}
          <textarea aria-label={`Comment for set ${n}`} value={set.notes ?? ''} rows={2}
            onChange={(event) => onUpdate({ notes: event.target.value || null })}
            placeholder="How did this session feel?" className="input mt-1 resize-y text-base" />
        </label>
        {previous && <p className="text-xs text-gray-500 dark:text-gray-400 break-words">Last time: {formatCardioSet(previous, unitSystem)}</p>}
        {previous?.notes && <p className="text-xs text-gray-500 dark:text-gray-400 break-words">Last comment: “{previous.notes}”</p>}
        <div className="flex justify-end">
          <button type="button" onClick={onRemove} aria-label={`Remove set ${n}`} className="min-h-11 flex items-center gap-1 text-xs text-red-600 dark:text-red-400"><Trash2 className="w-3.5 h-3.5" />Remove set</button>
        </div>
      </div>}
    </div>
  );
}
