// Running plan: training types, scheduled sessions, workouts and what they add up to. Pure: no DOM, no
// Firestore, no localStorage, "today" is passed in. Tests: tests/training.test.mjs.
//
// Shapes (see CLAUDE.md, Running plan):
//   type     { id, name, kind, about?, intensity, zone?, custom?, archived?, created?, updated? }
//   session  { id, plan, type, date, time?, km?, mins?, pace?, zone?, intervals?: { run, walk, reps }, intensity?,
//              note?, optional?, skipped?, week?, created, updated }          (prefs/{person}.training.sessions)
//   workout  { id, person, date, time?, kind, type?, session?, km?, secs?, pace?, effort?, best?, hr?, hrMax?, hrr?,
//              kcal?, load?, power?, cadence?, stride?, ground?, fatigue?, pain?, note?, source, key?, pic?,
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

// ---------- the half-marathon starting plan ----------
export const HALF_KM = 21.1;
export const PLAN_WEEKS = 24;     // when there's no race date yet
export const MAX_WEEKS = 52;
export const LONG_FROM_KM = 3;    // first long session: a little past the latest 2.42 km
export const LONG_GROW = 0.1;     // the long session grows about 10% a week...
export const CUTBACK_EVERY = 4;   // ...but every 4th week is easier (80%), to absorb the work
export const CUTBACK = 0.8;
export const LONG_PEAK_KM = 18;   // the longest before race day; the race itself covers the rest
export const TAPER_WEEKS = 2;
// Monday to Sunday: run-walk, walk, run-walk, strength, run-walk, rest (optional walk), long run-walk.
export const WEEK = ["runwalk", "walk", "runwalk", "strength", "runwalk", "rest", "long"];

// Run / walk minutes for week w (0-based): 1 min run / 2 min walk at first, growing slowly.
export function intervalsFor(w) {
  const run = Math.min(8, 1 + 0.5 * Math.floor(w / 2)), walk = run >= 5 ? 1 : run >= 2.5 ? 1.5 : 2;
  const mins = Math.min(45, 25 + w);
  return { run, walk, reps: Math.max(1, Math.round(mins / (run + walk))) };
}
// The long session's km for each week (0-based) of `weeks`.
export function longKm(weeks) {
  const out = [], build = Math.max(1, weeks - TAPER_WEEKS);
  let km = LONG_FROM_KM;
  for (let w = 0; w < weeks; w++) {
    if (w >= build) { out.push(Math.round(out[build - 1] * (w === weeks - 1 ? 0.4 : 0.6) * 10) / 10); continue; }
    const cut = (w + 1) % CUTBACK_EVERY === 0;
    out.push(Math.round(Math.min(LONG_PEAK_KM, cut ? km * CUTBACK : km) * 10) / 10);
    if (!cut) km = Math.min(LONG_PEAK_KM, km * (1 + LONG_GROW));
  }
  return out;
}
// Every session of a new plan, from the Monday on or after `start`. With a race date, the plan ends on it.
export function halfPlan({ plan, start, race, now = 0 }) {
  const from = weekday(start) ? addDays(weekStart(start), 7) : start;
  const weeks = race && race > from ? Math.max(4, Math.min(MAX_WEEKS, Math.ceil((dayNum(race) - dayNum(from) + 1) / 7))) : PLAN_WEEKS;
  const longs = longKm(weeks), out = [];
  for (let w = 0; w < weeks; w++) {
    const iv = intervalsFor(w);
    WEEK.forEach((type, d) => {
      const date = addDays(from, w * 7 + d);
      if (race && date >= race) return;
      const s = { id: `${plan}_${date}_${type}`, plan, type, date, week: w + 1, created: now, updated: now };
      if (type === "runwalk") Object.assign(s, { intervals: iv, mins: Math.round(iv.reps * (iv.run + iv.walk)), zone: 2, intensity: "easy" });
      if (type === "walk") Object.assign(s, { mins: 30 + Math.min(15, w), zone: 1, intensity: "easy" });
      if (type === "strength") Object.assign(s, { mins: 20, intensity: "easy" });
      if (type === "rest") Object.assign(s, { optional: true, note: "Rest, or an easy walk of up to 30 minutes." });
      if (type === "long") Object.assign(s, { km: longs[w], intervals: { ...iv, reps: null }, zone: 2, intensity: "easy" });
      if (s.intervals?.reps === null) delete s.intervals.reps;
      out.push(s);
    });
  }
  if (race) out.push({ id: `${plan}_${race}_race`, plan, type: "race", date: race, km: HALF_KM, created: now, updated: now });
  return out;
}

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
    else if (out[k] !== v && !conflicts.includes(k)) conflicts.push(k);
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
  w.kind = guessKind(w);
  w.key = workoutKey(w);
  return { workout: w, worked };
}

