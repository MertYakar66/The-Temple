# Morning cardio tracker, block restart and lean session sync — December 7, 2026

The owner trains twice a day: cardio in the morning and PowerBuilding in the
evening. On Mon 2026-12-07 the block restarted as Week 1 Day 1. Branch:
`claude/cardio-restart-w9t3`, created from `claude/workout-reference-m4p8` @
`e3fc018`, the build that was live. Plan and deviations:
`docs/plans/cardio-tracker.md`.

## Block restart (no code)

`scheduleProgram` already restarts a block:
- It archives every active plan; nothing is deleted.
- It builds a new dated plan.
- It leaves logged sessions, PRs, 1RMs and week customizations untouched.

How to restart:
1. Programs → Your library → *Powerbuilding · Revised Block* → Schedule program.
2. Week 1 starts = today. Leave "Follow the program's rest days" on.
3. Tick "Replace my active schedule", then press Use this schedule.

The result is 56 workouts, Mon 2026-12-07 to Fri 2027-02-19. An open session
blocks the restart: finish it first (Finish, not cancel).

## Cardio as its own lane

Cardio is never inserted into the PowerBuilding plan. Putting it there would:
- break the one-workout-per-day iPhone slot;
- break "Update upcoming workouts";
- inflate "X of 56 logged";
- let morning cardio complete the evening lift.

How cardio is modelled instead:

- **Session marker.** `WorkoutSession.kind?: 'cardio'`. A missing value means lifting, so no existing data is rewritten. Cardio sessions never get a plan `origin`.
- **Rows.** Rows use `trackingType: 'duration'` and `durationSeconds`, so an old cached bundle can still read and tick them.
- **Optional set fields.** `distanceKm`, `inclinePercent`, `speedKmh`, `level`, `avgHeartRate` and `calories` are all `number | null`.
  - `updateSet` validates them against `CARDIO_LIMITS` in `src/utils/cardio.ts` and ignores an invalid update.
  - A cleared field is written as `null` (invariants #1 and #10).
  - Distance and speed are stored in km and km/h, and shown in km or mi per the profile.
- **Library.** Eight entries with `category: 'cardio'`: incline treadmill walk, treadmill run, outdoor run, outdoor walk, stationary bike, stair climber, rowing machine and elliptical.
- **Plan slice.** The new persisted slice is `cardioPlan: CardioPlan | null`. `null` means the default: every day, Incline Treadmill Walk, 30 min, 10%, 5 km/h.
  - Edited at `/cardio`: days, up to 10 exercises, minutes, and optional distance, incline, speed and level.
  - Follows the 5-place rule; the workout store is at **version 8**.
  - There is no new Firestore path.
- **Home.** A *Morning · Cardio* card sits above the *Evening · Lifting* briefing, with these states:
  - Start
  - Resume
  - Done (minutes and distance, Review, Log another)
  - Log cardio on off-days

  Only one session can be open at a time. The lifting hero says "Finish your morning cardio first" while cardio is open.
- **Logger.** The same workout screen is used for cardio.
  - The main row shows minutes, distance and Done.
  - The drawer holds incline, speed, level, average heart rate, calories, the comment and Remove set.
  - There is no kg column and no automatic rest timer.
  - A cardio session can be backdated: the Date field accepts any day up to today.
  - Any library exercise, such as core work, can be added to a cardio session.
- **Elsewhere.**
  - Cardio never creates PRs or 1RM suggestions.
  - History shows a Cardio badge with minutes and distance.
  - Progress counts lifting only and adds a Cardio card.
  - Home's This Week line reads "Cardio: N sessions · M min · D km".
  - Recent Workouts is ordered by date, so a backdated log sits on its own day.
  - Nutrition training-day targets, iPhone Calendar, Siri and writeback ignore cardio. Functions are still undeployed.

## Lean session sync (Firestore 1 MiB limit)

Every logged row used to embed a full copy of the exercise, including its
description, instructions and tips. That text was about 126 KB of the owner's
595 KB document. `getCloudSyncData` now ships each session with an empty
description, instructions and tips; `leanSession` caches the result.

Nothing reads that text from session rows, because screens look exercises up
in the bundled library. So no rehydration step is needed, and nothing is lost.

`currentSession` is a nested map, and `setDoc(merge: true)` deep-merges nested
maps. `cloudCurrentSession` therefore writes `origin`, `routineId`, `notes`,
`kind` and `endTime` as explicit `null`, so a stale key from a replaced session
cannot survive. On load, `stripNullSessionKeys` removes them again.

A cached pre-cardio bundle writes its lift without a `kind` key, so the merge
can leave `kind: 'cardio'` on that lift. `currentSessionFromCloud` drops the
marker from any loaded session that has a plan origin or a routine, or that
lacks the cardio name. The functions' `isLiftingSession` applies the same
origin/routine rule. The cloud copy is repaired on the next write.

Measured on the emulator copy, using Firestore's own size formula:

| Point in time | Size |
|---|---|
| After the restart (3 plans, 69 sessions) | 576 KB (55% of 1 MiB) |
| Projected end of block, Feb 19 (+55 lifts, daily cardio) | ~850 KB |
| End of block without the lean copies | over 1 MiB |

The largest slice is now `trainingPlans` at 269 KB. Each restart archives a
plan of about 100 KB, so another restart or a second block needs a follow-up:
move archived plans out of the workout document.

## Release

Deployed to Hosting on 2026-12-07 at 17:32:31 UTC, at the owner's request.
- **Source:** commit `0f04978`; the branch was pushed to origin and merged into `main` on 2026-12-08.
- **Backup:** a read-only production backup was taken first, `backups/20261207_173139_backup.json`. The owner's data was unchanged since the rehearsal snapshot.
- **Bundle checks:** the Firebase config is present, there are no emulator hosts, and the cardio code is included.
- **Live files:** all 18 checked files match the build byte for byte, and pages are served with `Cache-Control: no-cache`.
- **Smoke test:** a signed-out load of `/cardio` redirects to sign-in with no console errors.
- **Not deployed:** Functions and Firestore rules (billing is still disabled).

The first sync from the new build rewrites the workout document with lean sessions.

## Verification

- `npm run lint` and `npm run build`.
- All unit tests, including new cardio, store, sync, AuthContext, Home, History, Progress, editor and logger tests.
- Functions build and tests.
- An adversarial multi-lens review (data, lifting, cardio, UX/functions), each lens checked by a skeptic. Confirmed findings, all fixed:
  - stale `kind` after an old-bundle merge, reproduced against the real emulator;
  - a dead Done on cardio rows in programs;
  - no minus key for incline on iPhone.

  The slim-card tap overlap and the Siri wording were refuted as bugs; both were polished anyway.
- Playwright rehearsal on the Firebase emulators, seeded with a copy of the owner's workout and diet docs taken from a read-only backup. Production was never written. Checks:
  - finish the open Nov 24 session;
  - restart: 56 workouts, old plans archived, history and PRs unchanged;
  - cardio with every metric;
  - no PRs from cardio;
  - Home done state;
  - a backdated cardio log;
  - the evening lift resolves to the new W1D1;
  - the cloud doc is lean.

  Screens were checked at 390 px and at 320 px in dark mode, with no horizontal overflow and no console errors.
