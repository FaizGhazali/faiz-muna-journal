// Running plan: training types, scheduled sessions, workouts and what they add up to. Pure: no DOM, no
// Firestore, no localStorage, "today" is passed in. Tests: tests/training.test.mjs.
//
// Shapes (see CLAUDE.md, Running plan):
//   type     { id, name, kind, about?, intensity, zone?, custom?, archived?, created?, updated? }
//   session  { id, plan, type, date, time?, km?, mins?, pace?, zone?, intervals?: { run, walk, reps }, intensity?,
//              note?, optional?, skipped?, week?, created, updated }          (prefs/{person}.training.sessions)
//   workout  { id, person, date, time?, kind, type?, session?, km?, secs?, pace?, effort?, best?, hr?, hrMax?, hrr?,
//              kcal?, load?, power?, cadence?, stride?, ground?, splits?: [{ km, secs, pace?, hr?, hrMax?, cadence?, power?, up?, down? }],
//              zones?: [secs in HR zone 1..5], fatigue?, pain?, note?, source, key?, pic? (older runs only),
//              from a .fit file also (via: "fit"): elapsed?, top?, hrMin?, cadenceMax?, steps?, powerMax?, vo?,
//              vratio?, ascent?, descent?, temp?, device?, zoneMax?, series?: { step, pace?, hr?, alt? },
//              route?: { w, h, pts } (logic/fitrun.js),
//              created, updated }                                             (workouts/{id}, one per session done)
// One workout = one continuous session. Several walks in a day are several workouts: the day adds them up,
// but the longest session is still the longest single one.
import { addDays, dayNum, parse } from "../core/util.js";

// ---------- kinds and types ----------
export const KINDS = {
  run: { name: "Run", moves: true, running: true },
  runwalk: { name: "Run-walk", moves: true, running: true },
  walk: { name: "Walk", moves: true, walking: true },
  cross: { name: "Cross-training" },
  strength: { name: "Strength & mobility" },
  rest: { name: "Rest" },
};
export const INTENSITY = ["very easy", "easy", "moderate", "hard"];

// Built in, never stored. The family's own types live in prefs (custom: true) and can be archived or deleted.
export const BUILT_IN = [
  { id: "runwalk", name: "Easy run-walk", kind: "runwalk", intensity: "easy", zone: 2, about: "Run a little, walk a little, repeat. You should be able to talk the whole time." },
  { id: "walk", name: "Easy walk", kind: "walk", intensity: "easy", zone: 1, about: "A steady walk. Builds time on your feet without the pounding." },
  { id: "long", name: "Long easy run-walk", kind: "runwalk", intensity: "easy", zone: 2, about: "The week's longest session, all of it easy. Slow is right." },
  { id: "beginner", name: "Beginner run", kind: "run", intensity: "easy", zone: 2, about: "A short, gentle run. Walk whenever you need to." },
  { id: "easy", name: "Easy run", kind: "run", intensity: "easy", zone: 2, about: "Continuous running at a pace you could chat at." },
  { id: "recovery", name: "Recovery walk", kind: "walk", intensity: "very easy", zone: 1, about: "A short, slow walk to loosen up after a hard day." },
  { id: "tempo", name: "Tempo run", kind: "run", intensity: "hard", zone: 4, about: "Comfortably hard: a few words at a time, not full sentences." },
  { id: "intervals", name: "Interval training", kind: "run", intensity: "hard", zone: 4, about: "Faster repeats with easy walking or jogging between." },
  { id: "cross", name: "Cross-training", kind: "cross", intensity: "moderate", about: "Cycling, swimming, badminton: anything that isn't running." },
  { id: "strength", name: "Strength & mobility", kind: "strength", intensity: "easy", about: "Squats, lunges, calf raises, planks and stretches, about 20 minutes." },
  { id: "rest", name: "Rest day", kind: "rest", intensity: "very easy", about: "Rest, or an easy walk if you feel like it. Rest is part of training." },
  { id: "race", name: "Race day", kind: "run", intensity: "hard", about: "The day itself. Start slower than you think." },
];
export const typesOf = (custom = []) => [...BUILT_IN, ...custom.map((t) => ({ ...t, custom: true }))];
export const typeOf = (id, custom = []) => typesOf(custom).find((t) => t.id === id) || { id, name: "Training", kind: "run", intensity: "easy" };
// What the pickers offer: archived types stay readable on old sessions but aren't offered for new ones.
export const pickable = (custom = []) => typesOf(custom).filter((t) => !t.archived);

const NAME_MAX = 40;
// A type typed in the editor → { type } tidied, or { error }.
export function checkType(t, custom = []) {
  const name = String(t.name ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { error: "Give it a name." };
  if (name.length > NAME_MAX) return { error: `Keep the name under ${NAME_MAX} letters.` };
  if (!KINDS[t.kind]) return { error: "Pick what kind of training it is." };
  const clash = typesOf(custom).find((x) => x.id !== t.id && !x.archived && x.name.toLowerCase() === name.toLowerCase());
  if (clash) return { error: `There's already "${clash.name}".` };
  const zone = t.zone ? Number(t.zone) : null;
  if (zone != null && !(zone >= 1 && zone <= 5)) return { error: "Heart-rate zone is 1 to 5." };
  const out = { id: t.id, name, kind: t.kind, intensity: INTENSITY.includes(t.intensity) ? t.intensity : "easy", about: String(t.about ?? "").trim().slice(0, 300) };
  if (zone) out.zone = zone;
  return { type: out };
}

// ---------- sessions ----------
const LIMITS = { km: [0.1, 100], mins: [1, 600], pace: [150, 1500], zone: [1, 5] };
const okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
// A session from the editor → { session } (empty fields dropped) or { error }.
export function checkSession(s) {
  if (!s.type) return { error: "Pick the kind of training." };
  if (!okDate(s.date)) return { error: "Pick a day." };
  if (s.time && !/^\d{2}:\d{2}$/.test(s.time)) return { error: "Write the time like 06:30." };
  const out = { ...s };
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) {
    if (s[k] == null || s[k] === "") { delete out[k]; continue; }
    const n = Number(s[k]);
    if (!(n >= lo && n <= hi)) return { error: { km: "Distance is 0.1 to 100 km.", mins: "Time is 1 to 600 minutes.", pace: "Pace is between 2:30 and 25:00 per km.", zone: "Heart-rate zone is 1 to 5." }[k] };
    out[k] = k === "km" ? Math.round(n * 100) / 100 : Math.round(n);
  }
  if (s.intervals) {
    const { run, walk, reps } = s.intervals, r = Number(run), w = Number(walk), n = Number(reps);
    if (!run && !walk && !reps) delete out.intervals;
    else if (!(r >= 0.25 && r <= 60) || !(w >= 0 && w <= 60) || !(n >= 1 && n <= 50) || n !== Math.round(n)) return { error: "Intervals: run 0.25 to 60 min, walk 0 to 60 min, 1 to 50 times." };
    else out.intervals = { run: r, walk: w, reps: n };
  }
  if (!out.time) delete out.time;
  if (!out.note) delete out.note;
  return { session: out };
}

