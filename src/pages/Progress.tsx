import { useState, useMemo } from 'react';
import { useTrainingDays } from '../hooks/useTrainingDays';
import {
  Trophy,
  TrendingUp,
  Calendar,
  Dumbbell,
  BarChart3,
  Flame,
  Beef,
  Scale,
  Target,
  Plus,
  Trash2,
  MessageSquare,
  Edit2,
  Check,
  X,
  HeartPulse,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from 'recharts';
import { useStore } from '../store/useStore';
import { useDietStore } from '../store/useDietStore';
import { format, subDays, eachDayOfInterval, parseISO } from 'date-fns';
import { isDateStampInRange, parseDateStamp, getDateStamp } from '../utils/date';
import { getCompletedSetCount, getTotalVolume } from '../utils/workoutMetrics';
import { kgToDisplay, displayToKg, getWeightUnit } from '../utils/weight';
import type { WeightEntry } from '../types';
import { LiftMaxPanel } from '../components/workout/LiftMaxPanel';
import { cardioTotals, formatCardioTime, formatDistance, isCardioExercise, liftingSessions } from '../utils/cardio';

type TimeRange = '7d' | '30d' | '90d' | 'all';
type ProgressTab = 'workout' | 'nutrition' | 'body';

export function Progress() {
  const trainingDays = useTrainingDays();
  const workoutSessions = useStore((state) => state.workoutSessions);
  const personalRecords = useStore((state) => state.personalRecords);
  const exercises = useStore((state) => state.exercises);
  const getExerciseHistory = useStore((state) => state.getExerciseHistory);
  const weightEntries = useStore((state) => state.weightEntries);
  const addWeightEntry = useStore((state) => state.addWeightEntry);
  const updateWeightEntry = useStore((state) => state.updateWeightEntry);
  const deleteWeightEntry = useStore((state) => state.deleteWeightEntry);
  const user = useStore((state) => state.user);

  const foodLog = useDietStore((state) => state.foodLog);
  const dietSettings = useDietStore((state) => state.dietSettings);

  const unitSystem = user?.unitSystem || 'metric';
  const weightUnit = getWeightUnit(unitSystem);

  const [timeRange, setTimeRange] = useState<TimeRange>('30d');
  const [selectedExercise, setSelectedExercise] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ProgressTab>('workout');

  // Weight entry form state
  const [newWeight, setNewWeight] = useState('');
  const [weightNotes, setWeightNotes] = useState('');
  const [showWeightNotes, setShowWeightNotes] = useState(false);
  const [showWeightHistory, setShowWeightHistory] = useState(false);
  const [editingEntry, setEditingEntry] = useState<string | null>(null);
  const [editWeight, setEditWeight] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const handleStartEdit = (entry: WeightEntry) => {
    setEditingEntry(entry.id);
    setEditWeight(String(Math.round(kgToDisplay(entry.weight, unitSystem) * 10) / 10));
    setEditDate(entry.date);
    setEditNotes(entry.notes || '');
  };

  const handleSaveEdit = () => {
    if (!editingEntry) return;
    const w = parseFloat(editWeight);
    if (w > 0 && editDate) {
      updateWeightEntry(editingEntry, {
        weight: displayToKg(w, unitSystem),
        date: editDate,
        notes: editNotes.trim() || null,
      });
    }
    setEditingEntry(null);
  };

  const handleCancelEdit = () => {
    setEditingEntry(null);
  };

  const handleAddWeight = () => {
    const displayWeight = parseFloat(newWeight);
    if (displayWeight > 0) {
      // Convert from display unit to kg for storage
      const weightInKg = displayToKg(displayWeight, unitSystem);
      addWeightEntry(weightInKg, weightNotes.trim() || undefined);
      setNewWeight('');
      setWeightNotes('');
      setShowWeightNotes(false);
    }
  };

  // Stable "today" so the memoized series below don't recompute every render
  // (a fresh `new Date()` each render would invalidate every memo).
  const today = useMemo(() => new Date(), []);

  // Calculate date range
  const rangeStart = useMemo(() => {
    switch (timeRange) {
      case '7d':
        return subDays(today, 7);
      case '30d':
        return subDays(today, 30);
      case '90d':
        return subDays(today, 90);
      case 'all': {
        // Bound "all" to the earliest real data rather than a fixed year-2000
        // floor — that floor grows the day range with wall-clock time (~9,600+
        // days) and balloons the per-day scan for no reason. YYYY-MM-DD stamps
        // compare lexicographically, so the min string is the earliest date.
        let earliest: string | null = null;
        const consider = (stamp: string) => {
          if (earliest === null || stamp < earliest) earliest = stamp;
        };
        for (const ws of workoutSessions) consider(ws.date);
        for (const e of foodLog) consider(e.date);
        for (const w of weightEntries) consider(w.date);
        if (!earliest) return today;
        // Clamp to today so a stray future-dated entry can't make rangeStart
        // exceed `today` (eachDayOfInterval throws when start > end).
        const start = parseDateStamp(earliest);
        return start > today ? today : start;
      }
    }
  }, [timeRange, today, workoutSessions, foodLog, weightEntries]);

  const filteredSessions = useMemo(
    () => workoutSessions.filter((ws) => isDateStampInRange(ws.date, rangeStart, today)),
    [workoutSessions, rangeStart, today]
  );

  // Workout stats count lifting only: morning cardio is its own lane and gets
  // its own summary card, so it never inflates the workout count or volume.
  const liftingInRange = useMemo(() => liftingSessions(filteredSessions), [filteredSessions]);
  const cardioInRange = useMemo(() => cardioTotals(filteredSessions), [filteredSessions]);

  // Calculate workout stats
  const totalWorkouts = liftingInRange.length;
  const totalVolume = liftingInRange.reduce(
    (total, ws) => total + getTotalVolume(ws.exercises),
    0
  );

  const totalSets = liftingInRange.reduce(
    (total, ws) => total + getCompletedSetCount(ws.exercises),
    0
  );

  // Workout frequency data for chart — prebuild a per-day session count in a
  // single pass, then O(1) lookup per day (was O(days × sessions) every render).
  const workoutFrequencyData = useMemo(() => {
    const countByDay = new Map<string, number>();
    for (const ws of liftingInRange) {
      countByDay.set(ws.date, (countByDay.get(ws.date) ?? 0) + 1);
    }
    const days = eachDayOfInterval({ start: rangeStart, end: today });
    return days.map((day) => {
      const dayStr = getDateStamp(day);
      return {
        date: format(day, 'MMM d'),
        workouts: countByDay.get(dayStr) ?? 0,
      };
    });
  }, [liftingInRange, rangeStart, today]);

  // Get unique exercises that have been logged. Cardio is excluded: the chart
  // below plots max weight, and cardio is logged as time at weight 0.
  const loggedExerciseIds = new Set(
    workoutSessions.flatMap((ws) => ws.exercises.map((e) => e.exerciseId))
  );
  const loggedExercises = exercises.filter((e) => loggedExerciseIds.has(e.id) && !isCardioExercise(e));

  // Get exercise progress data (convert to display unit)
  const exerciseHistoryRaw = selectedExercise
    ? getExerciseHistory(selectedExercise)
    : [];
  const exerciseHistory = exerciseHistoryRaw.map((entry) => ({
    ...entry,
    maxWeight: Math.round(kgToDisplay(entry.maxWeight, unitSystem) * 10) / 10,
    totalVolume: Math.round(kgToDisplay(entry.totalVolume, unitSystem)),
  }));

  // Diet tracking data — prebuild per-day calorie/protein totals from foodLog in
  // a single pass and a workout-day set, then O(1) per day (was O(days × log),
  // re-running on every render including weight-input keystrokes).
  const dietTrackingData = useMemo(() => {
    const macrosByDay = new Map<string, { calories: number; protein: number }>();
    for (const entry of foodLog) {
      const agg = macrosByDay.get(entry.date) ?? { calories: 0, protein: 0 };
      agg.calories += entry.macros.calories;
      agg.protein += entry.macros.protein;
      macrosByDay.set(entry.date, agg);
    }

    const days = eachDayOfInterval({ start: rangeStart, end: today });
    return days.map((day) => {
      const dayStr = getDateStamp(day);
      const macros = macrosByDay.get(dayStr) ?? { calories: 0, protein: 0 };
      const hasWorkout = trainingDays.has(dayStr);
      const targets = {
        calories: dietSettings.goals.dailyCalories + (hasWorkout ? dietSettings.goals.trainingDayCalorieAdjustment : 0),
        protein: dietSettings.goals.dailyProtein + (hasWorkout ? dietSettings.goals.trainingDayProteinAdjustment : 0),
      };
      return {
        date: format(day, 'MMM d'),
        calories: Math.round(macros.calories),
        protein: Math.round(macros.protein),
        calorieTarget: targets.calories,
        proteinTarget: targets.protein,
        logged: macros.calories > 0,
      };
    });
  }, [foodLog, trainingDays, rangeStart, today, dietSettings]);

  // Calculate diet stats
  const daysWithLogging = dietTrackingData.filter(d => d.logged).length;
  const avgCalories = daysWithLogging > 0
    ? Math.round(dietTrackingData.filter(d => d.logged).reduce((sum, d) => sum + d.calories, 0) / daysWithLogging)
    : 0;
  const avgProtein = daysWithLogging > 0
    ? Math.round(dietTrackingData.filter(d => d.logged).reduce((sum, d) => sum + d.protein, 0) / daysWithLogging)
    : 0;
  const proteinGoalDays = dietTrackingData.filter(d => d.logged && d.protein >= d.proteinTarget * 0.9).length;

  // Body weight tracking data (convert to display unit)
  const bodyWeightData = useMemo(
    () =>
      weightEntries
        .filter((entry: WeightEntry) => isDateStampInRange(entry.date, rangeStart, today))
        .sort((a: WeightEntry, b: WeightEntry) => a.date.localeCompare(b.date))
        .map((entry: WeightEntry) => ({
          date: format(parseISO(entry.date), 'MMM d'),
          weight: Math.round(kgToDisplay(entry.weight, unitSystem) * 10) / 10,
        })),
    [weightEntries, rangeStart, today, unitSystem]
  );

  // Get latest weight (weightEntries is sorted newest-first)
  const latestWeightKg = weightEntries.length > 0 ? weightEntries[0]?.weight : null;
  // Convert to display unit for consistent comparison
  const latestWeightDisplay = latestWeightKg
    ? Math.round(kgToDisplay(latestWeightKg, unitSystem) * 10) / 10
    : null;
  // Get earliest weight in range (bodyWeightData is sorted oldest-first, already in display units)
  const earliestWeightDisplay = bodyWeightData.length > 0 ? bodyWeightData[0]?.weight : null;
  // Calculate change in display units
  const weightChange = latestWeightDisplay && earliestWeightDisplay
    ? Math.round((latestWeightDisplay - earliestWeightDisplay) * 10) / 10
    : null;

  return (
    <div className="px-4 py-6 space-y-6 pb-24">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Progress</h1>

      {/* Tab switcher */}
      <div className="flex gap-2">
        <button
          onClick={() => setActiveTab('workout')}
          aria-label="Workout"
          aria-pressed={activeTab === 'workout'}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg font-medium transition-colors ${
            activeTab === 'workout'
              ? 'bg-primary-600 text-white'
              : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'
          }`}
        >
          <Dumbbell className="w-4 h-4" />
          <span className="hidden sm:inline">Workout</span>
        </button>
        <button
          onClick={() => setActiveTab('nutrition')}
          aria-label="Nutrition"
          aria-pressed={activeTab === 'nutrition'}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg font-medium transition-colors ${
            activeTab === 'nutrition'
              ? 'bg-primary-600 text-white'
              : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'
          }`}
        >
          <Flame className="w-4 h-4" />
          <span className="hidden sm:inline">Nutrition</span>
        </button>
        <button
          onClick={() => setActiveTab('body')}
          aria-label="Body"
          aria-pressed={activeTab === 'body'}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg font-medium transition-colors ${
            activeTab === 'body'
              ? 'bg-primary-600 text-white'
              : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'
          }`}
        >
          <Scale className="w-4 h-4" />
          <span className="hidden sm:inline">Body</span>
        </button>
      </div>

      {/* Time range filter */}
      <div className="flex gap-2">
        {([
          { id: '7d', label: '7 Days' },
          { id: '30d', label: '30 Days' },
          { id: '90d', label: '90 Days' },
          { id: 'all', label: 'All Time' },
        ] as const).map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setTimeRange(id)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
              timeRange === id
                ? 'bg-primary-600 text-white'
                : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Workout Tab */}
      {activeTab === 'workout' && (
        <>
          <LiftMaxPanel unitSystem={unitSystem} />
          {/* Stats overview */}
          <div className="grid grid-cols-3 gap-3">
            <div className="card text-center">
              <div className="w-10 h-10 bg-primary-100 dark:bg-primary-900/30 rounded-full flex items-center justify-center mx-auto mb-2">
                <Calendar className="w-5 h-5 text-primary-600 dark:text-primary-400" />
              </div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">{totalWorkouts}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Workouts</p>
            </div>
            <div className="card text-center">
              <div className="w-10 h-10 bg-success-500/10 dark:bg-success-900/30 rounded-full flex items-center justify-center mx-auto mb-2">
                <TrendingUp className="w-5 h-5 text-success-500 dark:text-success-400" />
              </div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">
                {(() => {
                  const displayVolume = Math.round(kgToDisplay(totalVolume, unitSystem));
                  return displayVolume > 1000 ? `${(displayVolume / 1000).toFixed(0)}k` : displayVolume;
                })()}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Volume ({weightUnit})</p>
            </div>
            <div className="card text-center">
              <div className="w-10 h-10 bg-accent-100 dark:bg-accent-900/30 rounded-full flex items-center justify-center mx-auto mb-2">
                <Dumbbell className="w-5 h-5 text-accent-600 dark:text-accent-400" />
              </div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">{totalSets}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Sets</p>
            </div>
          </div>

          {/* Cardio summary for the selected range (only when there is some) */}
          {cardioInRange.sessions > 0 && (
            <section className="card" aria-labelledby="progress-cardio-heading">
              <div className="flex items-center gap-2 mb-3">
                <HeartPulse className="w-5 h-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <h2 id="progress-cardio-heading" className="font-semibold text-gray-900 dark:text-white">Cardio</h2>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center">
                <div className="flex flex-col-reverse">
                  <dt className="text-xs text-gray-500 dark:text-gray-400">Sessions</dt>
                  <dd className="text-lg font-bold text-gray-900 dark:text-white">{cardioInRange.sessions}</dd>
                </div>
                <div className="flex flex-col-reverse">
                  <dt className="text-xs text-gray-500 dark:text-gray-400">Time</dt>
                  <dd className="text-lg font-bold text-gray-900 dark:text-white">{formatCardioTime(cardioInRange.seconds)}</dd>
                </div>
                <div className="flex flex-col-reverse">
                  <dt className="text-xs text-gray-500 dark:text-gray-400">Distance</dt>
                  <dd className="text-lg font-bold text-gray-900 dark:text-white">
                    {cardioInRange.distanceKm > 0 ? formatDistance(cardioInRange.distanceKm, unitSystem) : '—'}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {/* Workout frequency chart (lifting sessions) */}
          {liftingInRange.length > 0 && (
            <div className="card">
              <h2 className="font-semibold text-gray-900 dark:text-white mb-4">Workout Frequency</h2>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={workoutFrequencyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 12, fill: '#9CA3AF' }}
                      tickLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      tick={{ fontSize: 12, fill: '#9CA3AF' }}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1F2937',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#F9FAFB',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="workouts"
                      stroke="#2563eb"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Personal Records */}
          <div className="card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-gray-900 dark:text-white">Personal Records</h2>
              <Trophy className="w-5 h-5 text-warning-500" />
            </div>
            {personalRecords.length === 0 ? (
              <p className="text-gray-500 dark:text-gray-400 text-center py-4">
                No PRs yet. Keep lifting!
              </p>
            ) : (
              <div className="space-y-3">
                {personalRecords.slice(-5).reverse().map((pr, index) => (
                  <div
                    key={`${pr.exerciseId}-${pr.reps}-${index}`}
                    className="flex items-center justify-between py-2 border-b border-gray-100 dark:border-gray-700 last:border-0"
                  >
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white">{pr.exerciseName}</p>
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        {Math.round(kgToDisplay(pr.weight, unitSystem) * 10) / 10} {weightUnit} × {pr.reps} reps
                      </p>
                    </div>
                    <span className="text-sm text-gray-500 dark:text-gray-400">{pr.date}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Exercise Progress */}
          {loggedExercises.length > 0 && (
            <div className="card">
              <h2 className="font-semibold text-gray-900 dark:text-white mb-4">Exercise Progress</h2>

              {/* Exercise selector */}
              <select
                value={selectedExercise || ''}
                onChange={(e) => setSelectedExercise(e.target.value || null)}
                className="input mb-4"
              >
                <option value="">Select an exercise</option>
                {loggedExercises.map((exercise) => (
                  <option key={exercise.id} value={exercise.id}>
                    {exercise.name}
                  </option>
                ))}
              </select>

              {selectedExercise && exerciseHistory.length > 0 && (
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={exerciseHistory}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 12, fill: '#9CA3AF' }}
                        tickLine={false}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        tick={{ fontSize: 12, fill: '#9CA3AF' }}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#1F2937',
                          border: 'none',
                          borderRadius: '8px',
                          color: '#F9FAFB',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="maxWeight"
                        stroke="#2563eb"
                        strokeWidth={2}
                        name={`Max Weight (${weightUnit})`}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              {selectedExercise && exerciseHistory.length === 0 && (
                <p className="text-gray-500 dark:text-gray-400 text-center py-4">
                  No data for this exercise yet
                </p>
              )}
            </div>
          )}

          {/* Empty state */}
          {workoutSessions.length === 0 && (
            <div className="text-center py-8">
              <div className="w-16 h-16 bg-gray-100 dark:bg-gray-700 rounded-full flex items-center justify-center mx-auto mb-4">
                <BarChart3 className="w-8 h-8 text-gray-400 dark:text-gray-500" />
              </div>
              <h3 className="font-semibold text-gray-900 dark:text-white mb-2">No data yet</h3>
              <p className="text-gray-600 dark:text-gray-400">
                Complete some workouts to see your progress here
              </p>
            </div>
          )}
        </>
      )}

      {/* Nutrition Tab */}
      {activeTab === 'nutrition' && (
        <>
          {/* Diet Stats Overview */}
          <div className="grid grid-cols-2 gap-3">
            <div className="card text-center">
              <div className="w-10 h-10 bg-orange-100 dark:bg-orange-900/30 rounded-full flex items-center justify-center mx-auto mb-2">
                <Flame className="w-5 h-5 text-orange-500" />
              </div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">{avgCalories}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Avg Calories/Day</p>
            </div>
            <div className="card text-center">
              <div className="w-10 h-10 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-2">
                <Beef className="w-5 h-5 text-red-500" />
              </div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">{avgProtein}g</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Avg Protein/Day</p>
            </div>
            <div className="card text-center">
              <div className="w-10 h-10 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mx-auto mb-2">
                <Target className="w-5 h-5 text-green-500" />
              </div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">{proteinGoalDays}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Protein Goal Days</p>
            </div>
            <div className="card text-center">
              <div className="w-10 h-10 bg-primary-100 dark:bg-primary-900/30 rounded-full flex items-center justify-center mx-auto mb-2">
                <Calendar className="w-5 h-5 text-primary-600 dark:text-primary-400" />
              </div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">{daysWithLogging}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Days Logged</p>
            </div>
          </div>

          {/* Calorie Chart */}
          {daysWithLogging > 0 && (
            <div className="card">
              <h2 className="font-semibold text-gray-900 dark:text-white mb-4">Calorie Intake</h2>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dietTrackingData.filter(d => d.logged)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 12, fill: '#9CA3AF' }}
                      tickLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      tick={{ fontSize: 12, fill: '#9CA3AF' }}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1F2937',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#F9FAFB',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="calories"
                      stroke="#F97316"
                      fill="#F97316"
                      fillOpacity={0.3}
                      strokeWidth={2}
                      name="Calories"
                    />
                    <Line
                      type="monotone"
                      dataKey="calorieTarget"
                      stroke="#9CA3AF"
                      strokeWidth={2}
                      strokeDasharray="5 5"
                      dot={false}
                      name="Target"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Protein Chart */}
          {daysWithLogging > 0 && (
            <div className="card">
              <h2 className="font-semibold text-gray-900 dark:text-white mb-4">Protein Intake</h2>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dietTrackingData.filter(d => d.logged)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 12, fill: '#9CA3AF' }}
                      tickLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      tick={{ fontSize: 12, fill: '#9CA3AF' }}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1F2937',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#F9FAFB',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="protein"
                      stroke="#EF4444"
                      fill="#EF4444"
                      fillOpacity={0.3}
                      strokeWidth={2}
                      name="Protein (g)"
                    />
                    <Line
                      type="monotone"
                      dataKey="proteinTarget"
                      stroke="#9CA3AF"
                      strokeWidth={2}
                      strokeDasharray="5 5"
                      dot={false}
                      name="Target"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Empty state */}
          {daysWithLogging === 0 && (
            <div className="text-center py-8">
              <div className="w-16 h-16 bg-gray-100 dark:bg-gray-700 rounded-full flex items-center justify-center mx-auto mb-4">
                <Flame className="w-8 h-8 text-gray-400 dark:text-gray-500" />
              </div>
              <h3 className="font-semibold text-gray-900 dark:text-white mb-2">No nutrition data yet</h3>
              <p className="text-gray-600 dark:text-gray-400">
                Start logging your meals to track your nutrition progress
              </p>
            </div>
          )}
        </>
      )}

      {/* Body Tab */}
      {activeTab === 'body' && (
        <>
          {/* Log Weight Card */}
          <div className="card">
            <h2 className="font-semibold text-gray-900 dark:text-white mb-3">Log Weight</h2>
            <div className="flex gap-2">
              <div className="flex-1 relative">
                <Scale className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={newWeight}
                  onChange={(e) => setNewWeight(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddWeight()}
                  className="w-full pl-9 pr-12 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  placeholder="Weight"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">{weightUnit}</span>
              </div>
              <button
                onClick={() => setShowWeightNotes(!showWeightNotes)}
                className={`p-2.5 rounded-lg border transition-colors ${
                  showWeightNotes
                    ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-400'
                    : 'border-gray-300 dark:border-gray-600 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'
                }`}
              >
                <MessageSquare className="w-5 h-5" />
              </button>
              <button
                onClick={handleAddWeight}
                disabled={!newWeight || parseFloat(newWeight) <= 0}
                className="px-4 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
              >
                <Plus className="w-4 h-4" />
                Log
              </button>
            </div>
            {showWeightNotes && (
              <textarea
                value={weightNotes}
                onChange={(e) => setWeightNotes(e.target.value)}
                className="w-full mt-2 p-2.5 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm resize-none"
                placeholder="How are you feeling today? Any notes..."
                rows={2}
              />
            )}
          </div>

          {/* Weight Stats */}
          <div className="grid grid-cols-2 gap-3">
            <div className="card text-center">
              <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center mx-auto mb-2">
                <Scale className="w-5 h-5 text-blue-500" />
              </div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">
                {latestWeightDisplay ? `${latestWeightDisplay} ${weightUnit}` : '--'}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Current Weight</p>
            </div>
            <div className="card text-center">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center mx-auto mb-2 ${
                weightChange !== null && weightChange < 0
                  ? 'bg-green-100 dark:bg-green-900/30'
                  : weightChange !== null && weightChange > 0
                  ? 'bg-red-100 dark:bg-red-900/30'
                  : 'bg-gray-100 dark:bg-gray-700'
              }`}>
                <TrendingUp className={`w-5 h-5 ${
                  weightChange !== null && weightChange < 0
                    ? 'text-green-500'
                    : weightChange !== null && weightChange > 0
                    ? 'text-red-500'
                    : 'text-gray-400'
                }`} />
              </div>
              <p className={`text-2xl font-bold ${
                weightChange !== null && weightChange < 0
                  ? 'text-green-600 dark:text-green-400'
                  : weightChange !== null && weightChange > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-gray-900 dark:text-white'
              }`}>
                {weightChange !== null ? `${weightChange > 0 ? '+' : ''}${weightChange} ${weightUnit}` : '--'}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Change ({timeRange})</p>
            </div>
          </div>

          {/* Weight Chart */}
          {bodyWeightData.length > 0 && (
            <div className="card">
              <h2 className="font-semibold text-gray-900 dark:text-white mb-4">Weight Trend</h2>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={bodyWeightData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 12, fill: '#9CA3AF' }}
                      tickLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      tick={{ fontSize: 12, fill: '#9CA3AF' }}
                      tickLine={false}
                      domain={['dataMin - 2', 'dataMax + 2']}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1F2937',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#F9FAFB',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="weight"
                      stroke="#3B82F6"
                      strokeWidth={2}
                      dot={{ fill: '#3B82F6', strokeWidth: 2 }}
                      name={`Weight (${weightUnit})`}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Weight History */}
          <div className="card">
            <button
              onClick={() => setShowWeightHistory(!showWeightHistory)}
              className="w-full flex items-center justify-between"
            >
              <h2 className="font-semibold text-gray-900 dark:text-white">Weight History</h2>
              <span className="text-sm text-gray-500 dark:text-gray-400">
                {weightEntries.length} {weightEntries.length === 1 ? 'entry' : 'entries'}
              </span>
            </button>

            {showWeightHistory && weightEntries.length > 0 && (
              <div className="mt-3 space-y-2 max-h-80 overflow-y-auto">
                {weightEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="py-2 border-b border-gray-100 dark:border-gray-700 last:border-0"
                  >
                    {editingEntry === entry.id ? (
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          <div className="flex-1">
                            <label className="text-xs text-gray-500 dark:text-gray-400 mb-0.5 block">Date</label>
                            <input
                              type="date"
                              value={editDate}
                              onChange={(e) => setEditDate(e.target.value)}
                              className="input text-sm py-1.5"
                            />
                          </div>
                          <div className="w-28">
                            <label className="text-xs text-gray-500 dark:text-gray-400 mb-0.5 block">Weight ({weightUnit})</label>
                            <input
                              type="number"
                              step="0.1"
                              value={editWeight}
                              onChange={(e) => setEditWeight(e.target.value)}
                              className="input text-sm py-1.5"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="text-xs text-gray-500 dark:text-gray-400 mb-0.5 block">Notes</label>
                          <input
                            type="text"
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            placeholder="Optional notes..."
                            className="input text-sm py-1.5"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={handleCancelEdit}
                            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                          <button
                            onClick={handleSaveEdit}
                            className="p-1.5 text-primary-600 hover:text-primary-700 dark:text-primary-400 transition-colors"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-gray-900 dark:text-white">
                              {Math.round(kgToDisplay(entry.weight, unitSystem) * 10) / 10} {weightUnit}
                            </span>
                            <span className="text-sm text-gray-500 dark:text-gray-400">
                              {format(parseISO(entry.date), 'MMM d, yyyy')}
                            </span>
                          </div>
                          {entry.notes && (
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 truncate">
                              {entry.notes}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 ml-2">
                          <button
                            onClick={() => handleStartEdit(entry)}
                            className="p-1.5 text-gray-400 hover:text-primary-500 transition-colors"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => deleteWeightEntry(entry.id)}
                            className="p-1.5 text-gray-400 hover:text-red-500 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {showWeightHistory && weightEntries.length === 0 && (
              <p className="mt-3 text-sm text-gray-500 dark:text-gray-400 text-center py-2">
                No entries yet. Log your first weight above!
              </p>
            )}
          </div>

          {/* Empty state for chart */}
          {bodyWeightData.length === 0 && (
            <div className="text-center py-4">
              <p className="text-gray-500 dark:text-gray-400 text-sm">
                Log your weight to see trends on the chart
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
