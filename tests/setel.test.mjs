// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { csvRows } from "../public/core/csv.js";
import { parseSetel, setelWhen, setelPayment, setelKind, setelPlan, setelTxn, setelId, setelCard, IGNORE_WHY, nearAmount, factsToAdd } from "../public/logic/setel.js";
import { SEED_ALIASES } from "../public/logic/ledger.js";
import { SETEL_CSV } from "./fixtures/setel-statement.mjs";

// ---------- CSV ----------

test("csvRows: quotes, doubled quotes, commas and line breaks inside cells, CRLF, BOM", () => {
  assert.deepEqual(csvRows('﻿a,"b, c","say ""hi"""\r\n"two\nlines",,x\r\n'), [
    ["a", "b, c", 'say "hi"'],
    ["two\nlines", "", "x"],
  ]);
  assert.deepEqual(csvRows("a,b"), [["a", "b"]]); // no line break at the end
  assert.deepEqual(csvRows('"x\r\ny"'), [["x\ny"]]);
  assert.deepEqual(csvRows(""), []);
});

// ---------- small parts ----------

test("setelWhen: day month year, 12-hour clock to 24-hour", () => {
  assert.deepEqual(setelWhen("15 Dec 2026, 07:16 AM"), { date: "2026-12-15", time: "07:16" });
  assert.deepEqual(setelWhen("14 Dec 2026, 10:52 PM"), { date: "2026-12-14", time: "22:52" });
  assert.deepEqual(setelWhen("01 Dec 2026, 12:05 AM"), { date: "2026-12-01", time: "00:05" });
  assert.deepEqual(setelWhen("01 Dec 2026, 12:05 PM"), { date: "2026-12-01", time: "12:05" });
  assert.deepEqual(setelWhen("5 June 2026"), { date: "2026-06-05" });
  assert.equal(setelWhen("2026-12-15"), null);
  assert.equal(setelWhen("15 Foo 2026, 07:16 AM"), null);
  assert.equal(setelWhen(""), null);
});

test("setelPayment: card, unnamed card, wallet, top-up fee and total", () => {
  assert.deepEqual(setelPayment("Setel CardTerus\nVISA ****1234"),
    { pay: "card", via: "Setel CardTerus", last4: "1234", feeSen: 0, paidSen: null });
  assert.equal(setelPayment("Credit / Debit card\nOTHERS").pay, "unknown");
  assert.equal(setelPayment("Credit / Debit card\nOTHERS").last4, null);
  assert.equal(setelPayment("Setel Wallet\nUpdated balance: RM0.00").pay, "wallet");
  assert.deepEqual(setelPayment("Credit card\nVISA ****1234\nConvenience fee (1%): RM4.75\nTotal amount paid: RM1,479.75"),
    { pay: "card", via: "Credit card", last4: "1234", feeSen: 475, paidSen: 147975 });
});

test("setelKind: fuel, top-up, transfer, everything else", () => {
  assert.equal(setelKind("Fuel - PETRONAS Jalan Contoh"), "fuel");
  assert.equal(setelKind("Top-up"), "topup");
  assert.equal(setelKind("Topup"), "topup");
  assert.equal(setelKind("DuitNow - Someone"), "transfer");
  assert.equal(setelKind("Kedai Mesra - PETRONAS Contoh"), "other");
});

test("shop names: fuel drops 'Fuel - ', anything else keeps its whole name", () => {
  const rows = parseSetel(SETEL_CSV).rows;
  assert.equal(rows[0].shop, "PETRONAS Jalan Contoh");
  assert.equal(rows.find((x) => x.kind === "other").shop, "Kedai Mesra - PETRONAS Contoh");
});

// ---------- the whole statement ----------

test("parseSetel reads the statement period, Setel's own total and every row", () => {
  const s = parseSetel(SETEL_CSV);
  assert.deepEqual(s.period, { from: "2026-09-01", to: "2026-12-15" });
  assert.equal(s.totalSen, 33333);
  assert.equal(s.rows.length, 9);
  assert.deepEqual(s.skipped, []);
  assert.deepEqual(s.rows.map((r) => r.kind), ["fuel", "fuel", "fuel", "fuel", "fuel", "transfer", "topup", "fuel", "other"]);
});

