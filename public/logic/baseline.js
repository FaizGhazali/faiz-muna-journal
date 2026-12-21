// Baseline (Grow → Health → Baseline, built 16 Dec 2026 from the Baseline plan): a description of a person's changing
// body, diet, activity and recovery, worked out from what the journal already holds plus one sparse daily document for
// the facts nothing else records. Pure: no DOM, Firestore, clock or localStorage; "today" and every source are passed in.
// Tests: tests/baseline.test.mjs. Nothing calculated here is ever saved.
//
// Canonical observations (each existing journal stays the only writer of what it already captures):
//   weight          entries/{person}_{date}.weight (kg)
//   body comp.      entries/{person}_{date}.body (a smart scale's reading, logic/body.js: fat, muscle, water, BMR…)
//   intake, macros  meals/{id}.items[] kcal / protein / carb / fat, as saved (never repriced from foods)
//   running, minutes workouts + unmatched entries.run, joined once by withEntryRuns() (logic/training.js)
//   total burn      burns/{person}_{date}.kcal (a typed watch reading: still an estimate)
//   the rest        healthDays/{person}_{date} → { person, date, updated, created?, waistCm?, waterMl?, hunger?, steps?,
//                   activeKcal?, sleepMin? (assigned to the wake date), restingBpm?, sleepQuality?, energy?, restDay?, foodCheck? }
//   first week      prefs/{person}.baselineSince (a local date, saved once)
import { addDays, dayNum, parse } from "../core/util.js";
import { dayTotal, bmr, ACTIVITY } from "./meals.js";
import { KINDS, dayTotals } from "./training.js";
import { ageOn } from "./runweight.js";
import { cleanBody, latestOf, freshLean, katch, LEAN_FRESH_DAYS } from "./body.js";

// ---------- the sparse daily document ----------
// One spec drives the form, this file's checks and (by hand, kept in step) firestore.rules. `whole` = integers only,
// `min` is inclusive unless `above` (strictly greater than).
export const HEALTH_FIELDS = {
  sleepMin: { label: "Sleep", unit: "min", whole: true, min: 0, max: 1440, kind: "self-report" },
  sleepQuality: { label: "Sleep quality", unit: "1–5", whole: true, min: 1, max: 5, kind: "self-report" },
  energy: { label: "Energy", unit: "1–5", whole: true, min: 1, max: 5, kind: "self-report" },
  hunger: { label: "Hunger", unit: "1–5", whole: true, min: 1, max: 5, kind: "self-report" },
  waterMl: { label: "Water", unit: "mL", whole: true, min: 0, max: 20000, kind: "self-report" },
  restingBpm: { label: "Resting pulse", unit: "bpm", whole: true, above: 0, max: 250, kind: "measurement" },
  waistCm: { label: "Waist", unit: "cm", whole: false, above: 0, max: 300, kind: "measurement" },
  steps: { label: "Steps", unit: "steps", whole: true, min: 0, max: 200000, kind: "device estimate" },
  activeKcal: { label: "Active calories", unit: "kcal", whole: true, min: 0, max: 10000, kind: "device estimate" },
};
export const METRIC_KEYS = Object.keys(HEALTH_FIELDS);
export const FLAG_KEYS = ["restDay", "foodCheck"];
export const HEALTH_KEYS = ["person", "date", "updated", "created", ...METRIC_KEYS, ...FLAG_KEYS];
export const FOOD_CHECK_MAX = 1000;
export const LOOKBACK_DAYS = 380; // the same window Meals loads; one listener, one lower bound
export const SCALE_WORDS = {
  sleepQuality: ["Awful", "Poor", "Okay", "Good", "Great"],
  energy: ["Exhausted", "Low", "Okay", "Good", "Energetic"],
  hunger: ["Not hungry", "A little", "Moderate", "Hungry", "Very hungry"],
};
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
// A real local calendar day ("2026-02-30" isn't).
export const okDay = (s) => typeof s === "string" && DAY_RE.test(s) && (() => { const d = parse(s); return !Number.isNaN(d.getTime()) && `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` === s; })();
const fin = (v) => typeof v === "number" && Number.isFinite(v);

