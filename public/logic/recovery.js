// Ledger → catching up after a break (Dec 2026, Ledger-Complete): checking balances, fixing a difference, adjustments that
// are explained later (in part or in full), and one inbox of things to review with Later, Quick review, pause and resume.
// Pure: no Firebase, no DOM. Tests: tests/recovery.test.mjs.
//
// Firestore (all new, all additive):
//   ledgerChecks/{id}      { account, date, at, by, basis: posted | available, appSen, ledgerSen, diffSen, holdSen?, status:
//                            match | diff, answer?: missing | transfer | pending | statement | adjust | later, created }
//     added to and never rewritten: what was compared, when, and what was decided.
//   ledgerAdjustments/{id} { account, check?, amountSen (signed change to the balance), date, reason, by, at,
//                            resolved: [{ txn, sen, at, by }], log: [{ what, sen?, txn?, at, by }], undone?, created, updated }
//     what's still unexplained is worked out (openSen). A purchase that explains part of it carries `adjustment: <id>`,
//     so it counts as spending but never takes the money off the account a second time.
//   ledgerInbox/{stable id} { status: open | later | resolved, answer?, by, at, log: [{ status, at, by }] }
//     the items themselves are worked out from the records (inboxItems); only the decision is stored, under an id made from
//     what the item is about, so re-importing or recalculating never adds the same question twice.
import { dayNum } from "../core/util.js";
import { rm } from "./ledger.js";

// ---------- balance checks ----------
/** Compare what the bank app shows with what Ledger works out, on the same day and the same kind of balance. An app's
 *  "available" balance can be lower by holds that haven't posted: those are kept apart (holdSen), never called a
 *  difference. → { diffSen (app − ledger; − = the bank shows less), status, explain } */
export function compareBalance({ ledgerSen, appSen, basis = "posted", holdSen = 0, debt = false }) {
  if (!Number.isInteger(appSen)) return { ok: false, error: "Type the balance your bank app shows, like 2420.00." };
  if (ledgerSen == null) return { ok: true, diffSen: null, status: "unknown", explain: "Ledger doesn't know this balance yet, so this becomes its starting balance." };
  const adjusted = basis === "available" && !debt ? appSen + holdSen : appSen;
  const diffSen = adjusted - ledgerSen;
  if (!diffSen) return { ok: true, diffSen: 0, status: "match", explain: holdSen ? `Matches once the ${rm(holdSen)} on hold is counted.` : "Matches Ledger." };
  const less = debt ? diffSen > 0 : diffSen < 0;
  return { ok: true, diffSen, status: "diff", explain: debt
    ? `The card app says you owe ${rm(Math.abs(diffSen))} ${diffSen > 0 ? "more" : "less"} than Ledger works out.`
    : `The bank shows ${rm(Math.abs(diffSen))} ${less ? "less" : "more"} than Ledger.` };
}
/** The five ways to answer a difference, and what each changes. Nothing is changed until one is confirmed. */
export const ANSWERS = {
  missing: { title: "Missing expense", text: "Something was bought and not logged. Add it as a purchase: it counts as spending once." },
  transfer: { title: "Missing transfer", text: "Money moved to a wallet, cash or another of your accounts. Record both sides together: no spending." },
  pending: { title: "Pending transaction", text: "The bank hasn't posted it yet. The difference stays open and is checked again later." },
  statement: { title: "Check a statement", text: "Import or read a statement for that account and match the lines, then check again." },
  adjust: { title: "Unexplained adjustment", text: "Keep a record of the unknown amount so the balance matches. It stays outside spending categories until you explain it." },
};

// ---------- adjustments ----------
export const live = (list) => list.filter((x) => !x.undone);
/** What's still unexplained of an adjustment (always ≥ 0). */
export const openSen = (adj) => Math.max(0, Math.abs(adj.amountSen) - (adj.resolved ?? []).reduce((s, r) => s + r.sen, 0));
/** Checks explaining `sen` of an adjustment with a purchase (new or already logged). A purchase can explain only one
 *  adjustment, only once, and at most what's still open. { ok, error? } */
