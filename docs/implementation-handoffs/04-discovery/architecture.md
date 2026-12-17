# 04 • Engineering contract

## Source and audit

Checked clean main and matching remote f82770fb61711649ae5857d454d3110854bad9d8 before writing 04. Onboarding 888fb66 and 07’s receipt slice are now present. No tracked readiness file on main. Used [docs/project-readiness at d4fc6de](https://github.com/FaizGhazali/faiz-muna-journal/blob/d4fc6de5b2c1d97f2ef55a9cfb3bac3ed00a9d58/docs/project-readiness.md) from origin/docs/project-readiness. Preserve README.md, CLAUDE.md, docs/design-coverage.md and docs/design-review/README.md conventions. Earlier design scores are historical. Paths below start in public/ unless marked otherwise.

**Observed path.** index.html wheel menu data-go="guide" → features/meals/mealsui.js initWheel sets location.hash → logic/grow.js viewOf("#guide") → features/activities/activities.js showView. app.js calls shell/tour.js initGuides. drawList filters GUIDES with lowercase substrings and canWidget(), then prioritises walkthroughs. Enter clicks the first card. Shops delegates via data-shops, widget uses offerWidget, other cards openSheet. WEIGH has real steps, and startTour leaves #guide. guideBack currently clears the hash. No dedicated Fuel guide or common feature search.

**Follow the data.** features/ledger/analytics.js renderAnalytics links to FUEL exported by features/ledger/fuel.js. #ledger/fuel resolves to Ledger. initFuel listens for hash changes. features/ledger/ledgerui.js refreshLedger calls renderFuel after its dated ledgerTxns snapshot. Fuel renders classified fills or Setel instructions. Viewing requires no financial write. Separate correction tap → fuel.js onClick → setFill checks canEdit against each spender → ctx.commit and merge setDoc on the same ledgerTxns ID → snapshot → refreshLedger → renderFuel. Its Undo calls setFill with previous fields. Preserve that entire writer. No search result can initiate a correction, transaction, import or diary write.

## Recommended implementation sequence

### 1. One registry

Create logic/discovery.js (proposed, pure). Export FEATURES, availableFeatures(context), searchFeatures(query, context), and tipEligible(context). Each entry owns stable id, title, journal, purpose, aliases, destination, actions, guide, availability and discovery. Use plain keys resolved by an allowlisted shell adapter. Keep DOM callbacks and tour steps outside the pure module. Extract FUEL to a shared pure constant and re-export from fuel.js to preserve Analytics imports. Never interpret the query as a URL or execute a registry string.

Example metadata for the one new live walkthrough

```json
{"id":"fuel","title":"Fuel analytics","journal":"ledger","purpose":"Compare routine driving with trips","aliases":["minyak","petrol","bahan api","isi minyak","Setel"],"destination":"#ledger/fuel","actions":["open","guide","tour"],"guide":"fuel","availability":"signedIn","discovery":"ownFillsOnAnalytics"}
```

|Stable IDs|Destinations and aliases|Availability and notes|
|---|---|---|
|fuel|See example|Readable when empty. Corrections stay in Ledger.|
|weigh, meal, diary|#health (berat, timbang), #meals (makan, sarapan), #diary (diari, tulis)|Personal action only with confirmed self and canEdit(viewedId). Keep WEIGH’s real-save warning.|
|stocky, price|#stocky (barang dapur, beli), #stocky/prices (harga, murah)|Shared list and Price book with separate IDs.|
|sets, calendar|#mealsets (set makanan), #calendar (kalendar, tarikh)|Shared surfaces. Calendar has no wheel slot.|
|run, mood, crochet|#health (lari), #diary (perasaan), #crochet (mengait)|Preserve existing instructions and restrictions. Filter personal actions by owner. Honour demo preview limits.|
|fold, zoom, shops, widget|Guide only for fold and zoom, existing Shops and widget handlers for others|Preserve all existing words and labels. canWidget excludes desktop and demo. Keep shops accessible through its original pop-up.|

Move metadata out of GUIDES once. Keep existing IDs and test uniqueness, resolvable handlers, guide parity and alias coverage. Reuse logic/onboarding.js INTERESTS where journal keys overlap. Preserve initialDestination and wheel persistence. 02 and 03 may consume the catalogue later.

### 2. Explore and Learn

Extend shell/tour.js drawList, openSheet, initGuides and index.html #guide in place. Preserve #guideSheet and quick tips. Each destination gets purpose, requirements and Open. Use startTour for WEIGH and add two supervised Fuel steps targeting Ledger Analytics then its existing Fuel link. Inspect the live control before binding a selector. Gracefully end if absent. Provide Previous and Stop, no forced saves. Keep the existing wheel path, focus return and reduced motion.

### 3. Search

Add a shared controller in proposed shell/discovery.js wired from app.js. Mount a labelled Search control beside #topBar and #calShort in shell/topbar.js and in the desktop header. Use one accessible dialog at a time. Reuse styles.css .gsearch, .gcard, shared patterns, core/icons.js and core/spots.js. Guide stays neutral. Use esc or textContent. No framework, new runtime package or external service.

Filter availability before ranking and recheck immediately before every action. core/owner.js canEdit allows unset self, so require selfId() and a resolved view explicitly. Never let For change the writer. Normalise static title, aliases, action words, journal and guide keywords via logic/search.js searchKey and findByName. Preserve title priority, rank exact alias before incidental guide text (petrol must lead to Fuel ahead of Shops), dedupe by ID. Use close only when no direct hits. No automatic fuzzy action. Maintain input focus on list redraw, announce counts, support Tab, Shift+Tab, Enter, Escape and Ctrl+K. Ignore composing input, conflicting editors, open sheets and active tours.

Preserve source hash, scroll, button and query in memory while navigating. For #guide explicitly use core/returnto.js handOff with the guide hash and restore state on return. logic/places.js already names it. Top search from another page returns to the originating view and can reopen results in the same tab. Preserve an existing task return and drafts. Do not serialise queries into hashes, history, logs, analytics, prefs or backups. Clear on logout. Navigation remains ordinary hash routing. Include new modules in sw.js following existing caching practice.

### 4. Contextual discovery

First candidate only on #ledger/analytics after confirmed own Setel fills load, self view, no editor, tour or sheet. Use the existing eligible-fill calculation in Ledger, pass only a boolean to discovery. No partner-derived suggestion. Offer Later and Don’t show again. Reuse a single inline slot across redraws. A successful own Fuel render with data counts as adoption regardless of entry path. Empty, loading or other-person views do not count. Do not infer past usage. Coordinate with initWheel’s automatic journal-tip-more hint through the same daily allowance before enabling proactive tips. Preserve explicit Show tips and existing opt-outs. Do not reset wheel counters.

**Proposed prefs example** for one authenticated p1, shown before and after a claim followed by permanent dismissal. Omitted fields stay untouched.

```json
{"before":{"person":"p1","interest":"ledger","created":1797000000000},"after":{"person":"p1","interest":"ledger","created":1797000000000,"updated":1797000010000,"discovery":{"lastShown":"2026-12-17","dismissed":{"fuel":true}}}}
```

Adoption uses discovery.adopted.fuel true. Later needs only lastShown. Mark flags monotonically via leaf merges. Use core/util.js today(), selfPrefs() and onPrefs in shell/prefs.js. Existing firestore.rules allows prefs/{pid} writes only for matching authenticated identity and person. Reads are family-wide. Keep fields minimal, no raw searches, financial details or user content. Old docs with no discovery work unchanged. In shell/backup.js preserve newer suppression flags and latest date when restoring older prefs. Never change boards, interest, profile, created or unrelated keys.

**Concurrency constraint.** A local date flag or the app’s timed commit helper cannot enforce cross-device exclusion. Proposed claimTip transaction re-reads self prefs and rejects if lastShown is today or later, blocked, already adopted, ownership changed or not eligible. Merge person and timestamps plus lastShown. Only the winning caller may render after server success and a final screen/identity check. A lost response can forfeit a tip, preferable to repeating it. No callbacks with UI side effects inside retries. Add a thin transaction adapter in core/fs.js and parity in core/memdb.js, which do not currently expose one. No rules change. Suppress if offline, unavailable or unverified. Failed dismissal keeps the slot hidden and offers an explicit retry with unsynced status. Until confirmed, another device may lack that suppression. If concurrency cannot be verified, keep automatic discovery disabled and deliver the registry, guide and search independently.

## Rollout and reversal

Stage registry parity → guide → header search → gated tips. Run project tests per stage, use synthetic data and isolated emulators. Revert by disabling tip claims first, then removing header wiring and restoring previous guide renderer. Keep inert flags and all existing links. No migration, destructive cleanup, deployment or changes to 07 receipts. No new business forms, universal Quick Add, Today, broad recovery, public access or commercial decisions.
