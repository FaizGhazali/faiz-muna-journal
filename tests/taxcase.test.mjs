import test from "node:test";
import assert from "node:assert/strict";
import {
  readCase, readSen, caseStatus, statusContext, openCases, legacyCases, overlayOf, overlayId, matchCandidates, backfill,
  caseTotals, snapshotOf, snapshotDiff, nextVersion, isMaterial, changeText, withHistory, splitCase, filterOpen, caseRows, lastTouched, HISTORY_MAX,
} from "../public/logic/taxcase.js";

const base = (o = {}) => ({ id: "c1", owner: "p1", year: "2026", merchant: "Klinik Sentosa", date: "2026-03-10", datePrecision: "day", category: "Medical expenses",
  paidSen: 28000, refundSen: 0, claimSen: 28000, need: "", disposition: "linked", payment: "tx1", paymentSen: 28000, reason: "", note: "",
  nextReviewAt: "", reviewed: true, reviewedRev: 2, rev: 2, docs: [{ name: "r.pdf" }], ...o });
const tx = (o = {}) => ({ id: "tx1", type: "purchase", spentBy: "p1", date: "2026-03-10", amountSen: 28000, merchant: "KLINIK SENTOSA", cat: "medical", ...o });
const ctxFor = (cases, txns, known = true) => statusContext(cases, txns, known, "2026-12-24");

test("amounts are whole sen and refuse negative, 3 decimals and words", () => {
  assert.equal(readSen("89.90"), 8990);
  assert.equal(readSen(""), null);
  assert.ok(Number.isNaN(readSen("-1")));
  assert.ok(Number.isNaN(readSen("1.234")));
  assert.ok(Number.isNaN(readSen("abc")));
  assert.ok(Number.isNaN(readSen("99999999999")));
});

test("the form: year only has no invented day, the claim defaults to paid less refund and can't exceed it", () => {
  const v = { merchant: " Popular  Bookstore ", year: "2024", yearOnly: true, paid: "95", refund: "", claim: "", category: "Lifestyle", need: "", note: "" };
  const { body } = readCase(v);
  assert.equal(body.date, "");
  assert.equal(body.datePrecision, "year");
  assert.equal(body.merchant, "Popular Bookstore");
  assert.equal(body.claimSen, 9500);
  assert.equal(readCase({ ...v, paid: "100", refund: "20", claim: "80" }).body.claimSen, 8000);
  assert.equal(readCase({ ...v, paid: "100", refund: "20", claim: "80.01" }).field, "claim");
  assert.equal(readCase({ ...v, yearOnly: false, date: "2025-01-02" }).field, "otherYear"); // bought in one year, claimed in another: only with a tick
  assert.equal(readCase({ ...v, paid: "0" }).field, "paid");
  assert.equal(readCase({ ...v, category: "Tax saved" }).field, "category");
});

test("status: reviewed only when confirmed on this revision; each problem says what to do next", () => {
  const c = base(), ok = ctxFor([c], [tx()]);
  assert.equal(ok(c).key, "reviewed");
  assert.equal(ok({ ...c, rev: 3 }).label, "Changed since review");
  assert.equal(ok({ ...c, docs: [] }).key, "noFile");
  assert.equal(ok({ ...c, need: "Medical letter" }).next, "Attach the medical letter");
  assert.equal(ok({ ...c, disposition: "pending", payment: null }).key, "unmatched");
  assert.equal(ok({ ...c, disposition: "evidenceOnly", payment: null }).key, "reviewed");
  assert.equal(ok({ ...c, disposition: "excluded" }).open, false);
});

test("a payment that changed or vanished is flagged, but only once spending for that date is known", () => {
  const c = base();
  assert.equal(ctxFor([c], [tx({ amountSen: 26000 })])(c).key, "paymentChanged");
  assert.equal(ctxFor([c], [])(c).key, "paymentGone");
  assert.equal(ctxFor([c], [], false)(c).key, "reviewed", "not loaded is never called missing");
});

test("A03: linking a payment counts it once; two receipts on one payment are flagged, a split is not", () => {
  const a = base(), b = base({ id: "c2", merchant: "Klinik again" });
  assert.equal(ctxFor([a, b], [tx()])(a).key, "linkedTwice");
  const s = splitCase(a, 6000, "Lifestyle");
  const keep = { ...a, ...s.keep }, part = { ...s.part, id: "c3" };
  const st = ctxFor([keep, part], [tx()]);
  assert.notEqual(st(keep).key, "linkedTwice");
  assert.equal(keep.claimSen + part.claimSen, 28000);
  assert.equal(st({ ...part, reviewed: true, reviewedRev: 1 }).key, "reviewed");
});