test("a fuel row: station, Setel reference, time, amount as a positive charge, card", () => {
  const [r] = parseSetel(SETEL_CSV).rows;
  assert.deepEqual(r, {
    line: 12, ref: "11111111-aaaa-4bbb-8ccc-000000000001", date: "2026-12-15", time: "07:16",
    kind: "fuel", shop: "PETRONAS Jalan Contoh", detail: "Fuel - PETRONAS Jalan Contoh",
    amountSen: 423, feeSen: 0, pay: "card", via: "Setel CardTerus", last4: "1234", litres: 2.122, perLSen: 199, quotaL: 230.006,
  });
});

test("line numbers count the two-line payment cells, so a skipped row can be found in the file", () => {
  const rows = parseSetel(SETEL_CSV).rows;
  assert.deepEqual(rows.slice(0, 3).map((r) => r.line), [12, 14, 16]);
});

test("older layout, unnamed card: kept, with pay unknown so the person picks the card", () => {
  const r = parseSetel(SETEL_CSV).rows.find((x) => x.ref === "492c7f");
  assert.equal(r.shop, "PETRONAS Pekan Contoh");
  assert.equal(r.amountSen, 4688);
  assert.equal(r.pay, "unknown");
  assert.equal(r.last4, null);
});

test("a top-up is charged at the total paid, fee included, and gets a steady made-up reference", () => {
  const r = parseSetel(SETEL_CSV).rows.find((x) => x.kind === "topup");
  assert.equal(r.amountSen, 47975);
  assert.equal(r.feeSen, 475);
  assert.equal(r.pay, "card");
  assert.equal(r.last4, "1234");
  assert.equal(r.shop, "Setel top-up");
  assert.equal(r.ref, "topup_2026-10-20_0825_47500");
  assert.equal(parseSetel(SETEL_CSV).rows.find((x) => x.kind === "topup").ref, r.ref); // same on every import
});

test("a top-up without a 'Total amount paid' line adds the fee to the amount", () => {
  const csv = SETEL_CSV.replace("\nTotal amount paid: RM479.75", "");
  assert.equal(parseSetel(csv).rows.find((x) => x.kind === "topup").amountSen, 47975);
});

test("wallet rows say so (the DuitNow cash-out and fuel paid from the wallet)", () => {
  const rows = parseSetel(SETEL_CSV).rows;
  const t = rows.find((x) => x.kind === "transfer");
  assert.equal(t.pay, "wallet");
  assert.equal(t.amountSen, 47500);
  assert.equal(t.shop, "DuitNow");
  assert.equal(rows.find((x) => x.ref === "7a7a7a").pay, "wallet");
});

test("unreadable rows are skipped with their line and why; blank rows are ignored", () => {
  const csv = SETEL_CSV
    .replace('"15 Dec 2026, 07:16 AM"', '"someday"')
    .replace(",-53.43", ",abc");
  const s = parseSetel(csv);
  assert.equal(s.rows.length, 7);
  assert.deepEqual(s.skipped, [{ line: 12, why: "date" }, { line: 14, why: "amount" }]);
});

test("columns are found by name, so a reordered export still reads", () => {
  const rows = csvRows(SETEL_CSV);
  const head = rows.findIndex((r) => r[0] === "When");
  const swap = (r) => [r[0], r[8], r[1], r[2], r[7]];
  const csv = rows.map((r, i) => (i >= head && r.length === 9 ? swap(r) : r))
    .map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
  const s = parseSetel(csv);
  assert.equal(s.rows.length, 9);
  assert.equal(s.rows[0].amountSen, 423);
  assert.equal(s.rows[0].last4, "1234");
});

test("not a Setel statement: a clear error", () => {
  assert.throws(() => parseSetel("Date,Merchant,Amount\n2026-12-01,Shop,1.00\n"), /Setel statement/);
  assert.throws(() => parseSetel(""), /Setel statement/);
});

// ---------- into Ledger spending ----------

const CARD = { id: "c1", last4: "1234", statementDay: 20, dueDay: 10, cycleBasis: "posted", active: true };
const OTHER = { id: "c2", last4: "5678", statementDay: 20, dueDay: 10, cycleBasis: "posted", active: true };
const rowsOf = () => parseSetel(SETEL_CSV).rows;
const acts = (plan) => plan.map((x) => x.act + (x.why ? `:${x.why}` : ""));