// Dates for "repeat every week on these days" (0 = Monday) from `start` until `until`, at most `max`.
export function repeatDates(start, days, until, max = 60) {
  if (!okDate(start) || !days?.length) return [start];
  const end = okDate(until) ? until : addDays(start, 7 * 12), out = [];
  for (let d = start; d <= end && out.length < max; d = addDays(d, 1)) if (days.includes(weekday(d))) out.push(d);
  return out.length ? out : [start];
}
export const weekday = (d) => (parse(d).getDay() + 6) % 7; // 0 = Monday
export const weekStart = (d) => addDays(d, -weekday(d));

// Moves one session to another day (the rest stay put). Returns a new list.
export const moveSession = (sessions, id, date, now) => sessions.map((s) => (s.id === id ? { ...s, date, updated: now } : s));

// ---------- the plan: long runs typed week by week, the other days by hand (detail) or by the app (smart) ----------
// Decided 7 Dec 2026: the person types each week's long run (km + target pace). Each week is "detail" (they add
// every day themselves) or "smart" (the app fills the other days from that long run and their recent runs, and
// keeps re-filling future days as they log runs). Shapes:
//   plan.setup  { days (training days a week, long run included), longDay (0 = Monday … 6 = Sunday) }
//   plan.weeks  [{ from (Monday), km?, pace?, mode: smart|detail, longDay? }]
//   plan.fit    { pace?, tired? }   the fitness the last refill used, to say why it changed
//   plan.note   { text, date }      the last "Updated …" line
//   session.auto  "long" | "race" | "day": made by the app. A smart day the person changes, moves or deletes
//                 loses `auto` and is theirs from then on; deleting one leaves a rest day with `cleared`.
export const HALF_KM = 21.1;
export const DAYS_MIN = 2, DAYS_MAX = 7, DEFAULT_DAYS = 4, DEFAULT_LONG_DAY = 6;
export const FIRST_WEEKS = 12;   // weeks shown when there's no race date yet
export const MAX_WEEKS = 52;
export const LONG_KM = [1, 50];
export const MODES = ["smart", "detail"];
export const setupOf = (plan) => ({
  days: Math.min(DAYS_MAX, Math.max(DAYS_MIN, Number(plan?.setup?.days) || DEFAULT_DAYS)),
  longDay: Number.isInteger(plan?.setup?.longDay) ? plan.setup.longDay : DEFAULT_LONG_DAY,
});
const raceIn = (plan, from) => { const r = plan?.goal?.date; return okDate(r) && r >= from && r < addDays(from, 7) ? r : null; };

// The Mondays the plan covers: from the week it starts to race week (or FIRST_WEEKS without a race date).
export function planWeeks(plan, today) {
  const first = weekStart(plan?.start || today), race = plan?.goal?.date, out = [];
  const last = okDate(race) && race >= first ? weekStart(race) : addDays(first, 7 * (FIRST_WEEKS - 1));
  for (let d = first; d <= last && out.length < MAX_WEEKS; d = addDays(d, 7)) out.push(d);
  return out;
}
// Each plan week with what was typed for it: { from, km?, pace?, mode, longDay, race? }.
export function weekRows(plan, today) {
  const typed = Object.fromEntries((plan?.weeks || []).map((w) => [w.from, w])), { longDay } = setupOf(plan);
  return planWeeks(plan, today).map((from) => {
    const w = typed[from] || {}, race = raceIn(plan, from);
    return { from, mode: MODES.includes(w.mode) ? w.mode : "smart", longDay: Number.isInteger(w.longDay) ? w.longDay : longDay, ...(w.km ? { km: w.km } : {}), ...(w.pace ? { pace: w.pace } : {}), ...(race ? { race } : {}) };
  });
}
// The long-run table as typed → { weeks } (empty rows dropped, numbers tidied) or { error }.
export function checkWeeks(rows) {
  const out = [];
  for (const r of rows) {
    const km = r.km === "" || r.km == null ? null : Number(r.km), pace = r.pace || null;
    if (km != null && !(km >= LONG_KM[0] && km <= LONG_KM[1])) return { error: `Week of ${r.from}: a long run is ${LONG_KM[0]} to ${LONG_KM[1]} km.` };
    if (pace != null && !(pace >= LIMITS.pace[0] && pace <= LIMITS.pace[1])) return { error: `Week of ${r.from}: pace is between 2:30 and 25:00 per km.` };
    if (pace && km == null) return { error: `Week of ${r.from}: add the distance for that pace.` };
    const w = { from: r.from, mode: MODES.includes(r.mode) ? r.mode : "smart" };
    if (km != null) w.km = Math.round(km * 10) / 10;
    if (pace) w.pace = Math.round(pace);
    if (Number.isInteger(r.longDay)) w.longDay = r.longDay;
    out.push(w);
  }
  return { weeks: out };
}

