// Insights (decision 05, handoff docs/implementation-handoffs/05-insights): pure rules, no DOM / Firestore / storage.
// - Weekly Reflection: each Sunday edition covers the seven closed days Sunday–Saturday before it (13–19 Dec for Sunday
//   20 Dec), recomputed from the source records every time (no archive documents). One comparison only, sleep, through
//   Baseline's weekChange (4+ nights in each week); everything else is a count of what was logged. Missing days stay
//   unknown, never zero, and a week whose sources aren't confirmed (loading, failed, this phone's copy, a save on its
//   way) shows what it can and suppresses the comparison.
// - Before payday: unpaid bills from today to the day before the next payday, once each (a projection, never a write).
// - Contextual cards: one finding per surface, ranked the same everywhere, dismissed by one key across surfaces.
// - Sharing: one optional snapshot of selected totals (walks, meals) addressed to the other person, validated to an exact
//   shape. Never diary text, money, health readings, merchant names or source references.
import { addDays, parse, dayNum } from "../core/util.js";
import { weekChange, okDay } from "./baseline.js";
import { isSpend } from "./ledger.js";
import { live } from "./diary.js";
import { monthOf, monthRange, billsBetween, payOf } from "./moneyplan.js";
import { KINDS } from "./training.js";

export const CATEGORIES = ["sleep", "progress", "money", "food", "memory", "bills"];
export const CATEGORY_NAMES = { sleep: "Sleep", progress: "Exercise", money: "Spending", food: "Meals", memory: "Memories", bills: "Before payday" };
export const ARCHIVE_MAX = 8; // Sundays offered in the archive (within what's loaded)
export const MIN_NIGHTS = 4; // nights with sleep in each week before the averages are compared
export const IMPRESSION_DAYS = 3; // days a passive card may show for the same finding before it steps aside
export const KEEP_DAYS = 21; // dismissed / seen keys are kept this long after their period ends
export const SHARE_KEYS = ["walks", "meals"];
const LIMITS = { walks: { count: 100, minutes: 7 * 24 * 60 }, meals: { count: 200, loggedDays: 7 } };

const fin = (v) => typeof v === "number" && Number.isFinite(v);
const datesIn = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
const uniqById = (rows) => { const seen = new Set(); return rows.filter((r) => r && typeof r.id === "string" && r.id && !seen.has(r.id) && seen.add(r.id)); };

// ---------- the week ----------
/** The latest Sunday on or before `t` (local calendar; never fixed milliseconds, so daylight changes don't matter). */
export function latestSunday(t) {
  if (!okDay(t)) return null;
  return addDays(t, -parse(t).getDay());
}
export const isSunday = (d) => okDay(d) && parse(d).getDay() === 0;
/** The edition for Sunday `s`: the closed week before it and the week before that (for the one comparison). */
export function weekOf(s) {
  return { sunday: s, from: addDays(s, -7), to: addDays(s, -1), prior: { from: addDays(s, -14), to: addDays(s, -8) } };
}
/** Up to ARCHIVE_MAX Sundays, newest first, whose week is inside what's loaded (`loadedFrom` = the earliest date every
 *  source covers; null = no limit). Never a future week. */
export function editions(t, loadedFrom = null, n = ARCHIVE_MAX) {
  const s = latestSunday(t), out = [];
  if (!s) return out;
  for (let i = 0; i < n; i++) {
    const sun = addDays(s, -7 * i);
    if (loadedFrom && weekOf(sun).from < loadedFrom) break;
    out.push(sun);
  }
  return out;
}

// Source state → what a card can say. ready = the database's answer; cache = this phone's copy; pending = loading.
const STATUS = { failed: "unavailable", pending: "loading", loading: "loading" };
const base = (key, state) => ({ key, state, status: STATUS[state] || null, refs: [] });

/** Sleep: nights with a reading in the week, and the average against the week before when both have MIN_NIGHTS.
 *  health = { state, map: Map(date → { sleepMin }), pending: [dates with a save still on its way] }. */
