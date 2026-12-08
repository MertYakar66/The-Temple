import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { Progress } from './Progress';
import { useStore } from '../store/useStore';
import { defaultExercises } from '../data/exercises';
import type { UserProfile, WorkoutSession } from '../types';

const walk = defaultExercises.find((e) => e.id === 'incline-treadmill-walk')!;
const bench = defaultExercises.find((e) => e.id === 'bench-press')!;

const cardio = (id: string, date: string, durationSeconds = 1800, distanceKm: number | null = 3.2): WorkoutSession => ({
  id, name: 'Morning cardio', date, completed: true, kind: 'cardio',
  exercises: [{
    id: `${id}-row`, exerciseId: walk.id, exercise: walk, trackingType: 'duration', restSeconds: 0,
    sets: [{ id: `${id}-set`, weight: 0, reps: 0, durationSeconds, distanceKm, completed: true }],
  }],
});
const lift = (id: string, date: string): WorkoutSession => ({
  id, name: 'Full Body 1', date, completed: true,
  exercises: [{
    id: `${id}-row`, exerciseId: bench.id, exercise: bench, restSeconds: 120,
    sets: [{ id: `${id}-set`, weight: 100, reps: 5, completed: true }],
  }],
});

/** The big number above a stat-card label ("Workouts", "Sets", …). */
const stat = (label: string) => screen.getByText(label, { selector: 'p' }).previousElementSibling?.textContent;
const cardioCard = () => screen.queryByRole('region', { name: 'Cardio' });
const renderProgress = () => render(<MemoryRouter><Progress /></MemoryRouter>);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 7, 20));
  // Recharts' ResponsiveContainer observes its size; jsdom has no ResizeObserver.
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  useStore.getState().resetStore();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('keeps cardio out of the workout count, sets, volume and frequency chart', () => {
  useStore.setState({ workoutSessions: [cardio('c1', '2026-12-07'), cardio('c2', '2026-12-06')] });
  renderProgress();
  expect(stat('Workouts')).toBe('0');
  expect(stat('Sets')).toBe('0');
  expect(stat('Volume (kg)')).toBe('0');
  expect(screen.queryByRole('heading', { name: 'Workout Frequency' })).not.toBeInTheDocument();
});

it('counts lifting sessions alongside a separate cardio summary for the range', () => {
  useStore.setState({ workoutSessions: [cardio('c1', '2026-12-07'), cardio('c2', '2026-12-06', 1500, null), lift('l1', '2026-12-07')] });
  renderProgress();
  expect(stat('Workouts')).toBe('1');
  expect(stat('Sets')).toBe('1');
  expect(stat('Volume (kg)')).toBe('500');
  expect(screen.getByRole('heading', { name: 'Workout Frequency' })).toBeInTheDocument();

  const card = cardioCard()!;
  expect(card).toBeInTheDocument();
  const value = (label: string) => within(card).getByText(label).parentElement!.querySelector('dd')!.textContent;
  expect(value('Sessions')).toBe('2');
  expect(value('Time')).toBe('55 min');
  expect(value('Distance')).toBe('3.2 km');
});

it('only shows the cardio card when the selected range has cardio', () => {
  useStore.setState({ workoutSessions: [lift('l1', '2026-12-07'), cardio('old', '2026-09-01')] });
  renderProgress();
  expect(cardioCard()).not.toBeInTheDocument();
  expect(stat('Workouts')).toBe('1');
});

it('shows cardio distance in miles for imperial users', () => {
  useStore.setState({ workoutSessions: [cardio('c1', '2026-12-07')], user: { unitSystem: 'imperial' } as UserProfile });
  renderProgress();
  expect(within(cardioCard()!).getByText('1.99 mi')).toBeInTheDocument();
});

it('leaves cardio exercises out of the weight-based exercise picker', () => {
  useStore.setState({ workoutSessions: [cardio('c1', '2026-12-07'), lift('l1', '2026-12-07')] });
  renderProgress();
  const picker = screen.getByRole('combobox');
  expect(within(picker).getByRole('option', { name: bench.name })).toBeInTheDocument();
  expect(within(picker).queryByRole('option', { name: walk.name })).not.toBeInTheDocument();
});
