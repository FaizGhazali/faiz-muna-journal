// Run with: npm test
// The Setel import and the CIMB statement import must agree, whichever comes first: a Setel item is the same
// spending as its card statement line, never counted twice. Uses the CIMB fixture (real dates and amounts, generic
// names) and a made-up Setel statement whose rows are those same fuel purchases.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseStatement, reconcile, tally, candidates } from "../public/logic/ledgerimport.js";
import { SEED_ALIASES, cycleOf } from "../public/logic/ledger.js";
import { parseSetel, setelPlan, setelTxn, setelId } from "../public/logic/setel.js";
import { ROWS } from "./fixtures/cimb-2026-11.mjs";

const CARD = { id: "cimb", last4: "4444", statementDay: 20, dueDay: 10, cycleBasis: "posted", active: true };
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// The CIMB fixture as pdf.js lines (same shape as tests/ledgerimport.test.mjs, payments without their extra lines).
function cimbRows() {
  const dm = (mmdd) => `${mmdd.slice(3)} ${MON[Number(mmdd.slice(0, 2)) - 1]}`;
  const lines = ["CREDIT CARD STATEMENT / PENYATA KAD KREDIT", "Statement / Invoice Date Payment Due Date", "MY 20 NOV 2026 10 DEC 2026",
    "1111-2222-3333-4444 PETRONAS VISA 12,825.00 4,500.00 132.42 50.00", "XXXX-XXXX-XXXX-4444 PRINCIPAL",
    "Posting Date Transaction Date Transaction Description Amount (RM)", "PREVIOUS BALANCE 34.50"];
  for (const [p, d, raw, amt] of ROWS) lines.push(`${dm(p)} ${dm(d)} ${raw} ${amt}`, ...(amt.endsWith("CR") ? ["FROM SOMEONE", "Payment Desc"] : []));
  lines.push("STATEMENT BALANCE 132.42");
  return parseStatement(lines, SEED_ALIASES).rows;
}

// A Setel statement for the same weeks: the top-up and every fuel buy the CIMB statement shows from Setel or a
// PETRONAS pump, plus the wallet's cash-out. "OTHERS" = Setel didn't name the card (paid at the pump with CIMB).
const S = [
  ["18 Nov 2026, 07:53 AM", "Fuel - PETRONAS Satu", "s-1", "Setel CardTerus\nVISA ****4444", "-5.56"],
  ["12 Nov 2026, 07:19 AM", "Fuel - PETRONAS Dua", "s-2", "Setel CardTerus\nVISA ****4444", "-5.04"],
  ["10 Nov 2026, 06:54 AM", "Fuel - PETRONAS Tiga", "s-3", "Setel CardTerus\nVISA ****4444", "-45.31"],
  ["27 Oct 2026, 03:19 PM", "Fuel - PETRONAS Empat", "s-4", "Credit / Debit card\nOTHERS", "-46.88"],
  ["25 Oct 2026, 11:45 AM", "Fuel - PETRONAS Lima", "s-5", "Credit / Debit card\nOTHERS", "-41.55"],
  ["23 Oct 2026, 06:51 PM", "Fuel - PETRONAS Enam", "s-6", "Credit / Debit card\nOTHERS", "-43.75"],
  ["20 Oct 2026, 09:54 AM", "DuitNow - Someone", "s-7", "Setel Wallet\nUpdated balance: RM0.00", "-475.00"],
  ["20 Oct 2026, 08:25 AM", "Top-up", "", "Credit card\nVISA ****4444\nConvenience fee (1%): RM4.75\nTotal amount paid: RM479.75", "475.00"],
  ["20 Oct 2026, 07:40 AM", "Fuel - PETRONAS Tujuh", "s-8", "Credit / Debit card\nOTHERS", "-3.00"],
];
const q = (c) => `"${c.replace(/"/g, '""')}"`;
const SETEL = ["Custom statement,,,,,,,,", "Statement period:,18 Oct 2026 - 20 Nov 2026,,,,,,,",
  "When,Transaction detail 1,Transaction detail 2,Transaction detail 3,Transaction detail 4,Transaction account details,Recipient reference,Payment Method,Amount (RM)",
  ...S.map(([w, d, ref, pay, amt]) => [q(w), d, ref, "", "", "", "", q(pay), amt].join(","))].join("\n");

const cycle = cycleOf(CARD, "2026-11-20");
// Saved Setel items, as the import writes them (the person picked CIMB for the unnamed-card rows).
function setelSaved() {
  const plan = setelPlan(parseSetel(SETEL).rows, { accounts: [CARD] });
  return plan.filter((x) => x.act === "add" || x.act === "pick")
    .map((x) => ({ id: setelId(x.row), ...setelTxn(x.row, CARD, { spentBy: "p1", rules: SEED_ALIASES, at: 1 }) }));
}

test("Setel first, then the CIMB statement: every Setel item is 'matched', none new, none a category clash", () => {
  const saved = setelSaved();
  assert.equal(saved.length, 8); // 7 fuel + the top-up; the DuitNow is left out
  const logged = candidates(saved, CARD.id, cycle);
  assert.equal(logged.length, 8); // all inside this cycle (or the days just before it)
  const res = reconcile(cimbRows(), logged, { rules: SEED_ALIASES, statement: cycle.statement, start: cycle.start });
  const mine = res.filter((x) => x.txn);
  assert.equal(mine.length, 8);
  assert.deepEqual([...new Set(mine.map((x) => x.kind))], ["matched"]);
  const top = mine.find((x) => x.txn.merchant === "Setel top-up");
  assert.equal(top.row.raw, "ECS* SETEL VENTURES KUALA LUMPUR MY");
  assert.equal(top.row.amountSen, 47975);
  assert.equal(tally(res).missing, undefined);
});

test("CIMB statement first, then Setel: everything Setel has is 'already in Ledger', unnamed-card rows too", () => {
  // The statement import saved its lines as items on the card (no Setel reference).
  const fromStatement = cimbRows().filter((r) => r.type === "purchase")
    .map((r, i) => ({ id: `st${i}`, account: CARD.id, date: r.date, amountSen: r.amountSen, raw: r.raw, source: "statement_import" }));
  const plan = setelPlan(parseSetel(SETEL).rows, { accounts: [CARD], txns: fromStatement });
  assert.deepEqual(plan.map((x) => x.act), ["have", "have", "have", "have", "have", "have", "ignore", "have", "have"]);
  const top = plan.find((x) => x.row.kind === "topup");
  assert.match(top.txn.raw, /^ECS\* SETEL/);
});

test("importing the same Setel zip after the statement was matched changes nothing", () => {
  const saved = setelSaved().map((t) => ({ ...t, reconciled: true, stmt: cycle.id }));
  const plan = setelPlan(parseSetel(SETEL).rows, { accounts: [CARD], txns: saved });
  assert.ok(plan.every((x) => x.act === "have" || x.act === "ignore"));
  assert.ok(plan.filter((x) => x.act === "have").every((x) => x.txn.id === setelId(x.row))); // by reference, not by amount
});
