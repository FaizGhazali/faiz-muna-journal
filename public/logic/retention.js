// Retention (decision 06, docs/implementation-handoffs/06-retention): coming back after a break is as simple as one
// action today. Pure rules only, nothing stored here; tests in tests/retention.test.mjs.
// - Who I'm becoming: an optional label in your own words linked to one of your own habits, and how many of that
//   habit's planned days were logged over the last 7 or 28 days (rest days left out, extra logs kept apart, nothing
//   to catch up on).
// - Hidden memories: diary entries the writer took out of lookbacks (On this day, Mood, Calendar, chapters, Today).
//   The original stays readable and in the household backup; only resurfacing stops.
// - Chapters / Year in Review: the visible entries grouped by month and year, worked out when drawing.
// - Milestones: the first logged day and the most logged in seven days, from the habit's own complete history.
// Saved shape (prefs/{person}.retention, the person's own): { identity: { label, habitId } | null, hiddenIds: [diary ids],
// reminders: boolean }. Missing = no identity, nothing hidden, reminders off.
import { addDays } from "../core/util.js";
import { isScheduled } from "./suggest.js";
import { dayState, habitStart } from "./habits.js";
import { onThisDay, live } from "./diary.js";

export const LABEL_MAX = 60;   // "I'm becoming …" in your own words
export const PERIODS = [7, 28]; // the two windows shown
export const RECORD_DAYS = 7;  // "most logged in seven days"
export const RECORD_MIN = 2;   // a record worth announcing on Today (one log in a week isn't news)
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[\w-]{1,64}$/;

// ---------- saved settings ----------
const cleanLabel = (s) => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
const validIds = (xs) => [...new Set((Array.isArray(xs) ? xs : []).filter((x) => typeof x === "string" && ID.test(x)))];

/** The saved retention field, tidied. Anything malformed reads as nothing set (identity null, nothing hidden, off). */
export function cleanRetention(raw) {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const id = r.identity && typeof r.identity === "object" ? r.identity : null;
  const label = id ? cleanLabel(id.label) : "";
  const identity = id && label && label.length <= LABEL_MAX && typeof id.habitId === "string" && ID.test(id.habitId) ? { label, habitId: id.habitId } : null;
  return { identity, hiddenIds: validIds(r.hiddenIds), reminders: r.reminders === true };
}

/** What a person's prefs doc says about their hidden memories. `doc` = undefined while it hasn't loaded (or failed),
 *  null when there's none. Unknown or malformed = not known, so their lookbacks are held back (fail closed). */
export function memoryState(doc) {
  if (doc === undefined) return { known: false, hidden: new Set() };
  const r = doc?.retention;
  if (r == null) return { known: true, hidden: new Set() };
  if (typeof r !== "object" || Array.isArray(r) || (r.hiddenIds !== undefined && !Array.isArray(r.hiddenIds))) return { known: false, hidden: new Set() };
  return { known: true, hidden: new Set(validIds(r.hiddenIds)) };
}

/** Checks an identity before saving: a label 1–LABEL_MAX characters and one of your own habits that's going.
 *  Returns { identity } or { error, field }. Never matches a habit by title. */
export function checkIdentity(label, habit, self) {
  const l = cleanLabel(label);
  if (!l) return { error: "Give it a name in your own words.", field: "label" };
  if (l.length > LABEL_MAX) return { error: `Keep it to ${LABEL_MAX} characters.`, field: "label" };
  if (!habit) return { error: "Pick one of your habits.", field: "habit" };
  if (habit.type !== "habit" || !self || habit.owner !== self) return { error: "Pick one of your own habits.", field: "habit" };
  if (habit.status !== "active") return { error: "That habit isn't going right now. Pick one that is.", field: "habit" };
  return { identity: { label: l, habitId: habit.id } };
}

/** The new retention field after one change: { identity } (null clears it), { hide: id }, { unhide: id }, { reminders }.
 *  Everything else stays as saved; hidden ids are never trimmed to fit. */
