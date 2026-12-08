import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ExerciseDetail } from './ExerciseDetail';
import { useStore } from '../../store/useStore';
import { defaultExercises } from '../../data/exercises';
import type { UserProfile, WorkoutSession } from '../../types';

const walk = defaultExercises.find((e) => e.id === 'incline-treadmill-walk')!;
const bench = defaultExercises.find((e) => e.id === 'bench-press')!;

const cardio: WorkoutSession = {
  id: 'c1', name: 'Morning cardio', date: '2026-12-07', completed: true, kind: 'cardio',
  exercises: [{
    id: 'row-c', exerciseId: walk.id, exercise: walk, trackingType: 'duration', restSeconds: 0,
    sets: [
      { id: 's1', weight: 0, reps: 0, durationSeconds: 1200, distanceKm: 2, inclinePercent: 10, speedKmh: 6, completed: true, notes: 'Felt easy' },
      { id: 's2', weight: 0, reps: 0, durationSeconds: 600, distanceKm: 1.2, completed: true },
      { id: 's3', weight: 0, reps: 0, durationSeconds: 900, completed: false },
    ],
  }],
};
const lift: WorkoutSession = {
  id: 'l1', name: 'Full Body 1', date: '2026-12-07', completed: true,
  exercises: [{
    id: 'row-l', exerciseId: bench.id, exercise: bench, restSeconds: 120,
    sets: [{ id: 's4', weight: 100, reps: 5, completed: true }],
  }],
};

beforeEach(() => {
  useStore.getState().resetStore();
  useStore.setState({ workoutSessions: [cardio, lift] });
});
afterEach(cleanup);

it('lists weight-0 cardio sessions with time, distance and settings, and no weight stats', () => {
  // A stray PR for a cardio id must not surface weight stats either.
  useStore.setState({ personalRecords: [{ exerciseId: walk.id, exerciseName: walk.name, weight: 0, reps: 1, date: '2026-12-07', workoutSessionId: 'c1' }] });
  render(<ExerciseDetail exercise={walk} onBack={() => {}} />);
  expect(screen.queryByText(/No logged sets yet/)).not.toBeInTheDocument();
  expect(screen.getByText('Dec 7')).toBeInTheDocument();
  expect(screen.getByText('30 min · 3.2 km')).toBeInTheDocument();
  expect(screen.getByText('20 min · 2 km · 10% incline · 6 km/h')).toBeInTheDocument();
  expect(screen.getByText('10 min · 1.2 km')).toBeInTheDocument();
  expect(screen.getByText('20 min: Felt easy')).toBeInTheDocument();
  expect(screen.queryByText(/15 min/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Vol|Best|×/)).not.toBeInTheDocument();
  expect(screen.queryByText('Your Personal Records')).not.toBeInTheDocument();
});

it('converts cardio distance and speed for imperial users', () => {
  useStore.setState({ user: { unitSystem: 'imperial' } as UserProfile });
  render(<ExerciseDetail exercise={walk} onBack={() => {}} />);
  expect(screen.getByText('30 min · 1.99 mi')).toBeInTheDocument();
  expect(screen.getByText('20 min · 1.24 mi · 10% incline · 3.7 mph')).toBeInTheDocument();
});

it('keeps the weighted history for lifting exercises', () => {
  render(<ExerciseDetail exercise={bench} onBack={() => {}} />);
  expect(screen.getByText(/Best 100kg × 5/)).toBeInTheDocument();
  expect(screen.getByText(/Vol 500 kg/)).toBeInTheDocument();
});

it('shows the empty state for a cardio exercise that was never completed', () => {
  useStore.setState({ workoutSessions: [{ ...cardio, exercises: [{ ...cardio.exercises[0], sets: [cardio.exercises[0].sets[2]] }] }] });
  render(<ExerciseDetail exercise={walk} onBack={() => {}} />);
  expect(screen.getByText(/No logged sets yet/)).toBeInTheDocument();
});
