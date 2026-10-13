import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Source-of-truth tests for the load/save primitives that AuthContext's
 * sign-in and logout flows depend on.
 *
 * The whole clobber-guard fix (AuthContext bug #1) hinges on a load being able
 * to distinguish "no cloud doc yet" (new user → null) from "the read FAILED"
 * (transient/offline → throw). Likewise the atomic-logout fix (bug #2) needs a
 * save to REJECT on failure so the flush can be detected as failed. These
 * tests pin both behaviours at the Firestore boundary.
 *
 * `firebase/firestore` and `./firebase` are mocked; the real firestoreSync
 * module is exercised.
 */

const g = vi.hoisted(() => ({
  doc: vi.fn(() => ({})),
  getDoc: vi.fn(),
  setDoc: vi.fn(() => Promise.resolve()),
  deleteDoc: vi.fn(() => Promise.resolve()),
}));

vi.mock('firebase/firestore', () => ({
  doc: g.doc,
  getDoc: g.getDoc,
  setDoc: g.setDoc,
  deleteDoc: g.deleteDoc,
}));

vi.mock('./firebase', () => ({ db: {} }));
vi.mock('./calendarConnection', () => ({ disconnectCalendar: vi.fn(() => Promise.resolve()) }));

import {
  loadWorkoutData,
  loadDietData,
  loadCalendarData,
  saveWorkoutData,
  saveDietData,
  saveCalendarData,
  debouncedSaveWorkoutData,
  debouncedSaveDietData,
  debouncedSaveCalendarData,
  cancelPendingSyncs,
  deleteUserCloudData,
} from './firestoreSync';

beforeEach(() => { localStorage.clear(); cancelPendingSyncs(); });
afterEach(() => { cancelPendingSyncs(); vi.useRealTimers(); });

describe('firestoreSync — loads distinguish no-doc from read error', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    g.setDoc.mockResolvedValue(undefined);
  });

  it('returns null when the doc does not exist (legitimate new user)', async () => {
    g.getDoc.mockResolvedValue({ exists: () => false, data: () => undefined });
    await expect(loadWorkoutData('u')).resolves.toBeNull();
    await expect(loadDietData('u')).resolves.toBeNull();
    await expect(loadCalendarData('u')).resolves.toBeNull();
  });

  it('returns the document data when it exists', async () => {
    g.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ workoutSessions: [1] }) });
    await expect(loadWorkoutData('u')).resolves.toEqual({ workoutSessions: [1] });
  });

  it('THROWS on a transient read error instead of swallowing it to null', async () => {
    g.getDoc.mockRejectedValue(new Error('unavailable'));
    // The bug: current code returns null here, making a failed read
    // indistinguishable from a new user. A failed read must reject.
    await expect(loadWorkoutData('u')).rejects.toThrow('unavailable');
    await expect(loadDietData('u')).rejects.toThrow('unavailable');
    await expect(loadCalendarData('u')).rejects.toThrow('unavailable');
  });
});

