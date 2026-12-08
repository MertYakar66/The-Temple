# iPhone Calendar, Reminders and Siri

Implemented on `claude/athlete-assistant-k4m7`. Firestore rules and then the website
were deployed on October 5, 2026 with user authorization. Hosting version
`a6fe7c40e0a0f66f` includes the public [iPhone setup guide](https://thetemple.web.app/iphone-setup.html).
The new/updated Cloud Functions remain undeployed. A real Shortcuts round trip is still required.
Reading iCloud in a signed-in browser
verifies the user's data; it does not connect the PWA to iCloud.

On October 5, live API inspection confirmed billing disabled and Cloud Functions
API disabled. The owner initially chose **keep this local**, then separately
authorized the website release. Auth, Firestore rules and all
six endpoints were exercised together in local Firebase emulators with a disposable
account; this is not a physical iPhone verification. See
[integration verification](INTEGRATION_VERIFICATION.md) for evidence and setup.

## Calendar owns the time

Schedule a program by start date and weekdays. There are no start-time or duration
inputs. New planned occurrences persist `time: null, durationMinutes: null`, with
no hidden defaults. Existing version-5 timings are retained for compatibility.
Workout store version 6 normalizes missing timing fields to null.

A single imported event titled `Workout` (case-insensitive) on the training date
supplies its start/end time. The matching imported occurrence is represented once
in the app, as the training entry linking to the workout. Multiple calendar
matches or multiple active planned workouts on that date are not guessed. With
no matched slot, new plans are date-only entries. They do not produce fabricated
time conflicts. A repeating Workout event on a rest day does not create a session.

Rescheduling in Temple changes the planned date only. Change an event's time in
Apple Calendar and run sync again. Program order and missed dates stay fixed.

## Connection and device setup

Settings -> iPhone Calendar (`/settings/calendar`) contains the instructions for
**Sync Temple Calendar**. Create private credentials, then build the Shortcut on
the phone. No Apple password is collected by Temple.

**Test service connection** sends an authenticated GET to `appleCalendarImport`.
It confirms service/key acceptance without uploading or replacing a snapshot.
Its response reports timezone, last sync and reminders date, without event titles.
Only a successful POST from the phone confirms an iPhone snapshot was received.

Settings, Siri setup and Calendar setup share a sticky navigation header with a
direct Home link. Setup pages also link to Settings, including while connection
data is loading. Settings no longer uses browser-history Back, which could cycle
between Settings and a setup page instead of returning to the main app.

1. Find all events from explicitly selected calendars in a 30-day window (seven
   days back, 23 forward). This includes completed sessions synced later. Include
   recurring occurrences separately and do not truncate Find results.
2. Find Reminders due today across all lists. Include completion state; the app
   displays it but never completes or edits a reminder. Overdue items whose due
   dates are earlier are not included in the requested today-only scope.
3. POST both snapshots to `appleCalendarImport` with `X-Calendar-Token`.
4. Use the returned `workoutUpdates` to replace the Temple notes block on the
   exactly matching existing Apple event, **this occurrence only**. Preserve
   title, time, alerts, and notes outside the markers. Run twice to confirm
   idempotence and check the next recurrence stays unchanged before automating.

There is no native completed checkbox for Calendar workout events. The notes
contain `Completed`, the actual session date and main lifts (bench/squat/deadlift,
including variants) with completed sets/reps. If none of those lifts were logged,
the first three logged exercises are used. Unfinished sets are excluded; unequal
rep counts and timed sets remain distinct. Multiple finished sessions on the
same date are combined into one notes block. Matching uses the date actually
trained, even if a program session was originally planned on another date.

The response is an edit proposal for the device, not an acknowledgement from
Apple. A read-only event, missing/ambiguous match, or unavailable recurrence edit
capability leaves Apple unchanged. Shortcuts must independently find exactly one
event by calendar/title/start/end. Never apply a notes update to the whole series.
Deleting a Temple log does not erase notes previously written in Apple Calendar.

Home displays current-day reminders and the received timestamp. It distinguishes
no access/no snapshot, yesterday's snapshot, and a successful empty list. A
morning automation and a post-workout run keep data current. Cloud workout sync
must finish before the Shortcut requests summaries. The PWA cannot launch an
on-device Shortcut in the background. If the cloud upload is still pending, rerun
after it succeeds. Old appointment data is visibly marked cached/stale/expired.

## Existing subscription compatibility

`appleCalendarFeed` remains available to existing clients for legacy timed plans.
It keeps stable UIDs, completed labels and skipped cancellations. New date-only
plans are excluded so they do not duplicate the user's existing Workout events.
The new setup no longer asks users to add a subscription. Exclude any existing
TheTemple Workouts subscription from inbound events (even if renamed).

## Cloud contracts

- `users/{uid}/data/calendarConnection`: feedToken, importToken, timezone, createdAt.
- `calendarTokens/{sha256(token)}`: userId, scope feed/import, createdAt. Credentials
  are separate, random 256-bit capabilities; rotation/disconnect are transactional.
  Both the index and current owner config must match on every request. The import
  capability accepts snapshots and returns only its owner's workout summaries.
- `users/{uid}/data/calendarImport`: events, windowStart, windowEnd, syncedAt,
  reminders (array or null), remindersDate (YYYY-MM-DD or null). Reminders missing
  from older Shortcuts mean not received, not an empty current list.
- Imported events include sourceCalendarName; identity hashes source calendar,
  title and timestamps. Identical duplicate occurrences remain separate so they
  cannot silently defeat ambiguity checks. Removed events become soft-deleted.
- POST accepts JSON <=512 KB, <=500 events, a window <=32 days covering today,
  and <=500 reminders due today in the configured timezone. Each reminder has
  title, listName, ISO-offset dueDate and Boolean completed. remindersDate must
  equal today. Malformed uploads preserve the previous snapshot. Transactions
  recheck revocation and enforce a 30-second interval between successful uploads.
- Response: text, count, workoutUpdates. Each update contains calendarName, title,
  startDate, endDate, date, markerStart, markerEnd, notesBlock. No supplied userId
  is trusted. No event notes, attendees or locations are imported.
- Direct realtime imports remain outside Zustand and its debounced sync. Provider
  isolates users and cancels old listeners. Disconnect hides imports, soft-deletes
  events and clears reminders. Account deletion revokes keys and removes docs.
- No new Firestore paths or persisted store slices in this follow-up. Existing
  cleanup, rules, backup and restore cover the same integration documents. Backups
  contain private keys and personal data; rotate keys after restoring them.

Siri's workout answer uses dated program sessions without inventing a time for
unsynced slots. Schedule/daily briefing include imported appointments and today's
outstanding reminders, with missing/stale data explained. Siri has its own key.

## Verification and release

October 5 local checks after the connection fix: root lint and build, 171 tests in
21 files. The earlier functions build and 45 tests in 4 files passed; functions
were unchanged by the connection fix. Tests cover date-only scheduling/cloud round trips, unique
slot matching and duplicates, completed sets, actual training date, stable notes
blocks, today-only reminders, missing versus empty data, auth ownership and scope.
These do not prove an on-device Calendar edit or a deployed Firebase round trip.

The private-connection failure was reproduced as Firestore `permission-denied`.
The previously deployed rules allowed the owner user subtree but denied all
top-level calendar/Siri token documents. The current scoped rules passed 14
Firebase Rules API simulations covering ownership, unauthenticated access,
token shape/scope, unexpected fields, listing and deletion. With explicit user
approval, they were deployed to `the-temple-f195e` and read back to confirm an
exact match with the tested local source. No hosting or functions were deployed.
Calendar and Siri setup now validate/trim the timezone before saving and report
permissions, authentication and network failures separately. Six component
regressions cover these cases. Creating a real key after deployment and the
device sync round trip still need acceptance.

The subsequent navigation fix passed root lint/build and 176 tests in 22 files.
Five navigation regressions exercise the setup-to-Settings-to-Home flow, direct
entry to Settings and leaving a pending connection load.

Read-only iCloud browser check: Workout is in Gym, repeats daily, and October 5
shows 20:00-21:00. Reminders lists were accessible; no visible outstanding reminder
was due October 5 (older overdue entries remain outside this scope). No Apple
calendar event or reminder was changed by this investigation.

The rules and website deployments are complete. Release the remaining functions
following `docs/runbooks/release.md` after billing activation. Then verify on the phone:

1. One real snapshot receives appointments and today's reminders; empty lists
   show correctly. Change/move/delete an event and resync without duplicates.
2. A program day uses the existing Workout slot and opens its Temple workout.
   Check rest days, multiple same-name events, all-day and midnight boundaries.
3. Finish a workout, wait for cloud sync, run the Shortcut, inspect notes on that
   occurrence only. Run twice; check no duplicate block and tomorrow unchanged.
4. Test read-only calendars and permission/network errors without claiming success.
5. Ask Siri before/after completion; next week's workout remains pending.
6. Disconnect, confirm old credentials return 401, and switch users to check isolation.

Sources: [Apple Find actions](https://support.apple.com/guide/shortcuts/apd3c845e881/ios),
[Siri Shortcut names](https://support.apple.com/en-ie/HT209055),
[Shortcuts web requests](https://support.apple.com/en-ph/guide/shortcuts/apd58d46713f/ios).