// ---------- which session a workout belongs to ----------
const FITS = { run: ["run", "runwalk"], runwalk: ["runwalk", "run"], walk: ["walk"], cross: ["cross"], strength: ["strength"], rest: [] };
const fits = (w, s, custom) => (FITS[w.kind] || []).includes(typeOf(s.type, custom).kind);
// The workout already ticking each session off: { <session id>: workout }.
export const doneMap = (workouts) => Object.fromEntries(workouts.filter((w) => w.session).map((w) => [w.session, w]));
export const NEAR_DAYS = 2;
// { pick } when exactly one open session that day fits; else { options } to ask about (never guessed).
export function matchSession(w, sessions, workouts, custom = []) {
  const done = doneMap(workouts.filter((x) => x.id !== w.id)), open = sessions.filter((s) => !done[s.id] && !s.skipped && fits(w, s, custom));
  const same = open.filter((s) => s.date === w.date);
  if (same.length === 1) return { pick: same[0].id, options: same };
  if (same.length > 1) return { options: same, why: "More than one session that day fits." };
  const near = open.filter((s) => Math.abs(dayNum(s.date) - dayNum(w.date)) <= NEAR_DAYS).sort((a, b) => Math.abs(dayNum(a.date) - dayNum(w.date)) - Math.abs(dayNum(b.date) - dayNum(w.date)));
  return { options: near, why: near.length ? "Nothing planned that day. Was it one of these?" : "" };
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
const counts = (s, custom) => !s.optional && typeOf(s.type, custom).kind !== "rest";
// One week (Monday `from`): planned vs done, distances, longest single session.
export function weekStats(workouts, sessions, from, today, custom = []) {
  const to = addDays(from, 6), done = doneMap(workouts);
  const ws = workouts.filter((w) => w.date >= from && w.date <= to);
  const plan = sessions.filter((s) => s.date >= from && s.date <= to && counts(s, custom));
  const out = { from, to, planned: plan.length, done: plan.filter((s) => done[s.id]).length, skipped: plan.filter((s) => !done[s.id] && s.skipped).length,
    missed: plan.filter((s) => !done[s.id] && !s.skipped && s.date < today).length, workouts: ws.length, km: 0, runKm: 0, walkKm: 0, secs: 0, longest: 0, load: 0 };
  for (const w of ws) {
    const km = movesKm(w);
    out.km += km; out.secs += w.secs || 0; out.load += w.load || 0;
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
  const past = sessions.filter((s) => s.date < today && s.date >= addDays(today, -14) && counts(s, custom)), done = doneMap(workouts);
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
    if (km <= LONG_PEAK_KM && longest > 0 && km <= longest * HOLD_OVER) out.push({ key: `grow_${nextLong.id}_${nextLong.km}`, kind: "grow", title: `Add a little to ${nextLong.date}'s long session (${km} km)`,
      why: `You did ${rate}% of the last two weeks and the sessions felt easy. A 10% step is a gentle one. Saying no is fine: the plan already grows on its own.`, changes: [{ id: nextLong.id, patch: { km } }] });
  }
  return out.filter((a) => !dismissed.includes(a.key) && a.changes.length);
}
export const applyChanges = (sessions, changes, now) => sessions.map((s) => { const c = changes.find((x) => x.id === s.id); return c ? { ...s, ...c.patch, updated: now } : s; });

// ---------- the rest of the app ----------
// Runs typed through the weight entry form (entries.run) count too, unless a workout is the same run.
export function withEntryRuns(workouts, entries, pid) {
  const mine = workouts.filter((w) => w.person === pid);
  const extra = entries.filter((e) => e.person === pid && e.run?.km > 0).map((e) => ({ ...e.run, id: `entry:${e.id}`, person: pid, date: e.date, kind: e.run.kind || guessKind(e.run), source: "entry" }))
    .filter((r) => !findDuplicate(r, mine));
  return [...mine, ...extra];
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
