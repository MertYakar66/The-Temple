import { NavLink } from 'react-router-dom';
import {
  Home,
  Dumbbell,
  Utensils,
  BarChart3,
  Calendar,
} from 'lucide-react';
import { useKeyboardOpen } from '../../hooks/useKeyboardOpen';

const navItems = [
  { to: '/', icon: Home, label: 'Home' },
  { to: '/workout', icon: Dumbbell, label: 'Workout' },
  { to: '/calendar', icon: Calendar, label: 'Calendar' },
  { to: '/diet', icon: Utensils, label: 'Nutrition' },
  { to: '/progress', icon: BarChart3, label: 'Progress' },
];

export function BottomNav() {
  // Hidden while typing: iOS would otherwise float it over the content above the keyboard.
  const typing = useKeyboardOpen();
  return (
    <nav hidden={typing} className="fixed bottom-0 left-0 right-0 z-30 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 px-2 pb-safe">
      <div className="flex justify-around items-center h-16 max-w-lg mx-auto">
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center px-3 py-2 rounded-lg transition-colors ${
                isActive
                  ? 'text-primary-600 dark:text-primary-400'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
              }`
            }
          >
            <Icon className="w-6 h-6" />
            <span className="text-xs mt-1">{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
