import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SettingsHeader } from '../components/layout/SettingsHeader';
import { useAuth } from '../contexts/AuthContext';
import { generateSiriToken, loadSiriConfig, revokeSiriToken, type SiriConfig } from '../lib/siriToken';
import { functionUrl } from '../lib/calendarConnection';
import { getIntegrationErrorMessage, normalizeIntegrationTimezone } from '../lib/integrationErrors';
import { checkIntegration } from '../lib/integrationRequest';

const shortcuts = [
  { name: 'What are we going to work out today', endpoint: 'siriWorkout', description: 'Your dated session, completion status, or workout in progress.' },
  { name: 'Temple daily briefing', endpoint: 'siriDailyBriefing', description: 'Training, appointments and nutrition.' },
  { name: 'Temple schedule', endpoint: 'siriSchedule', description: 'Training and today’s appointments, including your latest iPhone sync.' },
  { name: 'Temple nutrition', endpoint: 'siriNutrition', description: 'Calories and protein remaining today.' },
];
export function SiriSetup() {
  const { currentUser } = useAuth();
  const [config, setConfig] = useState<SiriConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [result, setResult] = useState('');
  const [timezone, setTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  useEffect(() => {
    let active = true;
    if (currentUser) loadSiriConfig(currentUser.uid).then((value) => { if (active) { setConfig(value); if (value?.timezone) setTimezone(value.timezone); } })
      .catch(() => { if (active) { setLoadFailed(true); setError('Could not load Siri settings. Reload and try again.'); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [currentUser]);
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setMessage('Copied.'); } catch { setError('Clipboard access failed. Try opening TheTemple in Safari.'); }
  };
  const generate = async () => {
    if (!currentUser) return;
    let validatedTimezone: string;
    try { validatedTimezone = normalizeIntegrationTimezone(timezone); }
    catch (e) { setError((e as Error).message); setMessage(''); return; }
    if (config && !window.confirm('Replace your Siri key? Update existing Shortcuts with the new key afterwards.')) return;
    setBusy(true); setError('');
    try { setConfig(await generateSiriToken(currentUser.uid, validatedTimezone)); setTimezone(validatedTimezone); setResult(''); setMessage('Key created. Test the response, then follow the Shortcut steps below.'); }
    catch (e) { setError(getIntegrationErrorMessage(e)); }
    finally { setBusy(false); }
  };
  const revoke = async () => {
    if (!currentUser || !window.confirm('Disable all TheTemple Siri Shortcuts using this key?')) return;
    setBusy(true); setError('');
    try { await revokeSiriToken(currentUser.uid); setConfig(null); setResult(''); setMessage('Siri key revoked.'); }
    catch { setError('Could not revoke the key. Try again.'); }
    finally { setBusy(false); }
  };
  const url = (endpoint: string) => `${functionUrl(endpoint)}?tz=${encodeURIComponent(config?.timezone || timezone)}`;
  const test = async (endpoint: string) => {
    if (!config) return;
    setBusy(true); setError(''); setResult('');
    try {
      const data = await checkIntegration(url(endpoint), 'X-Siri-Token', config.token);
      setResult(data.text);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  if (loading) return <><SettingsHeader showBack /><p className="p-6">Loading Siri settings…</p></>;
  return <><SettingsHeader showBack /><main className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white p-4 pb-12">
    <div className="max-w-xl mx-auto space-y-5">
      <h1 className="text-2xl font-bold">Ask Siri about your day</h1>
      <p>“Hey Siri, what are we going to work out today?”</p>
      <p className="text-sm text-gray-600 dark:text-gray-300">Siri runs a Shortcut with that name. TheTemple answers from your latest synced plan, using the correct date and completed sessions. Set up the Shortcut once on your iPhone.</p>
      {error && <p role="alert" className="p-3 bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-200 rounded-xl">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      <section className="card space-y-3">
        <h2 className="font-semibold">Private Siri key</h2>
        <label className="block text-sm">Timezone<input className="input w-full mt-1" value={timezone} onChange={(e) => setTimezone(e.target.value)} /></label>
        <p className="text-xs text-gray-500 dark:text-gray-400">If you change timezone, replace the key and update your Shortcuts. Existing Shortcuts keep the timezone in their URL.</p>
        <button className="btn-primary w-full" disabled={busy || loadFailed} onClick={generate}>{config ? 'Replace Siri key' : 'Create Siri key'}</button>
        {config && <><button className="btn-secondary w-full" onClick={() => copy(config.token)}>Copy private Siri key</button><button className="text-sm text-red-600 dark:text-red-400" disabled={busy} onClick={revoke}>Disable Siri connection</button></>}
        <p className="text-xs text-gray-500 dark:text-gray-400">Keep the key private. It grants read access to your briefings. Your calendar subscription and import use separate keys.</p>
      </section>
      {result && <section className="card" role="status"><h2 className="font-semibold mb-2">Siri would say</h2><p>{result}</p><p className="text-xs text-gray-500 dark:text-gray-400 mt-3">Server response verified. Run the Shortcut on your iPhone to verify Siri speaks it.</p></section>}
      {config && shortcuts.map((shortcut) => <details className="card" key={shortcut.endpoint} open={shortcut.endpoint === 'siriWorkout'}>
        <summary className="font-semibold cursor-pointer">{shortcut.name}</summary>
        <p className="text-sm my-3 text-gray-600 dark:text-gray-300">{shortcut.description}</p>
        <div className="flex gap-2"><button className="btn-secondary flex-1" onClick={() => copy(url(shortcut.endpoint))}>Copy endpoint URL</button><button className="btn-secondary flex-1" disabled={busy} onClick={() => test(shortcut.endpoint)}>Test response</button></div>
        <ol className="list-decimal pl-5 space-y-2 mt-4 text-sm">
          <li>In Apple Shortcuts, tap + and add <strong>Get Contents of URL</strong>. Paste the endpoint URL. Method: GET.</li>
          <li>Expand the action. Add a header named <code>X-Siri-Token</code> and paste your private Siri key as its value.</li>
          <li>Add <strong>Get Dictionary Value</strong>, key <code>text</code>, from Contents of URL. If it has no value, show the response’s <code>error</code> value instead.</li>
          <li>Add <strong>Speak Text</strong> using that dictionary value.</li>
          <li>Name the Shortcut <strong>{shortcut.name}</strong>. Run it once and allow network access.</li>
          <li>Say <strong>“Hey Siri, {shortcut.name}”</strong>. You can rename it to another phrase; say the exact Shortcut name.</li>
        </ol>
        <a className="btn-secondary block text-center mt-4" href={`shortcuts://run-shortcut?name=${encodeURIComponent(shortcut.name)}`}>Run installed Shortcut</a>
      </details>)}
      <p className="text-sm text-gray-500 dark:text-gray-400">Your phone may need to be unlocked depending on permissions and actions. Internet access and a completed cloud sync are required. This is a named Shortcut, not an open-ended Siri conversation.</p>
      <Link className="block text-primary-600 dark:text-primary-400" to="/settings/calendar">Connect iPhone appointments and workouts →</Link>
      <a className="text-sm underline block" target="_blank" rel="noreferrer" href="https://support.apple.com/en-ie/HT209055">Apple’s guide to running Shortcuts with Siri</a>
    </div>
  </main></>;
}
