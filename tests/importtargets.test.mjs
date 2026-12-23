import { test } from "node:test";
import assert from "node:assert/strict";
import { importAccounts, importTypes, importTarget, statementProblem, setelForCard, setelChanged } from "../public/logic/importtargets.js";
import { parseSetel, setelId, setelTxn } from "../public/logic/setel.js";
import { parseStatement, candidates, reconcile, sheetDupes } from "../public/logic/ledgerimport.js";
import { csvCandidates } from "../public/logic/cimbcsv.js";
import { cycleOf } from "../public/logic/ledger.js";
import { SETEL_CSV } from "./fixtures/setel-statement.mjs";

const A = { id: "a", type: "credit_card", name: "Fuel", issuer: "cimb", owner: "p1", last4: "1234", statementDay: 20 };
const B = { ...A, id: "b", last4: "5678", owner: "p2" };
const cards = [A, B];
const target = { source: "cimb", account: B.id, reader: "pdf" };
const rows = parseSetel(SETEL_CSV).rows;
const fuel = rows[0];
const other = { ...fuel, ref: "other", last4: B.last4 };

test("opening a card is only a hint, even with a single account", () => {
  assert.equal(importTarget({ source: "cimb", hint: B.id, reader: "pdf" }, [B]), null);
  assert.equal(importTarget(target, cards), B);
  assert.equal(importTarget(target, [A]), null);
  assert.equal(importTarget(target, [A, { ...B, active: false }]), null);
  assert.equal(importTarget({ ...target, source: "setel" }, cards), null);
  assert.equal(importTarget({ ...target, reader: "zip" }, cards), null);
  assert.equal(importTarget({ ...target, source: "unknown" }, cards), null);
});

test("types depend on both source and account, including older cards and supplementary cards", () => {
  assert.deepEqual(importTypes("cimb", { ...A, issuer: undefined, last4: "" }), ["pdf", "csv", "paste", "sheet"]);
  assert.deepEqual(importTypes("cimb", { ...B, supplementaryOf: A.id }), ["csv", "sheet"]);
  assert.deepEqual(importTypes("cimb", { ...A, issuer: "other" }), []);
  assert.deepEqual(importTypes("setel", { ...A, issuer: "other", type: "debit" }), ["zip"]);
  assert.deepEqual(importTypes("setel", { ...A, last4: "" }), []);
  for (const type of ["bank", "cash", "ewallet", "loan", "bnpl", "debt", "investment"]) {
    for (const source of ["cimb", "setel"]) assert.deepEqual(importTypes(source, { ...A, type }), []);
  }
});

test("step two groups legacy cards without routing by name or changing the input order", () => {
  const cards = [
    { ...A, name: "CIMB PETRONAS", issuer: undefined },
    { ...B, name: "Weekend", issuer: undefined, program: "prog" },
    { ...A, id: "other", issuer: "other" },
    { ...B, id: "archived", active: false }
  ];
  const programs = [{ id: "prog", account: B.id, preset: "cimb-petronas" }];
  const list = importAccounts("cimb", cards, programs, A.id);
  assert.deepEqual(list.map(x => [x.account.id, x.unverified]), [["b", false], ["a", true]]);
  assert.deepEqual(importAccounts("setel", cards, programs, "other").map(x => x.account.id), ["other", "a", "b"]);
  assert.equal(cards[0].id, "a");
  assert.deepEqual(importAccounts("unknown", cards), []);
});

test("a PDF for another card or a second card section cannot close this account", () => {
  const lines = ["20 NOV 2026 10 DEC 2026", "XXXX-XXXX-XXXX-1234", "12 NOV 12 NOV SHOP 10.00"];
  assert.equal(statementProblem(A, parseStatement(lines)), null);
  assert.equal(statementProblem(B, parseStatement(lines)), "mismatch");
  assert.equal(statementProblem(A, parseStatement([...lines, "XXXX-XXXX-XXXX-5678", "13 NOV 13 NOV SHOP 12.00"])), "mixed");
  assert.equal(statementProblem(B, { last4: null, rows: [{ card: A.last4 }] }), "mismatch");
  assert.equal(statementProblem(B, { last4: null, rows: [{ card: null }] }), null);
});

test("identical purchases on two cards match only the selected card in all CIMB paths", () => {
  const row = { date: "2026-11-12", raw: "SHOP", amountSen: 1000 };
  const txns = cards.map(a => ({ ...row, id: "t-" + a.id, account: a.id }));
  const cycle = cycleOf(B, row.date);
  assert.notEqual(cycle.id, cycleOf(A, row.date).id);
  const logged = candidates(txns, B.id, cycle);
  const csv = csvCandidates(txns, B.id, { from: row.date, to: row.date });
  for (const list of [logged, csv]) {
    assert.deepEqual(reconcile([row], list).map(x => x.txn.id), ["t-b"]);
  }
  assert.deepEqual(sheetDupes([row], txns.filter(t => t.account === B.id)).dupes.map(x => x.txn.id), ["t-b"]);
});

