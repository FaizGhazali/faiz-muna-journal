# Malaysian public holidays in the Calendar

How the holiday data is made, checked and published. The Calendar itself is described in `CLAUDE.md` (**Calendar**).

## Three separate steps

1. **Automatic checking.** `tools/holidays.mjs` (`npm run holidays`) fetches Google's public Malaysia holiday calendar
   (iCal, no sign-in, no key, nothing about the family sent), parses it with the small tested reader in
   `tools/holidays/ics.mjs`, turns it into rows (`tools/holidays/normalize.mjs`) and merges them with the reviewed mapping
   `tools/holidays/reviewed.json`. The GitHub workflow `.github/workflows/holidays.yml` runs the same thing on demand
   (the weekly schedule is written but switched off).
2. **Publication after review.** A change never goes to `main` by itself. The workflow puts it on a branch
   `holidays/review-<run>` with the report (job summary + `holidays-report.md` artifact). A person checks it against the
   official schedule, edits `reviewed.json` if needed, runs `npm run holidays` again, and merges through the normal release
   (a push to `main` deploys hosting).
3. **Automatic client display.** Phones read `public/data/holidays/index.json` and `my-<year>.json` from the same site
   (network first through `sw.js`, last good copy kept on the phone). Nothing is fetched from Google by a phone, and nothing
   about holidays is stored in Firestore.

## Files

- `public/data/holidays/my-<year>.json` → `{ schema: 1, year, reviewedAt, sources, rows }`, a row is
  `{ id, date, title, scope: national|states, states, excludedStates, kind: holiday|observed, observedFor, sourceRef, status: official|provisional, tentative? }`.
  `id` is stable (year + title slug). A replacement day is its own row (`kind: observed`, `observedFor` = what it replaces).
  State codes: JHR KDH KTN MLK NSN PHG PNG PRK PLS SBH SWK SGR TRG KUL LBN PJY (`REGIONS` in `public/logic/holidays.js`).
- `public/data/holidays/index.json` → `{ schema: 1, years: { <year>: { file, coverage: full|partial, reviewedAt, rows } } }`.
- `tools/holidays/reviewed.json`, per year: `confirm` (provider id → official reference: the row becomes `official`),
  `add` (official rows the provider lacks), `drop` (provider ids refused, with why), `open` (what still needs checking),
  `complete` (true only when every state list is checked: then coverage can be `full`).

## Rules the tool keeps

- Provider rows are `provisional` until confirmed. Unknown regions, unclassified descriptions, repeat rules, timed or
  multi-day events go to the report, never into the files. Observances (Valentine's Day…) are left out.
- Duplicate UIDs keep the newest revision; cancelled events are removed; HTML, empty, cut-off or oversized responses fail
  closed (exit 1, every file left as it was, the failure in the job summary).
- A run that changes nothing writes nothing. The previous year's file is kept, never rewritten.
- No Monday replacement is ever made up from a Sunday: replacement days come only from the provider or a reviewed `add`.

## What was checked on 16 Dec 2026

- **The feed works:** HTTP 200, `text/calendar`, 123,049 bytes, 312 events covering 2021 to 2031, all-day `DATE` values
  with exclusive `DTEND`, no repeat rules, no duplicate UIDs, no cancellations. UIDs look like `20260201_<random>@google.com`
  (the date is part of them, so a moved holiday gets a new UID: our own ids are by title instead).
- **State markings are in the description:** `Public holiday` (national), `Public holiday in Kelantan, Terengganu`
  (named states, Google spells Malacca and Penang), `Observance`, and `Date is tentative and may change.`
  The export includes observances whatever Google Calendar's "public holidays only" setting says.
- **Coverage is partial.** 2026 has 31 events (27 public holidays after observances). Google has none of the rulers' or
  governors' birthdays, Gawai Dayak, Sarawak Independence Day, Awal Ramadan, Hari Raya Puasa day 3, the Melaka and heritage
  days or Christmas Eve in Sabah.
- **Official check:** `HKA-2026.pdf` (Bahagian Kabinet). Its dates are text and were read and checked against its weekday
  column; its state columns are drawn ticks, so which states keep each holiday couldn't be read. So 10 federal holidays are
  confirmed, 21 state holidays whose title names their state were added, and the provider's state lists stay provisional.
  Open items (Hari Raya Puasa 20–21 vs 21–22 Mar, Awal Ramadan, Christmas Eve in Sabah, the Selangor Silver Jubilee and its
  replacement day, the heritage day, every provider replacement day) are listed in `reviewed.json` and the report.
- **2027:** no official schedule was found at the expected address yet; all 25 rows are provisional and the rulers'
  birthdays are missing. The app says so for the year.

## To publish a newly verified year

1. When Bahagian Kabinet publishes `HKA-<year>.pdf`, read it (federal table and state table) and the state notices.
2. Add a `<year>` block to `tools/holidays/reviewed.json` (`reviewedAt`, `sources`, `confirm`, `add`, `open`, `complete`).
3. `npm run holidays` (or `--from saved.ics` offline), read the report, `npm test`.
4. If the year is new, add `/data/holidays/my-<year>.json` to `SHELL` in `public/sw.js` and bump `CACHE`.
5. Commit and release as usual.

## An urgent amendment (a one-off holiday, a moved date)

Edit `reviewed.json` (`add` the new row with its `sourceRef`, or `drop` / re-`confirm` the moved one), run
`npm run holidays`, check the diff in `public/data/holidays/`, test and release. Phones pick it up on their next
online visit (the files are fetched network-first; no version bump is needed for a changed file).
