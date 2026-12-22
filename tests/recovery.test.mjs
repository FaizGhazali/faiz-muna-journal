// Ledger catching up (public/logic/recovery.js): balance checks, adjustments, the inbox and Quick review. IDs from TESTS.md.
import test from "node:test";
import assert from "node:assert/strict";
import {
  compareBalance, openSen, checkResolve, resolvedWith, unresolvedWith, incomplete, inboxItems, inboxFilter, inboxCounts, quickQueue,
  decide, undoDecision, guardDecision,
} from "../public/logic/recovery.js";
import { accountBalance } from "../public/logic/accounts.js";
import { planView } from "../public/logic/moneyplan.js";
import { sameSpending } from "../public/logic/ledgertabs.js";

const bank = { id: "A", type: "bank", name: "Maybank", owner: "p1", active: true, balance: { sen: 245000, date: "2026-09-01", at: 1 } };

test("a balance check compares like with like and keeps holds apart", () => {
  assert.deepEqual([compareBalance({ ledgerSen: 245000, appSen: 242000 }).diffSen, compareBalance({ ledgerSen: 245000, appSen: 242000 }).status], [-3000, "diff"]);
  assert.equal(compareBalance({ ledgerSen: 245000, appSen: 245000 }).status, "match");
  assert.equal(compareBalance({ ledgerSen: 245000, appSen: 242000, basis: "available", holdSen: 3000 }).status, "match", "an RM30 hold isn't a difference");
  assert.equal(compareBalance({ ledgerSen: null, appSen: 1 }).status, "unknown");
  assert.equal(compareBalance({ ledgerSen: 1, appSen: NaN }).ok, false);
});

test("R01: RM100 adjusted, RM65 then RM35 explained, the last undone: cash never moves, unexplained 100 → 35 → 0 → 35", () => {
  let adj = { id: "j", account: "A", amountSen: -10000, date: "2026-09-24", at: 2, resolved: [], log: [] };
  const p65 = { id: "p65", type: "purchase", account: "A", amountSen: 6500, date: "2026-09-23", cat: "groceries", adjustment: "j", at: 3 };
  const p35 = { id: "p35", type: "purchase", account: "A", amountSen: 3500, date: "2026-09-22", cat: "dining", adjustment: "j", at: 4 };
  const cash = (txns) => accountBalance(bank, { adjustments: [adj], txns }).sen;
  assert.equal(openSen(adj), 10000); assert.equal(cash([]), 235000);
  assert.equal(checkResolve(adj, p65, 6500).ok, true);
  adj = { ...adj, ...resolvedWith(adj, { txn: "p65", sen: 6500, at: 5, by: "p1" }) };
  assert.equal(openSen(adj), 3500); assert.equal(cash([p65]), 235000);
  assert.equal(checkResolve(adj, p35, 4000).ok, false, "never more than is open");
  adj = { ...adj, ...resolvedWith(adj, { txn: "p35", sen: 3500, at: 6, by: "p1" }) };
  assert.equal(openSen(adj), 0); assert.equal(cash([p65, p35]), 235000);
  assert.deepEqual(incomplete([adj]), []);
  adj = { ...adj, ...unresolvedWith(adj, { txn: "p35", at: 7, by: "p1" }) };
  assert.equal(openSen(adj), 3500); assert.equal(cash([p65]), 235000);
  assert.equal(incomplete([adj]).length, 1, "spending is flagged incomplete while money is unexplained");
  assert.deepEqual(adj.log.map((l) => [l.what, l.sen]), [["resolved", 6500], ["resolved", 3500], ["undone", 3500]], "the audit trail keeps every step");
  // September spending shows the real matches.
  const v = planView({ plan: { incomeSen: 500000, payDay: 1 }, txns: [p65], day: "2026-09-30" });
  assert.equal(v.spentSen, 6500);
});

test("R02: Later stays unresolved, pause and resume carry on at the same item, undo goes back one step, owners filter", () => {
  const moves = [{ id: "w1", goal: "g", kind: "out", amountSen: 5000, date: "2026-10-01", person: "p2" }];
  const adjustments = [{ id: "j", account: "A", amountSen: -3000, date: "2026-09-24", resolved: [] }];
  let decisions = {};
  const items = () => inboxItems({ accounts: [bank, { id: "U", type: "bank", name: "RHB", owner: "both", active: true, balance: { sen: null, date: "2026-10-01" } }], adjustments, moves, decisions });
  assert.deepEqual(items().map((i) => i.id), ["adj_j", "wd_w1", "unk_U"]);
  decisions = { adj_j: decide(null, { status: "later", at: 1, by: "p1" }) };
  assert.deepEqual(inboxCounts(items()), { open: 2, later: 1 });
  assert.deepEqual(inboxFilter(items(), { status: "later" }).map((i) => i.id), ["adj_j"]);
  assert.deepEqual(inboxFilter(items(), { owner: "p2" }).map((i) => i.id), ["wd_w1"]);
  assert.deepEqual(inboxFilter(items(), { owner: "household" }).map((i) => i.id), ["unk_U"]);
  // Paused on wd_w1, resumed after a reload: same item.
  assert.equal(quickQueue(items(), { at: "wd_w1" }).list[quickQueue(items(), { at: "wd_w1" }).index].id, "wd_w1");
  // Resolved meanwhile on the other phone: carries on with the next one.
  decisions = { ...decisions, wd_w1: decide(null, { status: "resolved", at: 2, by: "p2" }) };
  const q = quickQueue(items(), { at: "wd_w1" });
  assert.equal(q.list[q.index].id, "unk_U");
  // Undo goes back to what it was before.
  const undone = undoDecision(decisions.wd_w1, { at: 3, by: "p2" });
  assert.equal(undone.status, "open");
  // Review disappears only at zero.
  decisions = { adj_j: decide(null, { status: "resolved", at: 1, by: "p1" }), wd_w1: decisions.wd_w1, unk_U: decide(null, { status: "resolved", at: 1, by: "p1" }) };
  assert.deepEqual(inboxCounts(items()), { open: 0, later: 0 });
  // Two phones confirming the same match: the second is told.
  assert.equal(guardDecision({ status: "resolved" }, "open").ok, false);
  assert.equal(guardDecision(undefined, "open").ok, true);
});

test("R02: two legitimate identical purchases are both kept: the second is only asked about, never dropped", () => {
  const t = { id: "a", type: "purchase", merchant: "Kopi Pagi", date: "2026-10-01", amountSen: 1200, at: 1 };
  assert.equal(sameSpending([t], { shop: "Kopi Pagi", date: "2026-10-01", amountSen: 1200 })?.id, "a");
  const both = [t, { ...t, id: "b", at: 2 }];
  assert.equal(planView({ plan: { incomeSen: 100000, payDay: 1 }, txns: both, day: "2026-10-02" }).spentSen, 2400);
});

test("a card payment from the statement that matches a recorded bank transfer is offered as one, not added twice", () => {
  const card = { id: "V", type: "credit_card", name: "CIMB", owner: "p1", active: true };
  const items = inboxItems({ accounts: [bank, card], transfers: [{ id: "x", kind: "card_payment", from: "A", to: "V", amountSen: 42000, date: "2026-12-08" }], txns: [{ id: "s", type: "payment", account: "V", amountSen: -42000, date: "2026-12-09", source: "statement_import" }] });
  assert.deepEqual(items.map((i) => [i.kind, i.ref.transfer]), [["payment", "x"]]);
});
