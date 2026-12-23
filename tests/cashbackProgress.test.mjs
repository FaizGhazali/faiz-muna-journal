import { test } from "node:test";
import assert from "node:assert/strict";
import { cycleView, CIMB_PETRONAS } from "../public/logic/ledger.js";
import { cashbackProgress } from "../public/features/ledger/cashback.js";

function progress(amountSen, qualifier = "statement_balance", payment = 0) {
  const card = { id: "card", program: "rules", statementDay: 20, dueDay: 10, cycleBasis: "posted" };
  const day = "2026-11-15";
  const txn = { account: card.id, date: day, posted: day };
  return cashbackProgress(cycleView(card, {
    day, programs: [{ ...CIMB_PETRONAS, id: card.program, qualifier }],
    txns: [{ ...txn, type: "purchase", cat: "groceries", amountSen },
      { ...txn, type: "payment", amountSen: -payment }],
  }));
}

test("cashback progress shows the exact gap and stops at the top tier", () => {
  assert.match(progress(49999), /0% tier .*RM0.01 more in statement balance to reach 4% \/ 1%/);
  assert.match(progress(200000), /8% \/ 2% tier .*Top tier reached/);
});

test("payments lower the projected balance but leave cycle spending intact", () => {
  assert.match(progress(60000, "statement_balance", 20000), /RM100.00 more in statement balance/);
  assert.match(progress(60000, "cycle_retail_spend", 20000), /4% \/ 1% tier .*RM1,400.00 more in cycle spending/);
});
