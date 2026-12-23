import test from "node:test";
import assert from "node:assert/strict";
import { cardDebt } from "../public/logic/accounts.js";
import { cycleView, reviewStatement, CIMB_PETRONAS } from "../public/logic/ledger.js";
import { cashbackDetails } from "../public/features/ledger/cashback.js";
import { rebateHistory } from "../public/logic/ledgertabs.js";
import { parseCimbCsv } from "../public/logic/cimbcsv.js";

const card = { id: "test", type: "credit_card", statementDay: 20, dueDay: 10, openingDate: "2026-11-20", openingSen: 0 };
const day = "2026-12-26";
const csv = `Posting Date,Transaction Date,Transaction Details,Debit(RM),Credit(RM)
20-Dec-2026,19-Dec-2026,SHOP,600.00,
21-Dec-2026,19-Dec-2026,SHOP,20.00,
21-Dec-2026,20-Dec-2026,CASH REBATE,,10.00
22-Dec-2026,22-Dec-2026,TRANSFER THANK YOU-CLICKS,,100.00
25-Dec-2026,25-Dec-2026,PAYMENT,,50.00`;
const txns = parseCimbCsv(csv).rows.map((t, i) => ({ ...t, account: card.id, id: String(i), source: "statement_import" }));
const statement = { account: card.id, statement: "2026-12-20", balanceSen: 65000, due: "2027-01-11" };
const cycles = { "test_2026-12-20": statement };

test("cashback reduces the previous statement once and new purchases drive progress", () => {
  const a = { ...card, program: "rules", openingDate: statement.statement, openingSen: 347513 };
  const rows = [2870, 895, -1700, -5000].map((amountSen, id) => ({
    id: String(id), account: a.id, date: "2026-12-20", posted: "2026-12-21",
    type: amountSen < 0 ? "rebate_credit" : "purchase", cat: "groceries", amountSen,
  }));
  for (const bills of [{}, { "test_2026-12-20": { ...statement, balanceSen: a.openingSen } }]) {
    for (const paid of [0, 10000, 340813, 347513]) {
      const data = { day, cycles: bills, programs: [{ ...CIMB_PETRONAS, id: a.program }],
        txns: [...rows, { ...rows[0], id: "payment", type: "payment", amountSen: -paid }] };
      const d = cardDebt(a, data), v = cycleView(a, data);
      const left = Math.max(0, 340813 - paid), forecast = paid > 340813 ? -2935 : 3765;
      assert.deepEqual([d.stmtLeftSen, d.totalSen, d.unbilledSen], [left, 344578 - paid, forecast]);
      assert.deepEqual([v.owedSen, v.balanceSen, v.next.needSen], [left, forecast, 50000 - forecast]);
      assert.equal(reviewStatement(a, data, "2027-01-20").result.qualifierSen, forecast);
    }
  }
});

test("cashback drilldown matches statement and history without a rebate program", () => {
  const credit = { account: card.id, type: "rebate_credit", date: "2026-12-20", posted: "2026-12-21" };
  const rows = [
    { ...credit, id: "1", raw: "CASH REBATE", amountSen: -1700 },
    { ...credit, id: "2", raw: "REBATE <BANK>", amountSen: -5000 },
    { ...credit, id: "3", account: "pb", amountSen: -723 },
    { ...credit, id: "4", type: "refund", amountSen: -400 },
    { ...credit, id: "5", posted: "2026-12-19", amountSen: -200 },
  ];
  for (const bills of [cycles, {}]) {
    const { last } = cardDebt(card, { day, cycles: bills, txns: rows });
    assert.equal(last.rebateSen, 6700);
    assert.deepEqual(last.credits.map(t => t.id), ["1", "2"]);
    const html = cashbackDetails(last.credits, "RM67.00 cashback");
    assert.match(html, /<summary[^>]*>RM67.00 cashback/);
    assert.match(html, /CASH REBATE[\s\S]*20 Dec 2026 · Posted 21 Dec 2026[\s\S]*RM17\.00 CR/);
    assert.match(html, /REBATE &lt;BANK&gt;[\s\S]*RM50\.00 CR/);
  }
  const [pb] = rebateHistory({ ...card, id: "pb" }, { txns: rows });
  assert.equal(pb.creditedSen, 723);
  assert.deepEqual(pb.credits, [rows[2]]);
  assert.doesNotMatch(cashbackDetails([], "Expected"), /summary/);
});

test("a statement imported on its closing date is available immediately", () => {
  const d = cardDebt(card, { day: statement.statement, cycles, txns });
  assert.deepEqual([d.stmtLeftSen, d.last.paidSen, d.nextStatement], [65000, 0, "2027-01-20"]);
});

test("a balance captured between two payments includes the first payment once", () => {
  const a = { ...card, balance: { date: "2026-12-23", sen: 56000 } };
  const earlier = { ...statement, statement: "2026-11-20", balanceSen: 5000 };
  for (const bill of [statement, earlier]) {
    const d = cardDebt(a, { day, txns, cycles: { ["test_" + bill.statement]: bill } });
    assert.deepEqual([d.last.paidSen, d.stmtLeftSen, d.totalSen], [15000, 49000, 51000]);
    assert.equal(d.estimate, bill === earlier);
  }
});

test("CSV partial payments and rebates reduce the estimate separately from unbilled spending", () => {
  const d = cardDebt(card, { day, txns });
  assert.ok(d.estimate);
  assert.deepEqual([d.last.sen, d.last.paidSen, d.last.rebateSen, d.stmtLeftSen, d.unbilledSen, d.totalSen],
    [60000, 15000, 1000, 44000, 2000, 46000]);
  assert.equal(cardDebt(card, { day: "2026-12-23", txns }).last.paidSen, 10000);
});

test("imported closing balance replaces an old or unknown starting balance and counts linked payments once", () => {
  for (const sen of [null, 5000]) {
    const a = { ...card, balance: { date: "2026-12-01", sen } };
    const transfers = [{ to: card.id, txn: "3", amountSen: 10000, date: "2026-12-22" }];
    const d = cardDebt(a, { day, txns, transfers, cycles });
    assert.equal(d.estimate, false);
    assert.deepEqual([d.last.sen, d.last.paidSen, d.stmtLeftSen, d.totalSen, d.due], [65000, 15000, 49000, 51000, statement.due]);
  }
});

test("a new cycle rolls a starting balance forward, and overpayment never makes the bill negative", () => {
  const a = { ...card, balance: { date: "2026-12-01", sen: 5000, stmtLeftSen: 0 } };
  const d = cardDebt(a, { day, txns });
  assert.deepEqual([d.last.sen, d.stmtLeftSen, d.estimate], [65000, 49000, true]);
  const extra = { ...txns[4], id: "extra", amountSen: -52000 };
  const paid = cardDebt(a, { day, txns: [...txns, extra] });
  assert.deepEqual([paid.stmtLeftSen, paid.totalSen], [0, -1000]);
});

test("the last import follows the latest CSV batch or statement on this card only", () => {
  const importedAt = Date.UTC(2026, 11, 21);
  const csvAt = importedAt + 86400000;
  const bills = { bill: { ...statement, importedAt }, other: { account: "other", importedAt: csvAt + 1 } };
  const rows = [{ ...txns[3], batch: "csv-" + csvAt }, { ...txns[4], batch: "sheet-" + (csvAt + 1) }];
  assert.equal(cardDebt(card, { day, cycles: bills, txns }).lastImport, importedAt);
  assert.equal(cardDebt(card, { day, cycles: bills, txns: rows }).lastImport, csvAt);
});
