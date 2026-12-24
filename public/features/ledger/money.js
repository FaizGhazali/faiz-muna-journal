// Ledger's money records beyond spending (Dec 2026, Ledger-Complete): transfers, balance checks, adjustments, the review
// inbox's decisions, savings goals and their moves, allocation presets, favourites, allocations and month reviews. This file
// only listens and writes (through fs.js); every sum is in logic/accounts.js, recovery.js, savings.js and allocation.js.
// The tabs that show them: Accounts (accounts.js), the inbox and Quick review (inbox.js), goals and the month review
// (goals.js) and the guide (guide.js).
//
// Every write is one batch or transaction, so half a transfer, a withdrawal without its goal, or a link without its
// purchase can't exist. Ids are made when a form opens and kept through a retry, so a double tap writes once.
import { collection, doc, query, where, writeBatch, runTransaction } from "../../core/fs.js";
import { canEdit, selfId } from "../../core/owner.js";
import { follow, readState } from "./reads.js";
import { cycleForTxn, manualTxn, rm } from "../../logic/ledger.js";
import { balancesById, position, payEveOf, isDebt, accountBalance } from "../../logic/accounts.js";
import { inboxItems, decide, undoDecision, guardDecision, resolvedWith, unresolvedWith } from "../../logic/recovery.js";
import { goalBalance, fundedByTxn, budgetOf, guardMove } from "../../logic/savings.js";
import { payOf, monthOf } from "../../logic/moneyplan.js";

let ctx = null;
export let transfers = [], checks = [], adjustments = [], decisions = {}, goals = [], moves = [], presets = [], favourites = {}, allocations = [], reviews = {}, older = [];
let olderFrom = "", olderUnsub = null;

/** ctx: { db, commit, people, me, today, accounts (all, archived too), txns, incomes, paid, programs, cycles, plan,
 *  billsDueSen, loadedFrom, changed } */
export function initMoney(c) { ctx = c; }
const db = () => ctx.db();

export function moneySubs(database) {
  const ch = () => ctx.changed();
  const list = (name, key, set) => follow(collection(database, name), key, (x) => set(x ?? []), ch);
  const subs = [
    list("ledgerTransfers", "transfers", (x) => { transfers = x.filter((t) => Number.isInteger(t.amountSen)); }),
    list("ledgerChecks", "checks", (x) => { checks = x; }),
    list("ledgerAdjustments", "adjustments", (x) => { adjustments = x.filter((a) => Number.isInteger(a.amountSen)); }),
    list("ledgerInbox", "inbox", (x) => { decisions = Object.fromEntries(x.map((d) => [d.id, d])); }),
    list("ledgerGoals", "goals", (x) => { goals = x; }),
    list("ledgerGoalMoves", "moves", (x) => { moves = x.filter((m) => Number.isInteger(m.amountSen)); }),
    list("ledgerPresets", "presets", (x) => { presets = x; }),
    list("ledgerFavourites", "favourites", (x) => { favourites = Object.fromEntries(x.map((f) => [f.id, f.preset])); }),
    list("ledgerAllocations", "allocations", (x) => { allocations = x; }),
    list("ledgerMonthReviews", "reviews", (x) => { reviews = Object.fromEntries(x.map((r) => [r.id, r])); }),
  ];
  olderFrom = ""; watchOlder(database);
  return [...subs, () => { olderUnsub?.(); olderUnsub = null; }];
}
export function stopMoney() {
  transfers = []; checks = []; adjustments = []; decisions = {}; goals = []; moves = []; presets = []; favourites = {}; allocations = []; reviews = {}; older = [];
  olderUnsub?.(); olderUnsub = null; olderFrom = "";
}
// Spending is only loaded LOAD_DAYS back. A starting balance older than that still needs every movement after it, so
// those older days are read too (never guessed from an incomplete window: until they arrive the balance waits).
export function watchOlder(database = db()) {
  if (!ctx) return;
  const from = ctx.loadedFrom(), dates = ctx.accounts().map((a) => a.balance?.date).filter((d) => d && d < from).sort();
  const want = dates[0] ?? from;
  if (want === olderFrom && olderUnsub) return;
  olderUnsub?.(); olderFrom = want; older = [];
  olderUnsub = follow(query(collection(database, "ledgerTxns"), where("date", ">=", want), where("date", "<", from)), "older", (x) => { older = (x ?? []).filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date || "") && Number.isInteger(t.amountSen)); }, () => ctx.changed());
}
export const olderReady = () => ["ready", "cache"].includes(readState("older"));

