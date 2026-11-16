import type { LiftMaxEntry, MainLift, UnitSystem } from '../types';
import { kgToDisplay } from './weight';

export const MAIN_LIFTS: { id: MainLift; name: string }[] = [
  { id: 'bench', name: 'Bench Press' },
  { id: 'squat', name: 'Squat' },
  { id: 'deadlift', name: 'Deadlift' },
  { id: 'ohp', name: 'OHP' },
];

// Deliberate mappings only: a similar name is not evidence of the same 1RM.
// Paused lifts and the OHP/push-press combination use the program's main-lift base.
const bases: Record<string, MainLift> = {
  'back squat': 'squat', 'squat': 'squat', 'low-bar back squat': 'squat', 'squat walk-out': 'squat',
  'barbell bench press': 'bench', 'bench press': 'bench', 'pause barbell bench press': 'bench',
  'deadlift': 'deadlift', 'pause deadlift': 'deadlift',
  'overhead press': 'ohp', 'ohp': 'ohp', 'ohp / push press': 'ohp',
};

export function latestLiftMax(entries: LiftMaxEntry[], lift: MainLift): LiftMaxEntry | null {
  return entries.filter((entry) => entry.lift === lift)
    .reduce<LiftMaxEntry | null>((latest, entry) => !latest || entry.recordedAt >= latest.recordedAt ? entry : latest, null);
}

export function parsePercentRange(intensity: string | null): [number, number] | null {
  const match = intensity?.trim().match(/^(\d+(?:\.\d+)?)\s*%?\s*(?:[-–—]\s*(\d+(?:\.\d+)?)\s*)?%\s*1RM$/i);
  if (!match) return null;
  const low = Number(match[1]);
  const high = Number(match[2] ?? match[1]);
  return low > 0 && high >= low && high <= 200 ? [low, high] : null;
}

export function suggestedWeight(name: string, intensity: string | null, entries: LiftMaxEntry[]) {
  const range = parsePercentRange(intensity);
  const lift = bases[name.trim().toLowerCase()];
  if (!range || !lift) return null;
  const max = latestLiftMax(entries, lift);
  return {
    lift, liftName: MAIN_LIFTS.find((item) => item.id === lift)!.name,
    maxKg: max?.weightKg ?? null,
    lowKg: max?.weightKg ? max.weightKg * range[0] / 100 : null,
    highKg: max?.weightKg ? max.weightKg * range[1] / 100 : null,
  };
}

export const displayLoad = (kg: number, units: UnitSystem) =>
  String(Math.round(kgToDisplay(kg, units) * 100) / 100);
