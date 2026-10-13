import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Copy, Plus, Trash2, Pencil } from 'lucide-react';
import { v4 as uuid } from 'uuid';
import { useStore } from '../store/useStore';
import { getBlockProgram } from '../data/blockPrograms';
import type { BlockProgram, BlockWeek } from '../data/minMaxProgram';
import type { CustomBlockExercise, Exercise } from '../types';
import { BlockExerciseEditModal } from '../components/blocks/BlockExerciseEditModal';
import { ExerciseSelector } from '../components/workout/ExerciseSelector';

const emptyWeek = (): BlockWeek => ({ weekNumber: 1, label: 'Week 1', days: [{ dayName: 'Day 1', exercises: [] }] });

export function ProgramEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  return <Editor key={id || params.get('from') || 'new'} id={id} copyFrom={params.get('from')} />;
}

function Editor({ id, copyFrom }: { id?: string; copyFrom: string | null }) {
  const navigate = useNavigate();
  const sourceId = id || copyFrom;
  const source = useStore((state) => state.customPrograms.find((program) => program.id === sourceId)) || getBlockProgram(sourceId || '');
  const [programId] = useState(() => id || `custom-${uuid()}`);
  const [name, setName] = useState(source ? `${source.name}${id ? '' : ' — My version'}` : '');
  const [weeks, setWeeks] = useState<BlockWeek[]>(() => source ? source.blocks.flatMap((block, blockIndex) => block.weeks.map((week, weekIndex) => ({
    ...structuredClone(week), days: structuredClone(useStore.getState().getBlockWeekDays(source.id, blockIndex, weekIndex)),
  }))) : [emptyWeek()]);
  const [selectedWeek, setSelectedWeek] = useState(0);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<{ day: number; exercise: number; value: CustomBlockExercise } | null>(null);
  const [addingToDay, setAddingToDay] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const week = weeks[selectedWeek];

  const updateWeek = (update: (week: BlockWeek) => BlockWeek) => {
    setWeeks((items) => items.map((item, index) => index === selectedWeek ? update(item) : item)); setSaved(false);
  };
  const addExercise = (exercise: Exercise) => {
    if (addingToDay === null) return;
    updateWeek((item) => ({ ...item, days: item.days.map((day, index) => index === addingToDay ? {
      ...day, exercises: [...day.exercises, { exerciseId: exercise.id, name: exercise.name, sets: 3, repRange: '8-12', rirS1: '2', rirS2: '2', rest: '2 min', warmup: 'As needed', lastSetIntensity: 'N/A' }],
    } : day) }));
    setAddingToDay(null);
  };
  const moveDay = (from: number, to: number) => updateWeek((item) => {
    const days = [...item.days]; const [day] = days.splice(from, 1); days.splice(to, 0, day); return { ...item, days };
  });
  const moveExercise = (dayIndex: number, from: number, to: number) => updateWeek((item) => ({ ...item,
    days: item.days.map((day, index) => {
      if (index !== dayIndex) return day;
      const exercises = [...day.exercises]; const [exercise] = exercises.splice(from, 1); exercises.splice(to, 0, exercise);
      return { ...day, exercises };
    }),
  }));
  const save = () => {
    const normalized = weeks.map((item, index) => ({ ...item, weekNumber: index + 1, label: item.label.trim() || `Week ${index + 1}` }));
    const program: BlockProgram = { id: programId, name: name.trim(),
      frequency: `${Math.max(...weeks.map((item) => item.days.filter((day) => day.exercises.length).length))} training days / week`,
      programNotes: source?.programNotes ?? [], warmupProtocol: source?.warmupProtocol ?? 'Use your usual exercise-specific warm-up.',
      blocks: [{ blockNumber: 1, blockName: 'Training cycle', weeks: normalized }],
    };
    try { useStore.getState().saveProgram(program); setSaved(true); setError(''); navigate(`/blocks?program=${programId}`); }
    catch (e) { setError((e as Error).message); }
  };

  if (id && (!source || !id.startsWith('custom-'))) return <div className="p-6"><p>Program not found. Make a copy of a built-in program to edit it.</p><Link to="/programs" className="btn-primary mt-4">Programs</Link></div>;
  return <div className="max-w-2xl mx-auto px-4 py-5 pb-28 space-y-5 text-gray-900 dark:text-white">
    <div className="flex items-center justify-between gap-3"><Link to="/programs" className="text-sm text-primary-600 dark:text-primary-400" onClick={(event) => { if (!saved && (name || weeks[0].days.some((day) => day.exercises.length)) && !window.confirm('Leave the editor without saving your changes?')) event.preventDefault(); }}>← Programs</Link><button onClick={save} className="btn-primary">Save program</button></div>
    <div><h1 className="text-2xl font-bold">{id ? 'Edit program' : 'Create program'}</h1><p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Design each week. Duplicate what repeats; adjust what progresses.</p></div>
    <label className="block text-sm font-medium">Program name<input className="input w-full mt-1" value={name} maxLength={120} placeholder="e.g. My 8-week strength block" onChange={(event) => { setName(event.target.value); setSaved(false); }} /></label>
    {id && <p className="text-xs text-gray-500 dark:text-gray-400">Your current schedule keeps its original workouts. Schedule a new run to use these edits.</p>}
    {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    <section className="card space-y-3">
      <div className="flex flex-wrap gap-2 items-center"><label className="flex-1 min-w-36 text-sm">Training week<select aria-label="Training week" className="input w-full mt-1" value={selectedWeek} onChange={(event) => setSelectedWeek(Number(event.target.value))}>{weeks.map((item, index) => <option key={index} value={index}>Week {index + 1} · {item.label}</option>)}</select></label>
        <button disabled={weeks.length >= 52} className="btn-secondary text-sm disabled:opacity-50" onClick={() => { setWeeks((items) => [...items, { ...structuredClone(week), weekNumber: items.length + 1, label: `Week ${items.length + 1}` }]); setSelectedWeek(weeks.length); setSaved(false); }}><Copy className="w-4 h-4 inline mr-1" />Duplicate week</button>
        <button disabled={weeks.length >= 52} className="btn-secondary text-sm disabled:opacity-50" onClick={() => { setWeeks((items) => [...items, { ...emptyWeek(), label: `Week ${items.length + 1}` }]); setSelectedWeek(weeks.length); setSaved(false); }}>Blank week</button>
      </div>
      <div className="flex gap-2 items-end"><label className="flex-1 text-sm">Week label<input className="input w-full mt-1" value={week.label} placeholder="e.g. Accumulation / Deload" onChange={(event) => updateWeek((item) => ({ ...item, label: event.target.value }))} /></label><button disabled={weeks.length === 1} aria-label="Delete selected week" className="p-3 text-red-500 disabled:opacity-30" onClick={() => { if (!window.confirm('Delete this week from the program?')) return; setWeeks((items) => items.filter((_item, index) => index !== selectedWeek)); setSelectedWeek(Math.max(0, selectedWeek - 1)); setSaved(false); }}><Trash2 className="w-5 h-5" /></button></div>
    </section>
    {week.days.map((day, dayIndex) => <section key={`${selectedWeek}-${dayIndex}`} className="card space-y-3">
      <div className="flex items-center gap-1"><label className="flex-1 min-w-0 text-xs text-gray-500 dark:text-gray-400">Day {dayIndex + 1} name<input className="input w-full mt-1 font-medium text-gray-900 dark:text-white" aria-label={`Day ${dayIndex + 1} name`} value={day.dayName} onChange={(event) => updateWeek((item) => ({ ...item, days: item.days.map((value, index) => index === dayIndex ? { ...value, dayName: event.target.value } : value) }))} /></label>
        <button className="p-2 disabled:opacity-30" aria-label={`Move day ${dayIndex + 1} up`} disabled={dayIndex === 0} onClick={() => moveDay(dayIndex, dayIndex - 1)}><ArrowUp className="w-4 h-4" /></button>
        <button className="p-2 disabled:opacity-30" aria-label={`Move day ${dayIndex + 1} down`} disabled={dayIndex === week.days.length - 1} onClick={() => moveDay(dayIndex, dayIndex + 1)}><ArrowDown className="w-4 h-4" /></button>
        <button className="p-2 text-red-500 disabled:opacity-30" aria-label={`Delete day ${dayIndex + 1}`} disabled={week.days.length === 1} onClick={() => { if (day.exercises.length && !window.confirm(`Delete ${day.dayName}?`)) return; updateWeek((item) => ({ ...item, days: item.days.filter((_value, index) => index !== dayIndex) })); }}><Trash2 className="w-4 h-4" /></button>
      </div>
      {day.exercises.map((exercise, exerciseIndex) => <div key={exerciseIndex} className="flex items-center gap-2 border-t border-gray-100 dark:border-gray-700 pt-3">
        <div className="flex flex-col"><button className="p-1 disabled:opacity-30" aria-label={`Move ${exercise.name} up`} disabled={exerciseIndex === 0} onClick={() => moveExercise(dayIndex, exerciseIndex, exerciseIndex - 1)}><ArrowUp className="w-4 h-4" /></button><button className="p-1 disabled:opacity-30" aria-label={`Move ${exercise.name} down`} disabled={exerciseIndex === day.exercises.length - 1} onClick={() => moveExercise(dayIndex, exerciseIndex, exerciseIndex + 1)}><ArrowDown className="w-4 h-4" /></button></div>
        <button className="flex-1 text-left min-w-0" onClick={() => setEditing({ day: dayIndex, exercise: exerciseIndex, value: exercise })}><p className="font-medium text-sm">{exercise.name}</p><p className="text-xs text-gray-500 dark:text-gray-400">{exercise.sets} × {exercise.repRange} · RIR {exercise.rirS1} · {exercise.rest}</p></button>
        <button className="p-2" aria-label={`Edit ${exercise.name}`} onClick={() => setEditing({ day: dayIndex, exercise: exerciseIndex, value: exercise })}><Pencil className="w-4 h-4" /></button>
        <button className="p-2 text-red-500" aria-label={`Remove ${exercise.name}`} onClick={() => updateWeek((item) => ({ ...item, days: item.days.map((value, index) => index === dayIndex ? { ...value, exercises: value.exercises.filter((_exercise, index) => index !== exerciseIndex) } : value) }))}><Trash2 className="w-4 h-4" /></button>
      </div>)}
      {!day.exercises.length && <p className="text-xs text-gray-500 dark:text-gray-400">Add exercises for a training day. Empty days are rest days and do not use a calendar slot.</p>}
      <div className="flex flex-wrap gap-2"><button className="btn-secondary text-sm" onClick={() => setAddingToDay(dayIndex)}><Plus className="w-4 h-4 inline mr-1" />Add exercise</button>
        <button className="btn-secondary text-sm" onClick={() => setEditing({ day: dayIndex, exercise: -1, value: { name: '', sets: 3, repRange: '8-12', rirS1: '2', rirS2: '2', rest: '2 min', warmup: 'As needed', lastSetIntensity: 'N/A' } })}>Custom exercise</button>
        <button disabled={week.days.length >= 7} className="btn-secondary text-sm disabled:opacity-50" onClick={() => updateWeek((item) => ({ ...item, days: [...item.days, { ...structuredClone(day), dayName: `${day.dayName} copy` }] }))}>Duplicate day</button>
      </div>
    </section>)}
    <button disabled={week.days.length >= 7} className="btn-secondary w-full disabled:opacity-50" onClick={() => updateWeek((item) => ({ ...item, days: [...item.days, { dayName: `Day ${item.days.length + 1}`, exercises: [] }] }))}>+ Add training or rest day</button>
    {addingToDay !== null && <ExerciseSelector onSelect={addExercise} onClose={() => setAddingToDay(null)} />}
    {editing && <BlockExerciseEditModal exercise={editing.value} onClose={() => setEditing(null)} onSave={(value) => {
      updateWeek((item) => ({ ...item, days: item.days.map((day, dayIndex) => dayIndex === editing.day ? { ...day, exercises: editing.exercise < 0 ? [...day.exercises, value] : day.exercises.map((exercise, index) => index === editing.exercise ? value : exercise) } : day) })); setEditing(null);
    }} />}
  </div>;
}