// ---------- what the sums are worked out from ----------
const liveAccounts = () => ctx.accounts().filter((a) => a.active !== false);
export function allTxns() {
  const seen = new Set(ctx.txns().map((t) => t.id));
  return [...older.filter((t) => !seen.has(t.id)), ...ctx.txns()];
}
const paidList = () => Object.entries(ctx.paid() ?? {}).map(([id, p]) => ({ id, ...p })).filter((p) => !p.pending);
// Income dated after today (a payslip added early) reaches the balance on its day, not before.
export function moneyData(extra = {}) {
  const day = ctx.today(), plan = ctx.plan();
  const reserved = {};
  for (const g of goals) if (g.active !== false && g.account) reserved[g.account] = (reserved[g.account] ?? 0) + Math.max(0, goalBalance(g, moves));
  return { accounts: ctx.accounts(), txns: allTxns(), transfers, incomes: ctx.incomes().filter((i) => i.date <= day), paid: paidList(), adjustments, programs: ctx.programs(), cycles: ctx.cycles(), day,
    payEve: payEveOf(day, payOf(plan)), billsDueSen: ctx.billsDueSen(), reserved, holds: holdsByAccount(), checks: lastChecks(), ...extra };
}
/** Pending holds by account: from the newest check that was answered "pending" and isn't settled. */
export function holdsByAccount() {
  const newest = {};
  for (const c of checks) if (!newest[c.account] || (c.at ?? 0) > (newest[c.account].at ?? 0)) newest[c.account] = c;
  const out = {};
  for (const [id, c] of Object.entries(newest)) {
    if (c.settled) continue;
    if (c.answer === "pending" && Number.isInteger(c.diffSen)) out[id] = Math.abs(c.diffSen);
    else if (c.holdSen > 0) out[id] = c.holdSen;
  }
  return out;
}
export function lastChecks() {
  const out = {};
  for (const c of checks) if (!out[c.account] || c.date > out[c.account]) out[c.account] = c.date;
  return out;
}
export const balances = () => balancesById(moneyData());
export const positionFor = (scope) => position(scope, moneyData());
/** Budget: what a purchase counts against the month (savings-funded part and prefunded wallets left out). */
export function budgetFn() {
  const prefunded = new Set(ctx.accounts().filter((a) => a.prefunded).map((a) => a.id));
  const f = budgetOf({ funded: fundedByTxn(moves), prefunded });
  return (t) => (t.funding ? 0 : f(t));
}
export function inbox() {
  const data = moneyData(), bal = balancesById(data), boundary = [];
  for (const a of liveAccounts()) {
    if (!a.balance?.date || !Number.isInteger(a.balance.sen)) continue;
    const { unsure } = accountBalance(a, data);
    for (const m of unsure) boundary.push({ ...m, account: a.id });
  }
  return inboxItems({ accounts: ctx.accounts(), balances: bal, adjustments, moves, checks, decisions, boundary, transfers, txns: allTxns(), day: data.day });
}
export const payMonth = (day = ctx.today()) => monthOf(day, payOf(ctx.plan()));

// ---------- permissions ----------
/** Shared accounts (owner both / none) either of you can change; a personal one only its owner. */
export const mayChange = (owner) => !owner || owner === "both" || canEdit(owner);
export const me = () => ctx.me();
export const personName = (id) => (id === "both" ? "Household" : ctx.people().find((p) => p.id === id)?.name ?? "");

// ---------- writes ----------
// A refusal the person should read as it is (failText shows userText): a conflict with the other phone, or a record gone.
const refuse = (text, code) => Object.assign(new Error(text), { code, userText: text });
const newId = (col) => doc(collection(db(), col)).id;
export const draftId = newId;

/** A new account (Accounts → Add account): one doc, with a credit card's rebate program copied from a preset. */
/** A new account's full record. */
export const accountBody = (acc, now) => ({ cycleBasis: "posted", active: true, openingSen: 0, statementDay: 31, created: now, updated: now, ...acc });
export async function saveAccount(id, acc, preset = null, presets = null) {
  const now = Date.now(), b = writeBatch(db()), ref = doc(db(), "ledgerAccounts", id);
  const body = accountBody(acc, now);
  if (preset && presets?.[preset]) {
    const p = doc(collection(db(), "ledgerPrograms"));
    b.set(p, { ...structuredClone(presets[preset]), account: id, preset, created: now, updated: now });
    body.program = p.id;
  }
  b.set(ref, body);
  await ctx.commit(() => b.commit(), `Added ${acc.name}.`);
}
/** Update an existing account only. A supplied balance replaces the whole map, including cleared fields. */
export const patchAccount = (id, patch, ok) => { const b = writeBatch(db()); b.update(doc(db(), "ledgerAccounts", id), { ...patch, updated: Date.now() }); return ctx.commit(() => b.commit(), ok); };