export function sleepCard(health, w) {
  const c = base("sleep", health?.state);
  if (c.status) return c;
  const map = health.map instanceof Map ? health.map : new Map();
  const val = (d) => { const v = map.get(d)?.sleepMin; return fin(v) && v >= 0 && v <= 24 * 60 ? v : null; };
  const win = (from, to) => {
    const dates = datesIn(from, to), have = dates.filter((d) => val(d) != null);
    const total = have.reduce((a, d) => a + val(d), 0);
    return { from, to, count: have.length, missingDates: dates.filter((d) => val(d) == null), total, value: have.length ? Math.round(total / have.length) : null, unit: "min" };
  };
  c.current = win(w.from, w.to);
  c.prior = win(w.prior.from, w.prior.to);
  c.refs = datesIn(w.from, w.to).filter((d) => val(d) != null).map((d) => ({ kind: "health", id: d, date: d, minutes: val(d) }));
  c.status = c.current.count ? "ok" : "empty";
  const pend = (health.pending || []).some((d) => d >= w.prior.from && d <= w.to);
  const clean = new Map([...map.keys()].filter((d) => val(d) != null).map((d) => [d, { sleepMin: val(d) }]));
  const cmp = weekChange(clean, w.to, "sleepMin", { min: MIN_NIGHTS });
  c.why = health.state === "cache" ? "offline" : pend ? "saving" : !cmp.eligible ? "sparse" : null;
  if (!c.why) c.delta = Math.round(cmp.change);
  return c;
}

/** Exercise: workouts (and weight-form runs) that move: run, run-walk, walk. Cross-training, strength and anything
 *  unknown are left out rather than guessed. workouts = { state, list } for the person (withEntryRuns already applied). */
export function progressCard(workouts, self, w) {
  const c = base("progress", workouts?.state);
  if (c.status) return c;
  const rows = uniqById((workouts.list || []).filter((x) => x?.person === self && okDay(x.date) && x.date >= w.from && x.date <= w.to
    && KINDS[x.kind]?.moves && (x.secs == null || (fin(x.secs) && x.secs >= 0))));
  const minutes = Math.round(rows.reduce((a, x) => a + (fin(x.secs) ? x.secs : 0), 0) / 60);
  const kinds = {};
  rows.forEach((x) => { kinds[x.kind] = (kinds[x.kind] || 0) + 1; });
  c.current = { from: w.from, to: w.to, count: rows.length, value: minutes, unit: "min", kinds };
  c.refs = rows.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map((x) => ({ kind: "workout", id: x.id, date: x.date, what: x.kind, minutes: fin(x.secs) ? Math.round(x.secs / 60) : null }));
  c.status = rows.length ? "ok" : "empty";
  if (workouts.state === "cache") c.why = "offline";
  return c;
}

/** Spending: the person's own spending (refunds lower it; card payments and rebate credits aren't spending), net, in
 *  whole sen. ledger = { state, txns }. */
export function moneyCard(ledger, self, w) {
  const c = base("money", ledger?.state);
  if (c.status) return c;
  const rows = uniqById((ledger.txns || []).filter((t) => t?.spentBy === self && okDay(t.date) && t.date >= w.from && t.date <= w.to
    && isSpend(t) && Number.isInteger(t.amountSen)));
  c.current = { from: w.from, to: w.to, count: rows.length, value: rows.reduce((a, t) => a + t.amountSen, 0), unit: "sen", refunds: rows.filter((t) => t.amountSen < 0).length };
  c.refs = rows.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map((t) => ({ kind: "spend", id: t.id, date: t.date, amountSen: t.amountSen }));
  c.status = rows.length ? "ok" : "empty";
  if (ledger.state === "cache") c.why = "offline";
  return c;
}

/** Meals: logged plates and the days they're on (a count of logs, not of everything eaten). meals = { state, list }. */
export function foodCard(meals, self, w) {
  const c = base("food", meals?.state);
  if (c.status) return c;
  const rows = uniqById((meals.list || []).filter((m) => m?.person === self && okDay(m.date) && m.date >= w.from && m.date <= w.to));
  const days = new Set(rows.map((m) => m.date));
  c.current = { from: w.from, to: w.to, count: rows.length, loggedDays: days.size, value: rows.length, unit: "meals", missingDates: datesIn(w.from, w.to).filter((d) => !days.has(d)) };
  c.refs = rows.sort((a, b) => a.date.localeCompare(b.date) || (a.at || 0) - (b.at || 0)).map((m) => ({ kind: "meal", id: m.id, date: m.date, slot: m.slot || "" }));
  c.status = rows.length ? "ok" : "empty";
  if (meals.state === "cache") c.why = "offline";
  return c;
}

/** Memories: the person's own live Dearly entries in the week, counted only (no titles or text). diary = { state, list }. */
export function memoryCard(diary, self, w) {
  const c = base("memory", diary?.state);
  if (c.status) return c;
  const rows = uniqById(live(diary.list || []).filter((e) => e?.person === self && okDay(e.date) && e.date >= w.from && e.date <= w.to));
  c.current = { from: w.from, to: w.to, count: rows.length, value: rows.length, unit: "entries" };
  c.refs = rows.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map((e) => ({ kind: "diary", id: e.id, date: e.date }));
  c.status = rows.length ? "ok" : "empty";
  return c;
}

