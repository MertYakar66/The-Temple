# Athlete assistant and dated programs

Implementation on `claude/athlete-assistant-k4m7`, October 4, 2026. The website
was deployed on October 5 with user approval; source changes remain uncommitted
and unmerged. Integration Firestore rules were also deployed with earlier
approval, but Cloud Functions and physical iPhone verification remain pending.
See `IPHONE_CALENDAR.md` and `INTEGRATION_VERIFICATION.md`.

## Product flow

Home → Programs → Create → name the program → build days and exercises → duplicate
or add weeks → Save → Schedule. Programs is also prominent on the Workout page.
Built-in programs can be copied into an editable personal program. The editor
supports up to 52 weeks and seven days per week, exercise ordering, rest days,
sets, rep ranges, AMRAP, hybrid prescriptions such as 3/3, timed holds such as 30s,
RIR, rest, notes, and substitutions. Empty weeks are explicitly called out before
scheduling. The built-in PowerBuilding program is copied row for row from its source
PDF, including the Week 10 max test (option A) and the Week 11 deload; see
`docs/programs/powerbuilding-5-6x-verification.md`.

Choose a start date and weekdays. iPhone Calendar supplies the time from an
existing Workout occurrence after sync; no time or duration is requested.
Each program week
occupies seven local calendar days from the start date. Workout days are assigned
in order to the selected weekdays; empty rest days do not consume slots. If more
weekdays are selected than a week needs, later slots stay empty. The dialog previews
the first week and requires acknowledgment before replacing an existing schedule.

Home greets the athlete by first name and local date, surfaces today's workout,
resumes an existing session, shows other calendar events and time conflicts, and
links to missed sessions. Dates refresh after midnight and on window focus.
Completion requires finishing a workout containing at least one completed set.
The finish confirmation calls out unfinished sets. Cancelling/empty workouts do
not complete the scheduled occurrence. Completing week 1 never marks week 2 done.

Missed workouts **do not shift the program** (the user's selected policy). Open
the dated workout to reschedule only it, skip it, restore it, or train it now.
Starting a future session requires an explicit confirmation. Repeating a program
creates a fresh run while retaining prior workout history. Completed occurrences
open their actual logged date in History. Deleting that log removes its completion.

Nutrition's user-configured training-day calorie/protein adjustments are consistent
across Home, Diary, History, and Progress. Today/future use the active schedule;
past days use actual logged training. Skipped sessions do not increase targets.

## Data contracts

- `useStore` persist version **5** added `customPrograms` and `trainingPlans`. Version
  **6** permits null timing for date-only plans and normalizes missing timing fields. Both
  are included in types, reset, cloud projection, cloud load, and AuthContext's
  subscription equality check. No Firestore paths or rules changed.
- Each plan snapshots the workout prescriptions at scheduling time. Editing the
  library template does not rewrite a current run on its own. When a **built-in**
  program (code-shipped, weeks only ever appended) differs from the active plan,
  Programs offers **Update upcoming workouts** (`refreshTrainingPlan`,
  `refreshPlanFromProgram` in `utils/training.ts`). It previews the change first, then
  refreshes only upcoming, not-started, uncustomized workouts in place (same ids, dates
  and titles, so completion links, the calendar and Siri stay stable) and adds program
  days the plan never had on the plan's inferred training days (moving to the week's
  next free training day on a collision, reporting anything it cannot place). Past,
  missed, logged and in-progress workouts are never touched. Plans of custom programs
  are not refreshed — deleting a week there shifts indexes — so "schedule again to use
  edits" still applies to them.
- The workout logger's "Last time" panel (`utils/previousSession.ts`) reads the latest
  completed session containing the exercise (by date, completed sets only) and shows
  each set with reps, kg, %1RM and logged RIR. Its prescription is recovered from the
  session's `routineTarget` plus the `"RIR: x | Last set: y | note"` notes string, so
  no session field was added; keep that notes format (`formatBlockNotes`) stable.
