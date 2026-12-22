// Ledger savings goals, withdrawals and split funding (public/logic/savings.js). IDs from TESTS.md.
import test from "node:test";
import assert from "node:assert/strict";
import {
  goalBalance, goalHistory, byPerson, checkMove, guardMove, fundedByTxn, budgetOf, checkFunding, purchasesFor, unlinkedWithdrawals,
  canRecord, canUndo, pools, checkGoal, goalsIn,
} from "../public/logic/savings.js";
import { planView } from "../public/logic/moneyplan.js";
import { accountBalance, position } from "../public/logic/accounts.js";
import { afterSpending, payForecast } from "../public/logic/ledgertabs.js";

const DAY = "2026-12-16";
const goal = { id: "g", name: "Emergency fund", scope: "both", targetSen: 600000, startSen: 0, startDate: "2026-01-01", account: "A" };
const mv = (o) => ({ id: o.id ?? "m" + Math.random(), goal: "g", kind: "in", amountSen: 10000, date: "2026-06-01", person: "p1", by: "p1", created: 1, ...o });

test("3,600 in and 540 out is 3,060 for both of you, with before / after on every row and filters by person", () => {
  const moves = [mv({ id: "a", amountSen: 216000, person: "p1" }), mv({ id: "b", amountSen: 144000, person: "p2", by: "p2", date: "2026-07-01" }), mv({ id: "c", kind: "out", amountSen: 54000, person: "p2", by: "p2", date: "2026-08-01", reason: "Car repair" })];
  assert.equal(goalBalance(goal, moves), 306000);
  const h = goalHistory(goal, moves);
  assert.deepEqual(h.map((m) => [m.id, m.beforeSen, m.afterSen]), [["c", 360000, 306000], ["b", 216000, 360000], ["a", 0, 216000]]);
  assert.deepEqual(goalHistory(goal, moves, { person: "p2" }).map((m) => m.id), ["c", "b"]);
  assert.deepEqual(goalHistory(goal, moves, { kind: "out" }).map((m) => m.id), ["c"]);
  assert.deepEqual(byPerson(goal, moves), { p1: { inSen: 216000, outSen: 0 }, p2: { inSen: 144000, outSen: 54000 } });
});

test("S01: a 500 repair paid from the bank, 300 of it from the goal: bank −500, goal −300, one 500 purchase, budget 967 → 767", () => {
  const bank = { id: "A", type: "bank", name: "Maybank", owner: "both", active: true, balance: { sen: 500000, date: "2026-12-01", at: 1 } };
  const repair = { id: "rep", type: "purchase", cat: "other", account: "A", spentBy: "p1", date: DAY, amountSen: 50000, merchant: "Setia Auto Care", source: "manual", at: 9 };
  const out = mv({ id: "w", kind: "out", amountSen: 30000, txn: "rep", fundSen: 30000, date: DAY, reason: "Car repair" });
  const moves = [mv({ id: "dep", amountSen: 306000 }), out];
  const plan = { incomeSen: 96700, payDay: 25 };
  const before = planView({ plan, txns: [], day: DAY });
  assert.equal(before.freeSen, 96700);
  const budget = budgetOf({ funded: fundedByTxn(moves) });
  const after = planView({ plan, txns: [repair], day: DAY, budget });
  assert.equal(after.freeSen, 76700);
  // The preview before saving equals the month after it.
  const preview = afterSpending(before, { ...repair, budgetSen: 20000 });
  assert.equal(preview.freeSen, after.freeSen);
  assert.deepEqual(payForecast(preview, DAY), payForecast(after, DAY));
  assert.equal(accountBalance(bank, { txns: [repair] }).sen, 450000, "the bank goes down by what was paid, once");
  assert.equal(goalBalance(goal, moves), 276000);
  // Spending still shows the full purchase.
  assert.equal(planView({ plan, txns: [repair], day: DAY }).spentSen, 50000);
  // The earmark is reserved inside the bank, never a second pile of money.
  const p = position("household", { accounts: [bank], txns: [repair], reserved: { A: goalBalance(goal, moves) }, day: DAY });
  assert.equal(p.liquidSen, 450000); assert.equal(p.reservedSen, 276000);
});