export function checkResolve(adj, txn, sen) {
  if (!adj || adj.undone) return { ok: false, error: "That adjustment isn't there any more." };
  if (!Number.isInteger(sen) || sen <= 0) return { ok: false, error: "Type how much this explains, like 65.00." };
  if (sen > openSen(adj)) return { ok: false, error: `Only ${rm(openSen(adj))} is still unexplained.` };
  if (txn && txn.adjustment && txn.adjustment !== adj.id) return { ok: false, error: "That purchase already explains another adjustment." };
  if (txn && (adj.resolved ?? []).some((r) => r.txn === txn.id)) return { ok: false, error: "That purchase is already linked here." };
  if (txn && Math.abs(txn.amountSen) < sen) return { ok: false, error: "A purchase can't explain more than its own amount." };
  return { ok: true };
}
/** The adjustment after a purchase explains part of it (the doc's new `resolved` and `log`). Cash doesn't change: the
 *  adjustment already moved it, and the purchase carries `adjustment` so it isn't taken off again. */
export function resolvedWith(adj, { txn, sen, at, by }) {
  return { resolved: [...(adj.resolved ?? []), { txn, sen, at, by }], log: [...(adj.log ?? []), { what: "resolved", txn, sen, at, by }], updated: at };
}
/** …and after that link is undone: the amount goes back to unexplained; the purchase itself is the caller's to delete
 *  (a new one) or to keep as spending again (one that was already logged, which then counts on the account again). */
export function unresolvedWith(adj, { txn, at, by }) {
  const r = (adj.resolved ?? []).find((x) => x.txn === txn);
  return { resolved: (adj.resolved ?? []).filter((x) => x.txn !== txn), log: [...(adj.log ?? []), { what: "undone", txn, sen: r?.sen ?? 0, at, by }], updated: at };
}
/** Spending is "incomplete" while money left an account without saying what it was for. */
export const incomplete = (adjustments) => live(adjustments).filter((a) => a.amountSen < 0 && openSen(a) > 0);

