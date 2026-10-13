# Modules

Per-module file map and gotchas. For data flow see `ARCHITECTURE.md`. For invariants and the
rules-of-the-road that bind every store/page/component see `DATA_POLICY.md`.

## Workout

**Local athlete-assistant branch:** also includes `Programs`, `ProgramEditor`,
`ScheduledWorkout`, and `DailyBriefing`. `customPrograms` / `trainingPlans` are
persisted at workout version 5; sessions link to dated occurrences and replace
manual completion ticks. Calendar renders a derived workout-plan calendar. See
`ATHLETE_ASSISTANT.md` for the current flow and data contracts (not yet deployed).

**Pages:** `Workout`, `Routines`, `RoutineEditor`, `RoutineDetail`, `Exercises`, `Progress`,
`History`, `WorkoutTemplates`, `Blocks`.

**Components:** `components/workout/{ExerciseSelector,RestTimer,SetRow,WorkoutExerciseCard,
RoutineGroupEditModal}.tsx`, `components/blocks/{BlockExerciseEditModal,BlockDayAddModal}.tsx`,
`components/exercises/ExerciseDetail.tsx`.

**Store:** `useStore` (the big one — 950 lines).

**Key concepts:**
- `WorkoutSession` — one logged session, has many `WorkoutExercise`s, each with many `WorkoutSet`s.
  `currentSession` is the in-progress session; `workoutSessions` is the completed history.
- `Routine` — template for a session. Optional `program` field groups routines (e.g., "PPL" or
  "Min Max"). `dayOfWeek: number[]` for scheduled days (0=Sun..6=Sat).
- `Block` — Jeff Nippard block programs: the "Min Max" 12-week (`src/data/minMaxProgram.ts`) and a
  "PowerBuilding" program. Default program data is read-only, but users can override per-week via
  `BlockCustomizations.weekOverrides` keyed `${blockIdx}-${weekIdx}`. `getBlockWeekDays(blockIdx,
  weekIdx)` returns override or falls back to default. Per-workout done-tracking marks individual
  block workouts complete.
- `PersonalRecord` keyed by `(exerciseId, reps)`. `checkAndUpdatePR` fires on workout end.
- `newPRs` is a buffer for the celebration modal (`<PRCelebration />` mounted in App.tsx). Cleared
  by `clearNewPRs()`. Not synced (ephemeral).
- `ExerciseGoal` — user-defined target weight/reps/RIR/notes for an exercise. Shown as a
  prescription in the workout card. `getLastWorkoutForExercise` shows the previous performance
  inline.
- Weights stored in **kg** internally always. Display unit comes from `user.unitSystem`. Convert
  via `src/utils/weight.ts`.

**Pitfall:** `addWeightEntry` deduplicates by date — adding a new entry on the same day replaces
the old one. `updateWeightEntry` if the user changes the date also dedupes.

## Diet

**Pages:** `Diet`, `DietLog`, `DietMeals`, `DietMealEditor`, `DietPlanDetail`, `DietWeekly`,
`DietSettings`, `DietFoodNew`, `DietRecipeEditor`, `TDEECalculator`.

**Store:** `useDietStore`.

**Key concepts:**
- `Food` — base item with macros per serving. Built-in (`src/data/foods.ts`) and custom.
- `Recipe` — combination of foods scaled by ingredient quantity, divided by `servings`. Macros
  are auto-calculated by `calculateMacros` helper on add/update.
- `Meal` — saved meal template (e.g., "My usual breakfast"), reusable in the log.
- `FoodLogEntry` — one logged item on a date with a `mealType`. `mealType` is a free string
  (custom meal names allowed), default reminders use `breakfast/lunch/dinner`.
- `DietGoals` — daily targets + training-day adjustments. Targets vary by training day via
  `getTargetMacrosForDate(date, isTrainingDay)`.
- `DietStreak` — protein hit + logging streaks, computed via `updateStreaks(date)`.
- `recentFoodIds` — MRU list to surface recently used foods in pickers.
- **Diet plans** — curated goal-based reference plans seeded in `src/data/diets.ts`, browsed at
  `/diet/diets/:id` (`DietPlanDetail`). The user's chosen plan is the `activeDietId` persisted
  slice (persist **version 2**; additive over v1). `logDietMeal(meal, date)` one-tap-logs a
  plan meal as a synthetic `type: 'meal'` food-log entry (no saved `Meal` id; empty items). As a
  persisted slice, `activeDietId` lives in all five mirror places — remember the
  `AuthContext.startSync` diet equality check if you touch it.

**TDEE calculator** at `/tdee-calculator` is a Mifflin-St Jeor estimator, lives standalone.

## Calendar

**Pages:** `Calendar`, `CalendarEventDetail`, `CalendarEventEditor`, `CalendarManage`,
`CalendarSearch`, `CalendarSettings`, `CalendarInvitations`.

**Components:** `components/calendar/{DayView,WeekView,MonthView,UpcomingView,CalendarHeader,
EventChip,EventDetailPopover,QuickEventCreate,LocationAutocomplete}.tsx`.

**Store:** `useCalendarStore`.

**Key concepts:**
- `CalendarContainer` — a "calendar" (Personal, Work, Training default). User-created allowed.
  `isVisible` toggles display. `isReadOnly` for subscribed/holiday calendars.
- `CalendarEvent` — events belong to one calendar via `calendarId`. **Soft-deleted** with
  `isDeleted: true` — never hard-deleted. Always filter on read.
