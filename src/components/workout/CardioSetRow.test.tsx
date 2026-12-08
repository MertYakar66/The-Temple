import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { CardioSetRow } from './CardioSetRow';
import type { UnitSystem, WorkoutSet } from '../../types';

afterEach(cleanup);
const base: WorkoutSet = { id: 'c', reps: 0, weight: 0, durationSeconds: 1800, completed: false };
const props = (overrides: Partial<Parameters<typeof CardioSetRow>[0]> = {}) => ({
  set: base, index: 0, unitSystem: 'metric' as UnitSystem, onUpdate: vi.fn(), onRemove: vi.fn(), onToggleComplete: vi.fn(), ...overrides,
});

/** Applies updates the way the store does, so display round-trips can be checked. */
function Harness({ initial, unitSystem = 'metric', onUpdate }: { initial: WorkoutSet; unitSystem?: UnitSystem; onUpdate?: (updates: Partial<WorkoutSet>) => void }) {
  const [set, setSet] = useState(initial);
  return <CardioSetRow {...props({ set, unitSystem })} onUpdate={(updates) => { onUpdate?.(updates); setSet((current) => ({ ...current, ...updates })); }} />;
}

it('stores minutes as whole seconds, shows them rounded to one decimal, and treats empty as 0', () => {
  const update = vi.fn();
  render(<Harness initial={base} onUpdate={update} />);
  const minutes = screen.getByLabelText('Set 1 minutes');
  expect(minutes).toHaveValue(30);
  expect(minutes).toHaveAttribute('inputmode', 'decimal');
  fireEvent.change(minutes, { target: { value: '42.5' } });
  expect(update).toHaveBeenLastCalledWith({ durationSeconds: 2550 });
  // Typed text is kept while editing; the stored value is shown after leaving the field.
  fireEvent.change(minutes, { target: { value: '2.25' } });
  expect(update).toHaveBeenLastCalledWith({ durationSeconds: 135 });
  expect(minutes).toHaveValue(2.25);
  fireEvent.blur(minutes);
  expect(minutes).toHaveValue(2.3);
  fireEvent.change(minutes, { target: { value: '' } });
  expect(update).toHaveBeenLastCalledWith({ durationSeconds: 0 });
  fireEvent.blur(minutes);
  expect(minutes).toHaveValue(null);
  expect(screen.getByRole('button', { name: 'Complete set 1' })).toBeDisabled();
});

it('converts distance from the user unit to km and clears it with null', () => {
  const update = vi.fn();
  render(<CardioSetRow {...props({ onUpdate: update, set: { ...base, distanceKm: 3.2 } })} />);
  const distance = screen.getByLabelText('Set 1 distance in km');
  expect(distance).toHaveValue(3.2);
  fireEvent.change(distance, { target: { value: '5' } });
  expect(update).toHaveBeenLastCalledWith({ distanceKm: 5 });
  fireEvent.change(distance, { target: { value: '' } });
  expect(update).toHaveBeenLastCalledWith({ distanceKm: null });
  fireEvent.change(distance, { target: { value: '9000' } });
  expect(update).toHaveBeenLastCalledWith({ distanceKm: 500 });
});

it('shows and stores imperial distance and speed in miles', () => {
  const update = vi.fn();
  render(<CardioSetRow {...props({ onUpdate: update, unitSystem: 'imperial', set: { ...base, distanceKm: 1.609344, speedKmh: 8.04672 } })} />);
  const distance = screen.getByLabelText('Set 1 distance in mi');
  expect(distance).toHaveValue(1);
  fireEvent.change(distance, { target: { value: '2' } });
  expect(update.mock.lastCall![0].distanceKm).toBeCloseTo(3.219, 3);
  fireEvent.click(screen.getByRole('button', { name: 'Edit details for set 1' }));
  const speed = screen.getByLabelText('Set 1 speed in mph');
  expect(speed).toHaveValue(5);
  fireEvent.change(speed, { target: { value: '3.5' } });
  expect(update).toHaveBeenLastCalledWith({ speedKmh: 5.63 });
});

it('keeps Done disabled until minutes are entered, and locks minutes and distance once completed', () => {
  const toggle = vi.fn();
  const { rerender } = render(<CardioSetRow {...props({ onToggleComplete: toggle, set: { ...base, durationSeconds: 0 } })} />);
  expect(screen.getByRole('button', { name: 'Complete set 1' })).toBeDisabled();
  rerender(<CardioSetRow {...props({ onToggleComplete: toggle })} />);
  fireEvent.click(screen.getByRole('button', { name: 'Complete set 1' }));
  expect(toggle).toHaveBeenCalledTimes(1);
  rerender(<CardioSetRow {...props({ onToggleComplete: toggle, set: { ...base, completed: true } })} />);
  expect(screen.getByLabelText('Set 1 minutes')).toBeDisabled();
  expect(screen.getByLabelText('Set 1 distance in km')).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Undo set 1' })).toBeEnabled();
});

