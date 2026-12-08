import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SettingsHeader } from '../components/layout/SettingsHeader';
import { useAuth } from '../contexts/AuthContext';
import { useIphoneCalendar } from '../contexts/IphoneCalendarContext';
import { disconnectCalendar, functionUrl, loadCalendarConnection, saveCalendarConnection, type CalendarConnection } from '../lib/calendarConnection';
import { getIntegrationErrorMessage, normalizeIntegrationTimezone } from '../lib/integrationErrors';
import { checkIntegration } from '../lib/integrationRequest';

export function CalendarConnect() {
  const { currentUser } = useAuth();
  const { snapshot, error: snapshotError } = useIphoneCalendar();
  const [config, setConfig] = useState<CalendarConnection | null>(null);
  const [timezone, setTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [verification, setVerification] = useState('');
  useEffect(() => {
    let active = true;
    if (currentUser) loadCalendarConnection(currentUser.uid).then((value) => {
      if (active) { setConfig(value); if (value) setTimezone(value.timezone); }
    }).catch(() => { if (active) { setLoadFailed(true); setError('Could not load your connection. Reload before trying again.'); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [currentUser]);
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setMessage('Copied.'); } catch { setError('Clipboard access failed. Try opening TheTemple in Safari.'); }
  };
  const connect = async () => {
    if (!currentUser) return;
    let validatedTimezone: string;
    try { validatedTimezone = normalizeIntegrationTimezone(timezone); }
    catch (e) { setError((e as Error).message); setMessage(''); return; }
    if (config && !window.confirm('Replace your private keys? Update your iPhone sync Shortcut afterwards. Any older calendar subscription will also need its new key.')) return;
    setBusy(true); setError(''); setMessage(''); setVerification('');
    try { setConfig(await saveCalendarConnection(currentUser.uid, validatedTimezone)); setTimezone(validatedTimezone); setMessage('Private connection created. Set up and run the iPhone Shortcut below.'); }
    catch (e) { setError(getIntegrationErrorMessage(e)); }
    finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!currentUser || !window.confirm('Disconnect iPhone sync? Imported events and reminders will be hidden and both keys revoked. Disable the automation on your iPhone too.')) return;
    setBusy(true); setError('');
    try { await disconnectCalendar(currentUser.uid); setConfig(null); setVerification(''); setMessage('Disconnected. Disable the Shortcut automation on your iPhone.'); }
    catch { setError('Disconnection failed. Your connection may still be active; try again.'); }
    finally { setBusy(false); }
  };
  const testConnection = async () => {
    if (!config) return;
    setBusy(true); setError(''); setVerification('');
    try {
      const result = await checkIntegration(functionUrl('appleCalendarImport'), 'X-Calendar-Token', config.importToken);
      setVerification(result.text);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  if (loading) return <><SettingsHeader showBack /><p className="p-6">Loading calendar connection…</p></>;
  return <><SettingsHeader showBack /><main className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white p-4 pb-12">
    <div className="max-w-xl mx-auto space-y-5">
      <h1 className="text-2xl font-bold">Calendar & Reminders</h1>
      <p className="text-sm text-gray-600 dark:text-gray-300">Your iPhone sets the time. TheTemple supplies the workout, records your sets, and prepares a summary for your existing Workout event.</p>
      <section className="card text-sm space-y-2"><h2 className="font-semibold">One event, one daily plan</h2><p>Keep your repeating <strong>Workout</strong> event in Apple Calendar. Schedule your program’s days in TheTemple. After syncing, a single matching event supplies the time. No extra event or subscription is needed. Rest days stay rest days.</p><p>All Reminders due today appear on Home after sync. Edit or complete them in Apple Reminders.</p><p className="text-xs text-gray-500 dark:text-gray-400">Creating a key does not connect the phone by itself. The sync service must be released and the Shortcut below must run on your iPhone.</p></section>
      {error && <p role="alert" className="p-3 rounded-xl bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-200">{error}</p>}
      {message && <p role="status" className="p-3 rounded-xl bg-blue-50 text-blue-800 dark:bg-blue-900/30 dark:text-blue-200">{message}</p>}
      <section className="card space-y-3">
        <h2 className="font-semibold">{config ? 'Connection settings' : 'Create your private connection'}</h2>
        <label className="block text-sm">Workout timezone<input className="input mt-1 w-full" value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder="Europe/Istanbul" /></label>
        <p className="text-xs text-gray-500 dark:text-gray-400">Keep this aligned with your iPhone. It determines which events and reminders belong to today. To change it, replace your keys.</p>
        <button className="btn-primary w-full" disabled={busy || loadFailed} onClick={connect}>{busy ? 'Working…' : config ? 'Replace private keys' : 'Create private connection'}</button>
        {config && <><button className="btn-secondary w-full" disabled={busy} onClick={testConnection}>Test service connection</button><p className="text-xs text-gray-500 dark:text-gray-400">Checks the server and your key without changing any appointments or reminders.</p><button className="text-red-600 dark:text-red-400 text-sm" disabled={busy} onClick={disconnect}>Disconnect calendar</button></>}
        {verification && <p role="status" className="text-sm">{verification}</p>}
        <p className="text-xs text-gray-500 dark:text-gray-400">The sync key accepts calendar/reminder snapshots and returns workout summaries for matching events. Keep it private. Your Apple password is never sent to TheTemple.</p>
      </section>
      {config && <>
        <section className="card space-y-3">
          <h2 className="font-semibold">1. Calendar & Reminders → TheTemple</h2>
          <p className="text-sm">Create a Shortcut named <strong>Sync Temple Calendar</strong>. It sends the previous 7 days and next 23 days of events from calendars you select, plus all reminders due today. Recurring events are included as individual occurrences.</p>
          <p className="text-sm font-medium">{snapshot?.syncedAt ? `Last received: ${new Date(snapshot.syncedAt).toLocaleString()}` : 'No iPhone appointment sync received yet.'}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">{snapshot?.remindersDate ? `Reminders received for ${snapshot.remindersDate}` : 'Reminders have not been received yet.'}</p>
          {snapshotError && <p role="alert">{snapshotError}</p>}
          <button className="btn-secondary w-full" onClick={() => copy(functionUrl('appleCalendarImport'))}>Copy import endpoint</button>
          <button className="btn-secondary w-full" onClick={() => copy(config.importToken)}>Copy private import key</button>
          <details className="text-sm" open>
            <summary className="cursor-pointer font-medium">Build the Shortcut</summary>
            <ol className="list-decimal pl-5 space-y-3 mt-3">
              <li>Add <strong>Current Date</strong> and <strong>Adjust Date → Get Start of Day</strong>. Save as <strong>Today</strong>. Subtract 7 days for <strong>Window Start</strong>; add 23 days to Today for <strong>Window End</strong>. Format the window dates as ISO 8601 with timezone offsets.</li>
              <li>Add <strong>Find Calendar Events</strong>: Start Date is before Window End AND End Date is after Window Start. Select only your personal/work calendars. Exclude <strong>TheTemple Workouts</strong>. Turn <strong>Limit off</strong>; include all-day and recurring events.</li>
              <li><strong>Repeat with Each</strong> found event. Get its Start Date, End Date, Calendar and Is All Day using <strong>Get Details of Calendar Events</strong>. Format both dates as ISO 8601, including the timezone offset. Get the calendar&apos;s name as text.</li>
              <li>Make a <strong>Dictionary</strong> inside Repeat with keys: <code>startDate</code> and <code>endDate</code> (formatted dates, Text); <code>isAllDay</code> (Boolean); <code>calendarName</code> (Text); <code>title</code> (Text). Keep the actual <strong>Workout</strong> title for matching; other events may be Busy for privacy. Make Dictionary the last action. Save Repeat Results as <strong>Calendar Events</strong>.</li>
              <li><strong>Find Reminders</strong> with Due Date today, across <strong>all lists</strong>, Limit off. Repeat each result and make a Dictionary: <code>title</code>, <code>listName</code> (Text); <code>dueDate</code> (ISO 8601 with timezone, Text); <code>completed</code> (Boolean from Is Completed). Save Repeat Results as <strong>Today Reminders</strong>. Include completed reminders if available; the app displays their state.</li>
              <li>Add <strong>Get Contents of URL</strong> using the import endpoint. Method POST; header <code>X-Calendar-Token</code> = private key; JSON body: <code>windowStart</code>, <code>windowEnd</code> = ISO dates; <code>events</code> = Calendar Events (Array); <code>reminders</code> = Today Reminders (Array); <code>remindersDate</code> = Today formatted <code>yyyy-MM-dd</code>. Empty results must be empty Arrays. Save the response as <strong>Sync Response</strong>.</li>
              <li>Add <strong>Get Dictionary Value</strong> for <code>text</code>, then <strong>Show Result</strong>. A successful run says how many appointments were received. If missing, inspect the response&apos;s <code>error</code> value and correct it.</li>
              <li>Run once and allow Calendar, Reminders and network access. Return here to check Last received and today&apos;s Home agenda. If you have over 500 events, shorten the date window; never truncate results. The snapshot supports up to 500 reminders due today.</li>
            </ol>
          </details>
          <p className="text-sm">For regular updates, add a Shortcuts personal automation at your preferred morning time → Run Shortcut → Sync Temple Calendar. Choose Run Immediately if offered. Run it again after important appointment changes.</p>
          <a className="btn-secondary block text-center" href="shortcuts://run-shortcut?name=Sync%20Temple%20Calendar">Run installed sync Shortcut</a>
          <p className="text-xs text-gray-500 dark:text-gray-400">The button works after you create the Shortcut. TheTemple cannot read iCloud directly from a web app. This bridge depends on your iPhone permissions and successful Shortcut runs; stale data is flagged. Never include the workout subscription, even if you rename it.</p>
        </section>
        <section className="card space-y-3 text-sm">
          <h2 className="font-semibold">2. Completed workouts → existing events</h2>
          <p>Once your finished workout has synced to TheTemple’s cloud, the next Shortcut run returns a brief summary. The event keeps its title, timing and alerts. Completion is recorded in its notes.</p>
          <details><summary className="cursor-pointer font-medium">Add the notes step to your Shortcut</summary>
            <ol className="list-decimal pl-5 space-y-3 mt-3">
              <li>Get <code>workoutUpdates</code> from Sync Response and Repeat with Each. Find calendar events matching that update’s <code>calendarName</code>, <code>title</code>, <code>startDate</code> and <code>endDate</code> exactly. Continue only when Count is 1; otherwise skip and show an unmatched-event message.</li>
              <li>Get the matched event’s Notes. Use Replace Text with Regular Expression enabled: <code className="break-all">{'(?s)\\[TheTemple workout log\\].*?\\[/TheTemple workout log\\]'}</code>, replace with empty text. Append a newline and the update’s <code>notesBlock</code>. Keep all other notes.</li>
              <li>Use <strong>Edit Calendar Event → Notes</strong> on that event, for <strong>this occurrence only</strong>. Never update the whole series. If your iOS version asks which occurrences to edit, keep that confirmation. If the event is read-only, leave it unchanged.</li>
              <li>Test twice after a completed workout. Check its summary, check that tomorrow’s event is unchanged, and check that the summary was not duplicated. Only enable automatic notes updates after this has been verified on your phone.</li>
            </ol>
          </details>
          <p>Run the Shortcut after workouts, or from an iPhone personal automation. TheTemple cannot trigger it in the phone’s background. A received import does not confirm an Apple event edit.</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">Summaries use the date you actually trained. Deleted Temple logs do not automatically remove notes already written to Apple Calendar.</p>
        </section>
      </>}
      <Link className="card block" to="/settings/siri"><strong>3. Ask Siri about today →</strong><p className="text-sm mt-1">“What are we going to work out today?”</p></Link>
      <a className="text-sm underline" href="https://support.apple.com/guide/shortcuts/apd3c845e881/ios" target="_blank" rel="noreferrer">Apple&apos;s guide to finding events and reminders</a>
    </div>
  </main></>;
}