- Recurrence — `RecurrenceRule` supports daily/weekly/monthly/yearly with daysOfWeek, dayOfMonth,
  weekOfMonth (ordinal), and end conditions. Single-instance exceptions use `seriesMasterId` +
  `isRecurrenceException` + `originalDate`.
- `Attendee` + `Invitation` — invitation tracking, but actual delivery is not implemented
  (in-app only).
- `LocationAutocomplete` uses Google Places via `@googlemaps/js-api-loader`. Needs
  `VITE_GOOGLE_MAPS_API_KEY`. Falls back to free-text input if key missing.
- `DEFAULT_CALENDARS` array seeds three calendars on first load. `defaultCalendarId` in settings
  is `'cal-personal'`.
- Quick-create popover (`QuickEventCreate`) supports drag-to-create on MonthView/WeekView.
  `useFixed` positioning fix in commit `774de24` — popovers must use `position: fixed`, not
  `absolute`.

**Pitfall:** Memoize derived event lists per view. Commit `a0b971d` added memoization to all
three views — `DayView`, `WeekView`, `MonthView` — because filtering events on every render
on a month with many events caused jank.

## Siri

**Client:**
- `src/lib/siriToken.ts` — 128-bit random token, atomic rotation/revocation, load.
- `src/pages/SiriSetup.tsx` — copy key/endpoint, test response, named Shortcut setup.

**Server:** `functions/src/index.ts`. Each endpoint:
1. Validate token from header or legacy query against index AND current config, uncached.
2. Read `users/{uid}/data/{calendar,workout,diet}` via Admin SDK.
3. Format as conversational text.
4. Respond `{ text }` (Siri reads via "Get Dictionary Value" → "Speak Text" in the Shortcut).

**Timezone:** explicit invalid timezone returns 400. Omitted timezone uses stored
config; missing both returns 400. Dated programs take precedence over routines.

**iPhone Calendar:** `CalendarConnect` + `calendarConnection.ts` manage separate
subscription/import capabilities; `IphoneCalendarProvider` merges read-only live
snapshots into `useAppCalendar`. Backend `calendarConnection.ts` handles ICS/POST,
`assistant.ts` projects workouts, `agenda.ts` expands server recurrence. See
`IPHONE_CALENDAR.md` for cloud paths, limits, release and device acceptance.

**User docs:** `docs/siri-integration.md` walks through deployment + shortcut creation
in detail.

## Auth

**Page:** `Login`, `Signup`, `Settings` (account section), `ReauthModal` component.

**Module:** `src/contexts/AuthContext.tsx` (only place that calls Firebase Auth methods).

**Capabilities:**
- Email/password login + signup with email verification.
- Google OAuth via popup (mobile redirect was tried but had race conditions — see commits
  `724a713` → `a4b99c0` → `9866f34`).
- Password reset (`sendPasswordResetEmail`).
- Re-authentication required for sensitive ops (change password, delete account). Uses
  `ReauthModal` UI.
- Account deletion — re-auth → revoke Siri token → delete Firestore data → delete Auth user →
  clear localStorage. Order matters; the auth account must be the last thing deleted.

**Module:** `src/lib/authErrors.ts` maps Firebase error codes to user-friendly strings.
`src/lib/passwordValidation.ts` enforces password rules on signup.

## Onboarding

**Pages:** `Onboarding` (orchestrator).

**Components:** `components/onboarding/{Welcome,ProfileSetup,EquipmentSetup,ExperienceSetup,
GoalsSetup}.tsx`. Each is a step, `Onboarding` handles step state.

**Pitfall:** `user.onboardingCompleted` gates `<AppRoutes>`. Setting this true pushes the user
into the app. Don't set it true mid-flow.

## Layout / Navigation

`components/layout/{Layout,Header,BottomNav}.tsx`. `<Layout>` is an `<Outlet>` wrapper with
`<Header>` and `<BottomNav>`. Routes outside `<Layout>` (settings, editors, detail pages) get
no bottom nav — see `App.tsx` route structure.

Dark mode hook: `src/hooks/useDarkMode.ts`. Tailwind `dark:` classes throughout.

## Testing

For full discipline see `TESTING.md`. Quick orientation:

**Unit (Vitest + Testing Library)** — colocated `*.test.ts` next to source. Run `npm test`
(one-shot) or `npm run test:watch`. Coverage via `npm run test:coverage`. Setup file
`src/test/setup.ts` (includes an in-memory localStorage shim — Node 25 + Vitest 4 surface a
partial localStorage that breaks Zustand persist without it).

Existing tests:
- `src/utils/{date,weight,workoutMetrics}.test.ts` — utility-level coverage.
- `src/store/useStore.test.ts` and `src/store/useCalendarStore.test.ts` — Batch 1 null-emit
  invariants at the store layer (proof-of-fix for `b484873` etc., since the e2e equivalent is
  blocked).

**End-to-end (Playwright)** — `tests/e2e/*.spec.ts`. Configured against the Vite dev server
(`playwright.config.ts`). Workers: 1, Chromium only, sequential by design.

`tests/e2e/calendar-location-roundtrip.spec.ts` is active — it was `test.fixme()`'d while the
AuthContext `onAuthStateChanged` race wiped local writes; that race is fixed (audit C-1,
`docs/plans/fix-authcontext-race.md`). See `tests/e2e/README.md` for run instructions.
