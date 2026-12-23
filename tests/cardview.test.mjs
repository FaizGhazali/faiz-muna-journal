import { test } from "node:test";
import assert from "node:assert/strict";
import { CIMB_PETRONAS } from "../public/logic/ledger.js";
import { heroState, pickCard, walletSummary, tierMarks } from "../public/logic/cardview.js";

const day = "2026-12-23";
const last = (o = {}) => ({ statement: "2026-12-20", sen: 347513, paidSen: 0, rebateSen: 0, credits: [], ...o });
const debt = (o = {}) => ({ known: true, totalSen: 347513 + 3765, stmtLeftSen: 347513, unbilledSen: 3765, due: "2027-01-10", last: last(), ...o });

test("hero: due, overdue, paid, credit, missing and shared are told apart", () => {
  assert.deepEqual(heroState(debt(), day), { kind: "due", sen: 347513, due: "2027-01-10", estimate: false });
  assert.equal(heroState(debt({ due: "2026-12-10" }), day).kind, "overdue");
  assert.equal(heroState(debt({ stmtLeftSen: 0, totalSen: 3765 }), day).kind, "paid");
  assert.deepEqual(heroState(debt({ stmtLeftSen: 0, totalSen: -1200 }), day), { kind: "credit", sen: 1200, estimate: false });
  assert.equal(heroState(debt({ known: false, totalSen: null, stmtLeftSen: null }), day).kind, "missing");
  assert.equal(heroState(debt({ last: null }), day).kind, "missing", "no statement is never zero");
  assert.equal(heroState(null, day).kind, "missing");
  assert.deepEqual(heroState({ known: true, shares: "main", totalSen: 0 }, day), { kind: "shared", main: "main" });
});

test("hero: the reference estimate, RM3,475.13 less RM67.00 cashback", () => {
  const d = debt({ stmtLeftSen: 340813, last: last({ rebateSen: 6700 }) });
  assert.deepEqual(heroState(d, day), { kind: "due", sen: 340813, due: "2027-01-10", estimate: true });
});

test("pick: a link wins, then the one already picked, then the earliest unpaid due date", () => {
  const list = [
    { id: "pb", debt: debt({ last: null, known: false }) },
    { id: "cash", debt: debt({ due: "2027-01-11" }) },
    { id: "petronas", debt: debt({ due: "2027-01-10" }) },
  ];
  assert.equal(pickCard(list, day), "petronas");
  assert.equal(pickCard(list, day, { keep: "cash" }), "cash");
  assert.equal(pickCard(list, day, { wanted: "pb", keep: "cash" }), "pb");
  assert.equal(pickCard(list, day, { wanted: "gone", keep: "gone" }), "petronas");
  assert.equal(pickCard([{ id: "a", debt: debt({ stmtLeftSen: 0 }) }, { id: "b", debt: null }], day), "a");
  assert.equal(pickCard([], day), "");
});

test("wallet: the two known statements add up, the missing card is named, a supplementary isn't counted", () => {
  const s = walletSummary([
    { id: "petronas", name: "CIMB PETRONAS", debt: debt({ stmtLeftSen: 340813, last: last({ rebateSen: 6700 }) }) },
    { id: "cash", name: "CIMB Cash Rebate", debt: debt({ stmtLeftSen: 41122, totalSen: 41122, unbilledSen: 0, due: "2027-01-11" }) },
    { id: "pb", name: "PB Master", debt: { known: false, totalSen: null } },
    { id: "supp", name: "Spouse card", debt: { known: true, shares: "petronas", totalSen: 0 } },
  ], day);
  assert.equal(s.leftSen, 381935); // RM3,819.35
  assert.equal(s.statements, 2);
  assert.deepEqual(s.missing, ["PB Master"]);
  assert.equal(s.estimate, true);
  assert.equal(s.firstDue, "2027-01-10");
  assert.equal(s.overdue, false);
});

test("wallet: nothing known is not zero", () => {
  const s = walletSummary([{ id: "pb", name: "PB", debt: { known: false } }], day);
  assert.equal(s.leftSen, null);
  assert.equal(s.totalSen, null);
  assert.deepEqual(s.missing, ["PB"]);
});

test("tier marks come from the program's thresholds", () => {
  const m = tierMarks(CIMB_PETRONAS, 3765);
  assert.deepEqual(m.marks.map((x) => [x.minSen, x.at, x.label, x.reached]), [[50000, 25, "4% / 1%", false], [200000, 100, "8% / 2%", false]]);
  assert.ok(Math.abs(m.fill - 1.8825) < 1e-9);
  assert.equal(tierMarks(CIMB_PETRONAS, 50000).marks[0].reached, true, "the boundary itself reaches the tier");
  const past = tierMarks(CIMB_PETRONAS, 400000);
  assert.equal(past.fill, 100);
  assert.equal(past.marks[1].at, 50);
  assert.equal(tierMarks({ ...CIMB_PETRONAS, qualifier: "none" }, 0), null);
  assert.equal(tierMarks(null, 0), null);
});
