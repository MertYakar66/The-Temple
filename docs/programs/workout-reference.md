# Workout reference and revised block — November 16, 2026

Progress has a manual **Main lift PRs · 1RM** panel for Bench Press, Squat,
Deadlift and OHP. Updating a value appends a dated record; the latest entry
drives workout suggestions. Clearing appends `weightKg: null`. These records
are separate from automatic PRs for completed sets, so a multi-rep record never
silently becomes a one-rep max.

`liftMaxes` is a new workout-store slice, persisted at version 7. The type,
reset, cloud projection, cloud hydration and AuthContext reference comparison
all include it. Older local and cloud state initializes it empty. No new
Firestore path or rules were needed.

Workout cards calculate exact percentage values and ranges from the selected
main lift. Main-lift variants in Powerbuilding have explicit mappings: paused
bench/deadlift use their main lift, squat walk-outs and low-bar squats use
Squat, and OHP/push press uses OHP. The basis is visible. Accessories with only
RIR targets receive no numerical suggestion. Actual set weights are never
filled or overwritten by a suggestion. Display units respect the profile.

Previous workout cards show the latest earlier completed session of the exact
exercise ID, with only completed sets as results. Targets and actual results
are displayed separately. Matching first considers prescription, then top-set
or back-off purpose, then position; changed targets are labeled. No fuzzy
matching transfers another variation's history. New replacement exercises may
therefore have no prior history until actually logged under that name.

`powerbuilding-v2` is a separate registered program. It applies the eight
requested name mappings to 40 rows, retaining the original loading fields,
week/day order and rest periods. Obsolete technique/substitution notes are
removed from changed movements; superset pairings are retained. Standalone
Pendlay Row, Incline DB Curl (21s), Dumbbell Shrug and Hyper / Hip Thrust remain.

The optional program-rest schedule uses offsets from each week's start:
five-day full-body `[0,1,3,4,5]`, six-day upper/lower `[0,1,2,3,4,5]`,
three max-test sessions `[0,2,4]`, four deload sessions `[0,1,3,4]`.
The 11-week block contains 56 dated workouts. Existing schedules are archived
through the normal app flow when replaced, not deleted. Calendar entries are
the existing projection of these plans; no unrelated calendar events change.

Verification: lint, production build and all 252 tests passed. Tests cover all
percentage rows, range parsing, units, clearing/hydration/migration, same-name
row matching, original-template preservation, all 40 replacements, calendar
dates/rest spacing, and the PR editor/workout display. A 390px browser preview
was visually inspected with no horizontal overflow. Hosting was deployed using
`firebase deploy --only hosting:myapp`; Firebase config was verified in the
bundle. Functions and Firestore rules were unchanged.
