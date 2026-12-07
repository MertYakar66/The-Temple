import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { History } from './History';
import { useStore } from '../store/useStore';
import { defaultExercises } from '../data/exercises';
import type { UserProfile, WorkoutSession } from '../types';

const walk = defaultExercises.find((e) => e.id === 'incline-treadmill-walk')!;
const bench = defaultExercises.find((e) => e.id === 'bench-press')!;

const cardio: WorkoutSession = {
  id: 'cardio-1', name: 'Morning cardio', date: '2026-12-07', completed: true, kind: 'cardio',
  startTime: '2026-12-07T06:00:00.000Z', endTime: '2026-12-07T06:35:00.000Z',
  exercises: [{
    id: 'row-1', exerciseId: walk.id, exercise: walk, trackingType: 'duration', restSeconds: 0,
    sets: [{ id: 's1', weight: 0, reps: 0, durationSeconds: 1800, distanceKm: 3.2, inclinePercent: 10, speedKmh: 5.5, completed: true }],
  }],
};
const lift: WorkoutSession = {
  id: 'lift-1', name: 'Full Body 1', date: '2026-12-07', completed: true,
  startTime: '2026-12-07T17:00:00.000Z', endTime: '2026-12-07T18:00:00.000Z',
  exercises: [{
    id: 'row-2', exerciseId: bench.id, exercise: bench, restSeconds: 120,
    sets: [{ id: 's2', weight: 100, reps: 5, completed: true }],
  }],
};

const card = (name: string) => screen.getAllByRole('heading', { name })[0].closest('.card') as HTMLElement;
const renderHistory = () => render(<MemoryRouter initialEntries={['/history?date=2026-12-07']}><History /></MemoryRouter>);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 7, 20));
  useStore.getState().resetStore();
  useStore.setState({ workoutSessions: [cardio, lift] });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

it('badges a cardio session and shows its time and distance instead of lifted volume', () => {
  renderHistory();
  const cardioCard = card('Morning cardio');
  expect(within(cardioCard).getByText('Cardio')).toBeInTheDocument();
  expect(within(cardioCard).getByText('30 min · 3.2 km')).toBeInTheDocument();
  expect(within(cardioCard).queryByText(/\bkg$/)).not.toBeInTheDocument();

  // Wall-clock duration (35 min here) is not the cardio time, so it is hidden.
  expect(within(cardioCard).queryByText(/35 min/)).not.toBeInTheDocument();

  fireEvent.click(within(cardioCard).getByRole('button', { name: 'Expand workout' }));
  expect(within(cardioCard).getByText('30 min · 3.2 km · 10% incline · 5.5 km/h')).toBeInTheDocument();
  expect(within(cardioCard).queryByText(/×/)).not.toBeInTheDocument();
});

it('leaves lifting sessions unchanged', () => {
  renderHistory();
  const liftCard = card('Full Body 1');
  expect(within(liftCard).queryByText('Cardio')).not.toBeInTheDocument();
  expect(within(liftCard).getByText('500 kg')).toBeInTheDocument();
  expect(within(liftCard).getByText(/60 min/)).toBeInTheDocument();
  fireEvent.click(within(liftCard).getByRole('button', { name: 'Expand workout' }));
  expect(within(liftCard).getByText(/100kg × 5/)).toBeInTheDocument();
});

it('formats a cardio warm-up row inside a lifting session as cardio, keeping the lifting stat line', () => {
  const warmUp = { ...lift, exercises: [{ ...cardio.exercises[0], id: 'row-3', sets: [{ id: 's3', weight: 0, reps: 0, durationSeconds: 300, completed: true }] }, ...lift.exercises] };
  useStore.setState({ workoutSessions: [warmUp] });
  renderHistory();
  const liftCard = card('Full Body 1');
  expect(within(liftCard).queryByText('Cardio')).not.toBeInTheDocument();
  expect(within(liftCard).getByText('500 kg')).toBeInTheDocument();
  fireEvent.click(within(liftCard).getByRole('button', { name: 'Expand workout' }));
  expect(within(liftCard).getByText('5 min')).toBeInTheDocument();
  expect(within(liftCard).queryByText(/0kg × 300s/)).not.toBeInTheDocument();
});

it('shows cardio distance and speed in miles for imperial users', () => {
  useStore.setState({ user: { unitSystem: 'imperial' } as UserProfile });
  renderHistory();
  const cardioCard = card('Morning cardio');
  expect(within(cardioCard).getByText('30 min · 1.99 mi')).toBeInTheDocument();
  fireEvent.click(within(cardioCard).getByRole('button', { name: 'Expand workout' }));
  expect(within(cardioCard).getByText('30 min · 1.99 mi · 10% incline · 3.4 mph')).toBeInTheDocument();
});

it('omits distance from the summary when none was recorded', () => {
  const noDistance = { ...cardio, exercises: [{ ...cardio.exercises[0], sets: [{ ...cardio.exercises[0].sets[0], distanceKm: null }] }] };
  useStore.setState({ workoutSessions: [noDistance] });
  renderHistory();
  expect(within(card('Morning cardio')).getByText('30 min')).toBeInTheDocument();
});
