// Ledger planning (public/logic/allocation.js): instalments, freed money, presets, favourites, overrides, history,
// planned vs actual and the monthly review. IDs from TESTS.md.
import test from "node:test";
import assert from "node:assert/strict";
import {
  splitSen, instalment, timeline, freedUp, presetSplit, checkPreset, favouriteOf, canSetFavourite, checkAllocation, inForce,
  monthAllocations, allocationHistory, plannedVsActual, monthReview, checkCarry, carryAllocations, BUILT_IN,
} from "../public/logic/allocation.js";
import { planView } from "../public/logic/moneyplan.js";

const laptop = { id: "lap", name: "Laptop", amountSen: 30000, startMonth: "2026-07", endMonth: "2027-06", dueDay: 18, totalSen: 360000 };
const fridge = { id: "fr", name: "Refrigerator", amountSen: 15000, startMonth: "2026-03", endMonth: "2027-02", dueDay: 18 };
const phone = { id: "ph", name: "iPhone", amountSen: 18000, startMonth: "2026-09", endMonth: "2027-08", dueDay: 18 };

test("sen always add up, ties go the same way every time", () => {
  assert.deepEqual(splitSen(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(splitSen(15001, [50, 30, 20]), [7501, 4500, 3000]);
  for (const t of [1, 7, 99, 15001, 30000]) assert.equal(splitSen(t, [20, 70, 10]).reduce((a, b) => a + b, 0), t);
  assert.deepEqual(splitSen(0, [1, 2]), [0, 0]);
});

test("A06 / instalment tracking: 4 paid, 1 billed, 7 to come; what's on this statement and future ones; purchase counted once", () => {
  const s = instalment(laptop, "2026-11", 1, { "lap_2026-07": {}, "lap_2026-08": {}, "lap_2026-09": {}, "lap_2026-10": {} });
  assert.deepEqual([s.paidCount, s.billed, s.upcoming, s.number], [4, 1, 7, 5]);
  assert.deepEqual([s.leftSen, s.billedSen, s.futureSen, s.purchaseSen], [240000, 30000, 210000, 360000]);
  assert.equal(s.freeFrom, "2027-07");
  const done = instalment(laptop, "2027-08", 1, {});
  assert.equal(done.done, true); assert.equal(done.leftSen, 0);
});

test("the timeline follows three plans to their end, and shows the money freed each month", () => {
  const t = timeline([laptop, fridge, phone], "2026-12", 12);
  assert.equal(t[0].dueSen, 63000);
  const mar = t.find((m) => m.month === "2027-03");
  assert.equal(mar.dueSen, 48000); assert.deepEqual(mar.freed.map((f) => f.id), ["fr"]);
  assert.equal(t.find((m) => m.month === "2027-02").plans.find((p) => p.id === "fr").last, true);
  assert.deepEqual(freedUp([laptop, fridge, phone], "2027-03").map((f) => [f.source, f.amountSen, f.from]), [["fr", 15000, "2027-03"]]);
});

test("presets: savings and debt share 100%, spending takes the rest, sen add up", () => {
  assert.equal(checkPreset({ name: "x", savingsPct: 70, debtPct: 40 }).ok, false);
  assert.deepEqual(presetSplit({ savingsPct: 20, debtPct: 70 }, 30000), { savingsSen: 6000, debtSen: 21000, spendSen: 3000 });
  assert.deepEqual(presetSplit({ savingsPct: 33, debtPct: 33 }, 15001), { savingsSen: 4950, debtSen: 4950, spendSen: 5101 });
  // Favourites: each owner's own, else the household's, else Balanced; never set for the other person.
  const favs = { both: { preset: "savings" }, p1: { preset: "debt" } };
  assert.equal(favouriteOf("p1", favs).id, "debt");
  assert.equal(favouriteOf("p2", favs).id, "savings");
  assert.equal(favouriteOf("p2", {}).id, BUILT_IN[0].id);
  assert.equal(canSetFavourite("p2", "p1"), false); assert.equal(canSetFavourite("both", "p1"), true);
});

test("P01: 490 planned for deposits and 60 for spending; an existing 20 deposit linked: target 490, actual 20, 470 to go; a one-cycle override ends and the favourite resumes", () => {
  const base = checkAllocation({ source: "fr", owner: "both", amountSen: 55000, from: "2026-11", parts: [{ dest: "goal:g1", sen: 30000 }, { dest: "goal:g2", sen: 19000 }, { dest: "spend", sen: 6000 }] });
  assert.equal(base.ok, true);
  const allocs = [{ id: "a1", created: 1, ...base.allocation }];
  const moves = [{ id: "d", goal: "g2", kind: "in", amountSen: 2000, date: "2026-12-05", alloc: "a1", person: "p1" }];
  let r = plannedVsActual({ allocs, moves, m: "2026-12", pay: 1 });
  assert.deepEqual([r.targetSen, r.actualSen, r.remainingSen], [49000, 2000, 47000], "spending is never part of a deposit target");
  assert.equal(moves.length, 1, "linking created no movement");
  // This month only, a different split.
  const once = checkAllocation({ source: "fr", owner: "both", amountSen: 55000, from: "2026-12", kind: "once", parts: [{ dest: "goal:g1", sen: 55000 }] });
  allocs.push({ id: "a2", created: 2, ...once.allocation });
  assert.equal(inForce(allocs, "fr", "both", "2026-12").id, "a2");
  assert.equal(inForce(allocs, "fr", "both", "2027-01").id, "a1", "next month the usual split is back");
  // An ongoing change from February replaces it from then on, never before.
  allocs.push({ id: "a3", created: 3, ...checkAllocation({ source: "fr", owner: "both", amountSen: 55000, from: "2027-02", parts: [{ dest: "debt:loan", sen: 55000 }] }).allocation });
  assert.equal(inForce(allocs, "fr", "both", "2027-01").id, "a1");
  assert.equal(inForce(allocs, "fr", "both", "2027-03").id, "a3");
  // Different owners keep their own.
  allocs.push({ id: "b1", created: 4, ...checkAllocation({ source: "fr", owner: "p1", amountSen: 1001, from: "2026-12", parts: [{ dest: "goal:g1", sen: 1001 }] }).allocation });
  assert.equal(monthAllocations(allocs, "2026-12", { owner: "p1" }).list.length, 1);
  assert.equal(monthAllocations(allocs, "2026-12").savingsSen, 55000 + 1001);
  assert.equal(checkAllocation({ amountSen: 15000, from: "2027-03", parts: [{ dest: "goal:g", sen: 10000 }] }).ok, false, "split totals must match");
  // History keeps past decisions inspectable.
  const h = allocationHistory(allocs, "2027-03", 5);
  assert.deepEqual(h.map((x) => x.month), ["2027-03", "2027-02", "2027-01", "2026-12", "2026-11"]);
  assert.equal(h.find((x) => x.month === "2026-12").list.some((a) => a.id === "a2"), true);
});

test("P02: finishing the review twice plans the carry-forward once; reopening keeps past decisions", () => {
  const v = planView({ plan: { incomeSen: 505000, payDay: 25 }, commitments: [], txns: [{ id: "t", type: "purchase", cat: "groceries", date: "2026-09-10", amountSen: 450000 }], day: "2026-09-24" });
  const pva = { rows: [{ goal: "edu", name: "Education", targetSen: 4000, actualSen: 2000, remainingSen: 2000 }] };
  const r = monthReview({ v, inbox: [{ status: "open" }, { status: "later" }, { status: "resolved" }], pva, depositsSen: 21000, extraRepaidSen: 25000 });
  assert.equal(r.leftSen, 9000); assert.equal(r.unresolved, 2);
  assert.deepEqual(r.gaps.map((g) => [g.dest, g.sen]), [["goal:edu", 2000]]);
  assert.equal(checkCarry([{ dest: "goal:edu", sen: 2000 }, { dest: "debt:car", sen: 1000 }], r.leftSen).ok, true);
  assert.equal(checkCarry([{ dest: "goal:edu", sen: 10000 }], r.leftSen).ok, false);
  const first = carryAllocations(v.month, [{ dest: "goal:edu", sen: 2000 }], { by: "p1", at: 1 });
  const again = carryAllocations(v.month, [{ dest: "goal:edu", sen: 2000 }], { by: "p2", at: 2 });
  assert.deepEqual(first.map((a) => a.id), again.map((a) => a.id), "the same ids: written again, never doubled");
  assert.equal(first[0].body.from, "2026-10"); assert.equal(first[0].body.kind, "once");
});
