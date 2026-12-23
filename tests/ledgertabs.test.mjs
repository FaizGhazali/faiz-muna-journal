// Ledger's tabs (public/logic/ledgertabs.js), on made-up spending.
import test from "node:test";
import assert from "node:assert/strict";
import { LEDGER_TABS, ledgerRoute, payForecast, afterSpending, likeForLike, splitByPerson, inside, sumOf, sameSpending, lastPaidWith, rebateHistory, monthsLoaded, upcomingDates } from "../public/logic/ledgertabs.js";
import { planView, DEFAULT_BUCKETS } from "../public/logic/moneyplan.js";
import { cycleOf } from "../public/logic/ledger.js";
import { viewOf } from "../public/logic/grow.js";

const buy = (o) => ({ type: "purchase", cat: "dining", spentBy: "p1", account: "a", date: "2026-12-10", merchant: "Kopi", amountSen: 1200, at: 1, ...o });

test("every tab and old address opens the right tab", () => {
  for (const t of LEDGER_TABS) { assert.deepEqual(ledgerRoute(t.href), { tab: t.id, page: t.id }); assert.equal(viewOf(t.href, "meals"), "ledger"); }
  assert.deepEqual(ledgerRoute(""), { tab: "month", page: "month" });
  assert.deepEqual(ledgerRoute("#ledger/nowhere"), { tab: "month", page: "month" });
  for (const [h, tab] of [["#ledger/spend/fun", "spending"], ["#ledger/spend/all", "spending"], ["#ledger/fuel", "spending"], ["#ledger/analytics", "plan"], ["#ledger/tax", "plan"]]) assert.deepEqual(ledgerRoute(h), { tab, page: "sub" });
});

test("the payday forecast carries on at the pace so far, without counting today or unpaid bills twice", () => {
  const plan = { incomeSen: 300000, payDay: 25, buckets: DEFAULT_BUCKETS };
  const commitments = [{ id: "c", name: "House", bucket: "essentials", amountSen: 100000, dueDay: 20, startMonth: "2026-01" }];
  const txns = [buy({ date: "2026-11-26", amountSen: 40000 }), buy({ date: "2026-12-14", amountSen: 20000 })];
  const v = planView({ plan, commitments, paid: {}, txns, day: "2026-12-14" }); // day 20 of 30
  assert.equal(v.freeSen, 140000);
  assert.deepEqual(payForecast(v, "2026-12-14"), { paceSen: 3000, days: 20, ahead: 10, leftSen: 110000 });
  const last = planView({ plan, commitments, paid: {}, txns, day: "2026-12-24" });
  assert.equal(payForecast(last, "2026-12-24").leftSen, last.freeSen); // nothing left to project on the last day
  assert.equal(payForecast(planView({ plan, day: "2026-11-26" }), "2026-11-26"), null); // two days in
});

// ---------- the forecast before saving is the one after it ----------
const APRIL = { incomeSen: 100000, payDay: 1, buckets: DEFAULT_BUCKETS };
const seen = (txns, day = "2026-04-10", plan = APRIL, commitments = []) => { const v = planView({ plan, commitments, txns, day }); return { v, fc: payForecast(v, day) }; };

test("another RM100 on 10 April: RM700 before, RM400 in the preview and once saved, RM700 after Undo", () => {
  const old = buy({ id: "a", date: "2026-04-03", amountSen: 10000 }), t = buy({ id: "b", date: "2026-04-10", amountSen: 10000 });
  const before = seen([old]);
  assert.deepEqual([before.v.freeSen, before.fc.paceSen, before.fc.ahead, before.fc.leftSen], [90000, 1000, 20, 70000]);
  const after = afterSpending(before.v, t), fc = payForecast(after, "2026-04-10"), saved = seen([old, t]);
  assert.deepEqual([after.freeSen, fc.paceSen, fc.leftSen], [80000, 2000, 40000]);
  assert.deepEqual([saved.v.freeSen, saved.fc.paceSen, saved.fc.leftSen], [80000, 2000, 40000]);
  assert.equal(seen([old]).fc.leftSen, 70000);
});

