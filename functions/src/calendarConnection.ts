import { onRequest } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { createHash } from 'node:crypto';
import { validTimezone, workoutCalendar } from './assistant';
import { parseCalendarImport } from './calendarImport';
import type { ImportedEvent } from './calendarImport';
import { workoutWritebacks } from './workoutWriteback';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
async function connection(token: unknown, scope: 'feed' | 'import') {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const db = admin.firestore();
  const index = (await db.doc(`calendarTokens/${digest(token)}`).get()).data();
  if (!index || index.scope !== scope || typeof index.userId !== 'string') return null;
  const config = (await db.doc(`users/${index.userId}/data/calendarConnection`).get()).data();
  if (!config || config[`${scope}Token`] !== token || !validTimezone(config.timezone)) return null;
  return { uid: index.userId, timezone: config.timezone, token };
}

export const appleCalendarFeed = onRequest({ cors: true, maxInstances: 4 }, async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.set('Referrer-Policy', 'no-referrer');
  if (req.method !== 'GET') { res.set('Allow', 'GET').status(405).send('Use GET.'); return; }
  try {
    const auth = await connection(req.query.token, 'feed');
    if (!auth) { res.status(401).send('Calendar link is invalid or has been disconnected.'); return; }
    const workout = (await admin.firestore().doc(`users/${auth.uid}/data/workout`).get()).data() ?? {};
    res.set('Content-Type', 'text/calendar; charset=utf-8');
    res.set('Content-Disposition', 'inline; filename="temple-workouts.ics"');
    res.status(200).send(workoutCalendar(workout, auth.timezone));
  } catch {
    // No tokens, URLs, appointment titles or request bodies in logs.
    res.status(503).send('Calendar is temporarily unavailable. Check workout dates and the connection timezone in TheTemple.');
  }
});

export const appleCalendarImport = onRequest({ cors: true, maxInstances: 4 }, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) { res.set('Allow', 'GET, POST').status(405).json({ error: 'Use GET to check the connection or POST to sync.' }); return; }
  if (req.method === 'POST' && !req.is('application/json')) { res.status(415).json({ error: 'Use application/json.' }); return; }
  if (req.method === 'POST' && req.rawBody.length > 512000) { res.status(413).json({ error: 'Calendar snapshot is too large.' }); return; }
  try {
    const auth = await connection(req.headers['x-calendar-token'], 'import');
    if (!auth) { res.status(401).json({ error: 'Invalid calendar import token.' }); return; }
    // A connection check must never replace an existing calendar snapshot.
    if (req.method === 'GET') {
      const snapshot = (await admin.firestore().doc(`users/${auth.uid}/data/calendarImport`).get()).data();
      res.json({ text: 'The calendar service accepted your key. Run Sync Temple Calendar on your iPhone to send appointments and reminders.', version: 1, timezone: auth.timezone, syncedAt: snapshot?.syncedAt ?? null, remindersDate: snapshot?.remindersDate ?? null });
      return;
    }
    let validated;
    try { validated = parseCalendarImport(req.body, auth.timezone); }
    catch (error) { res.status(400).json({ error: (error as Error).message }); return; }
    const db = admin.firestore();
    const configRef = db.doc(`users/${auth.uid}/data/calendarConnection`);
    const importRef = db.doc(`users/${auth.uid}/data/calendarImport`);
    const result = await db.runTransaction(async (tx) => {
      const config = (await tx.get(configRef)).data();
      const previous = (await tx.get(importRef)).data();
      const workout = (await tx.get(db.doc(`users/${auth.uid}/data/workout`))).data() ?? {};
      // Check revocation inside the write transaction, too.
      if (config?.importToken !== auth.token) return 'revoked';
      if (previous?.syncedAt && Date.now() - Date.parse(previous.syncedAt) < 30000) return 'limited';
      const snapshot = parseCalendarImport(req.body, auth.timezone, (previous?.events ?? []) as ImportedEvent[]);
      tx.set(importRef, snapshot);
      return { updates: workoutWritebacks(workout, snapshot.events, auth.timezone) };
    });
    if (result === 'revoked') { res.status(401).json({ error: 'Calendar connection was disconnected.' }); return; }
    if (result === 'limited') { res.set('Retry-After', '30').status(429).json({ error: 'Wait 30 seconds before syncing again.' }); return; }
    res.json({ text: `Synced ${validated.events.length} calendar events${validated.reminders ? ` and ${validated.reminders.length} reminders` : ''} to TheTemple.`, count: validated.events.length, workoutUpdates: result.updates });
  } catch { res.status(503).json({ error: 'Calendar sync failed. Your last successful snapshot was kept.' }); }
});
