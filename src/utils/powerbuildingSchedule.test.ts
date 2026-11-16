import { expect, it } from 'vitest';
import { powerbuildingV2 } from '../data/powerbuildingV2';
import { buildTrainingPlan, trainingCalendarEvents } from './training';

it('starts week one today, preserves rest days and spaces max tests and deload', () => {
  const plan = buildTrainingPlan(powerbuildingV2, { startDate: '2026-11-16', weekdays: [1, 2, 3, 4, 5, 6], useProgramRestDays: true },
    (b, w) => powerbuildingV2.blocks[b].weeks[w].days);
  const dates = (week: number) => plan.workouts.filter((w) => w.weekNumber === week).map((w) => w.date);
  expect(dates(1)).toEqual(['2026-11-16', '2026-11-17', '2026-11-19', '2026-11-20', '2026-11-21']);
  expect(dates(2)).toEqual(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28']);
  expect(dates(10)).toEqual(['2027-01-18', '2027-01-20', '2027-01-22']);
  expect(dates(11)).toEqual(['2027-01-25', '2027-01-26', '2027-01-28', '2027-01-29']);
  expect(plan.workouts).toHaveLength(56);
  expect(trainingCalendarEvents([plan], [])).toHaveLength(56);
});
