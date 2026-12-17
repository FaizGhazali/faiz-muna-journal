// Daily logging (decision 03): Quick Add ranking, the breakfast repeat and its pauses, Day Review, the same-ID meal edit.
// Synthetic data only. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  QUICK, allowedQuick, quickCounts, rankQuick, cleanDaily, repeatHidden, dismissRepeat, noteListUse, breakfastRepeat,
  recentMerchants, reviewDay, reviewPrompts, editRows, mealPatch, revisionOf, sameMealAs,
} from "../public/logic/daily.js";
import { foodSignature } from "../public/logic/baseline.js";
import { mealUse } from "../public/logic/stocky.js";
import { dayTotal } from "../public/logic/meals.js";

const oats = { id: "oats", name: "Oats", kcal: 380, carb: 60, protein: 14, fat: 8 };
const milk = { id: "milk", name: "Milk", kcal: 50, carb: 5, protein: 3, fat: 2 };
const foods = [oats, milk];
const set = { id: "breakfast", name: "Oats & milk", items: [{ food: "oats", g: 40 }, { food: "milk", g: 200 }], slots: ["breakfast"] };
const item = (f, g) => ({ food: f.id, name: f.name, g, kcal: Math.round(f.kcal * g / 100), carb: Math.round(f.carb * g) / 100, protein: Math.round(f.protein * g * 10 / 100) / 10, fat: Math.round(f.fat * g * 10 / 100) / 10 });
const bfast = (date, og, person = "p1", extra = {}) => ({ id: `b-${person}-${date}`, person, date, slot: "breakfast", name: "Oats & milk", set: "breakfast", at: 1, items: [item(oats, og), item(milk, 160)], ...extra });
const history = [bfast("2026-12-14", 45), bfast("2026-12-15", 55), bfast("2026-12-16", 50), bfast("2026-12-16", 190, "p2")];
const m1 = { id: "m1", person: "p1", date: "2026-12-17", slot: "breakfast", name: "Oats & milk", set: "breakfast", at: 1797465600000, items: [item(oats, 50), item(milk, 160)] };

test("DL-02 Quick Add: own history ranks, ties and cold start follow the table, the rest appear once", () => {
  const all = allowedQuick({ self: "p1", viewed: "p1" });
  assert.deepEqual(all.map((a) => a.id), QUICK.map((a) => a.id));
  const cold = rankQuick(all, {});
  assert.equal(cold.cold, true);
  assert.deepEqual(cold.top.map((a) => a.id), ["meal", "weigh", "spend"]);
  assert.deepEqual(cold.rest.map((a) => a.id), ["list", "check", "run"]);
  const counts = quickCounts({ self: "p1", day: "2026-12-17", meals: [...history, bfast("2026-11-01", 50)],
    entries: [{ person: "p1", date: "2026-12-10", weight: 70 }, { person: "p2", date: "2026-12-11", weight: 60 }],
    txns: [{ spentBy: "p1", type: "purchase", source: "manual", date: "2026-12-12" }, { spentBy: "p1", type: "purchase", source: "statement_import", date: "2026-12-12" }, { spentBy: "p2", type: "purchase", source: "manual", date: "2026-12-12" }],
    workouts: [{ person: "p1", date: "2026-12-16" }, { person: "p1", date: "2026-12-15" }, { person: "p1", date: "2026-12-14" }, { person: "p1", date: "2026-12-13" }],
    listUses: ["2026-12-17"] });
  assert.deepEqual(counts, { meal: 3, weigh: 1, spend: 1, list: 1, check: 0, run: 4 }); // the other person's and imports never count
  const r = rankQuick(all, counts);
  assert.deepEqual(r.top.map((a) => a.id), ["run", "meal", "weigh"]);
  assert.deepEqual([...r.top, ...r.rest].map((a) => a.id).sort(), QUICK.map((a) => a.id).sort()); // each once
});

test("DL-15 Quick Add: no confirmed person = nothing; viewing the other person = only the shared list", () => {
  assert.deepEqual(allowedQuick({ self: null, viewed: "p1" }), []);
  assert.deepEqual(allowedQuick({ self: "p1", viewed: "p2" }).map((a) => a.id), ["list"]);
  assert.deepEqual(allowedQuick({ self: "p1", viewed: "p1", can: (f) => f !== "run" }).map((a) => a.id), ["meal", "weigh", "spend", "list", "check"]);
});

