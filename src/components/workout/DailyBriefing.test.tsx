import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DailyBriefing } from './DailyBriefing';
import { useStore } from '../../store/useStore';
import { useCalendarStore } from '../../store/useCalendarStore';
import { DEFAULT_CARDIO_PLAN } from '../../utils/cardio';

function LocationProbe() { const location = useLocation(); return <output data-testid="location">{location.pathname}</output>; }

function renderBriefing() {
  return render(<MemoryRouter initialEntries={['/']}><Routes>
    <Route path="/" element={<DailyBriefing />} />
    <Route path="*" element={<LocationProbe />} />
  </Routes></MemoryRouter>);
}

const eyebrow = () => screen.getByRole('heading', { level: 2 }).previousElementSibling;

describe('Home lifting briefing next to morning cardio', () => {
  beforeEach(() => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 7, 7)); // Mon Dec 7, 07:00
    useStore.getState().resetStore(); useCalendarStore.getState().resetStore();
    const createdAt = new Date().toISOString();
    useStore.setState({ trainingPlans: [{ id: 'p', programId: 'test', programName: 'PowerBuilding', createdAt, startDate: '2026-12-07', archivedAt: null, workouts: [
      { id: 'w1', date: '2026-12-07', title: 'Full Body 1', time: null, durationMinutes: null, blockIndex: 0, weekIndex: 0, dayIndex: 0, weekNumber: 1, exercises: [], skipped: false },
    ] }] });
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('keeps today’s lift on the card while morning cardio is open, and never starts it', () => {
    useStore.getState().startCardioSession();
    const cardio = useStore.getState().currentSession!.id;
    renderBriefing();
    expect(screen.getByRole('heading', { name: 'Full Body 1' })).toBeInTheDocument();
    expect(eyebrow()).toHaveTextContent('Evening · Lifting');
    expect(screen.getByText(/PowerBuilding · Week 1/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Resume workout' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start workout' })).not.toBeInTheDocument();
    expect(screen.queryByText('Pick up where you left off')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Finish your morning cardio first' }));
    expect(useStore.getState().currentSession).toMatchObject({ id: cardio, kind: 'cardio' });
    expect(useStore.getState().currentSession!.origin).toBeUndefined();
    expect(screen.getByTestId('location')).toHaveTextContent('/workout');
  });

  it('labels the lift as the evening session when cardio is planned, and starts it normally', () => {
    renderBriefing();
    expect(eyebrow()).toHaveTextContent('Evening · Lifting');
    fireEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    expect(useStore.getState().currentSession).toMatchObject({ name: 'Full Body 1' });
    expect(useStore.getState().currentSession!.kind).toBeUndefined();
  });

  it('keeps the original wording when no cardio is planned today', () => {
    useStore.getState().setCardioPlan({ ...DEFAULT_CARDIO_PLAN, enabled: false });
    renderBriefing();
    expect(eyebrow()).toHaveTextContent('Your training today');
  });

  it('still resumes an open lifting session', () => {
    useStore.getState().startWorkout('Evening lift');
    renderBriefing();
    expect(eyebrow()).toHaveTextContent('Pick up where you left off');
    expect(screen.getByRole('heading', { name: 'Evening lift' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Finish your morning cardio first' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Resume workout' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/workout');
  });
});
