# Runbook — Rotate the Siri token

Siri tokens authorize read access to cloud briefings. New Shortcuts send the
`X-Siri-Token` header; legacy `?token=` URLs also work.

Settings → Siri Integration → **Replace Siri key** creates a new 128-bit random
key. A Firestore transaction removes the old index and writes the new index and
`users/{uid}/data/siriConfig`. Existing keys are not lost if the transaction fails.
Copy the new key into every Shortcut's header (or legacy URL).

**Disable Siri connection** atomically removes the config and index. Functions
validate both on every request; there is no warm authentication cache or revocation
lag. Calendar subscription/import credentials are separate and unaffected.

After restoring a backup, rotate keys: recovery can reactivate old credentials.
See [iPhone integration](../IPHONE_CALENDAR.md) for calendar credential rotation.
