# 04 • Acceptance matrix

All application cases below are **unrun for 04**. A means pure automated tests, M means manual UI checks and R means isolated rules or integration tests. Owners relative to public/. Use synthetic fixtures.

|ID|Screen and requirement|Owner|Pass condition and method|
|---|---|---|---|
|D04-01|Shared catalogue|logic/discovery.js (proposed)|A unique IDs, every handler resolves, all prior guides retained, one Fuel path, no orphan aliases or stale IDs.|
|D04-02|Show me how|shell/tour.js|M existing wheel entry, direct Open, guide requirements, Shops and Android widget handlers work. WEIGH still warns and saves only on deliberate submission.|
|D04-03|Search features|shell/topbar.js, index.html|M folded phone bar and desktop Search reachable. Ctrl+K focuses once. Repeated presses, composition, existing sheet, unsaved editor and tour never lose typing or stack dialogs.|
|D04-04|Bilingual results|logic/search.js and catalogue|A/M minyak, PETROL, isi minyak and Setel put Fuel first. Barang dapur and berat resolve correctly. Case, extra spaces and punctuation tolerated. One result per ID.|
|D04-05|Recovery|shell/discovery.js (proposed)|A/M petorl offers Fuel explicitly. Unknown input gets Clear. Markup stays inert. Enter on a typo cannot navigate. Escape clears then closes.|
|D04-06|Find Fuel and destination|shell/tour.js, features/ledger/fuel.js|M guide, result and walkthrough reach #ledger/fuel. Previous, Stop and Back work. Empty data offers Setel guidance. No business write. Verify RM80 + RM40 = RM120 fixture.|
|D04-07|Two people|core/owner.js, shell/widget.js|A/M unknown identity, partner, desktop, Android and demo. Hide restricted actions even among close matches. Switch For after search and recheck on tap. No partner write or private-text result.|
|D04-08|Return journey|core/returnto.js, features/meals/mealsui.js|M restore query, focus and scroll. Existing task return, wheel pick, all five destinations, Calendar and Grow Today survive. Sign-out clears memory.|
|D04-09|Inline Analytics tip|features/ledger/analytics.js|A/M own eligible fills only. No hint on empty, partner or busy UI. Later lasts today, day change permits next opportunity. Never and adoption stop future offers. Explicit links remain.|
|D04-10|Daily claim|shell/prefs.js, core/fs.js, core/memdb.js|R race two devices plus wheel hint. At most one auto impression, including redraw and reload. Lost response or offline suppresses hints. Retry checks current identity. Day rollover and backwards clock cannot repeat claim.|
|D04-11|Preference isolation|shell/backup.js, root firestore.rules|R verify both owners independently, wrong ID/person and unauthenticated rejected. Older restore preserves dismissals, lastShown, adoption and unrelated fields. Offline failure visible, never report premature sync.|
|D04-12|Search privacy and access|app.js, shell/discovery.js (proposed)|M inspect storage, requests and logs after synthetic query. No query text or indexed personal records. Changing accounts cancels outstanding work. Legacy profile without discovery still opens.|
|D04-13|Accessibility and regressions|styles.css, sw.js|M 360/375/393 and desktop, night/day, zoom, reduced motion, visible focus, Tab and Shift+Tab, live counts and labels, 44 px targets with 8 px gaps, readable contrast, no overflow. Test offline shell upgrade.|
|D04-14|First useful result|owner observation|M time both languages from header to visible Fuel without help. Target ≤15 seconds per task. No private data collection.|

## Command record

- **Passed baseline** · npm test on f82770f before 04. 560 passed, zero failures or skips. Extend tests/search.test.mjs, tests/grow.test.mjs and tests/places.test.mjs, plus new pure registry and claim tests.
- **Unrun** · npm run rules:test via tools/dev.js --rules-test and firebase.rulestest.json using firestore.rules. Extend tools/rulestest.mjs as needed. Separately simulate concurrent clients in an isolated emulator.
- **Unrun** · npm run dev for synthetic Auth and UI smoke checks. The development rules cannot establish production permission behaviour. No live testing.

## Implementation record (17 Dec 2026, local, uncommitted)

- **Passed** · `npm test`: 575 / 575 (560 baseline + 15 in `tests/discovery.test.mjs`: D04-01, D04-04, D04-05, D04-07 and the D04-09 rules).
- **Passed in the demo** (static server, built-in browser, 360 / 375 px and desktop, night and day): Search from the phone bar and Ctrl+K; minyak + Enter → `#ledger/fuel` with "Back to Ledger"; back restores the page and the query; PETROL puts Fuel before Shops; barang dapur, berat, harga; petorl offers Fuel as Did you mean and Enter does nothing; unknown word offers Clear; Escape clears then closes, focus back on the button; the other person's view hides berat and says why, minyak still finds Fuel; Show me how lists from the catalogue (widget hidden on desktop / demo); Fuel guide → Walk me through it → Analytics → Fuel → finish card; Previous; Stop back to the guide; a missing Analytics link (Arrange mode) stops the walkthrough with a toast and reopens the guide; Ctrl+K ignored over a dirty form and an open sheet, a second press refocuses; no query text in storage or the address; no horizontal overflow at 360 px.
- **Not built** · D04-09 to D04-11 (the proactive tip and its cross-device daily claim): no transaction adapter yet, so tips stay off.
- **Unrun** · `npm run rules:test` (no rules change), `npm run dev` with two real logins, physical phones, screen readers, offline shell upgrade, D04-14 timing.

## Prototype-only evidence

Automated local Chrome run at 360, 375, 393 and 1280 CSS px in both themes. Passed Fuel guide, walkthrough and Previous, Ctrl+K, Enter, query restoration, English/Malay, typo, no matches, Escape, partner filtering, Later/day change, permanent dismissal, simulated reconnect and adoption, empty Fuel, reset, sampled control dimensions and horizontal overflow. Inspected day and night 360 px search screenshots. Sampled seven text token pairs with minimum ratios 5.19:1 day and 6.31:1 night. This is a subset of the registry with eight example destinations. The mock uses local state, no real accounts or writes.

Unrun on physical phones, full keyboard traversal, screen readers, actual human timing, cross-device transactions and production application. See [owner walkthrough](README.md).
