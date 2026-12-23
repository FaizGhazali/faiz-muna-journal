// Ledger's live reads and how sure each one is (logic/reads.js): one listener per input, and one shared answer to "may
// we show this figure?", so This month, Plan, Add spending, its Saved panel, Today and the cards can't disagree.
import { onSnapshot } from "../../core/fs.js";
import { createReads, known } from "../../logic/reads.js";

// paid = the bills' ticks (they say which bills are paid; they never change what's left). credits = every rebate the bank
// ever credited, on its own because spending is only loaded LOAD_DAYS back (ledgerui.js).
// Accounts, recovery and savings (money.js, Dec 2026): transfers, checks, adjustments, inbox decisions, goals and their moves,
// allocation presets, favourites, allocations, month reviews, and spending older than LOAD_DAYS for an old starting point.
export const MONEY_KEYS = ["transfers", "checks", "adjustments", "inbox", "goals", "moves", "presets", "favourites", "allocations", "reviews", "older"];
const reads = createReads(["plan", "bills", "paid", "income", "txns", "cycles", "programs", "rebates", "credits", "accounts", ...MONEY_KEYS]);
const MONEY = ["plan", "bills", "income", "txns"]; // what "can still spend" is worked out from
let round = 0;
export const beginReads = () => { round = reads.begin(); };
export const readState = (...keys) => reads.state(...keys);
export const isKnown = (...keys) => known(reads.state(...keys));
export const moneyState = () => reads.state(...MONEY);
export const moneyKnown = () => known(moneyState());

/** Listens to `target`. take(rows, pending) gets the documents (a doc's own fields, or null when it doesn't exist) and
 *  the ids still on their way to the database; changed({ data, state }) runs only when one of them really changed.
 *  With metadata changes, or this phone's copy would never turn into the database's answer when nothing else changed. */
export function follow(target, key, take, changed, { pendingCounts = false } = {}) {
  const r = round;
  return onSnapshot(target, { includeMetadataChanges: true }, (s) => {
    const rows = s.docs ? s.docs.map((d) => ({ id: d.id, ...d.data() })) : s.exists() ? s.data() : null;
    const pending = new Set((s.docs ?? []).filter((d) => d.metadata?.hasPendingWrites).map((d) => d.id));
    const now = reads.got(r, key, { fromCache: !!s.metadata?.fromCache, empty: s.docs ? !rows.length : !rows, sig: JSON.stringify(pendingCounts ? [rows, [...pending]] : rows) });
    if (!now) return;
    take(rows, pending);
    if (now.data || now.state) changed(now);
  }, (e) => { console.error(`Ledger couldn't read ${key}`, e); const now = reads.failed(r, key); if (now) changed(now); });
}

const NAMES = { plan: "plan", bills: "bills", income: "income", txns: "spending" };
/** What to say beside a figure worked out from this phone's copy only; "" when the database has confirmed all of it. */
export function estimateNote() {
  if (moneyState() !== "cache") return "";
  const none = reads.unsure(...MONEY).map((k) => NAMES[k]);
  return none.length ? `An estimate: this phone has no ${none.join(" or ")} saved, so some may be missing.` : "An estimate from this phone's copy, until the journal answers.";
}
export const RETRY = `<button type="button" data-lretry>Try again</button>`; // handled in ledgerui.js
/** In place of a figure that isn't known: still loading, or it couldn't be read (with Try again). */
export const waitingHtml = (state, what) => (state === "failed"
  ? `<p class="lh-sub" role="status">${what} couldn't be loaded, so nothing is shown rather than a wrong amount. You can still add spending.</p><div class="actions">${RETRY}</div>`
  : `<p class="lh-sub" role="status">Loading ${what[0].toLowerCase() + what.slice(1)}…</p>`);
