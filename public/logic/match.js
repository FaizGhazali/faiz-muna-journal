// Fitness Match v1 (handoff 08, built 18 Dec 2026): a game scale for reflection, one score per person per date from
// their own runs in the last 28 days, shown as one of ten animals. Pure: no Firebase, no DOM, no network.
// It is not clinical fitness, not a human age and not a training target. Frozen as "match-v1": new weights or new
// fitness maths need a new version, so older dates keep reading the same way.
//
//   eligible run  = run or runwalk, km > 0, secs ≥ MIN_SECS, inside D−27 … D (local calendar dates)
//   rated         = MIN_DAYS distinct run days and MIN_HR runs with a usable average heart rate
//   efficiency    = 60 × clamp01((median runScore − 20) / 45)   (runScore and maxHr from fitness.js)
//   distance      = 25 × clamp01(total km / 120)
//   consistency   = 15 × clamp01(distinct run days / 12)
//   score         = floor(sum), level = 1 + floor(score / 10), capped at 10
//
// The journey is a replay from the records each time: nothing derived is stored, so a corrected or deleted run
// changes the history by itself.
import { runScore, maxHr, MIN_SECS } from "./fitness.js";

export const VERSION = "match-v1";
export const WINDOW_DAYS = 28;
export const MIN_DAYS = 3;       // distinct run days needed for a rating
export const MIN_HR = 3;         // runs with a usable average heart rate needed
export const KM_CAP = 120;       // km in the window for the full 25 distance points (a scoring choice, never advice)
export const DAYS_CAP = 12;      // run days in the window for the full 15 consistency points
export const ASSUMED_AGE = 35;   // used only when no birth date or age is known, and always said
export const LAP_KM = 0.4;       // a 400 m track lap
export const ANIMALS = [
  { id: "tortoise", name: "Tortoise" }, { id: "hedgehog", name: "Hedgehog" }, { id: "raccoon", name: "Raccoon" },
  { id: "hill-hare", name: "Hill hare" }, { id: "trail-fox", name: "Trail fox" }, { id: "deer", name: "Deer" },
  { id: "wolf", name: "Wolf" }, { id: "horse", name: "Horse" }, { id: "gazelle", name: "Gazelle" }, { id: "cheetah", name: "Cheetah" },
];
export const animalOf = (level) => ANIMALS[Math.min(10, Math.max(1, level)) - 1];

const DAY = 86400000;
const cap = (x) => Math.max(0, Math.min(1, x));
const pos = (x) => Number.isFinite(x) && x > 0;
const stamp = (d) => Date.parse(d + "T00:00:00Z");
const isoOf = (t) => new Date(t).toISOString().slice(0, 10);
const validDate = (d) => typeof d === "string" && Number.isFinite(stamp(d)) && isoOf(stamp(d)) === d;
export const addDays = (d, n) => isoOf(stamp(d) + n * DAY);
export const windowStart = (d) => addDays(d, -(WINDOW_DAYS - 1));

// 0–100 points → level, animal and how far into the level.
export function grade(points) {
  const score = Math.floor(Math.max(0, Math.min(100, points)));
  const level = Math.min(10, 1 + Math.floor(score / 10));
  return {
    score, level, animal: ANIMALS[level - 1].name, next: ANIMALS[level]?.name ?? null,
    remaining: level === 10 ? 0 : 10 * level - score, progress: level === 10 ? 100 : (score % 10) * 10,
  };
}

