import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { Workout } from './Workout';
import { useStore } from '../store/useStore';
import { defaultExercises } from '../data/exercises';
import { powerbuildingV2 } from '../data/powerbuildingV2';

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 9, 4, 12));
  useStore.getState().resetStore();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('hides the fixed action bar and rest timer while typing, keeping the timer running', () => {
  useStore.getState().startWorkout('Leg Day');
  useStore.getState().addExerciseToSession(defaultExercises[0]);
  render(<MemoryRouter><Workout /></MemoryRouter>);
  const reps = screen.getAllByLabelText(/Set 1 (reps|seconds)/)[0];
  fireEvent.change(reps, { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Complete set 1' }));
  expect(screen.getByRole('button', { name: 'Pause rest timer' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Finish Workout' })).toBeInTheDocument();

  act(() => { screen.getAllByLabelText(/Set 2 weight/)[0].focus(); });
  expect(screen.queryByRole('button', { name: 'Finish Workout' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Pause rest timer' })).not.toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(30_000); });

  act(() => { (document.activeElement as HTMLElement).blur(); });
  act(() => { vi.advanceTimersByTime(60); });
  expect(screen.getByRole('button', { name: 'Finish Workout' })).toBeInTheDocument();
  // Still mounted the whole time: the countdown advanced while hidden.
  expect(screen.getByRole('button', { name: 'Pause rest timer' })).toBeInTheDocument();
  expect(screen.queryByText('1:30')).not.toBeInTheDocument();
});

it('opens a session started from the start screen at the top, whichever button started it', () => {
  const scrollTo = vi.fn();
  vi.stubGlobal('scrollTo', scrollTo);
  render(<MemoryRouter><Workout /></MemoryRouter>);
  expect(scrollTo).not.toHaveBeenCalled();
  // The daily briefing, routine cards and name dialog all start sessions through the store.
  act(() => { useStore.getState().startWorkout('Leg Day'); });
  expect(scrollTo).toHaveBeenCalledWith(0, 0);
  scrollTo.mockClear();
  act(() => { useStore.getState().addExerciseToSession(defaultExercises[0]); });
  expect(scrollTo).not.toHaveBeenCalled();
});

it('groups squat rows visually, keeps back-off edits on their source IDs, and preserves set comments through cloud hydration', () => {
  const program = powerbuildingV2.blocks[0].weeks[0].days[0].exercises;
  useStore.getState().startWorkoutFromBlock('Earlier', program);
  const old = structuredClone(useStore.getState().currentSession!);
  old.id = 'earlier'; old.date = '2026-09-28'; old.completed = true;
  old.exercises[0].sets[0] = { ...old.exercises[0].sets[0], completed: true, weight: 120, reps: 3, notes: 'Top-set note' };
  old.exercises[0].notes = 'Last set: 85% 1RM | Top set.';
  old.exercises[1].sets[0] = { ...old.exercises[1].sets[0], completed: false, weight: 999, reps: 4 };
  old.exercises[1].sets[1] = { ...old.exercises[1].sets[1], completed: true, weight: 100, reps: 4, notes: 'Back-off note' };
  useStore.setState({ currentSession: null, workoutSessions: [old] });
  useStore.getState().startWorkoutFromBlock('Full Body 1', program);
  const ids = useStore.getState().currentSession!.exercises.map((exercise) => exercise.id);
  render(<MemoryRouter><Workout /></MemoryRouter>);
  expect(screen.getAllByRole('region')).toHaveLength(5);
  const squat = within(screen.getByRole('region', { name: 'Back Squat' }));
  expect(squat.getByLabelText('Set 1 last time')).toHaveTextContent('120× 3');
  expect(squat.getByLabelText('Set 2 last time')).toHaveTextContent('—');
  expect(squat.getByLabelText('Set 3 last time')).toHaveTextContent('100× 4');
  fireEvent.change(squat.getByLabelText('Set 2 weight in kg'), { target: { value: '98' } });
  fireEvent.click(squat.getByRole('button', { name: 'Add comment for set 2' }));
  fireEvent.change(squat.getByRole('textbox', { name: 'Comment for set 2' }), { target: { value: 'Depth felt good' } });
  const current = useStore.getState().currentSession!;
  expect(current.exercises.map((exercise) => exercise.id)).toEqual(ids);
  expect(current.exercises[0].sets[0].weight).toBe(0);
  expect(current.exercises[1].sets[0]).toMatchObject({ weight: 98, notes: 'Depth felt good' });
  fireEvent.click(screen.getByRole('button', { name: /Overhead Press 3 × 8/ }));
  expect(squat.getByLabelText('Set 2 weight in kg')).not.toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Back Squat Top set/ }));
  expect(squat.getByRole('textbox', { name: 'Comment for set 2' })).toHaveValue('Depth felt good');
  fireEvent.change(squat.getByRole('textbox', { name: 'Comment for set 2' }), { target: { value: '' } });
  const payload = JSON.parse(JSON.stringify(useStore.getState().getCloudSyncData()));
  act(() => { useStore.getState().resetStore(); useStore.getState().loadFromCloud(payload); });
  expect(useStore.getState().currentSession!.exercises[1].sets[0].notes).toBeNull();
  expect(useStore.getState().workoutSessions[0].exercises[1].sets[1].notes).toBe('Back-off note');
});
