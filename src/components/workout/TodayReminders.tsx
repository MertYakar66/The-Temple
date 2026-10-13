import { Link } from 'react-router-dom';
import { useIphoneCalendar } from '../../contexts/IphoneCalendarContext';
import { useToday } from '../../hooks/useToday';

export function TodayReminders() {
  const { snapshot, connected, fromCache, error } = useIphoneCalendar();
  const today = useToday();
  if (!connected) return null;
  const current = snapshot?.remindersDate === today && Array.isArray(snapshot.reminders);
  const reminders = current ? snapshot!.reminders! : [];
  return <section className="card space-y-3" aria-label="Apple Reminders due today">
    <div className="flex items-center justify-between"><h3 className="font-semibold text-gray-900 dark:text-white">Reminders due today</h3><Link className="text-xs text-primary-600 dark:text-primary-400" to="/settings/calendar">Sync setup</Link></div>
    {!current || error ? <p className="text-sm text-gray-500 dark:text-gray-400">Today’s reminders haven’t been received. Run Sync Temple Calendar on your iPhone.</p> : <>
      <p className="text-xs text-gray-500 dark:text-gray-400">{fromCache ? 'Offline copy' : 'Last received'} · {new Date(snapshot!.syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Complete or edit reminders in Apple Reminders, then sync.</p>
      {!reminders.length && <p className="text-sm text-gray-500 dark:text-gray-400">No reminders due today in the last sync.</p>}
      <ul className="space-y-2">{reminders.map((reminder) => <li key={reminder.id} className="text-sm text-gray-900 dark:text-white"><span className={reminder.completed ? 'line-through text-gray-500' : ''}>{reminder.completed ? '✓ ' : '○ '}{reminder.title}</span><span className="block text-xs text-gray-500 dark:text-gray-400">{reminder.listName}{reminder.completed ? ' · Completed' : ''}</span></li>)}</ul>
    </>}
    <a href="shortcuts://run-shortcut?name=Sync%20Temple%20Calendar" className="text-sm text-primary-600 dark:text-primary-400">Run installed iPhone sync →</a>
  </section>;
}