// Where the person is now, from their recent runs: { pace?, longest, tired, runwalk, n }.
export const FIT_DAYS = 28, FIT_RUNS = 5;
export function fitnessNow(workouts, today) {
  const since = addDays(today, -FIT_DAYS);
  const runs = workouts.filter((w) => w.date >= since && w.date <= today && KINDS[w.kind]?.running && w.km > 0 && (w.pace || w.secs))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, FIT_RUNS);
  const paces = runs.map((w) => w.pace || Math.round(w.secs / w.km)).sort((a, b) => a - b);
  const pace = paces.length ? paces[Math.floor((paces.length - 1) / 2)] : null;
  const recent = workouts.filter((w) => w.date >= addDays(today, -10) && w.date <= today);
  const tired = recent.some((w) => w.pain) || recent.filter((w) => w.fatigue >= FATIGUE_HIGH).length >= 2;
  return { pace, longest: longestSince(workouts, since), tired, runwalk: runs.length ? runs.filter((w) => w.kind === "runwalk").length * 2 >= runs.length || pace > RUN_PACE : true, n: runs.length };
}

// Which weekdays to train on: spread out as evenly as the week allows around the days already taken, and the
// day before the long run only when nothing else fits. Brute force: at most 6 choose 3 = 20 tries.
export function pickDays(taken, free, k, avoid) {
  if (k <= 0) return [];
  if (k >= free.length) return [...free];
  const combos = (arr, n) => (n === 0 ? [[]] : arr.flatMap((x, i) => combos(arr.slice(i + 1), n - 1).map((c) => [x, ...c])));
  const score = (c) => {
    const all = [...new Set([...taken, ...c])].sort((a, b) => a - b);
    const gaps = all.map((d, i) => (i ? d - all[i - 1] : d + 7 - all[all.length - 1]));
    return [Math.min(...gaps), -c.filter((d) => d === avoid).length, -gaps.filter((g) => g === 1).length, -c.reduce((a, b) => a + b, 0)];
  };
  const better = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
  let best = null, bs = null;
  for (const c of combos(free, k)) { const s = score(c); if (!best || better(s, bs)) { best = c; bs = s; } }
  return best;
}

export const EASY_SHARE = 0.5, EVE_SHARE = 0.4, EASY_MIN_KM = 1.5, EASY_FASTEST = 30, STRENGTH_FROM = 3;
const half = (km) => Math.max(EASY_MIN_KM, Math.round(km * 2) / 2);
const r5 = (s) => Math.round(s / 5) * 5;
const sig = (s) => JSON.stringify([s.date, s.type, s.km, s.pace, s.mins, !!s.optional]);

// One smart week, filled: the person's own sessions, done / skipped ones and days before today stay as they are;
// the free days from today on get easy run-walks (or easy runs, once the recent pace is running pace), a strength
// day when there are 3+ other days, and rest. Nothing hard, so never a hard day before the long run.
function fillDays({ plan, row, kept, fit, today, now, custom }) {
  const { days } = setupOf(plan), race = row.race, longDay = race ? weekday(race) : row.longDay, eve = (longDay + 6) % 7;
  const dayOf = (s) => weekday(s.date), train = (s) => typeOf(s.type, custom).kind !== "rest";
  const busy = new Set(kept.map(dayOf)), taken = [...new Set(kept.filter(train).map(dayOf))];
  const used = taken.length + kept.filter((s) => s.cleared).length;
  const free = [0, 1, 2, 3, 4, 5, 6].filter((d) => !busy.has(d) && addDays(row.from, d) >= today);
  const picks = pickDays(taken, free, Math.max(0, days - used), eve);
  const base = race ? EASY_MIN_KM / EASY_SHARE : row.km || fit.longest || EASY_MIN_KM / EASY_SHARE;
  const longPace = row.pace || null, ease = fit.tired ? EASE : 1;
  let pace = fit.pace || longPace;
  if (pace && longPace) pace = Math.max(pace, longPace - EASY_FASTEST);
  const runwalk = fit.n ? fit.runwalk : !pace || pace > RUN_PACE;
  const farthest = picks.length >= STRENGTH_FROM ? [...picks].sort((a, b) => Math.min(Math.abs(b - longDay), 7 - Math.abs(b - longDay)) - Math.min(Math.abs(a - longDay), 7 - Math.abs(a - longDay)) || a - b)[0] : null;
  const out = [];
  for (const d of free) {
    const date = addDays(row.from, d), s = { id: `${plan.id}_${date}_day`, plan: plan.id, date, auto: "day", created: now, updated: now };
    if (!picks.includes(d)) Object.assign(s, { type: "rest", optional: true, note: "Rest, or an easy walk if you feel like it." });
    else if (d === farthest) Object.assign(s, { type: "strength", mins: 20, intensity: "easy" });
    else Object.assign(s, { type: runwalk ? "runwalk" : "easy", km: half(base * (d === eve ? EVE_SHARE : EASY_SHARE) * ease), ...(pace ? { pace: r5(pace) } : {}), zone: 2, intensity: "easy" });
    out.push(s);
  }
  return out;
}

// The long run (or the race) of a week, from the table. Null when nothing was typed.
function longOf(plan, row, now) {
  if (row.race) return { id: `${plan.id}_${row.race}_race`, plan: plan.id, type: "race", date: row.race, km: plan.goal?.km || HALF_KM, auto: "race", created: now, updated: now };
  if (!row.km) return null;
  return { id: `${plan.id}_${row.from}_long`, plan: plan.id, type: "long", date: addDays(row.from, row.longDay), km: row.km, ...(row.pace ? { pace: row.pace } : {}), zone: 2, intensity: "easy", auto: "long", created: now, updated: now };
}

