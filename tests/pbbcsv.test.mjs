// Run with: npm test
// The CSV here is made up in Public Bank's layout (never a real statement in this repo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePbbCsv, pbbDate, pbbRaw } from "../public/logic/pbbcsv.js";
import { csvCandidates, csvMissing } from "../public/logic/cimbcsv.js";
import { reconcile } from "../public/logic/ledgerimport.js";
import { SEED_ALIASES } from "../public/logic/ledger.js";
import { statementProblem } from "../public/logic/importtargets.js";

const CSV = `Card No.:           ,1234 56** **** 9876\r
Account Type:       ,MasterCard\r
From Date:          ,01-11-2026\r
To Date:            ,23-12-2026\r
Opening Balance:    ,0\r
Closing Balance:    ,1,050.25\r
Min Due Amount:     ,0\r
Payment Due Date:   ,05-01-2027\r
Generation Date:    ,23-12-2026\r
Generation Time:    ,16:14:06\r
\r
\r
Posting Date,Transaction Date,Description                                    ,           Debit Amount,          Credit Amount,Reference 1              ,Reference 2              \r
\r
17-12-2026 ,02-05-2025 ,ABCD1234ONLINESHOP.COM 125 LONDO INST#21/48 $      ,                  40.00,                       \r
16-12-2026 ,14-12-2026 ,KEDAI CONTOH SDN BHD    SHAH ALAM    MY     ,                  1,012.30,                       \r
25-11-2026 ,25-11-2026 ,MOBILE BANKING PAYMENT RECD-THANK YOU SOME BODY  ,                       ,                  107.40\r
20-11-2026 ,18-11-2026 ,REFUND KEDAI CONTOH  ,                       ,                  5.00\r
xx-11-2026 ,18-11-2026 ,BROKEN ,  1.00 ,\r
`;

test("pbbDate / pbbRaw", () => {
  assert.equal(pbbDate("17-12-2026 "), "2026-12-17");
  assert.equal(pbbDate("1/2/2027"), "2027-02-01");
  assert.equal(pbbDate("31-13-2026"), null);
  assert.equal(pbbRaw("ABCD1234ONLINESHOP.COM 125 LONDO INST#21/48 $   "), "ONLINESHOP.COM 125 LONDO INST#21/48");
  assert.equal(pbbRaw("MOBILE BANKING PAYMENT RECD-THANK YOU SOME BODY"), "MOBILE BANKING PAYMENT RECD-THANK YOU");
  assert.equal(pbbRaw("KEDAI CONTOH"), "KEDAI CONTOH");
});

test("parsePbbCsv: header, rows, instalments dated when posted, no payer name", () => {
  const p = parsePbbCsv(CSV, SEED_ALIASES);
  assert.equal(p.found, true);
  assert.equal(p.last4, "9876");
  assert.equal(p.from, "2026-11-01");
  assert.equal(p.to, "2026-12-23");
  assert.equal(p.closingSen, 105025);
  assert.equal(p.dueDate, "2027-01-05");
  assert.equal(p.rows.length, 4);
  assert.deepEqual(p.bad, [19]);
  assert.deepEqual(p.rows[0], { posted: "2026-12-17", date: "2026-12-17", raw: "ONLINESHOP.COM 125 LONDO INST#21/48", amountSen: 4000, type: "purchase", card: null });
  assert.equal(p.rows[1].date, "2026-12-14");
  assert.equal(p.rows[1].amountSen, 101230);
  assert.equal(p.rows[2].type, "payment");
  assert.equal(p.rows[2].amountSen, -10740);
  assert.ok(p.rows.every((r) => !/SOME|BODY/.test(r.raw)));
  assert.equal(p.rows[3].type, "refund");
  assert.equal(p.rows[3].amountSen, -500);
});

test("parsePbbCsv: not a Public Bank CSV", () => {
  assert.equal(parsePbbCsv("a,b,c\n1,2,3").found, false);
  assert.equal(parsePbbCsv("").found, false);
});

test("Public Bank CSV: wrong card is refused, reconcile matches logged items", () => {
  const p = parsePbbCsv(CSV, SEED_ALIASES);
  assert.equal(statementProblem({ last4: "1111" }, p), "mismatch");
  assert.equal(statementProblem({ last4: "9876" }, p), null);
  assert.equal(statementProblem({}, p), null);
  const txns = [
    { id: "a", account: "c1", date: "2026-12-14", amountSen: 101230, cat: "shopping" },
    { id: "b", account: "c1", date: "2026-12-01", amountSen: 999, cat: "dining" },
    { id: "c", account: "c2", date: "2026-12-14", amountSen: 4000, cat: "shopping" },
  ];
  const logged = csvCandidates(txns, "c1", p);
  assert.deepEqual(logged.map((t) => t.id), ["a", "b"]);
  const res = csvMissing(reconcile(p.rows, logged, { rules: SEED_ALIASES, start: p.from }), p);
  assert.equal(res.find((x) => x.txn?.id === "a").kind, "matched");
  assert.equal(res.find((x) => x.txn?.id === "b").kind, "missing");
  assert.equal(res.filter((x) => x.kind === "new").length, 3);
});
