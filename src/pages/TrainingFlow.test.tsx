import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ProgramEditor } from './ProgramEditor';
import { Programs } from './Programs';
import { Blocks } from './Blocks';
import { Workout } from './Workout';
import { ScheduledWorkout } from './ScheduledWorkout';
import { DailyBriefing } from '../components/workout/DailyBriefing';
import { useStore } from '../store/useStore';
import { useCalendarStore } from '../store/useCalendarStore';
import { trainingCalendarEvents } from '../utils/training';

function LocationProbe() { const location = useLocation(); return <output data-testid="location">{location.pathname}{location.search}</output>; }

function app(path = '/programs/new') {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/programs/new" element={<ProgramEditor />} />
    <Route path="/programs/:id/edit" element={<ProgramEditor />} />
    <Route path="/programs" element={<Programs />} />
    <Route path="/blocks" element={<><Blocks /><LocationProbe /></>} />
    <Route path="/workout" element={<Workout />} />
    <Route path="/training/:id" element={<ScheduledWorkout />} />
    <Route path="/" element={<DailyBriefing />} />
  </Routes></MemoryRouter>);
}
function createProgram() {
  fireEvent.change(screen.getByLabelText('Program name'), { target: { value: 'My strength cycle' } });
  fireEvent.change(screen.getByLabelText('Day 1 name'), { target: { value: 'Leg Day' } });
  fireEvent.click(screen.getByRole('button', { name: 'Custom exercise' }));
  fireEvent.change(screen.getByLabelText('Exercise name'), { target: { value: 'Paused Back Squat' } });
  fireEvent.change(screen.getByLabelText('Working sets'), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  fireEvent.click(screen.getByRole('button', { name: 'Duplicate day' }));
  fireEvent.change(screen.getByLabelText('Day 2 name'), { target: { value: 'Upper Day' } });
  fireEvent.click(screen.getByRole('button', { name: 'Duplicate week' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save program' }));
}

describe('Athlete program workflow', () => {
  beforeEach(() => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 9, 4, 12));
    useStore.getState().resetStore(); useCalendarStore.getState().resetStore();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it('keeps the selected program, block and week in the reloadable URL', () => {
    const view = app('/blocks?program=powerbuilding');
    fireEvent.change(screen.getByRole('combobox', { name: 'Program' }), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Block 2' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Program week' }), { target: { value: '3' } });
    const url = screen.getByTestId('location').textContent!;
    expect(url).toBe('/blocks?program=minmax&block=1&week=3');
    view.unmount(); app(url);
    expect(screen.getByRole('heading', { name: 'Jeff Nippard Min Max Program' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Program week' })).toHaveValue('3');
  });

  it('builds two weeks, schedules them, starts from Home, and completes only the first occurrence', () => {
    app(); createProgram();
    expect(screen.getByRole('heading', { name: 'My strength cycle' })).toBeInTheDocument();
    const saved = useStore.getState().customPrograms[0];
    expect(saved.blocks[0].weeks).toHaveLength(2);
    expect(saved.blocks[0].weeks[1].days.map((day) => day.dayName)).toEqual(['Leg Day', 'Upper Day']);
    fireEvent.click(screen.getByRole('button', { name: 'Schedule this program' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByLabelText('Start time')).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Minutes')).not.toBeInTheDocument();
    for (const day of ['Mon', 'Tue', 'Sun', 'Wed']) fireEvent.click(within(dialog).getByRole('button', { name: day }));
    expect(within(dialog).getByText('Sun, Oct 4 · Leg Day')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use this schedule' }));
    expect(useStore.getState().trainingPlans[0].workouts[0]).toMatchObject({ time: null, durationMinutes: null });
    expect(screen.getByRole('heading', { name: 'Leg Day' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    expect(useStore.getState().currentSession?.name).toBe('Leg Day');
    fireEvent.click(screen.getByRole('button', { name: 'Complete set 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Finish Workout' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Save 1 completed set');
    expect(useStore.getState().workoutSessions).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Keep training' }));
    expect(useStore.getState().currentSession).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Finish Workout' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save workout' }));
    expect(screen.getByRole('heading', { name: 'Training complete for today' })).toBeInTheDocument();
    const state = useStore.getState();
    const projected = trainingCalendarEvents(state.trainingPlans, state.workoutSessions);
    expect(projected.map((event) => event.title)).toEqual(['✓ Leg Day', 'Upper Day', 'Leg Day', 'Upper Day']);
    act(() => { vi.setSystemTime(new Date(2026, 9, 11, 12)); window.dispatchEvent(new Event('focus')); });
    expect(screen.getByRole('heading', { name: 'Leg Day' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    expect(useStore.getState().currentSession?.origin?.weekIndex).toBe(1);
  });

  it('editing a saved program starts from its existing weeks and preserves scheduled snapshots', () => {
    const view = app(); createProgram(); view.unmount();
    const saved = useStore.getState().customPrograms[0];
    useStore.getState().scheduleProgram(saved.id, { startDate: '2026-10-04', weekdays: [0, 3], time: '18:00', durationMinutes: 60 });
    app(`/programs/${saved.id}/edit`);
    expect(screen.getByLabelText('Training week').querySelectorAll('option')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Day 1 name'), { target: { value: 'Heavy legs' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save program' }));
    expect(useStore.getState().customPrograms[0].blocks[0].weeks[0].days[0].dayName).toBe('Heavy legs');
    expect(useStore.getState().trainingPlans[0].workouts[0].title).toBe('Leg Day');
  });

  it('reschedules one missed session through its page without moving other days', () => {
    const view = app(); createProgram(); view.unmount();
    const saved = useStore.getState().customPrograms[0];
    useStore.getState().scheduleProgram(saved.id, { startDate: '2026-09-27', weekdays: [0, 3], time: '18:00', durationMinutes: 60 });
    const plan = useStore.getState().trainingPlans[0];
    app(`/training/${plan.workouts[0].id}`);
    expect(screen.getByText(/This session is overdue/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-10-05' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule session' }));
    expect(screen.getByRole('status')).toHaveTextContent('Session rescheduled');
    expect(useStore.getState().trainingPlans[0].workouts.slice(1)).toEqual(plan.workouts.slice(1));
  });

  it('keeps an unfinished workout available to resume instead of replacing it', () => {
    useStore.getState().startWorkout('In progress');
    useStore.getState().addExerciseToSession(useStore.getState().exercises[0]);
    const id = useStore.getState().currentSession!.id;
    app('/');
    fireEvent.click(screen.getByRole('button', { name: 'Resume workout' }));
    expect(useStore.getState().currentSession!.id).toBe(id);
    fireEvent.click(screen.getByRole('button', { name: 'Finish Workout' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Complete at least one set');
  });
});
