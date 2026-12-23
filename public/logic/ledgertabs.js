// Ledger's five tabs (four on 22 Dec 2026 from the Ledger reform handoff; Accounts third since Ledger-Complete): which tab an address belongs to, and the sums the
// tabs add on top of the money plan. Pure: no Firebase, no DOM. Tests: tests/ledgertabs.test.mjs.
import { addDays, dayNum } from "../core/util.js";
import { cycleOf, cycleForTxn } from "./ledger.js";
import { monthOf, monthRange, addMonths, shopKey, inBuckets, perDay } from "./moneyplan.js";

export const LEDGER_TABS = [
  { id: "month", label: "This month", href: "#ledger" },
  { id: "spending", label: "Spending", href: "#ledger/spending" },
  { id: "accounts", label: "Accounts", href: "#ledger/accounts" },
  { id: "cards", label: "Cards", href: "#ledger/cards" },
  { id: "plan", label: "Plan", href: "#ledger/plan" },
];
// Pages opened from a tab, on their own: Fuel and the bucket search from Spending, the year ahead and tax from Plan.
const SUBPAGES = { fuel: "spending", spend: "spending", analytics: "plan", tax: "plan", inbox: "accounts", review: "accounts", guide: "month", goals: "plan", monthreview: "plan" };
// Pages added with Accounts that show their own part through data-on (the older ones show alone through a class).
export const OWN_PAGES = ["inbox", "review", "guide", "goals", "monthreview"];
/** The address → { tab, page }. page = the tab itself, or "sub" for a page of its own. Unknown → This month. */
export function ledgerRoute(hash) {
  const part = String(hash || "").split("?")[0].split("/")[1] || "";
  if (SUBPAGES[part]) return { tab: SUBPAGES[part], page: OWN_PAGES.includes(part) ? part : "sub" };
  const t = LEDGER_TABS.find((x) => x.id === part && x.id !== "month");
  return t ? { tab: t.id, page: t.id } : { tab: "month", page: "month" };
}

// ---------- payday forecast ----------
export const FORECAST_MIN_DAYS = 3; // fewer days into the pay month than this says nothing about the pace
/** What's left on payday's eve if the rest of the month goes like it has so far. v = planView(). Unpaid bills are
 *  already out of v.freeSen, so only day-to-day spending is projected, from tomorrow (today's is already counted).
 *  null while it's too early to tell. */
export function payForecast(v, day) {
  const days = dayNum(day) - dayNum(v.from) + 1;
  if (days < FORECAST_MIN_DAYS) return null;
  const paceSen = Math.max(0, Math.round(v.spentSen / days)), ahead = Math.max(0, v.daysLeft - 1);
  return { paceSen, days, ahead, leftSen: v.freeSen - paceSen * ahead };
}

/** The month as it will be once `t` ({ type, cat, date, amountSen signed }) is saved: v (planView()) with that one item
 *  counted, so the forecast before saving is the one shown after it (its pace moves too). Null when the item doesn't
 *  change this pay month: another month's, a card payment, or PayLater (a bill in the plan). v must not hold t already. */
export function afterSpending(v, t) {
  if (!v || !inBuckets(t) || t.date < v.from || t.date > v.to) return null;
  const sen = Number.isInteger(t.budgetSen) ? t.budgetSen : t.amountSen; // part paid from savings doesn't count (savings.js budgetOf)
  const freeSen = v.freeSen - sen;
  return { ...v, freeSen, spentSen: v.spentSen + sen, perDaySen: perDay(freeSen, v.daysLeft) };
}

// ---------- this pay month against the last one ----------
/** The stretch shown for pay month m on `day`, and the same number of days of the month before (a finished month
 *  compares with the whole one before it). { now: [from, to], before: [from, to], days, done } */
export function likeForLike(day, m, pay = 1) {
  const r = monthRange(m, pay), prev = monthRange(addMonths(m, -1), pay), done = day > r.to;
  const to = done ? r.to : day, days = dayNum(to) - dayNum(r.from) + 1;
  const same = addDays(prev.from, days - 1);
  return { now: [r.from, to], before: [prev.from, done || same > prev.to ? prev.to : same], days, done };
}
export const sumOf = (items) => items.reduce((s, t) => s + t.amountSen, 0);
export const inside = (items, [from, to]) => items.filter((t) => t.date >= from && t.date <= to);
/** Each person's part of a list, in the people's order; what nobody is named on last (only when there is any). */
export function splitByPerson(items, people) {
  const rows = people.map((p) => ({ id: p.id, name: p.name, sen: sumOf(items.filter((t) => t.spentBy === p.id)) }));
  const rest = items.filter((t) => !people.some((p) => p.id === t.spentBy));
  return rest.length ? [...rows, { id: "", name: "Not said", sen: sumOf(rest) }] : rows;
}

