# Siri, Calendar and Reminders verification — October 5, 2026

## Current status

**Subsequent website release:** at the owner's explicit request, Hosting was
deployed October 5, 2026 at **15:08 Europe/Istanbul**. Live version:
`sites/thetemple/versions/a6fe7c40e0a0f66f`; release
`sites/thetemple/releases/1791202121109000`. The site and new public
[iPhone guide](https://thetemple.web.app/iphone-setup.html) are live. Functions,
billing and rules were not changed by this release. Billing and the Functions
API still report disabled. Physical iPhone setup remains pending.

Release preflight: lint/build and all 199 frontend tests passed. Production config
was present; no demo-project or local-test banner was bundled. All 92 build files
were uploaded. Eleven HTTP checks (app routes, guide, main assets and integration
chunks) returned 200 and matched the local build by SHA-256. Browser QA verified
sign-in with the existing dummy account, saved cloud data, Siri and Calendar setup
routes, and returning directly Home. Evidence: ignored
`output/playwright/hosting-release-verification.json`, `published-app-qa.png`,
`published-iphone-guide.png`, and `integration-service-status.json`.

Previous hosting version, retained for rollback:
`sites/thetemple/versions/5f6389d3cbf2a6c2`. No commit, push or PR was created.

## Earlier local verification

**Verified locally; not connected to a physical iPhone.** The owner chose to keep
this work local. Neither iPhone Shortcut is installed. No hosting, Functions,
billing or rules changes were deployed during this verification.

Read-only Google APIs reported:

- Project `the-temple-f195e`: `billingEnabled: false`.
- Cloud Functions API: HTTP 403, disabled/not previously used. Function inventory
  cannot be listed until that API is enabled.
- Latest hosting release: July 16, 2026, version
  `sites/thetemple/versions/5f6389d3cbf2a6c2`.
- Prior Firestore rules deployment remains separate from this local work.

Firebase requires Blaze to deploy Functions. The owner must enable billing before
a future public release; no payment details belong in this repository or chat.
[Firebase deployment prerequisite](https://firebase.google.com/docs/functions/get-started).

The backend runtime is now Node 22, matching local execution and CI. Google lists
Node 20 decommission for October 30, 2026.
[Runtime support](https://docs.cloud.google.com/functions/docs/runtime-support).

## What changed

- Calendar setup has a read-only **Test service connection**. It checks the key
  and endpoint without replacing the saved snapshot. A server check is explicitly
  separate from an iPhone import or successful edit in Apple Calendar.
- Siri takes today's time from a fresh, unique timed `Workout` event. It does not
  guess from ambiguous, deleted, all-day, invalid or stale snapshots.
- Siri nutrition and daily briefings include the same training-day adjustments
  as the diary, including unscheduled completed workouts.
- Setup errors distinguish a missing service, rejected key, network failure and
  structured server validation errors. Siri has links to run installed Shortcuts.
- Calendar imports reject future or expired windows, preserving today's saved
  snapshot rather than accepting a window that excludes the current time.
- A development-only emulator mode uses a fixed demo project and displays a
  synthetic-data banner. Production builds cannot activate this mode.

## End-to-end local evidence

Real Firebase Auth, Firestore and Functions emulators ran together, with actual
HTTP requests and the repository's Firestore rules. No mocked database or HTTP
handler was used in this smoke test. The dummy account and fixtures are local.

`npm run test:integration:local` passed **12 checks**:

1. Authenticated owner creates its own connection/configuration documents.
2. Authenticated connection GET succeeds without creating an import snapshot.
3. Missing and wrong-scope keys fail.
4. Siri returns today's dated workout without an invented Apple time.
5. Appointments and due-today reminders from multiple lists import atomically;
   a supplied foreign user ID cannot redirect the write.
6. All four Siri endpoints return the right workout time, appointments,
   outstanding reminders and training-adjusted nutrition.
7. Rapid uploads return 429; invalid data returns 400 and keeps the good snapshot.
8. Completing the scheduled occurrence immediately changes Siri's status.
9. Writeback targets one existing occurrence, contains only completed sets and
   preserves unrelated notes when its replacement rule is applied twice.
10. Date-only plans produce no duplicate subscription events.
11. Firestore rules deny cross-owner reads.
12. Removing the owner configurations immediately revokes both keys, including
    warm endpoint calls with still-existing token indexes.

Example answers from the disposable account:

> Today is Monday, October 5. We have Leg Day, week 1 of Local Strength Cycle,
> at 20:00. Open TheTemple when you are ready to start.

After completion:

> Today is Monday, October 5. You have completed Leg Day. Your training is
> complete for today.

The returned notes block contains `Completed · 2026-10-05` and
`Barbell Squat: 2 × 5`. The third, unfinished set is excluded. This proves the
proposal/text contract; it does **not** prove that Apple accepted an occurrence edit.

Browser verification on the separate local origin `http://localhost:4175` also
confirmed the calendar service-check success message and Siri's completed-workout
response. Evidence lives in ignored `output/playwright/`:

- `local-integration-results.json` — sanitized smoke results and example responses.
- `local-integration-account.local.json` — disposable emulator login; do not commit.
- `siri-local-verification.png` and `calendar-local-verification.png` — UI evidence.
- `integration-service-status.json` — sanitized read-only cloud status.

The Home view showed the imported appointment and both reminders with the correct
completion states. Its nutrition targets matched Siri (2800 calories / 200 g
protein). Calendar Day view showed exactly one completed Leg Day at 20:00–21:00.

Final gates: frontend lint/build passed, **199 frontend tests across 26 files**
passed, Functions build passed, **53 backend tests across 5 files** passed.
`git diff --check` passed. Production bundle inspection confirmed the configured
Firebase project and no demo-project string, local-test banner or missing API-key
configuration. No commit, push or PR was created.

## Reproduce locally

Requires Node 22, Java and Firebase CLI. Use the demo project exactly as written.
The emulator ports bind to loopback; no tunnel or public server is created.

```powershell
cd functions
npm run build
cd ..
$env:FIREBASE_EMULATORS_PATH = Join-Path $PWD 'output/playwright/emulators'
firebase emulators:start --config firebase.integration.json --project demo-temple-integration --only auth,firestore,functions
```

In another terminal:

```powershell
npm run test:integration:local
```

For the app, start a separate terminal with these process-local variables. Do not
replace the normal `.env` or reuse a personal-account browser origin:

```powershell
$env:VITE_USE_FIREBASE_EMULATORS = 'true'
$env:VITE_FIREBASE_PROJECT_ID = 'demo-temple-integration'
$env:VITE_FIREBASE_API_KEY = 'demo-key'
$env:VITE_FIREBASE_AUTH_DOMAIN = 'demo-temple-integration.firebaseapp.com'
npm run dev -- --host 127.0.0.1 --port 4175 --strictPort
```

Sign in using the ignored local account file. **Localhost URLs refer to the phone
itself when opened on an iPhone**; these test endpoints are not device setup URLs.

## iPhone acceptance after a future public release

1. **Siri first:** open the released app, Settings → Siri Integration, create a
   private key and press **Test response**. In Shortcuts create:
   **Get Contents of URL** (copied endpoint, GET, header `X-Siri-Token` with the
   private key) → **Get Dictionary Value** (`text`) → **Speak Text**. Name it
   **What are we going to work out today**. Run it once, then say that name to Siri.
   Verify the spoken date, workout, week and completed/in-progress status.
2. **Calendar import:** Settings → iPhone Calendar, create the connection and
   test the service. Follow **Build the Shortcut** to create **Sync Temple
   Calendar**. Include the **Gym** calendar and each other calendar to read;
   include all reminders due today across lists. Keep the `Workout` title.
   Run it, allow the requested permissions, then check **Last received**, Home,
   workout time and reminders against the phone.
3. **Writeback:** finish a workout and wait for Temple's cloud save. Add the
   documented notes step. Run sync and inspect today's existing `Workout` event:
   title/time/alerts and other notes stay unchanged; the Temple notes block has
   only completed exercises/sets. Verify **tomorrow's recurrence is unchanged**.
   If Shortcuts cannot target only the selected occurrence, skip notes writeback.
4. **Retry:** wait at least 30 seconds and run again. There must still be one
   notes block, with no duplicated workout event or notes.
5. **Refresh:** edit an appointment and complete a reminder in Apple's apps,
   run sync, then verify Home and **Temple daily briefing** agree. Check a rest
   day and the following week's workout; previous completion must not carry over.
6. Only then enable the preferred morning personal automation and an optional
   after-workout run. Temple cannot trigger the Shortcut in the phone background.

No installable Shortcut or iCloud sharing link has been produced or claimed.
The Shortcuts must be created and permissions accepted on an Apple device.
[Apple: run Shortcuts with Siri](https://support.apple.com/guide/shortcuts/run-shortcuts-with-siri-apd07c25bb38/ios),
[Apple: share a Shortcut](https://support.apple.com/guide/shortcuts/share-shortcuts-apdf01f8c054/ios).
