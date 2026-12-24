// Ledger: what a spending collection (Pregnancy, Running, …) adds up to, why it changed, and two of them side by side
// (#ledger/spend/collections/<name>). A payment can be in several collections; every total here counts it once.
// Pure: no Firebase, no DOM. Tests: tests/collections.test.mjs.
import { isSpend, SYSTEM_CATEGORIES } from "./ledger.js";
import { collectionNames, shopKey, shopName } from "./bucketspend.js";
import { monthOf, monthRange, addMonths, monthsBetween } from "./moneyplan.js";
import { likeForLike, inside, sumOf } from "./ledgertabs.js";

export const PERIODS = { "last-3": 3, "last-6": 6, "last-12": 12 }; // pay months, this one included
const KNOWN_CATS = Object.fromEntries(SYSTEM_CATEGORIES.map((c) => [c.id, c.name]));

/** The fetched history and the live list as one, each payment once: the live copy wins, and history only counts before
 *  `from` (a payment deleted since then is gone from the live list, so its old copy must not come back). */
export function mergeTxns(older, live, from) {
  const ids = new Set(live.map((t) => t.id));
  return [...older.filter((t) => t.date < from && !ids.has(t.id)), ...live];
}
/** What collections count: purchases and refunds, never card payments or rebates; one per id (the last copy), newest first. */
export function eligible(txns, person = "") {
  const seen = new Map();
  txns.forEach((t, i) => seen.set(t.id ?? `#${i}`, t));
  return [...seen.values()].filter((t) => isSpend(t) && (!person || t.spentBy === person))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.at ?? 0) - (a.at ?? 0));
}

// ---------- which collection ----------
export const nameKey = (name) => collectionNames([name])[0]?.toLowerCase() ?? "";
const keysOf = (t) => collectionNames(t.collections).map((n) => n.toLowerCase());
export const inCollection = (items, key) => items.filter((t) => keysOf(t).includes(key));
/** Every collection in use, by name, with the newest payment's spelling (items come newest first). */
export function collectionList(items) {
  const names = new Map();
  for (const t of items) for (const n of collectionNames(t.collections)) if (!names.has(n.toLowerCase())) names.set(n.toLowerCase(), n);
  return [...names].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name));
}
/** The payments that are in another collection too. */
export const overlapping = (items) => items.filter((t) => keysOf(t).length > 1);
/** The collection to offer beside `key`: the one sharing the most payments, then by name. Null when it's the only one. */
export function partnerOf(items, list, key) {
  const mine = inCollection(items, key), shared = (k) => inCollection(mine, k).length;
  return list.filter((c) => c.key !== key).sort((a, b) => shared(b.key) - shared(a.key) || a.name.localeCompare(b.name))[0]?.key ?? null;
}

// ---------- which months ----------
/** The pay months a choice covers: { from, to }. value = "last-6", one "YYYY-MM", or anything else = from the first of
 *  these payments up to now (or to the last one, when it's dated ahead). */
export function periodOf(value, now, items = [], pay = 1) {
  if (PERIODS[value]) return { from: addMonths(now, 1 - PERIODS[value]), to: now };
  if (/^\d{4}-\d{2}$/.test(value ?? "")) return { from: value, to: value };
  const months = items.map((t) => monthOf(t.date, pay));
  return { from: months.reduce((a, b) => (b < a ? b : a), now), to: months.reduce((a, b) => (b > a ? b : a), now) };
}
export const inPeriod = (items, { from, to }, pay = 1) => items.filter((t) => { const m = monthOf(t.date, pay); return m >= from && m <= to; });

/** From when the records can be trusted: { date, month }. Everything fetched: the first payment ever logged, whose month
 *  counts. Otherwise only what the live list holds, from its first whole month. */
export function knownFrom({ complete, first, loadedFrom }, pay = 1) {
  if (complete) return { date: first ?? "", month: first ? monthOf(first, pay) : "" };
  const m = monthOf(loadedFrom, pay);
  return { date: loadedFrom, month: monthRange(m, pay).from >= loadedFrom ? m : addMonths(m, 1) };
}

/** One row per month, oldest first: { month, sen, n }. A known month with nothing in it is 0; one from before the records
 *  is null, never 0. */
export function monthSeries(items, { from, to }, pay, known) {
  const per = new Map();
  for (const t of items) { const m = monthOf(t.date, pay), r = per.get(m) ?? { sen: 0, n: 0 }; r.sen += t.amountSen; r.n += 1; per.set(m, r); }
  return Array.from({ length: Math.max(0, monthsBetween(from, to) + 1) }, (_, i) => {
    const month = addMonths(from, i);
    return { month, sen: month >= known.month ? per.get(month)?.sen ?? 0 : null, n: per.get(month)?.n ?? 0 };
  });
}

