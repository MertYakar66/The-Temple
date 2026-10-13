# Siri Integration Guide — TheTemple

The website and rules are released; deploy the updated functions before device setup.
See [iPhone integration](IPHONE_CALENDAR.md) for architecture, limitations and acceptance.

Local verification completed October 5, 2026. Public functions are unavailable
because the project has no billing and its Functions API is disabled. The owner
initially chose to keep this local, then authorized the website release only.
The public [iPhone setup guide](https://thetemple.web.app/iphone-setup.html) is now live.
See [verification and device checklist](INTEGRATION_VERIFICATION.md).

1. Open **Settings → Siri Integration**. Check your timezone and create a Siri key.
2. Under **What are we going to work out today**, copy the endpoint URL.
3. In Apple Shortcuts, create **Get Contents of URL** with that URL and method GET.
   Add header **X-Siri-Token** with your private Siri key.
4. Add **Get Dictionary Value**, key **text**, then **Speak Text**. On error,
   inspect the response's **error** value instead of speaking an empty value.
5. Name it **What are we going to work out today**. Run it once and allow access.
6. Say **Hey Siri, what are we going to work out today**.

The in-app **Test response** button shows the live server answer before creating a
Shortcut. It reads synced cloud data, not unsynced local changes.

Answers include today's date, dated program/day/week, completion and in-progress
sessions. Weekday routines are used only without an active dated plan. Missed
workouts remain on their original dates until you reschedule or skip them.

Additional named Shortcuts: **Temple daily briefing**, **Temple schedule** and
**Temple nutrition**. Each has its own endpoint and uses the same read-only Siri
key. The schedule/briefing includes imported iPhone appointments and outstanding
Reminders due today after the sync Shortcut has run; stale/missing imports are
flagged. Date-only programs never invent a start time. See Settings → iPhone Calendar.

A fresh, unique timed `Workout` occurrence supplies the workout time in Siri's
answer. Stale, ambiguous, deleted and all-day matches never supply a guessed
time. Nutrition answers use the same training-day calorie/protein adjustments
as the app, including a workout logged on a day without a plan.

Siri invokes the Shortcut's name; this is not open-ended conversational integration.
Some actions or permissions require unlocking the phone. Internet is required.

The server accepts a timezone query parameter; missing parameters use the stored
Siri timezone. Invalid or absent timezones return 400 rather than assuming UTC.
Legacy `?token=` URLs remain supported, but new setups use a header to keep keys
out of URLs. Never share the key. Rotation/revocation is immediate on the server.

Deployment: follow [release runbook](runbooks/release.md), including functions
build/tests and updated Firestore rules. The authenticated iPhone end-to-end check
must still be performed after publishing. [Apple's Siri guide](https://support.apple.com/en-ie/HT209055)
explains invoking a Shortcut by its name.
