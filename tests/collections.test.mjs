// The made-up payments and expected figures come from the collections analytics handoff (Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../public/logic/collections.js";
import { sumOf } from "../public/logic/ledgertabs.js";

const P = "Pregnancy", H = "Healthcare", R = "Running", F = "Fitness", WHO = ["", "p1", "p2"];
const PEOPLE = [{ id: "p1", name: "Amir" }, { id: "p2", name: "Lina" }];
let n = 0;
const T = (m, d, merchant, amount, cat, who, collections) => ({ id: `t${n++}`, date: `2026-${String(m + 7).padStart(2, "0")}-${String(d).padStart(2, "0")}`, merchant, amountSen: Math.round(amount * 100), cat, spentBy: WHO[who], type: amount < 0 ? "refund" : "purchase", collections });
const TX = [
  [0, 6, "Klinik Seri", 95, "medical", 2, [P, H]], [0, 13, "Farmasi Kita", 36.5, "medical", 1, [P, H]], [1, 2, "Klinik Seri", 145, "medical", 2, [P, H]],
  [1, 16, "Fresh Mart", 49.5, "groceries", 1, [P]], [1, 17, "City Parking", 12, "parking", 1, [P]], [2, 3, "Pusat Aman", 260, "medical", 2, [P, H]],
  [2, 14, "Little Nest", 92, "shopping", 2, [P]], [2, 20, "City Parking", 8, "parking", 1, [P]], [3, 2, "Klinik Seri", 120, "medical", 2, [P, H]],
  [3, 18, "Farmasi Kita", 58, "medical", 1, [P, H]], [3, 21, "Fresh Mart", 55, "groceries", 1, [P]], [4, 4, "Klinik Seri", 149, "medical", 2, [P, H]],
  [4, 9, "Little Nest", 90, "shopping", 2, [P]], [4, 16, "Farmasi Kita", 43, "medical", 1, [P, H]], [4, 19, "City Parking", 8, "parking", 1, [P]],
  [5, 1, "Fresh Mart", 39.5, "groceries", 2, [P]], [5, 5, "Little Nest", 245, "shopping", 2, [P]], [5, 8, "Farmasi Kita", 46.5, "medical", 1, [P, H]],
  [5, 11, "Klinik Dr Ana", 149, "medical", 1, [P, H]], [5, 12, "City Parking", 10, "parking", 1, [P]], [5, 17, "Little Nest", -35, "shopping", 2, [P]],
  [0, 10, "Trail Sports", 320, "shopping", 1, [R, F]], [1, 14, "City 10K", 75, "other", 1, [R]], [2, 2, "Trail Sports", 62, "shopping", 1, [R, F]],
  [3, 9, "River Half", 125, "other", 1, [R]], [3, 10, "Physio Studio", 100, "medical", 1, [R, H, F]], [4, 12, "Trail Sports", 89, "shopping", 1, [R, F]],
  [5, 7, "Park Run", 45, "other", 1, [R]], [5, 13, "Trail Sports", 135, "shopping", 2, [R, F]], [4, 4, "Smile Dental", 210, "medical", 2, [H]], [5, 14, "Move Studio", 130, "other", 2, [F]],
].map((r) => T(...r));
const NOW = "2026-12", DAY = "2026-12-31", KNOWN = { date: "2026-01-01", month: "2026-01" };
const SIX = C.periodOf("last-6", NOW);
const of = (key, { person = "", txns = TX, period = SIX } = {}) => C.inPeriod(C.inCollection(C.eligible(txns, person), key), period);

test("one collection: net, refunds, average, biggest payment and who paid", () => {
  const items = of("pregnancy"), s = C.summary(items, C.monthSeries(items, SIX, 1, KNOWN));
  assert.deepEqual([s.sen, s.n, s.refundedSen, s.avgSen, s.biggest.amountSen, s.months], [167600, 21, 3500, 27933, 26000, 6]);
  assert.deepEqual(C.groupPayers(items, PEOPLE).map((g) => [g.name, g.sen]), [["Lina", 120050], ["Amir", 47550]]);
  assert.deepEqual(C.groupCats(items).map((g) => [g.key, g.sen]), [["medical", 110200], ["shopping", 39200], ["groceries", 14400], ["parking", 3800]]);
  assert.equal(sumOf(C.overlapping(items)), 110200);
  assert.equal(C.overlapping(items).length, 10);
});

