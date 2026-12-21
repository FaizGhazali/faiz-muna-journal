// Daily logging (decision 03, handoff docs/implementation-handoffs/03-daily-logging): pure rules for Quick Add (which
// actions, in which order), the editable breakfast repeat and how often it may be offered, recent shops for spending,
// Day Review's projection and prompts, and the same-ID meal edit. No DOM, no Firestore, no localStorage
// (tests in tests/daily.test.mjs). Nothing here is ever saved as a daily record: it's all worked out when drawing.
import { addDays, dayNum } from "../core/util.js";
import { plateOf, logItems, portion, total, fitsSlot } from "./meals.js";

// ---------- Quick Add ----------
// Table order = the cold-start order and the tie-break. `feature` = the Show me how entry (logic/discovery.js) that says
// whether it can be used now; check = the health check-in, always your own.
export const QUICK = [
  { id: "meal", feature: "meal", title: "Meal", sub: "Log what you ate", spot: "meals" },
  { id: "weigh", feature: "weigh", title: "Weight", sub: "Today's weigh-in", spot: "weight" },
  { id: "spend", feature: "spend", title: "Expense", sub: "Spending in Ledger", spot: "ledger" },
  { id: "list", feature: "stocky", title: "Shopping item", sub: "Shared list", spot: "stocky" },
  { id: "check", feature: null, title: "Health check-in", sub: "Sleep, energy, water", spot: "weight" },
  { id: "run", feature: "run", title: "Workout", sub: "A run, walk or session", spot: "weight" },
];
export const QUICK_TOP = 3;
export const WINDOW_DAYS = 28; // how far back "frequent" looks

/** Which actions this person may use now. Nobody confirmed = none; viewing the other person = only the shared list.
 *  `can(featureId)` = Discovery's canUse for the signed-in person (checked again at the tap). */
export function allowedQuick({ self, viewed, can = () => true }) {
  if (!self) return [];
  if (viewed && viewed !== self) return QUICK.filter((a) => a.id === "list" && can(a.feature));
  return QUICK.filter((a) => (a.feature ? can(a.feature) : true));
}

/** How often the signed-in person did each thing in the WINDOW_DAYS ending `day` (their own records only; the shared
 *  list counts only their own Quick Add uses on this phone, never the household's history). */
export function quickCounts({ self, day, meals = [], entries = [], txns = [], health = [], workouts = [], listUses = [] }) {
  const from = addDays(day, 1 - WINDOW_DAYS), inWin = (d) => typeof d === "string" && d >= from && d <= day;
  const days = (xs) => new Set(xs.filter((x) => inWin(x.date)).map((x) => x.date)).size;
  return {
    meal: meals.filter((m) => m.person === self && inWin(m.date)).length,
    weigh: entries.filter((e) => e.person === self && inWin(e.date) && e.weight > 0).length,
    spend: txns.filter((t) => t.spentBy === self && t.type === "purchase" && t.source === "manual" && !t.receipt && inWin(t.date)).length,
    list: listUses.filter(inWin).length,
    check: days(health.filter((h) => h.person === self)),
    run: workouts.filter((w) => w.person === self && inWin(w.date)).length,
  };
}

/** Up to QUICK_TOP shortcuts (most used first, ties and empty places in table order) and every other allowed action
 *  once. `cold` = no history at all, so the top row is labelled "Shortcuts", not "Your usual". */
export function rankQuick(allowed, counts = {}) {
  const order = new Map(QUICK.map((a, i) => [a.id, i]));
  const ranked = [...allowed].sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0) || order.get(a.id) - order.get(b.id));
  const top = ranked.slice(0, QUICK_TOP);
  return { top, rest: allowed.filter((a) => !top.includes(a)), cold: !allowed.some((a) => counts[a.id] > 0) };
}

// ---------- how often a repeat may be offered (this phone, per person) ----------
// Stored as { list: [dates], repeat: { <key>: { days: [dismissed dates], until? } } } under journal-daily-<person>.
// Only opaque ids and dates: never a food, amount, shop or note.
export const PAUSE_DAYS = 7, PAUSE_AFTER = 2, KEEP_USES = 60;
const isDay = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);

export function cleanDaily(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const list = Array.isArray(r.list) ? r.list.filter(isDay).slice(-KEEP_USES) : [];
  const repeat = {};
  if (r.repeat && typeof r.repeat === "object") for (const [k, v] of Object.entries(r.repeat)) {
    if (!/^[\w:-]{1,120}$/.test(k) || !v || typeof v !== "object") continue;
    const days = Array.isArray(v.days) ? [...new Set(v.days.filter(isDay))].sort().slice(-PAUSE_AFTER * 2) : [];
    repeat[k] = { days, ...(isDay(v.until) ? { until: v.until } : {}) };
  }
  return { list, repeat };
}
/** Is this repeat hidden on `day`? Not today = that day; PAUSE_AFTER dismissed days within PAUSE_DAYS = paused through
 *  the second one + PAUSE_DAYS - 1 (16 and 17 Dec → hidden through 23 Dec, offered again on the 24th). */
