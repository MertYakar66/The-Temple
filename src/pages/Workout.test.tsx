import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { Workout } from './Workout';
import { useStore } from '../store/useStore';
import { defaultExercises } from '../data/exercises';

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
