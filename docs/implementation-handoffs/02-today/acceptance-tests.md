# 02 · Acceptance and evidence

All future application cases are **unrun for 02**. A = automated pure test, M = manual UI test, R = isolated emulator integration. Owners relative to public/. Use synthetic people and dates. Compare stored records before and after.

|ID|Screen and requirement|Owner|Test and pass condition|
|---|---|---|---|
|T02-01|Opening and resume|app.js, features/activities/activities.js|A/M empty hash, explicit #health, first naming, Skip, returning account, partner on same device. Explicit link wins. No preference preserves old flow. No post-load redirect.|
|T02-02|Today navigation|index.html, logic/grow.js, shell/topbar.js|A/M #today separate from #grow and #health. Dashboard, Calendar, More, 04 Search and five wheel destinations remain usable. No sixth slot, stale For or wrong chapter.|
|T02-03|One priority|proposed logic/today.js|A permute equal-time fixtures. Overdue before due today before imminent event before plan before goal before optional. Stable key breaks ties. No second priority.|
|T02-04|Bill coverage|logic/moneyplan.js, features/ledger/plan.js|A non-debt Internet RM89 due 17 Dec 2026 beats shopping. Include payday boundaries, paid previous occurrence, no plan, ended commitment and repeated bill names. Correct active month only.|
|T02-05|Review in Ledger|features/ledger/plan.js|M/R tap Today writes nothing. Reveal exact bill in compact or folded board without discarding typing. Confirm once, assert ledgerPaid/internet_2026-12 with 8900 sen, correct actor and no new expense. Back shows next priority.|
|T02-06|Payment race and rejection|features/ledger/plan.js, app.js|M/R double-tap, partner pays during review, delayed local echo, late rejection, stale period. No stale success or silent retry. On rejection restore row and allow explicit retry after recheck. Test existing confirmed unpay refresh.|
|T02-07|Later and Dismiss today|proposed Today controller|A/M fake clock 10.00, 10.59, 11.00 and midnight. Later returns only if still eligible. Dismiss never alters source, Grow suggestion or partner. Storage failure falls back safely.|
|T02-08|Calendar|features/calendar/calendarui.js|A/M upcoming self and shared only, repeated and multi-day deduped, passed time excluded, two rows maximum. Browse another month then return. A dismissed event still appears in Calendar.|
|T02-09|My Today|shell/settings.js, logic/board.js|A/M zero through three favourites, fourth unavailable, duplicate shortcut rejected. Rearrange by keyboard, cancel, retry failed save, restore older prefs. Reopen with correct order and choice.|
|T02-10|Two accounts|shell/prefs.js, core/owner.js|R/M both identities and For changes. Each edits only own prefs. Wrong ID, forged person and unauthenticated writes denied. Check original created, partner prefs, discovery flags, boards and settings unchanged.|
|T02-11|Privacy|Today projection and shared updates|A/M plant unique markers in diary, mood, partner plan, private event and personal goal. Assert absent from shared DOM, aria text, logs and stored preferences. Explicitly shared Calendar update may appear.|
|T02-12|Quiet, loading and failure|app.js and source adapters|M delay, reject, disconnect and reconnect each listener. No false quiet or invented totals. Retry never duplicates listeners. Confirmed empty day remains usable.|
|T02-13|Shortcuts and existing journals|core/returnto.js, features/meals/mealsui.js|M active and unavailable destinations, existing return pill, Grow habit and plan history. No implicit mutations, permission bypass, duplicate records or loss of wheel selection.|
|T02-14|Phone and desktop|styles.css, sw.js|M 360, 375, 393 and desktop. Day/night, long names, zoom, reduced motion, visible Tab/Shift+Tab, Escape, screen-reader announcements, 44 px controls with 8 px spacing, 4.5:1 text contrast, no overflow. Offline shell upgrade keeps modules available.|
|T02-15|Owner outcome|owner observation|M from stable Today display, unaided identify first priority within 5 s and reach its bill with one tap. Record elapsed time, obstacle and result only.|

## Verified commands

- **Passed baseline** · npm test in the checkout at f82770f before concurrent Discovery implementation edits appeared. 560 passed, 0 failed, 0 skipped. Relevant existing tests include tests/grow.test.mjs, tests/places.test.mjs, tests/onboarding.test.mjs, tests/board.test.mjs, tests/calendar.test.mjs and tests/moneyplan.test.mjs. Add isolated tests for the proposed selectors and launch policy.
- **Unrun** · npm run rules:test via tools/dev.js --rules-test, firebase.rulestest.json and firestore.rules. Extend tools/rulestest.mjs if required. Use an isolated emulator for authenticated assertions.
- **Unrun** · npm run dev for synthetic Auth and UI checks. Local development rules cannot establish production permissions. No production data or live access needed.

## Prototype-only results

Passed local Chrome simulation at 360, 375, 393 and 1280 CSS px in day and night. Exercised five scenarios including Later, expiry, dismissal, Back, local and partner payment ticks, ordering of overdue and imminent, quiet, retry of load and save, favourites changes, duplicate shortcut validation, Escape, account switching, reopening, wheel count, Grow and Calendar. Checked scripted transitions for page overflow and target dimensions. Inspected both 360 px theme screenshots. Sampled seven foreground/background token pairs with minimum 5.19:1 day and 6.31:1 night.

Unrun on physical phones, assistive technology, complete keyboard traversal, human timing, real persistence, multi-device races and application integration. Chrome used synthetic in-memory data. No production readiness claim.
