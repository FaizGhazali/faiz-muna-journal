# Ledger complete: Firestore rules

On request (22 Dec 2026) the changes below were applied to `firestore.rules` itself; `firestore.proposed.rules` here is the same
file, kept for the isolated check (`firebase.ledgerrules.json`, its own port 8087, demo project id). Hosting deploys on push to
main; rules don't (deploy.yml): run `npx firebase deploy --only firestore:rules` once signed in. The permissive dev rules were
never used as evidence.

## Release dependency

The new screens work on today's production rules, because every new collection falls under the shared catch-all (either
person may write). Two things are different:

1. **Refused today (needs this patch to work):** two household links change a field on the *other* person's Ledger item, which
   the `ledgerTxns` rule refuses: linking a statement's card payment to a recorded transfer (`transfer`) and matching the
   other person's purchase to an adjustment (`adjustment`). The app shows "the journal refused" and nothing half-saves; the
   same person's own items work. The patch adds these two fields to the household-job list.
2. **Client-only today (the patch enforces it):** "only the owner changes a personal account / personal goal", "only who
   recorded it undoes a transfer or withdrawal", "history is never deleted", "each person sets only their own favourite" and
   "recorded as yourself". On production rules the app keeps to these, but the database would not stop a modified client.

Nothing in the patch loosens an existing rule: the catch-all only loses collections, and `ledgerTxns` gains two fields.

## Evidence (22 Dec 2026, local)

```
JAVA_HOME=<JDK 21+>  # firebase-tools 15 refuses Java 17; Android Studio's bundled JBR (25) was used
npx firebase emulators:exec --config docs/ledger-complete/firebase.ledgerrules.json --project demo-ledger-rules \
  --only firestore "node docs/ledger-complete/rulestest.ledger.mjs"
```

- Proposed rules: **42 of 42 as expected**.
- The same 42 checks against production `firestore.rules`: 23 of 42 — the 17 "deny" checks above pass through (client-only
  today) and the 2 household links are refused.
- The repo's own `npm run rules:test` on production rules: **120/120** (unchanged).

## Backup restore

`core/owner.js` (OWNED / SHARED_OR_OWNER, used by backup restore) follows the same owners: accounts by `owner`, goals by
`scope` (missing = shared), transfers / adjustments / goal moves by `by`, favourites by id. Test: tests/ledgercomplete.test.mjs.
