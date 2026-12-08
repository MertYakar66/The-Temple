import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SetRow } from './SetRow';
import type { WorkoutSet } from '../../types';
afterEach(cleanup);
const set: WorkoutSet = { id: 's', weight: 100, reps: 5, rir: 3, completed: true, notes: 'Slow last rep' };
it('opens and edits a completed set comment, and emits null when cleared', () => {
  const update = vi.fn();
  render(<SetRow set={set} index={0} unitSystem="metric" onUpdate={update} onRemove={vi.fn()} onToggleComplete={vi.fn()} />);
  const button = screen.getByRole('button', { name: 'Edit comment for set 1' });
  expect(button.querySelector('svg')).toHaveClass('fill-current');
  fireEvent.click(button);
  const note = screen.getByRole('textbox', { name: 'Comment for set 1' });
  expect(note).toBeEnabled();
  fireEvent.change(note, { target: { value: 'Good depth' } });
  expect(update).toHaveBeenLastCalledWith({ notes: 'Good depth' });
  fireEvent.change(note, { target: { value: '' } });
  expect(update).toHaveBeenLastCalledWith({ notes: null });
  fireEvent.change(screen.getByLabelText('Set 1 RIR'), { target: { value: '2.3' } });
  expect(update).toHaveBeenLastCalledWith({ rir: 2.5 });
  fireEvent.change(screen.getByLabelText('Set 1 RIR'), { target: { value: '' } });
  expect(update).toHaveBeenLastCalledWith({ rir: null });
});
it('shows completed duration history in display units without using it as the new weight', () => {
  const update = vi.fn();
  render(<SetRow set={{ ...set, weight: 0, reps: 0, durationSeconds: 10, notes: null, completed: false }} index={0} unitSystem="imperial" trackingType="duration"
    previousSet={{ ...set, durationSeconds: 12 }} onUpdate={update} onRemove={vi.fn()} onToggleComplete={vi.fn()} />);
  expect(screen.getByLabelText('Set 1 last time')).toHaveTextContent('220.5× 12s');
  expect(screen.getByLabelText('Set 1 weight in lbs')).toHaveValue(null);
  expect(screen.getByLabelText('Set 1 seconds')).toHaveValue(10);
  fireEvent.change(screen.getByLabelText('Set 1 seconds'), { target: { value: '15' } });
  expect(update).toHaveBeenCalledWith({ durationSeconds: 15 });
});
it('keeps unfinished historical values out of the last-time column', () => {
  render(<SetRow set={set} previousSet={{ ...set, completed: false }} index={0} unitSystem="metric" onUpdate={vi.fn()} onRemove={vi.fn()} onToggleComplete={vi.fn()} />);
  expect(screen.getByLabelText('Set 1 last time')).toHaveTextContent('—');
});