/** One edition for the signed-in person. `sources` = { health, workouts, ledger, meals, diary } (each with its state).
 *  Null when there's nobody, the date is wrong or the week hasn't closed yet. */
export function buildWeek({ self, sunday, today, sources = {} }) {
  if (!self || !isSunday(sunday) || !okDay(today) || sunday > today) return null;
  const w = weekOf(sunday);
  return {
    ...w, latest: sunday === latestSunday(today),
    cards: {
      sleep: sleepCard(sources.health, w),
      progress: progressCard(sources.workouts, self, w),
      money: moneyCard(sources.ledger, self, w),
      food: foodCard(sources.meals, self, w),
      memory: memoryCard(sources.diary, self, w),
    },
  };
}

// ---------- before payday ----------
/** Unpaid bills from `today` to the day before the next payday, once each by bill and due date (the Calendar shows the
 *  same occurrences; nothing is added twice). Only with a payday set in the plan (not the app's fallback) and every read
 *  confirmed. Overdue bills are Today's and Ledger's business, not this projection. `paid` = confirmed ticks only. */
export function beforePayday({ state, plan, commitments = [], paid = {}, today }) {
  if (state === "failed") return { status: "unavailable" };
  if (state !== "ready" || !okDay(today)) return { status: "loading" };
  if (!plan || plan.payDay == null || payOf(plan) !== Number(plan.payDay)) return { status: "nocycle" };
  const pay = payOf(plan), to = monthRange(monthOf(today, pay), pay).to, seen = new Set();
  const rows = billsBetween(commitments, paid, today, to, pay)
    .filter((r) => !r.paid && r.due >= today && r.due <= to && Number.isInteger(r.amountSen) && r.amountSen > 0)
    .filter((r) => { const k = `${r.c.id}|${r.due}`; return !seen.has(k) && seen.add(k); })
    .map((r) => ({ id: r.c.id, name: r.c.name, due: r.due, amountSen: r.amountSen, key: r.key }));
  return { status: rows.length ? "ok" : "empty", from: today, to, payday: addDays(to, 1), totalSen: rows.reduce((a, r) => a + r.amountSen, 0), rows };
}

// ---------- contextual cards ----------
export const contextKey = (self, category, periodEnd) => `${self}|${category}|${periodEnd}`;
const endOf = (key) => String(key).split("|")[2] || "";
const SURFACES = { today: ["bills", "sleep"], grow: ["sleep"], ledger: ["bills"] };

/** The findings a contextual card may show: unpaid bills before payday, and a supported sleep change. */
export function contextFindings({ self, week, payday }) {
  const out = [];
  if (!self) return out;
  if (payday?.status === "ok") out.push({ key: contextKey(self, "bills", payday.to), category: "bills", due: payday.rows[0].due,
    version: `${payday.totalSen}:${payday.rows.map((r) => r.key).join(",")}`, payday });
  const s = week?.latest ? week.cards.sleep : null;
  if (s && fin(s.delta) && s.delta !== 0) out.push({ key: contextKey(self, "sleep", week.to), category: "sleep", version: String(s.delta), week, sleep: s });
  return out;
}
/** At most one, the same whichever order the findings come in: nearest bill first, then sleep, then the key. Muted
 *  categories, dismissed keys and passive cards already seen IMPRESSION_DAYS days are left out. */
export function rankContext(findings, { surface = "today", muted = [], dismissed = {}, seen = {}, quiet = false } = {}) {
  const allowed = SURFACES[surface] || [];
  const ok = (findings || []).filter((f) => allowed.includes(f.category) && !muted.includes(f.category) && !dismissed[f.key]
    && !(quiet && (seen[f.key]?.v === f.version) && (seen[f.key]?.days?.length || 0) >= IMPRESSION_DAYS));
  const order = (f) => (f.category === "bills" ? 0 : 1);
  ok.sort((a, b) => order(a) - order(b) || (a.due || "").localeCompare(b.due || "") || a.key.localeCompare(b.key));
  return ok[0] || null;
}
/** Notes that a passive card was visible today (a new version starts counting again). */
export function noteSeen(seen, f, day) {
  const cur = seen?.[f.key];
  const days = cur?.v === f.version ? cur.days || [] : [];
  return { ...seen, [f.key]: { v: f.version, days: days.includes(day) ? days : [...days, day].slice(-IMPRESSION_DAYS) } };
}
/** Drops keys whose period ended more than KEEP_DAYS before `today` (bounded storage). */
export function pruneKeys(map, today) {
  const out = {};
  for (const [k, v] of Object.entries(map && typeof map === "object" ? map : {})) {
    const end = endOf(k);
    if (okDay(end) && dayNum(today) - dayNum(end) <= KEEP_DAYS) out[k] = v;
  }
  return out;
}

