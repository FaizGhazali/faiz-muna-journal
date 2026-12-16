// Calendar (built 16 Dec 2026 from Calendar.html / the calendar prompt): "What's on this day?" in one glance.
// Pure rules only (no DOM, Firestore or localStorage), tested in tests/calendar.test.mjs: real dates and the month
// grid, the #calendar/<date> address, repeats expanded only over the asked window, checking a plan before it's saved,
// who may change it, the one indexed projection the grid, the day list and the agenda all read, and backup restore.
// Today and now are always passed in, never read here.
import { addDays, dayNum, pad } from "../core/util.js";

export const ZONE = "Asia/Kuala_Lumpur"; // Malaysia time: labelled wherever a time is shown
export const MAX = { title: 100, place: 140, note: 1000 };
export const REPEATS = ["none", "weekly", "monthly", "yearly"];
export const OWNERS = ["both", "p1", "p2"];
export const PEOPLE_IDS = ["p1", "p2"];
// Where a plan may link to (an allowlist: nothing else is ever opened), with the address it opens.
export const LINKS = {
  meals: { label: "Meals", hash: "#meals" }, stocky: { label: "Stocky shopping list", hash: "#stocky" },
  ledger: { label: "Ledger", hash: "#ledger" }, diary: { label: "Dearly", hash: "#diary" },
  grow: { label: "Grow", hash: "#grow" }, pursuits: { label: "Pursuits", hash: "#activities" }, running: { label: "Running", hash: "#train" },
};
export const SOURCES = ["event", "holiday", "grow", "ledger", "stocky"]; // the filter chips (Dearly shows on the day only)
export const DEFAULT_HOUR = "09:00";
export const MULTI_MAX_DAYS = 31; // a multi-day plan spans at most a month in v1
export const OCC_MAX = 500; // safety stop for any one expansion

// ---------- dates ----------
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export function isDate(s) {
  const m = DATE_RE.exec(s || ""); if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  return y >= 1900 && y <= 2200 && mo >= 1 && mo <= 12 && d >= 1 && d <= daysIn(y, mo);
}
export const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s || "");
export const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysIn = (y, m) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
const ymd = (s) => s.split("-").map(Number);
export const monthKey = (s) => s.slice(0, 7);
// Monday = 0 … Sunday = 6, from the date alone (no time zone involved).
export const weekday = (s) => ((dayNum(s) % 7) + 7 + 3) % 7; // 1970-01-01 was a Thursday
export const toDate = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

