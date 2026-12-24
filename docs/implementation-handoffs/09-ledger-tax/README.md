# LHDN papers in OneDrive (amendment to the Ledger tax handoff, 24 Dec 2026)

Supersedes the handoff's opaque storage paths (`Ledger/TaxFiles/<year>/<case>/<evidence>`) and its "no automatic moves on YA change; organise at export". Everything else in the package still stands. Aim: if the journal and Firebase vanished, OneDrive alone still explains every claim.

## Folders and names (inside Apps › Our Journal)

```
Ledger/LHDN/YA2026/<Person>/01 - Employment | 02 - Lifestyle | 03 - Medical | 04 - Insurance | 05 - Education
                            06 - Sports | 07 - EPF & SSPN | 08 - Zakat | 09 - Others | 99 - Pending Review
Ledger/LHDN/YA2026/Filing/<Person>/Evidence-Index.csv, Relief-Summary.csv, Missing-Documents.csv, Reconciliation-Report.csv
Ledger/LHDN/Unassigned/<Person>/          (year not known)
2026-03-15_Machines_RM3999.00_Receipt_A81F92.pdf   (_2 for a second paper of the same kind)
```

Folders appear only when a file needs them. Not known is said: `Undated`, `UnknownIssuer`, `AmountUnknown`, `NoAmount`. Person folders come from the profiles, categories from `logic/lhdn/categories.js` (stable ids, a folder can be renamed from a given year on).

## Decisions

| Module | Does |
|---|---|
| `logic/lhdn/categories.js`, `folders.js`, `names.js` | classification, folder planning, file names (pure) |
| `logic/lhdn/evidence.js` | the evidence record, where a paper belongs, one reference per case (pure) |
| `logic/lhdn/indexes.js`, `migration.js` | the four CSV files, the dry run (pure) |
| `features/ledger/evidence/graphdrive.js` | OneDrive calls. No delete exists. New files refuse to replace; moves and rewrites use `If-Match` |
| `features/ledger/evidence/store.js` | `taxEvidence/{id}`, `taxStore/{person}[_<YA>\|_migration]`, transactions only |
| `features/ledger/evidence/engine.js` | upload, move, audit, indexes, migration, rollback |
| `features/ledger/evidence/papers.js` | the phone's queue, when to sync, what the pages show |

- **The file is known by drive id + item id**; names and paths follow the claim. Shared by several claims = one file, filed with the split's first claim, linked from all.
- **The operation id is the queue job's id**, kept before anything is sent. A retry looks for its own file (reference, size, fingerprint) before sending again.
- **A move writes its intent first** (`op`), then moves, then checks id, size and fingerprint, then updates the record and the claims' links. Links don't bump the claim's revision, so a review stands. No code here writes `ledgerTxns`.
- **Moved or renamed by hand** stays where it was put until the claim itself changes.
- **The payment's own receipt** is pointed at (`managed: false`), never copied, moved or renamed.
- **The first OneDrive used is written down**; another one is refused until "Use this one" is confirmed. Nothing moves between accounts.
- **Indexes** are the same text for the same facts, written by one phone at a time (lease + etag). A file someone edited is kept beside as "(changed by hand, kept …)".
- A claim's year may differ from its date only with a tick; "Not sure yet" is a category, goes to Pending Review and blocks the review.
- **A claim can't pass to the other person**: papers are private to their owner, and that needs consent that isn't built.

## Older files

Nothing is moved. Filing › **Preview older files** saves a CSV of what would go where (move, adopt, keep, missing, duplicate). `engine.migrate(rows, { approved: true })` and `engine.rollback()` run only from Filing's **Move older files…** (which counts them and asks) and **Put them back…**, on the owner's own phone. Each file has a checkpoint in `taxStore/{person}_migration` with its old and new place, so it can stop and carry on. Files also used by a payment are left alone.

## Releasing

1. Deploy `firestore.rules` first (needs a yes). Without them, the old catch-all lets both people read these records.
2. Then the hosting (a push to `main`).
3. On a real phone with a test receipt: add, correct the category, look in OneDrive.

## Going back

Put the previous hosting back. Files stay in OneDrive under their new names, and the claims' links keep working because they use item ids. Files still waiting on a phone are kept in the same queue, but the earlier code can't read jobs made by this version: let them go up first. Leave the rules and `taxEvidence` / `taxStore` in place. After a migration, run `rollback()` before going back.

## Tests

- `tests/lhdn.test.mjs`: the pure rules. `tests/lhdnengine.test.mjs`: the real engine, store and OneDrive addresses on a pretend OneDrive (`tests/fixtures/fake-onedrive.mjs`), cutting uploads, moves, index writes and migration before and after every single call.
- `tools/rulestest.mjs`: 24 new checks (166 / 166).
- In the app on the local emulators with made-up people: upload, corrections, no signal, a lost answer, a deleted file, a different OneDrive, the payment's own receipt, snapshot, the other person's view, 375 px and desktop.
- **Not tried:** a real OneDrive, a real phone, the Android scanner path, the real rules with the real app, a screen reader.