// Re-plans every week from this one on: long runs from the table, smart weeks filled again for the free days
// after today. Detail weeks only get their long run; a smart day left in a week switched to detail becomes the
// person's own. Returns { sessions (this plan's), changed: [dates], moved: [dates], why, fit }; `changed` empty = nothing to save.
export function refillPlan({ plan, sessions, workouts, today, now = 0, custom = [] }) {
  const done = doneMap(workouts), fit = fitnessNow(workouts, today), rows = weekRows(plan, today);
  const fixed = (s) => !s.auto || done[s.id] || s.skipped;
  const before = new Map(sessions.map((s) => [s.id, s])), out = [];
  const first = weekStart(today), byWeek = new Map(rows.map((r) => [r.from, r]));
  // Sessions outside the weeks being planned stay exactly as they are.
  for (const s of sessions) if (weekStart(s.date) < first || !byWeek.has(weekStart(s.date))) out.push(s);
  for (const row of rows.filter((r) => r.from >= first)) {
    // Once a long run is typed for a week, the old fixed plan's untouched days there (from today on) are the app's
    // to replace, like suggested ones; days the person changed, did or skipped stay theirs.
    const typed = row.km || row.race;
    // A session already carrying the id the app gives this week's long run or race (the old plan's race day) is
    // that one, not a second one beside it.
    const mineIds = { [`${plan.id}_${row.from}_long`]: "long", ...(row.race ? { [`${plan.id}_${row.race}_race`]: "race" } : {}) };
    const inWeek = sessions.filter((s) => weekStart(s.date) === row.from).map((s) => (s.auto ? s
      : mineIds[s.id] ? { ...s, auto: mineIds[s.id] }
      : typed && oldTemplate(s, today) ? { ...s, auto: s.type === "long" ? "long" : "day" } : s));
    const own = inWeek.filter((s) => fixed(s) || (s.auto === "day" && s.date < today));
    const kept = row.mode === "detail" ? inWeek.filter((s) => s.auto !== "long" && s.auto !== "race" || fixed(s)).map((s) => (s.auto === "day" && !fixed(s) ? strip(s, now) : s)) : own;
    const long = kept.some((s) => (s.auto === "long" || s.auto === "race") && fixed(s)) ? null : longOf(plan, row, now);
    const week = [...kept, ...(long ? [long] : [])];
    if (row.mode === "smart" && (row.km || row.race)) week.push(...fillDays({ plan, row, kept: week, fit, today, now, custom }));
    out.push(...week);
  }
  // One session per id (the last made wins). Unchanged sessions keep their own objects (and times), so an
  // unchanged plan is never saved again.
  const byId = new Map(out.map((s) => [s.id, s]));
  const final = [...byId.values()].map((s) => { const b = before.get(s.id); return b && sig(b) === sig(s) && !!b.auto === !!s.auto ? b : s; });
  const after = new Map(final.map((s) => [s.id, s]));
  const changed = [...new Set([...final.filter((s) => before.get(s.id) !== s), ...sessions.filter((s) => !after.has(s.id))].map((s) => s.date))].sort();
  // `moved`: days that had something before and now have something else (just adding to an empty day isn't news).
  const moved = [...new Set(sessions.filter((s) => after.get(s.id) !== s && (!after.get(s.id) || sig(after.get(s.id)) !== sig(s))).map((s) => s.date))].sort();
  return { sessions: final, changed, moved, fit, why: whyChanged(plan.fit, fit) };
}
// A session from the fixed plan used before 7 Dec 2026 (numbered weeks), never changed by hand.
export const oldTemplate = (s, today) => !!s.week && !s.auto && s.created === s.updated && !s.skipped && s.date >= today;
const strip = (s, now) => { const { auto, ...rest } = s; return { ...rest, updated: now }; };
// Why the smart days moved, in a few words, from the fitness the last refill used.
export function whyChanged(was, fit) {
  if (fit.tired && !was?.tired) return "recent sessions felt hard, so the easy days are shorter";
  if (!fit.tired && was?.tired) return "you're feeling fresher again";
  if (was?.pace && fit.pace && fit.pace < was.pace - 5) return "your recent pace got faster";
  if (was?.pace && fit.pace && fit.pace > was.pace + 5) return "your recent pace got slower";
  return "to fit your long runs";
}
// A smart session the person changed by hand is theirs from then on (a long run stays tied to the table).
export const handEdited = (s, now) => (s.auto === "day" ? strip(s, now) : s);

// ---------- workouts ----------
const r2 = (n) => Math.round(n * 100) / 100;
export const movesKm = (w) => (KINDS[w.kind]?.moves && w.km > 0 ? w.km : 0);
// The same workout read twice always gets the same key (and so the same document id): date, km, time.
export function workoutKey(w) {
  return okDate(w.date) && w.km > 0 && w.secs > 0 ? `${w.date}_${Math.round(w.km * 100)}_${Math.round(w.secs)}` : null;
}
export const DUP_KM = 0.03, DUP_SECS = 20;
// An already saved workout that is this one (same person and day, same distance and time give or take a misread).
export function findDuplicate(w, list) {
  return list.find((x) => x.id !== w.id && x.person === w.person && x.date === w.date
    && (w.key && x.key === w.key || (w.km > 0 && w.secs > 0 && Math.abs((x.km || 0) - w.km) <= DUP_KM && Math.abs((x.secs || 0) - w.secs) <= DUP_SECS))) || null;
}

// Guesses run / run-walk / walk from the average pace (the picture doesn't say). The person checks it.
export const RUN_PACE = 540, WALK_PACE = 780; // faster than 9:00 / km is running, slower than 13:00 is walking
export function guessKind(r) {
  const p = r.pace || (r.km > 0 && r.secs > 0 ? r.secs / r.km : null);
  return !p ? "run" : p <= RUN_PACE ? "run" : p >= WALK_PACE ? "walk" : "runwalk";
}

// Pictures of one workout read by parseCoros() → one set of numbers, with the fields the pictures disagree on.
export function mergeReads(reads) {
  const out = {}, conflicts = [];
  for (const r of reads) for (const [k, v] of Object.entries(r)) {
    if (out[k] === undefined) out[k] = v;
    else if (JSON.stringify(out[k]) !== JSON.stringify(v) && !conflicts.includes(k)) conflicts.push(k); // splits / zones are lists
  }
  return { read: out, conflicts };
}

// What the review should point at: `missing` (not read), `doubtful` ({ field, why }), and anything worked out.
export function checkRead(r, today) {
  const missing = ["date", "km", "secs", "pace", "hr"].filter((k) => r[k] == null);
  const doubtful = [];
  if (r.km > 0 && r.secs > 0 && r.pace) {
    const worked = r.secs / r.km;
    if (Math.abs(worked - r.pace) / worked > 0.08) doubtful.push({ field: "pace", why: `Distance and time give ${Math.floor(worked / 60)}:${String(Math.round(worked % 60)).padStart(2, "0")} per km.` });
  }
  if (r.hr && r.hrMax && r.hr > r.hrMax) doubtful.push({ field: "hr", why: "Average is higher than the maximum." });
  if (r.date && today && r.date > today) doubtful.push({ field: "date", why: "That's in the future." });
  if (r.best && r.pace && r.best > r.pace) doubtful.push({ field: "best", why: "Best km is slower than the average." });
  return { missing, doubtful };
}

