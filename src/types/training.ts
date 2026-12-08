import type { CustomBlockExercise } from './index';

/** A dated occurrence, copied when scheduled so later program edits are safe. */
export interface PlannedWorkout {
  id: string;
  date: string;
  /** Legacy manual timing; new plans get their slot from iPhone Calendar. */
  time: string | null;
  durationMinutes: number | null;
  blockIndex: number;
  weekIndex: number;
  dayIndex: number;
  weekNumber: number;
  title: string;
  exercises: CustomBlockExercise[];
  skipped: boolean;
}

export interface TrainingPlan {
  id: string;
  programId: string;
  programName: string;
  startDate: string;
  createdAt: string;
  archivedAt: string | null;
  workouts: PlannedWorkout[];
}

export interface WorkoutOrigin {
  programId: string;
  blockIndex: number;
  weekIndex: number;
  dayIndex: number;
  planId: string | null;
  workoutId: string | null;
}

export interface ScheduleOptions {
  startDate: string;
  weekdays: number[];
  useProgramRestDays?: boolean;
  time?: string;
  durationMinutes?: number;
}
