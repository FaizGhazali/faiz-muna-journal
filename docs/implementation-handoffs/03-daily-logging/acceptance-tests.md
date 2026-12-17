# 03 · Acceptance and evidence

All application gates below are **unrun against 03**. A means automated Node tests, M means manual UI checks and R means an isolated emulator test. Code paths start in public/ unless noted. All scenarios use synthetic data.

|ID|Screen and requirement|Owner|Test and passing evidence|
|---|---|---|---|
|DL-01|Quick Add anywhere|shell/topbar.js, index.html, proposed shell/daily.js|M open from all five journals and shared pages. No sixth slot. Preserve Brain dump, Search, Calendar, Grow Quick log and Today destinations. No stacked sheets or lost drafts.|
|DL-02|Three frequent shortcuts|logic/discovery.js and proposed logic/daily.js|A own-history ranking, deterministic ties, cold start and limited access. Three unique eligible shortcuts where possible. Every other eligible action appears once. Partner history never influences ordering.|
|DL-03|Ledger → Meals → Ledger|core/returnto.js, features/meals/mealsui.js|M capture origin, log breakfast, stay in Meals or return via toast/pill. Test Cancel, Escape, same page, detours, existing return, expiry and focus. No forced return or altered wheel selection.|
|DL-04|Review breakfast|logic/meals.js|A/M three prior self mornings learn 50 g oats and 160 g milk. Draft initially 270 kcal. Edit before save, cancel and verify zero writes. Missing food, guide dish or busy plate cannot silently prefill.|
|DL-05|Meal save and retry|features/meals/mealsui.js|R/M invalid grams and empty plate fail. Double tap, delayed acknowledgement beyond 2500 ms, rejection and lost response. Retain inputs, allocated ID and one resulting meal. A second legitimate matching meal needs explicit confirmation.|
|DL-06|Day Review from Dearly or Today|features/diary/diaryui.js, proposed review controller|M same self/date projection from both once 02 is available. No duplicate rows. Finish incomplete, reopen, Skip and cancel. No record, fabricated metric, completion flag or implicit foodCheck from finishing.|
|DL-07|Edit meal|features/meals/mealsui.js, logic/meals.js|A/R/M use architecture fixture m1. Change 50 g oats to 60 g. Same ID, one breakfast, unchanged at, incremented updated, 308 kcal. Verify shared set and other person's meal unchanged. Cancel has no effect.|
|DL-08|Derived results|logic/baseline.js, logic/stocky.js|A/M after DL-07 Meals and Review agree, Stocky sees 60 g, prior foodCheck stale. No duplicate inventory or health writes. Unweighed meals remain explicitly incomplete.|
|DL-09|Safe edit conflicts|Meals editor, core/fs.js, core/memdb.js|R/M two devices edit the same meal, stale edit after deletion, food changed or removed, slot change, emptying an ingredient. Preserve unrelated fields, keep draft on conflict, confirm saved removals and never resurrect a deleted meal.|
|DL-10|Weight and health|features/weight/entryform.js, features/grow/checkin.js|A/M preserve mood, note, run and created. Reject 0 kg, accept 61.5 kg. Distinguish 0 mL from blank, confirm clears, test check-in handoffs, offline and late refusal.|
|DL-11|Expense|features/ledger/ledgerui.js|R/M merchant suggestion is optional and editable. No automatic amount or payment. Require account, validate RM12.50 as 1250 sen and stamp self. Review possible duplicates and partial errors before retry. Existing import/receipt rules intact.|
|DL-12|Shopping item|features/stocky/stockyui.js|M reject blank, explain existing Rice, add Apples once. Verify shared list only, no purchase, inventory or pregnancy group mutation.|
|DL-13|Scheduled workout|features/training/trainui.js|A/M no plan, rest, unmatched and already matched. Require actual details and confirmation. Retain original ID on edit. No second assignment or duplicated legacy run.|
|DL-14|Repeat restraint|proposed logic/daily.js|A/M one dismissal suppresses that day. Dismissals on 16 and 17 Dec suppress through 23 Dec inclusive. Re-evaluate 24 Dec. No change to ordinary manual actions, another person or unrelated candidates.|
|DL-15|Partner and auth boundaries|core/owner.js, root firestore.rules|R/M unresolved identity, partner For, stale picker, auth change during save, two accounts and forged owner. Neither can create or edit the other’s meals, health, weight or workouts. No partner-specific suggestions, cached drafts or private text. Shared shopping stays usable.|
|DL-16|Incomplete data and continuity|features/grow/baselinedata.js, app.js|M simulate empty, loading, failed, cached and pending sources. Retry only failed source, no repeated listeners. Don’t infer absences. Test midnight, sign-out and reload.|
|DL-17|Phone and keyboard|styles.css, sw.js|M 360/375/393 and desktop, day/night, zoom, keyboard and screen reader. Test Tab, Shift+Tab, Enter, Escape, focus return, announcements, 44 px controls, 8 px gaps and 4.5:1 text contrast. Check upgraded offline shell.|
|DL-18|Speed targets|owner observation|M time unaided from first tap to saved acknowledgement, separately time Review to Finish. Weight, repeat breakfast and shopping item each <5 s, expense <10 s, Review <60 s, routine day <120 s excluding deliberate writing. Report observed device, elapsed time and obstacles without private content.|

## Verified project commands

- **Passed baseline** · npm test on main 7c0fc82 before concurrent 02 edits. Node 24.18.0, 575 passed, zero failed, zero skipped. Relevant suites include tests/meals.test.mjs, tests/baseline.test.mjs, tests/stocky.test.mjs, tests/grow.test.mjs, tests/ledger.test.mjs, tests/training.test.mjs, tests/discovery.test.mjs and tests/places.test.mjs.
- **Unrun** · npm run rules:test invokes tools/dev.js --rules-test with firebase.rulestest.json and firestore.rules. Extend tools/rulestest.mjs for the owner and negative cases. Use authenticated requests, no admin bypass for assertions.
- **Unrun** · npm run dev for local Auth and UI smoke checks. firebase.dev.json and firestore.dev.rules do not prove production permissions. Do not touch live records.

## Independent checks

**Passed existing calculation trace.** A one-off Node module check imported plateOf, logItems, dayTotal, foodSignature, buildDays and mealUse. Used previous oat grams 45/55/50 and milk 160, plus a second person’s 190 g oat entry. Asserted the learned plate, one own meal, 270 → 308 kcal, stale confirmation after updated changes, and 60 g oat use for the edited record. These were in-memory inputs to current pure functions. No new writer tested.

**Passed prototype checks.** Local Chrome at 360, 375, 393 and 1280 CSS px in both themes. Exercised all six scenarios, all six form types, Ledger return, both Review launchers, same-row meal correction, skip/finish, valid zero water, weight validation, merchant and payment selection, shopping duplicate, workout, partner limitations and separate login, two-day dismissal, unavailable source, rejected meal and Retry. Checked navigation, keyboard, duplicate warning, distinct second meal, Reset, scripted control sizes and overflow. Inspected 360 px light and dark screens. Seven sampled token contrast ratios measured at least 5.19:1 by day and 6.31:1 at night.

**Unrun** on physical phones, assistive technology, complete keyboard traversal, live sync, concurrent clients, service worker, actual human timing and 03 production code. See the [owner brief](README.md) for the two-minute walkthrough.