// Numbers read from pictures → a workout ready for review (nothing invented: a pace is only worked out from
// distance and time, and says so in `worked`).
export function fromRead(read, { person, date }) {
  const w = { person, date: read.date || date, source: "coros", ...read };
  delete w.conflicts;
  const worked = [];
  if (!w.pace && w.km > 0 && w.secs > 0) { w.pace = Math.round(w.secs / w.km); worked.push("pace"); }
  w.kind = w.sport === "walk" ? "walk" : guessKind(w); // Gemini says walk / run; a run still may be a run-walk
  delete w.sport;
  w.key = workoutKey(w);
  return { workout: w, worked };
}

// ---------- which session a workout belongs to ----------
const FITS = { run: ["run", "runwalk"], runwalk: ["runwalk", "run"], walk: ["walk"], cross: ["cross"], strength: ["strength"], rest: [] };
const fits = (w, s, custom) => (FITS[w.kind] || []).includes(typeOf(s.type, custom).kind);
// A session with a distance (or, without one, a time) is ticked off only once the workouts naming it add up
// to it (decided 16 Dec 2026: a 3 km run on a 5 km day, and a 9 min run on a 30 min day, had ticked them).
// Short of it, it's "part done" with what's left, stays open, and another run can top it up. The distance
// leads when both are set. `KM_SLACK` / `MIN_SLACK_SECS` cover the watch's rounding.
export const KM_SLACK = 0.05, MIN_SLACK_SECS = 30;
// What the workouts naming each session add up to (sessions with a workout only):
// { <id>: { ws, km, secs, unit: "km" | "min" | "", got, want, left, reached } }.
export function sessionProgress(workouts, sessions) {
  const by = new Map(sessions.map((s) => [s.id, s])), out = {};
  for (const w of workouts) {
    if (!w.session) continue;
    const p = out[w.session] ||= { ws: [], km: 0, secs: 0 };
    p.ws.push(w); p.km = r2(p.km + movesKm(w)); p.secs += w.secs > 0 ? w.secs : 0;
  }
  for (const [id, p] of Object.entries(out)) {
    const s = by.get(id) || {};
    if (s.km > 0) Object.assign(p, { unit: "km", want: s.km, got: p.km, left: Math.max(0, r2(s.km - p.km)), reached: p.km >= s.km - KM_SLACK });
    else if (s.mins > 0) { const got = Math.floor(p.secs / 60); Object.assign(p, { unit: "min", want: s.mins, got, left: Math.max(0, s.mins - got), reached: p.secs >= s.mins * 60 - MIN_SLACK_SECS }); }
    else Object.assign(p, { unit: "", want: 0, got: 0, left: 0, reached: true });
    if (p.reached) p.left = 0;
  }
  return out;
}
// The workout ticking each session off: { <session id>: workout }. Without `sessions`, any workout naming it
// (what's been touched); with them, only sessions whose distance is reached (what's done).
export const doneMap = (workouts, sessions) => {
  const named = Object.fromEntries(workouts.filter((w) => w.session).map((w) => [w.session, w]));
  if (!sessions) return named;
  const p = sessionProgress(workouts, sessions);
  return Object.fromEntries(Object.entries(named).filter(([id]) => p[id]?.reached));
};
// Sessions with a workout that's short of the distance: { <id>: progress }.
export const partMap = (workouts, sessions) => Object.fromEntries(Object.entries(sessionProgress(workouts, sessions)).filter(([, p]) => !p.reached));
export const NEAR_DAYS = 2;
// { pick } when exactly one open session that day fits; else { options } to ask about (never guessed).
export function matchSession(w, sessions, workouts, custom = []) {
  const done = doneMap(workouts.filter((x) => x.id !== w.id), sessions), open = sessions.filter((s) => !done[s.id] && !s.skipped && fits(w, s, custom));
  const same = open.filter((s) => s.date === w.date);
  if (same.length === 1) return { pick: same[0].id, options: same };
  if (same.length > 1) return { options: same, why: "More than one session that day fits." };
  const near = open.filter((s) => Math.abs(dayNum(s.date) - dayNum(w.date)) <= NEAR_DAYS).sort((a, b) => Math.abs(dayNum(a.date) - dayNum(w.date)) - Math.abs(dayNum(b.date) - dayNum(w.date)));
  return { options: near, why: near.length ? "Nothing planned that day. Was it one of these?" : "" };
}