test("why the latest month changed, by category", () => {
  const c = C.changeOf(C.inCollection(C.eligible(TX), "pregnancy"), NOW, DAY, 1, KNOWN);
  assert.deepEqual([c.beforeSen, c.nowSen, c.diffSen], [29000, 45500, 16500]);
  assert.deepEqual(c.cats.map((x) => [x.key, x.sen]), [["shopping", 12000], ["groceries", 3950], ["medical", 350], ["parking", 200]]);
  assert.equal(c.cats.reduce((s, x) => s + x.sen, 0), c.diffSen);
});

test("an unfinished month is compared with the same days; history that isn't there is missing, not zero", () => {
  const items = C.inCollection(C.eligible(TX), "pregnancy");
  const c = C.changeOf(items, NOW, "2026-12-08", 1, KNOWN);
  assert.deepEqual([c.now, c.before, c.done], [["2026-12-01", "2026-12-08"], ["2026-11-01", "2026-11-08"], false]);
  assert.deepEqual([c.nowSen, c.beforeSen], [33100, 14900]);
  const m = C.changeOf(items, NOW, DAY, 1, { date: "2026-11-02", month: "2026-11" });
  assert.ok(m.missing); assert.equal(m.beforeSen, undefined); assert.equal(m.nowSen, 45500);
  const zero = C.changeOf(C.eligible([T(5, 1, "A", 10, "other", 1, [P])]), NOW, DAY, 1, KNOWN);
  assert.deepEqual([zero.beforeSen, zero.diffSen], [0, 1000]);
});

test("months before the records are null and stay out of the average; known empty months count as zero", () => {
  const items = of("running"), rows = C.monthSeries(items, SIX, 1, { date: "2026-08-10", month: "2026-09" });
  assert.deepEqual(rows.map((r) => r.sen), [null, null, 6200, 22500, 8900, 18000]);
  assert.equal(C.summary(items, rows).avgSen, 13900);
  assert.deepEqual(C.monthSeries([], SIX, 1, KNOWN).map((r) => r.sen), [0, 0, 0, 0, 0, 0]);
  assert.equal(C.summary([], []).avgSen, null);
  assert.deepEqual(C.knownFrom({ complete: true, first: "2026-07-06" }, 25), { date: "2026-07-06", month: "2026-07" });
  assert.equal(C.knownFrom({ complete: false, loadedFrom: "2026-07-06" }).month, "2026-08"); // July is only part loaded
  assert.equal(C.knownFrom({ complete: false, loadedFrom: "2026-07-01" }).month, "2026-07");
});

test("two collections: totals, gap, widest month, and shared payments counted once", () => {
  const a = of("pregnancy"), b = of("running"), c = C.compareMonths(a, b, SIX, 1, KNOWN);
  assert.deepEqual([sumOf(b), c.gapSen, c.widest.month, c.widest.a - c.widest.b], [95100, 72500, "2026-09", 29800]);
  const h = of("healthcare"), o = C.overlap(a, h);
  assert.deepEqual([sumOf(h), o.both.length, sumOf(o.both), sumOf(o.union), o.union.length], [141200, 10, 110200, 198600, 23]);
  assert.equal(sumOf(o.onlyA) + sumOf(o.onlyB) + sumOf(o.both), sumOf(o.union));
  assert.equal(C.compareMonths([], [], SIX, 1, KNOWN).widest, null);
});

test("two categories inside one collection", () => {
  const cat = (k) => of("pregnancy").filter((t) => C.catKey(t) === k), c = C.compareMonths(cat("medical"), cat("shopping"), SIX, 1, KNOWN);
  assert.deepEqual([sumOf(cat("medical")), sumOf(cat("shopping")), c.gapSen, c.rows.at(-1).b], [110200, 39200, 71000, 21000]);
});