// Move a date by n months, keeping the day where it can: 31 Jan + 1 month = 28 (or 29) Feb.
export function shiftMonth(s, n) {
  const [y, m, d] = ymd(s), t = y * 12 + (m - 1) + n, ny = Math.floor(t / 12), nm = (t % 12) + 1;
  return toDate(ny, nm, Math.min(d, daysIn(ny, nm)));
}
// The month grid: Monday-first weeks covering the month, 4 to 6 of them; days outside the month come along.
export function monthGrid(month) {
  const [y, m] = month.split("-").map(Number), first = toDate(y, m, 1), last = toDate(y, m, daysIn(y, m));
  const from = addDays(first, -weekday(first)), to = addDays(last, 6 - weekday(last)), weeks = [];
  for (let d = from; d <= to; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  return { month, first, last, from, to, weeks };
}
// The civil date in Malaysia at `now` (ms): the boundary used for Malaysia-only schedules and holiday years.
export function malaysiaDate(now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

// ---------- the address ----------
// #calendar → today; #calendar/2026-12-16 → that day; anything impossible falls back to today (ok: false).
export const calHash = (date) => `#calendar/${date}`;
export const isCalHash = (h) => /^#calendar(\/|$)/.test(h || "");
export function parseCalHash(hash, today) {
  const m = /^#calendar(?:\/(.*))?$/.exec(hash || "");
  if (!m) return null;
  if (!m[1]) return { date: today, ok: true };
  return isDate(m[1]) ? { date: m[1], ok: true } : { date: today, ok: false };
}

// ---------- repeats ----------
// The dates a plan happens on inside [from, to]. Repeats are one series, worked out only for the window asked
// for; a day a month or year doesn't have (31 April, 29 February outside a leap year) is skipped, never moved.
export function occurrences(ev, from, to, max = OCC_MAX) {
  if (!ev || !isDate(ev.date) || from > to) return [];
  const rep = ev.repeat || "none";
  if (rep === "none") {
    const end = isDate(ev.endDate) && ev.endDate >= ev.date ? ev.endDate : ev.date;
    return end >= from && ev.date <= to ? [ev.date] : [];
  }
  if (ev.date > to) return [];
  const out = [], [y0, m0, d0] = ymd(ev.date);
  if (rep === "weekly") {
    const gap = dayNum(from) - dayNum(ev.date), skip = gap > 0 ? Math.ceil(gap / 7) : 0;
    for (let d = addDays(ev.date, skip * 7); d <= to && out.length < max; d = addDays(d, 7)) out.push(d);
  } else if (rep === "monthly") {
    const [fy, fm] = ymd(from), start = Math.max(0, (fy - y0) * 12 + (fm - m0) - 1);
    for (let i = start; out.length < max; i++) {
      const t = y0 * 12 + (m0 - 1) + i, y = Math.floor(t / 12), m = (t % 12) + 1, first = toDate(y, m, 1);
      if (first > to) break;
      if (d0 <= daysIn(y, m)) { const d = toDate(y, m, d0); if (d >= from && d <= to && d >= ev.date) out.push(d); }
    }
  } else if (rep === "yearly") {
    for (let y = Math.max(y0, ymd(from)[0]); y <= ymd(to)[0] && out.length < max; y++) {
      if (d0 > daysIn(y, m0)) continue;
      const d = toDate(y, m0, d0); if (d >= from && d <= to && d >= ev.date) out.push(d);
    }
  }
  return out;
}
// What the repeat does, said before saving.
export function repeatText(rep, date) {
  if (!isDate(date) || rep === "none" || !rep) return "";
  const [, m, d] = ymd(date), mon = MONTHS[m - 1];
  if (rep === "weekly") return `Every ${DAYS[weekday(date)]}.`;
  if (rep === "monthly") return d > 28 ? `On the ${ord(d)} of every month. Months without a ${ord(d)} are skipped.` : `On the ${ord(d)} of every month.`;
  if (rep === "yearly") return m === 2 && d === 29 ? "Every 29 February. Years without one are skipped." : `Every ${d} ${mon}.`;
  return "";
}
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ord = (n) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
const addHour = (t) => { const [h, m] = t.split(":").map(Number); return h >= 23 ? "23:59" : `${pad(h + 1)}:${pad(m)}`; };
export const endFor = (start) => (isTime(start) ? addHour(start) : "");

// ---------- checking a plan ----------
// Turns what was typed into the doc to save, or says what's wrong ({ errors: { field: text } }).
// `self` = the signed-in person (p1 / p2); `old` = the saved doc when editing (owner and createdBy stay as they were).
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const cleanNote = (s) => String(s ?? "").replace(/\r\n?/g, "\n").trim();
export function checkEvent(f, { self, old = null, now }) {
  const errors = {};
  if (!PEOPLE_IDS.includes(self)) return { errors: { form: "Sign in again to save plans." } };
  const title = clean(f.title), place = clean(f.place), note = cleanNote(f.note);
  if (!title) errors.title = "Give it a name.";
  else if (title.length > MAX.title) errors.title = `Keep the name under ${MAX.title} characters.`;
  if (place.length > MAX.place) errors.place = `Keep the place under ${MAX.place} characters.`;
  if (note.length > MAX.note) errors.note = `Keep notes under ${MAX.note} characters.`;
  if (!isDate(f.date)) errors.date = "Pick a real date.";
  const repeat = f.repeat || "none";
  if (!REPEATS.includes(repeat)) errors.repeat = "Pick how it repeats.";
  const multi = !!f.multi && repeat === "none";
  let endDate = f.date;
  if (multi) {
    if (!isDate(f.endDate)) errors.endDate = "Pick the last day.";
    else if (isDate(f.date) && f.endDate < f.date) errors.endDate = "The last day can't be before the first.";
    else if (isDate(f.date) && dayNum(f.endDate) - dayNum(f.date) >= MULTI_MAX_DAYS) errors.endDate = `Keep it under ${MULTI_MAX_DAYS} days.`;
    else endDate = f.endDate;
  }
  if (f.multi && repeat !== "none") errors.repeat = "A repeating plan is one day long.";
  const timed = !f.allDay && !multi;
  let start = "", end = "";
  if (timed) {
    if (!isTime(f.start)) errors.start = "Pick a start time.";
    if (!isTime(f.end)) errors.end = "Pick an end time.";
    else if (isTime(f.start) && f.end <= f.start) errors.end = "It has to end after it starts.";
    start = f.start || ""; end = f.end || "";
  }
  const owner = old ? old.owner : f.owner;
  if (!OWNERS.includes(owner)) errors.owner = "Pick who it's for.";
  else if (!old && owner !== "both" && owner !== self) errors.owner = "You can add a plan for both of you or for yourself.";
  let link = null;
  if (f.link) {
    const j = typeof f.link === "string" ? f.link : f.link.journal;
    if (!LINKS[j]) errors.link = "That link isn't one the journal knows.";
    else link = { journal: j };
  }
  if (Object.keys(errors).length) return { errors };
  const doc = {
    title, date: f.date, endDate, start, end, zone: ZONE, repeat, owner,
    createdBy: old ? old.createdBy : self, by: self, place, note, link,
    created: old?.created || now, updated: now,
  };
  return { errors: null, doc };
}
// Who may change a plan: a shared one either of you, a personal one only its owner. Unknown sign-in: nobody.
export const mayEdit = (ev, self) => PEOPLE_IDS.includes(self) && !!ev && (ev.owner === "both" || ev.owner === self);
export function ownerText(owner, nameOf) {
  if (owner === "both") return "Both of you";
  return `${nameOf(owner) || "One of you"}'s plan · both can see it, only ${nameOf(owner) || "they"} can change it`;
}

// A plan doc from a backup, ready to load back in, or null when it must be left alone: someone else's personal plan,
// or one already saved here under a different creator or owner. `by` becomes the person loading it.
export function restoreEvent(body, existing, self) {
  if (!PEOPLE_IDS.includes(self) || !body || typeof body !== "object") return null;
  if (!OWNERS.includes(body.owner) || !PEOPLE_IDS.includes(body.createdBy)) return null;
  if (body.owner !== "both" && body.owner !== self) return null;
  if (existing && (existing.owner !== body.owner || existing.createdBy !== body.createdBy)) return null;
  if (!existing && body.createdBy !== self) return null; // a new plan is made by whoever saves it: the other person loads theirs
  if (existing && !mayEdit(existing, self)) return null;
  const { errors, doc } = checkEvent({ ...body, multi: body.endDate && body.endDate !== body.date, allDay: !body.start, link: body.link?.journal || null },
    { self, old: existing || { owner: body.owner, createdBy: body.createdBy, created: body.created }, now: body.updated || body.created || 0 });
  if (errors) return null;
  return { ...doc, created: existing?.created || body.created || doc.created, updated: body.updated || doc.updated };
}

// ---------- overlaps ----------
// Timed plans for the same person that cross each other on `date` (a shared plan counts for both). A hint only.
const covers = (a, b) => a === "both" || b === "both" || a === b;
export function overlapsWith(ev, others, date) {
  if (!ev.start || !ev.end) return [];
  return others.filter((o) => o.id !== ev.id && o.start && o.end && covers(o.owner, ev.owner)
    && occurrences(o, date, date).length && o.start < ev.end && ev.start < o.end);
}

// ---------- one projection for everything on the calendar ----------
// Every source becomes { key, source, sourceId, date, endDate, start, end, title, subtitle, owner, status, actionKey }.
// Order inside a day: holidays, other all-day items, timed items by start, then title and key (stable).
const RANK = { holiday: 0 };
export function dayOrder(a, b) {
  const ra = RANK[a.source] ?? (a.start ? 2 : 1), rb = RANK[b.source] ?? (b.start ? 2 : 1);
  return ra - rb || (a.start || "").localeCompare(b.start || "") || a.title.localeCompare(b.title) || a.key.localeCompare(b.key);
}
// The calendar's own plans as projection items over [from, to] (repeats expanded, multi-day spans kept).
export function eventItems(events, from, to) {
  const out = [];
  for (const ev of events) for (const d of occurrences(ev, from, to)) {
    out.push({ key: `event:${ev.id}:${d}`, source: "event", sourceId: ev.id, date: d, endDate: ev.repeat === "none" ? ev.endDate || d : d,
      start: ev.start || "", end: ev.end || "", title: ev.title, subtitle: ev.place || "", owner: ev.owner, status: "", actionKey: "event", ev });
  }
  return out;
}
// One index for the visible window: date → items, sorted. Items are deduplicated by key (never by title), and a
// multi-day item sits on every day of it inside the window.
export function indexItems(items, from, to) {
  const seen = new Set(), byDay = new Map();
  for (const it of items) {
    if (!it || !it.key || seen.has(it.key) || !isDate(it.date)) continue;
    seen.add(it.key);
    const last = isDate(it.endDate) && it.endDate > it.date ? it.endDate : it.date;
    for (let d = it.date < from ? from : it.date, n = 0; d <= last && d <= to && n < 62; d = addDays(d, 1), n++) {
      if (!byDay.has(d)) byDay.set(d, []);
      byDay.get(d).push(it);
    }
  }
  for (const list of byDay.values()) list.sort(dayOrder);
  return byDay;
}
// The filters: which sources show. Hidden ones are counted so the day can say "2 hidden · Show all".
export const sourceOf = (it) => (it.source === "running" || it.source === "pursuits" ? "grow" : it.source);
export function visible(list, hidden) {
  const shown = (list || []).filter((it) => !hidden.includes(sourceOf(it)));
  return { shown, hidden: (list || []).length - shown.length };
}
// The agenda: the visible month's days that have something, in order, each with its items.
export function agenda(byDay, from, to, hidden = []) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) { const v = visible(byDay.get(d), hidden).shown; if (v.length) out.push({ date: d, items: v }); }
  return out;
}
// Up to four source dots for a grid day, in filter order.
export function dotsOf(list, hidden = []) {
  const got = new Set(visible(list, hidden).shown.map(sourceOf));
  return SOURCES.filter((s) => got.has(s)).slice(0, 4);
}
// The next day from `date` (exclusive) that has something visible, within `days`.
export function nextBusy(byDay, date, to, hidden = []) {
  for (let d = addDays(date, 1); d <= to; d = addDays(d, 1)) if (visible(byDay.get(d), hidden).shown.length) return d;
  return null;
}

// Bounded reads: a plan matters to the window [from, to] when it ends on or after `from` (a long one that started
// earlier included) or repeats. Two queries in the app give these; this merges them without doubles.
export function mergeById(...lists) {
  const m = new Map();
  for (const l of lists) for (const d of l || []) m.set(d.id, d);
  return [...m.values()];
}
export const inWindow = (ev, from, to) => occurrences(ev, from, to, 1).length > 0;
