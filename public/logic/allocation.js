// Ledger → Plan: instalments, money freed when one ends, where it goes (presets, favourites, overrides), what was planned
// against what really went into savings, and the monthly review (Dec 2026, Ledger-Complete). Pure: no Firebase, no DOM.
// Tests: tests/allocation.test.mjs.
//
// A plan never moves money: every allocation here is a decision about future months. Deposits are real only once they're
// recorded (ledgerGoalMoves); linking an existing deposit to an allocation adds nothing.
//
// Firestore (new, additive):
//   ledgerPresets/{id}      { name, savingsPct, debtPct, owner: both | p1 | p2, by, created, updated }  spending = the rest
//   ledgerFavourites/{owner} { preset, by, updated }       owner = both | p1 | p2; each person sets only their own (and both)
//   ledgerAllocations/{id}  { source (a commitment id, or "custom"), owner, amountSen, from (pay month YYYY-MM), until?
//                             (pay month; = from for "this month only"), parts: [{ dest: goal:<id> | debt:<id> | spend,
//                             sen }], preset?, kind: ongoing | once, by, created, replaces? }
//   ledgerMonthReviews/{pay month} { month, status: open | done, carry: [{ dest, sen }], links: [move ids], by, at,
//                             completedAt?, reopenedAt?, log: [{ what, at, by }] }
import { monthOf, addMonths, monthsBetween, liveIn, paidKey, payOf } from "./moneyplan.js";
import { rm } from "./ledger.js";

// ---------- sen that always add up ----------
/** Splits `total` sen by weights with the largest-remainder rule; ties go to the earlier part, so the same inputs always
 *  give the same sen and the parts always add up to the total exactly. */
export function splitSen(total, weights) {
  const w = weights.map((x) => Math.max(0, Number(x) || 0)), sum = w.reduce((a, b) => a + b, 0);
  if (!sum || !Number.isInteger(total)) return w.map(() => 0);
  const raw = w.map((x) => (total * x) / sum), base = raw.map(Math.floor);
  let left = total - base.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) base[order[k].i]++;
  return base;
}

// ---------- instalments ----------
/** One instalment plan (a bill with a final payment month) in pay month m: how many are paid, which one is billed now,
 *  how many are still to come, what's left to pay, and from which month its amount is free. */
export function instalment(c, m, pay = 1, paid = {}) {
  if (!c.startMonth || !c.endMonth) return null;
  const total = monthsBetween(c.startMonth, c.endMonth) + 1;
  const idx = Math.max(0, Math.min(total, monthsBetween(c.startMonth, m.slice(0, 7)) + 1)); // the instalment number billed in month m (1-based)
  const live = liveIn(c, m, pay), paidNow = !!paid[paidKey(c.id, m)];
  const paidCount = Math.max(0, Math.min(total, idx - (live && !paidNow ? 1 : 0)));
  const billed = live && !paidNow ? 1 : 0, upcoming = Math.max(0, total - paidCount - billed);
  return { id: c.id, name: c.name, total, number: Math.min(idx, total), paidCount, billed, upcoming, amountSen: c.amountSen,
    leftSen: (billed + upcoming) * c.amountSen, billedSen: billed * c.amountSen, futureSen: upcoming * c.amountSen,
    finalMonth: c.endMonth, freeFrom: addMonths(c.endMonth, 1), done: !live && m.slice(0, 7) > c.endMonth, purchaseSen: c.totalSen ?? total * c.amountSen };
}
/** The next n months of instalment payments (calendar months), with what's due each month and what's freed by then. */
export function timeline(commitments, from, n = 12) {
  const plans = commitments.filter((c) => c.endMonth && c.startMonth);
  const months = [];
  for (let i = 0; i < n; i++) {
    const m = addMonths(from, i), due = plans.filter((c) => c.startMonth <= m && c.endMonth >= m);
    const ended = plans.filter((c) => c.endMonth < m && c.endMonth >= addMonths(from, -1));
    months.push({ month: m, dueSen: due.reduce((s, c) => s + c.amountSen, 0), plans: due.map((c) => ({ id: c.id, name: c.name, sen: c.amountSen, last: c.endMonth === m })),
      freedSen: ended.reduce((s, c) => s + c.amountSen, 0), freed: ended.map((c) => ({ id: c.id, name: c.name, sen: c.amountSen, from: addMonths(c.endMonth, 1) })) });
  }
  return months;
}
/** Bills whose final payment is this month or recently passed: their monthly amount is free to give somewhere. */
export function freedUp(commitments, m, { lookback = 3 } = {}) {
  return commitments.filter((c) => c.endMonth && c.endMonth >= addMonths(m, -lookback) && c.endMonth <= addMonths(m, 1))
    .map((c) => ({ source: c.id, name: c.name, amountSen: c.amountSen, from: addMonths(c.endMonth, 1), final: c.endMonth }));
}

