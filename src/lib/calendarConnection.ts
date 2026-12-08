import { doc, getDoc, runTransaction } from 'firebase/firestore';
import { db } from './firebase';

export interface CalendarConnection { feedToken: string; importToken: string; timezone: string; createdAt: string }
export function functionUrl(name: string) {
  const project = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  if (!project) throw new Error('Firebase project is not configured.');
  if (import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
    if (project !== 'demo-temple-integration') throw new Error('Local integration tests require the demo project.');
    return `http://127.0.0.1:5002/${project}/us-central1/${name}`;
  }
  return `https://us-central1-${project}.cloudfunctions.net/${name}`;
}
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
export async function tokenHash(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
export async function loadCalendarConnection(uid: string): Promise<CalendarConnection | null> {
  const snap = await getDoc(doc(db, 'users', uid, 'data', 'calendarConnection'));
  return snap.exists() ? snap.data() as CalendarConnection : null;
}
/** One transaction prevents concurrent tabs leaving valid orphaned credentials. */
export async function saveCalendarConnection(uid: string, timezone: string): Promise<CalendarConnection> {
  new Intl.DateTimeFormat('en', { timeZone: timezone }).format();
  const config = { feedToken: token(), importToken: token(), timezone, createdAt: new Date().toISOString() };
  const hashes = await Promise.all([tokenHash(config.feedToken), tokenHash(config.importToken)]);
  const ref = doc(db, 'users', uid, 'data', 'calendarConnection');
  await runTransaction(db, async (tx) => {
    const old = (await tx.get(ref)).data() as CalendarConnection | undefined;
    const oldRefs = old ? await Promise.all([old.feedToken, old.importToken].map(async (value) => doc(db, 'calendarTokens', await tokenHash(value)))) : [];
    const oldIndexes = await Promise.all(oldRefs.map((oldRef) => tx.get(oldRef)));
    oldRefs.forEach((oldRef, i) => { if (oldIndexes[i].exists()) tx.delete(oldRef); });
    tx.set(ref, config);
    hashes.forEach((hash, i) => tx.set(doc(db, 'calendarTokens', hash), { userId: uid, scope: i ? 'import' : 'feed', createdAt: config.createdAt }));
  });
  return config;
}
export async function disconnectCalendar(uid: string): Promise<void> {
  const ref = doc(db, 'users', uid, 'data', 'calendarConnection');
  const importRef = doc(db, 'users', uid, 'data', 'calendarImport');
  await runTransaction(db, async (tx) => {
    const old = (await tx.get(ref)).data() as CalendarConnection | undefined;
    const snapshot = (await tx.get(importRef)).data();
    const oldRefs = old ? await Promise.all([old.feedToken, old.importToken].map(async (value) => doc(db, 'calendarTokens', await tokenHash(value)))) : [];
    const oldIndexes = await Promise.all(oldRefs.map((oldRef) => tx.get(oldRef)));
    oldRefs.forEach((oldRef, i) => { if (oldIndexes[i].exists()) tx.delete(oldRef); });
    tx.delete(ref);
    if (snapshot) tx.set(importRef, { ...snapshot, reminders: null, remindersDate: null, events: (snapshot.events ?? []).map((event: Record<string, unknown>) => ({ ...event, isDeleted: true })) });
  });
}
