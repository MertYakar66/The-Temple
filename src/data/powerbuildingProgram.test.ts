import { describe, it, expect } from 'vitest';
import { powerbuildingProgram } from './powerbuildingProgram';

describe('powerbuildingProgram', () => {
  const weeks = powerbuildingProgram.blocks[0].weeks;

  it('has a stable id and one block of 11 weeks', () => {
    expect(powerbuildingProgram.id).toBe('powerbuilding');
    expect(powerbuildingProgram.blocks).toHaveLength(1);
    expect(weeks).toHaveLength(11);
    expect(weeks.map((w) => w.weekNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('alternates 5-day Full Body (odd) and 6-day Upper/Lower (even) for weeks 1-9', () => {
    for (const w of weeks.slice(0, 9)) {
      expect(w.days.length).toBe(w.weekNumber % 2 === 1 ? 5 : 6);
    }
  });

  it('runs a 3-day max test in week 10 and a 4-day deload in week 11', () => {
    expect(weeks[9].days.map((d) => d.dayName)).toEqual(['Squat Test', 'Bench Test', 'Deadlift Test']);
    expect(weeks[10].days.map((d) => d.dayName)).toEqual(['Lower 1', 'Upper 1', 'Lower 2', 'Upper 2']);
    for (const day of weeks[9].days) {
      expect(day.exercises[0]).toMatchObject({ repRange: 'AMRAP', lastSetIntensity: '90% 1RM', rirS1: '0' });
    }
  });

  it('keeps the week 6 Lower 1 leg curl at RPE 7 (RIR 3)', () => {
    const legCurl = weeks[5].days[0].exercises.find((e) => e.name === 'Leg Curl');
    expect(legCurl?.rirS1).toBe('3');
  });

  it('gives every exercise the required block fields and a coaching note', () => {
    for (const w of weeks) {
      for (const day of w.days) {
        expect(day.dayName).toBeTruthy();
        expect(day.exercises.length).toBeGreaterThan(0);
        for (const e of day.exercises) {
          expect(e.name).toBeTruthy();
          expect(e.sets).toBeGreaterThan(0);
          expect(e.repRange).toBeTruthy();
          expect(typeof e.warmup).toBe('string');
          // PowerBuilding has one RPE per exercise → rirS1 only, rirS2 always N/A.
          expect(e.rirS2).toBe('N/A');
          expect(e.rest).toBeTruthy();
          expect(e.note).toBeTruthy();
          // Firestore rejects undefined, and plans copy these objects to the cloud.
          expect(Object.values(e)).not.toContain(undefined);
        }
      }
    }
  });

  it('stores RPE converted to RIR (10 - RPE) in rirS1, or N/A', () => {
    for (const w of weeks) {
      for (const day of w.days) {
        for (const e of day.exercises) {
          if (e.rirS1 === 'N/A') continue;
          const n = Number(e.rirS1);
          expect(Number.isNaN(n)).toBe(false);
          expect(n).toBeGreaterThanOrEqual(0);
          expect(n).toBeLessThanOrEqual(10);
        }
      }
    }
  });

  it('marks top sets and back-off sets in the notes', () => {
    const [squatTop, squatBackOff] = weeks[0].days[0].exercises;
    expect(squatTop.note).toMatch(/^Top set/);
    expect(squatBackOff.note).toMatch(/^Back-off sets/);
  });
});
