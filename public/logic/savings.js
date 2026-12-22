// Ledger → savings goals, withdrawals and split funding (Dec 2026, Ledger-Complete). Pure: no Firebase, no DOM.
// Tests: tests/savings.test.mjs.
//
// Firestore:
//   ledgerGoals/{id}     { name, scope: both | p1 | p2, targetSen, startSen, startDate, account?, monthlySen?, active,
//                          balanceSen, rev, by, created, updated }
//     balanceSen + rev are kept by runTransaction on every move, so two phones withdrawing at once can't take more than
//     there is (the second is refused). The balance shown is always worked out again from the moves (goalBalance).
//   ledgerGoalMoves/{id} { goal, kind: in | out, amountSen > 0, date, person (who put in / took out), by (who recorded it),
//                          reason?, note?, txn? (the purchase it paid for), fundSen? (how much of that purchase), alloc?,
//                          beforeSen, afterSen, undone?: { at, by }, created, updated }
//     never deleted: Undo marks it undone, so the history keeps what happened.
//
// A goal is a label on money already in an account (an earmark), never a second pile of cash: putting money in or taking
// it out of a goal moves no money by itself. Moving money between your own accounts is a transfer (logic/accounts.js).
// A purchase paid partly from savings is ONE purchase: Spending shows its full amount, the month's budget only the part
// savings didn't pay for (budgetOf), and the bank goes down by what was really paid from it, once.
import { dayNum } from "../core/util.js";
import { rm } from "./ledger.js";

export const REASONS = ["Car repair", "Medical", "Home repair", "Urgent travel", "Planned purchase", "Other"];
export const GOAL_SCOPES = { both: "Household", p1: null, p2: null }; // person names come from the roster

const live = (moves) => moves.filter((m) => !m.undone);
/** A goal's balance now: its starting amount plus deposits less withdrawals (undone moves left out). */
export function goalBalance(goal, moves) {
  return live(moves.filter((m) => m.goal === goal.id)).reduce((s, m) => s + (m.kind === "in" ? m.amountSen : -m.amountSen), goal.startSen ?? 0);
}
/** A goal's moves, newest first, filtered by who put in / took out (person) and kind, each with its balance before and after. */
export function goalHistory(goal, moves, { person = "", kind = "" } = {}) {
  const mine = moves.filter((m) => m.goal === goal.id).sort((a, b) => a.date.localeCompare(b.date) || (a.created ?? 0) - (b.created ?? 0));
  let bal = goal.startSen ?? 0;
  const rows = mine.map((m) => {
    const before = bal, delta = m.undone ? 0 : m.kind === "in" ? m.amountSen : -m.amountSen;
    bal += delta;
    return { ...m, beforeSen: before, afterSen: bal };
  });
  return rows.filter((m) => (!person || m.person === person) && (!kind || m.kind === kind)).reverse();
}
/** Totals by person for a goal: { [person]: { inSen, outSen } } (undone left out). */
export function byPerson(goal, moves) {
  const out = {};
  for (const m of live(moves.filter((x) => x.goal === goal.id))) {
    const p = (out[m.person] ||= { inSen: 0, outSen: 0 });
    if (m.kind === "in") p.inSen += m.amountSen; else p.outSen += m.amountSen;
  }
  return out;
}
export const progress = (goal, balanceSen) => (goal.targetSen > 0 ? Math.max(0, Math.min(1, balanceSen / goal.targetSen)) : null);

/** Which goals a scope shows. Household = the shared ones; a person = their own personal ones. Both people can see every
 *  goal and its history; only who may record changes differs (canRecord). */
export const goalsIn = (goals, scope) => goals.filter((g) => g.active !== false && (g.scope ?? "both") === scope);
/** May this person record a move on this goal? Shared: either of you, no approval needed. Personal: its owner only. */
export const canRecord = (goal, me) => !!me && ((goal.scope ?? "both") === "both" || goal.scope === me);
/** May this person undo / correct a move? Only whoever recorded it. */
export const canUndo = (move, me) => !!me && move.by === me && !move.undone;