// ---------- sharing ----------
const intIn = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
/** What can be offered for sharing from an edition: only the latest week, only confirmed (not cached) totals. */
export function shareChoices(week) {
  if (!week?.latest) return {};
  const p = week.cards.progress, f = week.cards.food, out = {};
  if (p.state === "ready" && (p.status === "ok" || p.status === "empty")) out.walks = { count: p.current.count, minutes: p.current.value };
  if (f.state === "ready" && (f.status === "ok" || f.status === "empty")) out.meals = { count: f.current.count, loggedDays: f.current.loggedDays };
  return out;
}
/** The snapshot to save, or { error }: none (nothing picked), recipient (not the other person in this household),
 *  stale (a picked total isn't available now). */
export function buildShare({ self, recipient, household = [], week, picks = [] }) {
  const sel = SHARE_KEYS.filter((k) => picks.includes(k));
  if (!sel.length) return { error: "none" };
  if (!self || !recipient || recipient === self || !household.includes(recipient) || !household.includes(self)) return { error: "recipient" };
  const choices = shareChoices(week);
  if (sel.some((k) => !choices[k])) return { error: "stale" };
  const out = { recipient, sunday: week.sunday };
  sel.forEach((k) => { out[k] = { ...choices[k] }; });
  return cleanShare(out, { owner: self, household }) ? out : { error: "stale" };
}
/** A stored share, checked to its exact shape, or null. `at` (ms) is allowed; nothing else. */
export function cleanShare(raw, { owner, household = [] } = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const allowed = ["recipient", "sunday", "at", ...SHARE_KEYS];
  if (Object.keys(raw).some((k) => !allowed.includes(k))) return null;
  if (typeof raw.recipient !== "string" || raw.recipient === owner || !household.includes(raw.recipient)) return null;
  if (!isSunday(raw.sunday) || (raw.at != null && !fin(raw.at))) return null;
  const out = { recipient: raw.recipient, sunday: raw.sunday };
  if (raw.at != null) out.at = raw.at;
  for (const k of SHARE_KEYS) {
    if (raw[k] == null) continue;
    const v = raw[k], lim = LIMITS[k];
    if (typeof v !== "object" || Array.isArray(v) || Object.keys(v).length !== Object.keys(lim).length) return null;
    for (const [f, max] of Object.entries(lim)) if (!intIn(v[f], max)) return null;
    out[k] = Object.fromEntries(Object.keys(lim).map((f) => [f, v[f]]));
  }
  return SHARE_KEYS.some((k) => out[k]) ? out : null;
}
/** Two shares say the same (ignoring `at`). */
const canon = (v) => (v && typeof v === "object" ? `{${Object.keys(v).filter((k) => k !== "at").sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v ?? null));
export const sameShare = (a, b) => canon(a || null) === canon(b || null); // key order doesn't matter (the database may reorder)
/** prefs/{person}.insights read back: muted categories (missing = all on) and the share (missing = nothing shared). */
export function cleanInsights(raw, { owner, household = [] } = {}) {
  const muted = Array.isArray(raw?.muted) ? CATEGORIES.filter((c) => raw.muted.includes(c)) : [];
  return { muted, share: cleanShare(raw?.share, { owner, household }) };
}
/** The whole insights field to write: the saved one with only `muted` or `share` changed (null share = stop sharing). */
export function insightsPatch(saved, change = {}) {
  const cur = { muted: Array.isArray(saved?.muted) ? CATEGORIES.filter((c) => saved.muted.includes(c)) : [], share: saved?.share ?? null };
  if ("muted" in change) cur.muted = CATEGORIES.filter((c) => (change.muted || []).includes(c));
  if ("share" in change) cur.share = change.share ?? null;
  return cur;
}

// ---------- backup ----------
/** A prefs doc as it goes into a backup file: never a share (consent isn't restored from a file). */
export function withoutShare(body) {
  if (!body?.insights || typeof body.insights !== "object") return body;
  const { share, ...rest } = body.insights;
  return { ...body, insights: rest };
}
/** A prefs doc restored from a file keeps this account's current share (or none), whatever the file says. */
export function keepShare(body, existing) {
  const clean = withoutShare(body);
  const cur = existing?.insights?.share;
  if (!clean?.insights && cur == null) return clean;
  return { ...clean, insights: { ...(clean.insights || {}), share: cur ?? null } };
}
