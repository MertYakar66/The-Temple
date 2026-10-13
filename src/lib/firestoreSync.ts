/**
 * firestoreSync — read/write the three per-user data documents.
 *
 * Every write goes through `setDoc(..., { merge: true })`. This means
 * `{ field: undefined }` PRESERVES the prior value silently, while
 * `{ field: null }` clears it. The "null-emit on clear" rule
 * (docs/DATA_POLICY.md §1, §3) exists because of this merge semantics —
 * editor code must emit `null`, not `undefined`, when the user clears
 * an optional field.
 *
 * Error semantics (load-bearing — see docs/sync-model.md):
 *   - `load*Data` returns `null` ONLY when there is no cloud doc yet (a
 *     legitimate new user). A read FAILURE THROWS, so `AuthContext` can tell a
 *     transient/offline error apart from "no doc" and avoid overwriting real
 *     cloud data with empty state.
 *   - `save*Data` PROPAGATES write errors. The debounced background path
 *     logs them (pending snapshots retry on the next change or reload); the explicit
 *     `AuthContext.logout` flush needs the rejection so it can keep the user
 *     signed in rather than clearing localStorage over unsynced edits.
 *
 * Writes are debounced 2 s per store. `AuthContext.logout` calls the
 * non-debounced `save*Data` functions to flush before sign-out — the
 * order matters because Firestore rules require auth.
 */
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from './firebase';

// Debounce timer references
let workoutSyncTimer: ReturnType<typeof setTimeout> | null = null;
let dietSyncTimer: ReturnType<typeof setTimeout> | null = null;
let calendarSyncTimer: ReturnType<typeof setTimeout> | null = null;

const SYNC_DEBOUNCE_MS = 2000;

type SyncData = Record<string, unknown>;
type SyncSlice = 'workout' | 'diet' | 'calendar';

// Store pending snapshots synchronously, scoped to their owner. A refresh must
// not replace a just-edited local store with the older cloud document while the
// debounce timer is still waiting. These are sync metadata, not a new store slice.
const pendingKey = (uid: string, slice: SyncSlice) => `temple-pending-sync:${encodeURIComponent(uid)}:${slice}`;
const writes = new Map<string, Promise<void>>();

function queueSnapshot(uid: string, slice: SyncSlice, data: SyncData): void {
  localStorage.setItem(pendingKey(uid, slice), JSON.stringify(data));
}

function flushSnapshot(uid: string, slice: SyncSlice): Promise<void> {
  const key = pendingKey(uid, slice);
  // Serialize writes so a slower old request cannot finish after a newer one.
  const write = (writes.get(key) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const snapshot = localStorage.getItem(key);
    if (snapshot === null) return;
    await setDoc(doc(db, 'users', uid, 'data', slice), JSON.parse(snapshot) as SyncData, { merge: true });
    // An edit during the request belongs to the next write, not this ack.
    if (localStorage.getItem(key) === snapshot) localStorage.removeItem(key);
  });
  writes.set(key, write);
  void write.finally(() => { if (writes.get(key) === write) writes.delete(key); }).catch(() => {});
  return write;
}