// ---------- how a workout went against its planned session ----------
// Worked out when drawing, never saved. Each goal the session sets gets a verdict: hit, close or miss, with
// what was asked (`want`) and what was done (`got`), plus one plain sentence (`line`). Only goals the session
// actually sets are judged, and only from numbers the workout has (no zones on the picture = zone not judged).
// Easy sessions: slower than the pace is fine, faster isn't; hard ones the other way round.
export const CHECK = { SHORT: 0.95, NEAR: 0.8, LONG: 1.25, PACE_OK: 15, PACE_NEAR: 40, ZONE_OK: 0.7, ZONE_NEAR: 0.5, HARD_OK: 0.3, HARD_NEAR: 0.15 };
const mmss = (p) => `${Math.floor(p / 60)}:${String(Math.round(p % 60)).padStart(2, "0")}`;
const easyish = (s, t) => ["very easy", "easy"].includes(s.intensity || t.intensity);
export function planCheck(s, w, custom = []) {
  if (!s || !w) return null;
  const t = typeOf(s.type, custom), easy = easyish(s, t), items = [];
  if (t.kind === "rest" || !KINDS[t.kind]?.moves) return null;
  const amount = (key, label, want, got, unit) => {
    const r = got / want;
    const verdict = r >= CHECK.SHORT ? (r > CHECK.LONG ? "close" : "hit") : r >= CHECK.NEAR ? "close" : "miss";
    const say = r > CHECK.LONG ? "a lot more" : r >= CHECK.SHORT ? "done" : r >= CHECK.NEAR ? "a bit short" : "short";
    items.push({ key, label, want: `${want} ${unit}`, got: `${Math.round(got * 100) / 100} ${unit}`, n: Math.round(got * 100) / 100, verdict, say, r });
  };
  if (s.km && w.km > 0) amount("km", "Distance", s.km, w.km, "km");
  if (s.mins && w.secs > 0) amount("mins", "Time", s.mins, Math.round(w.secs / 60), "min");
  const pace = w.pace || (w.km > 0 && w.secs > 0 ? Math.round(w.secs / w.km) : null);
  if (s.pace && pace) {
    const off = pace - s.pace, wrong = easy ? -off : off; // >0 = the wrong way (too fast on an easy day, too slow on a hard one)
    const verdict = wrong <= CHECK.PACE_OK ? "hit" : wrong <= CHECK.PACE_NEAR ? "close" : "miss";
    const say = verdict === "hit" ? "on pace" : easy ? (verdict === "close" ? "a bit fast" : "too fast") : (verdict === "close" ? "a bit slow" : "slower");
    items.push({ key: "pace", label: "Pace", want: `${easy ? "about or slower than" : "about or faster than"} ${mmss(s.pace)} /km`, got: `${mmss(pace)} /km`, verdict, say });
  }
  const zone = s.zone || t.zone;
  if (zone && Array.isArray(w.zones) && w.zones.length === 5) {
    const all = w.zones.reduce((a, b) => a + (b || 0), 0);
    if (all > 0) {
      const share = (easy ? w.zones.slice(0, zone) : w.zones.slice(zone - 1)).reduce((a, b) => a + (b || 0), 0) / all;
      const top = w.zones.indexOf(Math.max(...w.zones)) + 1;
      const [ok, near] = easy ? [CHECK.ZONE_OK, CHECK.ZONE_NEAR] : [CHECK.HARD_OK, CHECK.HARD_NEAR];
      const verdict = share >= ok ? "hit" : share >= near ? "close" : "miss";
      items.push({ key: "zone", label: `Zone ${zone}`, want: easy ? `mostly zone ${zone} or lower` : `time in zone ${zone} or higher`,
        got: `${Math.round(share * 100)}% ${easy ? "at or under" : "at or over"}`, verdict, say: verdict === "hit" ? "in zone" : `mostly zone ${top}`, top });
    }
  }
  if (!items.length) return null;
  return { items, line: checkLine(items, easy), all: items.every((i) => i.verdict === "hit") };
}
// One plain sentence, from the goals in order of what matters most: how far, then how hard.
function checkLine(items, easy) {
  if (items.every((i) => i.verdict === "hit")) return "Right on plan.";
  const by = Object.fromEntries(items.map((i) => [i.key, i])), far = by.km || by.mins;
  const off = (k) => by[k] && by[k].verdict !== "hit";
  const start = !far ? "" : far.r > CHECK.LONG ? "You went a lot further than planned"
    : far.verdict === "hit" ? `You got the ${far.key === "km" ? "distance" : "time"} in` : `You did ${far.n} of ${far.want}`;
  const then = easy && (off("pace") || off("zone")) ? "it was harder than easy: slow down so easy days stay easy"
    : off("pace") ? "it was slower than the target pace"
    : off("zone") ? `it had less time in ${by.zone.label.toLowerCase()} than planned` : "";
  if (start && then) return `${start}, but ${then}.`;
  if (start) return `${start}.${far.verdict === "miss" ? " That's fine: carry on with the next one." : ""}`;
  return `${then[0].toUpperCase()}${then.slice(1)}.`;
}

// ---------- adding up ----------
export function dayTotals(workouts, date) {
  const day = workouts.filter((w) => w.date === date), out = { count: day.length, km: 0, secs: 0, runKm: 0, walkKm: 0, longest: 0 };
  for (const w of day) {
    const km = movesKm(w);
    out.km += km; out.secs += w.secs || 0;
    if (KINDS[w.kind]?.running) out.runKm += km;
    if (KINDS[w.kind]?.walking) out.walkKm += km;
    out.longest = Math.max(out.longest, km);
  }
  ["km", "runKm", "walkKm", "longest"].forEach((k) => { out[k] = r2(out[k]); });
  return out;
}
// Heart-rate load (Edwards' zone method): minutes in each heart-rate zone × the zone's number (1..5), from the zones a
// workout carries (a .fit file or a Gemini-read picture). The app's own estimate, worked out when drawing and never
// stored; it isn't on COROS's training-load scale, so the two are never added together. null without zones.
export function heartLoad(w) {
  const z = w?.zones;
  if (!Array.isArray(z) || !z.some((s) => s > 0)) return null;
  return Math.round(z.reduce((a, s, i) => a + (s > 0 ? s : 0) / 60 * (i + 1), 0));
}
const counts = (s, custom) => !s.optional && typeOf(s.type, custom).kind !== "rest";
// One week (Monday `from`): planned vs done, distances, longest single session.
export function weekStats(workouts, sessions, from, today, custom = []) {
  const to = addDays(from, 6), done = doneMap(workouts, sessions);
  const ws = workouts.filter((w) => w.date >= from && w.date <= to);
  const plan = sessions.filter((s) => s.date >= from && s.date <= to && counts(s, custom));
  const out = { from, to, planned: plan.length, done: plan.filter((s) => done[s.id]).length, skipped: plan.filter((s) => !done[s.id] && s.skipped).length,
    missed: plan.filter((s) => !done[s.id] && !s.skipped && s.date < today).length, workouts: ws.length, km: 0, runKm: 0, walkKm: 0, secs: 0, longest: 0, load: 0, hload: 0, noZones: 0 };
  for (const w of ws) {
    const km = movesKm(w);
    out.km += km; out.secs += w.secs || 0; out.load += w.load || 0;
    const h = heartLoad(w); if (h != null) out.hload += h; else if (w.secs) out.noZones++;
    if (KINDS[w.kind]?.running) out.runKm += km;
    if (KINDS[w.kind]?.walking) out.walkKm += km;
    out.longest = Math.max(out.longest, km);
  }
  ["km", "runKm", "walkKm", "longest"].forEach((k) => { out[k] = r2(out[k]); });
  const due = plan.filter((s) => s.date < today || done[s.id]).length;
  out.rate = due ? Math.round((out.done / due) * 100) : null;
  return out;
}
// The last `n` weeks, oldest first, ending with this one.
export function weekSeries(workouts, sessions, today, n = 8, custom = []) {
  const now = weekStart(today);
  return Array.from({ length: n }, (_, i) => weekStats(workouts, sessions, addDays(now, -7 * (n - 1 - i)), today, custom));
}
export const JUMP = 1.3; // a week more than 30% above the three before it is a quick jump
// The last full week vs the three before it (needs some volume before): { pct } or null.
export function loadJump(weeks) {
  const full = weeks.slice(0, -1); if (full.length < 4) return null;
  const last = full[full.length - 1], before = full.slice(-4, -1), avg = before.reduce((a, w) => a + w.secs, 0) / 3;
  return avg > 0 && last.secs > JUMP * avg ? { pct: Math.round((last.secs / avg - 1) * 100), from: last.from } : null;
}
export const longestSince = (workouts, from) => r2(Math.max(0, ...workouts.filter((w) => w.date >= from).map(movesKm)));