test("mixed ZIP has one destination per run, with the exact excluded count", () => {
  const mixed = [...rows, other];
  const a = setelForCard(mixed, A.id, cards, []);
  const b = setelForCard(mixed, B.id, cards, []);
  assert.deepEqual([a.plan.length, a.leftOut], [6, 4]); // unnamed, transfer, wallet, other card
  assert.deepEqual([b.plan.length, b.leftOut], [1, 9]);
  assert.ok(a.plan.every(x => x.act === "add" && x.account.id === A.id));
  assert.equal(b.plan[0].row.ref, "other");
  assert.equal(a.plan.find(x => x.row.kind === "topup").row.amountSen, 47975);
  assert.deepEqual(setelForCard([other], A.id, cards, []), { plan: [], leftOut: 1 });
  assert.throws(() => setelForCard(mixed, B.id, [A]), /payment card/);
});

test("unnamed and ambiguous charges cannot match by amount or upgrade the wrong Fuel record", () => {
  const same = { id: "typed", date: fuel.date, amountSen: fuel.amountSen, account: B.id };
  const missing = { ...fuel, ref: "unknown", last4: null, pay: "unknown" };
  const { plan, leftOut } = setelForCard([fuel, missing], A.id, cards, [same]);
  assert.equal(leftOut, 1);
  assert.equal(plan[0].act, "add");
  assert.equal(setelForCard([fuel], A.id, [A, { ...B, last4: A.last4 }], []).leftOut, 1);
  assert.equal(setelForCard([fuel], A.id, cards, [{ ...same, amountSen: same.amountSen + 1 }]).plan[0].act, "add");
});

test("global Setel IDs and references are checked before narrowing to one account", () => {
  const saved = { id: setelId(fuel), ...setelTxn(fuel, A, { spentBy: "p1", at: 1 }) };
  const { plan, leftOut } = setelForCard([fuel, fuel], A.id, cards, [saved]);
  assert.equal(leftOut, 1);
  assert.deepEqual(plan.map(x => x.act), ["have"]);
  for (const t of [{ ...saved, account: B.id }, { ...saved, id: "manual", account: B.id }, { ...saved, setel: "collision" }]) {
    assert.deepEqual(setelForCard([fuel], A.id, cards, [t]), { plan: [], leftOut: 1 });
  }
});

test("Setel: each chosen card gets its own plan, and the left-out counts add up to the statement", () => {
  const mixed = [...rows.filter(r => r.pay === "card" && r.last4 === A.last4 && r.kind !== "transfer"), other];
  const a = setelForCard(mixed, A.id, cards, []), b = setelForCard(mixed, B.id, cards, []);
  const refs = x => x.plan.map(p => p.row.ref);
  assert.ok(refs(a).every(r => !refs(b).includes(r)));
  assert.equal(a.leftOut + b.leftOut, mixed.length);
});

test("Setel: importing the same statement again adds nothing", () => {
  const first = setelForCard(rows, A.id, cards, []);
  const saved = first.plan.map(x => ({ id: setelId(x.row), ...setelTxn(x.row, A, { spentBy: "p1", at: 1 }) }));
  const again = setelForCard(rows, A.id, cards, saved);
  assert.equal(again.leftOut, first.leftOut);
  assert.ok(again.plan.length && again.plan.every(x => x.act === "have"));
});

test("Setel: a charge already saved under its id on another card is left out", () => {
  const elsewhere = { id: setelId(fuel), ...setelTxn(fuel, B, { spentBy: "p1", at: 1 }) };
  const { plan, leftOut } = setelForCard(rows, A.id, cards, [elsewhere]);
  assert.ok(plan.every(x => x.row.ref !== fuel.ref));
  assert.equal(leftOut, setelForCard(rows, A.id, cards, []).leftOut + 1);
});

test("Setel: a reviewed row that was saved or typed meanwhile no longer passes the save check", () => {
  const [x] = setelForCard([fuel], A.id, cards, []).plan;
  const again = txns => setelForCard([fuel], A.id, cards, txns).plan;
  assert.equal(setelChanged(x, again([])), false);
  assert.equal(setelChanged(x, again([{ id: setelId(fuel), ...setelTxn(fuel, A, { spentBy: "p1", at: 1 }) }])), true);
  assert.equal(setelChanged(x, again([{ id: "typed", account: A.id, date: fuel.date, amountSen: fuel.amountSen }])), true);
  assert.equal(setelChanged(x, again([{ id: setelId(fuel), account: B.id, amountSen: 1, date: fuel.date }])), true);
});

test("Public Bank: CSV only, on credit cards that aren't another bank's or on CIMB's preset", () => {
  const card = { id: "p1", type: "credit_card", name: "PB card", last4: "9876", program: "prog" };
  assert.deepEqual(importTypes("pbb", card), ["csv"]);
  assert.deepEqual(importTypes("pbb", { ...card, issuer: "Public Bank" }), ["csv"]);
  assert.deepEqual(importTypes("pbb", { ...card, issuer: "cimb" }), []);
  assert.deepEqual(importTypes("cimb", { ...card, issuer: "pbb" }), []);
  assert.deepEqual(importTypes("pbb", { ...card, type: "debit" }), []);
  const programs = [{ id: "prog", account: "p1", preset: "cimb-petronas" }];
  assert.deepEqual(importTypes("pbb", card, programs), []);
  const rows = importAccounts("pbb", [card, { ...card, id: "p2", issuer: "pbb" }]);
  assert.deepEqual(rows.map((r) => [r.account.id, r.unverified]), [["p2", false], ["p1", true]]);
  assert.equal(importTarget({ source: "pbb", account: "p1", reader: "csv" }, [card]), card);
  assert.equal(importTarget({ source: "pbb", account: "p1", reader: "csv" }, [card], programs), null);
});