test("DL-04 breakfast repeat: three own mornings learn 50 g oats and 160 g milk, 270 kcal", () => {
  const r = breakfastRepeat({ self: "p1", day: "2026-12-17", meals: history, sets: [set], foods });
  assert.equal(r.key, "breakfast:breakfast");
  assert.deepEqual(r.rows.map((x) => [x.food, x.g]), [["oats", 50], ["milk", 160]]); // the other person's 190 g never counts
  assert.equal(r.kcal, 270);
  assert.equal(breakfastRepeat({ self: "p1", day: "2026-12-17", meals: [...history, m1], sets: [set], foods }), null, "breakfast already logged");
  assert.equal(breakfastRepeat({ self: "p1", day: "2026-12-17", meals: history.slice(1), sets: [set], foods }), null, "only two mornings");
  assert.equal(breakfastRepeat({ self: "p1", day: "2026-12-17", meals: history, sets: [set], foods: [oats] }), null, "a food was deleted");
  assert.equal(breakfastRepeat({ self: "p1", day: "2026-12-17", meals: history, sets: [{ ...set, pregnancyDish: "x" }], foods }), null, "guide dish");
  assert.equal(breakfastRepeat({ self: "p2", day: "2026-12-17", meals: history, sets: [set], foods }), null, "never from the other person's history");
});

test("DL-14 repeat restraint: one Not today hides that day; 16 and 17 Dec pause through 23 Dec", () => {
  const k = "breakfast:breakfast";
  let s = dismissRepeat({}, k, "2026-12-16");
  assert.equal(repeatHidden(s, k, "2026-12-16"), true);
  assert.equal(repeatHidden(s, k, "2026-12-17"), false);
  s = dismissRepeat(s, k, "2026-12-17");
  for (const d of ["2026-12-17", "2026-12-20", "2026-12-23"]) assert.equal(repeatHidden(s, k, d), true, d);
  assert.equal(repeatHidden(s, k, "2026-12-24"), false);
  assert.equal(repeatHidden(s, "breakfast:other", "2026-12-18"), false, "other candidates untouched");
  // Two dismissals more than a week apart don't pause.
  const far = dismissRepeat(dismissRepeat({}, k, "2026-12-01"), k, "2026-12-10");
  assert.equal(repeatHidden(far, k, "2026-12-11"), false);
  // Cleaning drops junk and keeps only dates and ids.
  assert.deepEqual(cleanDaily({ list: ["2026-12-01", "nope", 3], repeat: { "a b": {}, ok: { days: ["2026-12-01"], until: "x" } } }), { list: ["2026-12-01"], repeat: { ok: { days: ["2026-12-01"] } } });
  assert.deepEqual(noteListUse({}, "2026-12-17").list, ["2026-12-17"]);
});

test("DL-11 recent shops: own typed purchases only, newest first, once each", () => {
  const txns = [
    { spentBy: "p1", type: "purchase", source: "manual", date: "2026-12-10", raw: "Kedai A", at: 1 },
    { spentBy: "p1", type: "purchase", source: "manual", date: "2026-12-15", raw: "kedai a", at: 2 },
    { spentBy: "p1", type: "purchase", source: "manual", date: "2026-12-14", raw: "Pasar", at: 1 },
    { spentBy: "p2", type: "purchase", source: "manual", date: "2026-12-16", raw: "Theirs", at: 1 },
    { spentBy: "p1", type: "purchase", source: "setel_import", date: "2026-12-16", raw: "PETRONAS", at: 1 },
  ];
  assert.deepEqual(recentMerchants({ self: "p1", day: "2026-12-17", txns }), ["kedai a", "Pasar"]);
});

test("DL-06 Day Review: own records only, real totals, nothing guessed", () => {
  const r = reviewDay({ self: "p1", day: "2026-12-17", meals: [m1, { ...m1, id: "x", person: "p2" }],
    entries: [{ person: "p1", date: "2026-12-17", weight: 61.5, run: { km: 3 } }], workouts: [], health: { person: "p1", date: "2026-12-17", updated: 1 },
    txns: [{ spentBy: "p1", date: "2026-12-17", type: "purchase", amountSen: 1250 }, { spentBy: "p2", date: "2026-12-17", type: "purchase", amountSen: 999 }] });
  assert.deepEqual(r.meals.map((m) => m.id), ["m1"]);
  assert.equal(r.kcal, 270);
  assert.equal(r.weight, 61.5);
  assert.deepEqual(r.entryRun, { km: 3 });
  assert.equal(r.health, null, "an empty health doc is not a check-in");
  assert.equal(r.spendSen, 1250);
  const empty = reviewDay({ self: "p1", day: "2026-12-17" });
  assert.equal(empty.weight, null); assert.equal(empty.meals.length, 0);
});

