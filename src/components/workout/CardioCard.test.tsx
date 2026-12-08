import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { CardioCard } from './CardioCard';
import { useStore } from '../../store/useStore';
import { DEFAULT_CARDIO_PLAN } from '../../utils/cardio';
import type { UserProfile } from '../../types';

function LocationProbe() { const location = useLocation(); return <output data-testid="location">{location.pathname}{location.search}</output>; }

function renderCard() {
  return render(<MemoryRouter initialEntries={['/']}><Routes>
    <Route path="/" element={<CardioCard />} />
    <Route path="*" element={<LocationProbe />} />
  </Routes></MemoryRouter>);
}

/** Logs a cardio session through the store, as the workout screen would. */
function logCardio(seconds: number, distanceKm: number | null) {
  expect(useStore.getState().startCardioSession()).toBe(true);
  const row = useStore.getState().currentSession!.exercises[0];
  useStore.getState().updateSet(row.id, row.sets[0].id, { durationSeconds: seconds, distanceKm });
  useStore.getState().toggleSetComplete(row.id, row.sets[0].id);
  useStore.getState().endWorkout();
  expect(useStore.getState().currentSession).toBeNull();
}

function expectNoLiftingLabels() {
  expect(screen.queryByRole('button', { name: 'Start workout' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Resume workout' })).not.toBeInTheDocument();
}

describe('Home morning cardio card', () => {
  beforeEach(() => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 7, 7)); // Mon Dec 7, 07:00
    useStore.getState().resetStore();
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('lists today’s planned targets and starts a cardio session from them', () => {
    renderCard();
    expect(screen.getByText('Morning · Cardio')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '30 min planned' })).toBeInTheDocument();
    expect(screen.getByText('Incline Treadmill Walk')).toBeInTheDocument();
    expect(screen.getByText('30 min · 10% incline · 5 km/h')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit plan' })).toHaveAttribute('href', '/cardio');
    expectNoLiftingLabels();

    fireEvent.click(screen.getByRole('button', { name: 'Start cardio' }));
    const session = useStore.getState().currentSession!;
    expect(session).toMatchObject({ kind: 'cardio', date: '2026-12-07' });
    expect(session.origin).toBeUndefined();
    expect(session.exercises.map((row) => row.exerciseId)).toEqual(['incline-treadmill-walk']);
    expect(screen.getByTestId('location')).toHaveTextContent('/workout');
  });

  it('shows targets in the profile’s units', () => {
    useStore.setState({ user: { unitSystem: 'imperial' } as UserProfile });
    useStore.getState().setCardioPlan({ enabled: true, days: [1], exercises: [{ id: 't', exerciseId: 'treadmill-run', minutes: 20, distanceKm: 3.218688, inclinePercent: null, speedKmh: 9.656064, level: null }] });
    renderCard();
    expect(screen.getByText('Treadmill Run')).toBeInTheDocument();
    expect(screen.getByText('20 min · 2 mi · 6 mph')).toBeInTheDocument();
  });

  it('disables Start cardio while a lifting session is open', () => {
    useStore.getState().startWorkout('Evening lift');
    const lifting = useStore.getState().currentSession!.id;
    renderCard();
    const start = screen.getByRole('button', { name: 'Start cardio' });
    expect(start).toBeDisabled();
    expect(start).toHaveAccessibleDescription('Finish your current workout first');
    fireEvent.click(start);
    expect(useStore.getState().currentSession!.id).toBe(lifting);
    expect(screen.queryByTestId('location')).not.toBeInTheDocument();
  });

  it('resumes an open cardio session', () => {
    useStore.getState().startCardioSession();
    const id = useStore.getState().currentSession!.id;
    renderCard();
    expect(screen.getByRole('heading', { name: 'In progress' })).toBeInTheDocument();
    expectNoLiftingLabels();
    fireEvent.click(screen.getByRole('button', { name: 'Resume cardio' }));
    expect(useStore.getState().currentSession!.id).toBe(id);
    expect(screen.getByTestId('location')).toHaveTextContent('/workout');
  });

  it('shows the date of a cardio session being logged for an earlier day', () => {
    useStore.getState().startCardioSession('2026-12-06');
    renderCard();
    expect(screen.getByText(/Logging for Sun, Dec 6/)).toBeInTheDocument();
  });

  it('summarises cardio done today with Review and Log another', () => {
    logCardio(32 * 60, 3.1);
    renderCard();
    expect(screen.getByRole('heading', { name: 'Cardio done' })).toBeInTheDocument();
    expect(screen.getByText('32 min · 3.1 km')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review' })).toHaveAttribute('href', '/history?date=2026-12-07');
    expect(screen.queryByRole('button', { name: 'Start cardio' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Log another' }));
    expect(useStore.getState().currentSession).toMatchObject({ kind: 'cardio' });
    expect(screen.getByTestId('location')).toHaveTextContent('/workout');
  });

  it('adds up several cardio sessions and hides Log another while a lift is open', () => {
    logCardio(20 * 60, 2);
    logCardio(12 * 60, null);
    useStore.getState().startWorkout('Evening lift');
    renderCard();
    expect(screen.getByText('2 sessions · 32 min · 2 km')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Log another' })).not.toBeInTheDocument();
  });

  it('ignores cardio logged on other days', () => {
    useStore.getState().startCardioSession('2026-12-06');
    const row = useStore.getState().currentSession!.exercises[0];
    useStore.getState().toggleSetComplete(row.id, row.sets[0].id);
    useStore.getState().endWorkout();
    renderCard();
    expect(screen.queryByRole('heading', { name: 'Cardio done' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start cardio' })).toBeInTheDocument();
  });

  it('offers Log cardio on a day without planned cardio', () => {
    useStore.getState().setCardioPlan({ ...DEFAULT_CARDIO_PLAN, days: [2] }); // Tuesdays only
    renderCard();
    expect(screen.getByText('No cardio planned today')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start cardio' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit plan' })).toHaveAttribute('href', '/cardio');
    // The header link's 44px target (-my-2) needs the 8px gap to stay clear of Log cardio.
    expect(screen.getByRole('region', { name: 'Morning cardio' })).toHaveClass('space-y-2');
    fireEvent.click(screen.getByRole('button', { name: 'Log cardio' }));
    expect(useStore.getState().currentSession).toMatchObject({ kind: 'cardio', date: '2026-12-07' });
    expect(screen.getByTestId('location')).toHaveTextContent('/workout');
  });

  it('disables Log cardio while a lifting session is open', () => {
    useStore.getState().setCardioPlan({ ...DEFAULT_CARDIO_PLAN, days: [2] });
    useStore.getState().startWorkout('Evening lift');
    renderCard();
    expect(screen.getByRole('button', { name: 'Log cardio' })).toBeDisabled();
    expect(screen.getByText('Finish your current workout first')).toBeInTheDocument();
  });

  it('renders nothing when the plan is off and no cardio is logged or open', () => {
    useStore.getState().setCardioPlan({ ...DEFAULT_CARDIO_PLAN, enabled: false });
    const view = renderCard();
    expect(view.container).toBeEmptyDOMElement();
  });

  it('still shows cardio logged or open today when the plan is off', () => {
    useStore.getState().setCardioPlan({ ...DEFAULT_CARDIO_PLAN, enabled: false });
    logCardio(25 * 60, null);
    const view = renderCard();
    expect(screen.getByText('25 min')).toBeInTheDocument();
    view.unmount();
    useStore.getState().startCardioSession();
    renderCard();
    expect(screen.getByRole('button', { name: 'Resume cardio' })).toBeInTheDocument();
  });
});