// Paces over time for runs (fastest first never assumed): [{ date, pace, hr, km }].
export const paceTrend = (workouts) => workouts.filter((w) => KINDS[w.kind]?.running && w.km > 0 && w.secs > 0)
  .map((w) => ({ date: w.date, pace: w.pace || Math.round(w.secs / w.km), hr: w.hr || null, km: w.km })).sort((a, b) => a.date.localeCompare(b.date));
// Heart-rate recovery is only comparable between similar sessions: those within 30% of the latest one's distance.
export function hrrTrend(workouts) {
  const all = workouts.filter((w) => w.hrr > 0 && w.km > 0).sort((a, b) => a.date.localeCompare(b.date));
  const last = all[all.length - 1]; if (!last) return [];
  return all.filter((w) => Math.abs(w.km - last.km) / last.km <= 0.3).map((w) => ({ date: w.date, hrr: w.hrr, km: w.km }));
}
// Time in each heart-rate zone, when the workouts carry it ({ zones: [secs z1..z5] }); null when none do.
export function zoneMix(workouts) {
  const ws = workouts.filter((w) => Array.isArray(w.zones) && w.zones.length === 5); if (!ws.length) return null;
  const sum = [0, 0, 0, 0, 0]; ws.forEach((w) => w.zones.forEach((s, i) => { sum[i] += s || 0; }));
  const all = sum.reduce((a, b) => a + b, 0);
  return all ? sum.map((s) => Math.round((s / all) * 100)) : null;
}

// ---------- the race ----------
export const ESTIMATE_MIN_KM = 10, ESTIMATE_WEEKS = 8, RIEGEL = 1.06;
// A finish time is only estimated from a continuous session of 10 km or more in the last 8 weeks (Riegel's
// formula); short-run pace says little about 21.1 km. { secs, from } or { why }.
export function finishEstimate(workouts, km, today) {
  const since = addDays(today, -7 * ESTIMATE_WEEKS);
  const long = workouts.filter((w) => w.date >= since && KINDS[w.kind]?.running && w.km >= ESTIMATE_MIN_KM && w.secs > 0).sort((a, b) => b.km - a.km)[0];
  if (!long) return { why: `An estimate needs a run or run-walk of ${ESTIMATE_MIN_KM} km or more in the last ${ESTIMATE_WEEKS} weeks.` };
  return { secs: Math.round(long.secs * (km / long.km) ** RIEGEL), from: long };
}
export function raceView(goal, workouts, today) {
  if (!goal) return null;
  const km = goal.km || HALF_KM;
  return { name: goal.event || "Race", km, date: okDate(goal.date) ? goal.date : null, cutoff: goal.cutoff || null,
    daysLeft: okDate(goal.date) ? dayNum(goal.date) - dayNum(today) : null,
    longest: longestSince(workouts, addDays(today, -28)), best: longestSince(workouts, "0000-00-00"), estimate: finishEstimate(workouts, km, today) };
}

// ---------- milestones: worked out from the workouts, so each is earned once and goes if its workout goes ----------
export function milestones(workouts, sessions = [], today = "9999-12-31", custom = []) {
  const ws = [...workouts].sort((a, b) => a.date.localeCompare(b.date) || (a.created || 0) - (b.created || 0)), out = [];
  const first = (key, label, test) => { const w = ws.find(test); if (w) out.push({ key, label, date: w.date, workout: w.id }); };
  first("first-run", "First run", (w) => KINDS[w.kind]?.running);
  first("5k", "First 5 km in one go", (w) => movesKm(w) >= 5);
  first("10k", "First 10 km in one go", (w) => movesKm(w) >= 10);
  first("half", "First 21.1 km", (w) => movesKm(w) >= HALF_KM);
  // A full week: at least 3 sessions planned and every one done.
  const weeks = [...new Set(sessions.map((s) => weekStart(s.date)))].sort();
  const full = weeks.find((m) => addDays(m, 6) < today && (({ planned, done }) => planned >= 3 && done === planned)(weekStats(ws, sessions, m, today, custom)));
  if (full) out.push({ key: "full-week", label: "Every planned session done in a week", date: addDays(full, 6) });
  let best = 0, pb = null;
  for (const w of ws) if (movesKm(w) > best) { best = movesKm(w); pb = w; }
  if (pb && ws.filter((w) => movesKm(w) > 0).length > 1) out.push({ key: "longest", label: `Longest session: ${r2(best)} km`, date: pb.date, workout: pb.id });
  return out;
}