test("the preview matches a fresh plan for every kind of item, day and payday", () => {
  const loan = [{ id: "c", name: "PayLater", bucket: "debt", amountSen: 5000, dueDay: 5, startMonth: "2026-01" }], old = [buy({ date: "2026-04-01", amountSen: 3333 }), buy({ date: "2026-03-27", amountSen: 1111 })];
  const items = [buy({ amountSen: 1 }), buy({ amountSen: 4567 }), buy({ type: "refund", amountSen: -1999 }), buy({ type: "refund", amountSen: -9999 }), buy({ type: "payment", cat: "payment", amountSen: -5000 }), buy({ cat: "bnpl", amountSen: 5000 }), buy({ amountSen: 200000 })];
  let compared = 0;
  for (const payDay of [1, 25]) for (const day of ["2026-04-01", "2026-04-02", "2026-04-03", "2026-04-10", "2026-04-24", "2026-04-25", "2026-04-30"]) for (const date of [day, "2026-04-01", "2026-03-20"]) for (const x of items) {
    const t = { ...x, date }, plan = { ...APRIL, payDay }, now = seen(old, day, plan, loan), saved = seen([...old, t], day, plan, loan), after = afterSpending(now.v, t);
    if (!after) { assert.equal(saved.v.freeSen, now.v.freeSen); continue; } // another month, a card payment or PayLater
    compared++;
    assert.deepEqual([after.freeSen, after.spentSen, after.perDaySen, payForecast(after, day)], [saved.v.freeSen, saved.v.spentSen, saved.v.perDaySen, saved.fc]);
  }
  assert.ok(compared > 100);
  assert.equal(payForecast(afterSpending(seen([], "2026-04-02").v, buy({ date: "2026-04-02" })), "2026-04-02"), null); // too early
  assert.equal(afterSpending(null, items[0]), null);
});

test("this month compares with the same days of the last one, a finished month with a whole one", () => {
  assert.deepEqual(likeForLike("2026-12-16", "2026-12", 25), { now: ["2026-11-25", "2026-12-16"], before: ["2026-10-25", "2026-11-15"], days: 22, done: false });
  assert.deepEqual(likeForLike("2026-12-16", "2026-11", 25), { now: ["2026-10-25", "2026-11-24"], before: ["2026-09-25", "2026-10-24"], days: 31, done: true });
  assert.deepEqual(likeForLike("2026-03-31", "2026-03", 1).before, ["2026-02-01", "2026-02-28"]); // never past the shorter month
});

test("each person's part adds up to the household's, refunds and unnamed items included", () => {
  const items = [buy({}), buy({ spentBy: "p2", amountSen: 5000 }), buy({ type: "refund", amountSen: -200 }), buy({ spentBy: undefined, amountSen: 700 })];
  const rows = splitByPerson(items, [{ id: "p1", name: "Amir" }, { id: "p2", name: "Lina" }]);
  assert.deepEqual(rows.map((r) => [r.name, r.sen]), [["Amir", 1000], ["Lina", 5000], ["Not said", 700]]);
  assert.equal(sumOf(rows.map((r) => ({ amountSen: r.sen }))), sumOf(items));
  assert.equal(splitByPerson(items.slice(0, 1), [{ id: "p1", name: "Amir" }]).length, 1);
  assert.equal(inside(items, ["2026-12-11", "2026-12-12"]).length, 0);
});

test("the same shop, amount and day is asked about; anything different isn't", () => {
  const txns = [buy({ id: "x" }), buy({ id: "y", spentBy: "p2", at: 9 })], same = { shop: "kopi", date: "2026-12-10", amountSen: 1200 };
  assert.equal(sameSpending(txns, same).id, "y"); // either of you may have logged it
  for (const other of [{ shop: "Kopi 2" }, { date: "2026-12-11" }, { amountSen: 1201 }, { type: "refund" }]) assert.equal(sameSpending(txns, { ...same, ...other }), null);
});

