import { Link } from 'react-router-dom';
import { ChevronLeft, Home } from 'lucide-react';

export function SettingsHeader({ showBack = false }: { showBack?: boolean }) {
  return (
    <header className="sticky top-0 z-40 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
      <nav aria-label="Settings navigation" className="max-w-xl mx-auto flex items-center justify-between gap-4 px-4 py-2">
        {showBack ? (
          <Link to="/settings" className="inline-flex min-h-11 items-center gap-1 text-primary-600 dark:text-primary-400">
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            Settings
          </Link>
        ) : (
          <h1 className="font-semibold text-gray-900 dark:text-white">Settings</h1>
        )}
        <Link to="/" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-primary-600 dark:text-primary-400 hover:bg-gray-100 dark:hover:bg-gray-700">
          <Home className="w-5 h-5" aria-hidden="true" />
          Home
        </Link>
      </nav>
    </header>
  );
}