test("DL-16 Day Review prompts: at most two, never from a source that isn't ready, Skip hides one", () => {
  const review = reviewDay({ self: "p1", day: "2026-12-17" });
  const healthDays = [{ person: "p1", date: "2026-12-10" }, { person: "p1", date: "2026-12-12" }];
  const runs = [{ id: "s1", title: "Easy walk" }];
  const all = reviewPrompts({ day: "2026-12-17", review, healthDays, self: "p1", runs, ready: { health: "ready", workouts: "ready" } });
  assert.deepEqual(all.map((p) => p.key), ["check", "run:s1"]);
  assert.deepEqual(reviewPrompts({ day: "2026-12-17", review, healthDays, self: "p1", runs, ready: { health: "cached", workouts: "failed" } }), []);
  assert.deepEqual(reviewPrompts({ day: "2026-12-17", review, healthDays, self: "p1", runs, ready: { health: "ready", workouts: "ready" }, skipped: ["check"] }).map((p) => p.key), ["run:s1"]);
  assert.deepEqual(reviewPrompts({ day: "2026-12-17", review, healthDays: healthDays.slice(0, 1), self: "p1", runs: [], ready: { health: "ready", workouts: "ready" } }), []);
});

test("DL-07/08 same-ID meal edit: 50 → 60 g oats, 270 → 308 kcal, unchanged item kept exactly, confirmation goes stale", () => {
  const rows = editRows(m1, foods);
  assert.deepEqual(rows.map((r) => [r.g, r.drift, r.gone]), [[50, false, false], [160, false, false]]);
  rows[0].g = 60;
  const out = mealPatch(m1, { slot: "breakfast", rows, now: 1797465900000 });
  assert.deepEqual(Object.keys(out.patch).sort(), ["items", "updated"]);
  assert.deepEqual(out.patch.items[0], { food: "oats", name: "Oats", g: 60, kcal: 228, carb: 36, protein: 8.4, fat: 4.8 });
  assert.equal(out.patch.items[1], m1.items[1], "untouched item is the same object");
  assert.equal(out.kcal, 308);
  assert.equal(out.patch.updated, 1797465900000);
  const after = { ...m1, ...out.patch };
  assert.equal(after.at, m1.at); assert.equal(after.id, "m1");
  assert.equal(dayTotal([after]).kcal, 308);
  assert.notEqual(foodSignature([m1]), foodSignature([after]), "an earlier All meals logged is stale");
  assert.equal(mealUse([after], "oats", "2026-12-17", "2026-12-17"), 60, "Stocky sees 60 g");
  assert.equal(revisionOf(after), 1797465900000);
  // updated always moves forward, even with a clock behind the saved revision.
  assert.equal(mealPatch({ ...m1, updated: 5e12 }, { rows: editRows(m1, foods).map((r, i) => (i ? r : { ...r, g: 60 })), now: 1 }).patch.updated, 5e12 + 1);
});

test("DL-09 meal edit guards: nothing changed, bad grams, empty plate, library drift, gone food, removal", () => {
  assert.equal(mealPatch(m1, { slot: "breakfast", rows: editRows(m1, foods), now: 2 }).nothing, true);
  assert.match(mealPatch(m1, { rows: editRows(m1, foods).map((r) => ({ ...r, g: 3001 })), now: 2 }).error, /0 to 3000/);
  assert.match(mealPatch(m1, { rows: editRows(m1, foods).map((r) => ({ ...r, removed: true })), now: 2 }).error, /at least one/);
  assert.deepEqual(mealPatch(m1, { slot: "snack", rows: editRows(m1, foods), now: 2 }).patch, { slot: "snack", updated: 1797465600001 });
  // The library's oats changed since logging: the change must be accepted first.
  const newOats = { ...oats, kcal: 400 }, drift = editRows(m1, [newOats, milk]);
  assert.equal(drift[0].drift, true);
  drift[0].g = 60;
  assert.equal(mealPatch(m1, { rows: drift, now: 2 }).drift, true);
  assert.equal(mealPatch(m1, { rows: drift, accept: true, now: 2 }).patch.items[0].kcal, 240);
  // Milk deleted from the library: kept read only, exactly as saved.
  const gone = editRows(m1, [oats]);
  assert.equal(gone[1].gone, true);
  gone[0].g = 60;
  assert.equal(mealPatch(m1, { rows: gone, now: 2 }).patch.items[1], m1.items[1]);
  // Removing milk lists it, so Save can ask.
  const rm = editRows(m1, foods); rm[1].removed = true;
  const o = mealPatch(m1, { rows: rm, now: 2 });
  assert.deepEqual(o.removed, ["Milk"]); assert.equal(o.patch.items.length, 1);
});

test("DL-05 possible double save: same person, day, meal and grams; a different id only", () => {
  const body = { person: "p1", date: "2026-12-17", slot: "breakfast", items: [item(milk, 160), item(oats, 50)] };
  assert.equal(sameMealAs([m1], body)?.id, "m1");
  assert.equal(sameMealAs([m1], body, "m1"), null);
  assert.equal(sameMealAs([m1], { ...body, slot: "lunch" }), null);
  assert.equal(sameMealAs([m1], { ...body, person: "p2" }), null);
});
