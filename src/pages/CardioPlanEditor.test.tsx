import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { CardioPlanEditor } from './CardioPlanEditor';
import { Programs } from './Programs';
import { useStore } from '../store/useStore';
import type { UserProfile } from '../types';
import { DEFAULT_CARDIO_PLAN, KM_PER_MILE } from '../utils/cardio';

function LocationProbe() { const location = useLocation(); return <output data-testid="location">{location.pathname}</output>; }

function app(entries: string[] = ['/cardio']) {
  return render(<MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}><Routes>
    <Route path="/cardio" element={<CardioPlanEditor />} />
    <Route path="/programs" element={<Programs />} />
    <Route path="/" element={<p>Home</p>} />
  </Routes><LocationProbe /></MemoryRouter>);
}
const exercise = (index: number) => screen.getByRole('group', { name: `Cardio exercise ${index}` });
const field = (index: number, label: string) => within(exercise(index)).getByLabelText(label);
const day = (name: string) => screen.getByRole('button', { name });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

describe('CardioPlanEditor', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 7, 7));
    useStore.getState().resetStore();
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('starts from the default plan: every day, a 30 min incline treadmill walk', () => {
    app();
    expect(screen.getByRole('heading', { name: 'Morning cardio' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Show morning cardio on Home' })).toBeChecked();
    const chips = within(screen.getByRole('group', { name: 'Days' })).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    for (const chip of chips) expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Every day')).toBeInTheDocument();
    expect(field(1, 'Exercise')).toHaveDisplayValue('Incline Treadmill Walk');
    expect(field(1, 'Minutes')).toHaveValue(30);
    expect(field(1, 'Incline %')).toHaveValue(10);
    expect(field(1, 'Speed (km/h)')).toHaveValue(5);
    expect(field(1, 'Distance (km)')).toHaveValue(null);
    expect(field(1, 'Level')).toHaveValue(null);
    // iOS's decimal pad has no minus key; incline may be a decline.
    expect(field(1, 'Incline %')).not.toHaveAttribute('inputmode');
    expect(field(1, 'Minutes')).toHaveAttribute('inputmode', 'decimal');
    // Only cardio library entries are offered.
    const options = within(field(1, 'Exercise') as HTMLSelectElement).getAllByRole('option').map((option) => option.textContent);
    expect(options).toContain('Rowing Machine');
    expect(options).not.toContain('Barbell Bench Press');
    expect(screen.getByText('During a session you can still add any exercise, such as core work, with Add Exercise.')).toBeInTheDocument();
    expect(useStore.getState().cardioPlan).toBeNull();
  });

  it('saves toggled days sorted, clears emptied fields to null, and returns home', () => {
    app();
    fireEvent.click(day('Tue'));
    fireEvent.click(day('Thu'));
    expect(day('Tue')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(day('Mon')); fireEvent.click(day('Mon')); // off and on again: appended out of order
    expect(screen.getByText('5 days a week')).toBeInTheDocument();
    fireEvent.change(field(1, 'Incline %'), { target: { value: '' } });
    fireEvent.change(field(1, 'Level'), { target: { value: '6' } });
    save();
    const saved = useStore.getState().cardioPlan!;
    expect(saved.enabled).toBe(true);
    expect(saved.days).toEqual([0, 1, 3, 5, 6]);
    expect(saved.exercises).toEqual([{ id: DEFAULT_CARDIO_PLAN.exercises[0].id, exerciseId: 'incline-treadmill-walk', minutes: 30, distanceKm: null, inclinePercent: null, speedKmh: 5, level: 6 }]);
    expect(Object.values(saved.exercises[0])).not.toContain(undefined);
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/);
  });

  it('shows the store error and keeps editing when minutes are invalid', () => {
    app();
    fireEvent.change(field(1, 'Minutes'), { target: { value: '0' } });
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('Use 1–600 minutes for each exercise.');
    expect(field(1, 'Minutes')).toHaveAttribute('aria-invalid', 'true');
    expect(field(1, 'Incline %')).not.toHaveAttribute('aria-invalid');
    expect(useStore.getState().cardioPlan).toBeNull();
    expect(screen.getByTestId('location')).toHaveTextContent('/cardio');
    fireEvent.change(field(1, 'Minutes'), { target: { value: '' } });
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('Use 1–600 minutes for each exercise.');
    expect(useStore.getState().cardioPlan).toBeNull();
    fireEvent.change(field(1, 'Minutes'), { target: { value: '45' } });
    save();
    expect(useStore.getState().cardioPlan?.exercises[0].minutes).toBe(45);
  });

  it('rejects an out-of-range optional value with the store message', () => {
    app();
    fireEvent.change(field(1, 'Incline %'), { target: { value: '55' } });
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('Check the distance, incline, speed and level values.');
    expect(field(1, 'Incline %')).toHaveAttribute('aria-invalid', 'true');
    expect(useStore.getState().cardioPlan).toBeNull();
  });

  it('converts imperial distance and speed to km without drifting untouched values', () => {
    useStore.setState({ user: { unitSystem: 'imperial' } as UserProfile });
    app();
    expect(field(1, 'Speed (mph)')).toHaveValue(3.11);
    fireEvent.change(field(1, 'Distance (mi)'), { target: { value: '2' } });
    save();
    const target = useStore.getState().cardioPlan!.exercises[0];
    expect(target.distanceKm).toBeCloseTo(2 * KM_PER_MILE, 3);
    expect(target.speedKmh).toBe(5);
    cleanup();
    // Reopened, the stored km shows as miles again.
    app();
    expect(field(1, 'Distance (mi)')).toHaveValue(2);
    fireEvent.change(field(1, 'Speed (mph)'), { target: { value: '4' } });
    save();
    expect(useStore.getState().cardioPlan!.exercises[0].speedKmh).toBeCloseTo(4 * KM_PER_MILE, 3);
    expect(useStore.getState().cardioPlan!.exercises[0].distanceKm).toBe(target.distanceKm);
  });

  it('adds the first unused cardio exercise, removes rows, and caps the list at 10', () => {
    app();
    fireEvent.click(screen.getByRole('button', { name: 'Add cardio exercise' }));
    expect(field(2, 'Exercise')).toHaveDisplayValue('Treadmill Run');
    expect(field(2, 'Minutes')).toHaveValue(20);
    expect(field(2, 'Incline %')).toHaveValue(null);
    fireEvent.change(field(2, 'Exercise'), { target: { value: 'rowing-machine' } });
    fireEvent.change(field(2, 'Distance (km)'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove cardio exercise 1' }));
    expect(screen.queryByRole('group', { name: 'Cardio exercise 2' })).not.toBeInTheDocument();
    save();
    const exercises = useStore.getState().cardioPlan!.exercises;
    expect(exercises).toHaveLength(1);
    expect(exercises[0]).toMatchObject({ exerciseId: 'rowing-machine', minutes: 20, distanceKm: 5, inclinePercent: null, speedKmh: null, level: null });
    expect(typeof exercises[0].id).toBe('string');
    cleanup();

    app();
    const add = screen.getByRole('button', { name: 'Add cardio exercise' });
    for (let i = 0; i < 9; i++) fireEvent.click(add);
    expect(screen.getByText('10 of 10')).toBeInTheDocument();
    expect(add).toBeDisabled();
    // All 8 cardio entries are used, so later rows fall back to the incline walk.
    expect(field(10, 'Exercise')).toHaveValue('incline-treadmill-walk');
  });

  it('can turn morning cardio off, and Programs summarises the plan with an Edit link', () => {
    app(['/programs']);
    const card = screen.getByRole('region', { name: 'Morning cardio' });
    expect(within(card).getByText('Every day')).toBeInTheDocument();
    expect(within(card).getByText('Incline Treadmill Walk · 30 min')).toBeInTheDocument();
    fireEvent.click(within(card).getByRole('link', { name: 'Edit morning cardio' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/cardio');
    for (const name of ['Tue', 'Thu', 'Sat', 'Sun']) fireEvent.click(day(name));
    fireEvent.change(field(1, 'Minutes'), { target: { value: '25' } });
    save();
    expect(screen.getByTestId('location')).toHaveTextContent('/programs');
    const updated = screen.getByRole('region', { name: 'Morning cardio' });
    expect(within(updated).getByText('Mon, Wed, Fri')).toBeInTheDocument();
    expect(within(updated).getByText('Incline Treadmill Walk · 25 min')).toBeInTheDocument();

    fireEvent.click(within(updated).getByRole('link', { name: 'Edit morning cardio' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show morning cardio on Home' }));
    save();
    expect(useStore.getState().cardioPlan?.enabled).toBe(false);
    expect(within(screen.getByRole('region', { name: 'Morning cardio' })).getByText('Off')).toBeInTheDocument();
  });

  it('goes back without saving', () => {
    app(['/programs', '/cardio']);
    fireEvent.click(day('Mon'));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/programs');
    expect(useStore.getState().cardioPlan).toBeNull();
  });
});