/** The pools: Household, each person, with balance and saved this pay month. */
export function pools(goals, moves, { people = [], from = "", to = "" } = {}) {
  return [{ id: "both", name: "Household" }, ...people.map((p) => ({ id: p.id, name: p.name }))].map((s) => {
    const gs = goalsIn(goals, s.id);
    const balanceSen = gs.reduce((n, g) => n + goalBalance(g, moves), 0);
    const ids = new Set(gs.map((g) => g.id));
    const sinceSen = live(moves).filter((m) => ids.has(m.goal) && m.kind === "in" && (!from || m.date >= from) && (!to || m.date <= to)).reduce((n, m) => n + m.amountSen, 0);
    return { ...s, goals: gs, balanceSen, sinceSen, monthlySen: gs.reduce((n, g) => n + (g.monthlySen ?? 0), 0) };
  });
}

/** Checks a new goal. { ok, error?, goal } */
export function checkGoal(f) {
  const name = String(f.name || "").trim();
  if (!name) return { ok: false, error: "Give the goal a name, like Emergency fund." };
  if (!["both", "p1", "p2"].includes(f.scope)) return { ok: false, error: "Pick whose goal it is." };
  if (f.targetSen != null && (!Number.isInteger(f.targetSen) || f.targetSen <= 0)) return { ok: false, error: "Type the target like 6000, or leave it empty." };
  if (!Number.isInteger(f.startSen ?? 0) || (f.startSen ?? 0) < 0) return { ok: false, error: "Type what's already saved, like 3600, or 0." };
  if (f.monthlySen != null && (!Number.isInteger(f.monthlySen) || f.monthlySen < 0)) return { ok: false, error: "Type the monthly amount like 200, or leave it empty." };
  const goal = { name, scope: f.scope, targetSen: f.targetSen ?? null, startSen: f.startSen ?? 0, startDate: f.startDate, active: true };
  if (f.account) goal.account = f.account;
  if (f.monthlySen) goal.monthlySen = f.monthlySen;
  return { ok: true, goal };
}

/** Checks a deposit or withdrawal against what the goal has (the live moves). Withdrawals can never take a goal below 0.
 *  { ok, error?, move } */
export function checkMove(f, goal, moves, { me, day } = {}) {
  if (!goal || goal.active === false) return { ok: false, error: "That goal isn't there any more." };
  if (!canRecord(goal, me)) return { ok: false, error: "This is a personal goal, so only its owner records money in or out." };
  if (!["in", "out"].includes(f.kind)) return { ok: false, error: "Deposit or withdrawal?" };
  if (!Number.isInteger(f.amountSen) || f.amountSen <= 0) return { ok: false, error: "Type the amount, like 150.00." };
  if (!f.date || (day && f.date > day)) return { ok: false, error: "Pick a day up to today." };
  if (!f.person) return { ok: false, error: "Pick who it was." };
  const bal = goalBalance(goal, moves);
  if (f.kind === "out" && f.amountSen > bal) return { ok: false, error: `Only ${rm(bal)} is in this goal, so that's more than there is.`, availableSen: bal };
  if (f.kind === "out" && !String(f.reason || "").trim()) return { ok: false, error: "Pick a reason for taking it out." };
  const move = { goal: goal.id, kind: f.kind, amountSen: f.amountSen, date: f.date, person: f.person, by: me, beforeSen: bal, afterSen: bal + (f.kind === "in" ? f.amountSen : -f.amountSen) };
  if (f.reason) move.reason = String(f.reason).trim().slice(0, 60);
  if (f.note) move.note = String(f.note).trim().slice(0, 200);
  if (f.alloc) move.alloc = f.alloc;
  return { ok: true, move };
}
/** The guard runTransaction uses on the goal doc: is there still enough with what the database says right now?
 *  stored = the goal doc as read inside the transaction. → { ok, balanceSen, rev } */
export function guardMove(stored, move) {
  const have = Number.isInteger(stored?.balanceSen) ? stored.balanceSen : null;
  if (have == null) return { ok: true, balanceSen: null, rev: (stored?.rev ?? 0) + 1 }; // an older goal without the counter: the live check already ran
  const next = have + (move.kind === "in" ? move.amountSen : -move.amountSen);
  if (move.kind === "out" && next < 0) return { ok: false, balanceSen: have, error: "The other phone took money out of this goal just now, so there isn't enough left." };
  return { ok: true, balanceSen: next, rev: (stored?.rev ?? 0) + 1 };
}

