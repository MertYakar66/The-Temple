import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from './Dashboard';
import { useStore } from '../store/useStore';
import { useCalendarStore } from '../store/useCalendarStore';
import { useDietStore } from '../store/useDietStore';
import { defaultExercises } from '../data/exercises';
import { DEFAULT_CARDIO_PLAN } from '../utils/cardio';

function logCardio(date: string, seconds: number, distanceKm: number | null) {
  expect(useStore.getState().startCardioSession(date)).toBe(true);
  const row = useStore.getState().currentSession!.exercises[0];
  useStore.getState().updateSet(row.id, row.sets[0].id, { durationSeconds: seconds, distanceKm });
  useStore.getState().toggleSetComplete(row.id, row.sets[0].id);
  useStore.getState().endWorkout();
}

function logLift() {
  const lift = defaultExercises.find((exercise) => exercise.category !== 'cardio')!;
  useStore.getState().startWorkout('Evening lift');
  useStore.getState().addExerciseToSession(lift);
  const row = useStore.getState().currentSession!.exercises[0];
  useStore.getState().updateSet(row.id, row.sets[0].id, { reps: 5, weight: 100 });
  useStore.getState().toggleSetComplete(row.id, row.sets[0].id);
  useStore.getState().endWorkout();
}

const renderHome = () => render(<MemoryRouter><Dashboard /></MemoryRouter>);

describe('Home with morning cardio and evening lifting', () => {
  beforeEach(() => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 7, 20)); // Mon Dec 7, 20:00
    useStore.getState().resetStore(); useCalendarStore.getState().resetStore(); useDietStore.getState().resetStore();
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('shows the cardio card directly above the lifting briefing', () => {
    renderHome();
    const cardio = screen.getByRole('region', { name: 'Morning cardio' });
    const lifting = screen.getByRole('region', { name: 'Daily briefing' });
    expect(cardio.compareDocumentPosition(lifting) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cardio.nextElementSibling).toBe(lifting);
  });

  it('reports this week’s cardio apart from lifting workouts', () => {
    logCardio('2026-12-06', 40 * 60, 4); // Sunday: last Mon–Sun week
    logCardio('2026-12-07', 32 * 60, 3.1);
    logLift();
    renderHome();
    const week = screen.getByRole('heading', { name: 'This Week' }).parentElement!;
    expect(within(week).getByText('Workouts').previousElementSibling).toHaveTextContent('1');
    expect(within(week).getByText(/^Cardio:/).parentElement).toHaveTextContent('Cardio: 1 session · 32 min · 3.1 km');
  });

  it('says when no cardio is logged yet this week, and hides the line when cardio is off', () => {
    const view = renderHome();
    expect(screen.getByText(/^Cardio:/).parentElement).toHaveTextContent('Cardio: none logged yet');
    view.unmount();
    useStore.getState().setCardioPlan({ ...DEFAULT_CARDIO_PLAN, enabled: false });
    renderHome();
    expect(screen.queryByText(/^Cardio:/)).not.toBeInTheDocument();
  });

  it('summarises cardio sessions in Recent Workouts without sets or volume', () => {
    logCardio('2026-12-07', 30 * 60, 3.2);
    logLift();
    renderHome();
    const recent = screen.getByRole('heading', { name: 'Recent Workouts' }).parentElement!.parentElement!;
    const cardioRow = within(recent).getByText('Morning cardio').closest('a')!;
    expect(cardioRow).toHaveTextContent('Cardio · 30 min · 3.2 km');
    expect(cardioRow).not.toHaveTextContent(/set|kg/);
    const liftRow = within(recent).getByText('Evening lift').closest('a')!;
    expect(liftRow).toHaveTextContent('1 exercise · 1 set');
    expect(liftRow).toHaveTextContent('500 kg');
  });

  it('orders Recent Workouts by date, so a backdated cardio log sits on its own day', () => {
    logCardio('2026-12-07', 30 * 60, 3.2);
    logLift(); // Dec 7, logged after the cardio
    logCardio('2026-12-05', 20 * 60, null); // backdated, appended last
    renderHome();
    const recent = screen.getByRole('heading', { name: 'Recent Workouts' }).parentElement!.parentElement!;
    const dates = within(recent).getAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('/history?date='))
      .map((link) => `${link.getAttribute('href')!.slice(-10)} ${link.querySelector('p')!.textContent}`);
    expect(dates).toEqual(['2026-12-07 Evening lift', '2026-12-07 Morning cardio', '2026-12-05 Morning cardio']);
  });
});
