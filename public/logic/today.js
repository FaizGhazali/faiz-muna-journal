// Today (decision 02, handoff docs/implementation-handoffs/02-today): the app-wide "What deserves my attention now?"
// page at #today, separate from Grow's Today (#grow). Pure rules only (no DOM, Firestore or localStorage), tested in
// tests/today.test.mjs: which candidates are eligible, the one priority, Later / Dismiss today, each person's My Today
// choices (opening page, two shortcuts, up to three favourite cards) and which page a launch opens.
// Nothing here is stored but the person's own choices (prefs/{person}.today) and, on the phone, opaque keys of
// what they set aside today. Titles, amounts and event details are never persisted.
import { addDays, dayNum } from "../core/util.js";
import { monthBills, monthOf, paidKey } from "./moneyplan.js";

// ---------- candidates ----------
// One candidate: { key, tier, at (ms, for ordering; null = no time), kind, title, reason, destination, ...extra }.
// Tiers, most urgent first. A candidate's key is stable for its occurrence (bill:<id>_<pay month>, event:<id>:<date>).
export const TIERS = { bill: 1, event: 2, plan: 3, goal: 4, optional: 5 };
export const SOON_MIN = 60; // a timed Calendar plan within this many minutes is "imminent"
export const LATER_MS = 60 * 60 * 1000;

const msOf = (day, time = "00:00") => { const [y, m, d] = day.split("-").map(Number), [hh, mm] = time.split(":").map(Number); return new Date(y, m - 1, d, hh, mm).getTime(); };
const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** Tier 1: this pay month's unpaid bills (every bucket, not only debt) that are overdue or due today. Only the current
 *  pay month: an older one is never brought back. No plan read yet is the caller's business (readiness). */
export function billCandidates(commitments, paid, day, pay = 1) {
  const m = monthOf(day, pay);
  return monthBills(commitments || [], paid || {}, m, pay).filter((r) => !r.paid && r.due <= day).map((r) => ({
    key: `bill:${paidKey(r.c.id, m)}`, tier: TIERS.bill, kind: "bill", at: msOf(r.due), due: r.due, overdue: r.due < day,
    title: r.c.name, amountSen: r.amountSen, bill: r.c.id, month: m, destination: "#ledger/plan",
  }));
}

/** Tier 2: Calendar plans for me or both of us that start within SOON_MIN minutes from now (not already started).
 *  items = projection items from logic/calendar.js eventItems() for today. All-day plans stay in the agenda. */
export function eventCandidates(items, self, now) {
  const d = new Date(now), day = isoOf(d), at = hhmm(d);
  const seen = new Set(), out = [];
  for (const it of items || []) {
    if (!it || it.source !== "event" || it.date !== day || !it.start || seen.has(it.key)) continue;
    if (it.owner !== "both" && it.owner !== self) continue;
    const mins = minutesBetween(at, it.start);
    if (mins < 0 || mins > SOON_MIN) continue;
    seen.add(it.key);
    out.push({ key: it.key, tier: TIERS.event, kind: "event", at: msOf(day, it.start), start: it.start, mins, title: it.title, destination: `#calendar/${day}` });
  }
  return out;
}
const minutesBetween = (a, b) => { const [ah, am] = a.split(":").map(Number), [bh, bm] = b.split(":").map(Number); return bh * 60 + bm - (ah * 60 + am); };
export const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Tier 3: today's unfinished planned sessions (trainToday: [{ id, title, time? }], open ones only) and my active
 *  tasks due today or earlier ([{ id, title, due }]). */
export function planCandidates({ runs = [], tasks = [] } = {}, day) {
  const r = runs.map((s) => ({ key: `run:${s.id}:${day}`, tier: TIERS.plan, kind: "run", at: msOf(day, s.time || "00:00"), title: s.title, detail: s.detail || "", destination: `#train/s/${s.id}` }));
  const t = tasks.filter((a) => a.due && a.due <= day).map((a) => ({ key: `task:${a.id}:${a.due}`, tier: TIERS.plan, kind: "task", at: msOf(a.due), due: a.due, overdue: a.due < day, title: a.title, id: a.id, destination: "#activities" }));
  return [...r, ...t];
}

/** Tier 4: my one suggested goal or habit (from Next Move's own pickNext, read without remembering anything). */
export const goalCandidate = (pick, day) => (pick?.a ? [{ key: `goal:${pick.a.id}:${day}`, tier: TIERS.goal, kind: pick.a.type === "habit" ? "habit" : "goal", at: null, title: pick.a.title, why: pick.why || "", id: pick.a.id, destination: pick.a.type === "habit" ? "#habits" : "#activities" }] : []);

