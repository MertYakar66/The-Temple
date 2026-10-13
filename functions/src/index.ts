/** Siri and iPhone calendar endpoints. Admin SDK bypasses Firestore rules. */
import { onRequest } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { dateStamp, validTimezone, workoutBriefing } from './assistant';
import { agendaToday } from './agenda';
import type { AgendaEvent } from './agenda';
import type { ImportedReminder } from './calendarImport';
import { freshIphoneSnapshot, nutritionTargets, withIphoneWorkoutTime } from './briefingContext';
import type { WorkoutData } from './assistant';

admin.initializeApp();
const db = admin.firestore();
export { appleCalendarFeed, appleCalendarImport } from './calendarConnection';

// Entry macros are already multiplied by servings in the client.
export function sumMacros(entries: unknown[]) {
  const totals = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  for (const raw of entries) {
    const macros = (raw as { macros?: Record<string, unknown> } | null)?.macros;
    for (const key of Object.keys(totals) as (keyof typeof totals)[]) {
      const value = macros?.[key];
      if (typeof value === 'number' && Number.isFinite(value)) totals[key] += value;
    }
  }
  return totals;
}

function nutritionText(data: admin.firestore.DocumentData, workout: WorkoutData, today: string): string {
  const goals = data.dietSettings?.goals;
  if (!goals) return "You haven't set up nutrition goals yet. Open TheTemple to configure them.";
  const targets = nutritionTargets(goals, workout, today);
  const log = (Array.isArray(data.foodLog) ? data.foodLog : []).filter((e) => e?.date === today);
  if (!log.length) return `You haven't logged food today. Your targets are ${targets.calories} calories and ${targets.protein} grams of protein.`;
  const totals = sumMacros(log);
  return `Nutrition so far: ${Math.round(totals.calories)} of ${targets.calories} calories, ${Math.round(totals.protein)} of ${targets.protein} grams of protein. ${Math.max(0, Math.round(targets.calories - totals.calories))} calories and ${Math.max(0, Math.round(targets.protein - totals.protein))} grams of protein remaining.`;
}

function siriEndpoint(kind: 'workout' | 'schedule' | 'nutrition' | 'briefing') {
  return onRequest({ cors: true, maxInstances: 4 }, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (req.method !== 'GET') { res.set('Allow', 'GET').status(405).json({ error: 'Use GET.' }); return; }
    try {
      const token = req.headers['x-siri-token'] ?? req.query.token;
      if (typeof token !== 'string' || !/^[A-Za-z0-9]{8}(?:-[A-Za-z0-9]{8}){3}$/.test(token)) { res.status(401).json({ error: 'Invalid Siri token.' }); return; }
      const index = (await db.doc(`siriTokens/${token}`).get()).data();
      if (!index || typeof index.userId !== 'string') { res.status(401).json({ error: 'Invalid Siri token.' }); return; }
      const uid = index.userId;
      const config = (await db.doc(`users/${uid}/data/siriConfig`).get()).data();
      if (config?.token !== token) { res.status(401).json({ error: 'This Siri token has been revoked.' }); return; }
      const tz = req.query.tz ?? config.timezone;
      if (!validTimezone(tz)) { res.status(400).json({ error: 'Set a valid timezone in Siri setup or supply tz.' }); return; }
      const now = new Date(), today = dateStamp(now, tz);
      const read = async (name: string) => (await db.doc(`users/${uid}/data/${name}`).get()).data() ?? {};
      if (kind === 'nutrition') {
        const [diet, workout] = await Promise.all([read('diet'), read('workout')]);
        res.json({ text: nutritionText(diet, workout, today) }); return;
      }
      const [calendar, imported, connection, workout, diet] = await Promise.all([
        kind === 'workout' ? Promise.resolve({}) : read('calendar'), read('calendarImport'), read('calendarConnection'), read('workout'), kind === 'briefing' ? read('diet') : Promise.resolve({}),
      ]);
      const stale = connection.importToken && !freshIphoneSnapshot(imported, now);
      const warning = stale ? ' Your iPhone appointments need refreshing. Run Sync Temple Calendar on your iPhone.' : '';
      const briefing = workoutBriefing(connection.importToken ? withIphoneWorkoutTime(workout, imported, tz, now) : workout, tz, now);
      if (kind === 'workout') { res.json({ ...briefing, text: briefing.text + warning }); return; }
      const external = connection.importToken && Array.isArray(imported.events) ? imported.events as AgendaEvent[] : [];
      const events = agendaToday(calendar, external, tz, now);
      const schedule = events.length ? `You have ${events.length} appointment${events.length === 1 ? '' : 's'} today. ${events.map((e) => `${e.isAllDay ? 'All day' : new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(e.startDate))}: ${e.title}.`).join(' ')}` : 'No appointments are in your calendar for today.';
      const reminders = connection.importToken && imported.remindersDate === today && Array.isArray(imported.reminders) ? (imported.reminders as ImportedReminder[]).filter((r) => !r.completed) : null;
      const remindersText = !connection.importToken ? '' : reminders === null ? ' Today’s Apple Reminders have not been synced.' : reminders.length ? ` ${reminders.length} reminder${reminders.length === 1 ? '' : 's'} due today: ${reminders.map((r) => r.title).join('; ')}.` : ' No outstanding reminders due today in the last sync.';
      res.json({ text: `${briefing.text} ${schedule}${warning}${remindersText}${kind === 'briefing' ? ` ${nutritionText(diet, workout, today)}` : ''}`, date: today, url: briefing.url });
    } catch { res.status(503).json({ error: 'TheTemple is temporarily unavailable. Please try again.' }); }
  });
}

export const siriWorkout = siriEndpoint('workout');
export const siriSchedule = siriEndpoint('schedule');
export const siriNutrition = siriEndpoint('nutrition');
export const siriDailyBriefing = siriEndpoint('briefing');
