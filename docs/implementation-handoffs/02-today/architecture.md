# 02 · Today engineering contract

## Facts and boundary

Implementation baseline main f82770fb61711649ae5857d454d3110854bad9d8 matched remote main at inspection. Includes 01 and 07’s receipt slice. [Decision register d4fc6de](https://github.com/FaizGhazali/faiz-muna-journal/blob/d4fc6de5b2c1d97f2ef55a9cfb3bac3ed00a9d58/docs/project-readiness.md) read via origin/docs/project-readiness, absent on target. The shared roadmap and 04 handoff were already uncommitted. Discovery implementation work appeared during inspection, including public/logic/discovery.js, tests/discovery.test.mjs, Ledger analytics and fuel, logic/fuel.js and core/returnto.js. Treat these as concurrent work. Reconcile the actual checkout before editing.

README.md, CLAUDE.md, docs/design-coverage.md and docs/design-review/README.md establish plain DOM modules, the design freeze and wheel behaviour. No new runtime dependency, framework, collection, service, public access or rules change. All paths below relative to public/ unless stated. Interfaces and policy choices below are recommendations for 02.

## Current execution path

- features/activities/activities.js initActivities restores device journal-page via history.replaceState when the hash is empty. This happens before app.js startApp captures askedHash. openApp refreshes the roster and only applies initialDestination when landing exists. showView uses logic/grow.js viewOf and core/journal.js journalView, then switches VIEWS, #meBox, dashboard cards, chapter and nav. journal-type records a wheel pick. #grow is Grow Today, #health is its Health tab. App-wide Today is absent.
- In features/ledger/plan.js planSubs listens to ledgerPlan/main, ledgerCommitments and ledgerPaid. renderPlan renders Bills only with a plan, respects dirty forms and limits rows on smaller cards. A billRow Paid button with data-lp="pay" → click → pay(id) → monthOf and payOf → paidRecord → setDoc on ledgerPaid/{paidKey(id,month)} using ctx.me() from app.js doer. planSubs redraws and calls billsChanged → refreshActivities and refreshCalendar. Add Today invalidation there. No transfer and no ledgerTxns write. unpay is a separate confirmed delete. Do not call undoPayBill on dismissal.
- logic/moneyplan.js billTasks behind billsDue limits suggestions to debt, uses a lead window and prior payer. Grow billItems filters by who. currentMove may remember a choice or reset skips. Calling it to render Today would mutate Grow. Calendar's calendarNext returns one event or holiday without time or owner. It cannot supply a safe full agenda.

## Proposed order and interfaces

### 1 · Entry and opening policy

Add #today as an exact match in logic/grow.js viewOf returning view today. Keep growTab empty for it. Add the view section, nav link and More item in index.html, VIEWS and the active tab in activities.js showView, neutral DASH entry in core/journal.js, PAGES in shell/topbar.js and a distinct “Today” return name in logic/places.js. Label #grow “Grow Today” where confusion is possible. No chapter accent, #people or For switch on Today. Keep Calendar’s top shortcut and five JOURNALS. Grow hides .navrow, so retain the More path there. Check phone widths alongside 04 Search. Add new modules to sw.js SHELL.

In app.js capture the true initial hash before initActivities, separate it from device resume, and apply proposed openingFor once per auth generation. Move the automatic resume out of initActivities into this decision. Honour genuine deep links and existing special launch handlers first, then just-named initialDestination including Skip, then own explicit opening, else existing eligible resume and journalView. Do not treat a hash left by a signed-out person as a new explicit launch. Avoid writing an empty journal-page during bootstrap. Keep Today out of global RESUME so an opt-in cannot change another person's default. Don't change journal-type, redirect on preference snapshots, or erase in-progress forms. Never silently change the current For on returning to a journal. Use self for Today regardless of the last For.

### 2 · Read models and ranking

Create proposed logic/today.js with pure choosePriority(candidates, context), cleanToday(raw) and openingFor. Proposed features/today/todayui.js owns rendering, draft, clock, focus and lifecycle with initToday, refreshToday and stopToday. app.js passes narrow read functions and refresh callbacks. No circular feature imports. Coalesce redraws, retain editor drafts and skip hidden views. Recompute on a relevant snapshot, pending resolution, hash entry, next expiry, local midnight and visibility return. Stop timers, drafts and callbacks on logout.

Represent a candidate in memory as {key, kind, due, at, title, reason, destination}. Give the occurrence a stable key from its owning record. Never persist titles, amounts or event details. Filter eligibility, paid, completed, expired and suppressed occurrences before sorting. Pick one by ascending tier, then earliest due time, then stable key. Use local dates via core/util.js today and date helpers.

|Tier|Selection and source|
|---|---|
|1|Current pay-month unpaid bills overdue, then due today. Include every bucket from planState plus logic/moneyplan.js monthBills, monthOf, payOf and paidKey. No plan after confirmed reads means no bill. Don't resurrect old pay periods.|
|2|Self or both Calendar events starting within 60 minutes. Exclude passed starts. All-day events stay in the agenda.|
|3|Today’s unfinished scheduled sessions from the existing trainToday hook and active scheduled tasks. Preserve access and source readiness.|
|4|Own active personal goal or scheduled habit. Reuse features/activities/activities.js mine, ctxNow and logic/suggest.js pickNext within eligible groups. Respect source skips.|
|5|One optional useful suggestion such as a nonempty shopping list. No filler, no random reordering, no injected discovery prompts.|

Use occurrence keys such as bill:internet_2026-12, event:<id>:<date>, task:<id>:<date>. Later suppresses for one hour capped at local day rollover. Dismiss today lasts through local midnight. Keep an owner-keyed per-day map of opaque keys and deadlines on this device, clear stale dates, fall back to session memory on storage failure. This device scope is a proposed first release trade-off. Neither action updates activities, nextMove, payment records, Calendar or another person’s preferences. Move straight to the next eligible item, otherwise show quiet copy only with complete reads.

In features/calendar/calendarui.js expose upcoming self/shared occurrences via logic/calendar.js eventItems, dayOrder and indexItems. Return the next two within 14 days, dedupe recurring and multi-day keys, honour visibility and exclude partner-only content. Keep calendarNext for Grow. subscribe currently bounds the endDate query by the selected month grid. Use the earlier of today and grid start so browsing the future cannot hide current events. Keep recurring query and merge logic, refresh on rollover and reuse onEvents and app.js changed. Distinguish confirmed empty, pending, cache and listener failure. Replace swallowed errors for the Today read state. Don't scrape Calendar HTML or use a mixed diary feed.

For favourites use owner-filtered counts or safe links from features/meals/mealsui.js mealData, activities habit facts, features/stocky/stockyui.js listRows (expose a count only), and Ledger. stockyData omits shopping rows. No duplicate listeners or copies of dashboard DOM. Wire source changes explicitly. Shared updates are a separate allowlist, e.g. confirmed paid tick today or new Calendar event with owner both. Render generic summaries when names are sensitive. No diary, private goal, mood, health, personal Calendar or partner activity in shared updates. Omit empty section.

### 3 · Ownership and safe handoff

Open #ledger via core/returnto.js handOff with a way back to #today. Add a transient Ledger hook to reveal the existing Bills card, expand when compact or folded and focus the matching row by ID after render. Recheck pay month, amount, current paid state and plan readiness. A dirty form takes precedence. If changed, explain and require another review. Do not invent a bill hash. User selects the existing Paid action in Ledger. Lock duplicate taps, leave its existing validation in place and handle rejection visibly. Use the current authoritative snapshot to retry. A pending local echo or app.js commit's 2500 ms race is insufficient evidence of success. Keep the occurrence pending without claiming it is paid until confirmed. Use metadata changes for acknowledgement and handle rollback. If already paid remotely, refresh the view without writing. This preserves the current shared tick model. Concurrent blind setDoc can still replace payer metadata, so avoid promising atomic conflict protection. Require a guarded owner-module transaction before adding a direct Today write. None is proposed.

Example for an explicit Ledger tick, separate from preferences

```json
{"before":{},"after":{"ledgerPaid/internet_2026-12":{"commitment":"internet","month":"2026-12","date":"2026-12-17","amountSen":8900,"by":"p1","source":"typed","at":1797472800000}}}
```

All shortcut actions navigate only. If 04 has landed, reuse availableFeatures, featureById and canUse after checking their current API. Map stored journal keys to available destinations, e.g. ledger → spend and stocky → stocky. The Grow Today shortcut is #grow. Where the registry is unavailable, use the existing five routes in logic/onboarding.js, with owner checks. Never expose a missing action or manufacture a personal writer on a read-only partner page. Do not implement 04 or 03 here.

### 4 · Personal layout

Expose My Today from Today and shell/settings.js. Proposed prefs/{selfId} field today holds a single ordered favourites list, distinct shortcuts and opening. Allowed opening values resume, today, calendar or a journal key (weight means Grow). Shortcuts are two different journal keys. Favourites are zero to three unique IDs from habits, stocky, meals and ledger. Defaults for absent prefs are resume, [ledger,stocky] and [habits,stocky,meals]. Preserve an intentional empty list. Reject unknown or duplicate selections, trim malformed legacy reads safely. Preferences follow the account.

```json
{"before":{"person":"p1","interest":"ledger","created":1797000000000},"after":{"person":"p1","interest":"ledger","created":1797000000000,"updated":1797472800000,"today":{"opening":"today","shortcuts":["ledger","stocky"],"favourites":["stocky","habits"]}}}
```

Use logic/board.js move on {id} rows for accessible Up/Down. shell/board.js makeBoard includes legacy device fallback, sizes and family defaults. Reuse its interaction patterns without exposing share or config/boards. Do not store a second order under boards.today. Save the changed leaf fields through shell/prefs.js following saveProfile’s awaited acknowledgement and selfPrefs readiness. Merge with person and updated, preserve created, other preferences and partner docs. Detect conflicting same-field changes before retry. Preserve omitted today on older restores in shell/backup.js. firestore.rules permits family reads, restricts prefs writes to matching identity and person and treats ledgerPaid as shared. UI isolation does not confer extra confidentiality. Keep memory demo parity via core/fs.js and core/memdb.js.

### 5 · Rollout and reversal

Run pure tests first, then route and read-only cards, handoff, owner settings, and finally multi-person and offline checks. No production mutation in this package. Retain existing dashboards and opening defaults. To reverse, disable entry and preference routing, map #today to ordinary dashboard, remove Today hooks and timers, retain inert prefs and source data. No deleting or backfilling. No public registration, migration, automatic transactions, cross-journal insights or redesign.
