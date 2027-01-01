// Grow (the journal that was "Weight", decided 15 Dec 2026): health, habits and hobbies in one place, built around
// "What small step can I take today?". Pure rules only (no DOM, Firestore or localStorage), tested in tests/grow.test.mjs:
// which page a hash opens, which Grow tab that page belongs to, the weight trend on Health, the personal focus line
// and how a weight / note entry is merged into the day so nothing else on it (mood) is lost.
import { addDays, dayNum, parse } from "../core/util.js";

// The four tabs under Grow's header, in order. Each keeps the hash the app already used, so old links still work.
// Grow's own day page is labelled "My day" (decided 21 Dec 2026) so it isn't mixed up with the app-wide Today (#today);
// its id stays "today" and its address #grow.
export const GROW_TABS = [
  { id: "today", label: "My day", href: "#grow" },
  { id: "health", label: "Health", href: "#health" },
  { id: "habits", label: "Habits", href: "#habits" },
  { id: "pursuits", label: "Pursuits", href: "#activities" },
];
// Page (view id) → Grow tab. Running and the fitness detail are Health's; Crochet, Mastery and My list are Pursuits'.
const TAB_OF = { grow: "today", home: "health", baseline: "health", recap: "health", train: "health", fitness: "health", hbview: "habits", activities: "pursuits", crochet: "pursuits", mastery: "pursuits" };
export const growTab = (view) => TAB_OF[view] || null;

// Which page (view id) a hash opens. `home` = what an empty hash opens (the journal picked on the wheel).
export function viewOf(hash, home) {
  const h = hash || "";
  if (h === "#today") return "today"; // the app-wide Today (decision 02), not Grow's
  if (h === "#grow" || h === "#next") return "grow"; // #next = the home-screen shortcut "What's next?": My day's next move card (id "next")
  if (h === "#health") return "home";
  if (h === "#baseline") return "baseline"; // Health's Baseline page (exact: no sub-pages)
  if (h === "#recap") return "recap"; // Health's Fitness recap (exact)
  if (h === "#activities" || h === "#pursuits") return "activities";
  if (h === "#habits") return "hbview";
  if (/^#crochet(\/|$)/.test(h)) return "crochet";
  if (/^#mastery(\/|$)/.test(h)) return "mastery";
  if (/^#train(\/|$)/.test(h)) return "train";
  if (h.startsWith("#fitness")) return "fitness";
  if (/^#calendar(\/|$)/.test(h)) return "calendar";
  if (/^#mood(\/|$)/.test(h)) return "mood"; // its periods and days (logic/moodview.js)
  if (h === "#soon") return "soon";
  if (h === "#guide") return "guide";
  if (h.startsWith("#diary")) return "diary";
  if (h.startsWith("#stocky")) return "stocky";
  if (h.startsWith("#ledger")) return "ledger";
  if (["#meals", "#meals/pregnancy", "#meals/insights", "#meals/paste"].includes(h)) return "meals";
  if (h === "#mealsets") return "mealsets";
  return home;
}

// ---------- Health: the weight trend ----------
export const PERIODS = [7, 30, 90];
// A person's weigh-ins, oldest first: [{ date, weight }].
export const weighIns = (entries, pid) => entries
  .filter((e) => e.person === pid && typeof e.weight === "number")
  .map((e) => ({ date: e.date, weight: e.weight }))
  .sort((a, b) => a.date.localeCompare(b.date));

/** The latest weigh-in, the ones in the last `days` days (today included) and how much it changed over them.
 *  change = last − first weigh-in of the period (null with fewer than two); never interpolated. */
export function weightTrend(entries, pid, days, today) {
  const all = weighIns(entries, pid), from = addDays(today, 1 - days);
  const points = all.filter((p) => p.date >= from && p.date <= today);
  const latest = all.filter((p) => p.date <= today).at(-1) || null;
  const change = points.length > 1 ? Math.round((points.at(-1).weight - points[0].weight) * 10) / 10 : null;
  return { latest, points, change, from, ago: latest ? dayNum(today) - dayNum(latest.date) : null };
}

// The weight chart's side scale: whole-kg lines (every 2 kg past 6 kg), at least TREND_MIN_SPAN kg tall so a 0.5 kg
// wobble doesn't fill the chart like a big swing (it used to be scaled to the period's own min / max ±0.2 kg).
export const TREND_MIN_SPAN = 2;
export function trendScale(weights) {
  const top = Math.max(...weights), bot = Math.min(...weights);
  const span = Math.max(top - bot, TREND_MIN_SPAN), mid = (top + bot) / 2, step = span > 6 ? 2 : 1;
  const lo = Math.floor((mid - span / 2 - 0.3) / step) * step, hi = Math.ceil((mid + span / 2 + 0.3) / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(v);
  return { lo, hi, ticks: ticks.length > 4 ? ticks.filter((_, i) => i % 2 === 0 || i === ticks.length - 1) : ticks };
}

// How a change reads, plainly: "−0.8 kg in 30 days", "No change in 7 days".
export function changeText(change, days) {
  if (change == null) return "";
  if (change === 0) return `No change in ${days} days`;
  return `${change < 0 ? "−" : "+"}${Math.abs(change).toFixed(1)} kg in ${days} days`;
}

// ---------- Today ----------
export const greeting = (hour) => (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");

// The personal focus line under the next move ("I'm becoming a runner"): voluntary, one short line, easy to clear.
export const FOCUS_MAX = 80;
export const cleanFocus = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, FOCUS_MAX);

// ---------- Health: one entry a day ----------
// Fields the weight / note form owns. Everything else on the day (mood, moodAt, anything added later) is kept.
const FORM_FIELDS = ["person", "date", "weight", "minutes", "run", "body", "note", "created", "updated", "id"];
/** The day's entry after a save. `was` = the day as saved (or {}), `typed` = { weight?, run?, note? } from the form,
 *  `editing` = the form was opened on that entry (so a box left empty clears it); otherwise only what was typed
 *  fills in. Returns null when there's nothing to save. */
export function entryBody({ person, date, was = {}, typed = {}, editing = false, now }) {
  const keep = editing ? {} : was;
  const run = typed.run || keep.run;
  const weight = typed.weight ?? keep.weight;
  // Minutes come from the run; older entries without a run keep the minutes they had.
  const minutes = run ? Math.round(run.secs / 60) : was.run ? null : was.minutes;
  const note = typed.note || keep.note;
  const scan = typed.body || keep.body; // the smart scale's reading (logic/body.js); editing without one = taken off
  const body = {};
  for (const [k, v] of Object.entries(was)) if (!FORM_FIELDS.includes(k)) body[k] = v; // mood and friends stay
  Object.assign(body, { person, date });
  if (typeof weight === "number") body.weight = weight;
  if (typeof minutes === "number") body.minutes = minutes;
  if (run) body.run = run;
  if (scan) body.body = scan;
  if (typeof weight !== "number" && typeof minutes !== "number" && !run && !scan && !note) return null;
  if (note) body.note = note;
  body.created = was.created || now;
  body.updated = now;
  return body;
}

// Exercise minutes Monday to today (the same week as the person cards' "N of 150 exercise minutes this week").
export function minutesThisWeek(entries, pid, today) {
  const from = addDays(today, -((parse(today).getDay() + 6) % 7));
  return entries.filter((e) => e.person === pid && e.date >= from && e.date <= today && typeof e.minutes === "number").reduce((a, e) => a + e.minutes, 0);
}