// ---------- presets and favourites ----------
export const BUILT_IN = [
  { id: "balanced", name: "Balanced", savingsPct: 50, debtPct: 30 },
  { id: "savings", name: "Savings focused", savingsPct: 70, debtPct: 20 },
  { id: "debt", name: "Debt focused", savingsPct: 20, debtPct: 70 },
];
export const presetsAll = (saved = []) => [...BUILT_IN, ...saved.filter((p) => !p.removed)];
/** Checks a preset: whole %, savings + debt ≤ 100 (spending gets the rest). */
export function checkPreset(f) {
  const name = String(f.name || "").trim(), s = Number(f.savingsPct), d = Number(f.debtPct);
  if (!name) return { ok: false, error: "Give the preset a name." };
  if (!Number.isInteger(s) || !Number.isInteger(d) || s < 0 || d < 0) return { ok: false, error: "Use whole percentages, like 50." };
  if (s + d > 100) return { ok: false, error: "Savings and debt payments share 100%: together they can't be more." };
  return { ok: true, preset: { name, savingsPct: s, debtPct: d, owner: f.owner ?? "both" } };
}
/** A preset applied to an amount: { savingsSen, debtSen, spendSen } adding up exactly (splitSen). */
export function presetSplit(p, amountSen) {
  const [savingsSen, debtSen, spendSen] = splitSen(amountSen, [p.savingsPct, p.debtPct, 100 - p.savingsPct - p.debtPct]);
  return { savingsSen, debtSen, spendSen };
}
/** The favourite preset for an owner: theirs, else the household's, else Balanced. */
export function favouriteOf(owner, favourites = {}, saved = []) {
  const all = presetsAll(saved), find = (id) => all.find((p) => p.id === id);
  return find(favourites[owner]?.preset) ?? find(favourites.both?.preset) ?? BUILT_IN[0];
}
/** May this person change this favourite? Their own and the household's; never the other person's. */
export const canSetFavourite = (owner, me) => owner === "both" || owner === me;

// ---------- allocations ----------
/** Checks an allocation's parts against its amount (fixed sen; must add up exactly). */
export function checkAllocation(f) {
  if (!Number.isInteger(f.amountSen) || f.amountSen <= 0) return { ok: false, error: "Type the monthly amount, like 150.00." };
  if (!/^\d{4}-\d{2}$/.test(f.from || "")) return { ok: false, error: "Pick the month it starts." };
  const parts = (f.parts ?? []).filter((p) => p.sen > 0);
  if (parts.some((p) => !Number.isInteger(p.sen))) return { ok: false, error: "Amounts are in ringgit and sen, like 60.50." };
  const sum = parts.reduce((s, p) => s + p.sen, 0);
  if (sum !== f.amountSen) return { ok: false, error: sum > f.amountSen ? `That's ${rm(sum - f.amountSen)} more than ${rm(f.amountSen)}.` : `${rm(f.amountSen - sum)} isn't given anywhere yet.` };
  if (new Set(parts.map((p) => p.dest)).size !== parts.length) return { ok: false, error: "Each destination once, please." };
  const a = { source: f.source ?? "custom", owner: f.owner ?? "both", amountSen: f.amountSen, from: f.from, parts, kind: f.kind === "once" ? "once" : "ongoing" };
  if (a.kind === "once") a.until = f.from;
  if (f.preset) a.preset = f.preset;
  if (f.replaces) a.replaces = f.replaces;
  return { ok: true, allocation: a };
}
/** The allocation in force for a source and owner in pay month m: a "this month only" one for m wins, else the newest
 *  ongoing one that started by m (and wasn't replaced from an earlier month); null = none decided (the favourite is only
 *  a suggestion). */
export function inForce(allocs, source, owner, m) {
  const mine = allocs.filter((a) => !a.removed && a.source === source && (a.owner ?? "both") === owner && a.from <= m && (!a.until || a.until >= m));
  const once = mine.filter((a) => a.kind === "once" && a.from === m).sort((x, y) => (y.created ?? 0) - (x.created ?? 0))[0];
  if (once) return once;
  return mine.filter((a) => a.kind !== "once").sort((x, y) => y.from.localeCompare(x.from) || (y.created ?? 0) - (x.created ?? 0))[0] ?? null;
}
/** Every allocation in force in month m (one per source and owner), and its totals by kind of destination. */
export function monthAllocations(allocs, m, { owner = "all" } = {}) {
  const keys = [...new Set(allocs.filter((a) => !a.removed).map((a) => `${a.source}|${a.owner ?? "both"}`))];
  const list = keys.map((k) => { const [s, o] = k.split("|"); return inForce(allocs, s, o, m); }).filter(Boolean).filter((a) => owner === "all" || (a.owner ?? "both") === owner);
  const tot = { savingsSen: 0, debtSen: 0, spendSen: 0 };
  for (const a of list) for (const p of a.parts) tot[p.dest.startsWith("goal:") ? "savingsSen" : p.dest.startsWith("debt:") ? "debtSen" : "spendSen"] += p.sen;
  return { list, ...tot };
}
/** History: each month back from m with what was planned (inspectable after the fact; nothing is rewritten). */
export function allocationHistory(allocs, m, n = 6, opts = {}) {
  return Array.from({ length: n }, (_, i) => { const mm = addMonths(m, -i); return { month: mm, ...monthAllocations(allocs, mm, opts) }; });
}