test("taking a payment out of one collection leaves the others and the total alone", () => {
  const txns = TX.map((t) => (t.merchant === "Klinik Dr Ana" ? { ...t, collections: [H] } : t));
  assert.equal(sumOf(of("pregnancy", { txns })), 152700);
  assert.equal(sumOf(of("healthcare", { txns })), 141200);
  assert.equal(sumOf(C.eligible(txns)), sumOf(C.eligible(TX)));
});

test("one person, one month, one collection", () => {
  const items = of("running", { person: "p2", period: C.periodOf("2026-12", NOW) });
  assert.deepEqual(items.map((t) => t.amountSen), [13500]);
  assert.equal(items.filter((t) => t.amountSen < 0).length, 0);
});

test("the same id twice counts once, a shared refund lowers both, card payments and rebates stay out", () => {
  const t = T(5, 2, "Klinik", 50, "medical", 1, [P, H, R]), back = T(5, 3, "Klinik", -20, "medical", 1, [P, H]);
  const items = C.eligible([t, { ...t, amountSen: 6000 }, back, { ...t, id: "pay", type: "payment" }, { ...t, id: "reb", type: "rebate_credit" }]);
  assert.equal(items.length, 2);
  const o = C.overlap(C.inCollection(items, "pregnancy"), C.inCollection(items, "healthcare"));
  assert.deepEqual([sumOf(o.both), sumOf(o.union), o.union.length], [4000, 4000, 2]);
  const old = { ...t, date: "2026-01-02" };
  assert.deepEqual(C.mergeTxns([old, { ...back, date: "2026-12-03" }], [t], "2026-06-01"), [t]); // moved since; deleted since
});

test("names fold case and spaces, and the newest spelling shows", () => {
  const list = C.collectionList(C.eligible([T(0, 1, "A", 1, "other", 1, ["running  shoes"]), T(1, 1, "A", 1, "other", 1, [" Running Shoes "])]));
  assert.deepEqual(list, [{ key: "running shoes", name: "Running Shoes" }]);
  assert.equal(C.nameKey("  RUNNING   shoes"), "running shoes");
  assert.equal(C.partnerOf(C.eligible(TX), C.collectionList(C.eligible(TX)), "pregnancy"), "healthcare");
  assert.equal(C.partnerOf([], [{ key: "a", name: "A" }], "a"), null);
});

test("shares only when they mean something; nobody named and no category are said", () => {
  const g = (...sens) => sens.map((sen) => ({ sen }));
  assert.deepEqual(C.shares(g(300, 100)), [75, 25]);
  assert.equal(C.shares(g(300, -100)), null);
  assert.equal(C.shares(g(0)), null);
  assert.equal(C.shares([]), null);
  const odd = [{ id: "x", date: "2026-12-01", amountSen: 100, type: "purchase" }];
  assert.equal(C.groupCats(odd)[0].name, "No category");
  assert.equal(C.groupPayers(odd, PEOPLE)[0].name, "Not said");
});

test("periods follow pay months over a new year; picking the other side swaps", () => {
  assert.deepEqual(C.periodOf("last-3", "2027-01"), { from: "2026-11", to: "2027-01" });
  assert.deepEqual(C.periodOf("all", "2027-01", [{ date: "2026-11-25" }], 25), { from: "2026-12", to: "2027-01" });
  assert.deepEqual(C.periodOf("all", NOW), { from: NOW, to: NOW });
  const items = [T(5, 25, "A", 10, "other", 1, [P])];
  assert.deepEqual(C.monthSeries(items, { from: "2026-12", to: "2027-01" }, 25, KNOWN).map((r) => r.sen), [0, 1000]);
  assert.deepEqual(C.pickSide({ a: "x", b: "y" }, "a", "y"), { a: "y", b: "x" });
  assert.deepEqual(C.pickSide({ a: "x", b: "y" }, "b", "z"), { a: "x", b: "z" });
});