// ---------- split funding: one purchase, part from savings ----------
/** How much of each purchase savings paid for: { [txn id]: sen } from the live withdrawals linked to it. */
export function fundedByTxn(moves) {
  const out = {};
  for (const m of live(moves)) if (m.kind === "out" && m.txn) out[m.txn] = (out[m.txn] ?? 0) + (Number.isInteger(m.fundSen) ? m.fundSen : m.amountSen);
  return out;
}
/** The part of an item that counts against the month's budget: its amount less what savings paid for (never below 0 for a
 *  purchase), and 0 for spending from a wallet whose top-ups were already counted (prefunded). One helper for the month,
 *  the Add spending preview, Plan and Spending's budget lines, so they never disagree. */
export function budgetOf({ funded = {}, prefunded = new Set() } = {}) {
  return (t) => {
    if (prefunded.has(t.account)) return 0;
    const f = funded[t.id] ?? 0;
    return t.amountSen > 0 ? Math.max(0, t.amountSen - f) : t.amountSen;
  };
}
/** Checks linking `sen` of a withdrawal to a purchase: never more than the purchase still has unfunded, nor more than the
 *  withdrawal itself, and only a purchase (not a payment). { ok, error? } */
export function checkFunding(txn, sen, { funded = {}, moveSen = Infinity, moveId = null, moves = [] } = {}) {
  if (!txn) return { ok: false, error: "That purchase isn't there any more." };
  if (txn.type !== "purchase" || !(txn.amountSen > 0)) return { ok: false, error: "Only a purchase can be paid from savings." };
  if (!Number.isInteger(sen) || sen <= 0) return { ok: false, error: "Type how much savings paid, like 300.00." };
  const already = (funded[txn.id] ?? 0) - (moveId ? live(moves).filter((m) => m.id === moveId && m.txn === txn.id).reduce((s, m) => s + (m.fundSen ?? m.amountSen), 0) : 0);
  if (sen + already > txn.amountSen) return { ok: false, error: `Savings already pay ${rm(already)} of this ${rm(txn.amountSen)} purchase, so at most ${rm(txn.amountSen - already)} more can come from savings.` };
  if (sen > moveSen) return { ok: false, error: "That's more than was taken out of the goal." };
  return { ok: true };
}
/** Purchases that may be the one a withdrawal paid for: same amount first, then nearest day, within `days`. */
export function purchasesFor(move, txns, { days = 14, funded = {} } = {}) {
  return txns.filter((t) => t.type === "purchase" && t.amountSen > 0 && (funded[t.id] ?? 0) < t.amountSen && Math.abs(dayNum(t.date) - dayNum(move.date)) <= days)
    .map((t) => ({ t, same: t.amountSen === move.amountSen, gap: Math.abs(dayNum(t.date) - dayNum(move.date)) }))
    .sort((a, b) => Number(b.same) - Number(a.same) || a.gap - b.gap || (b.t.at ?? 0) - (a.t.at ?? 0)).map((x) => x.t);
}
/** Withdrawals not linked to any purchase yet (kept for review, never counted as spending by themselves). */
export const unlinkedWithdrawals = (moves) => live(moves).filter((m) => m.kind === "out" && !m.txn && !m.noPurchase);
/** Undoing a funded purchase: the withdrawal linked to it goes too (both in one batch), but a link to a purchase that was
 *  already there (linked, not new) only unlinks: the purchase stays. → { undoMoves, deleteTxn } */
export function undoFunding(move, { newPurchase }) {
  return { undoMoves: [move.id], deleteTxn: newPurchase ? move.txn : null };
}

/** How the planned split of a monthly savings amount looks: [{ id, name, sen }] for Household and each person. */
export function poolSplit(total, parts) {
  const weights = parts.map((p) => Math.max(0, p.sen ?? 0)), sum = weights.reduce((a, b) => a + b, 0);
  return parts.map((p, i) => ({ ...p, share: sum ? weights[i] / sum : 0 })).concat(sum === total ? [] : [{ id: "rest", name: "Not split yet", sen: total - sum }]);
}
