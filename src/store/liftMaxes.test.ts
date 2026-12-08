import { beforeEach, expect, it } from 'vitest';
import { useStore } from './useStore';

beforeEach(() => useStore.getState().resetStore());

it('syncs manual maxes and clears without undefined or changing logged PRs', () => {
  useStore.getState().recordLiftMax('squat', 140);
  useStore.getState().recordLiftMax('squat', null);
  const data = useStore.getState().getCloudSyncData();
  expect(JSON.stringify(data)).toContain('"weightKg":null');
  expect(useStore.getState().personalRecords).toEqual([]);
  useStore.getState().resetStore();
  expect(useStore.getState().liftMaxes).toEqual([]);
  useStore.getState().loadFromCloud(data);
  expect(useStore.getState().liftMaxes.map((item) => item.weightKg)).toEqual([140, null]);
  useStore.getState().loadFromCloud({});
  expect(useStore.getState().liftMaxes).toEqual([]);
});

it('migrates old saved state without inventing maxes and rejects invalid inputs', () => {
  const migrate = useStore.persist.getOptions().migrate!;
  expect(migrate({ workoutSessions: [] }, 6)).toMatchObject({ liftMaxes: [], workoutSessions: [] });
  for (const invalid of [0, -10, NaN, Infinity]) expect(() => useStore.getState().recordLiftMax('squat', invalid)).toThrow();
});
