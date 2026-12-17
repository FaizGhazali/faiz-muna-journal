// Linked effects (decision 07, docs/implementation-handoffs/07-integration/): when saving one thing changes
// another journal (a receipt adds buys, ticks the shopping list, becomes Ledger spending), these rules keep it
// safe. Pure: no DOM, no Firestore. Tests: tests/linked.test.mjs.
// - Derived numbers are always worked out (never asked).
// - A reversible change elsewhere follows each person's choice: Ask me (the default), Automatically or Never.
//   Something shared by both (the kitchen's shopping list) is automatic only when both people chose it.
// - Money, a possible duplicate and anything destructive always ask, whatever the choice.
// - Every effect has a stable id, so a retry writes the same docs again instead of a second copy.
// - Undo reverses only what is still as it was saved; a later edit is kept and said.
import { shopId } from "./shops.js";
import { dayNum } from "../core/util.js";

// ---------- choices ----------
export const MODES = ["ask", "auto", "never"];
export const MODE_TEXT = { ask: "Ask me each time", auto: "Automatically", never: "Never" };
// The linked changes a person can set today, each with whether it touches something both people share.
export const LINKS = { list: { label: "Tick bought things off the shopping list", shared: true } };
export const cleanMode = (m) => (MODES.includes(m) ? m : "ask");
// prefs/{person}.linked → { list: "ask" | "auto" | "never" }: only known kinds and modes are kept.
export function cleanLinked(v) {
  const out = {};
  for (const k of Object.keys(LINKS)) if (v && MODES.includes(v[k])) out[k] = v[k];
  return out;
}
// What happens now for one kind. `theirs` = the other person's choices, or null when there's nobody else
// (one person alone decides alone). Never wins for the one who chose it; shared automatic needs both.
export function linkedMode(mine, theirs, kind) {
  const a = cleanMode(mine?.[kind]);
  if (a !== "auto") return a;
  const shared = LINKS[kind]?.shared && theirs !== null;
  return !shared || cleanMode(theirs?.[kind]) === "auto" ? "auto" : "ask";
}
// Why the mode is what it is, in a few words for the review screen.
export function modeWhy(mine, theirs, kind, otherName = "the other person") {
  const m = linkedMode(mine, theirs, kind), a = cleanMode(mine?.[kind]);
  if (m === "never") return "You chose Never in Settings.";
  if (m === "auto") return theirs === null ? "You chose Automatically in Settings." : "You both chose Automatically in Settings.";
  if (a === "auto") return `Automatic once ${otherName} chooses it too. Until then it asks.`;
  return "";
}

// ---------- stable ids ----------
// A save's buys: receipt id + which save (an undone receipt saved again gets new ids, so a buy edited after the
// first save is never overwritten) + its place. The same draft saved twice writes the same ids.
export const buyId = (receiptId, gen, k) => `${receiptId}_s${gen}_${k}`;
export const newItemId = (receiptId, gen, i) => `${receiptId}_s${gen}_n${i}`;
export const ledgerTxnId = (receiptId) => `receipt_${receiptId}`;
export const nextGen = (receipt) => (Number(receipt?.saves) || 0) + 1;

// ---------- duplicates ----------
// Another receipt with the same shop, day and printed total: maybe the same paper scanned twice. Receipts the
// person already said are separate (`notDup`) are left out. Saved ones first.
export function dupReceipt(r, receipts) {
  if (r?.total == null || !r.date || !shopId(r.shop)) return null;
  const notDup = new Set(r.notDup || []);
  const same = receipts.filter((x) => x.id !== r.id && !notDup.has(x.id) && !(x.notDup || []).includes(r.id)
    && x.date === r.date && x.total != null && Math.abs(Number(x.total) - Number(r.total)) < 0.005 && shopId(x.shop) === shopId(r.shop));
  return same.sort((a, b) => (b.status === "confirmed") - (a.status === "confirmed") || (a.created ?? 0) - (b.created ?? 0))[0] ?? null;
}

// ---------- the shopping list ----------
// List rows the receipt's buys would tick off: a row for an item bought, still to buy (not a ticked group tile).
export const listTicks = (list, itemIds) => {
  const bought = new Set(itemIds);
  return list.filter((x) => x.item && bought.has(x.item) && !x.got);
};

// ---------- what a save did, and undoing it ----------
// Saved on the receipt as `effects`, so retrying, showing and undoing all know exactly what it did.
// buys: [{ id, item, qty, price, date }], ticked: [{ id, ...the list row as it was }], made: [new item ids].
export function effectsOf({ buys, ticked, made, gen, at, by }) {
  return {
    gen, at, by,
    buys: buys.map((b) => ({ id: b.id, item: b.item, qty: b.qty, price: b.price, date: b.date })),
    ticked: ticked.map(({ id, ...row }) => ({ id, ...row })),
    made: [...made],
  };
}
const sameBuy = (now, then) => now.item === then.item && Number(now.qty) === Number(then.qty) && Number(now.price) === Number(then.price) && now.date === then.date;
// What Undo would do now. remove = buys still exactly as saved; kept = buys changed since (left alone);
// gone = buys already deleted; restore = list rows to put back (not when that item is on the list again).
export function undoPlan(effects, buysNow, listNow) {
  const out = { remove: [], kept: [], gone: [], restore: [] };
  if (!effects) return out;
  const byId = new Map(buysNow.map((b) => [b.id, b]));
  for (const b of effects.buys || []) {
    const now = byId.get(b.id);
    if (!now) out.gone.push(b);
    else if (sameBuy(now, b)) out.remove.push(b);
    else out.kept.push({ ...b, now });
  }
  const ids = new Set(listNow.map((x) => x.id)), items = new Set(listNow.filter((x) => x.item && !x.got).map((x) => x.item));
  for (const t of effects.ticked || []) if (!ids.has(t.id) && !(t.item && items.has(t.item))) out.restore.push(t);
  return out;
}

// ---------- Ledger ----------
// The signed-in person's spending that may already be this receipt: same amount, a purchase, within `days` of
// the receipt's day, not linked to another receipt. Nearest day first.
export function ledgerNear(txns, { date, amountSen, person, receiptId }, days = 1) {
  if (!(amountSen > 0) || !date) return [];
  const d0 = dayNum(date);
  return txns.filter((t) => t.type === "purchase" && t.spentBy === person && t.amountSen === amountSen
    && Math.abs(dayNum(t.date) - d0) <= days && (!t.receipt || t.receipt === receiptId) && t.id !== ledgerTxnId(receiptId))
    .sort((a, b) => Math.abs(dayNum(a.date) - d0) - Math.abs(dayNum(b.date) - d0));
}
// "12.50" / "RM 12.50" → 1250 sen; null when it isn't a positive amount under RM1,000,000.
export function readAmount(s) {
  const t = String(s ?? "").replace(/rm/i, "").replace(/,/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const sen = Math.round(Number(t) * 100);
  return sen > 0 && sen < 100000000 ? sen : null;
}
