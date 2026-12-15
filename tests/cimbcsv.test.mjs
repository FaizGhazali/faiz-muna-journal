// Run with: npm test
// The CSV here is made up in CIMB Clicks' layout (never a real statement in this repo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCimbCsv, csvCandidates, csvMissing } from "../public/logic/cimbcsv.js";
import { reconcile } from "../public/logic/ledgerimport.js";
import { SEED_ALIASES, categorise } from "../public/logic/ledger.js";

const CSV = `Posting Date,Transaction Date,Transaction Details,Debit(RM),Credit(RM)\r
"13-Dec-2026","11-Dec-2026","KLINIK SIHAT CONTOH       SHAH ALAM    MY||||","149.00","",\r
"12-Dec-2026","09-Dec-2026","SPAYLATER REPAYMENT-EC SPKUALA LUMPUR MY||||","1,655.99","",\r
"04-Dec-2026","02-Dec-2026","99 SPEEDMART-1498        SELANGOR     MY||||","7.50","",\r
"04-Dec-2026","02-Dec-2026","99 SPEEDMART-1498        SELANGOR     MY||||","6.70","",\r
"25-Nov-2026","25-Nov-2026","TRANSFER / TOP-UP THANK YOU-CLICKS|FROM SOME BODY BIN ANYONE|.|Payment Desc|","","132.42",\r
"27-Nov-2026","25-Nov-2026","ECS* SETEL VENTURES      Kuala Lumpur MY||||","5.58","",\r
"bad-date","25-Nov-2026","SHOP","1.00","",\r
`;

test("parseCimbCsv: reads rows, debit vs credit, drops the MY|||| tail and the sender's name", () => {
  const p = parseCimbCsv(CSV, SEED_ALIASES);
  assert.equal(p.found, true);
  assert.equal(p.rows.length, 6);
  assert.deepEqual(p.bad, [8]);
  assert.deepEqual(p.rows[0], { posted: "2026-12-13", date: "2026-12-11", raw: "KLINIK SIHAT CONTOH SHAH ALAM MY", amountSen: 14900, type: "purchase", card: null });
  assert.equal(p.rows[1].amountSen, 165599);
  const pay = p.rows[4];
  assert.equal(pay.raw, "TRANSFER / TOP-UP THANK YOU-CLICKS");
  assert.equal(pay.amountSen, -13242);
  assert.equal(pay.type, "payment");
  assert.ok(p.rows.every((r) => !/BODY|ANYONE|\|/.test(r.raw)));
  assert.equal(p.from, "2026-11-25");
  assert.equal(p.to, "2026-12-13");
  assert.equal(categorise(p.rows[5].raw, SEED_ALIASES).cat, "fuel-petronas");
});

test("parseCimbCsv: not a Clicks CSV", () => {
  assert.equal(parseCimbCsv("a,b,c\n1,2,3").found, false);
  assert.equal(parseCimbCsv("").found, false);
});

test("CSV reconcile: matches logged items, ignores other cards and later swipes, missing only inside its days", () => {
  const p = parseCimbCsv(CSV, SEED_ALIASES);
  const txns = [
    { id: "a", account: "c1", date: "2026-12-02", amountSen: 750, raw: "99 SPEEDMART", cat: "groceries" },
    { id: "b", account: "c1", date: "2026-11-25", amountSen: 558, setel: "R1", cat: "fuel-petronas", reconciled: true },
    { id: "c", account: "c1", date: "2026-12-05", amountSen: 999, cat: "dining" }, // not posted: missing
    { id: "d", account: "c1", date: "2026-12-12", amountSen: 800, cat: "dining" }, // near the end: late
    { id: "e", account: "c1", date: "2026-12-14", amountSen: 100, cat: "dining" }, // after the last posting day
    { id: "f", account: "c2", date: "2026-12-02", amountSen: 670, cat: "groceries" }, // other card
    { id: "g", account: "c1", date: "2026-11-10", amountSen: 300, cat: "dining", reconciled: true }, // earlier
  ];
  const logged = csvCandidates(txns, "c1", p);
  assert.deepEqual(logged.map((t) => t.id), ["a", "b", "c", "d"]);
  const res = csvMissing(reconcile(p.rows, logged, { rules: SEED_ALIASES, start: p.from }), p);
  const by = (id) => res.find((x) => x.txn?.id === id);
  assert.equal(by("a").kind, "matched");
  assert.equal(by("b").kind, "matched");
  assert.equal(by("c").kind, "missing");
  assert.equal(by("c").late, false);
  assert.equal(by("d").late, true);
  assert.equal(res.filter((x) => x.kind === "new").length, 4);
});