test("setelPlan: card rows added, unnamed card asks, wallet and DuitNow ignored", () => {
  const plan = setelPlan(rowsOf(), { accounts: [CARD, OTHER] });
  assert.deepEqual(acts(plan), [
    "add", "add", "add", "add",   // fuel on ****1234
    "pick:card",                  // "Credit / Debit card OTHERS"
    "ignore:transfer",            // DuitNow
    "add",                        // top-up on ****1234
    "ignore:wallet",              // fuel from the wallet
    "add",                        // shop buy on ****1234
  ]);
  assert.ok(plan.filter((x) => x.act === "add").every((x) => x.account === CARD));
  assert.ok(IGNORE_WHY.wallet && IGNORE_WHY.transfer);
});

test("setelPlan: no Ledger card with those 4 digits (or a removed one) asks which card", () => {
  assert.deepEqual(acts(setelPlan(rowsOf().slice(0, 1), { accounts: [OTHER] })), ["pick:nocard"]);
  assert.deepEqual(acts(setelPlan(rowsOf().slice(0, 1), { accounts: [{ ...CARD, active: false }] })), ["pick:nocard"]);
  assert.equal(setelCard(rowsOf()[0], [CARD, { ...CARD, id: "dup" }]), null); // two cards with the same digits: ask
});

test("setelPlan: already imported (by id or Setel reference) is 'have', even with a changed amount", () => {
  const [a, b] = rowsOf();
  const txns = [{ id: setelId(a), account: "c1", date: a.date, amountSen: 1 }, { id: "x", setel: b.ref, account: "c1", date: b.date, amountSen: 2 }];
  const plan = setelPlan([a, b], { accounts: [CARD], txns });
  assert.deepEqual(acts(plan), ["have", "have"]);
  assert.equal(plan[0].txn.id, setelId(a));
  assert.equal(plan[1].txn.id, "x");
});

test("setelPlan: logged by hand or from the card statement = same amount within 3 days on that card", () => {
  const [a] = rowsOf(); // 4.23 on 15 Dec
  const near = { id: "h", account: "c1", date: "2026-12-17", amountSen: 423 };
  assert.deepEqual(acts(setelPlan([a], { accounts: [CARD], txns: [near] })), ["have"]);
  assert.deepEqual(acts(setelPlan([a], { accounts: [CARD], txns: [{ ...near, date: "2026-12-19" }] })), ["add"]); // 4 days
  assert.deepEqual(acts(setelPlan([a], { accounts: [CARD], txns: [{ ...near, account: "c2" }] })), ["add"]); // other card
  assert.deepEqual(acts(setelPlan([a], { accounts: [CARD], txns: [{ ...near, amountSen: 424 }] })), ["maybe"]); // a sen off: maybe a typo
});

test("setelPlan: an unnamed-card row found in Ledger on any card is 'have' (that settles the card)", () => {
  const r = rowsOf().find((x) => x.pay === "unknown");
  const plan = setelPlan([r], { accounts: [CARD, OTHER], txns: [{ id: "s", account: "c2", date: r.date, amountSen: r.amountSen }] });
  assert.deepEqual(acts(plan), ["have"]);
  assert.equal(plan[0].txn.id, "s");
});

test("setelPlan: each Ledger item matches one row, the nearest day wins", () => {
  const base = rowsOf()[0];
  const r1 = { ...base, ref: "r1", date: "2026-12-10" }, r2 = { ...base, ref: "r2", date: "2026-12-12" };
  const t = { id: "t", account: "c1", date: "2026-12-12", amountSen: base.amountSen };
  const plan = setelPlan([r1, r2], { accounts: [CARD], txns: [t] });
  assert.deepEqual(acts(plan), ["add", "have"]);
});