// ---------- the inbox ----------
/** Every question Ledger has, worked out from the records. Each item: { id (stable), kind, title, text, owner, account?,
 *  sen?, date, ref }. status comes from ledgerInbox decisions: open (default), later, resolved. */
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayText = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || "") ? `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}` : d || "");
export function inboxItems({ accounts = [], balances = {}, adjustments = [], moves = [], checks = [], decisions = {}, boundary = [], transfers = [], txns = [], day } = {}) {
  const items = [];
  const ownerOf = (id) => accounts.find((a) => a.id === id)?.owner ?? "both";
  const nameOf = (id) => accounts.find((a) => a.id === id)?.name ?? "an account";
  for (const a of live(adjustments)) {
    const open = openSen(a);
    if (open > 0) items.push({ id: `adj_${a.id}`, kind: "adjustment", title: `${rm(open)} unexplained on ${nameOf(a.account)}`, text: `From the balance check on ${dayText(a.date)}. Match it to purchases, or keep it unexplained.`, owner: ownerOf(a.account), account: a.account, sen: open, date: a.date, ref: { adjustment: a.id } });
  }
  for (const m of moves) {
    if (m.undone || m.kind !== "out" || m.txn || m.noPurchase) continue;
    items.push({ id: `wd_${m.id}`, kind: "withdrawal", title: `${rm(m.amountSen)} taken from savings, not linked`, text: `${m.reason || "Withdrawal"} on ${dayText(m.date)}. Link it to the purchase it paid for, or leave it.`, owner: m.person, sen: m.amountSen, date: m.date, ref: { move: m.id, goal: m.goal } });
  }
  for (const c of checks) {
    if (c.status !== "diff" || c.answer && c.answer !== "later" && c.answer !== "pending") continue;
    items.push({ id: `chk_${c.id}`, kind: "check", title: `${nameOf(c.account)} differs by ${rm(Math.abs(c.diffSen))}`, text: c.answer === "pending" ? "Waiting for a pending item to post. Check again once it has." : "Pick what happened: a missing expense, a transfer, a pending item, a statement, or an adjustment.", owner: ownerOf(c.account), account: c.account, sen: c.diffSen, date: c.date, ref: { check: c.id } });
  }
  for (const b of boundary) items.push({ id: `bnd_${b.account}_${b.id}`, kind: "boundary", title: `Was ${rm(Math.abs(b.sen))} already in ${nameOf(b.account)}'s starting balance?`, text: `It's dated ${dayText(b.date)}, the same day as the balance you typed. Ledger takes it as already counted until you say.`, owner: ownerOf(b.account), account: b.account, sen: b.sen, date: b.date, ref: { account: b.account, move: b.id } });
  for (const a of accounts) {
    if (a.active === false || !a.balance || Number.isInteger(a.balance.sen) || a.type === "debit" || a.supplementaryOf) continue;
    items.push({ id: `unk_${a.id}`, kind: "unknown", title: `${a.name}: balance not known yet`, text: "Check it in the bank app when you can, or confirm it's zero.", owner: a.owner ?? "both", account: a.id, date: a.balance.date, ref: { account: a.id } });
  }
  // A card payment that came in from a statement and matches a bank transfer recorded by hand: link, don't add twice.
  for (const t of txns) {
    if (t.type !== "payment" || t.source === "manual" || t.transfer) continue;
    const x = transfers.find((y) => !y.undone && y.kind === "card_payment" && y.to === t.account && !y.txn && y.amountSen === Math.abs(t.amountSen) && Math.abs(dayNum(y.date) - dayNum(t.date)) <= 4);
    if (x) items.push({ id: `pay_${t.id}`, kind: "payment", title: `Card payment ${rm(Math.abs(t.amountSen))} on the statement`, text: `It looks like the transfer from ${nameOf(x.from)} on ${dayText(x.date)}. Link them so it counts once.`, owner: ownerOf(t.account), account: t.account, sen: t.amountSen, date: t.date, ref: { txn: t.id, transfer: x.id } });
  }
  return items.map((it) => ({ ...it, status: decisions[it.id]?.status ?? "open", decision: decisions[it.id] ?? null })).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
}
/** Filtered: status open | later | resolved; owner household | p1 | p2 | all (household = shared things). */
export function inboxFilter(items, { status = "open", owner = "all" } = {}) {
  return items.filter((i) => i.status === status && (owner === "all" || (owner === "household" ? (i.owner ?? "both") === "both" : i.owner === owner)));
}
/** Counts for This month's shortcut: open and later. The shortcut hides only when both are 0. */
export const inboxCounts = (items) => ({ open: items.filter((i) => i.status === "open").length, later: items.filter((i) => i.status === "later").length });

// ---------- Quick review: one at a time ----------
/** The queue: open items (owner filter applied), oldest first, starting from where it was paused (`at` = an item id; when
 *  that one is gone, the next one after its place). → { list, index } */
export function quickQueue(items, { owner = "all", at = null } = {}) {
  const list = inboxFilter(items, { status: "open", owner });
  if (!at) return { list, index: 0 };
  const i = list.findIndex((x) => x.id === at);
  if (i >= 0) return { list, index: i };
  const all = items.map((x) => x.id), pos = all.indexOf(at);
  const next = pos < 0 ? 0 : list.findIndex((x) => all.indexOf(x.id) > pos);
  return { list, index: next < 0 ? 0 : next };
}
/** A decision record (ledgerInbox doc) after a choice; the log keeps every step so Undo can go back one. */
export function decide(prev, { status, answer = null, at, by }) {
  const log = [...(prev?.log ?? []), { status, answer, at, by }];
  return { status, answer, at, by, log };
}
/** Undo the last decision: the status before it (open when there was none). */
export function undoDecision(prev, { at, by }) {
  const log = [...(prev?.log ?? [])]; log.pop();
  const last = log.at(-1);
  return { status: last?.status ?? "open", answer: last?.answer ?? null, at, by, log };
}

/** Two phones resolving the same item: the second one is told, and nothing is applied twice. stored = the decision as read
 *  inside the transaction; expect = the status this phone saw. */
export function guardDecision(stored, expect) {
  const now = stored?.status ?? "open";
  if (now === expect) return { ok: true };
  return { ok: false, error: now === "resolved" ? "The other phone already resolved this one." : "The other phone changed this one just now. Have a look again." };
}