export function retentionPatch(cur, change) {
  const r = cleanRetention(cur);
  let hidden = r.hiddenIds;
  if (change.hide && ID.test(change.hide) && !hidden.includes(change.hide)) hidden = [...hidden, change.hide];
  if (change.unhide) hidden = hidden.filter((x) => x !== change.unhide);
  return {
    identity: "identity" in change ? (change.identity ? cleanRetention({ identity: change.identity }).identity : null) : r.identity,
    hiddenIds: hidden,
    reminders: "reminders" in change ? change.reminders === true : r.reminders,
  };
}

/** Restoring a backup: hides already set stay and the backup's own valid ones join them (never fewer hidden), reminders
 *  stay as they are now (an older backup can never switch them on), and an identity set now wins. */
export function keepRetention(body, existing) {
  if (!body || typeof body !== "object") return body;
  const cur = existing?.retention, old = body.retention;
  if (cur == null && old == null) return body;
  const c = cleanRetention(cur), o = cleanRetention(old);
  return { ...body, retention: { identity: cur?.identity ? c.identity : o.identity, hiddenIds: [...new Set([...c.hiddenIds, ...o.hiddenIds])], reminders: cur != null ? c.reminders : false } };
}

// ---------- which memories may come back ----------
/** Diary entries allowed in lookbacks: the writer's hidden state is known and doesn't hide it, and it isn't dated after
 *  today. `stateOf(person)` → memoryState(). Deleted entries are left as they are (each reader already drops them). */
export function visibleMemories(list, stateOf, today) {
  const cache = new Map();
  const st = (p) => { if (!cache.has(p)) cache.set(p, stateOf(p)); return cache.get(p); };
  return (list || []).filter((e) => {
    if (!e || !ISO.test(e.date || "") || (today && e.date > today)) return false;
    const s = st(e.person);
    return s.known && !s.hidden.has(e.id);
  });
}

// ---------- Who I'm becoming ----------
const ended = (h) => (h.status === "done" || h.status === "archived") && h.doneOn ? h.doneOn : "";
/** Whether a day was one of the habit's planned days, by its current schedule (days of the week), start and end. */
export function plannedOn(h, date) {
  const start = habitStart(h), end = ended(h);
  if (start && date < start) return false;
  if (end && date > end) return false;
  if (h.status === "paused" || h.status === "inbox") return false;
  return isScheduled(h, date);
}

/** The last `days` days through today for one habit: each day is hit (logged on a planned day), planned (no log),
 *  today (planned, not logged yet), rest (skipped: left out of the plan), extra (logged on a day off the plan, kept apart)
 *  or off. planned counts today until it's rested, so one tap today moves the count straight away. */
export function progress(h, logs, today, days = 28) {
  const from = addDays(today, -(days - 1)), out = [];
  let planned = 0, logged = 0, rest = 0, extra = 0;
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const s = dayState(h, logs, d, today), plan = plannedOn(h, d);
    let state;
    if (s === "done") { if (plan) { state = "hit"; planned++; logged++; } else { state = "extra"; extra++; } }
    else if (s === "skip") { state = plan ? "rest" : "off"; if (plan) rest++; }
    else if (plan && d === today) { state = "today"; planned++; }
    else if (plan) { state = "planned"; planned++; }
    else state = "off";
    out.push({ date: d, state });
  }
  const now = out[out.length - 1]?.state;
  return { from, to: today, days: out, planned, logged, rest, extra, today: now === "hit" ? "done" : now === "rest" ? "rest" : now === "today" ? "open" : now === "extra" ? "done" : "off" };
}

// ---------- milestones ----------
const doneDates = (h, logs, today) => Object.keys(logs || {}).filter((d) => ISO.test(d) && d <= today && logs[d]?.done?.includes(h.id)).sort();

/** The habit's first logged day and its most logged in RECORD_DAYS consecutive days (the earliest such window wins a tie),
 *  only from history known to be complete. null when it isn't (nothing is claimed from part of the record). */