// ---------- one collection ----------
/** { sen (net), refundedSen, n, biggest (a payment, never a refund), months, avgSen }: the average is over known months only. */
export function summary(items, rows) {
  const known = rows.filter((r) => r.sen != null);
  return {
    sen: sumOf(items), n: items.length,
    refundedSen: -sumOf(items.filter((t) => t.amountSen < 0)),
    biggest: largest(items, 1)[0] ?? null,
    months: known.length,
    avgSen: known.length ? Math.round(known.reduce((s, r) => s + r.sen, 0) / known.length) : null,
  };
}
export const largest = (items, n) => items.filter((t) => t.amountSen > 0).sort((a, b) => b.amountSen - a.amountSen).slice(0, n);

function grouped(items, keyOf, nameOf) {
  const out = new Map();
  for (const t of items) {
    const key = keyOf(t), g = out.get(key) ?? { key, name: nameOf(t), sen: 0, items: [] };
    g.sen += t.amountSen; g.items.push(t); out.set(key, g);
  }
  return [...out.values()].sort((a, b) => b.sen - a.sen || a.name.localeCompare(b.name));
}
export const catKey = (t) => (KNOWN_CATS[t.cat] ? t.cat : ""); // "" = nobody put it in a category
export const groupCats = (items) => grouped(items, catKey, (t) => KNOWN_CATS[t.cat] ?? "No category");
export const groupShops = (items) => grouped(items, shopKey, shopName);
export const payerKey = (t, people) => (people.some((p) => p.id === t.spentBy) ? t.spentBy : "");
/** Who paid, as recorded on each payment ("Not said" when nobody is). Never who owes whom. */
export const groupPayers = (items, people) => grouped(items, (t) => payerKey(t, people), (t) => people.find((p) => p.id === t.spentBy)?.name ?? "Not said");
/** Each group's share in %, or null when shares would mislead: a group below zero, or nothing spent in all. */
export function shares(groups) {
  const total = groups.reduce((s, g) => s + g.sen, 0);
  return total > 0 && groups.every((g) => g.sen >= 0) ? groups.map((g) => (g.sen / total) * 100) : null;
}

/** Why the latest month differs from the one before. items = the collection for this person, every month. A month still
 *  running is compared with the same number of days of the last one. { now, before (dates), done, days, nowSen, and, unless
 *  `missing` (the records don't reach back that far): beforeSen, diffSen, cats: [{ key, name, sen (signed), now, before }] }. */
export function changeOf(items, month, day, pay, known) {
  const span = likeForLike(day, month, pay), a = inside(items, span.now), nowSen = sumOf(a);
  if (!known.date || span.before[0] < known.date) return { ...span, nowSen, missing: true };
  const b = inside(items, span.before), before = groupCats(b), now = groupCats(a);
  const cats = [...new Map([...now, ...before].map((g) => [g.key, g.name]))].map(([key, name]) => {
    const x = now.find((g) => g.key === key), y = before.find((g) => g.key === key);
    return { key, name, sen: (x?.sen ?? 0) - (y?.sen ?? 0), now: x?.items ?? [], before: y?.items ?? [] };
  }).filter((c) => c.sen).sort((x, y) => Math.abs(y.sen) - Math.abs(x.sen) || x.name.localeCompare(y.name));
  return { ...span, nowSen, beforeSen: sumOf(b), diffSen: nowSen - sumOf(b), cats };
}

// ---------- two side by side ----------
/** Two lists as sets of payments, by id: only in a, only in b, in both, and in either (each once). */
export function overlap(a, b) {
  const inA = new Set(a.map((t) => t.id)), inB = new Set(b.map((t) => t.id));
  const onlyB = b.filter((t) => !inA.has(t.id));
  return { onlyA: a.filter((t) => !inB.has(t.id)), onlyB, both: a.filter((t) => inB.has(t.id)), union: [...a, ...onlyB].sort((x, y) => y.date.localeCompare(x.date)) };
}
/** Month by month: { rows: [{ month, a, b }] (null = before the records), gapSen (a − b), widest: the row furthest apart, or null }. */
export function compareMonths(a, b, period, pay, known) {
  const y = monthSeries(b, period, pay, known);
  const rows = monthSeries(a, period, pay, known).map((r, i) => ({ month: r.month, a: r.sen, b: y[i].sen }));
  const apart = (r) => Math.abs(r.a - r.b);
  const widest = rows.filter((r) => r.a != null && r.a !== r.b).reduce((w, r) => (!w || apart(r) > apart(w) ? r : w), null);
  return { rows, gapSen: sumOf(a) - sumOf(b), widest };
}
/** Picks one side; picking what's on the other side swaps them. */
export const pickSide = (pair, side, value) => {
  const other = side === "a" ? "b" : "a";
  return { ...pair, [side]: value, ...(pair[other] === value ? { [other]: pair[side] } : {}) };
};