test("A12: RM100 split 60 / 40; one sen more is refused; a RM20 refund reopens until claims fit RM80", () => {
  const c = base({ paidSen: 10000, claimSen: 10000, paymentSen: 10000 });
  const t = tx({ amountSen: 10000 });
  const s = splitCase(c, 4000, "Lifestyle");
  const keep = { ...c, ...s.keep }, part = { ...s.part, id: "c2", reviewed: true, reviewedRev: 1 };
  assert.equal(keep.claimSen, 6000);
  const over = { ...part, claimSen: 4001 };
  assert.equal(ctxFor([keep, over], [t])(keep).key, "overPayment");
  const refunded = { ...keep, refundSen: 2000, claimSen: 6000 };
  assert.equal(ctxFor([refunded, part], [t])(refunded).key, "reviewed", "60 + 40 still within the payment");
  assert.equal(readCase({ merchant: "x", year: "2026", date: "2026-03-10", paid: "100", refund: "20", claim: "80.01", category: "Lifestyle", need: "" }).field, "claim");
  assert.equal(ctxFor([{ ...c, refundSen: 2000 }], [t])({ ...c, refundSen: 2000 }).key, "overClaim");
});

test("legacy relief rows show once, year only, needing review; an overlay replaces them and keeps provenance", () => {
  const row = { id: "demo-relief", taxType: "relief", person: "p1", year: "2024", name: "Optician", category: "Medical expenses", amounts: { amount: 28000 }, checked: true, docs: [{ name: "a.pdf" }] };
  const [l] = legacyCases([row], []);
  assert.equal(l.datePrecision, "year");
  assert.equal(l.date, "");
  assert.equal(l.legacyChecked, true);
  const st = ctxFor([l], [])(l);
  assert.equal(st.open, true);
  assert.equal(st.reasons.at(-1).key, "unreviewed");
  const overlay = { ...overlayOf(l, "p1"), id: overlayId(l) };
  assert.equal(overlay.id, "legacy_demo-relief");
  assert.equal(overlay.legacyRef, "ledgerIncome/demo-relief");
  assert.equal(legacyCases([row], [overlay]).length, 0, "counted once");
  assert.equal(caseTotals([overlay], ctxFor([overlay], [])).recorded, 28000);
});

test("Resume: most urgent first, then the oldest; waiting goes last but stays listed", () => {
  const st = ctxFor([], []);
  const a = base({ id: "a", date: "2026-05-01", rev: 3 }), b = base({ id: "b", date: "2025-02-01", year: "2025", rev: 3 });
  const c = base({ id: "c", date: "2026-01-01", docs: [] }), w = base({ id: "w", docs: [], nextReviewAt: "2027-01-05" });
  const linkedNone = (x) => ({ ...x, disposition: "evidenceOnly", payment: null });
  const rows = openCases([a, b, c, w].map(linkedNone), st);
  assert.deepEqual(rows.map((r) => r.c.id), ["c", "b", "a", "w"]);
  assert.deepEqual(filterOpen(rows, "waiting").map((r) => r.c.id), ["w"]);
  assert.deepEqual(filterOpen(rows, "all", "2025").map((r) => r.c.id), ["b"]);
  assert.equal(lastTouched([{ ...linkedNone(a), touched: 5 }, { ...linkedNone(b), touched: 9 }], st).id, "b");
});

test("matching: exact amount and near date first, never another receipt's payment or someone else's", () => {
  const c = base({ disposition: "pending", payment: null, merchant: "Popular", paidSen: 9500, date: "2026-09-08" });
  const txns = [tx({ id: "TX2", amountSen: 9500, date: "2026-09-09", merchant: "POPULAR BOOK" }), tx({ id: "TX3", amountSen: 9500, date: "2026-02-01", merchant: "X" }),
    tx({ id: "TX4", amountSen: 9500, date: "2026-09-08", spentBy: "p2" }), tx({ id: "TX5", amountSen: 9500, date: "2026-09-08" })];
  const other = base({ id: "o", payment: "TX5" });
  const m = matchCandidates(c, txns, [c, other]);
  assert.equal(m[0].txn.id, "TX2");
  assert.ok(m[0].why.includes("Same amount"));
  assert.ok(!m.some((x) => ["TX4", "TX5"].includes(x.txn.id)));
  assert.equal(matchCandidates(c, txns, [c], { search: "x" })[0].txn.id, "TX3");
});