// One field's value, or why it's refused. `v` is a number, null (clear) or undefined (not given).
export function checkField(key, v) {
  const f = HEALTH_FIELDS[key];
  if (!f) return "unknown";
  if (v == null) return null;
  if (!fin(v)) return `${f.label} must be a number.`;
  if (f.whole && !Number.isInteger(v)) return `${f.label} is a whole number.`;
  if (f.above != null ? v <= f.above : v < f.min) return f.above != null ? `${f.label} must be more than ${f.above}.` : `${f.label} can't be under ${f.min}.`;
  if (v > f.max) return `${f.label} goes up to ${f.max.toLocaleString()} ${f.unit}.`;
  return null;
}
// What a form box holds → a number, null (empty = unknown) or NaN (not a number). Never "" → 0.
export function readBox(key, text) {
  const s = String(text ?? "").trim();
  if (s === "") return null;
  const n = Number(s.replace(/,/g, ""));
  if (!Number.isFinite(n)) return NaN;
  return HEALTH_FIELDS[key]?.whole ? n : Math.round(n * 10) / 10;
}
// Hours + minutes asleep → whole minutes (null when both are empty).
export function sleepFrom(h, m) {
  const hs = String(h ?? "").trim(), ms = String(m ?? "").trim();
  if (hs === "" && ms === "") return null;
  const H = hs === "" ? 0 : Number(hs), M = ms === "" ? 0 : Number(ms);
  if (!Number.isFinite(H) || !Number.isFinite(M) || H < 0 || M < 0 || M >= 60) return NaN;
  return Math.round(H * 60 + M);
}
export const sleepText = (min) => (min == null ? "" : `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, "0")} min`.replace(/ h 00 min$/, " h"));

/** The touched fields of a check-in: `saved` = the day's doc ({} when none), `draft` = { field: number|null } from the
 *  form for the fields shown. Returns { changes, clears, errors }: only values that differ from the saved copy,
 *  null for a confirmed value the person emptied (an explicit clear), nothing for untouched or still-empty fields. */
export function healthPatch(saved = {}, draft = {}) {
  const changes = {}, clears = [], errors = {};
  for (const [k, v] of Object.entries(draft)) {
    if (k === "restDay") {
      const was = saved.restDay === true, now = v === true;
      if (was !== now) { changes.restDay = now ? true : null; if (!now) clears.push(k); }
      continue;
    }
    if (k === "foodCheck") {
      if ((saved.foodCheck ?? null) !== (v ?? null)) { changes.foodCheck = v ?? null; if (v == null) clears.push(k); }
      continue;
    }
    if (!HEALTH_FIELDS[k]) continue;
    if (Number.isNaN(v)) { errors[k] = `${HEALTH_FIELDS[k].label} must be a number.`; continue; }
    const err = checkField(k, v);
    if (err) { errors[k] = err; continue; }
    const was = fin(saved[k]) ? saved[k] : null;
    if (was === v) continue;
    if (v == null) { if (was != null) { changes[k] = null; clears.push(k); } continue; }
    changes[k] = v;
  }
  if (typeof changes.foodCheck === "string" && changes.foodCheck.length > FOOD_CHECK_MAX) errors.foodCheck = "Too many meals to confirm in one day.";
  return { changes, clears, errors };
}
// True when a saved day holds no usable fact (identity-only or all-null): it never counts.
export const emptyHealth = (d) => !d || (METRIC_KEYS.every((k) => !fin(d[k])) && d.restDay !== true && !d.foodCheck);

/** A whole healthDays doc as a backup holds it: { id, body } → a cleaned body, or null when it can't be loaded
 *  (bad id, person or date, an unknown field, or a value outside its range). Same rules as firestore.rules. */
export function cleanHealthDay(id, body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (!["p1", "p2"].includes(body.person) || !okDay(body.date) || id !== `${body.person}_${body.date}`) return null;
  if (Object.keys(body).some((k) => !HEALTH_KEYS.includes(k))) return null;
  if (!Number.isInteger(body.updated)) return null;
  if (body.created != null && !Number.isInteger(body.created)) return null;
  for (const k of METRIC_KEYS) if (body[k] !== undefined && checkField(k, body[k])) return null;
  if (body.restDay != null && body.restDay !== true) return null;
  if (body.foodCheck != null && !(typeof body.foodCheck === "string" && body.foodCheck.length <= FOOD_CHECK_MAX)) return null;
  return { ...body };
}