// The runs one window counts, as flat scoring inputs only (no notes, no pictures).
function windowRuns(rows, person, from, to) {
  return rows.filter((r) => r && r.person === person && validDate(r.date) && r.date >= from && r.date <= to
      && (r.kind === "run" || r.kind === "runwalk") && !r.deleted && pos(r.km) && pos(r.secs) && r.secs >= MIN_SECS)
    .map((r) => ({
      id: String(r.id), date: r.date, kind: r.kind, km: r.km, secs: r.secs,
      pace: pos(r.pace) ? r.pace : null, effort: pos(r.effort) ? r.effort : null,
      hr: pos(r.hr) && r.hr > 60 && r.hr <= 220 ? r.hr : null, hrMax: pos(r.hrMax) ? r.hrMax : null, hrr: pos(r.hrr) ? r.hrr : null,
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

// One person's score on one date (end of that day). `age` = completed years used for max heart rate, or null.
export function snapshot(rows, person, date, age) {
  if (!validDate(date) || !person) throw Error("Expected a person id and a YYYY-MM-DD date");
  const from = windowStart(date), runs = windowRuns(rows, person, from, date);
  const days = new Set(runs.map((r) => r.date)).size;
  const km = runs.reduce((n, r) => n + r.km, 0), secs = runs.reduce((n, r) => n + r.secs, 0);
  const ageUsed = pos(age) ? age : ASSUMED_AGE, top = maxHr(ageUsed, runs);
  const values = runs.map((r) => runScore(r, top)).filter(Number.isFinite).sort((a, b) => a - b);
  const n = values.length;
  const base = {
    version: VERSION, person, date, from, ageUsed, ageAssumed: !pos(age), top, days, km, secs,
    pace: km ? secs / km : null, longest: Math.max(0, ...runs.map((r) => r.km)), scored: n,
    withHrr: runs.filter((r) => r.hrr).length, runs,
  };
  if (days < MIN_DAYS || n < MIN_HR) return { ...base, level: null, score: null, neededDays: Math.max(0, MIN_DAYS - days), neededHR: Math.max(0, MIN_HR - n) };
  const median = (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2;
  const parts = { efficiency: 60 * cap((median - 20) / 45), distance: 25 * cap(km / KM_CAP), consistency: 15 * cap(days / DAYS_CAP) };
  return { ...base, median, parts, ...grade(parts.efficiency + parts.distance + parts.consistency) };
}

// The dated end-of-day states, oldest first → events, first unlocks, first landings and personal bests.
// A first crossing of level L unlocks every locked level up to L once, on that date; only L is "reached", the ones
// skipped are "crossed". Coming back to an old animal is a transition, never a second unlock. A lower score or a
// pause never takes an earned animal away.
export function replay(states) {
  const events = [], unlocks = [], bests = [], landed = {};
  let high = 0, last = null, best = null;
  for (const s of states) {
    const level = s.level ?? null;
    if (level !== last) {
      const type = level === null ? "paused" : last === null ? (high ? "resumed" : "first") : level > last ? "up" : "down";
      events.push({ date: s.date, type, from: last, to: level, score: s.score ?? null });
      last = level;
    }
    if (level !== null && !(level in landed)) landed[level] = s.date;
    while (level !== null && high < level) {
      high++;
      unlocks.push({ date: s.date, level: high, animal: ANIMALS[high - 1].name, crossed: high !== level, score: s.score });
    }
    if (level !== null && (best === null || s.score > best.score)) { best = { date: s.date, score: s.score }; bests.push(best); }
  }
  return { high, events, unlocks, landed, bests, best };
}

// The dates on which a window can change: each run date, the day it leaves the window, an age change inside an
// active window, and `through` (today). Every other day carries the last state forward.
function keyDates(rows, person, through, ageOn) {
  const dates = new Set([through]);
  for (const r of rows) {
    if (!r || r.person !== person || !validDate(r.date) || r.date > through) continue;
    dates.add(r.date);
    for (let i = 1; i < WINDOW_DAYS; i++) {
      const d = addDays(r.date, i);
      if (d > through) break;
      if (ageOn(d) !== ageOn(r.date)) { dates.add(d); break; }
    }
    const expiry = addDays(r.date, WINDOW_DAYS);
    if (expiry <= through) dates.add(expiry);
  }
  return [...dates].sort();
}

// Reconstructs one person's whole journey up to `through` from complete records. No writes. `through` is today:
// its state is provisional until the day closes (`today: true` on the last snapshot).
export function journey(rows, person, through, ageOn = () => null) {
  if (!validDate(through)) throw Error("Invalid end date");
  const history = keyDates(rows, person, through, ageOn).map((d) => snapshot(rows, person, d, ageOn(d)));
  const r = replay(history);
  history[history.length - 1].today = true;
  return { version: VERSION, person, through, current: history[history.length - 1], ...r, history };
}

// The state on any date: the last key date on or before it (null before the first run).
export function stateOn(j, date) {
  let found = null;
  for (const s of j.history) { if (s.date > date) break; found = s; }
  return found;
}

// The ten animals for the collection: now / reached / crossed / locked, with first reached, best score and last seen.
export function collection(j) {
  const cur = j.current?.level ?? null;
  return ANIMALS.map((a, i) => {
    const level = i + 1, unlock = j.unlocks.find((u) => u.level === level);
    const at = j.history.filter((s) => s.level === level);
    const best = at.reduce((b, s) => (b && b.score >= s.score ? b : { score: s.score, date: s.date }), null);
    const state = level === cur ? "now" : !unlock ? "locked" : j.landed[level] ? "reached" : "crossed";
    return { level, ...a, state, unlock: unlock || null, firstReached: j.landed[level] || null, best, lastSeen: at.length ? lastSeen(j, level) : null };
  });
}
// The last day a level was held: the day before the next key date that left it, or today when it's still held.
function lastSeen(j, level) {
  const h = j.history;
  for (let i = h.length - 1; i >= 0; i--) {
    if (h[i].level !== level) continue;
    return i === h.length - 1 ? h[i].date : addDays(h[i + 1].date, -1);
  }
  return null;
}

// "What you could cover": time at the window's real average speed (elapsed seconds, never effort pace).
export function cover(snap, km) {
  if (!snap || !(snap.km > 0) || !(km > 0)) return null;
  return { km, secs: Math.round((km * snap.secs) / snap.km), laps: km / LAP_KM, beyond: km > snap.longest };
}

// A month or year at a glance. Distance sums each source run once, never the overlapping 28-day totals.
export function periodSummary(j, rows, from, to) {
  const inside = j.history.filter((s) => s.date >= from && s.date <= to);
  const start = stateOn(j, from), rated = [start?.date < from ? start : null, ...inside].filter((s) => s && s.level !== null);
  const runs = windowRuns(rows, j.person, from, to);
  const top = rated.reduce((b, s) => (b && b.score >= s.score ? b : s), null);
  return {
    from, to, firstRated: rated[0] || null, lastRated: rated[rated.length - 1] || null, highest: top,
    newAnimals: j.unlocks.filter((u) => u.date >= from && u.date <= to),
    km: runs.reduce((n, r) => n + r.km, 0), runs: runs.length, days: new Set(runs.map((r) => r.date)).size,
  };
}

// Window b against window a: change in km, average pace (seconds per km, negative = faster) and run days.
export function compare(a, b) {
  return { km: b.km - a.km, pace: a.pace && b.pace ? b.pace - a.pace : null, days: b.days - a.days, score: a.score != null && b.score != null ? b.score - a.score : null };
}

// Completed years on a date for max heart rate: from the birth date, else the profile age (an estimate for any
// other day than today), else null (the score then assumes ASSUMED_AGE and says so).
export function ageFrom(profile, ageOnBorn) {
  const born = profile?.born, age = Number.isInteger(profile?.age) && profile.age > 0 ? profile.age : null;
  return (date) => (born ? ageOnBorn(born, date)?.years ?? null : age);
}
