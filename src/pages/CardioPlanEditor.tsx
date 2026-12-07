import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, Plus, Trash2 } from 'lucide-react';
import { v4 as uuid } from 'uuid';
import { useStore } from '../store/useStore';
import type { CardioTarget, UnitSystem } from '../types';
import { displayToKm, distanceUnit, effectiveCardioPlan, isCardioExercise, kmToDisplay, speedUnit, validCardioValue } from '../utils/cardio';
import type { CardioMetric } from '../utils/cardio';

/** Mon..Sun chip order; values are Date.getDay() (0=Sun..6=Sat). */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_EXERCISES = 10;
const FALLBACK_EXERCISE_ID = 'incline-treadmill-walk';

type FieldKey = 'minutes' | 'distance' | 'incline' | 'speed' | 'level';

/**
 * Editable text for one plan target. `base` is the stored target, so a value
 * shown in miles that the user did not touch saves back exactly as stored
 * instead of drifting through a km → mi → km round trip.
 */
interface Row extends Record<FieldKey, string> {
  id: string;
  exerciseId: string;
  base: CardioTarget | null;
}

const roundTo = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;
const shown = (value: number | null) => value == null ? '' : String(value);
const shownKm = (km: number | null, unit: UnitSystem) => km == null ? '' : String(roundTo(kmToDisplay(km, unit), 2));
/** Empty clears to null; unparseable text becomes NaN so the store rejects it with its message. */
const parse = (value: string) => {
  const trimmed = value.trim().replace(',', '.');
  return trimmed === '' ? null : Number(trimmed);
};
const parseKm = (value: string, unit: UnitSystem) => {
  const parsed = parse(value);
  return parsed == null ? null : roundTo(displayToKm(parsed, unit), 3);
};

const toRow = (target: CardioTarget, unit: UnitSystem): Row => ({
  id: target.id,
  exerciseId: target.exerciseId,
  minutes: shown(target.minutes),
  distance: shownKm(target.distanceKm, unit),
  incline: shown(target.inclinePercent),
  speed: shownKm(target.speedKmh, unit),
  level: shown(target.level),
  base: target,
});

/** Exactly the CardioTarget keys: nothing undefined, optional fields null. */
const toTarget = (row: Row, unit: UnitSystem): CardioTarget => ({
  id: row.id,
  exerciseId: row.exerciseId,
  minutes: parse(row.minutes) ?? Number.NaN,
  distanceKm: row.base && row.distance === shownKm(row.base.distanceKm, unit) ? row.base.distanceKm : parseKm(row.distance, unit),
  inclinePercent: parse(row.incline),
  speedKmh: row.base && row.speed === shownKm(row.base.speedKmh, unit) ? row.base.speedKmh : parseKm(row.speed, unit),
  level: parse(row.level),
});

const FIELD_METRIC: Record<FieldKey, CardioMetric | 'minutes'> = {
  minutes: 'minutes', distance: 'distanceKm', incline: 'inclinePercent', speed: 'speedKmh', level: 'level',
};
const TARGET_KEY: Record<FieldKey, keyof CardioTarget> = {
  minutes: 'minutes', distance: 'distanceKm', incline: 'inclinePercent', speed: 'speedKmh', level: 'level',
};