test("A02 backfill: likely-tax spending with no case shows; linked ones count done; excluded stays listed to restore", () => {
  const txns = [tx({ id: "a", date: "2024-02-14", cat: "shopping" }), tx({ id: "b", date: "2024-03-01", cat: "groceries" }), tx({ id: "c", date: "2024-03-05" }), tx({ id: "d", date: "2024-04-05" })];
  const cases = [base({ payment: "c", year: "2024" }), base({ id: "x", payment: "d", disposition: "excluded", year: "2024" })];
  const r = backfill(txns, cases, { owner: "p1", year: "2024" });
  assert.deepEqual(r.items.map((i) => i.txn.id), ["d", "a"]);
  assert.equal(r.items[0].excluded.id, "x");
  assert.equal(r.months[2].done, 1);
  assert.equal(r.months[1].open, 1);
  assert.equal(backfill(txns, cases, { owner: "p1", year: "2024", all: true }).items.length, 3);
});

test("totals keep recorded, proposed, reviewed and excluded apart; nothing claims more than was paid", () => {
  const cases = [base(), base({ id: "c2", payment: "tx2", rev: 5, claimSen: 5000, paidSen: 5000, paymentSen: 5000 }), base({ id: "c3", disposition: "excluded", payment: null, paidSen: 700 })];
  const t = caseTotals(cases, ctxFor(cases, [tx(), tx({ id: "tx2", amountSen: 5000 })]));
  assert.deepEqual([t.recorded, t.proposed, t.reviewed, t.excluded, t.open], [33000, 33000, 28000, 700, 1]);
});

test("A16 snapshots: a filed version stays as it was; the working figures show the difference", () => {
  const c = base(), st = ctxFor([c], [tx()]);
  const snap = snapshotOf([c], st, { owner: "p1", year: "2026", version: 1, at: 1, ea: true });
  assert.equal(snap.totals.reviewed, 28000);
  assert.equal(snap.complete, true);
  const corrected = { ...c, claimSen: 20000, rev: 3, reviewed: true, reviewedRev: 3 };
  const d = snapshotDiff(snap, [corrected], ctxFor([corrected], [tx()]));
  assert.equal(d.difference, -8000);
  assert.equal(d.changed[0].before.claimSen, 28000);
  assert.equal(snap.rows[0].claimSen, 28000, "the snapshot is untouched");
  assert.equal(nextVersion([snap], "p1", "2026"), 2);
  assert.equal(snapshotOf([{ ...c, docs: [] }], st, { owner: "p1", year: "2026", version: 1, at: 1, ea: true }).complete, false);
});

test("reviews clear on material changes only; history is capped and readable", () => {
  const c = base();
  assert.equal(isMaterial(c, { note: "call clinic" }), false);
  assert.equal(isMaterial(c, { claimSen: 20000 }), true);
  assert.equal(isMaterial(c, { claimSen: 28000 }), false);
  assert.equal(changeText(c, { claimSen: 20000, category: "Lifestyle" }), "claim RM280.00 → RM200.00 · Medical expenses → Lifestyle");
  let h = [];
  for (let i = 0; i < HISTORY_MAX + 5; i++) h = withHistory(h, `step ${i}`, i, "p1");
  assert.equal(h.length, HISTORY_MAX);
  assert.equal(h[0].what, `step ${HISTORY_MAX + 4}`);
});

test("CSV rows say year only and evidence only plainly", () => {
  const c = base({ date: "", datePrecision: "year", disposition: "evidenceOnly", payment: null });
  const rows = caseRows([c], ctxFor([c], []));
  assert.equal(rows[1][1], "Year only");
  assert.equal(rows[1][9], "Evidence only");
});

test("excluded receipt shows zero proposed without losing its original claim or payment", () => {
  const c = base({ disposition: "excluded", paidSen: 6000, claimSen: 6000, paymentSen: 6000 });
  const status = ctxFor([c], [tx({ amountSen: 6000 })]);
  const snap = snapshotOf([c], status, { owner: "p1", year: "2026", version: 1 });
  assert.equal(snap.totals.reviewed, 0);
  assert.equal(snap.totals.excluded, 6000);
  assert.equal(snap.rows[0].claimSen, 0);
  assert.equal(snap.rows[0].payment, "tx1");
  assert.equal(caseRows([c], status)[1][6], "0.00");
  assert.equal(caseRows([{ ...c, disposition: "linked", reviewed: false }], status)[1][6], "60.00");
});
