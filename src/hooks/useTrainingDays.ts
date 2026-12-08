import { useMemo } from 'react';
import { useStore } from '../store/useStore';
import { trainingDates } from '../utils/training';
import { useToday } from './useToday';

export function useTrainingDays() {
  const plans = useStore((state) => state.trainingPlans);
  const sessions = useStore((state) => state.workoutSessions);
  const today = useToday();
  return useMemo(() => trainingDates(plans, sessions, today), [plans, sessions, today]);
}
