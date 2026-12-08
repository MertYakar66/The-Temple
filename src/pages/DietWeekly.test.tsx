import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { DietWeekly } from './DietWeekly';
import { useStore } from '../store/useStore';
import { useDietStore } from '../store/useDietStore';

afterEach(() => { cleanup(); vi.useRealTimers(); });

it('uses the diary training targets for today and excludes future days from adherence', () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 9, 5, 12));
  useStore.getState().resetStore(); useDietStore.getState().resetStore();
  useStore.setState({ trainingPlans: [{ id: 'plan', programId: 'qa', programName: 'QA', startDate: '2026-10-05', createdAt: '', archivedAt: null,
    workouts: ['2026-10-05', '2026-10-08'].map((date) => ({ id: date, date, time: null, durationMinutes: null, blockIndex: 0, weekIndex: 0, dayIndex: 0, weekNumber: 1, title: 'Legs', exercises: [], skipped: false })) }] });
  useDietStore.setState({ dietSettings: { ...useDietStore.getState().dietSettings, goals: { ...useDietStore.getState().dietSettings.goals, dailyCalories: 2000, dailyProtein: 100, dailyCarbs: 200, dailyFat: 60, trainingDayCalorieAdjustment: 300, trainingDayProteinAdjustment: 30 } },
    foodLog: [{ id: 'meal', date: '2026-10-05', type: 'food', servings: 1, mealType: 'lunch', timestamp: '', macros: { calories: 2300, protein: 105, carbs: 200, fat: 60 } }] });
  render(<MemoryRouter><DietWeekly /></MemoryRouter>);
  expect(screen.getByText('Target: 2300')).toBeInTheDocument();
  expect(screen.getByText('Target: 130g')).toBeInTheDocument();
  expect(screen.getByText('1/1')).toBeInTheDocument();
  expect(screen.getByText('0/7')).toBeInTheDocument();
});
