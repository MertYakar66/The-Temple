# Runbook — Release / deploy

The Temple is one Firebase project: static hosting for the React app + Cloud
Functions for Siri. No backend server.

- **Firebase project:** `the-temple-f195e`
- **Hosting target:** `myapp` → site `thetemple` → https://thetemple.web.app
- **Functions region:** `us-central1` (Node 22)

**December 7, 2026:** website redeployed at the owner's request from branch
`claude/cardio-restart-w9t3` (commit `0f04978`, stacked on `claude/workout-reference-m4p8`
@ `e3fc018`, the Nov 16 build).
- **Changes:** the morning cardio tracker and a `cardioPlan` slice (workout store v8). Cloud sessions now sync lean exercise copies.
- **Backup:** `backups/20261207_173139_backup.json`, taken read-only first.
- **Live check:** 18/18 files match the build. Hosting only: Functions and rules unchanged. See `docs/programs/cardio-tracker.md`.

**October 20, 2026:** website redeployed at the owner's request from branch
`claude/ios-input-scroll-r7k2` (commit `a97ecff`, stacked on the October 13 branch):
16px minimum for text-entry controls on touch screens (stops iPhone focus zoom), bottom
bars hidden while typing, scroll-to-top on new screens. Hosting only; no data-layer change.

**October 13, 2026:** website redeployed at the owner's request from branch
`claude/athlete-assistant-k4m7` (PowerBuilding rewrite, "Last time" panel, plan update).
A read-only production backup was taken first (`backups/20261013_184802_backup.json`,
via `NODE_PATH=functions/node_modules node scripts/backup.cjs`, since firebase-admin is
not a root dependency). `firebase.json` now sends `Cache-Control: no-cache` for pages
so phones pick up a new release on the next open; hashed JS/CSS stay immutable.

**October 5, 2026 status:** the owner subsequently authorized website deployment.
Hosting version `a6fe7c40e0a0f66f` went live at 15:08 Europe/Istanbul, including
`/iphone-setup.html`. Billing and the Cloud Functions API remain disabled;
backend deployment and device acceptance remain pending. The website release
does not authorize a billing upgrade. Cloud Functions deployment requires the
owner to enable the Blaze plan first. Evidence and the remaining device checks
are in [INTEGRATION_VERIFICATION.md](../INTEGRATION_VERIFICATION.md).

CI (`.github/workflows/ci.yml`) runs the lint/build/test gate on pull requests, but it does
not deploy — run these release steps manually from a trusted machine signed in via
`firebase login`.

## Pre-flight (always)

```bash
npm run lint && npm run build && npm test
```

All three must be green. `npm run build` writes the production bundle to
`dist/` — the hosting `public` directory.

## Deploy the web app (hosting)

```bash
npm run build
```

**Verify the build carries Firebase config — before deploying.**
`npm run build` succeeds even when the `VITE_FIREBASE_*` env vars are missing
(no `.env` at the repo root, or an empty one): Vite silently bakes
`apiKey: undefined` into the bundle, and the deployed site loads to a blank
page (`auth/invalid-api-key`). `npm run lint` / `npm run build` cannot catch
this. Confirm the config is actually in the built bundle:

```bash
grep -c "firebaseapp.com" dist/assets/*.js   # must be > 0  (authDomain baked in)
grep -c "apiKey:void 0"   dist/assets/*.js   # must be 0    (apiKey real, not undefined)
```

If `firebaseapp.com` is `0`, or `apiKey:void 0` is non-zero, the build has no
Firebase config — `.env` is missing or empty. **STOP — do not deploy.** Fix
`.env` at the repo root, rebuild, and re-check.

Only when both checks pass:

```bash
firebase deploy --only hosting:myapp
```

## Deploy the Cloud Functions (Siri)

Only when `functions/` changed:

```bash
cd functions
npm install
npm run build && npm test
npm run deploy            # = firebase deploy --only functions
```

## Deploy Firestore security rules

Only when `firestore.rules` changed:

```bash
firebase deploy --only firestore:rules
```

## Notes

- `firebase deploy` regenerates `.firebase/` (a gitignored deploy cache) —
  leave it alone.
- The Siri function URLs are stable across deploys
  (`https://us-central1-the-temple-f195e.cloudfunctions.net/siri*`); a redeploy
  does not require users to re-pair Shortcuts.