/** The morning cardio plan: which days it shows on Home and what each session starts with. */
export function CardioPlanEditor() {
  const navigate = useNavigate();
  const location = useLocation();
  const exercises = useStore((state) => state.exercises);
  const unitSystem: UnitSystem = useStore((state) => state.user?.unitSystem) ?? 'metric';
  const [initial] = useState(() => effectiveCardioPlan(useStore.getState().cardioPlan));
  const [enabled, setEnabled] = useState(initial.enabled);
  // Cloud normalization does not dedupe days; the store rejects duplicates.
  const [days, setDays] = useState<number[]>(() => [...new Set(initial.days)]);
  const [rows, setRows] = useState<Row[]>(() => initial.exercises.map((target) => toRow(target, unitSystem)));
  const [error, setError] = useState('');
  const [attempted, setAttempted] = useState(false);
  const cardioLibrary = exercises.filter(isCardioExercise);

  // A direct visit (no in-app history) has the 'default' location key.
  const goBack = () => { if (location.key === 'default') navigate('/'); else navigate(-1); };
  const updateRow = (id: string, patch: Partial<Row>) => setRows((items) => items.map((row) => row.id === id ? { ...row, ...patch } : row));
  const optionsFor = (exerciseId: string) => cardioLibrary.some((exercise) => exercise.id === exerciseId)
    ? cardioLibrary
    : [{ id: exerciseId, name: exercises.find((exercise) => exercise.id === exerciseId)?.name ?? 'Unknown exercise, choose another' }, ...cardioLibrary];
  const addRow = () => {
    const used = new Set(rows.map((row) => row.exerciseId));
    const exerciseId = cardioLibrary.find((exercise) => !used.has(exercise.id))?.id ?? FALLBACK_EXERCISE_ID;
    setRows((items) => [...items, { id: uuid(), exerciseId, minutes: '20', distance: '', incline: '', speed: '', level: '', base: null }]);
  };
  const save = () => {
    setAttempted(true);
    try {
      useStore.getState().setCardioPlan({ enabled, days, exercises: rows.map((row) => toTarget(row, unitSystem)) });
      setError('');
      goBack();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const fields: { key: FieldKey; label: string; required?: boolean }[] = [
    { key: 'minutes', label: 'Minutes', required: true },
    { key: 'distance', label: `Distance (${distanceUnit(unitSystem)})` },
    { key: 'incline', label: 'Incline %' },
    { key: 'speed', label: `Speed (${speedUnit(unitSystem)})` },
    { key: 'level', label: 'Level' },
  ];
  const daySummary = days.length === 7 ? 'Every day' : days.length === 0 ? 'No days chosen. Cardio will not show on Home.' : `${days.length} day${days.length === 1 ? '' : 's'} a week`;

  return <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
    <header className="sticky top-0 z-10 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-4 py-1">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={goBack} className="min-h-11 -ml-1 pr-2 flex items-center text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white">
          <ChevronLeft className="w-5 h-5 mr-1" aria-hidden="true" />Back
        </button>
        <h1 className="font-semibold text-gray-900 dark:text-white truncate">Morning cardio</h1>
        <button type="submit" form="cardio-plan-form" className="min-h-11 px-2 -mr-2 font-medium text-primary-600 dark:text-primary-400">Save</button>
      </div>
      {error && <p role="alert" className="pb-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </header>

    <form id="cardio-plan-form" noValidate className="max-w-2xl mx-auto px-4 py-5 pb-24 space-y-5" onSubmit={(event) => { event.preventDefault(); save(); }}>
      <p className="text-sm text-gray-600 dark:text-gray-300">Your morning session, separate from your lifting program. Changes apply to the next cardio session you start.</p>

      <section className="card space-y-4">
        <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium text-gray-900 dark:text-white">
          Show morning cardio on Home
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="h-5 w-5 shrink-0 accent-primary-600" />
        </label>
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-200">Days</legend>
          <div className="grid grid-cols-7 gap-1">
            {WEEK.map((day) => <button type="button" key={day} aria-pressed={days.includes(day)}
              onClick={() => setDays((items) => items.includes(day) ? items.filter((value) => value !== day) : [...items, day])}
              className={`min-h-11 rounded-lg text-xs font-medium ${days.includes(day) ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}>{DAY_NAMES[day]}</button>)}
          </div>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{daySummary}</p>
        </fieldset>
      </section>

      <section className="space-y-3" aria-labelledby="cardio-exercises-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="cardio-exercises-title" className="font-semibold text-gray-900 dark:text-white">Exercises</h2>
          <span className="text-sm text-gray-500 dark:text-gray-400">{rows.length} of {MAX_EXERCISES}</span>
        </div>
        {rows.length === 0 && <p className="card text-sm text-gray-500 dark:text-gray-400">No cardio exercises yet. Add one to plan your mornings.</p>}
        {rows.map((row, index) => {
          const target = toTarget(row, unitSystem);
          return <fieldset key={row.id} className="card min-w-0 space-y-3">
            <legend className="sr-only">Cardio exercise {index + 1}</legend>
            <div className="flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <label htmlFor={`${row.id}-exercise`} className="block text-sm text-gray-700 dark:text-gray-200">Exercise</label>
                <select id={`${row.id}-exercise`} value={row.exerciseId} onChange={(event) => updateRow(row.id, { exerciseId: event.target.value })}
                  aria-invalid={attempted && !exercises.some((exercise) => exercise.id === row.exerciseId) ? true : undefined}
                  className="input mt-1 min-h-11 text-base">
                  {optionsFor(row.exerciseId).map((exercise) => <option key={exercise.id} value={exercise.id}>{exercise.name}</option>)}
                </select>
              </div>
              <button type="button" aria-label={`Remove cardio exercise ${index + 1}`} onClick={() => setRows((items) => items.filter((item) => item.id !== row.id))}
                className="h-11 w-11 shrink-0 flex items-center justify-center rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20">
                <Trash2 className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {fields.map((field) => {
                const invalid = attempted && !validCardioValue(FIELD_METRIC[field.key], target[TARGET_KEY[field.key]]);
                return <div key={field.key} className="min-w-0">
                  <label htmlFor={`${row.id}-${field.key}`} className="block text-sm text-gray-700 dark:text-gray-200">{field.label}</label>
                  {/* iOS's decimal pad has no minus key; incline may be negative (decline), so it keeps the numbers-and-punctuation keyboard. */}
                  <input id={`${row.id}-${field.key}`} type="number" inputMode={field.key === 'incline' ? undefined : 'decimal'} step="any" value={row[field.key]}
                    required={field.required} placeholder={field.required ? undefined : 'Optional'} aria-invalid={invalid ? true : undefined}
                    onChange={(event) => updateRow(row.id, { [field.key]: event.target.value })}
                    className={`input mt-1 min-h-11 text-base ${invalid ? 'border-red-500 dark:border-red-400' : ''}`} />
                </div>;
              })}
            </div>
          </fieldset>;
        })}
        <button type="button" onClick={addRow} disabled={rows.length >= MAX_EXERCISES} className="btn-secondary w-full min-h-11 flex items-center justify-center gap-2">
          <Plus className="w-5 h-5" aria-hidden="true" />Add cardio exercise
        </button>
        <p className="text-sm text-gray-500 dark:text-gray-400">During a session you can still add any exercise, such as core work, with Add Exercise.</p>
      </section>
    </form>
  </div>;
}
