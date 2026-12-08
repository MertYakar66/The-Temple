# Plan: block restart (Dec 7, 2026) and a morning cardio tracker

**Status:** implemented on this branch (uncommitted work committed 2026-12-07). Reference: `docs/programs/cardio-tracker.md`. Pushed and deployed to Hosting on 2026-12-07 at the owner's request; merged into `main` on 2026-12-08.
**Branch:** `claude/cardio-restart-w9t3`, created from `claude/workout-reference-m4p8` @ `e3fc018`, which is the build that is live.
**Context:** the owner trains twice a day, with cardio in the morning and lifting in the evening. Today, Mon 2026-12-07, is Week 1 Day 1 of a new PowerBuilding run.

---

## A. Restart the block: no code needed

`scheduleProgram` already does what is needed:
- It builds a fresh dated plan from the chosen start date.
- It archives the old run instead of deleting it.
- It never touches logged sessions, PRs, 1RMs or week customizations.

To restart: Programs → Your library → the program shown on the "Your active schedule" card → Schedule program. Leave the start date as today and "Follow the program's rest days" on, tick "Replace my active schedule", then press Use this schedule.

Result (computed with `buildTrainingPlan`, matching `powerbuildingSchedule.test.ts` shifted by +21 days):
- 56 workouts, Mon 2026-12-07 to Fri 2027-02-19.
- Full Body weeks: Mon, Tue, Thu, Fri, Sat.
- Upper/Lower weeks: Mon–Sat.
- W10 max tests: Mon, Wed, Fri. W11 deload: Mon, Tue, Thu, Fri.

Guards, which the owner should know:
- **Open session:** a session in progress blocks the restart (`useStore.ts:610`).
- **Tonight's lift already logged:** if tonight's lift was already logged from the old plan, the new W1D1 still shows as due. Sessions cannot be re-linked.
- **1RMs:** W1 suggested weights come from Progress → Main lift PRs · 1RM. Update those first.
- **Other devices:** the live build still has the stale-snapshot replay (fixes `1c0a67a`/`3ed0bfd` are unmerged). Restart on the phone, with other devices and tabs closed. Reload them only afterwards.

## B. Morning cardio tracker (code)

Design principle: cardio is its **own lane**. It is not inserted into the PowerBuilding plan. Putting it in the plan would:
- break the one-Workout-per-day iPhone slot (`training.ts:225`);
- break "Update upcoming workouts" (`training.ts:96-177`);
- inflate "X of 56 logged";
- let morning cardio complete the evening lift through Home's single Start button (`DailyBriefing.tsx:42` → `training.ts:203`).

1. **Library.** Add `Exercise.category?: 'cardio'` and lean cardio entries:
   - incline treadmill walk
   - treadmill run
   - outdoor run/walk
   - stationary bike
   - stair climber
   - rowing machine
   - elliptical

   Cardio rows keep `trackingType: 'duration'` and reuse `durationSeconds`. Old live-bundle clients can still read and tick them, since a new trackingType would fail at `useStore.ts:435`.