/** Tier 5: one optional, useful suggestion. Today only a shopping list with something on it. No filler. */
export const optionalCandidates = ({ toBuy = 0 } = {}, day) => (toBuy > 0 ? [{ key: `list:${day}`, tier: TIERS.optional, kind: "list", at: null, title: "Check the shopping list", count: toBuy, destination: "#stocky" }] : []);

// ---------- one priority ----------
/** The one thing to show: eligible candidates without a live suppression, ordered by tier, then earliest time
 *  (no time last), then key. Null when nothing is left. */
export function choosePriority(candidates, { now = Date.now(), hidden = {} } = {}) {
  const live = (candidates || []).filter((c) => c && c.key && !(hidden[c.key] > now));
  live.sort((a, b) => a.tier - b.tier || (a.at ?? Infinity) - (b.at ?? Infinity) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return live[0] || null;
}

// ---------- Later and Dismiss today ----------
/** Local midnight after `now` (ms). */
export function nextMidnight(now) { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); }
/** Set one occurrence aside: later = one hour (never past midnight), dismiss = until midnight. Returns a new map. */
export function suppress(hidden, key, kind, now) {
  const until = kind === "later" ? Math.min(now + LATER_MS, nextMidnight(now)) : nextMidnight(now);
  return { ...cleanHidden(hidden, now), [key]: until };
}
/** Drop anything that has run out, and anything malformed. */
export function cleanHidden(hidden, now) {
  const out = {};
  if (!hidden || typeof hidden !== "object") return out;
  for (const [k, v] of Object.entries(hidden)) if (typeof k === "string" && k.length <= 200 && Number.isFinite(v) && v > now && v <= nextMidnight(now)) out[k] = v;
  return out;
}
/** When the next set-aside item comes back (ms), or null: the page redraws then. */
export const nextExpiry = (hidden, now) => { const t = Object.values(cleanHidden(hidden, now)).filter((v) => v > now); return t.length ? Math.min(...t) : null; };

// ---------- My Today (prefs/{person}.today) ----------
export const OPENINGS = ["resume", "today", "calendar", "weight", "meals", "diary", "stocky", "ledger"];
export const SHORTCUTS = ["ledger", "stocky", "meals", "diary", "weight"];
export const FAVOURITES = ["habits", "stocky", "meals", "ledger"];
export const FAV_MAX = 3;
export const DEFAULTS = { opening: "resume", shortcuts: ["ledger", "stocky"], favourites: ["habits", "stocky", "meals"] };
export const OPENING_NAMES = { resume: "Where I left off", today: "Today", calendar: "Calendar", weight: "Grow · My day", meals: "Meals", diary: "Dearly", stocky: "Stocky", ledger: "Ledger" };
export const SHORTCUT_NAMES = { ledger: "Spending", stocky: "Shopping list", meals: "Meals", diary: "Dearly", weight: "Grow · My day" };
export const FAVOURITE_NAMES = { habits: "Habits", stocky: "Shopping list", meals: "Meals", ledger: "Ledger" };

const uniq = (list, allowed) => { const out = []; for (const v of Array.isArray(list) ? list : []) if (allowed.includes(v) && !out.includes(v)) out.push(v); return out; };
/** A saved (or missing, or old, or malformed) today map → a safe one. Absent fields get the defaults; an empty
 *  favourites list stays empty (it was chosen); unknown or repeated ids are dropped. */
export function cleanToday(raw) {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const opening = OPENINGS.includes(r.opening) ? r.opening : DEFAULTS.opening;
  let shortcuts = uniq(r.shortcuts, SHORTCUTS).slice(0, 2);
  for (const d of [...DEFAULTS.shortcuts, ...SHORTCUTS]) if (shortcuts.length < 2 && !shortcuts.includes(d)) shortcuts.push(d);
  const favourites = Array.isArray(r.favourites) ? uniq(r.favourites, FAVOURITES).slice(0, FAV_MAX) : [...DEFAULTS.favourites];
  return { opening, shortcuts, favourites };
}
/** Check a draft before saving: { ok, value } or { ok: false, error, field }. */
export function checkToday(d) {
  const s = d?.shortcuts || [];
  if (s.length !== 2 || !s.every((x) => SHORTCUTS.includes(x))) return { ok: false, error: "Pick two shortcuts.", field: "shortcuts" };
  if (s[0] === s[1]) return { ok: false, error: "Choose two different shortcuts.", field: "shortcuts" };
  if (!OPENINGS.includes(d.opening)) return { ok: false, error: "Pick where the app opens.", field: "opening" };
  const f = d.favourites || [];
  if (f.length > FAV_MAX) return { ok: false, error: `Up to ${FAV_MAX} cards.`, field: "favourites" };
  if (new Set(f).size !== f.length || !f.every((x) => FAVOURITES.includes(x))) return { ok: false, error: "Each card once.", field: "favourites" };
  return { ok: true, value: { opening: d.opening, shortcuts: [...s], favourites: [...f] } };
}
export const sameToday = (a, b) => JSON.stringify(cleanToday(a)) === JSON.stringify(cleanToday(b));

