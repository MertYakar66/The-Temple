import { useState } from 'react';
import { Trophy } from 'lucide-react';
import { useStore } from '../../store/useStore';
import type { MainLift, UnitSystem } from '../../types';
import { displayToKg, getWeightUnit } from '../../utils/weight';
import { displayLoad, latestLiftMax, MAIN_LIFTS } from '../../utils/liftMaxes';

export function LiftMaxPanel({ unitSystem }: { unitSystem: UnitSystem }) {
  const entries = useStore((state) => state.liftMaxes);
  const record = useStore((state) => state.recordLiftMax);
  const [editing, setEditing] = useState<MainLift | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const unit = getWeightUnit(unitSystem);

  return <section className="card space-y-3" aria-label="Main lift PRs">
    <h2 className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white"><Trophy className="w-5 h-5 text-amber-500" /> Main lift PRs · 1RM</h2>
    <p className="text-sm text-gray-500 dark:text-gray-400">Your current one-rep maxes calculate suggested weights in workouts. Update these when your lifts change.</p>
    <div className="grid grid-cols-2 gap-3">{MAIN_LIFTS.map((lift) => {
      const current = latestLiftMax(entries, lift.id);
      return <div key={lift.id} className="rounded-xl bg-gray-50 dark:bg-gray-700/50 p-3">
        <p className="text-sm font-medium text-gray-700 dark:text-gray-200">{lift.name}</p>
        {editing === lift.id ? <form className="mt-2 space-y-2" onSubmit={(event) => {
          event.preventDefault();
          try {
            record(lift.id, value.trim() === '' ? null : displayToKg(Number(value), unitSystem));
            setEditing(null); setError('');
          } catch (e) { setError((e as Error).message); }
        }}>
          <label className="block text-xs text-gray-500 dark:text-gray-400">{lift.name} 1RM ({unit})
            <input className="input w-full mt-1" type="number" inputMode="decimal" min="0.01" step="any" value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2"><button className="btn-primary text-sm" type="submit">Save</button><button className="btn-secondary text-sm" type="button" onClick={() => { setEditing(null); setError(''); }}>Cancel</button></div>
        </form> : <>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{current?.weightKg ? displayLoad(current.weightKg, unitSystem) : '—'} <span className="text-sm font-normal">{unit}</span></p>
          {current && <p className="text-xs text-gray-500 dark:text-gray-400">Updated {current.date}</p>}
          <button className="text-sm text-primary-600 dark:text-primary-400 mt-2" aria-label={`Edit ${lift.name} 1RM`} onClick={() => { setEditing(lift.id); setValue(current?.weightKg ? displayLoad(current.weightKg, unitSystem) : ''); setError(''); }}>{current?.weightKg ? 'Update' : 'Set 1RM'}</button>
        </>}
      </div>;
    })}</div>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <p className="text-xs text-gray-500 dark:text-gray-400">Suggestions use exact percentages. Choose a load your plates allow and record what you actually lift. Clearing a max removes its suggestion.</p>
    {!!entries.length && <details className="text-sm text-gray-600 dark:text-gray-300"><summary className="cursor-pointer">1RM history</summary><ol className="mt-2 space-y-1">{[...entries].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)).map((entry) => <li key={entry.id}>{entry.date} · {MAIN_LIFTS.find((lift) => lift.id === entry.lift)?.name} · {entry.weightKg === null ? 'Cleared' : `${displayLoad(entry.weightKg, unitSystem)} ${unit}`}</li>)}</ol></details>}
  </section>;
}