test("setelTxn: a fuel row becomes PETRONAS fuel card spending, ready for the rebate", () => {
  const [r] = rowsOf();
  assert.deepEqual(setelTxn(r, CARD, { spentBy: "p1", at: 99, batch: "setel-99" }), {
    account: "c1", spentBy: "p1", date: "2026-12-15", posted: "2026-12-15", postedGuess: true,
    merchant: "PETRONAS", raw: "FUEL - PETRONAS JALAN CONTOH", cat: "fuel-petronas", amountSen: 423,
    type: "purchase", source: "setel_import", setel: r.ref, reconciled: false, at: 99, batch: "setel-99",
    time: "07:16", place: "PETRONAS Jalan Contoh", litres: 2.122, quotaL: 230.006,
    cycle: "c1_2026-12-20",
  });
  assert.equal(setelId(r), "setel_11111111-aaaa-4bbb-8ccc-000000000001");
});

test("setelTxn: a top-up is RM479.75 PETRONAS spending with the fee in its note", () => {
  const r = rowsOf().find((x) => x.kind === "topup");
  const t = setelTxn(r, CARD, { spentBy: "p1", at: 1 });
  assert.equal(t.amountSen, 47975);
  assert.equal(t.cat, "fuel-petronas");
  assert.equal(t.merchant, "Setel top-up");
  assert.equal(t.notes, "Setel Wallet top-up RM475.00 + fee RM4.75");
  assert.equal(t.cycle, "c1_2026-10-20");
  assert.equal("batch" in t, false);
  assert.ok(Object.values(t).every((v) => v !== undefined)); // Firestore refuses undefined
});

test("setelTxn: a shop buy goes through the merchant rules, never as a card payment", () => {
  const r = rowsOf().find((x) => x.kind === "other");
  assert.equal(setelTxn(r, CARD, { spentBy: "p1", at: 1, rules: SEED_ALIASES }).cat, "other");
  const pay = [{ id: "p", pattern: "KEDAI MESRA", match: "prefix", cat: "payment", priority: 99 }];
  assert.equal(setelTxn(r, CARD, { spentBy: "p1", at: 1, rules: pay }).cat, "other");
  const groc = [{ id: "g", pattern: "KEDAI MESRA", match: "prefix", cat: "groceries", priority: 99 }];
  assert.equal(setelTxn(r, CARD, { spentBy: "p1", at: 1, rules: groc }).cat, "groceries");
});

test("setelId keeps Firestore-safe characters only", () => {
  assert.equal(setelId({ ref: "a/b c.d" }), "setel_a_b_c_d");
});

// ---------- "maybe already logged" ----------

const fill = (ref, date, amountSen) => ({ ...rowsOf()[1], ref, date, amountSen }); // fuel on ****1234
const typed = (id, date, amountSen, more = {}) => ({ id, account: "c1", date, amountSen, merchant: "Minyak", ...more });

test("nearAmount: within RM0.50, or 5% of the bigger amount; never the same amount", () => {
  assert.equal(nearAmount(5340, 5343), true);
  assert.equal(nearAmount(5343, 5334), true);   // digits swapped
  assert.equal(nearAmount(5300, 5343), true);   // cents left off
  assert.equal(nearAmount(5000, 5343), false);  // RM3.43 off, over 5%
  assert.equal(nearAmount(504, 540), true);     // digits swapped on a small fill-up
  assert.equal(nearAmount(423, 504), false);    // RM0.81 on RM5: a different thing
  assert.equal(nearAmount(504, 1000), false);
  assert.equal(nearAmount(423, 423), false);
});

test("a typed amount a little off is 'maybe', with the item it may be", () => {
  const plan = setelPlan([fill("a", "2026-12-14", 5343)], { accounts: [CARD], txns: [typed("t", "2026-12-14", 5340)] });
  assert.deepEqual(acts(plan), ["maybe"]);
  assert.equal(plan[0].txn.id, "t");
  assert.equal(plan[0].account, CARD);
});

test("wrong amount and a day or two off is still 'maybe'; three days off is new", () => {
  const r = fill("a", "2026-12-14", 5343);
  assert.deepEqual(acts(setelPlan([r], { accounts: [CARD], txns: [typed("t", "2026-12-12", 5300)] })), ["maybe"]);
  assert.deepEqual(acts(setelPlan([r], { accounts: [CARD], txns: [typed("t", "2026-12-11", 5300)] })), ["add"]);
});