describe('pending edits survive reload without crossing account boundaries', () => {
  beforeEach(() => {
    vi.useFakeTimers(); vi.clearAllMocks();
    g.setDoc.mockResolvedValue(undefined);
    g.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ saved: true }) });
  });

  it.each([
    ['workout', debouncedSaveWorkoutData, loadWorkoutData],
    ['diet', debouncedSaveDietData, loadDietData],
    ['calendar', debouncedSaveCalendarData, loadCalendarData],
  ] as const)('replays %s edits lost with an interrupted debounce before loading cloud data', async (_slice, queue, load) => {
    queue('owner', { newest: 'local edit' });
    cancelPendingSyncs(); // page closed before two seconds elapsed
    expect(g.setDoc).not.toHaveBeenCalled();
    await load('owner');
    expect(g.setDoc).toHaveBeenCalledWith(expect.anything(), { newest: 'local edit' }, { merge: true });
    expect(g.setDoc.mock.invocationCallOrder[0]).toBeLessThan(g.getDoc.mock.invocationCallOrder[0]);
    expect(localStorage.length).toBe(0);
  });

  it('never replays one account pending data into another account', async () => {
    debouncedSaveWorkoutData('alice', { private: 'alice data' }); cancelPendingSyncs();
    await loadWorkoutData('bob');
    expect(g.setDoc).not.toHaveBeenCalled();
    await loadWorkoutData('alice');
    expect(g.doc).toHaveBeenCalledWith(expect.anything(), 'users', 'alice', 'data', 'workout');
    expect(g.setDoc).toHaveBeenCalledOnce();
  });

  it('retains a failed replay and blocks cloud hydration until Retry succeeds', async () => {
    debouncedSaveDietData('owner', { newest: 1 }); cancelPendingSyncs();
    g.setDoc.mockRejectedValueOnce(new Error('offline'));
    await expect(loadDietData('owner')).rejects.toThrow('offline');
    expect(g.getDoc).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(1);
    await loadDietData('owner');
    expect(localStorage.length).toBe(0);
  });

  it('bounds a pending offline replay without discarding the local snapshot', async () => {
    let acknowledge!: () => void;
    g.setDoc.mockImplementationOnce(() => new Promise<void>((resolve) => { acknowledge = resolve; }));
    debouncedSaveWorkoutData('offline-owner', { newest: 1 }); cancelPendingSyncs();
    const loading = loadWorkoutData('offline-owner');
    const rejected = expect(loading).rejects.toThrow('Pending changes could not sync');
    await vi.advanceTimersByTimeAsync(10_000);
    await rejected;
    expect(g.getDoc).not.toHaveBeenCalled();
    expect(localStorage.getItem('temple-pending-sync:offline-owner:workout')).toContain('newest');
    acknowledge(); await vi.advanceTimersByTimeAsync(0);
  });

  it('removes only the deleted user pending snapshots and cancels their delayed replay', async () => {
    debouncedSaveWorkoutData('owner', { old: 'deleted data' });
    debouncedSaveDietData('other', { private: 'retained' });
    await deleteUserCloudData('owner');
    await vi.advanceTimersByTimeAsync(2000);
    expect(g.setDoc).not.toHaveBeenCalled();
    expect(localStorage.getItem('temple-pending-sync:owner:workout')).toBeNull();
    expect(localStorage.getItem('temple-pending-sync:other:diet')).toContain('retained');
  });

  it('does not let an old acknowledgement erase a newer edit', async () => {
    let acknowledge!: () => void;
    g.setDoc.mockImplementationOnce(() => new Promise<void>((resolve) => { acknowledge = resolve; }));
    const first = saveCalendarData('owner', { version: 1 });
    await vi.advanceTimersByTimeAsync(0);
    debouncedSaveCalendarData('owner', { version: 2 });
    acknowledge(); await first;
    expect(localStorage.getItem('temple-pending-sync:owner:calendar')).toContain('"version":2');
    await vi.advanceTimersByTimeAsync(2000);
    expect(g.setDoc).toHaveBeenLastCalledWith(expect.anything(), { version: 2 }, { merge: true });
    expect(localStorage.length).toBe(0);
  });
});

describe('firestoreSync — saves propagate write errors (so logout can detect flush failure)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    g.getDoc.mockResolvedValue({ exists: () => false, data: () => undefined });
  });

  it('resolves on a successful write', async () => {
    g.setDoc.mockResolvedValue(undefined);
    await expect(saveWorkoutData('u', { a: 1 })).resolves.toBeUndefined();
  });

  it('REJECTS on a failed write instead of swallowing it', async () => {
    g.setDoc.mockRejectedValue(new Error('permission-denied'));
    await expect(saveWorkoutData('u', {})).rejects.toThrow('permission-denied');
    await expect(saveDietData('u', {})).rejects.toThrow('permission-denied');
    await expect(saveCalendarData('u', {})).rejects.toThrow('permission-denied');
  });
});
