import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ExerciseSelector } from './ExerciseSelector';
import { useStore } from '../../store/useStore';
import { isCardioExercise } from '../../utils/cardio';

beforeEach(() => useStore.getState().resetStore());
afterEach(cleanup);

const rowNames = () => screen.getAllByRole('button')
  .filter((button) => button.querySelector('p'))
  .map((button) => button.querySelector('p')!.textContent);

it('offers a Cardio chip after All that shows only cardio library entries', () => {
  const onSelect = vi.fn();
  render(<ExerciseSelector onSelect={onSelect} onClose={vi.fn()} />);
  const labels = screen.getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed')).map((button) => button.textContent);
  expect(labels.slice(0, 3)).toEqual(['All', 'Cardio', 'Chest']);
  expect(labels).toContain('Core');
  expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  expect(rowNames()).toContain('Barbell Bench Press');

  fireEvent.click(screen.getByRole('button', { name: 'Cardio' }));
  expect(screen.getByRole('button', { name: 'Cardio' })).toHaveAttribute('aria-pressed', 'true');
  const cardioNames = useStore.getState().exercises.filter(isCardioExercise).map((exercise) => exercise.name);
  expect(cardioNames).toHaveLength(8);
  expect(rowNames()).toEqual(cardioNames);

  // Search narrows within the chip; picking returns the library exercise.
  fireEvent.change(screen.getByPlaceholderText('Search exercises...'), { target: { value: 'tread' } });
  expect(rowNames()).toEqual(['Incline Treadmill Walk', 'Treadmill Run']);
  fireEvent.click(screen.getByRole('button', { name: /Treadmill Run/ }));
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'treadmill-run', category: 'cardio' }));
});

it('keeps the muscle chips filtering by muscle group', () => {
  render(<ExerciseSelector onSelect={vi.fn()} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Core' }));
  expect(rowNames()).toContain('Plank');
  expect(rowNames()).not.toContain('Barbell Bench Press');
});