/** Loading a backup into prefs/{pid}: a file without `today` never erases the choices this account has now. */
export function keepToday(body, existing) {
  if (!body || typeof body !== "object" || !existing || typeof existing !== "object") return body;
  return body.today === undefined && existing.today !== undefined ? { ...body, today: existing.today } : body;
}

// ---------- which page a launch opens ----------
const HOMES = { today: "#today", calendar: "#calendar", weight: "#grow", meals: "#meals", diary: "#diary", stocky: "#stocky", ledger: "#ledger" };
/** Where an ordinary launch goes, once per sign-in. Returns null = leave the address alone, else a hash ("" = the
 *  dashboard of the journal picked on the wheel).
 *  - launch: the address the app was opened with (before anything restored a page). A real link wins.
 *  - named: someone just chose their name (onboarding decides, as before).
 *  - opening: their own My Today choice (missing = resume as before).
 *  - resume: this phone's last page if it may be resumed ("" when none). */
export function openingFor({ launch = "", named = false, opening, resume = "" } = {}) {
  const h = String(launch || "");
  if (h && h !== "#") return null;
  if (named) return null;
  const o = OPENINGS.includes(opening) ? opening : "resume";
  if (o !== "resume") return HOMES[o];
  return resume || "";
}

// ---------- the household line ----------
/** Shared updates: only allowlisted, already-shared facts, newest first, at most `max`.
 *  - a bill ticked paid today (bills are shared; by either of you), - a plan for both of us the other person added today.
 *  Never diary, mood, health, private plans, goals or the other person's activities. */
export function sharedUpdates({ paid = {}, commitments = [], events = [], day, nameOf = () => "", self, max = 3 } = {}) {
  const who = (pid) => (pid === self ? "you" : nameOf(pid) || "the other person");
  const names = Object.fromEntries((commitments || []).map((c) => [c.id, c.name]));
  const out = [];
  for (const p of Object.values(paid || {})) {
    if (p?.date !== day || !names[p.commitment]) continue;
    out.push({ key: `paid:${p.commitment}_${p.month}`, at: p.at || 0, text: `${names[p.commitment]} marked paid by ${who(p.by)}.` });
  }
  for (const e of events || []) {
    if (e?.owner !== "both" || !e.created || e.createdBy === self || isoOf(new Date(e.created)) !== day) continue;
    const name = who(e.createdBy);
    out.push({ key: `event:${e.id}`, at: e.created, text: `${name[0].toUpperCase()}${name.slice(1)} added "${e.title}" to the Calendar.` });
  }
  return out.sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : 1)).slice(0, max);
}

// ---------- the Calendar card ----------
/** The next `n` plans for me or both of us within `days` days from now: timed ones that have started are left out,
 *  repeats and multi-day plans count once (by occurrence key / plan id). items = eventItems() over the window. */
export function upcoming(items, self, now, { n = 2, days = 14 } = {}) {
  const d = new Date(now), day = isoOf(d), at = hhmm(d), last = addDays(day, days);
  const seen = new Set(), out = [];
  const list = (items || []).filter((it) => it && it.source === "event" && (it.owner === "both" || it.owner === self) && (it.endDate || it.date) >= day && it.date <= last)
    .sort((a, b) => Math.max(dayNum(a.date), dayNum(day)) - Math.max(dayNum(b.date), dayNum(day)) || (a.start ? 1 : 0) - (b.start ? 1 : 0) || (a.start || "").localeCompare(b.start || "") || a.key.localeCompare(b.key));
  for (const it of list) {
    const multi = it.endDate && it.endDate > it.date;
    if (it.date === day && it.start && it.start <= at && !multi) continue; // already started
    const id = multi ? `span:${it.sourceId}` : it.key;
    if (seen.has(id)) continue;
    seen.add(id); out.push({ ...it, shown: it.date < day ? day : it.date });
    if (out.length >= n) break;
  }
  return out;
}