it('edits drawer metrics after completion, rounding and clamping to the cardio limits, and emits null when cleared', () => {
  const update = vi.fn();
  const remove = vi.fn();
  render(<Harness initial={{ ...base, completed: true }} onUpdate={update} />);
  const details = screen.getByRole('button', { name: 'Add details for set 1' });
  expect(details).toHaveAttribute('aria-expanded', 'false');
  expect(details).not.toHaveClass('bg-primary-50');
  fireEvent.click(details);
  expect(details).toHaveAttribute('aria-expanded', 'true');

  const incline = screen.getByLabelText('Set 1 incline percent');
  expect(incline).toBeEnabled();
  fireEvent.change(incline, { target: { value: '12.34' } });
  expect(update).toHaveBeenLastCalledWith({ inclinePercent: 12.3 });
  fireEvent.change(incline, { target: { value: '55' } });
  expect(update).toHaveBeenLastCalledWith({ inclinePercent: 40 });
  fireEvent.change(screen.getByLabelText('Set 1 speed in km/h'), { target: { value: '5.5' } });
  expect(update).toHaveBeenLastCalledWith({ speedKmh: 5.5 });
  fireEvent.change(screen.getByLabelText('Set 1 level'), { target: { value: '8' } });
  expect(update).toHaveBeenLastCalledWith({ level: 8 });

  const heartRate = screen.getByLabelText('Set 1 average heart rate in bpm');
  fireEvent.change(heartRate, { target: { value: '1' } });
  // Mid-entry: the typed digit stays on screen even though the stored value is clamped.
  expect(update).toHaveBeenLastCalledWith({ avgHeartRate: 30 });
  expect(heartRate).toHaveValue(1);
  fireEvent.change(heartRate, { target: { value: '145.6' } });
  expect(update).toHaveBeenLastCalledWith({ avgHeartRate: 146 });
  fireEvent.blur(heartRate);
  expect(heartRate).toHaveValue(146);
  fireEvent.change(screen.getByLabelText('Set 1 calories in kcal'), { target: { value: '310' } });
  expect(update).toHaveBeenLastCalledWith({ calories: 310 });

  expect(screen.getByRole('button', { name: 'Edit details for set 1' })).toHaveClass('bg-primary-50');
  fireEvent.change(incline, { target: { value: '' } });
  expect(update).toHaveBeenLastCalledWith({ inclinePercent: null });

  const comment = screen.getByRole('textbox', { name: 'Comment for set 1' });
  fireEvent.change(comment, { target: { value: 'Easy pace' } });
  expect(update).toHaveBeenLastCalledWith({ notes: 'Easy pace' });
  fireEvent.change(comment, { target: { value: '' } });
  expect(update).toHaveBeenLastCalledWith({ notes: null });
  expect(update.mock.calls.every(([updates]) => Object.values(updates).every((value) => value !== undefined))).toBe(true);
  cleanup();

  render(<CardioSetRow {...props({ onRemove: remove, set: { ...base, notes: 'Hilly' } })} />);
  fireEvent.click(screen.getByRole('button', { name: 'Edit details for set 1' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove set 1' }));
  expect(remove).toHaveBeenCalledTimes(1);
});

it('summarises only a completed previous set in the last-time column and the drawer', () => {
  const previous: WorkoutSet = { ...base, distanceKm: 3.2, inclinePercent: 10, completed: true, notes: 'Felt strong' };
  const { rerender } = render(<CardioSetRow {...props({ previousSet: previous })} />);
  expect(screen.getByLabelText('Set 1 last time')).toHaveTextContent('30m · 3.2');
  fireEvent.click(screen.getByRole('button', { name: 'Add details for set 1' }));
  expect(screen.getByText('Last time: 30 min · 3.2 km · 10% incline')).toBeInTheDocument();
  expect(screen.getByText('Last comment: “Felt strong”')).toBeInTheDocument();
  rerender(<CardioSetRow {...props({ previousSet: { ...previous, completed: false } })} />);
  expect(screen.getByLabelText('Set 1 last time')).toHaveTextContent('—');
});

it('gives incline a keyboard with a minus key on iPhone; the other fields keep the decimal pad', () => {
  render(<CardioSetRow {...props()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Add details for set 1' }));
  expect(screen.getByLabelText('Set 1 incline percent')).not.toHaveAttribute('inputmode');
  expect(screen.getByLabelText('Set 1 minutes')).toHaveAttribute('inputmode', 'decimal');
  expect(screen.getByLabelText('Set 1 speed in km/h')).toHaveAttribute('inputmode', 'decimal');
  expect(screen.getByLabelText('Set 1 average heart rate in bpm')).toHaveAttribute('inputmode', 'numeric');
});
