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

// ── Morning cardio ─────────────────────────────────────────────────────────

it('shows the morning cardio card on the start screen above the lifting briefing', () => {
  render(<MemoryRouter><Workout /></MemoryRouter>);
  const cardio = screen.getByRole('region', { name: 'Morning cardio' });
  expect(within(cardio).getByRole('button', { name: 'Start cardio' })).toBeInTheDocument();
  expect(cardio.compareDocumentPosition(screen.getByRole('button', { name: /Programs/ })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('logs a cardio session with minutes and distance, without a rest timer or a kg column', () => {
  expect(useStore.getState().startCardioSession()).toBe(true);
  render(<MemoryRouter><Workout /></MemoryRouter>);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Morning cardio');
  const walk = within(screen.getByRole('region', { name: 'Incline Treadmill Walk' }));
  expect(walk.getByLabelText('Set 1 minutes')).toHaveValue(30);
  expect(walk.queryByLabelText(/weight in/)).not.toBeInTheDocument();
  fireEvent.change(walk.getByLabelText('Set 1 distance in km'), { target: { value: '3.1' } });
  fireEvent.click(walk.getByRole('button', { name: 'Edit details for set 1' }));
  expect(walk.getByLabelText('Set 1 incline percent')).toHaveValue(10);
  fireEvent.change(walk.getByLabelText('Set 1 average heart rate in bpm'), { target: { value: '138' } });
  fireEvent.click(walk.getByRole('button', { name: 'Complete set 1' }));
  expect(useStore.getState().currentSession!.exercises[0].sets[0]).toMatchObject({ completed: true, durationSeconds: 1800, distanceKm: 3.1, inclinePercent: 10, speedKmh: 5, avgHeartRate: 138 });
  expect(screen.queryByRole('button', { name: 'Pause rest timer' })).not.toBeInTheDocument();
  expect(walk.getByLabelText('Set 1 minutes')).toBeDisabled();
  // Cardio rows have no exercise goal; adding and removing sets works as for lifting.
  fireEvent.click(walk.getByLabelText('Incline Treadmill Walk options'));
  expect(walk.queryByRole('button', { name: /exercise goal/ })).not.toBeInTheDocument();
  fireEvent.click(walk.getByRole('button', { name: 'Add set' }));
  expect(walk.getByLabelText('Set 2 minutes')).toBeEnabled();

  fireEvent.click(screen.getByRole('button', { name: 'Finish Workout' }));
  const dialog = within(screen.getByRole('alertdialog'));
  expect(dialog.getByText(/Save this cardio session to History\./)).toBeInTheDocument();
  expect(dialog.queryByText(/scheduled session/)).not.toBeInTheDocument();
});

it('re-dates an open cardio session to an earlier day, never a future one', () => {
  useStore.getState().startCardioSession();
  render(<MemoryRouter><Workout /></MemoryRouter>);
  const date = screen.getByLabelText('Date');
  expect(date).toHaveValue('2026-10-04');
  expect(date).toHaveAttribute('max', '2026-10-04');
  fireEvent.change(date, { target: { value: '2026-10-03' } });
  expect(useStore.getState().currentSession!.date).toBe('2026-10-03');
  expect(date).toHaveValue('2026-10-03');
  fireEvent.change(date, { target: { value: '2026-10-05' } });
  expect(useStore.getState().currentSession!.date).toBe('2026-10-03');
});

it('shows the last cardio session per exercise, and keeps lifting rows (and their rest timer) unchanged in the same session', () => {
  useStore.getState().startCardioSession('2026-10-03');
  const old = structuredClone(useStore.getState().currentSession!);
  old.completed = true;
  old.exercises[0].sets[0] = { ...old.exercises[0].sets[0], completed: true, durationSeconds: 1500, distanceKm: 2.8, notes: 'Windy' };
  useStore.setState({ currentSession: null, workoutSessions: [old] });
  useStore.getState().startCardioSession();
  useStore.getState().addExerciseToSession(defaultExercises[0]);
  render(<MemoryRouter><Workout /></MemoryRouter>);
  const walk = within(screen.getByRole('region', { name: 'Incline Treadmill Walk' }));
  expect(walk.getByLabelText('Set 1 last time')).toHaveTextContent('25m · 2.8');
  expect(walk.getByText('Set 1: 25 min · 2.8 km · 10% incline · 5 km/h')).toBeInTheDocument();
  expect(walk.getByText('Target then: 1 × 30 min')).toBeInTheDocument();
  expect(walk.queryByText(/1RM/)).not.toBeInTheDocument();

  const lift = screen.getByRole('region', { name: defaultExercises[0].name });
  fireEvent.click(within(lift).getByRole('button', { name: new RegExp(`^${defaultExercises[0].name}`) }));
  expect(within(lift).getByLabelText('Set 1 weight in kg')).toBeInTheDocument();
  fireEvent.change(within(lift).getAllByLabelText(/Set 1 (reps|seconds)/)[0], { target: { value: '5' } });
  fireEvent.click(within(lift).getByRole('button', { name: 'Complete set 1' }));
  expect(screen.getByRole('button', { name: 'Pause rest timer' })).toBeInTheDocument();
});
