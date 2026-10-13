/** Local-only contract smoke test. Never reads .env or production credentials. */
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc, writeBatch, deleteDoc, terminate } from 'firebase/firestore';

const projectId = 'demo-temple-integration';
const origin = `http://127.0.0.1:5002/${projectId}/us-central1/`;
const app = initializeApp({ apiKey: 'demo-key', projectId }, `integration-${Date.now()}`);
const auth = getAuth(app), db = getFirestore(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9098', { disableWarnings: true });
connectFirestoreEmulator(db, '127.0.0.1', 8085);
const results = [];
const evidence = {};
const check = async (name, run) => { await run(); results.push(name); console.log(`PASS ${name}`); };
const stamp = date => {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return ['year', 'month', 'day'].map(key => parts.find(p => p.type === key).value).join('-');
};
const today = stamp(new Date());
const hash = token => createHash('sha256').update(token).digest('hex');
const keys = { siri: randomBytes(16).toString('hex').match(/.{8}/g).join('-'), feed: randomBytes(32).toString('hex'), import: randomBytes(32).toString('hex') };
const request = async (endpoint, token, body, method = body ? 'POST' : 'GET') => {
  const header = endpoint.startsWith('siri') ? 'X-Siri-Token' : 'X-Calendar-Token';
  const response = await fetch(origin + endpoint, { method, headers: { ...(token ? { [header]: token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: response.status, data, headers: response.headers };
};

try {
  const email = `local-integration-${Date.now()}@thetemple.test`, password = randomBytes(18).toString('base64url');
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  const ref = name => doc(db, 'users', user.uid, 'data', name);
  const createdAt = new Date().toISOString();
  const planned = { id: 'local-leg-day', title: 'Leg Day', date: today, time: null, durationMinutes: null, weekNumber: 1, skipped: false, exercises: [{ id: 'squat', exerciseName: 'Barbell Squat', sets: 2, reps: '5', rir: '2', rest: '3 min', notes: '', substitution1: '', substitution2: '' }] };
  const workout = {
    user: { id: user.uid, name: 'Local QA Athlete', height: 180, weight: 84, age: 30, gender: 'male', trainingGoal: 'strength', experienceLevel: 'advanced', equipment: 'full_gym', unitSystem: 'metric', onboardingCompleted: true, createdAt, updatedAt: createdAt },
    trainingPlans: [{ id: 'local-plan', programId: 'local-program', programName: 'Local Strength Cycle', startDate: today, createdAt, archivedAt: null, workouts: [planned] }],
    workoutSessions: [], currentSession: null,
  };
  const batch = writeBatch(db);
  batch.set(ref('workout'), workout);
  batch.set(ref('diet'), { dietSettings: { goals: { dailyCalories: 2500, dailyProtein: 180, dailyCarbs: 280, dailyFat: 80, trainingDayCalorieAdjustment: 300, trainingDayProteinAdjustment: 20 } }, foodLog: [{ id: 'qa-food', date: today, name: 'QA meal', macros: { calories: 500, protein: 40, carbs: 50, fat: 15 }, servings: 1, mealType: 'lunch' }] });
  batch.set(ref('siriConfig'), { token: keys.siri, timezone: 'Europe/Istanbul', createdAt });
  batch.set(doc(db, 'siriTokens', keys.siri), { userId: user.uid, createdAt });
  batch.set(ref('calendarConnection'), { feedToken: keys.feed, importToken: keys.import, timezone: 'Europe/Istanbul', createdAt });
  for (const scope of ['feed', 'import']) batch.set(doc(db, 'calendarTokens', hash(keys[scope])), { userId: user.uid, scope, createdAt });
  await check('Authenticated dummy account creates only its own connection documents under real rules', () => batch.commit());

  await check('Calendar service check succeeds without creating an import snapshot', async () => {
    const response = await request('appleCalendarImport', keys.import);
    assert.equal(response.status, 200); assert.equal(response.data.syncedAt, null);
    assert.equal((await getDoc(ref('calendarImport'))).exists(), false);
  });
  await check('Missing and wrong-scope keys are rejected', async () => {
    assert.equal((await request('siriWorkout')).status, 401);
    assert.equal((await request('appleCalendarImport', keys.feed, {})).status, 401);
    assert.equal((await request('appleCalendarImport', keys.siri, {})).status, 401);
  });
  await check('Dated workout responds before importing without inventing an Apple time', async () => {
    const response = await request('siriWorkout', keys.siri);
    assert.equal(response.status, 200); assert.equal(response.data.status, 'planned');
    assert.match(response.data.text, /Leg Day, week 1/); assert.doesNotMatch(response.data.text, /at 20:00/);
  });
  const windowStart = `${today}T00:00:00+03:00`;
  const windowEnd = new Date(Date.parse(windowStart) + 7 * 86400000).toISOString();
  const payload = { windowStart, windowEnd, events: [
    { title: 'Workout', calendarName: 'Gym', startDate: `${today}T20:00:00+03:00`, endDate: `${today}T21:00:00+03:00`, isAllDay: false },
    { title: 'QA Appointment', calendarName: 'Personal', startDate: `${today}T15:00:00+03:00`, endDate: `${today}T15:30:00+03:00`, isAllDay: false },
  ], remindersDate: today, reminders: [
    { title: 'Pack gym shoes', listName: 'Personal', dueDate: `${today}T18:00:00+03:00`, completed: false },
    { title: 'Completed reminder', listName: 'Work', dueDate: `${today}T10:00:00+03:00`, completed: true },
  ] };
  await check('Calendar and all-list reminders import atomically; supplied foreign userId is ignored', async () => {
    const response = await request('appleCalendarImport', keys.import, { ...payload, userId: 'someone-else' });
    assert.equal(response.status, 200); assert.equal(response.data.count, 2);
    const snapshot = (await getDoc(ref('calendarImport'))).data();
    assert.equal(snapshot.events.filter(e => !e.isDeleted).length, 2);
    assert.equal(snapshot.reminders.length, 2); assert.equal(snapshot.remindersDate, today);
  });
  await check('Siri uses Apple time, appointments, due-today outstanding reminders and training nutrition targets', async () => {
    const response = await request('siriDailyBriefing', keys.siri);
    assert.equal(response.status, 200);
    for (const text of ['at 20:00', 'QA Appointment', 'Pack gym shoes', '500 of 2800 calories, 40 of 200']) assert.ok(response.data.text.includes(text));
    assert.doesNotMatch(response.data.text, /Completed reminder/);
    evidence.plannedBriefing = response.data.text;
    assert.match((await request('siriWorkout', keys.siri)).data.text, /at 20:00/);
    assert.match((await request('siriNutrition', keys.siri)).data.text, /2300 calories and 160 grams/);
    assert.match((await request('siriSchedule', keys.siri)).data.text, /QA Appointment/);
  });
  await check('Repeat uploads are rate-limited and invalid input preserves the good snapshot', async () => {
    assert.equal((await request('appleCalendarImport', keys.import, payload)).status, 429);
    const before = (await getDoc(ref('calendarImport'))).data();
    assert.equal((await request('appleCalendarImport', keys.import, { ...payload, events: 'invalid' })).status, 400);
    assert.equal((await request('appleCalendarImport', keys.import, { ...payload, events: [], windowStart: new Date(Date.now() + 60000).toISOString() })).status, 400);
    assert.deepEqual((await getDoc(ref('calendarImport'))).data(), before);
  });
  const session = { id: 'local-session', date: today, name: 'Leg Day', completed: true, startTime: createdAt, endTime: createdAt, duration: 30, origin: { workoutId: planned.id, planId: 'local-plan' }, exercises: [{ id: 'local-squat', exercise: { id: 'squat', name: 'Barbell Squat', primaryMuscle: 'quads', equipment: 'barbell' }, sets: [{ id: 's1', weight: 100, reps: 5, rir: 2, completed: true }, { id: 's2', weight: 102.5, reps: 5, rir: 1, completed: true }, { id: 's3', weight: 105, reps: 8, completed: false }] }] };
  await setDoc(ref('workout'), { ...workout, workoutSessions: [session] });
  await check('Completion immediately changes Siri for the scheduled occurrence', async () => {
    const response = await request('siriWorkout', keys.siri);
    assert.equal(response.data.status, 'completed'); assert.match(response.data.text, /completed Leg Day/);
    evidence.completedBriefing = response.data.text;
  });
  // Wait out the actual endpoint limit; never forge a successful import timestamp.
  const imported = (await getDoc(ref('calendarImport'))).data();
  const remaining = Math.max(0, 31000 - (Date.now() - Date.parse(imported.syncedAt)));
  if (remaining) { console.log('Waiting for the actual 30-second import limit before checking writeback.'); await new Promise(resolve => setTimeout(resolve, remaining)); }
  await check('Completed lift writeback matches one occurrence and excludes unfinished sets', async () => {
    const response = await request('appleCalendarImport', keys.import, payload);
    assert.equal(response.status, 200); assert.equal(response.data.workoutUpdates.length, 1);
    const update = response.data.workoutUpdates[0];
    assert.equal(update.title, 'Workout'); assert.equal(update.calendarName, 'Gym');
    assert.match(update.notesBlock, /Barbell Squat: 2 × 5\n/); assert.doesNotMatch(update.notesBlock, /3 ×|3 sets/);
    const regex = /\[TheTemple workout log\][\s\S]*?\[\/TheTemple workout log\]/g;
    const apply = notes => `${notes.replace(regex, '').trim()}\n${update.notesBlock}`;
    const first = apply('Bring water.');
    assert.equal(apply(first), first); assert.match(first, /^Bring water\./);
    evidence.notesBlock = update.notesBlock;
  });
  await check('Date-only plans never create duplicate subscription events', async () => {
    const response = await fetch(origin + 'appleCalendarFeed?token=' + keys.feed);
    assert.equal(response.status, 200); assert.doesNotMatch(await response.text(), /BEGIN:VEVENT/);
  });
  await check('Cross-owner reads are denied by Firestore rules', async () => {
    await assert.rejects(getDoc(doc(db, 'users', 'someone-else', 'data', 'workout')), error => error.code === 'permission-denied');
  });
  await check('Revoked keys stop working immediately without relying on a cold function', async () => {
    await deleteDoc(ref('siriConfig')); await deleteDoc(ref('calendarConnection'));
    assert.equal((await request('siriWorkout', keys.siri)).status, 401);
    assert.equal((await request('appleCalendarImport', keys.import)).status, 401);
  });
  // Restore this isolated user's setup for a subsequent browser check.
  await setDoc(ref('siriConfig'), { token: keys.siri, timezone: 'Europe/Istanbul', createdAt });
  await setDoc(ref('calendarConnection'), { feedToken: keys.feed, importToken: keys.import, timezone: 'Europe/Istanbul', createdAt });
  await mkdir('output/playwright', { recursive: true });
  await writeFile('output/playwright/local-integration-account.local.json', JSON.stringify({ email, password }));
  await writeFile('output/playwright/local-integration-results.json', JSON.stringify({ projectId, checkedAt: new Date().toISOString(), passed: results.length, results, evidence, limitations: ['Local emulators only; no deployed Cloud Functions or iPhone Shortcuts exercised.', 'Notes replacement tested as text; Apple occurrence editing still requires a physical iPhone test.'] }, null, 2));
  console.log(`Verified ${results.length} local integration checks. Credentials saved in ignored output/playwright/local-integration-account.local.json.`);
} catch (error) {
  console.error(error.message); process.exitCode = 1;
} finally {
  await terminate(db); await deleteApp(app);
}
