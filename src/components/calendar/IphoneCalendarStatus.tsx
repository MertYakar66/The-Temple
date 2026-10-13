import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useIphoneCalendar } from '../../contexts/IphoneCalendarContext';

export function IphoneCalendarStatus() {
  const { snapshot, error, connected, fromCache } = useIphoneCalendar();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const refresh = () => setNow(Date.now()); const timer = window.setInterval(refresh, 60000); window.addEventListener('focus', refresh); return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); }; }, []);
  if (!connected && !error) return null;
  const stale = fromCache || !snapshot?.syncedAt || now - Date.parse(snapshot.syncedAt) > 86400000 || Date.parse(snapshot.windowEnd) <= now;
  return <Link to="/settings/calendar" className={`block text-xs rounded-xl p-3 ${stale || error ? 'bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200' : 'text-gray-500 dark:text-gray-400'}`}>
    {error || (stale ? 'iPhone appointments may be out of date. Run Sync Temple Calendar on your iPhone. Setup →' : `iPhone appointments last received ${new Date(snapshot!.syncedAt).toLocaleString()}. Manage connection →`)}
  </Link>;
}
