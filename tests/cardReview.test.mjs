import test from "node:test";
import assert from "node:assert/strict";
import { CIMB_PETRONAS, reviewStatement, statementView, cycleView } from "../public/logic/ledger.js";
import { cardReviewHtml, selectedTotal } from "../public/features/ledger/cardreview.js";

const card = { id: "cimb", statementDay: 20, dueDay: 10, cycleBasis: "posted" };
const statement = "2026-12-20";
const entry = (raw, cat, amountSen, type = "purchase", patch = {}) =>
  ({ account: card.id, date: "2026-12-19", raw, cat, amountSen, type, ...patch });
const data = {
  day: "2026-12-23",
  programs: [{ ...CIMB_PETRONAS, account: card.id }],
  cycles: { ["cimb_" + statement]: { id: "cimb_" + statement, account: "cimb", statement, status: "closed", balanceSen: 340813 } },
  txns: [
    entry("PETRONAS", "fuel-petronas", 70000),
    entry("MARKET <shop>", "groceries", 50000),
    entry("RETURN", "groceries", -1150, "refund"),
    entry("RESTAURANT", "dining", 44100),
    entry("JOMPAY bill", "groceries", 2500),
    entry("Other shop", "other", 1500),
    entry("Paid", "payment", -5000, "payment"),
    entry("Fee", "other", 200, "fee"),
    entry("REBATE", "other", -5000, "rebate_credit", { posted: "2026-12-21" }),
    entry("CASH REBATE", "other", -1700, "rebate_credit", { posted: "2026-12-21" }),
    entry("PB purchase", "groceries", 15000, "purchase", { account: "pb" }),
  ],
};

test("review follows statement balance, posting cut-off, exclusions, refunds, caps and category flooring", () => {
  const { result, rows, estimated } = reviewStatement(card, data, statement);
  assert.equal(estimated, false);
  assert.equal(result.qualifierSen, 340813);
  assert.deepEqual(rows.map(r => r.status), ["eligible", "eligible", "refund", "eligible", "excluded", "category", "other", "other"]);
  assert.equal(rows[0].bps, 800);
  assert.equal(rows[4].exclusion.pattern, "JOMPAY");
  assert.equal(result.cats.find(c => c.cat === "groceries").eligibleSen, 48850);
  assert.deepEqual(result.groups.map(g => g.finalSen), [5000, 1700]);
  const html = cardReviewHtml(card, data);
  assert.match(html, /Credited RM67.00 · Matches calculation/);
  assert.match(html, /8 transactions · 3 eligible purchases/);
  assert.match(html, /MARKET &lt;shop&gt;/);
  assert.doesNotMatch(html, /PB purchase|CASH REBATE/);
  assert.match(cardReviewHtml(card, data, "all"), /CASH REBATE/);
});

test("category shortcuts include matching refunds and skip excluded rows and other cards", () => {
  const html = cardReviewHtml(card, data, "all");
  assert.equal(html.match(/data-lr-select=/g).length, 3);
  assert.equal(html.match(/data-lr-cat="groceries"/g).length, 2);
  assert.match(html, /Groceries<\/span><b>RM488\.50/);
  assert.match(html, /Dining<\/span><b>RM441\.00/);
  assert.match(html, /PETRONAS<\/span><b>RM700\.00/);
  assert.doesNotMatch(html, /value="2500" data-lr-cat/);
  assert.doesNotMatch(cardReviewHtml({ ...card, id: "pb" }, data, "all"), /data-lr-select/);
});

test("any transaction can be selected and credits reduce the signed total in sen", () => {
  const html = cardReviewHtml(card, data, "all");
  assert.equal(html.match(/data-lr-pick=/g).length, 10);
  assert.match(html, /value="-1700"/);
  assert.match(selectedTotal([]), /0 selected.*RM0\.00/);
  assert.match(selectedTotal([2870, 895]), /2 selected.*RM37\.65/);
  assert.match(selectedTotal([2870, 895, -1700, -5000]), /4 selected.*−RM29\.35/);
});

test("projected tier agrees with Cards and distinguishes a low tier from an unrated category", () => {
  const partial = { ...data, cycles: {}, txns: [entry("Small", "groceries", 1400), entry("Other", "other", 200)] };
  const review = reviewStatement(card, partial, statement);
  assert.equal(review.estimated, true);
  assert.deepEqual(review.result, cycleView(card, { ...partial, day: statement }).rebate);
  assert.deepEqual(review.rows.map(r => r.status), ["tier", "category"]);
});

test("PB transactions remain visible without rules and never get another card's ticks", () => {
  const html = cardReviewHtml({ ...card, id: "pb" }, data, "all");
  assert.match(html, /PB purchase/);
  assert.match(html, /Eligibility unknown/);
  assert.doesNotMatch(html, /✓ Eligible|MARKET|Calculated cashback/);
});

test("cashback month uses the closing balance and keeps January's current cycle separate", () => {
  const current = cycleView(card, data);
  const past = statementView(card, data, statement);
  assert.equal(current.cycle.statement, "2027-01-20");
  assert.equal(past.cycle.start, "2026-11-21");
  assert.equal(past.daysLeft, -3);
  assert.equal(past.balanceSen, 340813);
  assert.equal(past.rebate.totalSen, 6700);
  assert.equal(past.next, null);
  assert.equal(past.txns.some(t => t.type === "rebate_credit"), false);
  assert.equal(current.txns.length, 2);
  const estimated = statementView(card, { ...data, cycles: {} }, statement);
  assert.equal(estimated.estimated, true);
  assert.equal(estimated.balanceSen, cycleView(card, { ...data, day: statement, cycles: {} }).balanceSen);
});
