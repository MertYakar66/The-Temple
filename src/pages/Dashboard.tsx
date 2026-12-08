import { Link } from 'react-router-dom';
import { blockPrograms } from '../data/blockPrograms';
import { DailyBriefing } from '../components/workout/DailyBriefing';
import { CardioCard } from '../components/workout/CardioCard';
import { useToday } from '../hooks/useToday';
import { useTrainingDays } from '../hooks/useTrainingDays';
import { parseDateStamp } from '../utils/date';
import {
  Plus,
  Dumbbell,
  Calendar,
  TrendingUp,
  Trophy,
  ChevronRight,
  Settings,
  Flame,
  Beef,
  Wheat,
  Droplet,
  Calculator,
  Layers,
  HeartPulse,
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { useDietStore } from '../store/useDietStore';
import { format, startOfWeek, endOfWeek, parseISO } from 'date-fns';
import { kgToDisplay, getWeightUnit } from '../utils/weight';
import { getDateStamp } from '../utils/date';
import { getCompletedSetCount, getTotalVolume } from '../utils/workoutMetrics';
import { pluralize } from '../utils/pluralize';
import { cardioTotals, effectiveCardioPlan, formatCardioTime, formatDistance, isCardioSession } from '../utils/cardio';

export function Dashboard() {
  const todayStamp = useToday();
  const customPrograms = useStore((state) => state.customPrograms);
  const user = useStore((state) => state.user);
  const workoutSessions = useStore((state) => state.workoutSessions);
  const routines = useStore((state) => state.routines);
  const personalRecords = useStore((state) => state.personalRecords);
  const getWeeklyWorkoutCount = useStore((state) => state.getWeeklyWorkoutCount);
  const cardioPlan = useStore((state) => state.cardioPlan);

  const getDailyMacros = useDietStore((state) => state.getDailyMacros);
  const dietSettings = useDietStore((state) => state.dietSettings);

  const unitSystem = user?.unitSystem || 'metric';
  const weightUnit = getWeightUnit(unitSystem);

  const today = parseDateStamp(todayStamp);
  const weekStart = startOfWeek(today, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(today, { weekStartsOn: 1 });

  const weeklyCount = getWeeklyWorkoutCount();
  const totalWorkouts = workoutSessions.length;
  const recentPRs = personalRecords.slice(-3).reverse();
  // Newest date first: a backdated cardio log is appended last but belongs to
  // its own day. Same-day sessions keep logging order (later first).
  const recentWorkouts = workoutSessions
    .map((session, index) => ({ session, index }))
    .sort((a, b) => b.session.date.localeCompare(a.session.date) || b.index - a.index)
    .slice(0, 3)
    .map(({ session }) => session);

  // Cardio this week (Mon–Sun), reported separately from lifting workouts
  const weekStartStamp = getDateStamp(weekStart);
  const weekEndStamp = getDateStamp(weekEnd);
  const weeklyCardio = cardioTotals(workoutSessions.filter((ws) => ws.date >= weekStartStamp && ws.date <= weekEndStamp));
  const showWeeklyCardio = weeklyCardio.sessions > 0 || effectiveCardioPlan(cardioPlan).enabled;

  // Calculate total volume this week
  const weeklyVolume = workoutSessions
    .filter((ws) => {
      const wsDate = parseISO(ws.date);
      return wsDate >= weekStart && wsDate <= weekEnd;
    })
    .reduce((total, ws) => {
      return (
        total +
        ws.exercises.reduce((exerciseTotal, ex) => {
          return (
            exerciseTotal +
            ex.sets.reduce((setTotal, set) => {
              return setTotal + (set.completed ? set.weight * set.reps : 0);
            }, 0)
          );
        }, 0)
      );
    }, 0);

  // Daily nutrition progress
  const todayStr = getDateStamp();
  const todayMacros = getDailyMacros(todayStr);
  const trainingToday = useTrainingDays().has(todayStamp);
  const goals = { ...dietSettings.goals,
    dailyCalories: dietSettings.goals.dailyCalories + (trainingToday ? dietSettings.goals.trainingDayCalorieAdjustment : 0),
    dailyProtein: dietSettings.goals.dailyProtein + (trainingToday ? dietSettings.goals.trainingDayProteinAdjustment : 0) };
  const calPercent = goals.dailyCalories > 0 ? Math.min(100, Math.round((todayMacros.calories / goals.dailyCalories) * 100)) : 0;
  const proteinPercent = goals.dailyProtein > 0 ? Math.min(100, Math.round((todayMacros.protein / goals.dailyProtein) * 100)) : 0;
  const carbsPercent = goals.dailyCarbs > 0 ? Math.min(100, Math.round((todayMacros.carbs / goals.dailyCarbs) * 100)) : 0;
  const fatPercent = goals.dailyFat > 0 ? Math.min(100, Math.round((todayMacros.fat / goals.dailyFat) * 100)) : 0;

  return (
    <div className="px-4 py-6 space-y-6">
      {/* Header with Settings */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Hello, {user?.name?.split(' ')[0] || 'Athlete'}.
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            {format(today, 'EEEE, MMMM do')}
          </p>
        </div>
        <Link
          to="/settings"
          className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
        >
          <Settings className="w-6 h-6 text-gray-500 dark:text-gray-400" />
        </Link>
      </div>

      {/* Morning cardio, then the evening lifting briefing */}
      <CardioCard />
      <DailyBriefing />
      {/* Quick Actions */}
      <div className="grid grid-cols-2 gap-3">
        <Link
          to="/workout"
          className="card hover:shadow-md transition-shadow"
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-primary-100 dark:bg-primary-900/30 rounded-xl flex items-center justify-center">
              <Plus className="w-6 h-6 text-primary-600 dark:text-primary-400" />
            </div>
            <div>
              <p className="font-semibold text-gray-900 dark:text-white">Start Workout</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">Log a session</p>
            </div>
          </div>
        </Link>
        <Link
          to="/routines"
          className="card hover:shadow-md transition-shadow"
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-accent-100 dark:bg-accent-900/30 rounded-xl flex items-center justify-center">
              <Dumbbell className="w-6 h-6 text-accent-600 dark:text-accent-400" />
            </div>
            <div>
              <p className="font-semibold text-gray-900 dark:text-white">Routines</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">{routines.length} saved</p>
            </div>
          </div>
        </Link>
        <Link
          to="/programs"
          className="card hover:shadow-md transition-shadow col-span-2"
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-purple-100 dark:bg-purple-900/30 rounded-xl flex items-center justify-center">
              <Layers className="w-6 h-6 text-purple-600 dark:text-purple-400" />
            </div>
            <div className="flex-1">
              <p className="font-semibold text-gray-900 dark:text-white">Programs</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">{blockPrograms.length + customPrograms.length} programs · Build, schedule, progress</p>
            </div>
            <ChevronRight className="w-5 h-5 text-gray-400" />
          </div>
        </Link>
      </div>

      {/* Weekly Stats */}
      <div className="card">
        <h2 className="font-semibold text-gray-900 dark:text-white mb-4">This Week</h2>
        <div className="grid grid-cols-3 gap-4">
          <div className="text-center">
            <div className="w-12 h-12 bg-primary-100 dark:bg-primary-900/30 rounded-full flex items-center justify-center mx-auto mb-2">
              <Calendar className="w-6 h-6 text-primary-600 dark:text-primary-400" />
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">{weeklyCount}</p>
            <p className="text-sm text-gray-500 dark:text-gray-400">Workouts</p>
          </div>
          <div className="text-center">
            <div className="w-12 h-12 bg-success-500/10 rounded-full flex items-center justify-center mx-auto mb-2">
              <TrendingUp className="w-6 h-6 text-success-500" />
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {(() => {
                const displayVolume = Math.round(kgToDisplay(weeklyVolume, unitSystem));
                return displayVolume > 1000 ? `${(displayVolume / 1000).toFixed(1)}k` : displayVolume;
              })()}
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400">Volume ({weightUnit})</p>
          </div>
          <div className="text-center">
            <div className="w-12 h-12 bg-warning-500/10 rounded-full flex items-center justify-center mx-auto mb-2">
              <Trophy className="w-6 h-6 text-warning-500" />
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">{personalRecords.length}</p>
            <p className="text-sm text-gray-500 dark:text-gray-400">PRs</p>
          </div>
        </div>
        {showWeeklyCardio && (
          <p className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700 flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
            <HeartPulse className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>
              <span className="font-medium text-gray-900 dark:text-white">Cardio:</span>{' '}
              {weeklyCardio.sessions > 0
                ? [
                    pluralize(weeklyCardio.sessions, 'session'),
                    `${Math.round(weeklyCardio.seconds / 60)} min`,
                    ...(weeklyCardio.distanceKm > 0 ? [formatDistance(weeklyCardio.distanceKm, unitSystem)] : []),
                  ].join(' · ')
                : 'none logged yet'}
            </span>
          </p>
        )}
      </div>

      {/* Recent Workouts */}
      {recentWorkouts.length > 0 && (
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900 dark:text-white">Recent Workouts</h2>
            <Link
              to="/history"
              className="text-primary-600 dark:text-primary-400 text-sm font-medium flex items-center"
            >
              View all <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="space-y-1">
            {recentWorkouts.map((ws) => {
              const cardio = isCardioSession(ws);
              const cardioDone = cardio ? cardioTotals([ws]) : null;
              const setCount = getCompletedSetCount(ws.exercises);
              const volume = cardio ? 0 : Math.round(kgToDisplay(getTotalVolume(ws.exercises), unitSystem));
              return (
                <Link
                  key={ws.id}
                  to={`/history?date=${ws.date}`}
                  className="flex items-center justify-between py-2 -mx-2 px-2 rounded-lg border-b border-gray-100 dark:border-gray-700 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900 dark:text-white truncate">{ws.name}</p>
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      {cardioDone
                        ? [
                            'Cardio',
                            ...(cardioDone.seconds > 0 ? [formatCardioTime(cardioDone.seconds)] : []),
                            ...(cardioDone.distanceKm > 0 ? [formatDistance(cardioDone.distanceKm, unitSystem)] : []),
                          ].join(' · ')
                        : <>{pluralize(ws.exercises.length, 'exercise')} &middot; {pluralize(setCount, 'set')}</>}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0 ml-3">
                    <p className="text-sm text-gray-500 dark:text-gray-400">{ws.date}</p>
                    {volume > 0 && (
                      <p className="text-xs text-gray-400 dark:text-gray-500">
                        {volume.toLocaleString()} {weightUnit}
                      </p>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent PRs */}
      {recentPRs.length > 0 && (
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900 dark:text-white">Recent PRs</h2>
            <Link
              to="/progress"
              className="text-primary-600 dark:text-primary-400 text-sm font-medium flex items-center"
            >
              View all <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="space-y-3">
            {recentPRs.map((pr, index) => (
              <div
                key={`${pr.exerciseId}-${pr.reps}-${index}`}
                className="flex items-center justify-between py-2 border-b border-gray-100 dark:border-gray-700 last:border-0"
              >
                <div>
                  <p className="font-medium text-gray-900 dark:text-white">{pr.exerciseName}</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {Math.round(kgToDisplay(pr.weight, unitSystem) * 10) / 10} {weightUnit} x {pr.reps} reps
                  </p>
                </div>
                <span className="text-sm text-gray-500 dark:text-gray-400">{pr.date}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Daily Nutrition Progress */}
      <div className="card">
        <h2 className="font-semibold text-gray-900 dark:text-white mb-4">Today's Nutrition</h2>

        {/* Calorie summary */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-orange-500" />
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Calories</span>
          </div>
          <span className="text-sm text-gray-600 dark:text-gray-400">
            <span className="font-semibold text-gray-900 dark:text-white">{Math.round(todayMacros.calories)}</span>
            {' / '}{goals.dailyCalories}
          </span>
        </div>
        <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3 mb-4">
          <div
            className={`h-3 rounded-full transition-all ${
              calPercent >= 100 ? 'bg-orange-500' : 'bg-orange-400'
            }`}
            style={{ width: `${calPercent}%` }}
          />
        </div>

        {/* Macro bars */}
        <div className="grid grid-cols-3 gap-3 mb-5">
          {/* Protein */}
          <div>
            <div className="flex items-center gap-1 mb-1">
              <Beef className="w-3.5 h-3.5 text-red-500" />
              <span className="text-xs text-gray-500 dark:text-gray-400">Protein</span>
            </div>
            <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-1">
              <div
                className="h-2 rounded-full bg-red-400 transition-all"
                style={{ width: `${proteinPercent}%` }}
              />
            </div>
            <p className="text-xs text-gray-600 dark:text-gray-400">
              <span className="font-medium text-gray-900 dark:text-white">{Math.round(todayMacros.protein)}g</span>
              {' / '}{goals.dailyProtein}g
            </p>
          </div>

          {/* Carbs */}
          <div>
            <div className="flex items-center gap-1 mb-1">
              <Wheat className="w-3.5 h-3.5 text-amber-500" />
              <span className="text-xs text-gray-500 dark:text-gray-400">Carbs</span>
            </div>
            <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-1">
              <div
                className="h-2 rounded-full bg-amber-400 transition-all"
                style={{ width: `${carbsPercent}%` }}
              />
            </div>
            <p className="text-xs text-gray-600 dark:text-gray-400">
              <span className="font-medium text-gray-900 dark:text-white">{Math.round(todayMacros.carbs)}g</span>
              {' / '}{goals.dailyCarbs}g
            </p>
          </div>

          {/* Fat */}
          <div>
            <div className="flex items-center gap-1 mb-1">
              <Droplet className="w-3.5 h-3.5 text-yellow-500" />
              <span className="text-xs text-gray-500 dark:text-gray-400">Fat</span>
            </div>
            <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-1">
              <div
                className="h-2 rounded-full bg-yellow-400 transition-all"
                style={{ width: `${fatPercent}%` }}
              />
            </div>
            <p className="text-xs text-gray-600 dark:text-gray-400">
              <span className="font-medium text-gray-900 dark:text-white">{Math.round(todayMacros.fat)}g</span>
              {' / '}{goals.dailyFat}g
            </p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="grid grid-cols-2 gap-3">
          <Link
            to="/diet"
            className="flex items-center justify-center gap-2 py-2.5 px-4 bg-primary-600 text-white rounded-lg font-medium hover:bg-primary-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Log Food
          </Link>
          <Link
            to="/tdee-calculator"
            className="flex items-center justify-center gap-2 py-2.5 px-4 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg font-medium hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
          >
            <Calculator className="w-4 h-4" />
            TDEE Calculator
          </Link>
        </div>

        {/* TDEE explanation for beginners */}
        <p className="text-xs text-gray-400 dark:text-gray-500 mt-3">
          TDEE (Total Daily Energy Expenditure) is the total number of calories your body burns per day, including exercise. Knowing your TDEE helps you set the right calorie target for your goal — whether cutting, maintaining, or bulking.
        </p>
      </div>

      {/* Empty State for New Users */}
      {totalWorkouts === 0 && routines.length === 0 && (
        <div className="card text-center py-8">
          <div className="w-16 h-16 bg-gray-100 dark:bg-gray-700 rounded-full flex items-center justify-center mx-auto mb-4">
            <Dumbbell className="w-8 h-8 text-gray-400" />
          </div>
          <h3 className="font-semibold text-gray-900 dark:text-white mb-2">
            Ready to start your journey?
          </h3>
          <p className="text-gray-600 dark:text-gray-400 mb-4">
            Log your first workout or create a routine to get started!
          </p>
          <div className="flex gap-3 justify-center">
            <Link to="/workout" className="btn-primary">
              Start Workout
            </Link>
            <Link to="/routines/new" className="btn-outline">
              Create Routine
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