test("Paid with follows this person's last visit, only to a card still in use", () => {
  const txns = [buy({ account: "a", date: "2026-12-01" }), buy({ account: "b", date: "2026-12-05" }), buy({ account: "c", date: "2026-12-09", spentBy: "p2" })];
  assert.equal(lastPaidWith(txns, "KOPI", "p1", ["a", "b", "c"]), "b");
  assert.equal(lastPaidWith(txns, "Kopi", "p1", ["a"]), "a");
  assert.equal(lastPaidWith(txns, "", "p1", ["a"]), null);
  assert.equal(lastPaidWith(txns, "New place", "p1", ["a"]), null);
});

test("rebate history says what came in, short, missing or still on its way", () => {
  const card = { id: "a", statementDay: 20, dueDay: 10 }, cycles = {}, rebates = {};
  const close = (day, sen) => { const c = cycleOf(card, day); cycles[c.id] = { ...c, account: "a", status: "closed" }; if (sen != null) rebates[c.id] = { totalSen: sen }; };
  close("2026-07-20", 2600); close("2026-08-20", 2700); close("2026-09-20", 2800); close("2026-10-20", 3000); close("2026-11-20", 3200);
  const credit = (date, sen) => buy({ type: "rebate_credit", cat: "other", date, posted: date, amountSen: -sen });
  const txns = [credit("2026-09-20", 2700), credit("2026-10-19", 2200), credit("2026-08-20", 2600), buy({ date: "2026-11-01" })];
  assert.deepEqual(rebateHistory(card, { cycles, rebates, txns }).map((r) => [r.statement, r.status, r.creditedSen, r.diffSen]), [
    ["2026-11-20", "waiting", 0, 0], ["2026-10-20", "missing", 0, 0], ["2026-09-20", "short", 2200, -600], ["2026-08-20", "credited", 2700, 0], ["2026-07-20", "credited", 2600, 0]]);
  assert.deepEqual(rebateHistory({ ...card, id: "b" }, { cycles, rebates, txns }), []);
});

// Closes 20 Jan and 20 Feb 2025, RM26 due for January.
const JAN = (() => {
  const card = { id: "a", statementDay: 20, dueDay: 10 }, cycles = {}, jan = cycleOf(card, "2025-01-20"), feb = cycleOf(card, "2025-02-20");
  for (const c of [jan, feb]) cycles[c.id] = { ...c, status: "closed" };
  const credit = (o) => buy({ type: "rebate_credit", cat: "other", date: "2025-02-19", posted: "2025-02-19", amountSen: -2600, ...o });
  const row = (txns, more = {}) => rebateHistory(more.card ?? card, { cycles, rebates: { [jan.id]: { totalSen: 2600 } }, txns, ...more }).find((r) => r.statement === "2025-01-20");
  return { card, cycles, jan, feb, credit, row };
})();

test("a credit that isn't loaded is unknown, never missing", () => {
  const { credit, row } = JAN;
  assert.equal(row([credit()]).status, "credited");
  assert.equal(row([], { from: "2025-11-17" }).status, "unknown"); // 400 days before 22 Dec 2026
  assert.equal(row([]).status, "missing"); // every credit is here and this one isn't
  assert.equal(row([], { sure: false }).status, "unknown"); // cached, loading or failed
  assert.equal(row([credit()], { sure: false }).status, "credited"); // what did come in is still a fact
});

test("a list that starts inside the next statement can't call it short", () => {
  const { credit, row } = JAN, part = credit({ amountSen: -2000 });
  assert.deepEqual([row([part], { from: "2025-02-01" }).status, row([part], { from: "2025-02-01" }).creditedSen], ["unknown", 2000]);
  assert.equal(row([part], { from: "2025-01-20" }).status, "unknown"); // one dated 18 Jan could post on the 21st
  assert.deepEqual([row([part], { from: "2025-01-01" }).status, row([part]).diffSen], ["short", -600]);
  assert.equal(row([part, credit({ amountSen: -600, date: "2025-02-20", posted: "2025-02-20" })]).status, "credited"); // two credits
  assert.equal(row([part, credit({ amountSen: -900 })], { sure: false }).status, "more");
});

