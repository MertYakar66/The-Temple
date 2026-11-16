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

Both registered Powerbuilding entries now apply the requested replacements
throughout all 11 weeks, including standalone Pendlay Row and the abbreviated
Incline DB Curl (21s). There are 49 changed exercise rows. Loading fields,
week/day order, rest periods and the 21-rep protocol are retained. Coaching
notes and substitution lists also use the replacement names. The PDF source
remains available in code as `powerbuildingSourceProgram`, not as a selectable
unmodified program. Existing `powerbuilding` / `powerbuilding-v2` IDs stay stable.

Saved active-plan snapshots and customized Powerbuilding weeks are corrected
on load. After cloud hydration and sync subscription, an idempotent store action
persists corrections to the existing workout document. Local hydration applies
the same correction. Dates, workout IDs, loading and set comments are preserved.
Completed history, completed scheduled snapshots, archived plans and unrelated
programs are untouched. An unlogged in-progress exercise receives its replacement
identity; an exercise with completed sets retains the movement actually logged.
There is no new persisted key, schema version or Firestore path.

Replacement correction verification: lint, production build and all 267 tests
pass. Regression coverage scans both programs for old exercise references and
checks saved-plan/local/cloud repair, sync after hydration, idempotence, explicit
exercise IDs, completed-history protection, and preservation of dates and comments.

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

## Compact workout layout

The approved mobile design combines adjacent rows of the same exercise and
tracking type into a single card. One card is expanded at a time. Top/back-off
prescriptions and suggestions remain separate, while all their sets appear in
one compact grid: set, last performance, weight, reps/seconds, comment, done.
Grouping is presentation-only: original exercise IDs, set IDs and set positions
remain intact. Non-adjacent repeats stay in place so supersets are not reordered.

Previous results use the corresponding historical row and original set index;
skipped sets display a dash. Ambiguous fallbacks and incompatible top/back-off
or duration/repetition rows are not used as inline comparisons. Full completed
history, previous targets/RIR/comments, current coaching notes and the 1RM basis
are available under Details. Repeated identical targets use occurrence to break
matching ties, so separate rows do not both inherit the first historical row.

Each set has a comment icon, filled when a comment exists. It opens the comment,
RIR and remove-set controls. Comments and RIR remain editable after completion;
weight/repetition edits still require undoing completion. Clearing a comment
writes `notes: null`. The existing optional field now accepts null; no stored
keys or slices change and older comments remain compatible. Add-set, goal and
remove-exercise actions are available from the exercise options menu.

Verification: lint, production build and all 261 tests pass. Regression checks
cover grouping without reordering, back-off edits reaching the correct source
IDs, historical skipped sets, identical targets, duration/imperial display,
completed-set comment editing, null clearing and cloud hydration. The actual
components were inspected at 320px and 390px with no horizontal overflow, and
in dark mode. The comment/RIR workflow was exercised in an isolated local
fixture with no authentication or Firestore sync.
