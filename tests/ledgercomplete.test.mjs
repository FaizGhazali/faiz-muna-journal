// Ledger-Complete wiring that lives in pure logic: "Paid from" on a bill, "Paid into" on income, and Review's wording.
import { test } from "node:test";
import assert from "node:assert/strict";
import { paidRecord, checkCommitment, DEFAULT_BUCKETS } from "../public/logic/moneyplan.js";
import { accountBalance } from "../public/logic/accounts.js";
import { inboxItems } from "../public/logic/recovery.js";

const plan = { incomeSen: 400000, payDay: 25, buckets: DEFAULT_BUCKETS };
const bank = { id: "b1", type: "bank", owner: "both", name: "Joint", balance: { sen: 100000, date: "2026-12-01", at: 1 } };

test("a bill's Paid from is kept on the bill and on each paid tick", () => {
  const r = checkCommitment({ name: "House", amountSen: 120000, bucket: "essentials", dueDay: 1, account: "b1" }, plan, "2026-12");
  assert.equal(r.ok, true);
  assert.equal(r.c.account, "b1");
  const p = paidRecord({ id: "c1", ...r.c }, { month: "2026-12", date: "2026-12-02", by: "p1", at: 5 });
  assert.equal(p.account, "b1");
  const none = checkCommitment({ name: "Phone", amountSen: 9000, bucket: "essentials", dueDay: 3 }, plan, "2026-12");
  assert.equal("account" in none.c, false, "no account unless one is picked");
  assert.equal("account" in paidRecord({ id: "c2", ...none.c }, { month: "2026-12", date: "2026-12-03", by: "p1", at: 6 }), false);
});

test("income paid into an account raises it once; a bill paid from it lowers it once; untracked ones move nothing", () => {
  const incomes = [{ id: "i1", account: "b1", date: "2026-12-05", amountSen: 300000, at: 10 }, { id: "i2", date: "2026-12-05", amountSen: 99999, at: 11 }];
  const paid = [{ id: "c1_2026-12", account: "b1", date: "2026-12-06", amountSen: 120000, at: 12 }, { id: "c2_2026-12", date: "2026-12-06", amountSen: 5000, at: 13 }];
  const b = accountBalance(bank, { accounts: [bank], incomes, paid });
  assert.equal(b.known, true);
  assert.equal(b.sen, 100000 + 300000 - 120000);
});

test("Review items say days the way people read them", () => {
  const items = inboxItems({
    accounts: [bank], adjustments: [{ id: "j1", account: "b1", amountSen: -5000, date: "2026-12-20", resolved: [] }],
    moves: [{ id: "m1", goal: "g", kind: "out", amountSen: 4000, date: "2026-12-18", person: "p1", reason: "Car repair" }],
  });
  const text = items.map((i) => i.text).join(" ");
  assert.match(text, /20 Dec/);
  assert.match(text, /18 Dec/);
  assert.doesNotMatch(text, /2026-12-/);
});

test("backup restore keeps to the same owners as firestore.rules for the new Ledger collections", async () => {
  const { setSelf, mayWrite } = await import("../public/core/owner.js");
  setSelf("p1");
  assert.equal(mayWrite("ledgerAccounts", "a", { owner: "both" }), true);
  assert.equal(mayWrite("ledgerAccounts", "a", { owner: "p1" }), true);
  assert.equal(mayWrite("ledgerAccounts", "a", { owner: "p2" }), false);
  assert.equal(mayWrite("ledgerAccounts", "a", { name: "Older card" }), true, "no owner = shared");
  assert.equal(mayWrite("ledgerGoals", "g", { scope: "p2" }), false);
  assert.equal(mayWrite("ledgerGoals", "g", {}), true);
  assert.equal(mayWrite("ledgerGoalMoves", "m", { by: "p2" }), false);
  assert.equal(mayWrite("ledgerTransfers", "t", { by: "p1" }), true);
  assert.equal(mayWrite("ledgerFavourites", "both", {}), true);
  assert.equal(mayWrite("ledgerFavourites", "p2", {}), false);
  assert.equal(mayWrite("calendarEvents", "e", { owner: "p2" }), false, "calendar unchanged");
  assert.equal(mayWrite("calendarEvents", "e", {}), false, "calendar without owner still refused");
  setSelf(null);
});
