# 01 • Acceptance and evidence

## Implementation gates

Every row below is **unrun against the proposed implementation**. Use synthetic isolated fixtures. A = automated Node test, R = emulator using checked-in production rules, M = manual browser or phone. Paths are relative to public/ unless noted.

|ID|Screen and expected outcome|Owner|Test and pass condition|
|---|---|---|---|
|ON-01|Password gate and loading resolve actual self|app.js, shell/account.js|A/M both logins, first password change, reload and deep link. No registration, no setup on cached absence, no credentials in logs.|
|ON-02|What should we call you? requires only a name|shell/setup.js|A/M reject whitespace, trim and safely render markup as text. Back retains it. No health, partner or date required.|
|ON-03|Where shall we start? selects a destination|shell/setup.js, shell/prefs.js|A/M each interest routes once, explicit link wins, existing saved wheel pick survives. Deselect clears it. No forced tutorial.|
|ON-04|Journals after Skip|features/meals/mealsui.js|M choose then Skip. Null interest, five destinations open, Calendar separate, Grow Today intact. First use hints yield to populated screens.|
|ON-05|Setup storage isolation|shell/prefs.js, root firestore.rules|R for each pinned identity reproduce old atomic denial on empty fixture and assert zero writes. Own merge succeeds, forged person, other prefs, wrong day prefix, other entry and stranger writes denied. No config or weight creation by new setup.|
|ON-06|Rejected save and delayed acknowledgement|shell/setup.js, app.js|A/M delay over 2500 ms, double tap Skip/Save, reject after pending snapshot. No early app, retain both fields. Retry creates one final own profile, unchanged created. Simulate lost acknowledgement and conflicting remote edit.|
|ON-07|Ledger → Start with your card → Add spending → Recent|features/ledger/ledgerui.js|M test empty accounts and existing wallet. Explicitly add Cash if needed, reject zero and missing Where. Save Lunch once with 1250 sen, own spentBy and no balance assumption. Double tap produces one row. Edit updates same ID and totals.|
|ON-08|Health → Log weight|features/weight/entryform.js, logic/grow.js|A/M note-only works, zero and out-of-range fail, first valid 60 kg updates only own day and preserves mood, note and created. No height required.|
|ON-09|Health → View BMI|features/grow/growui.js, features/weight/weightui.js|A/M only missing height requested with known weight. Cancel unchanged. Reject empty, 0, 99 and 251. Save 170 cm, show 20.8, edit in place. No duplicate entry.|
|ON-10|Sparse data across dashboards|features/weight/weightcharts.js, features/meals/mealsui.js, logic/baseline.js|A/M p2 alone then both, missing cm, age or sex with and without kg. No invalid BMI, estimate, false zero, undefined text or chart errors. Raw meals and logs work. Complete legacy output unchanged.|
|ON-11|Existing household → My preferences|shell/prefs.js, app.js|A/M bypass for old profiles without interest. Change only own interest. Compare documents before/after including other goals, boards, focus, baselineSince, legacy config and entries. Cancel leaves everything unchanged.|
|ON-12|For… and account turnover|features/activities/activities.js, core/owner.js|R/M switch to partner, block personal controls. Sign out mid-save, sign in as other, no stale drafts, callbacks or layout bleed. Concurrent first joins retain both names and prior entries.|
|ON-13|Backup and profile compatibility|shell/backup.js, app.js|A/M sparse and legacy round trips including backups with baselineSince. Missing fields cannot erase profile. Own birth-date edit or clear never serialises partner. Demo remains memory-only.|
|ON-14|All screens and themes|index.html, styles.css|M 360/375/393 and desktop, day/night, long names, keyboard Tab/Shift+Tab, Enter, Escape, screen reader labels and announced errors, focus return, reduced motion, 44 px targets with 8 px spacing, text contrast ≥4.5:1 and no horizontal scrolling.|
|ON-15|First useful task|owner observation|M time an unaided user from first name focus to confirmed Recent row, including wallet if empty. Target ≤60 s. Record only elapsed time, device, obstacle and outcome.|

## Project commands from package.json

- **Passed baseline** · npm test on unchanged main, Node 24.18.0, 534 passed, 0 failed, 0 skipped. This predates implementation. Repeat after every slice. Extend tests/account.test.mjs, tests/grow.test.mjs, tests/bmi.test.mjs and tests/ledger.test.mjs where relevant. Add pure projection and routing cases.
- **Unrun** · npm run rules:test invokes node tools/dev.js --rules-test with firebase.rulestest.json, port 8086. Extend tools/rulestest.mjs with isolated REST commit cases for ON-05 and ON-12 including array encoding for the old people payload. Never use a rules-bypassing admin token for assertions.
- **Unrun** · npm run dev for local Auth and Firestore UI smoke tests at localhost:5000 using development rules. Use a disposable environment. Never infer production authorization from this run. No live rule or deployment check.

## Prototype evidence • independent of application gates

**Passed** in installed desktop Chrome with Playwright at file URL, simulated widths 360, 375, 393 and 1280 px, day and night. All five paths ran at each size. Checked page overflow and control dimensions at scripted transitions, name validation and Back, wallet, one Lunch row and RM12.50 total, edit, reset, five destinations, Calendar, cancel height, reject zero, 60/170 result, preference change, view-only partner and retry. Additional keyboard and rapid-click checks covered initial Tab, Enter, Space selection, Escape, retained name and selection after rejection and one row after double-click. Inspected phone screenshots of name and interest screens. Sampled seven foreground/background token pairs via canvas, minimum 5.19:1 day and 6.31:1 night.

**Unrun** on physical phones, assistive technology, complete keyboard traversal of every branch, browser zoom, live sync, offline service worker and human timing. Simulated controls cover the task subset only. No network persistence, authentication, full ledger reconciliation or proof of concurrency in HTML.