/** A transfer with both sides in one doc; its fee is its own item; a card repayment also writes the card's payment item, and a
 *  top-up charged to a card writes the card's purchase. All in one batch. Same id twice = the same transfer. */
export async function saveTransfer(id, t, { accounts }) {
  const now = Date.now(), b = writeBatch(db()), body = { ...t, at: now, by: me(), created: now, updated: now };
  const from = accounts.find((a) => a.id === t.from), to = accounts.find((a) => a.id === t.to);
  if (t.feeSen > 0) {
    const fee = { ...manualTxn(from, { spentBy: me(), date: t.date, amount: (t.feeSen / 100).toFixed(2), type: "purchase", raw: `${t.kind === "loan_payment" ? "Interest or fee" : "Fee"}: ${to?.name ?? ""}`, cat: "other", merchant: "Fee" }, now), type: "fee", transfer: id };
    b.set(doc(db(), "ledgerTxns", `${id}_fee`), fee); body.fee = `${id}_fee`;
    cycleWrite(b, from, fee);
  }
  if (t.kind === "card_payment") {
    const pay = { ...manualTxn(to, { spentBy: me(), date: t.date, amount: (t.amountSen / 100).toFixed(2), type: "payment", raw: "Card payment" }, now), transfer: id };
    b.set(doc(db(), "ledgerTxns", `${id}_pay`), pay); body.txn = `${id}_pay`;
    cycleWrite(b, to, pay);
  }
  if (t.kind === "topup" && from?.type === "credit_card") {
    const setel = /setel/i.test(to?.name || "") || /setel/i.test(to?.wallet || "");
    const buy = { ...manualTxn(from, { spentBy: me(), date: t.date, amount: (t.amountSen / 100).toFixed(2), type: "purchase", raw: `${to?.name ?? "Wallet"} top-up`, cat: setel ? "fuel-petronas" : "other", merchant: to?.name ?? "Wallet top-up" }, now), transfer: id };
    if (!to?.prefunded) buy.funding = true; // the wallet's own purchases are the spending: this charge only funds it
    b.set(doc(db(), "ledgerTxns", `${id}_buy`), buy); body.txn = `${id}_buy`;
    cycleWrite(b, from, buy);
  }
  b.set(doc(db(), "ledgerTransfers", id), body);
  await ctx.commit(() => b.commit(), `Recorded ${rm(t.amountSen)} from ${from?.name} to ${to?.name}.`, { waiting: `${rm(t.amountSen)} from ${from?.name} to ${to?.name} is kept on this phone and still waiting to reach Ledger.` });
}
function cycleWrite(b, account, txn) {
  if (account?.type !== "credit_card") return;
  const c = cycleForTxn(account, txn);
  b.set(doc(db(), "ledgerCycles", c.id), { account: c.account, start: c.start, statement: c.statement, due: c.due, updated: Date.now() }, { merge: true });
}
/** Undo a transfer: marked undone (kept in history), and the items it wrote go with it. Only the person who recorded it. */
export async function undoTransfer(x) {
  if (x.by && x.by !== me()) throw new Error("Only the person who recorded this transfer can undo it.");
  const b = writeBatch(db()), now = Date.now();
  b.set(doc(db(), "ledgerTransfers", x.id), { undone: { at: now, by: me() }, updated: now }, { merge: true });
  if (x.fee) b.delete(doc(db(), "ledgerTxns", x.fee));
  if (x.txn && /_(pay|buy)$/.test(x.txn)) b.delete(doc(db(), "ledgerTxns", x.txn));
  else if (x.txn) b.set(doc(db(), "ledgerTxns", x.txn), { transfer: null }, { merge: true }); // a statement's line linked to it stays
  await ctx.commit(() => b.commit(), "Transfer undone. Both sides are back as they were.");
}
/** Link a statement's card payment line to the transfer already recorded: the transfer's own payment item goes, the
 *  statement's line becomes the card side, so it counts once. */