test("an exact match always wins over a near one", () => {
  const r = fill("a", "2026-12-14", 5343);
  const plan = setelPlan([r], { accounts: [CARD], txns: [typed("near", "2026-12-14", 5340), typed("exact", "2026-12-16", 5343)] });
  assert.deepEqual(acts(plan), ["have"]);
  assert.equal(plan[0].txn.id, "exact");
});

test("two real fill-ups close together: each finds its own item, nothing merged", () => {
  const rows = [fill("a", "2026-12-14", 504), fill("b", "2026-12-15", 556)];
  const plan = setelPlan(rows, { accounts: [CARD], txns: [typed("t1", "2026-12-14", 504), typed("t2", "2026-12-15", 556)] });
  assert.deepEqual(acts(plan), ["have", "have"]);
  assert.deepEqual(plan.map((x) => x.txn.id), ["t1", "t2"]);
});

test("one typed item is 'maybe' for one row only, the closest amount", () => {
  const rows = [fill("a", "2026-12-14", 520), fill("b", "2026-12-14", 506)];
  const plan = setelPlan(rows, { accounts: [CARD], txns: [typed("t", "2026-12-14", 504)] });
  assert.deepEqual(acts(plan), ["add", "maybe"]);
});

test("items a statement or Setel already confirmed are never 'maybe' (their amount is the real one)", () => {
  const r = fill("a", "2026-12-14", 5343);
  const txns = [typed("st", "2026-12-14", 5340, { reconciled: true }), typed("se", "2026-12-14", 5340, { setel: "other-ref" })];
  assert.deepEqual(acts(setelPlan([r], { accounts: [CARD], txns })), ["add"]);
});

test("only items filed as fuel or Other can be a 'maybe' (a toll or groceries never)", () => {
  const r = fill("a", "2026-12-14", 5343);
  assert.deepEqual(acts(setelPlan([r], { accounts: [CARD], txns: [typed("t", "2026-12-14", 5340, { cat: "tolls" })] })), ["add"]);
  assert.deepEqual(acts(setelPlan([r], { accounts: [CARD], txns: [typed("t", "2026-12-14", 5340, { cat: "groceries" })] })), ["add"]);
  for (const cat of ["fuel-petronas", "fuel-other", "other"]) {
    assert.deepEqual(acts(setelPlan([r], { accounts: [CARD], txns: [typed("t", "2026-12-14", 5340, { cat })] })), ["maybe"]);
  }
});

test("only on the same card when the card is known; any card for an unnamed-card row", () => {
  const r = fill("a", "2026-12-14", 5343);
  assert.deepEqual(acts(setelPlan([r], { accounts: [CARD, OTHER], txns: [typed("t", "2026-12-14", 5340, { account: "c2" })] })), ["add"]);
  const u = { ...rowsOf().find((x) => x.pay === "unknown"), date: "2026-12-14", amountSen: 5343 };
  const plan = setelPlan([u], { accounts: [CARD, OTHER], txns: [typed("t", "2026-12-14", 5340, { account: "c2" })] });
  assert.deepEqual(acts(plan), ["maybe"]);
  assert.equal(plan[0].account, null); // the card comes from the item if they fix it
});

test("setelPlan: an item linked to another Setel fill is never reused; factsToAdd moves the item to Setel's day", () => {
  const row = (ref, date) => ({ ref, date, time: "07:27", kind: "fuel", pay: "card", last4: null, amountSen: 558, shop: "PETRONAS X", litres: 2.8 });
  const r23 = row("R23", "2026-11-23"), r25 = row("R25", "2026-11-25");
  const txns = [{ id: "a", account: "c1", date: "2026-11-23", amountSen: 558, setel: "R23", cat: "fuel-petronas" },
    { id: "b", account: "c1", date: "2026-11-23", amountSen: 558, cat: "fuel-petronas" }];
  const plan = setelPlan([r25, r23], { txns });
  assert.deepEqual(plan.map((x) => `${x.act}:${x.txn?.id}`), ["have:b", "have:a"]);
  assert.equal(factsToAdd(r25, txns[1]).date, "2026-11-25");
  assert.equal(factsToAdd(r23, txns[0]).date, undefined);
  // Only one item, linked to the 23rd: the 25th is added, not matched to it.
  assert.equal(setelPlan([r25], { txns: [txns[0]] })[0].act, "pick");
});