export function repeatHidden(store, key, day) {
  const r = cleanDaily(store).repeat[key];
  if (!r) return false;
  return r.days.includes(day) || (!!r.until && day <= r.until);
}
/** "Not today": a new store with today's dismissal (and the pause, when it's the second within a week). */
export function dismissRepeat(store, key, day) {
  const s = cleanDaily(store), r = s.repeat[key] || { days: [] };
  const days = [...new Set([...r.days, day])].filter((d) => dayNum(day) - dayNum(d) < PAUSE_DAYS && d <= day).sort();
  const until = days.length >= PAUSE_AFTER ? addDays(day, PAUSE_DAYS - 1) : r.until && r.until >= day ? r.until : undefined;
  return { ...s, repeat: { ...s.repeat, [key]: { days, ...(until ? { until } : {}) } } };
}
/** A Quick Add use of the shared list on this phone (counted only for the person signed in on it). */
export const noteListUse = (store, day) => { const s = cleanDaily(store); return { ...s, list: [...s.list, day].slice(-KEEP_USES) }; };

// ---------- the editable breakfast repeat ----------
export const REPEAT_MIN = 3; // distinct mornings with the same set in the window
/** A breakfast set worth offering again: eaten at REPEAT_MIN+ distinct mornings in the window, nothing logged for
 *  breakfast on `day`, every food still in the library, not a pregnancy-menu dish, offered at breakfast. Returns
 *  { key, set, rows (the plate at your usual grams), kcal, mornings } or null. Only the person's own meals are read. */
export function breakfastRepeat({ self, day, meals = [], sets = [], foods = [] }) {
  if (!self) return null;
  const mine = meals.filter((m) => m.person === self);
  if (mine.some((m) => m.date === day && m.slot === "breakfast")) return null;
  const from = addDays(day, -WINDOW_DAYS), seen = new Map();
  for (const m of mine) if (m.slot === "breakfast" && m.set && !m.pregnancyDish && m.date >= from && m.date < day) {
    const s = seen.get(m.set) || { days: new Set(), last: "" };
    s.days.add(m.date); if (m.date > s.last) s.last = m.date; seen.set(m.set, s);
  }
  const ids = new Set(foods.map((f) => f.id));
  const best = [...seen.entries()].filter(([id, s]) => {
    const set = sets.find((x) => x.id === id);
    return s.days.size >= REPEAT_MIN && set && !set.pregnancyDish && set.items?.length && set.items.every((it) => ids.has(it.food)) && fitsSlot(set, "breakfast");
  }).sort((a, b) => b[1].days.size - a[1].days.size || b[1].last.localeCompare(a[1].last) || a[0].localeCompare(b[0]))[0];
  if (!best) return null;
  const set = sets.find((x) => x.id === best[0]), rows = plateOf(set, foods, mine, self);
  return { key: `breakfast:${set.id}`, set, rows, kcal: total(logItems(rows)).kcal, mornings: best[1].days.size };
}

// ---------- recent shops for an expense ----------
export const MERCHANTS_MAX = 3;
/** The person's own recent typed purchases' shops, newest first, each once (never an import or the other person's). */
export function recentMerchants({ self, day, txns = [], max = MERCHANTS_MAX }) {
  const from = addDays(day, 1 - WINDOW_DAYS), out = [], seen = new Set();
  const mine = txns.filter((t) => t.spentBy === self && t.type === "purchase" && t.source === "manual" && !t.receipt && t.date >= from && t.date <= day && String(t.raw || "").trim())
    .sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  for (const t of mine) { const name = String(t.merchant || t.raw).trim(), k = name.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(name); } if (out.length >= max) break; }
  return out;
}

// ---------- Day Review ----------
/** One person's day from what the journals keep: { meals, kcal, unweighed, weight, entryRun, workouts, health, spend,
 *  spendSen }. Every list keeps the records' own ids; nothing is filled in or guessed. */
export function reviewDay({ self, day, meals = [], entries = [], workouts = [], health = null, txns = [] }) {
  const mine = meals.filter((m) => m.person === self && m.date === day).sort((a, b) => (a.at || 0) - (b.at || 0));
  const entry = entries.find((e) => e.person === self && e.date === day) || null;
  const ws = workouts.filter((w) => w.person === self && w.date === day);
  const spend = txns.filter((t) => t.spentBy === self && t.date === day && t.type === "purchase").sort((a, b) => (a.at || 0) - (b.at || 0));
  return {
    meals: mine, kcal: total(mine.map((m) => total(m.items || []))).kcal, unweighed: mine.some((m) => m.pregnancyDish && !m.items?.length),
    weight: entry?.weight > 0 ? entry.weight : null, entryRun: ws.length ? null : entry?.run || null, workouts: ws,
    health: health && Object.keys(health).some((k) => !["person", "date", "created", "updated"].includes(k)) ? health : null,
    spend, spendSen: spend.reduce((s, t) => s + (Number(t.amountSen) || 0), 0),
  };
}
export const PROMPTS_MAX = 2, CHECKIN_RECENT = 14, CHECKIN_MIN = 2;
/** At most PROMPTS_MAX optional questions: a check-in for someone who has checked in recently and not today, and an open
 *  planned session with no workout that day. A source that isn't ready (loading, failed, this phone's copy) asks
 *  nothing; `skipped` = keys skipped in this review. */