export async function linkPayment(txnId, transferId) {
  const x = transfers.find((t) => t.id === transferId); if (!x) return;
  const b = writeBatch(db()), now = Date.now();
  if (x.txn && /_pay$/.test(x.txn)) b.delete(doc(db(), "ledgerTxns", x.txn));
  b.set(doc(db(), "ledgerTransfers", x.id), { txn: txnId, updated: now }, { merge: true });
  b.set(doc(db(), "ledgerTxns", txnId), { transfer: x.id }, { merge: true });
  await ctx.commit(() => b.commit(), "Linked: the card payment counts once.");
}

/** A balance check, kept as it was typed, and what it changed: nothing yet (the answer comes after), or a new starting
 *  balance for an account that wasn't known. */
export async function saveCheck(id, c, { setStart = null } = {}) {
  const now = Date.now(), b = writeBatch(db());
  b.set(doc(db(), "ledgerChecks", id), { ...c, at: now, by: me(), created: now });
  if (setStart) b.set(doc(db(), "ledgerAccounts", c.account), { ...setStart, updated: now }, { merge: true });
  await ctx.commit(() => b.commit(), c.status === "match" ? "Checked: it matches." : "Balance check saved.");
}
/** The answer to a difference: pending (hold kept apart), later, statement, or an adjustment (a new doc moving the balance
 *  by the difference, kept outside spending until explained). */
export async function answerCheck(c, answer, { adjustmentId = null, reason = "" } = {}) {
  const now = Date.now(), b = writeBatch(db());
  b.set(doc(db(), "ledgerChecks", c.id), { answer, answeredAt: now, answeredBy: me(), ...(adjustmentId ? { adjustment: adjustmentId } : {}) }, { merge: true });
  if (answer === "adjust") b.set(doc(db(), "ledgerAdjustments", adjustmentId), { account: c.account, check: c.id, amountSen: c.diffSen, date: c.date, reason: reason || "Unexplained difference", by: me(), at: now, resolved: [], log: [{ what: "made", sen: c.diffSen, at: now, by: me() }], created: now, updated: now });
  await ctx.commit(() => b.commit());
}
export const settleCheck = (c) => { const b = writeBatch(db()); b.set(doc(db(), "ledgerChecks", c.id), { settled: Date.now() }, { merge: true }); return ctx.commit(() => b.commit(), "Hold cleared."); };
/** New starting balance (keeps the old one in history). */
export function setStart(id, start, ok) { const b = writeBatch(db()); b.set(doc(db(), "ledgerAccounts", id), { ...start, updated: Date.now() }, { merge: true }); return ctx.commit(() => b.commit(), ok); }

/** Explain part of an adjustment with a purchase: a new purchase (written with `adjustment` so cash isn't taken off twice)
 *  or one already logged (it gets `adjustment` too). In a transaction, so two phones can't explain the same amount twice. */
export async function resolveAdjustment(adjId, { txnId, newTxn = null, sen }) {
  await ctx.commit(() => runTransaction(db(), async (tx) => {
    const ref = doc(db(), "ledgerAdjustments", adjId), s = await tx.get(ref);
    if (!s.exists()) throw refuse("That adjustment isn't there any more.", "gone");
    const adj = { id: adjId, ...s.data() }, open = Math.abs(adj.amountSen) - (adj.resolved ?? []).reduce((n, r) => n + r.sen, 0);
    if (sen > open) throw refuse(`Only ${rm(open)} is still unexplained: the other phone explained some just now.`, "conflict");
    const now = Date.now();
    if (newTxn) tx.set(doc(db(), "ledgerTxns", txnId), { ...newTxn, adjustment: adjId });
    else tx.set(doc(db(), "ledgerTxns", txnId), { adjustment: adjId }, { merge: true });
    tx.set(ref, resolvedWith(adj, { txn: txnId, sen, at: now, by: me() }), { merge: true });
  }), `Matched ${rm(sen)}.`);
}
/** Undo a match: the amount is unexplained again; a purchase made for it goes, one that was already there stays (and counts
 *  on the account again, as before it was linked). */
export async function unresolveAdjustment(adj, txnId, { made }) {
  await ctx.commit(() => runTransaction(db(), async (tx) => {
    const ref = doc(db(), "ledgerAdjustments", adj.id), s = await tx.get(ref);
    if (!s.exists()) return;
    const now = Date.now();
    tx.set(ref, unresolvedWith({ id: adj.id, ...s.data() }, { txn: txnId, at: now, by: me() }), { merge: true });
    if (made) tx.delete(doc(db(), "ledgerTxns", txnId)); else tx.set(doc(db(), "ledgerTxns", txnId), { adjustment: null }, { merge: true });
  }), "Match undone.");
}

