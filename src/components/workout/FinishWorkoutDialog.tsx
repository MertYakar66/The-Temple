import { useDialog } from '../../hooks/useDialog';

export function FinishWorkoutDialog({ completed, total, scheduled, cardio = false, onClose, onSave }: {
  completed: number; total: number; scheduled: boolean;
  /** Morning cardio: never linked to a plan, so nothing scheduled is completed. */
  cardio?: boolean;
  onClose: () => void; onSave: () => void;
}) {
  const dialog = useDialog(onClose);
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
    <div ref={dialog} role="alertdialog" aria-modal="true" aria-labelledby="finish-title" aria-describedby="finish-description" className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl dark:bg-gray-800">
      <h2 id="finish-title" className="text-lg font-semibold text-gray-900 dark:text-white">{cardio ? 'Finish this cardio session?' : 'Finish this workout?'}</h2>
      <p id="finish-description" className="my-4 text-gray-600 dark:text-gray-300">
        Save {completed} completed {completed === 1 ? 'set' : 'sets'}.
        {completed < total ? ` ${total - completed} ${total - completed === 1 ? 'set is' : 'sets are'} unfinished.` : ''}
        {cardio ? ' Save this cardio session to History.' : scheduled ? ' Your scheduled session will be marked complete when you save.' : ''}
      </p>
      <div className="flex gap-3">
        <button className="btn-secondary flex-1" onClick={onClose}>Keep training</button>
        <button className="btn-primary flex-1" onClick={onSave}>Save workout</button>
      </div>
    </div>
  </div>;
}
