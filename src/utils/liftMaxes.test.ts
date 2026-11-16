import { describe, expect, it } from 'vitest';
import { latestLiftMax, parsePercentRange, suggestedWeight, displayLoad } from './liftMaxes';
import type { LiftMaxEntry } from '../types';
import { powerbuildingV2 } from '../data/powerbuildingV2';

const entries: LiftMaxEntry[] = (['squat', 'deadlift', 'bench', 'ohp'] as const).map((lift, i) => ({
  id: lift, lift, weightKg: [140, 180, 120, 80][i], date: '2026-11-16', recordedAt: '2026-11-16T10:00:00Z',
}));

describe('suggested weights', () => {
  it('calculates ranges and fixed targets from the supplied maxes without changing logged weights', () => {
    expect(suggestedWeight('Back Squat', '75-80% 1RM', entries)).toMatchObject({ maxKg: 140, lowKg: 105, highKg: 112 });
    expect(suggestedWeight('Back Squat', '70% 1RM', entries)?.lowKg).toBe(98);
    expect(suggestedWeight('Overhead Press', '70% 1RM', entries)?.lowKg).toBe(56);
    expect(suggestedWeight('Pause Deadlift', '75% 1RM', entries)?.lowKg).toBe(135);
    expect(suggestedWeight('Pause Barbell Bench Press', '75% 1RM', entries)?.lowKg).toBe(90);
    expect(suggestedWeight('OHP / Push Press', '82.5% 1RM', entries)?.lowKg).toBe(66);
  });
  it('covers every percentage row in the revised block and never guesses accessory loads', () => {
    for (const exercise of powerbuildingV2.blocks.flatMap((b) => b.weeks.flatMap((w) => w.days.flatMap((d) => d.exercises)))) {
      const result = suggestedWeight(exercise.name, exercise.lastSetIntensity, entries);
      if (exercise.lastSetIntensity.includes('%')) expect(result?.lowKg).toBeGreaterThan(0);
      else expect(result).toBeNull();
    }
    expect(suggestedWeight('DB Incline Press', '75% 1RM', entries)).toBeNull();
    expect(suggestedWeight('Smith Machine Rows', null, entries)).toBeNull();
  });
  it('accepts hyphen/en dash and percentages on both bounds, rejects malformed ranges', () => {
    expect(parsePercentRange('75%–80% 1RM')).toEqual([75, 80]);
    expect(parsePercentRange('82.5–87.5% 1RM')).toEqual([82.5, 87.5]);
    for (const bad of ['Failure', '80-70% 1RM', '-75% 1RM', '0% 1RM', 'NaN% 1RM', '75%']) expect(parsePercentRange(bad)).toBeNull();
  });
  it('uses the latest manual record, supports clearing, and converts display units', () => {
    const cleared: LiftMaxEntry = { ...entries[0], id: 'clear', weightKg: null, recordedAt: '2026-11-17T10:00:00Z' };
    expect(latestLiftMax([cleared, ...entries], 'squat')?.weightKg).toBeNull();
    expect(suggestedWeight('Back Squat', '75% 1RM', [cleared, ...entries])?.lowKg).toBeNull();
    expect(suggestedWeight('Back Squat', '75% 1RM', [])?.maxKg).toBeNull();
    expect(Number(displayLoad(100, 'imperial'))).toBeCloseTo(220.46, 2);
  });
});