/** Inbox decisions (Later, resolved, back to open) in a transaction: the second phone is told instead of applying twice. */
export async function decideItem(item, status, answer = null) {
  await ctx.commit(() => runTransaction(db(), async (tx) => {
    const ref = doc(db(), "ledgerInbox", item.id), s = await tx.get(ref), stored = s.exists() ? s.data() : null;
    const g = guardDecision(stored, item.status);
    if (!g.ok) throw refuse(g.error, "conflict");
    tx.set(ref, decide(stored, { status, answer, at: Date.now(), by: me() }));
  }));
}
export async function undoItem(item) {
  await ctx.commit(() => runTransaction(db(), async (tx) => {
    const ref = doc(db(), "ledgerInbox", item.id), s = await tx.get(ref);
    if (!s.exists()) return;
    tx.set(ref, undoDecision(s.data(), { at: Date.now(), by: me() }));
  }), "Undone.");
}

// ---------- savings goals ----------
export async function saveGoal(id, g, ok) {
  const now = Date.now(), b = writeBatch(db()), was = goals.find((x) => x.id === id);
  b.set(doc(db(), "ledgerGoals", id), was ? { ...g, updated: now } : { ...g, balanceSen: g.startSen ?? 0, rev: 0, by: me(), active: true, created: now, updated: now }, { merge: true });
  await ctx.commit(() => b.commit(), ok);
}
/** A deposit or withdrawal, guarded on the goal's balance in a transaction (two phones can't overdraw it). With `txn`, it
 *  also links (or writes, `newTxn`) the purchase it paid for, in the same transaction. */
export async function saveMove(id, m, { newTxn = null, account = null, ok } = {}) {
  await ctx.commit(() => moveWrite(id, m, { newTxn, account }), ok);
}
/** The write itself (no toast), for Add spending's outbox: a purchase paid partly from savings is the purchase, its card
 *  cycle and the goal's withdrawal together, or none of them. */
export function moveWrite(id, m, { newTxn = null, account = null } = {}) {
  return runTransaction(db(), async (tx) => {
    const gref = doc(db(), "ledgerGoals", m.goal), gs = await tx.get(gref);
    if (!gs.exists()) throw refuse("That goal isn't there any more.", "gone");
    const stored = gs.data(), g = guardMove(stored, m);
    if (!g.ok) throw refuse(g.error, "conflict");
    const mref = doc(db(), "ledgerGoalMoves", id), ms = await tx.get(mref);
    if (ms.exists()) return; // the same tap twice: already saved
    const now = Date.now();
    if (newTxn) {
      tx.set(doc(db(), "ledgerTxns", m.txn), newTxn);
      if (account?.type === "credit_card") { const c = cycleForTxn(account, newTxn); tx.set(doc(db(), "ledgerCycles", c.id), { account: c.account, start: c.start, statement: c.statement, due: c.due, updated: now }, { merge: true }); }
    }
    tx.set(mref, { ...m, ...(newTxn ? { newTxn: true } : {}), by: me(), at: now, created: now, updated: now });
    tx.set(gref, { ...(g.balanceSen == null ? {} : { balanceSen: g.balanceSen }), rev: g.rev, updated: now }, { merge: true });
  });
}
/** Undo a move: marked undone (never deleted), the goal's counter put back, and a purchase written for it removed. */
export async function undoMove(m, { deleteTxn = null } = {}) {
  await ctx.commit(() => undoMoveWrite(m, { deleteTxn }), "Undone. It stays in the history, marked undone.");
}
export function undoMoveWrite(m, { deleteTxn = null } = {}) {
  return runTransaction(db(), async (tx) => {
    const gref = doc(db(), "ledgerGoals", m.goal), gs = await tx.get(gref), mref = doc(db(), "ledgerGoalMoves", m.id), ms = await tx.get(mref);
    if (!ms.exists() || ms.data().undone) return;
    const now = Date.now(), stored = gs.exists() ? gs.data() : {};
    const back = m.kind === "in" ? -m.amountSen : m.amountSen;
    if (m.kind === "in" && Number.isInteger(stored.balanceSen) && stored.balanceSen + back < 0) throw refuse("Money from this deposit has already been taken out, so it can't be undone.", "conflict");
    tx.set(mref, { undone: { at: now, by: me() }, updated: now }, { merge: true });
    if (gs.exists()) tx.set(gref, { ...(Number.isInteger(stored.balanceSen) ? { balanceSen: stored.balanceSen + back } : {}), rev: (stored.rev ?? 0) + 1, updated: now }, { merge: true });
    if (deleteTxn) tx.delete(doc(db(), "ledgerTxns", deleteTxn));
  });
}
/** Count an existing deposit towards an allocation's target (planned vs actual): a label, no money moves. */
export const tagDeposit = (m, alloc) => { const b = writeBatch(db()); b.set(doc(db(), "ledgerGoalMoves", m.id), { alloc: alloc ?? null, updated: Date.now() }, { merge: true }); return ctx.commit(() => b.commit(), alloc ? "Counted towards this month's target. No new deposit was made." : "No longer counted."); };
/** Link a withdrawal to a purchase (new or existing) after the fact, or say it needs none. */
export async function linkMove(m, { txn, fundSen, newTxn = null, noPurchase = false }) {
  const b = writeBatch(db()), now = Date.now();
  if (newTxn) b.set(doc(db(), "ledgerTxns", txn), newTxn);
  b.set(doc(db(), "ledgerGoalMoves", m.id), noPurchase ? { noPurchase: true, updated: now } : { txn, fundSen, newTxn: !!newTxn, updated: now }, { merge: true });
  await ctx.commit(() => b.commit(), noPurchase ? "Kept without a purchase." : "Linked to the purchase.");
}
export async function unlinkMove(m) {
  const b = writeBatch(db()), now = Date.now();
  b.set(doc(db(), "ledgerGoalMoves", m.id), { txn: null, fundSen: null, noPurchase: false, updated: now }, { merge: true });
  if (m.newTxn && m.txn) b.delete(doc(db(), "ledgerTxns", m.txn));
  await ctx.commit(() => b.commit(), m.newTxn ? "Unlinked, and the purchase made for it was removed." : "Unlinked. The purchase stays in Spending.");
}

