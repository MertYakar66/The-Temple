import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
const mock = vi.hoisted(() => {
  const docs = new Map<string, Record<string, unknown>>();
  const doc = (path: string) => ({ path, get: async () => ({ data: () => docs.get(path) }) });
  const tx = { get: async (ref: { path: string }) => ({ data: () => docs.get(ref.path) }), set: vi.fn((ref: { path: string }, value: Record<string, unknown>) => docs.set(ref.path, value)) };
  return { docs, tx, doc };
});
vi.mock('firebase-admin', () => ({ initializeApp: vi.fn(), firestore: () => ({ doc: mock.doc, runTransaction: async (fn: (tx: unknown) => unknown) => fn(mock.tx) }) }));
vi.mock('firebase-functions/v2/https', () => ({ onRequest: (_options: unknown, handler: unknown) => handler }));
import { appleCalendarFeed, appleCalendarImport, siriWorkout, siriNutrition, siriDailyBriefing } from './index';
import type { Request, Response } from 'express';
const feed = 'a'.repeat(64), upload = 'b'.repeat(64), siri = 'abcdefgh-abcdefgh-abcdefgh-abcdefgh';
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
async function request(endpoint: unknown, overrides: Record<string, unknown> = {}) {
  const req = { method: 'GET', query: {}, headers: {}, rawBody: Buffer.from('{}'), is: () => true, ...overrides };
  const res = { code: 200, body: undefined as unknown, headers: {} as Record<string, string>, status(code: number) { this.code = code; return this; }, set(key: string, value: string) { this.headers[key] = value; return this; }, json(body: unknown) { this.body = body; return this; }, send(body: unknown) { this.body = body; return this; } };
  await (endpoint as (req: Request, res: Response) => Promise<void>)(req as unknown as Request, res as unknown as Response);
  return res;
}
beforeEach(() => {
  vi.useRealTimers(); mock.docs.clear(); mock.tx.set.mockClear();
  mock.docs.set(`calendarTokens/${hash(feed)}`, { userId: 'mert', scope: 'feed' });
  mock.docs.set(`calendarTokens/${hash(upload)}`, { userId: 'mert', scope: 'import' });
  mock.docs.set('users/mert/data/calendarConnection', { feedToken: feed, importToken: upload, timezone: 'Europe/Istanbul' });
  mock.docs.set(`siriTokens/${siri}`, { userId: 'mert' });
  mock.docs.set('users/mert/data/siriConfig', { token: siri, timezone: 'Europe/Istanbul' });
});
describe('capability boundaries', () => {
  it('serves authenticated calendar data only for the indexed owner', async () => {
    mock.docs.set('users/other/data/workout', { trainingPlans: [{ workouts: [{ title: 'SECRET' }] }] });
    const res = await request(appleCalendarFeed, { query: { token: feed, userId: 'other' } });
    expect(res.code).toBe(200); expect(res.body).toContain('BEGIN:VCALENDAR'); expect(res.body).not.toContain('SECRET');
    expect(res.headers['Cache-Control']).toBe('private, no-store');
  });
  it('rejects malformed, wrong-scope and revoked subscription keys', async () => {
    for (const token of [undefined, ['a', 'b'], '../data', upload]) expect((await request(appleCalendarFeed, { query: { token } })).code).toBe(401);
    mock.docs.delete('users/mert/data/calendarConnection');
    expect((await request(appleCalendarFeed, { query: { token: feed } })).code).toBe(401);
  });
  it('subscription and Siri keys cannot write appointments', async () => {
    for (const token of [feed, siri]) expect((await request(appleCalendarImport, { method: 'POST', headers: { 'x-calendar-token': token } })).code).toBe(401);
    expect(mock.tx.set).not.toHaveBeenCalled();
  });
  it('enforces methods, JSON and payload bounds', async () => {
    expect((await request(appleCalendarFeed, { method: 'POST' })).code).toBe(405);
    expect((await request(appleCalendarImport, { method: 'DELETE' })).code).toBe(405);
    expect((await request(appleCalendarImport, { method: 'POST', is: () => false })).code).toBe(415);
    expect((await request(appleCalendarImport, { method: 'POST', rawBody: Buffer.alloc(512001) })).code).toBe(413);
  });
  it('checks the import service without writing or needing a JSON body', async () => {
    mock.docs.set('users/mert/data/calendarImport', { syncedAt: '2026-10-05T12:00:00Z', remindersDate: '2026-10-05' });
    const response = await request(appleCalendarImport, { headers: { 'x-calendar-token': upload }, is: () => false });
    expect(response.code).toBe(200);
    expect(response.body).toMatchObject({ timezone: 'Europe/Istanbul', syncedAt: '2026-10-05T12:00:00Z' });
    expect(mock.tx.set).not.toHaveBeenCalled();
    expect((await request(appleCalendarImport)).code).toBe(401);
    expect((await request(appleCalendarImport, { headers: { 'x-calendar-token': feed } })).code).toBe(401);
  });
  it('keeps old snapshots on bad input and limits rapid imports', async () => {
    const now = Date.now();
    const body = { windowStart: new Date(now - 3600000).toISOString(), windowEnd: new Date(now + 86400000).toISOString(), events: [] };
    const req = { method: 'POST', headers: { 'x-calendar-token': upload }, body };
    expect((await request(appleCalendarImport, { ...req, body: { ...body, events: 'wrong' } })).code).toBe(400);
    expect(mock.tx.set).not.toHaveBeenCalled();
    expect((await request(appleCalendarImport, req)).code).toBe(200);
    expect(mock.tx.set.mock.calls[0][0].path).toBe('users/mert/data/calendarImport');
    expect((await request(appleCalendarImport, req)).code).toBe(429);
  });
  it('returns only the authenticated owner’s logged summary and commits reminders atomically', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-05T18:00:00Z'));
    mock.docs.set('users/mert/data/workout', { workoutSessions: [{ date: '2026-10-05', completed: true, name: 'Leg Day', exercises: [{ exercise: { name: 'Squat' }, sets: [{ completed: true, reps: 5 }] }] }] });
    mock.docs.set('users/other/data/workout', { workoutSessions: [{ date: '2026-10-05', completed: true, name: 'OTHER SECRET', exercises: [{ exercise: { name: 'Squat' }, sets: [{ completed: true, reps: 5 }] }] }] });
    const body = { windowStart: '2026-10-05T00:00:00+03:00', windowEnd: '2026-10-06T00:00:00+03:00', userId: 'other', events: [{ title: 'Workout', calendarName: 'Gym', startDate: '2026-10-05T20:00:00+03:00', endDate: '2026-10-05T21:00:00+03:00', isAllDay: false }], remindersDate: '2026-10-05', reminders: [] };
    const res = await request(appleCalendarImport, { method: 'POST', headers: { 'x-calendar-token': upload }, body });
    expect(res.code).toBe(200);
    expect(JSON.stringify(res.body)).toContain('Squat: 1 × 5'); expect(JSON.stringify(res.body)).not.toContain('OTHER SECRET');
    expect(mock.docs.get('users/mert/data/calendarImport')).toMatchObject({ remindersDate: '2026-10-05', reminders: [] });
    vi.useRealTimers();
  });
});
describe('Siri authentication and timezone', () => {
  it('uses imported workout time and training targets in every relevant response', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-05T12:00:00Z'));
    mock.docs.set('users/mert/data/workout', { trainingPlans: [{ id: 'p', programName: 'Strength', workouts: [{ id: 'w', title: 'Leg Day', date: '2026-10-05', time: null, weekNumber: 1, skipped: false }] }] });
    mock.docs.set('users/mert/data/calendarImport', { syncedAt: '2026-10-05T11:00:00Z', windowStart: '2026-10-01T00:00:00Z', windowEnd: '2026-10-08T00:00:00Z', events: [{ title: 'Workout', startDate: '2026-10-05T20:00:00+03:00', endDate: '2026-10-05T21:00:00+03:00', calendarId: 'temple-iphone', isAllDay: false }], remindersDate: '2026-10-05', reminders: [{ title: 'Bring gym shoes', completed: false }, { title: 'Already done', completed: true }] });
    mock.docs.set('users/mert/data/diet', { dietSettings: { goals: { dailyCalories: 2500, dailyProtein: 180, trainingDayCalorieAdjustment: 300, trainingDayProteinAdjustment: 20 } }, foodLog: [{ date: '2026-10-05', macros: { calories: 500, protein: 40 } }] });
    for (const endpoint of [siriWorkout, siriDailyBriefing]) expect(JSON.stringify((await request(endpoint, { headers: { 'x-siri-token': siri } })).body)).toContain('at 20:00');
    const nutrition = await request(siriNutrition, { headers: { 'x-siri-token': siri } });
    expect(JSON.stringify(nutrition.body)).toContain('500 of 2800 calories, 40 of 200');
    const briefing = JSON.stringify((await request(siriDailyBriefing, { headers: { 'x-siri-token': siri } })).body);
    expect(briefing).toContain('Bring gym shoes'); expect(briefing).not.toContain('Already done');
    expect(briefing).toContain('500 of 2800');
  });
  it('uses the stored timezone and supports the legacy token query', async () => {
    expect((await request(siriWorkout, { query: { token: siri } })).code).toBe(200);
    expect((await request(siriWorkout, { headers: { 'x-siri-token': siri } })).code).toBe(200);
  });
  it('rejects malformed/missing timezones instead of silently using UTC', async () => {
    for (const tz of ['wrong', ['UTC', 'Europe/Istanbul']]) expect((await request(siriWorkout, { query: { token: siri, tz } })).code).toBe(400);
    mock.docs.set('users/mert/data/siriConfig', { token: siri });
    expect((await request(siriWorkout, { query: { token: siri } })).code).toBe(400);
  });
  it('revokes immediately without a warm token cache', async () => {
    expect((await request(siriWorkout, { query: { token: siri } })).code).toBe(200);
    mock.docs.delete('users/mert/data/siriConfig');
    expect((await request(siriWorkout, { query: { token: siri } })).code).toBe(401);
  });
});