test("late posting, an open next statement and another card's credit", () => {
  const { card, cycles, jan, feb, credit, row } = JAN;
  assert.equal(row([credit({ date: "2025-01-19", posted: "2025-01-22" })]).status, "credited"); // by posting date
  assert.equal(row([credit({ account: "b" })]).status, "missing");
  const open = { [jan.id]: cycles[jan.id], [feb.id]: { ...cycles[feb.id], status: undefined } };
  assert.equal(row([], { cycles: open }).status, "waiting");
  assert.deepEqual([row([credit({ amountSen: -2000 })], { cycles: open }).status, row([credit()], { cycles: open }).status], ["waiting", "credited"]);
  assert.equal(card.id, "a");
});

test("a rebate for a statement nobody imported still shows as received", () => {
  const card = { id: "a", statementDay: 20, dueDay: 10 }, t = buy({ type: "rebate_credit", date: "2026-12-21", posted: "2026-12-21", amountSen: -6700 });
  assert.deepEqual(rebateHistory(card, { txns: [t] }).map((r) => [r.statement, r.status, r.creditedSen, r.expectedSen]), [["2026-12-20", "credited", 6700, null]]);
});

test("the month picker only offers whole months this phone has", () => {
  const txns = [buy({ date: "2026-10-20" }), buy({ date: "2026-11-24" }), buy({ date: "2026-12-10" })];
  assert.deepEqual(monthsLoaded(txns, "2026-12-16", 25, "2026-10-01"), ["2026-12", "2026-11"]);
});

test("upcoming dates: what's due, the next statement and its due date, soonest first", () => {
  const debt = { known: true, basis: "statements", stmtLeftSen: 340813, due: "2027-01-10", nextStatement: "2027-01-20", nextDue: "2027-02-10" };
  const rows = upcomingDates([{ id: "c1", name: "CIMB", debt }], "2026-12-23");
  assert.deepEqual(rows.map((r) => [r.kind, r.date]), [["due", "2027-01-10"], ["statement", "2027-01-20"], ["nextDue", "2027-02-10"]]);
  assert.equal(rows[0].sen, 340813); assert.equal(rows[0].overdue, false); assert.equal(rows[0].who, "");
});
test("upcoming dates: a paid statement, an unknown balance and a supplementary card add nothing twice", () => {
  const day = "2026-12-23";
  const paid = { known: true, basis: "statements", stmtLeftSen: 0, due: "2027-01-10", nextStatement: "2027-01-20", nextDue: "2027-02-10" };
  const unknown = { known: false, basis: "unknown", stmtLeftSen: null, due: "2027-01-05", nextStatement: "2027-01-15", nextDue: "2027-02-05" };
  const rows = upcomingDates([{ id: "a", name: "A", debt: paid }, { id: "b", name: "B", debt: unknown }, { id: "s", name: "Supp", debt: { known: true, basis: "pointer" } }], day);
  assert.ok(!rows.some((r) => r.kind === "due"));
  assert.ok(!rows.some((r) => r.id === "s"));
  assert.deepEqual(rows.map((r) => r.who), ["B", "A", "B", "A"]); // two real cards: each row says whose
});
test("upcoming dates: an unpaid statement past its due day leads, marked overdue", () => {
  const debt = { known: true, basis: "statements", stmtLeftSen: 5000, due: "2026-12-10", nextStatement: "2027-01-20", nextDue: "2027-02-10" };
  const rows = upcomingDates([{ id: "c", name: "C", debt }], "2026-12-23");
  assert.equal(rows[0].kind, "due"); assert.equal(rows[0].overdue, true);
});
