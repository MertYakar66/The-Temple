import { useEffect, useState } from 'react';
import { getDateStamp } from '../utils/date';

/** Refresh on midnight, tab focus, and returning to the installed app. */
export function useToday() {
  const [today, setToday] = useState(() => getDateStamp());
  useEffect(() => {
    const refresh = () => setToday(getDateStamp());
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return today;
}