// ---------- allocations ----------
export function savePreset(id, p, ok) { const b = writeBatch(db()), now = Date.now(); b.set(doc(db(), "ledgerPresets", id), { ...p, by: me(), created: now, updated: now }, { merge: true }); return ctx.commit(() => b.commit(), ok); }
export function setFavourite(owner, preset) { const b = writeBatch(db()); b.set(doc(db(), "ledgerFavourites", owner), { preset, by: me(), updated: Date.now() }); return ctx.commit(() => b.commit(), "Favourite saved."); }
export function saveAllocation(id, a, ok) { const b = writeBatch(db()), now = Date.now(); b.set(doc(db(), "ledgerAllocations", id), { ...a, by: me(), at: now, created: now, updated: now }); return ctx.commit(() => b.commit(), ok); }
export function endAllocation(a, ok) { const b = writeBatch(db()), now = Date.now(); b.set(doc(db(), "ledgerAllocations", a.id), { ended: { at: now, by: me() }, updated: now }, { merge: true }); return ctx.commit(() => b.commit(), ok); }
/** Complete a month review (or again): its carry-forward allocations have fixed ids, so repeating it rewrites the same
 *  docs, never adds more. Reopening keeps them until it's completed again. */
export async function completeReview(month, body, carry) {
  const b = writeBatch(db()), now = Date.now(), was = reviews[month], keep = new Set(carry.map((c) => c.id));
  for (const a of carry) b.set(doc(db(), "ledgerAllocations", a.id), { ...a.body, by: me(), at: now, created: now, updated: now });
  // A carry from an earlier completion that this one no longer has: marked removed (kept for history), never doubled.
  for (const a of allocations) if (a.source === `carry:${month}` && !keep.has(a.id) && !a.removed) b.set(doc(db(), "ledgerAllocations", a.id), { removed: { at: now, by: me() }, updated: now }, { merge: true });
  b.set(doc(db(), "ledgerMonthReviews", month), { ...body, status: "complete", completedAt: now, completedBy: me(), log: [...(was?.log ?? []), { what: "complete", at: now, by: me() }], created: was?.created ?? now, updated: now });
  await ctx.commit(() => b.commit(), "Month review complete.");
}
export async function reopenReview(month) {
  const b = writeBatch(db()), now = Date.now(), was = reviews[month];
  b.set(doc(db(), "ledgerMonthReviews", month), { status: "open", log: [...(was?.log ?? []), { what: "reopen", at: now, by: me() }], updated: now }, { merge: true });
  await ctx.commit(() => b.commit(), "Reopened. Nothing it decided is undone until you complete it again.");
}

export { isDebt, selfId };