// ---------- planned vs actual ----------
/** Deposits planned for goals in pay month m (spending parts never count towards a deposit target), against the deposits
 *  really recorded: a deposit counts for the allocation it's linked to (alloc), and any other deposit into that goal in the
 *  month counts too, once. → { targetSen, actualSen, remainingSen, rows: [{ goal, targetSen, actualSen, deposits }],
 *  unlinked: deposits in the month not counted towards any target } */
export function plannedVsActual({ allocs = [], moves = [], m, pay = 1, owner = "all", goals = [] }) {
  const { list } = monthAllocations(allocs, m, { owner });
  const range = (d) => monthOf(d, pay) === m;
  const deposits = moves.filter((x) => !x.undone && x.kind === "in" && range(x.date));
  const byGoal = {};
  for (const a of list) for (const p of a.parts) if (p.dest.startsWith("goal:")) { const g = p.dest.slice(5); (byGoal[g] ||= { targetSen: 0, allocs: [] }).targetSen += p.sen; byGoal[g].allocs.push(a.id); }
  const used = new Set();
  const rows = Object.entries(byGoal).map(([g, x]) => {
    const ds = deposits.filter((d) => d.goal === g && (!d.alloc || x.allocs.includes(d.alloc)));
    ds.forEach((d) => used.add(d.id));
    const actualSen = ds.reduce((s, d) => s + d.amountSen, 0);
    return { goal: g, name: goals.find((y) => y.id === g)?.name ?? "A goal", targetSen: x.targetSen, actualSen, remainingSen: Math.max(0, x.targetSen - actualSen), deposits: ds };
  });
  const targetSen = rows.reduce((s, r) => s + r.targetSen, 0), actualSen = rows.reduce((s, r) => s + Math.min(r.actualSen, r.targetSen), 0);
  return { targetSen, actualSen, remainingSen: Math.max(0, targetSen - actualSen), rows, unlinked: deposits.filter((d) => !used.has(d.id)) };
}

// ---------- the monthly review ----------
/** The month's review, worked out (nothing in it moves money): unresolved items, income against spending, bills, deposits,
 *  extra repayments, what's left over, and gaps the leftover could cover next month. v = planView() of that month. */
export function monthReview({ v, inbox = [], pva, extraRepaidSen = 0, depositsSen = 0 }) {
  const unresolved = inbox.filter((i) => i.status !== "resolved").length;
  const leftSen = v.incomeSen - v.committedSen - v.spentSen - depositsSen - extraRepaidSen;
  const gaps = (pva?.rows ?? []).filter((r) => r.remainingSen > 0).map((r) => ({ dest: `goal:${r.goal}`, name: r.name, sen: r.remainingSen }));
  return { month: v.month, label: v.label, unresolved, incomeSen: v.incomeSen, billsSen: v.committedSen, spentSen: v.spentSen, depositsSen, extraRepaidSen, leftSen, gaps,
    lines: [
      { label: "Income received", sen: v.incomeSen },
      { label: "Bills", sen: -v.committedSen },
      { label: "Spending", sen: -v.spentSen },
      { label: "Savings deposits", sen: -depositsSen },
      ...(extraRepaidSen ? [{ label: "Extra repayments", sen: -extraRepaidSen }] : []),
    ] };
}
/** Checks a carry-forward choice: never more than what's left over. */
export function checkCarry(carry, leftSen) {
  const sum = carry.reduce((s, c) => s + (c.sen || 0), 0);
  if (carry.some((c) => !Number.isInteger(c.sen) || c.sen < 0)) return { ok: false, error: "Amounts are in ringgit and sen, like 20.00." };
  if (sum > Math.max(0, leftSen)) return { ok: false, error: `Only ${rm(Math.max(0, leftSen))} is left over to carry forward.` };
  return { ok: true, sumSen: sum };
}
/** The allocations a finished review plans for the next month: one per carried part, with ids made from the month and
 *  destination, so finishing the review again (after reopening it) replaces them instead of adding more. */
export function carryAllocations(month, carry, { by, at }) {
  const next = addMonths(month, 1);
  return carry.filter((c) => c.sen > 0).map((c) => ({ id: `carry_${month}_${c.dest.replace(/[^a-z0-9]/gi, "-")}`, body: { source: `carry:${month}`, owner: "both", amountSen: c.sen, from: next, until: next, kind: "once", parts: [{ dest: c.dest, sen: c.sen }], by, created: at } }));
}
export const payMonthOf = (plan, day) => monthOf(day, payOf(plan));
