# 03 · Implementation contract

## Evidence and boundaries

Target main 7c0fc8248a0e29ca2be920314c493749b588f9e1 matching origin/main at review. Initial HEAD f82770f had local Discovery edits. The separate 7c0fc82 commit landed during planning. Then concurrent 02 work appeared across Today logic, app wiring, index, navigation and tests. Recheck before implementation. The in-progress features/today/todayui.js #today host and mealsToday(pid) helper are provisional. That helper returns distinct slot names only, so use readDay for full rows and IDs. No 02 implementation belongs in this slice.

Read [approved decisions d4fc6de](https://github.com/FaizGhazali/faiz-muna-journal/blob/d4fc6de5b2c1d97f2ef55a9cfb3bac3ed00a9d58/docs/project-readiness.md) with git show origin/docs/project-readiness:docs/project-readiness.md because the register is absent on target. README.md, CLAUDE.md, docs/design-coverage.md and docs/design-review/README.md establish plain DOM modules, frozen paper styling, existing journeys and historical checks. Source paths below start in public/ unless noted. New interfaces and thresholds are recommendations.

### Current tap → storage → display

1. In features/meals/mealsui.js wire delegates #mealCard set clicks to pick. logic/meals.js plateOf joins shared foods with personal usual portions. LEARN_AFTER is 3 observations. The last five give a median rounded to 5 g. renderPlate and updateTotals use portion and total.
2. The data-act="log" button invokes logMeal. It checks ro, logItems and gram bounds, diverts guidePlate to saveGuidePlate and builds {person,date,slot,name,items,at,set?}. It clears the plate and displays success before awaiting commit(() => setDoc(doc(mealsCol),body)). A second submission allocates another ID. app.js commit races a 2500 ms timeout, so its return alone cannot prove acknowledgement.
3. startMeals listens from today minus 380 days. Snapshots rebuild meals then invoke renderPicker, renderDay, guide.draw, refreshCalories, stock.changed and healthChanged. renderDay filters by person/date and runs dayTotal and renderSum before showing #mealDay. app.js links refreshStocky and baselineChanged. logic/stocky.js mealUse reads actual grams. logic/baseline.js foodSignature uses meal ID plus updated or at, so a portion change must advance updated to invalidate an earlier confirmation.
4. Ordinary meal rows have Delete. Add grams is for unweighed pregnancy dishes. saveGuidePlate can update a shared set. A general same-ID portion editor is missing. Do not copy that shared-set side effect.

## A · Universal Quick Add

Create proposed logic/daily.js for pure ranking, review projection and repeat selection. Proposed shell/daily.js owns chooser, review, captured day, focus and temporary origin. Wire narrow readers and openers through app.js, reset on stop and ignore stale auth generations. Add both modules to sw.js SHELL. No framework, runtime package or new collection.

In shell/topbar.js put a labelled 44 px plus beside Search and Calendar. Provide the same action in the desktop header in index.html. Use styles.css shared patterns, core/icons.js, 8 px gaps, safe focus, reduced motion and one dialog. The prototype shows the full Quick Add label. Keep that accessible name on compact screens. Avoid fixed overlays on #wheelBtn, #dumpBtn or the return pill. Mirror shell/discovery.js blocked conditions for other sheets, tours, wheel and composing editors. Preserve Grow quickAction and Ctrl+K.

Use logic/discovery.js featureById and canUse. Map meal, weigh, spend and run to existing registry entries, list to stocky, check to a health check-in descriptor added once if absent. Require confirmed selfId() from core/owner.js before rendering, opening and saving. canEdit alone permits unknown identity. In partner view, offer only shared shopping in the picker. Ledger’s own page continues to support self spending. Never change For or overwrite another person’s plate.

|Action|Existing owner and recommended adapter|
|---|---|
|Meal|features/meals/mealsui.js openMealsFor(self,day,back) opens #meals. Extend in Meals to accept optional prefill. Protect rows, naming and guidePlate even for the same person/day.|
|Weight|features/weight/entryform.js openEntryFor(self,day,back) → #health. Honour busy return. Preserve mood, note and run via logic/grow.js entryBody. Never send partial fields as a full replacement.|
|Expense|Expose a narrow opener around features/ledger/ledgerui.js focusSpendingForm and openAdd when #ledger is visible. Keep existing wallet setup, validation, manualTxn and savingSpending.|
|Shopping item|Expose focus on Stocky's data-skform="row" at #stocky. features/stocky/stockyui.js addTyped → addRow → shopList. Retain pantry matching and onList. Flag same-name free text for review. Never create stock or spending.|
|Health check-in|features/grow/checkin.js openCheckin({person,date,opener,origin}) with explicit self. features/grow/baselinedata.js saveCheckin owns healthDays, optional burn and baselineSince. Retain dirty-close, conflict, clear confirmation, queued and late error flows.|
|Workout|features/training/trainui.js quickLog(day) or a narrow adapter around startLog(sessionId,day). Keep checkWorkout, submitWorkout, saveWorkout and existing plan matching.|

Rank up to three distinct eligible actions by confirmed uses in the past 28 local days. Use own meals, weight days, manual purchases, check-ins and workouts. For shared shopping count only the signed-in person’s successful Quick Add uses on this device. Never attribute shared list history to a person. Break ties and fill empty positions in table order. Cold start label Shortcuts. Freeze order while open. Today’s two custom destinations remain independent.

Capture source hash, scroll and focus. Use core/returnto.js hasReturn(), handOff and backAction. Omit back in openMealsFor/openEntryFor when a return already exists. Mark chooser data-no-handoff and explicitly hand off on page changes only. Keep the existing one-hour tab-local return and dismissal. No forced jumps after save. Suspend Review before opening any other sheet. Preserve an earlier return and offer a local way back to the review row via in-memory origin state. Never put personal content in a hash.

## C · Day Review and ordinary meal edits

Add an own-only button inside index.html #dyCheck. features/diary/diaryui.js render moves this stable element below #dyHero. Avoid injecting into rewritten dashboard HTML. Offer proposed openDayReview(opener) to 02’s app-wide Today when its actual host exists. Locally, features/today/todayui.js initToday(hooks) and refreshToday are present. Pass an opener via hooks and render a separate action after shortcutsHtml(prefs), outside the two shortcut slots. Verify against the final 02 file. #grow remains Grow Today. Dearly works independently.

Capture local today for the review. Use features/grow/baselinedata.js availability, readDay, healthDoc, isPending and onBaselineChange. readDay returns joined day, health, burn and original meals. Retain source IDs. Use training workoutList filtered by person/date, never double count joined legacy runs. Include features/ledger/ledgerui.js ledgerData().txns for own dated purchases with spentBy === self. Expose Ledger readiness/errors from startLedger. Use owner editors for ordinary rows and read-only links for imports or linked changes. No diary text, private notes, shared shopping totals or partner history. Refresh without replacing dirty inputs.

At most two optional prompts. Offer a check-in for someone with recent check-ins and no health record today, and a planned session from trainToday if still open with no matching workout or rest indication. Suppress prompts from unavailable, pending or cached-only sources. Retry only the affected reader. Skip lasts one review. Finish never writes a document, foodCheck, missed-day flag or assumed zero. Preserve an open draft’s date across midnight and start the next review on the new local day.

**Same-ID meal edit.** Offer Edit on ordinary own rows in renderDay and Review. Share a Meals-owned row renderer, validation and save path. Replace the row in place without disturbing the normal plate. Initialise from logged grams and slot. Keep original person, date, at, set membership, name and unknown fields. Scope is slot and portions. Use portion and logItems for changed grams, retain unchanged items exactly and advance updated beyond the previous revision. Never alter shared foods or mealSets. Validate each 0–3000 g and at least one positive row. Confirm saved-item removal through core/confirm.js confirmDelete with Keep default. Leave pregnancyDish in the established guide flow.

Compare original nutrients with portion(currentFood, originalGrams) before recalculation. On mismatch explain changed library data and show the new numbers before explicit acceptance or cancel. Preserve missing-food rows read-only. Never drop or reconstruct them silently.

**Pending and conflict handling.** Allocate doc(mealsCol) once per new draft. Freeze its ID and submission while pending. Guard duplicate taps and click-through when the UI changes. Clear the plate only on acknowledgement. Adapt the queued/onLate pattern in baselinedata.js. Definite rejection keeps the draft. Reconcile the reserved ID before Retry. Matching result means success, a different result needs review, unknown means wait. Never silently retry with a fresh ID. Check same person/day/slot and matching portions for a possible duplicate. Allow a deliberate second meal.

For edits, atomically check document existence, owner, date and opening revision before updating just the owned fields. Add a narrow transaction bridge in core/fs.js and parity in core/memdb.js if still absent. Keep rendering outside any retry callback. Changed or deleted rows require comparison or cancel, never recreate deleted records. Keep normal creation working offline with pending status. Defer conflicting edits until fresh. No general recovery infrastructure.

## B · Editable repeats

Use logic/meals.js slotAt, fitsSlot, rankSets, plateOf and usual. Offer one valid breakfast set after three distinct mornings in 28 days, in the relevant slot, with no breakfast on the selected day, confirmed history and a free plate. Exclude incomplete sets, missing foods and special menu dishes. Review breakfast only prefills. Not today hides for this day. Two dismissed days within seven pause the candidate for seven days from the second. Keep bounded counts, opaque IDs and dates under proposed device key journal-daily-{selfId}. No raw merchant, amount, food or private text. Memory fallback in demo or on storage failure. Keep ordinary actions available.

Use logic/shops.js whereChoices and whereMatches with own eligible manual purchases for recent merchants. Set Where via setWhere. Require amount, payment method and explicit confirmation. Flag same shop/date/amount for review. Preserve existing paintSug. Never blindly retry auto-ID money writes, including partial credit cycle outcomes. Reconcile against transactions first. Planned workouts use trainToday and recheck doneMap before explicit session selection. Require actual exercise details. A scheduled session never proves completion. Keep 07 receipt effects separate.

## Synthetic before and after

For meals/m1 the ID comes from the document path. This example groups unchanged fields separately for clarity.

```json
{
  "unchanged":{"person":"p1","date":"2026-12-17","slot":"breakfast","name":"Oats & milk","set":"breakfast","at":1797465600000},
  "before":{"items":[{"food":"oats","name":"Oats","g":50,"kcal":190,"carb":30,"protein":7,"fat":4},{"food":"milk","name":"Milk","g":160,"kcal":80,"carb":8,"protein":4.8,"fat":3.2}]},
  "after":{"items":[{"food":"oats","name":"Oats","g":60,"kcal":228,"carb":36,"protein":8.4,"fat":4.8},{"food":"milk","name":"Milk","g":160,"kcal":80,"carb":8,"protein":4.8,"fat":3.2}],"updated":1797465900000}
}
```

Inputs per 100 g are 380 kcal oats and 50 kcal milk. One meal changes from 270 to 308 kcal. Stocky sees 60 g oats in this fixture. The earlier food confirmation becomes stale. No summary write.

## Permissions and reversal

Root firestore.rules permits family reads and enforces own(person) for meals and workouts, ownDay for entries and burns, stricter healthDays shape, and Ledger manual purchase rules with import exceptions. Lists and libraries are shared. No permission, auth, deployment or backup schema changes. Use synthetic fixtures. Stage A → C → B, test each separately. Reverse by disabling repeats, then Review and chooser registration. Retain owner fixes and normal records. Old clients can ignore local rankings and updated. No deletion, migration or commercial design.