// ---------- adding spending ----------
/** Already logged? The same shop, amount and day (either person). The newest one, or null. */
export function sameSpending(txns, { shop, date, amountSen, type = "purchase" }) {
  const key = shopKey({ merchant: shop });
  return txns.filter((t) => t.type === type && t.date === date && Math.abs(t.amountSen) === Math.abs(amountSen) && shopKey(t) === key)
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))[0] ?? null;
}
/** The card or wallet this person last paid with at a shop, if it's still in use. */
export function lastPaidWith(txns, shop, person, accountIds) {
  const key = shopKey({ merchant: shop });
  if (!String(shop || "").trim()) return null;
  return txns.filter((t) => t.type === "purchase" && t.spentBy === person && accountIds.includes(t.account) && shopKey(t) === key)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.at ?? 0) - (a.at ?? 0))[0]?.account ?? null;
}

// ---------- rebates that came in ----------
const POST_LAG = 7; // days a line may post after its own date: a list goes by date, a statement by posting date
/** A card's closed statements, newest first, each with the rebate it earned (worked out when it closed) and what the bank
 *  credited in the cycle after it. status: credited | short | more | missing (the next statement is in and has none) |
 *  waiting (the next statement isn't in yet, so more may still come) | none (nothing was due) | unknown (see below). expectedSen null = no rebate rules then.
 *  A rebate that came in for a statement nobody imported is listed too (credited, nothing to compare it with).
 *  Saying a rebate is short or missing needs every credit of that next statement: `sure` = the list is confirmed by the
 *  database, `from` = the first day (by transaction date) it goes back to, "" = all of it. A statement it can't speak for
 *  is "unknown", with whatever credit was found. */
export function rebateHistory(account, { cycles = {}, rebates = {}, txns = [], sure = true, from = "" }) {
  const credits = txns.filter((t) => t.account === account.id && t.type === "rebate_credit");
  const closed = Object.values(cycles).filter((c) => c.account === account.id && c.status === "closed"), known = new Set(closed.map((c) => c.id));
  const others = new Map(credits.map((t) => cycleOf(account, addDays(cycleForTxn(account, t).start, -1))).filter((c) => !known.has(c.id)).map((c) => [c.id, c]));
  return [...closed, ...others.values()]
    .sort((a, b) => b.statement.localeCompare(a.statement))
    .map((c) => {
      const next = cycleOf(account, addDays(c.statement, 1)), got = credits.filter((t) => cycleForTxn(account, t).id === next.id);
      const expectedSen = rebates[c.id]?.totalSen ?? null, creditedSen = Math.abs(sumOf(got)), at = got.map((t) => t.posted || t.date).sort().at(-1) ?? null;
      const all = sure && (!from || addDays(next.start, -POST_LAG) >= from), closedNext = cycles[next.id]?.status === "closed";
      const status = got.length && (expectedSen == null || creditedSen === expectedSen) ? "credited"
        : got.length && creditedSen > expectedSen ? "more"
        : !expectedSen ? "none"
        : !all && (got.length || closedNext) ? "unknown"
        : !closedNext ? "waiting" : got.length ? "short" : "missing";
      return { id: c.id, statement: c.statement, expectedSen, creditedSen, credits: got, at, status, diffSen: got.length && expectedSen != null ? creditedSen - expectedSen : 0 };
    });
}

/** The pay months (newest first) that fit in what this phone has loaded, for the Spending tab's month picker. */
export function monthsLoaded(txns, day, pay = 1, loadedFrom = "") {
  const now = monthOf(day, pay), set = new Set([now]);
  for (const t of txns) { const m = monthOf(t.date, pay); if (m <= now && monthRange(m, pay).from >= loadedFrom) set.add(m); }
  return [...set].sort().reverse();
}

// ---------- Cards: upcoming dates ----------
/** The dates on Cards' side, soonest first, for each card's { name, debt } (debt = cardDebt()). Per card: what's left of
 *  the last statement and when it's due (only while something is left; `overdue` once that day is past), when the next
 *  statement closes, and when that one is due. Supplementary cards (debt.basis "pointer") and missing dates are left out;
 *  `name` is given when there's more than one card, so each row says whose it is. */
export function upcomingDates(cards, day) {
  const live = cards.filter((c) => c.debt && c.debt.basis !== "pointer");
  const many = live.length > 1, rows = [];
  for (const { id, name, debt: d } of live) {
    const who = many ? name : "";
    if (d.due && d.known && d.stmtLeftSen > 0) rows.push({ id, kind: "due", date: d.due, sen: d.stmtLeftSen, overdue: d.due < day, who });
    if (d.nextStatement && d.nextStatement >= day) rows.push({ id, kind: "statement", date: d.nextStatement, who });
    if (d.nextDue && d.nextDue >= day) rows.push({ id, kind: "nextDue", date: d.nextDue, who });
  }
  const order = { due: 0, statement: 1, nextDue: 2 };
  return rows.sort((a, b) => (a.overdue === b.overdue ? 0 : a.overdue ? -1 : 1) || a.date.localeCompare(b.date) || order[a.kind] - order[b.kind] || a.id.localeCompare(b.id));
}