test("S01: linking an existing purchase adds no spending and no second debit; undoing a link keeps the purchase", () => {
  const repair = { id: "rep", type: "purchase", account: "A", date: DAY, amountSen: 15000, cat: "other", at: 1 };
  const out = mv({ id: "w", kind: "out", amountSen: 15000, date: DAY, reason: "Car repair" });
  assert.equal(checkFunding(repair, 15000, { funded: {} }).ok, true);
  const linked = [{ ...out, txn: "rep", fundSen: 15000 }];
  const plan = { incomeSen: 100000, payDay: 1 };
  assert.equal(planView({ plan, txns: [repair], day: DAY, budget: budgetOf({ funded: fundedByTxn(linked) }) }).freeSen, 100000);
  assert.equal(planView({ plan, txns: [repair], day: DAY }).freeSen, 85000);
  assert.equal(checkFunding(repair, 100, { funded: fundedByTxn(linked) }).ok, false, "never funded twice");
  assert.equal(purchasesFor(out, [repair, { ...repair, id: "x", amountSen: 999, date: "2026-12-01" }])[0].id, "rep");
  assert.deepEqual(unlinkedWithdrawals([out]).map((m) => m.id), ["w"]);
  assert.deepEqual(unlinkedWithdrawals(linked), []);
  assert.deepEqual(fundedByTxn([{ ...linked[0], undone: { at: 1 } }]), {}, "an undone link funds nothing");
});

test("S02: both of you put in and take out; two withdrawals at once can't take more than there is; attribution survives", () => {
  const moves = [mv({ id: "a", amountSen: 30000, person: "p1" }), mv({ id: "b", amountSen: 20000, person: "p2", by: "p2" })];
  assert.equal(checkMove({ kind: "out", amountSen: 60000, date: DAY, person: "p2", reason: "Medical" }, goal, moves, { me: "p2", day: DAY }).ok, false);
  const ok = checkMove({ kind: "out", amountSen: 30000, date: DAY, person: "p2", reason: "Medical" }, goal, moves, { me: "p2", day: DAY });
  assert.equal(ok.ok, true); assert.deepEqual([ok.move.beforeSen, ok.move.afterSen, ok.move.by], [50000, 20000, "p2"]);
  // Both phones read 500 and each takes 300: the database's counter lets the first through and refuses the second.
  let stored = { balanceSen: 50000, rev: 4 };
  const first = guardMove(stored, { kind: "out", amountSen: 30000 });
  assert.deepEqual([first.ok, first.balanceSen, first.rev], [true, 20000, 5]);
  stored = { balanceSen: first.balanceSen, rev: first.rev };
  assert.equal(guardMove(stored, { kind: "out", amountSen: 30000 }).ok, false);
  assert.equal(checkMove({ kind: "out", amountSen: 100, date: DAY, person: "p1" }, goal, moves, { me: "p1", day: DAY }).ok, false, "a reason is asked for");
  // A personal goal: its owner records; the other person sees it but can't record.
  const mine = { ...goal, id: "pg", scope: "p1" };
  assert.equal(canRecord(mine, "p2"), false); assert.equal(canRecord(mine, "p1"), true); assert.equal(canRecord(goal, "p2"), true);
  assert.equal(canUndo({ by: "p1" }, "p2"), false); assert.equal(canUndo({ by: "p1" }, "p1"), true);
  // Survives a reload: the balance is worked out from the stored moves every time.
  assert.equal(goalBalance(goal, JSON.parse(JSON.stringify([...moves, { ...ok.move, id: "c" }]))), 20000);
});

test("pools: household and personal goals stay apart and add up without counting a shared goal twice", () => {
  const goals = [goal, { ...goal, id: "f", scope: "p1", name: "Faiz bike" }, { ...goal, id: "n", scope: "p2", name: "Muna course" }];
  const moves = [mv({ amountSen: 1000 }), mv({ goal: "f", amountSen: 200, date: "2026-12-01" }), mv({ goal: "n", amountSen: 300, person: "p2", date: "2026-12-02" })];
  const ps = pools(goals, moves, { people: [{ id: "p1", name: "Faiz" }, { id: "p2", name: "Muna" }], from: "2026-11-25", to: "2026-12-24" });
  assert.deepEqual(ps.map((p) => [p.id, p.balanceSen, p.sinceSen]), [["both", 1000, 0], ["p1", 200, 200], ["p2", 300, 300]]);
  assert.equal(goalsIn(goals, "p1").length, 1);
  assert.equal(checkGoal({ name: "", scope: "both" }).ok, false);
  assert.equal(checkGoal({ name: "Holiday", scope: "both", targetSen: 500000, startSen: 0, startDate: DAY }).ok, true);
});

test("a refund on a purchase partly paid from savings lowers the month, never below what was really spent", () => {
  const funded = { rep: 30000 }, b = budgetOf({ funded });
  assert.equal(b({ id: "rep", amountSen: 50000 }), 20000);
  assert.equal(b({ id: "ref", amountSen: -5000 }), -5000);
  assert.equal(b({ id: "rep", amountSen: 20000 }), 0, "an edit below the funded part counts as nothing, never negative");
});