export function milestones(h, logs, today, complete) {
  if (!complete || !h) return null;
  const dates = doneDates(h, logs, today), first = dates[0] || null;
  const start = [habitStart(h), first].filter(Boolean).sort()[0];
  let best = null;
  if (start && addDays(start, RECORD_DAYS - 1) <= today) {
    const set = new Set(dates);
    for (let a = start; addDays(a, RECORD_DAYS - 1) <= today; a = addDays(a, 1)) {
      let n = 0;
      for (let i = 0; i < RECORD_DAYS; i++) if (set.has(addDays(a, i))) n++;
      if (n && (!best || n > best.count)) best = { from: a, to: addDays(a, RECORD_DAYS - 1), count: n };
    }
  }
  return { first, best, dates };
}

/** Something new today worth one optional card: the very first log is today, or the seven days ending today beat every
 *  earlier complete seven days (a tie isn't new). null otherwise. */
export function newMilestone(h, logs, today, complete) {
  const m = milestones(h, logs, today, complete);
  if (!m) return null;
  if (m.first === today) return { kind: "first", date: today };
  if (!m.best) return null;
  const set = new Set(m.dates), from = addDays(today, -(RECORD_DAYS - 1));
  let now = 0;
  for (let i = 0; i < RECORD_DAYS; i++) if (set.has(addDays(from, i))) now++;
  if (now < RECORD_MIN || !set.has(today)) return null;
  const before = milestones(h, Object.fromEntries(Object.entries(logs).filter(([d]) => d < today)), addDays(today, -1), true);
  return !before?.best || now > before.best.count ? { kind: "record", date: today, count: now } : null;
}

// ---------- chapters and Year in Review ----------
const byDate = (a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id));
/** Visible, live entries through today by year (newest year first) and month (in order); empty months left out.
 *  The current year is marked partial (it runs through today). */
export function chapters(list, today) {
  const years = new Map();
  for (const e of live(list || []).filter((e) => ISO.test(e.date || "") && e.date <= today).sort(byDate)) {
    const y = e.date.slice(0, 4), m = e.date.slice(0, 7);
    if (!years.has(y)) years.set(y, new Map());
    const ms = years.get(y);
    if (!ms.has(m)) ms.set(m, []);
    ms.get(m).push(e);
  }
  return [...years.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([year, ms]) => ({
    year, partial: year === today.slice(0, 4),
    months: [...ms.entries()].map(([month, es]) => ({ month, count: es.length, entries: es })),
    count: [...ms.values()].reduce((n, es) => n + es.length, 0),
  }));
}
/** One month's visible entries in date order. */
export const chapterOf = (list, month, today) => chapters(list, today).flatMap((y) => y.months).find((m) => m.month === month) || null;

/** Today's anniversary: the newest visible entry from an earlier year on this month and day (29 Feb shows on 28 Feb). */
export const anniversary = (list, today) => onThisDay(list || [], today)[0] || null;

// ---------- the one optional Today card ----------
/** At most one card, only with reminders on: today's anniversary first, then a new first or record. Dismissed keys
 *  (`{ key: date }`) hide it for that date only; nothing missed is queued for later. */
export function todayCard({ reminders, self, today, memory, milestone, habit, dismissed = {} }) {
  if (!reminders || !self) return null;
  const items = [];
  if (memory) items.push({ kind: "anniversary", key: `${self}|anniversary|${memory.id}|${today}`, entry: memory });
  if (milestone && habit) items.push({ kind: milestone.kind, key: `${self}|${milestone.kind}|${habit.id}|${today}`, habit, milestone });
  return items.find((c) => dismissed[c.key] !== today) || null;
}
/** Dismissals kept only for today (older dates drop out). */
export const cleanDismissed = (map, today) => Object.fromEntries(Object.entries(map && typeof map === "object" ? map : {}).filter(([k, d]) => typeof k === "string" && d === today));