// ---------- suggestions: proposed, explained, never applied without a yes ----------
export const FATIGUE_HIGH = 4, GROW_RATE = 85, HOLD_OVER = 1.3, EASE = 0.8;
const fatigueOf = (ws) => ws.filter((w) => w.fatigue >= 1);
// { key, kind: ease|review|hold|grow, title, why, changes: [{ id, patch }] }. `key` lets a "no" stick.
export function advise({ sessions, workouts, today, custom = [], dismissed = [] }) {
  const out = [], ahead = sessions.filter((s) => s.date >= today && !s.skipped).sort((a, b) => a.date.localeCompare(b.date));
  const nextWeek = ahead.filter((s) => s.date < addDays(today, 7) && typeOf(s.type, custom).kind !== "rest" && typeOf(s.type, custom).kind !== "strength");
  const recent = workouts.filter((w) => w.date >= addDays(today, -10) && w.date <= today).sort((a, b) => b.date.localeCompare(a.date));
  const tired = fatigueOf(recent).slice(0, 3), sore = recent.some((w) => w.pain);
  const ease = (s) => ({ id: s.id, patch: { ...(s.km ? { km: Math.round(s.km * EASE * 10) / 10 } : {}), ...(s.mins ? { mins: Math.round(s.mins * EASE) } : {}), intensity: "easy" } });
  if (sore || tired.filter((w) => w.fatigue >= FATIGUE_HIGH).length >= 2) {
    out.push({ key: `ease_${today}`, kind: "ease", title: "Ease off this week",
      why: sore ? "You noted pain on a recent session. Easier sessions give it time; if it keeps hurting, see a doctor or physio." : "Two of your recent sessions felt very hard. Cutting this week by about 20% lets your body catch up.",
      changes: nextWeek.map(ease) });
  }
  const past = sessions.filter((s) => s.date < today && s.date >= addDays(today, -14) && counts(s, custom)), done = doneMap(workouts, sessions);
  const missed = past.filter((s) => !done[s.id] && !s.skipped);
  if (missed.length >= 3) {
    out.push({ key: `review_${weekStart(today)}`, kind: "review", title: "Make next week lighter",
      why: `${missed.length} sessions in the last two weeks didn't happen. That's normal life, but jumping back in at full size is how people get hurt. Trimming next week makes it easier to restart.`,
      changes: nextWeek.map(ease) });
  }
  const longest = longestSince(workouts, addDays(today, -28)), nextLong = ahead.find((s) => s.km && s.date < addDays(today, 14));
  if (nextLong && longest > 0 && nextLong.km > longest * HOLD_OVER) {
    const km = Math.round(longest * 1.1 * 10) / 10;
    out.push({ key: `hold_${nextLong.id}_${nextLong.km}`, kind: "hold", title: `Shorten ${nextLong.date}'s long session to ${km} km`,
      why: `It's planned at ${nextLong.km} km, but your longest in the last 4 weeks is ${longest} km. About 10% more at a time is safer.`, changes: [{ id: nextLong.id, patch: { km } }] });
  }
  const rate = past.length >= 5 ? Math.round(((past.length - missed.length) / past.length) * 100) : 0;
  const easy = tired.length >= 2 && tired.every((w) => w.fatigue <= 2);
  if (!out.length && rate >= GROW_RATE && easy && nextLong) {
    const km = Math.round(nextLong.km * 1.1 * 10) / 10;
    if (longest > 0 && km <= longest * HOLD_OVER) out.push({ key: `grow_${nextLong.id}_${nextLong.km}`, kind: "grow", title: `Add a little to ${nextLong.date}'s long session (${km} km)`,
      why: `You did ${rate}% of the last two weeks and the sessions felt easy. A 10% step is a gentle one. Saying no is fine: your long-run table stays as you typed it.`, changes: [{ id: nextLong.id, patch: { km } }] });
  }
  return out.filter((a) => !dismissed.includes(a.key) && a.changes.length);
}
export const applyChanges = (sessions, changes, now) => sessions.map((s) => { const c = changes.find((x) => x.id === s.id); return c ? { ...s, ...c.patch, updated: now } : s; });

// ---------- the rest of the app ----------
// Runs typed through the weight entry form (entries.run) count too, unless a workout is the same run.
// With the plan's `sessions`, such a run ticks off the one open session that day it fits (as a COROS import
// would pick it); worked out when drawing, never stored. Two or more that fit: the week asks which (trainui).
export function withEntryRuns(workouts, entries, pid, { sessions = [], custom = [] } = {}) {
  const mine = workouts.filter((w) => w.person === pid);
  const extra = entries.filter((e) => e.person === pid && e.run?.km > 0).map((e) => ({ ...e.run, id: `entry:${e.id}`, person: pid, date: e.date, kind: e.run.kind || guessKind(e.run), source: "entry" }))
    .filter((r) => !findDuplicate(r, mine));
  const out = [...mine];
  for (const r of extra) { const pick = sessions.length ? matchSession(r, sessions, out, custom).pick : null; out.push(pick ? { ...r, session: pick } : r); }
  return out;
}
// Entries as the read-only pages see them (fitness score, weekly minutes, mood, calories): each day's workouts
// fold into that day's entry: the longest run becomes its run (if it had none) and the minutes add up.
export function withWorkouts(entries, workouts) {
  const byDay = new Map();
  for (const w of workouts) { if (!okDate(w.date) || !w.person) continue; const k = `${w.person}_${w.date}`; (byDay.get(k) || byDay.set(k, []).get(k)).push(w); }
  const out = entries.map((e) => {
    const ws = byDay.get(`${e.person}_${e.date}`); if (!ws) return e;
    byDay.delete(`${e.person}_${e.date}`);
    const fresh = ws.filter((w) => !(e.run && findDuplicate({ ...w, id: "x" }, [{ ...e.run, id: "e", person: e.person, date: e.date }])));
    return fold(e, fresh);
  });
  for (const [k, ws] of byDay) { const [person, date] = [k.slice(0, k.lastIndexOf("_")), k.slice(k.lastIndexOf("_") + 1)]; out.push(fold({ person, date, virtual: true }, ws)); }
  return out;
}
function fold(e, ws) {
  if (!ws.length) return e;
  const mins = ws.reduce((a, w) => a + Math.round((w.secs || 0) / 60), 0);
  const run = [...ws].filter((w) => KINDS[w.kind]?.running && w.km > 0 && w.secs > 0).sort((a, b) => b.km - a.km)[0];
  const out = { ...e, minutes: (typeof e.minutes === "number" ? e.minutes : 0) + mins };
  if (!e.run && run) { const { id, person, date, session, note, fatigue, pain, created, updated, key, ...nums } = run; out.run = nums; }
  return out;
}