2. **Set fields.** Add optional, nullable fields to `WorkoutSet`: `distanceKm`, `inclinePercent`, `speedKmh`, `level`, `avgHeartRate`, `calories`.
   - Distance and speed are shown in km or mi depending on the profile.
   - Clearing a field writes `null` (invariants #1 and #10).
   - `updateSet` validates every field.
3. **Session marker.** Add `WorkoutSession.kind?: 'cardio'`; a missing value means lifting, so no existing session is rewritten. Cardio sessions have no plan origin, so they can never complete a PowerBuilding workout.
4. **Cardio plan.** Add a new persisted slice, `cardioPlan: { days: number[]; exercises: CardioTarget[] } | null`.
   - Each target has an exercise, target minutes, and optional distance, incline, speed and level.
   - It can be edited at any time, like a routine.
   - Adding it follows the 5-place rule and needs a store version bump (7 → 8) with a migration.
   - There is no new Firestore path: it lives in the workout doc.
5. **Home.** Show two cards: **Morning · Cardio** (Start / Resume / Done, with today's minutes and distance) and **Evening · Lifting** (today's PowerBuilding workout, unchanged).
   - Only one session can be open at a time, so the lifting card asks you to finish an unfinished cardio session first.
6. **Logger.** The same workout screen handles cardio rows:
   - The main row shows minutes, distance and done.
   - The set drawer shows incline, speed, level, average heart rate, calories and a comment.
   - No kg column and no rest timer.
   - You can add or remove sets and exercises, including ordinary exercises such as core work, exactly like lifting.
   - A cardio session can be dated earlier, for example to log this morning's session.
7. **Everywhere else.**
   - Cardio never creates lifting PRs or 1RM suggestions.
   - History shows a Cardio badge and the minutes and distance.
   - "Last time" works per cardio exercise.
   - Home's weekly stats split Workouts (lifting) from Cardio (sessions · minutes).
   - Nutrition training-day targets stay keyed to lifting.
   - The iPhone Calendar, Siri and writeback ignore cardio. Functions are undeployed anyway; their filters are updated so they stay correct later.

## C. Keep the workout document under Firestore's 1 MiB limit (recommended)

The owner's workout document was 383 KB of JSON on Oct 13 with 48 sessions. 105 KB of that was full exercise descriptions, instructions and tips copied into every logged row. Projected growth:
- the sessions logged since then;
- an archived plan per restart (about 75 KB);
- 56 more lifting sessions;
- daily cardio.

Together these put the document near or over 1 MiB around February. In the live build an oversized write fails silently (`firestoreSync.ts:100-102`), so **data would stop saving**.

Fix: sync sessions with a lean exercise copy (`id`, `name`, `muscleGroups`, `equipment`), and rehydrate the full details from the library on load. Nothing is lost, because the library holds the text. Ship this as a separate commit with its own tests. A read-only `npm run backup`, with the owner's OK, would measure the real size first.

## Verification

- Pre-finish gate: lint, build and all tests, plus new unit tests for every item above.
- An adversarial review workflow.
- Browser QA on the Firebase emulators with a disposable account, at 320 and 390 px and in dark mode. Production data is never touched.
- Deploy only on the owner's explicit go, after a backup.

## Deviations from this plan

- **Lean copies keep empty fields.** They retain `description: ''`, `instructions: []` and `tips: []`, plus `category`, so old cached bundles still see a valid `Exercise`.
- **No rehydration on load.** Nothing reads exercise text from session rows: screens use the library.
- **`currentSession` explicit nulls.** Found in review: `setDoc(merge: true)` deep-merges the nested `currentSession` map, so its optional keys are written as explicit `null` and stripped on load.
- **`cardioPlan` gained `enabled` and `updatedAt`.** `enabled: false` hides the Home card and the This Week line. `null` means the default plan.
- **Second cardio sessions start from the plan.** A cardio session started from Home uses the plan targets, and last time is shown beside each set. Only an exercise added mid-session carries over last time's machine settings, as lifting does.
- **Recent Workouts sorts by date.** Found in browser QA: backdating appended a past session at the top.
- **Stale `kind` from old cached bundles is guarded on load.** Found in review and confirmed against the real emulator merge. `currentSessionFromCloud` drops `kind: 'cardio'` from a loaded session that has a plan origin or a routine, or that lacks the cardio name. The functions' `isLiftingSession` treats origin or routine as lifting.
- **Program/routine rows that resolve to a cardio library exercise are timed.** Found in review: Done used to need reps that the cardio logger cannot enter.
- **One code commit.** The lean projection and the `currentSession` null handling share `cardio.ts` and the `kind` marker, so they ship with the cardio lane rather than as a separate commit.
- **Not done (pre-existing, out of scope):**
  - The bottom nav clips "Progress" at 320 px.
  - System dark mode only applies after Settings has mounted (`useDarkMode` lives in Settings).
  - Finishing an old open session records a multi-day duration.