export function reviewPrompts({ day, review, healthDays = [], self, runs = null, ready = {}, skipped = [] }) {
  const out = [];
  if (ready.health === "ready" && !review.health) {
    const from = addDays(day, -CHECKIN_RECENT), n = new Set(healthDays.filter((h) => h.person === self && h.date >= from && h.date < day).map((h) => h.date)).size;
    if (n >= CHECKIN_MIN) out.push({ key: "check", kind: "check" });
  }
  if (ready.workouts === "ready" && Array.isArray(runs) && runs.length && !review.workouts.length && !review.entryRun) {
    const r = runs.find((x) => !x.optional) || runs[0];
    out.push({ key: `run:${r.id}`, kind: "run", session: r });
  }
  return out.filter((p) => !skipped.includes(p.key)).slice(0, PROMPTS_MAX);
}

// ---------- the same-ID meal edit ----------
export const G_MAX = 3000;
const same = (a, b) => ["kcal", "carb", "protein", "fat"].every((k) => (Number(a?.[k]) || 0) === (Number(b?.[k]) || 0));
/** Editor rows from a logged meal: its own grams (never today's learned ones). A food gone from the library stays,
 *  read only (`gone`); `drift` = the library's numbers for the logged grams differ from what was saved. */
export function editRows(meal, foods = []) {
  const byId = new Map(foods.map((f) => [f.id, f]));
  return (meal.items || []).map((it, i) => {
    // Imported portions have a private nutrient snapshot, independent of the shared library.
    const f = it.csvPer100 || byId.get(it.food);
    return { i, food: it.food, name: it.name, g: it.g, was: it.g, gone: !f, drift: !!f && !same(portion(f, it.g), it), per100: f || null, removed: false };
  });
}
/** What Save writes: only the fields that changed (slot, items) plus `updated`, or an error. Unchanged items are kept
 *  exactly as saved; a changed one is worked out again from the library (`accept` = the person agreed to the library's
 *  new numbers when they differ). `removed` = names of saved foods taken off (Save asks first). */
export function mealPatch(meal, { slot, rows, accept = false, now }) {
  if (rows.some((r) => !r.removed && !r.gone && !(Number.isFinite(Number(r.g)) && r.g >= 0 && r.g <= G_MAX))) return { error: `Grams go from 0 to ${G_MAX}.` };
  const kept = rows.filter((r) => !r.removed);
  if (!kept.some((r) => (r.gone ? Number(r.was) : Number(r.g)) > 0)) return { error: "Keep at least one food with grams, or delete the meal instead." };
  const changedRows = kept.filter((r) => !r.gone && Math.round(Number(r.g)) !== r.was);
  if (changedRows.some((r) => r.drift) && !accept) return { error: "The food's numbers changed since this meal was logged. Check the new numbers, then tick to use them.", drift: true };
  const items = kept.filter((r) => r.gone || Math.round(Number(r.g)) > 0).map((r) => {
    const orig = meal.items[r.i];
    if (r.gone || Math.round(Number(r.g)) === r.was) return orig; // untouched: exactly as saved
    return { ...orig, g: Math.round(Number(r.g)), ...portion(r.per100, Math.round(Number(r.g))) };
  });
  const itemsChanged = items.length !== (meal.items || []).length || items.some((x, i) => x !== meal.items[i]);
  const patch = {};
  if (slot && slot !== meal.slot) patch.slot = slot;
  if (itemsChanged) patch.items = items;
  if (!Object.keys(patch).length) return { nothing: true };
  patch.updated = Math.max(Number(now) || 0, (Number(meal.updated) || Number(meal.at) || 0) + 1);
  return { patch, removed: rows.filter((r) => r.removed || (!r.gone && Math.round(Number(r.g)) === 0 && r.was > 0)).map((r) => r.name), kcal: total(patch.items || meal.items || []).kcal };
}
/** The revision a meal was opened at: an edit saves only while it's still this. */
export const revisionOf = (meal) => Number(meal?.updated) || Number(meal?.at) || 0;

/** Another meal for the same person, day and meal with the same foods and grams (a possible double save). */
export function sameMealAs(meals, body, exceptId = null) {
  const sig = (items) => (items || []).map((x) => `${x.food}:${Math.round(x.g)}`).sort().join();
  const s = sig(body.items);
  return meals.find((m) => m.id !== exceptId && m.person === body.person && m.date === body.date && m.slot === body.slot && sig(m.items) === s) || null;
}
