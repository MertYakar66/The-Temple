import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { LiftMaxPanel } from './LiftMaxPanel';
import { WorkoutExerciseCard } from './WorkoutExerciseCard';
import { useStore } from '../../store/useStore';
import { powerbuildingV2 } from '../../data/powerbuildingV2';

beforeEach(() => useStore.getState().resetStore());
afterEach(cleanup);

it('edits a max in Progress and updates the suggestion without filling in actual set weights', () => {
  useStore.getState().startWorkoutFromBlock('Full Body 1', powerbuildingV2.blocks[0].weeks[0].days[0].exercises);
  const exercise = useStore.getState().currentSession!.exercises[0];
  const noop = () => {};
  render(<MemoryRouter><LiftMaxPanel unitSystem="metric" /><WorkoutExerciseCard workoutExercise={exercise}
    onAddSet={noop} onUpdateSet={noop} onRemoveSet={noop} onToggleSetComplete={noop} onRemove={noop} unitSystem="metric" /></MemoryRouter>);
  expect(screen.getByRole('link', { name: 'Set your Squat 1RM' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Edit Squat 1RM' }));
  fireEvent.change(screen.getByLabelText('Squat 1RM (kg)'), { target: { value: '140' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByText('Suggested weight: 105–112 kg')).toBeInTheDocument();
  expect(screen.getByLabelText('Set 1 weight in kg')).toHaveValue(null);
  act(() => useStore.getState().recordLiftMax('squat', 160));
  expect(screen.getByText('Suggested weight: 120–128 kg')).toBeInTheDocument();
  expect(exercise.sets[0].weight).toBe(0);
});

it('shows historical targets separately from actual results and never labels the prescribed percentage as achieved', () => {
  useStore.getState().startWorkoutFromBlock('Earlier', powerbuildingV2.blocks[0].weeks[0].days[0].exercises);
  const old = structuredClone(useStore.getState().currentSession!);
  old.date = '2026-01-01'; old.completed = true;
  old.exercises[0].sets[0] = { ...old.exercises[0].sets[0], weight: 100, reps: 4, rir: 1, completed: true };
  old.exercises[0].notes = 'Last set: 85% 1RM | Top set.';
  useStore.setState({ workoutSessions: [old], currentSession: null });
  useStore.getState().startWorkoutFromBlock('Today', powerbuildingV2.blocks[0].weeks[0].days[0].exercises);
  const noop = () => {};
  render(<MemoryRouter><WorkoutExerciseCard workoutExercise={useStore.getState().currentSession!.exercises[0]}
    onAddSet={noop} onUpdateSet={noop} onRemoveSet={noop} onToggleSetComplete={noop} onRemove={noop} unitSystem="metric" /></MemoryRouter>);
  expect(screen.getByText(/Different target last time/)).toBeInTheDocument();
  const result = screen.getByText('1st set:').closest('li')!;
  expect(result).toHaveTextContent('4 reps · 100 kg · RIR 1');
  expect(result).not.toHaveTextContent('85%');
});