- Sessions carry optional `origin` (program/block/week/day and nullable
  plan/workout IDs). Completion derives from completed sessions, not a duplicate
  boolean. Legacy `completedBlockDays` is retained for compatibility but no longer
  drives completion badges; old ticks are not fabricated into workout logs.
- `useAppCalendar` projects plan occurrences as `training-<workoutId>` events in
  the read-only `temple-training-plan` calendar. Views, search, and Home use this
  projection; no second copy is written to the calendar document.
- Calendar persist version **2** adds `settings.showTrainingSchedule` (default
  true). Calendar management can hide the projection. The workout assistant still
  knows the athlete's plan when calendar visibility is off.
- Stopping/replacing a plan archives it. Future unfinished entries disappear;
  prior completed history remains. A live session must finish/cancel before its
  schedule is stopped or replaced.
- Timed sets carry `durationSeconds` with `reps: 0`, and their exercise carries
  `trackingType: 'duration'`. They render seconds in active and historical views
  and do not generate rep PRs or inflate weight × reps volume.
- Source exercise names are matched exactly unless an explicit library ID is
  selected. Similar lifts must not silently merge their history.

## Calendar and timer corrections

Client recurrence honors selected weekdays, count/date ends, monthly day or nth
weekday anchors, and years with missing dates. Invalid monthly dates are skipped
rather than clamped and drifting. Old daily series remain visible beyond 500 past
occurrences. Edited occurrences replace originals; soft-deleted exceptions hide
only their occurrence. Deleted series suppress their exceptions too. Generated
occurrences resolve in detail/edit routes. Editing the master states its series
scope; editing a generated occurrence creates an exception.

Rest timers use the exercise's rest duration, distinguish seconds from minutes,
restart for each newly completed set, and do not restart on undo. Elapsed time is
calculated against the clock so background throttling does not prolong the timer.
Controls have accessible labels and the timer leaves Finish Workout visible.

## Verification and boundaries

Final local gates: `npm run lint`, `npm run build`, and `npm test` passed;
**151 tests across 17 files** (31 more than the 120-test baseline). The global
npm shim on this machine is broken, so commands used the installed Node/npm CLI
under `C:\Program Files\nodejs`. Vite's build emitted only the existing outdated
Browserslist-data notice. `git diff --check` passed.

New store, calendar, timer, and real-component workflow tests run without Firebase.
They cover create/edit/duplicate, scheduling, Home start/resume, finish, next-week
rollover, independent rescheduling, fresh runs, migration, cloud/reset round trips,
Firestore-safe built-in copies, subscriptions, invalid values, and advanced targets.

Mobile browser inspection uses the ignored `output/playwright/athlete.html` fixture
at localhost. It renders production components with disposable in-memory stores,
sample data, and no AuthProvider/cloud writes. Native browser confirmation handling
stalled one preview tab; the finish confirmation is covered by the component test.
Live sign-in, production Firestore round trips, device notifications, and Siri
deployment are not covered by this local preview.

The existing one-document workout storage design still has a finite capacity.
Local JSON measurements with both built-in schedules were approximately 228 KB
before adding real workout history or personal library copies; long-term history
partitioning remains a separate storage improvement.

The subsequent iPhone/Siri work now consumes dated plans and expands server
recurrences, with a private workout subscription and appointment Shortcut bridge.
See `IPHONE_CALENDAR.md` for its separate verification and device acceptance.
Calendar timezone override semantics remain a separate concern.

## Next useful assistant features

1. **Progression review:** after a session, compare actual reps and RIR with the
   prescription and previous matching lift. Offer an explainable next-session
   target; require the athlete to apply it.
2. **Time-budget mode:** ask how many minutes are available and propose an edited
   session preserving the athlete's priority lifts, showing what was removed.
3. **Weekly review:** compare planned, completed, skipped, and missed sessions;
   include volume and performance trends and let the athlete adjust the next week.
4. **Recovery check-in:** optional sleep, soreness, and readiness notes beside
   performance trends, with reversible adjustments rather than automatic program shifts.
5. **One assistant across surfaces:** share the dated-plan/recurrence projection
   with Siri and later notification delivery so all entry points agree.