async function loadSlice(uid: string, slice: SyncSlice): Promise<SyncData | null> {
  // Replay only this signed-in owner's unsaved edits before cloud hydration.
  // A failed replay rejects: AuthContext keeps local data and offers Retry.
  // Firestore keeps offline writes pending instead of rejecting them. Bound
  // hydration so a disconnected reload shows Retry rather than an endless spinner.
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Pending changes could not sync. Check your connection and retry.')), 10_000);
    flushSnapshot(uid, slice).then(
      () => { clearTimeout(timer); resolve(); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
  const snap = await getDoc(doc(db, 'users', uid, 'data', slice));
  return snap.exists() ? (snap.data() as SyncData) : null;
}

async function saveSlice(uid: string, slice: SyncSlice, data: SyncData): Promise<void> {
  queueSnapshot(uid, slice, data);
  await flushSnapshot(uid, slice);
}

// ---------- Workout Store ----------

export async function loadWorkoutData(uid: string): Promise<SyncData | null> {
  return loadSlice(uid, 'workout');
}

export async function saveWorkoutData(uid: string, data: SyncData): Promise<void> {
  await saveSlice(uid, 'workout', data);
}

export function debouncedSaveWorkoutData(uid: string, data: SyncData): void {
  queueSnapshot(uid, 'workout', data);
  if (workoutSyncTimer) {
    clearTimeout(workoutSyncTimer);
  }
  workoutSyncTimer = setTimeout(() => {
    flushSnapshot(uid, 'workout').catch((error) => {
      console.error('Failed to save workout data to Firestore:', error);
    });
  }, SYNC_DEBOUNCE_MS);
}

// ---------- Diet Store ----------

export async function loadDietData(uid: string): Promise<SyncData | null> {
  return loadSlice(uid, 'diet');
}

export async function saveDietData(uid: string, data: SyncData): Promise<void> {
  await saveSlice(uid, 'diet', data);
}

export function debouncedSaveDietData(uid: string, data: SyncData): void {
  queueSnapshot(uid, 'diet', data);
  if (dietSyncTimer) {
    clearTimeout(dietSyncTimer);
  }
  dietSyncTimer = setTimeout(() => {
    flushSnapshot(uid, 'diet').catch((error) => {
      console.error('Failed to save diet data to Firestore:', error);
    });
  }, SYNC_DEBOUNCE_MS);
}

// ---------- Calendar Store ----------

export async function loadCalendarData(uid: string): Promise<SyncData | null> {
  return loadSlice(uid, 'calendar');
}

export async function saveCalendarData(uid: string, data: SyncData): Promise<void> {
  await saveSlice(uid, 'calendar', data);
}

export function debouncedSaveCalendarData(uid: string, data: SyncData): void {
  queueSnapshot(uid, 'calendar', data);
  if (calendarSyncTimer) {
    clearTimeout(calendarSyncTimer);
  }
  calendarSyncTimer = setTimeout(() => {
    flushSnapshot(uid, 'calendar').catch((error) => {
      console.error('Failed to save calendar data to Firestore:', error);
    });
  }, SYNC_DEBOUNCE_MS);
}

// ---------- Delete User Data ----------

export async function deleteUserCloudData(uid: string): Promise<void> {
  try {
    cancelPendingSyncs();
    // Finish any already-issued writes before deletion so a late ack cannot
    // recreate documents after the Settings reset or account-deletion action.
    await Promise.allSettled((['workout', 'diet', 'calendar'] as const)
      .map((slice) => writes.get(pendingKey(uid, slice))));
    const workoutRef = doc(db, 'users', uid, 'data', 'workout');
    const dietRef = doc(db, 'users', uid, 'data', 'diet');
    const calendarRef = doc(db, 'users', uid, 'data', 'calendar');
    // Connection/import are separate from debounced calendar writes. Revoke
    // indexes before removing configuration, including the Settings reset path.
    const { disconnectCalendar } = await import('./calendarConnection');
    await disconnectCalendar(uid);
    await Promise.all([deleteDoc(workoutRef), deleteDoc(dietRef), deleteDoc(calendarRef), deleteDoc(doc(db, 'users', uid, 'data', 'calendarImport'))]);
    for (const slice of ['workout', 'diet', 'calendar'] as const) localStorage.removeItem(pendingKey(uid, slice));
  } catch (error) {
    console.error('Failed to delete user cloud data:', error);
    throw error;
  }
}

// ---------- Cleanup ----------

export function cancelPendingSyncs(): void {
  if (workoutSyncTimer) {
    clearTimeout(workoutSyncTimer);
    workoutSyncTimer = null;
  }
  if (dietSyncTimer) {
    clearTimeout(dietSyncTimer);
    dietSyncTimer = null;
  }
  if (calendarSyncTimer) {
    clearTimeout(calendarSyncTimer);
    calendarSyncTimer = null;
  }
}
