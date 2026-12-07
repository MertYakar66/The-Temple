import { addDays, differenceInCalendarDays, isValid, parseISO } from 'date-fns';
import { v4 as uuid } from 'uuid';
import type { BlockProgram } from '../data/minMaxProgram';
import type { CustomBlockDay, WorkoutSession } from '../types';
import type { PlannedWorkout, ScheduleOptions, TrainingPlan } from '../types/training';
import type { CalendarEvent } from '../types/calendar';
import { getDateStamp, parseDateStamp } from './date';

export const TRAINING_CALENDAR_ID = 'temple-training-plan';

export function validRepRange(value: string): boolean {
  if (/^(AMRAP|N\/A)$/i.test(value.trim())) return true;
  if (/^\d+\s*\/\s*\d+$/.test(value.trim())) return value.split('/').every((part) => Number(part) >= 1 && Number(part) <= 100);
  if (/^\d+\s*(s|sec|seconds)$/i.test(value.trim())) return parseInt(value) > 0 && parseInt(value) <= 3600;
  if (!/^\d+(?:\s*[-–]\s*\d+)?$/.test(value.trim())) return false;
  const [low, high = low] = value.split(/[-–]/).map(Number);
  return low >= 1 && high <= 100 && high >= low;
}

export function validDateStamp(value: string): boolean {
  const date = parseDateStamp(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && isValid(date) && getDateStamp(date) === value;
}

export function buildTrainingPlan(program: BlockProgram, options: ScheduleOptions,
  getDays: (block: number, week: number) => CustomBlockDay[]): TrainingPlan {
  if (!validDateStamp(options.startDate)) throw new Error('Choose a valid start date.');
  if (options.time !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(options.time)) throw new Error('Choose a valid workout time.');
  if (options.durationMinutes !== undefined && (!Number.isFinite(options.durationMinutes) || options.durationMinutes < 15 || options.durationMinutes > 300)) {
    throw new Error('Workout duration must be between 15 and 300 minutes.');
  }
  const start = parseDateStamp(options.startDate);
  const useProgramRestDays = options.useProgramRestDays === true
    && ['powerbuilding', 'powerbuilding-v2'].includes(program.id);
  const weekdays = [...new Set(options.weekdays)];
  if (!weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw new Error('Choose your training days.');
  }
  const offsets = weekdays.map((day) => (day - start.getDay() + 7) % 7).sort((a, b) => a - b);
  const workouts: PlannedWorkout[] = [];
  let weekNumber = 0;
  program.blocks.forEach((block, blockIndex) => block.weeks.forEach((_week, weekIndex) => {
    const trainingDays = getDays(blockIndex, weekIndex).map((day, dayIndex) => ({ day, dayIndex }))
      .filter(({ day }) => day.exercises.length > 0);
    // Relative to the chosen start date: full-body rest after sessions 2 and 5,
    // upper/lower rest after session 6, spaced tests, and the four-day deload.
    const programOffsets: Record<number, number[]> = { 5: [0, 1, 3, 4, 5], 6: [0, 1, 2, 3, 4, 5], 3: [0, 2, 4], 4: [0, 1, 3, 4] };
    const weekOffsets = useProgramRestDays ? programOffsets[trainingDays.length] ?? offsets : offsets;
    if (trainingDays.length > weekOffsets.length) {
      throw new Error(`Week ${weekNumber + 1} has ${trainingDays.length} workouts. Choose at least that many training days.`);
    }
    trainingDays.forEach(({ day, dayIndex }, slot) => workouts.push({
      id: uuid(), date: getDateStamp(addDays(start, weekNumber * 7 + weekOffsets[slot])),
      time: options.time ?? null, durationMinutes: options.durationMinutes ?? null, blockIndex, weekIndex, dayIndex,
      weekNumber: weekNumber + 1, title: day.dayName,
      exercises: structuredClone(day.exercises), skipped: false,
    }));
    weekNumber++;
  }));
  if (!workouts.length) throw new Error('Add at least one workout with exercises before scheduling.');
  if (weekNumber > 52) throw new Error('A program can contain at most 52 weeks.');
  return { id: uuid(), programId: program.id, programName: program.name, startDate: options.startDate,
    createdAt: new Date().toISOString(), archivedAt: null, workouts };
}

export interface PlanRefresh {
  /** The refreshed copy of the plan (the input is never mutated). */
  plan: TrainingPlan;
  /** Upcoming workouts whose exercises now match the program. */
  updated: PlannedWorkout[];
  /** Upcoming workouts left alone because their week is customized. */
  skippedCustomized: PlannedWorkout[];
  /** Upcoming workouts left alone because the program day no longer lines up. */
  skippedMismatch: PlannedWorkout[];
  /** Workouts added for program days the plan never had (e.g. new weeks). */
  appended: PlannedWorkout[];
  /** Program days the plan is missing that could not be given a date. */
  unplaced: { title: string; weekNumber: number; reason: string }[];
  /** Why missing days could not be added at all, when that happened. */
  appendBlocked: string | null;
}

/** JSON with sorted keys: Firestore does not preserve object key order. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, inner) => (inner && typeof inner === 'object' && !Array.isArray(inner)
    ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)))
    : inner));
}

/**
 * The training-day offsets (days after the start of each plan week) the plan
 * was scheduled with. Not stored, so recovered from the workouts: for each
 * slot, the most common offset across weeks, so a few rescheduled sessions
 * don't skew it.
 */
function inferPlanOffsets(plan: TrainingPlan): number[] | null {
  const start = parseDateStamp(plan.startDate);
  const byWeek = new Map<number, number[]>();
  for (const workout of plan.workouts) {
    const offset = differenceInCalendarDays(parseDateStamp(workout.date), start) - (workout.weekNumber - 1) * 7;
    if (offset < 0 || offset > 6) continue;
    byWeek.set(workout.weekNumber, [...(byWeek.get(workout.weekNumber) ?? []), offset]);
  }
  const weeks = [...byWeek.values()].map((offsets) => [...new Set(offsets)].sort((a, b) => a - b));
  const slots = Math.max(0, ...weeks.map((offsets) => offsets.length));
  const result: number[] = [];
  for (let slot = 0; slot < slots; slot++) {
    const counts = new Map<number, number>();
    weeks.forEach((offsets) => { if (offsets.length > slot) counts.set(offsets[slot], (counts.get(offsets[slot]) ?? 0) + 1); });
    const [mode] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    if (result.length && mode <= result[result.length - 1]) return null;
    result.push(mode);
  }
  return result.length ? result : null;
}

/**
 * Bring an active plan's UPCOMING workouts in line with the current program
 * (e.g. corrected notes or values) and add workouts for program days the plan
 * never had. Never touches: past workouts, completed or in-progress workouts,
 * customized weeks, or a workout whose program week or day no longer lines up
 * (different week number or day name, e.g. after a week was deleted from a
 * custom program). Ids, dates, times, titles and skip flags of existing
 * workouts are kept, so completion links, the calendar and Siri stay stable.
 * Added workouts use the plan's training days; one that would land on a day
 * already taken moves to the next free training day of that week, and anything
 * that cannot be placed is reported in `unplaced`, never silently dropped.
 */
export function refreshPlanFromProgram(
  plan: TrainingPlan,
  program: BlockProgram,
  getDays: (block: number, week: number) => CustomBlockDay[],
  isCustomized: (block: number, week: number) => boolean,
  sessions: WorkoutSession[],
  activeWorkoutId: string | null,
  today: string,
): PlanRefresh {
  const updated: PlannedWorkout[] = [];
  const skippedCustomized: PlannedWorkout[] = [];
  const skippedMismatch: PlannedWorkout[] = [];
  // Plans number weeks sequentially across blocks, empty weeks included (see buildTrainingPlan).
  const weekNumbers = new Map<string, number>();
  program.blocks.forEach((block, blockIndex) => block.weeks.forEach((_week, weekIndex) => {
    weekNumbers.set(`${blockIndex}-${weekIndex}`, weekNumbers.size + 1);
  }));
  const workouts = plan.workouts.map((workout) => {
    if (workout.date < today || workout.id === activeWorkoutId || completedScheduledSession(sessions, workout.id)) return workout;
    if (isCustomized(workout.blockIndex, workout.weekIndex)) { skippedCustomized.push(workout); return workout; }
    const day = getDays(workout.blockIndex, workout.weekIndex)[workout.dayIndex];
    if (!day || weekNumbers.get(`${workout.blockIndex}-${workout.weekIndex}`) !== workout.weekNumber
      || day.dayName !== workout.title || !day.exercises.length) { skippedMismatch.push(workout); return workout; }
    if (stableJson(day.exercises) === stableJson(workout.exercises)) return workout;
    const next = { ...workout, exercises: structuredClone(day.exercises) };
    updated.push(next);
    return next;
  });

  // Program days with exercises that the plan has no workout for.
  const planned = new Set(plan.workouts.map((workout) => `${workout.blockIndex}-${workout.weekIndex}-${workout.dayIndex}`));
  const hasMissing = program.blocks.some((block, blockIndex) => block.weeks.some((_week, weekIndex) =>
    getDays(blockIndex, weekIndex).some((day, dayIndex) => day.exercises.length > 0 && !planned.has(`${blockIndex}-${weekIndex}-${dayIndex}`))));
  const appended: PlannedWorkout[] = [];
  const unplaced: PlanRefresh['unplaced'] = [];
  let appendBlocked: string | null = null;
  if (hasMissing) {
    const offsets = inferPlanOffsets(plan);
    if (!offsets) {
      appendBlocked = 'Your training days could not be worked out from this plan, so no workouts were added.';
    } else {
      const start = parseDateStamp(plan.startDate);
      let rebuilt: TrainingPlan | null = null;
      try {
        rebuilt = buildTrainingPlan(program, { startDate: plan.startDate, weekdays: offsets.map((offset) => (start.getDay() + offset) % 7) }, getDays);
      } catch (error) {
        appendBlocked = (error as Error).message;
      }
      const taken = new Set(workouts.filter((workout) => !workout.skipped).map((workout) => workout.date));
      for (const workout of rebuilt?.workouts ?? []) {
        if (planned.has(`${workout.blockIndex}-${workout.weekIndex}-${workout.dayIndex}`)) continue;
        // Its own slot first, then the week's other training days (later ones first).
        const weekStart = (workout.weekNumber - 1) * 7;
        const slots = offsets.map((offset) => getDateStamp(addDays(start, weekStart + offset)));
        const at = slots.indexOf(workout.date);
        const date = [workout.date, ...slots.slice(at + 1), ...slots.slice(0, Math.max(at, 0)).reverse()]
          .find((candidate) => !taken.has(candidate));
        if (!date) {
          unplaced.push({ title: workout.title, weekNumber: workout.weekNumber, reason: `every training day of week ${workout.weekNumber} is already taken` });
          continue;
        }
        taken.add(date);
        appended.push({ ...workout, date, time: null, durationMinutes: null });
      }
    }
  }

  const changed = updated.length > 0 || appended.length > 0 || plan.programName !== program.name;
  return {
    plan: changed ? { ...plan, programName: program.name, workouts: [...workouts, ...appended] } : plan,
    updated, skippedCustomized, skippedMismatch, appended, unplaced, appendBlocked,
  };
}

export function completedScheduledSession(sessions: WorkoutSession[], workoutId: string) {
  return sessions.find((session) => session.completed && session.origin?.workoutId === workoutId &&
    session.exercises.some((exercise) => exercise.sets.some((set) => set.completed)));
}

export function plannedWorkoutStatus(workout: PlannedWorkout, sessions: WorkoutSession[], today: string) {
  if (completedScheduledSession(sessions, workout.id)) return 'completed';
  if (workout.skipped) return 'skipped';
  return workout.date < today ? 'missed' : 'planned';
}

/** Only an unambiguous occurrence named Workout can supply a day's slot. */
export function iphoneWorkoutSlot(date: string, events: CalendarEvent[]) {
  const candidates = events.filter((event) => event.calendarId === 'temple-iphone' && !event.isDeleted &&
    event.title.trim().toLowerCase() === 'workout' && getDateStamp(new Date(event.startDate)) === date);
  return candidates.length === 1 ? candidates[0] : undefined;
}

export function trainingCalendarEvents(plans: TrainingPlan[], sessions: WorkoutSession[], imported: CalendarEvent[] = []): CalendarEvent[] {
  return plans.flatMap((plan) => plan.workouts.flatMap((workout) => {
    const completed = completedScheduledSession(sessions, workout.id);
    if (workout.skipped || (plan.archivedAt && workout.date >= getDateStamp(parseISO(plan.archivedAt)) && !completed)) return [];
    const sameDay = plans.filter((p) => !p.archivedAt).flatMap((p) => p.workouts).filter((w) => !w.skipped && w.date === workout.date);
    const slot = !plan.archivedAt && sameDay.length === 1 ? iphoneWorkoutSlot(workout.date, imported) : undefined;
    const timed = !!workout.time && !!workout.durationMinutes;
    const start = slot ? parseISO(slot.startDate) : timed ? parseISO(`${workout.date}T${workout.time}:00`) : parseDateStamp(workout.date);
    if (!isValid(start)) return [];
    return [{
      id: `training-${workout.id}`, calendarId: TRAINING_CALENDAR_ID,
      title: `${completed ? '✓ ' : ''}${workout.title}`, startDate: start.toISOString(),
      endDate: slot ? slot.endDate : timed ? new Date(start.getTime() + workout.durationMinutes! * 60_000).toISOString() : addDays(start, 1).toISOString(),
      isAllDay: slot ? slot.isAllDay : !timed, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...(slot ? { sourceEventId: slot.id } : {}),
      alerts: [], attendees: [], availabilityStatus: 'busy' as const,
      notes: `${plan.programName} · Week ${workout.weekNumber}${completed ? ' · Completed in TheTemple' : ''}${slot ? ' · Time from iPhone Calendar' : !timed ? ' · Time not synced from iPhone yet' : ''}`,
      createdAt: plan.createdAt, updatedAt: plan.createdAt, isDeleted: false,
    }];
  }));
}

export function overlappingEvents(workout: PlannedWorkout, events: CalendarEvent[]) {
  const projected = events.find((event) => event.id === `training-${workout.id}`);
  if (projected?.isAllDay || (!projected && (!workout.time || !workout.durationMinutes))) return [];
  const start = projected ? Date.parse(projected.startDate) : parseISO(`${workout.date}T${workout.time}:00`).getTime();
  const end = projected ? Date.parse(projected.endDate) : start + workout.durationMinutes! * 60_000;
  return events.filter((event) => !event.isDeleted && !event.isAllDay && event.availabilityStatus !== 'free' &&
    event.id !== `training-${workout.id}` && event.id !== projected?.sourceEventId && parseISO(event.startDate).getTime() < end && parseISO(event.endDate).getTime() > start);
}

export function currentPlanWeek(plan: TrainingPlan, today: string) {
  return Math.max(1, Math.floor(differenceInCalendarDays(parseDateStamp(today), parseDateStamp(plan.startDate)) / 7) + 1);
}

/** Past targets reflect training actually logged; today/future include the plan. */
export function trainingDates(plans: TrainingPlan[], sessions: WorkoutSession[], today: string): Set<string> {
  return new Set([
    // Cardio never makes a day a (lifting) training day for nutrition targets.
    ...sessions.filter((session) => session.completed && session.kind !== 'cardio').map((session) => session.date),
    ...plans.filter((plan) => !plan.archivedAt).flatMap((plan) => plan.workouts
      .filter((workout) => !workout.skipped && workout.date >= today && !completedScheduledSession(sessions, workout.id))
      .map((workout) => workout.date)),
  ]);
}

export function parseRestSeconds(rest: string): number {
  const value = Number(rest.match(/\d+(?:\.\d+)?/)?.[0]);
  if (!Number.isFinite(value) || value <= 0) return 90;
  return Math.min(1800, Math.round(value * (/sec|\bs\b/i.test(rest) ? 1 : 60)));
}