// ---------- the first-week anchor ----------
// The date to save on "Start my first week" (or a first supplemental save): today, unless an earlier start is
// already known, which is never replaced. null = nothing to write.
export function startDate(known, today) {
  if (okDay(known) && known <= today) return null;
  return today;
}
// A backup of prefs that predates baselineSince never wipes the start date this account already has.
export function restorePrefs(body, existing) {
  if (body && typeof body === "object" && body.baselineSince === undefined && okDay(existing?.baselineSince)) return { ...body, baselineSince: existing.baselineSince };
  return body;
}

// ---------- "All meals logged" ----------
// The day's meals as one bounded string: sorted "id:stamp" (updated, else at). Any new, changed or deleted meal changes it,
// so a saved confirmation goes stale by itself. Over the cap it becomes a short hash of the same list.
export function foodSignature(dayMeals) {
  const list = (dayMeals || []).map((m) => `${m.id}:${m.updated || m.at || 0}`).sort().join(",");
  if (list.length <= FOOD_CHECK_MAX) return list;
  let h = 0x811c9dc5;
  for (let i = 0; i < list.length; i++) { h ^= list.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `#${dayMeals.length}:${h.toString(36)}`;
}

// ---------- one day, every source ----------
const NUTRIENTS = ["kcal", "protein", "carb", "fat"];
const workoutCapture = (w) => (w.via === "fit" ? "watch file" : w.source === "coros" ? "reviewed screenshot" : w.source === "typed" ? "manual" : w.source === "entry" ? "reviewed screenshot" : "legacy unknown");

// A day's food: what was logged, whether it's quantified, and whether the person confirmed it's everything.
function foodOf(dayMeals, check) {
  if (!dayMeals.length) return null;
  const items = dayMeals.flatMap((m) => m.items || []);
  const unweighed = dayMeals.some((m) => !(m.items || []).length || (m.items || []).some((it) => !(it.g > 0)));
  const quantified = items.some((it) => fin(it.kcal));
  const t = dayTotal(dayMeals);
  const uncertain = {};
  for (const n of NUTRIENTS) uncertain[n] = items.some((it) => !fin(it[n]));
  // Older food entry filled missing macros with 0: kcal with no protein, carb or fat at all can't be a real zero.
  if (items.some((it) => it.kcal > 0 && !(it.protein > 0) && !(it.carb > 0) && !(it.fat > 0))) ["protein", "carb", "fat"].forEach((n) => { uncertain[n] = true; });
  const sig = foodSignature(dayMeals), stale = !!check && check !== sig;
  return { meals: dayMeals.length, items: items.length, ...t, quantified, unweighed, uncertain, confirmed: !!check && !stale && quantified && !unweighed, stale };
}
// A day's movement from the joined workouts (withEntryRuns, once) plus that day's entry for legacy minutes.
function moveOf(joined, entry, rest) {
  const day = joined;
  const t = dayTotals(day, day[0]?.date ?? "");
  let timedSecs = 0, untimed = 0, runs = 0, runsNoKm = 0, runKm = 0, runSecs = 0, longestRun = 0;
  const capture = new Set();
  for (const w of day) {
    capture.add(workoutCapture(w));
    if (w.secs > 0) timedSecs += w.secs; else untimed++;
    if (KINDS[w.kind]?.running) {
      runs++;
      if (w.km > 0) { runKm += w.km; longestRun = Math.max(longestRun, w.km); } else runsNoKm++;
      if (w.secs > 0) runSecs += w.secs;
    }
  }
  let legacyMin = null, overlap = false;
  if (entry && entry.run && !(entry.run.km > 0)) { // a time-only run from the weight form: withEntryRuns leaves it out
    if (day.length) overlap = true;
    else { runs++; runsNoKm++; if (entry.run.secs > 0) { timedSecs += entry.run.secs; runSecs += entry.run.secs; } else untimed++; capture.add("reviewed screenshot"); }
  } else if (entry && !entry.run && fin(entry.minutes) && entry.minutes >= 0) {
    if (day.length) overlap = true; // older typed minutes on a day that also has sessions: prefer the sessions
    else { legacyMin = entry.minutes; capture.add("legacy unknown"); }
  }
  const sessions = day.length + (entry?.run && !(entry.run.km > 0) && !day.length ? 1 : 0);
  const restOk = rest && !sessions && legacyMin == null;
  if (!sessions && legacyMin == null && !restOk) return rest ? { superseded: false, known: false } : null;
  const secs = timedSecs + (legacyMin || 0) * 60;
  return {
    sessions, runs, runsNoKm, runKm: Math.round(runKm * 100) / 100, runSecs, longestRun, timedSecs, untimed, legacyMin, overlap,
    rest: restOk, staleRest: !!rest && !restOk, secs, partial: untimed > 0, known: true, walkKm: t.walkKm, capture: [...capture],
  };
}

/** Every day with something on it for one person: Map date → day. Sources are the raw arrays the app keeps live;
 *  `joined` = withEntryRuns(workouts, entries, person) (called once by the caller). Other people's records are ignored. */
export function buildDays({ person, entries = [], joined = [], meals = [], burns = [], health = [] }) {
  const days = new Map();
  const at = (date) => days.get(date) || days.set(date, { date }).get(date);
  const byDate = (list) => { const m = new Map(); for (const x of list) { if (x.person !== person || !okDay(x.date)) continue; (m.get(x.date) || m.set(x.date, []).get(x.date)).push(x); } return m; };
  const E = new Map(entries.filter((e) => e.person === person && okDay(e.date)).map((e) => [e.date, e]));
  const H = new Map(health.filter((h) => h.person === person && okDay(h.date) && !emptyHealth(h)).map((h) => [h.date, h]));
  const W = byDate(joined), M = byDate(meals), B = byDate(burns);
  const dates = new Set([...E.keys(), ...H.keys(), ...W.keys(), ...M.keys(), ...B.keys()]);
  for (const date of dates) {
    const d = at(date), e = E.get(date), h = H.get(date) || {};
    d.weight = fin(e?.weight) && e.weight >= 30 && e.weight <= 250 ? e.weight : null;
    d.body = cleanBody(e?.body); // the scale's reading that day, or null
    for (const k of METRIC_KEYS) d[k] = fin(h[k]) && !checkField(k, h[k]) ? h[k] : null;
    const burn = (B.get(date) || [])[0];
    d.burnKcal = fin(burn?.kcal) && burn.kcal > 0 ? burn.kcal : null;
    d.food = foodOf(M.get(date) || [], h.foodCheck || null);
    d.move = moveOf(W.get(date) || [], e, h.restDay === true);
    d.healthUpdated = h.updated || null;
    // An actual health record: notes, mood, plans and estimates never count; a partial meal does.
    d.observed = d.weight != null || !!d.body || METRIC_KEYS.some((k) => d[k] != null) || d.burnKcal != null || !!d.food || !!d.move?.known;
    if (!d.observed) days.delete(date);
  }
  return days;
}

// ---------- lifecycle ----------
export const WEEK = 7;
/** Where a person is, as of `today`: before a start, in the first week (day 1–7) or rolling. `closed` = closed days
 *  since the start (yesterday back to the start). `window` = the default period for results, ending yesterday. */
export function lifecycle(since, today) {
  const yesterday = addDays(today, -1);
  if (!okDay(since) || since > today) return { stage: "before", since: null, window: { days: WEEK, from: addDays(yesterday, 1 - WEEK), to: yesterday, label: "Recent records" } };
  const day = dayNum(today) - dayNum(since) + 1, closed = day - 1;
  if (day <= WEEK) {
    return { stage: "week1", since, day, closed, preliminary: day === WEEK,
      window: closed ? { days: closed, from: since, to: yesterday, label: day === WEEK ? "First week, preliminary" : "First week so far" } : null };
  }
  const days = closed >= 28 ? 28 : closed >= 14 ? 14 : 7;
  return { stage: "rolling", since, day, closed, window: { days, from: addDays(yesterday, 1 - days), to: yesterday, label: { 7: "First week", 14: "Two weeks", 28: "Four weeks" }[days] } };
}

/** The first-week strip: seven slots from the start, each { date, state: recorded | partial | missing | today | upcoming },
 *  plus the count of distinct dates with records (today included) and counts per kind. */
export function weekStrip(days, since, today) {
  const slots = [];
  const count = { days: 0, weight: 0, meals: 0, movement: 0, sleep: 0 };
  for (let i = 0; i < WEEK; i++) {
    const date = addDays(since, i), d = days.get(date);
    let state = date > today ? "upcoming" : date === today ? "today" : !d ? "missing" : partialOnly(d) ? "partial" : "recorded";
    if (date <= today && d) {
      count.days++;
      if (d.weight != null) count.weight++;
      if (d.food) count.meals++;
      if (d.move?.known) count.movement++;
      if (d.sleepMin != null) count.sleep++;
    }
    slots.push({ date, state, has: !!d });
  }
  return { slots, count };
}
// The only thing on the day is an unconfirmed meal log.
const partialOnly = (d) => d.weight == null && METRIC_KEYS.every((k) => d[k] == null) && d.burnKcal == null && !d.move?.known && d.food && !d.food.confirmed;

// What's missing on a day, in the order the page offers them.
export function missingOn(d) {
  if (!d) return ["anything"];
  const out = [];
  if (d.weight == null) out.push("weight");
  if (!d.food) out.push("meals");
  if (!d.move?.known) out.push("movement");
  if (d.sleepMin == null) out.push("sleep");
  return out;
}
/** One useful gap to act on in [from, to] (closed days): the earliest date with no records at all, else the latest
 *  date missing sleep, else the latest missing weight. null when nothing useful is missing. */
export function oneGap(days, from, to) {
  if (!from || !to || from > to) return null;
  const dates = [];
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
  const empty = dates.find((d) => !days.get(d));
  if (empty) return { date: empty, what: "anything" };
  for (const what of ["sleep", "weight"]) {
    const d = [...dates].reverse().find((x) => missingOn(days.get(x)).includes(what));
    if (d) return { date: d, what };
  }
  return null;
}

// ---------- coverage and quality ----------
export const QUALITY = { unavailable: "No readings", reading: "One reading", early: "Early readings", limited: "Limited",
  preliminary: "Preliminary", improving: "Improving", consistent: "Consistent coverage" };
const LADDER = ["limited", "preliminary", "improving", "consistent"];
const FULL = { 7: [5, "preliminary"], 14: [10, "improving"], 28: [20, "consistent"] };
/** How much there is behind a result, never how accurate it is: n observed of `eligible`; `complete` = a finished
 *  7 / 14 / 28-day window; `lower` = partial, ambiguous or stale evidence (one step down, with a reason). */
export function quality(n, eligible, { complete = true, lower = false } = {}) {
  if (!n) return "unavailable";
  if (n === 1) return "reading";
  if (!complete || !FULL[eligible]) return "early";
  if (n / eligible < 0.7) return "limited";
  const [need, q] = FULL[eligible];
  const got = n >= need ? q : "limited";
  return lower ? LADDER[Math.max(0, LADDER.indexOf(got) - 1)] : got;
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export function median(xs) {
  const s = xs.filter(fin).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const datesIn = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };

// One daily metric over a window: arithmetic mean (or median) over the days that have it, never over missing days.
function daily(days, dates, key, { unit, use = "mean", kind, round = r1, complete, lower, reasonWord }) {
  const obs = dates.map((d) => [d, days.get(d)?.[key]]).filter(([, v]) => fin(v));
  const vals = obs.map(([, v]) => v), n = vals.length, eligible = dates.length;
  const value = n ? round(use === "median" ? median(vals) : mean(vals)) : null;
  const missing = eligible - n;
  return {
    value, unit, n, eligible, coverage: `${n}/${eligible}`, quality: quality(n, eligible, { complete, lower }), lastDate: obs.at(-1)?.[0] || null,
    latest: obs.length ? obs.at(-1)[1] : null, method: use, kind: "summary", basis: kind, capture: n ? ["manual"] : [],
    reason: !n ? `No ${reasonWord} in these days` : missing ? `${missing} ${missing === 1 ? "date has" : "dates have"} no ${reasonWord}` : "",
  };
}
/** Latest seven closed days against the seven before, for one daily key: both blocks need at least `min` readings. */
export function weekChange(days, asOf, key, { use = "mean", min = 4 } = {}) {
  const block = (end) => datesIn(addDays(end, -6), end).map((d) => days.get(d)?.[key]).filter(fin);
  const a = block(asOf), b = block(addDays(asOf, -7));
  if (a.length < min || b.length < min) return { eligible: false, latest: a.length, previous: b.length };
  const f = use === "median" ? median : mean;
  return { eligible: true, latest: a.length, previous: b.length, change: r1(f(a) - f(b)), now: r1(f(a)), before: r1(f(b)) };
}

/** Resting and light-activity estimates for one period, or why there are none. `profile` = config/people row,
 *  `kg` = the period's mean weight, `asOf` = its last day, `pregnancy` = "loading" | "yes" | "no" from Meals,
 *  `current` = asOf is yesterday (a stored age may then stand in for a birth date, with a caveat). */
export const AGE_RANGE = [19, 78];
export const COMPOSITION_KEYS = ["fatPct", "fatKg", "skeletalKg", "leanKg", "visceral", "waterPct", "bmr"];
export { LEAN_FRESH_DAYS };
// `lean` = freshLean() from logic/body.js: with a smart-scale fat-free mass from the last LEAN_FRESH_DAYS days, resting
// burn is Katch–McArdle on that measured mass (it needs no height, age or sex); otherwise Mifflin–St Jeor as before.
export function energyEstimate({ profile, kg, asOf, pregnancy, current = true, lean = null }) {
  if (pregnancy === "loading") return { off: "loading", why: "Checking the pregnancy menu first." };
  if (pregnancy === "yes") return { off: "pregnancy", why: "Energy estimates pause while the pregnancy menu applies. Your logs stay here." };
  if (lean && fin(lean.kg)) {
    const resting = katch(lean.kg);
    return { resting, restingShown: Math.round(resting), daily: Math.round((resting * ACTIVITY) / 10) * 10, factor: ACTIVITY, kg, lean, caveat: "",
      method: "Katch–McArdle resting estimate from your scale's fat-free mass × the app's light-activity factor", kind: "formula estimate", formula: "katch",
      note: "Assumes light activity. Actual needs may differ on training days." };
  }
  if (!profile || !["Male", "Female"].includes(profile.sex)) return { off: "profile", why: "Add Male or Female in your profile for an estimate." };
  if (!(fin(profile.cm) && profile.cm >= 100 && profile.cm <= 250)) return { off: "profile", why: "Add your height for an estimate." };
  if (!(fin(kg) && kg >= 30 && kg <= 250)) return { off: "weight", why: "Needs at least one weigh-in in these days." };
  let age = ageOn(profile.born, asOf)?.years ?? null, caveat = "";
  if (age == null) {
    if (!current || !fin(profile.age)) return { off: "age", why: "Add your birth date for an estimate." };
    age = profile.age; caveat = "Uses the age in your profile, which may be out of date.";
  }
  if (age < AGE_RANGE[0] || age > AGE_RANGE[1]) return { off: "age", why: `The formula is for ages ${AGE_RANGE[0]} to ${AGE_RANGE[1]}.` };
  const resting = bmr({ ...profile, age }, kg);
  return {
    resting, restingShown: Math.round(resting), daily: Math.round((resting * ACTIVITY) / 10) * 10, factor: ACTIVITY, age, kg, caveat,
    method: "Mifflin–St Jeor resting estimate × the app's light-activity factor", kind: "formula estimate", formula: "mifflin",
    note: "Assumes light activity. Actual needs may differ on training days.",
  };
}

/** The whole Baseline for one person and period. `asOf` = the inclusive last closed day, `days` = 7 / 14 / 28 (or the
 *  first week's closed days), `today` = the live day, `since` = prefs.baselineSince (undefined while loading, null when
 *  absent), `loadedFrom` = the earliest date every source has loaded, `availability` = per-source state. */
export function readBaselineFrom({ dayMap, person, asOf, days, today, since, profile, pregnancy = "no", loadedFrom = null, availability = {} }) {
  const from = addDays(asOf, 1 - days), dates = datesIn(from, asOf);
  const life = lifecycle(since, today);
  const complete = !!FULL[days] && asOf < today;
  const inRange = (d) => !loadedFrom || d >= loadedFrom;
  const unloaded = dates.filter((d) => !inRange(d));
  const opt = (extra) => ({ complete, ...extra });
  const D = (d) => dayMap.get(d);

  const weight = daily(dayMap, dates, "weight", opt({ unit: "kg", kind: "measurement", reasonWord: "weigh-in" }));
  weight.capture = weight.n ? ["manual"] : [];
  weight.change = weekChange(dayMap, asOf, "weight");

  // Waist: latest reading and the one before it on a distinct day; coverage in weekly blocks.
  const waists = [...dayMap.values()].filter((d) => d.waistCm != null && d.date <= asOf).sort((a, b) => a.date.localeCompare(b.date));
  const blocks = Math.ceil(days / WEEK), seen = new Set(dates.filter((d) => D(d)?.waistCm != null).map((d) => Math.floor((dayNum(d) - dayNum(from)) / WEEK)));
  const lastW = waists.at(-1), prevW = waists.at(-2);
  const waist = { value: lastW?.waistCm ?? null, unit: "cm", n: seen.size, eligible: blocks, coverage: `${seen.size}/${blocks} weeks`, lastDate: lastW?.date || null,
    change: lastW && prevW ? r1(lastW.waistCm - prevW.waistCm) : null, previousDate: prevW?.date || null, quality: lastW ? (seen.size ? "reading" : "early") : "unavailable",
    kind: "measurement", capture: lastW ? ["manual"] : [], method: "latest", reason: lastW ? "" : "No waist measurement yet" };

  // Nutrition: confirmed, quantified days for averages; partial logs shown on their own.
  const foodDays = dates.map(D).filter((d) => d?.food);
  const confirmed = foodDays.filter((d) => d.food.confirmed), partial = foodDays.filter((d) => !d.food.confirmed && d.food.quantified);
  const nutrient = (k, unit) => {
    const ok = confirmed.filter((d) => !d.food.uncertain[k] || k === "kcal");
    const uncertainDays = confirmed.filter((d) => d.food.uncertain[k]).length;
    const n = k === "kcal" ? confirmed.length : ok.length, lower = k !== "kcal" && uncertainDays > 0;
    return { value: n ? (k === "kcal" ? Math.round(mean(confirmed.map((d) => d.food.kcal))) : r1(mean(ok.map((d) => d.food[k])))) : null, unit, n, eligible: days,
      coverage: `${n}/${days}`, quality: quality(n, days, { complete, lower }), kind: "summary", basis: "self-report", capture: n ? ["manual"] : [], method: "mean of confirmed days",
      lastDate: (k === "kcal" ? confirmed : ok).at(-1)?.date || null,
      reason: lower ? `${uncertainDays} confirmed ${uncertainDays === 1 ? "day has" : "days have"} foods with no ${k} recorded` : !n ? (foodDays.length ? "No day confirmed as all meals logged" : "No meals logged in these days") : "" };
  };
  const nutrition = {
    kcal: nutrient("kcal", "kcal"), protein: nutrient("protein", "g"), carb: nutrient("carb", "g"), fat: nutrient("fat", "g"),
    logged: { days: foodDays.length, confirmed: confirmed.length, partial: partial.length, unweighed: foodDays.filter((d) => d.food.unweighed).length,
      stale: foodDays.filter((d) => d.food.stale).length, partialKcal: partial.length ? Math.round(mean(partial.map((d) => d.food.kcal))) : null },
  };

  // Activity: exercise per recorded day (confirmed rest = 0), running workload, steps, active and reported burn.
  const moveDays = dates.map(D).filter((d) => d?.move?.known);
  const exDays = moveDays.filter((d) => !d.move.partial);
  const runs = moveDays.reduce((a, d) => a + d.move.runs, 0), runsNoKm = moveDays.reduce((a, d) => a + d.move.runsNoKm, 0);
  const sessions = moveDays.reduce((a, d) => a + d.move.sessions, 0), untimed = moveDays.reduce((a, d) => a + d.move.untimed, 0);
  const runKmSum = moveDays.reduce((a, d) => a + d.move.runKm, 0), totalSecs = moveDays.reduce((a, d) => a + d.move.secs, 0);
  const overlapDays = moveDays.filter((d) => d.move.overlap).length;
  const activity = {
    exercise: { value: exDays.length ? Math.round(mean(exDays.map((d) => d.move.secs)) / 60) : null, unit: "min/day", n: exDays.length, eligible: days, coverage: `${exDays.length}/${days}`,
      quality: quality(exDays.length, days, { complete, lower: overlapDays > 0 || untimed > 0 }), kind: "summary", basis: "logged sessions", method: "mean per recorded day",
      capture: [...new Set(moveDays.flatMap((d) => d.move.capture || []))], totalMin: Math.round(totalSecs / 60), restDays: moveDays.filter((d) => d.move.rest).length,
      reason: overlapDays ? `${overlapDays} ${overlapDays === 1 ? "day has" : "days have"} older typed minutes as well as sessions; the sessions are used` : untimed ? `${untimed} ${untimed === 1 ? "session has" : "sessions have"} no time` : !moveDays.length ? "No exercise or rest day recorded" : "" },
    running: { km: Math.round(runKmSum * 100) / 100, runs, runsNoKm, sessions, timed: sessions - untimed, minutes: Math.round(moveDays.reduce((a, d) => a + d.move.runSecs, 0) / 60),
      longest: Math.max(0, ...moveDays.map((d) => d.move.longestRun)), coverage: `${runs} ${runs === 1 ? "run" : "runs"} logged`, kind: "summary", basis: "logged sessions",
      change: runBlocks(dayMap, asOf), reason: runsNoKm ? `${runsNoKm} ${runsNoKm === 1 ? "run has" : "runs have"} no distance` : "" },
    steps: daily(dayMap, dates, "steps", opt({ unit: "steps", kind: "device estimate", round: Math.round, reasonWord: "steps" })),
    activeKcal: daily(dayMap, dates, "activeKcal", opt({ unit: "kcal", kind: "device estimate", round: Math.round, reasonWord: "active calories" })),
    burn: daily(dayMap, dates, "burnKcal", opt({ unit: "kcal", kind: "device estimate", round: Math.round, reasonWord: "watch total" })),
    water: daily(dayMap, dates, "waterMl", opt({ unit: "mL", kind: "self-report", round: Math.round, reasonWord: "water" })),
  };
  activity.burn.label = "Watch estimate";
  const odd = dates.filter((d) => D(d)?.activeKcal != null && D(d)?.burnKcal != null && D(d).activeKcal > D(d).burnKcal);
  if (odd.length) activity.activeKcal.reason = `Active calories are over the watch total on ${odd.length === 1 ? "one day" : `${odd.length} days`}: worth a check`;

  const recovery = {
    sleep: daily(dayMap, dates, "sleepMin", opt({ unit: "min", kind: "self-report", round: Math.round, reasonWord: "sleep" })),
    restingBpm: daily(dayMap, dates, "restingBpm", opt({ unit: "bpm", kind: "measurement", round: Math.round, reasonWord: "resting pulse" })),
    sleepQuality: daily(dayMap, dates, "sleepQuality", opt({ unit: "1–5", use: "median", kind: "self-report", reasonWord: "sleep quality" })),
    energy: daily(dayMap, dates, "energy", opt({ unit: "1–5", use: "median", kind: "self-report", reasonWord: "energy rating" })),
    hunger: daily(dayMap, dates, "hunger", opt({ unit: "1–5", use: "median", kind: "self-report", reasonWord: "hunger rating" })),
  };
  recovery.sleep.change = weekChange(dayMap, asOf, "sleepMin");
  recovery.restingBpm.change = weekChange(dayMap, asOf, "restingBpm");
  recovery.energy.change = weekChange(dayMap, asOf, "energy", { use: "median" });

  // Body composition: each scale measurement's latest reading up to the period's end, and the one before it.
  const scans = [...dayMap.values()].filter((d) => d.body && d.date <= asOf).sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({ date: d.date, weight: d.weight, body: d.body }));
  const composition = { scans: scans.length, lastDate: scans.at(-1)?.date || null, scale: scans.at(-1)?.body.scale || null, kind: "device estimate",
    ...Object.fromEntries(COMPOSITION_KEYS.map((k) => [k, latestOf(scans, k, asOf)])) };
  const lean = freshLean(scans, asOf);
  const energy = energyEstimate({ profile, kg: weight.value, asOf, pregnancy, current: asOf === addDays(today, -1), lean });
  energy.scaleBmr = lean?.bmr ?? composition.bmr?.value ?? null; // the scale's own figure, shown apart, never averaged in
  const observed = dates.filter((d) => D(d));
  return {
    person, asOf, days, from, to: asOf, dates, lifecycle: life, complete, availability, unloaded,
    observed: observed.length, gap: oneGap(dayMap, from, asOf < today ? asOf : addDays(today, -1)),
    body: { weight, waist, composition }, nutrition, activity, recovery, energy,
  };
}
// Running: latest seven closed days against the seven before (km and runs; no direction claimed with gaps).
function runBlocks(dayMap, asOf) {
  const sum = (end) => datesIn(addDays(end, -6), end).reduce((a, d) => { const m = dayMap.get(d)?.move; return m ? { km: a.km + m.runKm, runs: a.runs + m.runs } : a; }, { km: 0, runs: 0 });
  const a = sum(asOf), b = sum(addDays(asOf, -7));
  return { latest: { km: Math.round(a.km * 100) / 100, runs: a.runs }, previous: { km: Math.round(b.km * 100) / 100, runs: b.runs } };
}

// Today so far, kept apart so a half-finished day never drags a daily mean down.
export function soFarToday(dayMap, today) {
  const d = dayMap.get(today) || null;
  return { date: today, day: d, missing: missingOn(d) };
}
