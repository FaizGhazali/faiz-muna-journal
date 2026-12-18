// Grow: food suggestions for one body measurement (pure; tests tests/bodyAI.test.mjs).
// The phone builds a small summary (the reading, its trend, the person's own logged foods and food list; never a
// name), Gemini on the family reader (/advise-body in modal/receipt_reader.py) answers, and checkAdvice() keeps only
// what is grounded in that summary. localAdvice() makes the same shape on the phone (offline, the demo, over the cap).
// The rule-based advice in bodyAdvice.js always shows first; this only adds to it.
import { addDays } from "../core/util.js";

export const DAYS = 14; // meals looked at
export const TOP_FOODS = 15; // logged foods sent, most often first
export const CHOICES_MAX = 60; // food-list names sent
export const PICKS_MAX = 3;
export const TEXT_MAX = 180;
export const MIN_MEALS = 3; // fewer logged meals = say so, don't guess

// Everyday foods Gemini may suggest even when they're not in the person's food list.
export const COMMON = ["Eggs", "Tofu", "Tempeh", "Ikan kembung", "Chicken breast", "Dhal", "Sayur", "Ulam",
  "Plain yoghurt", "Oats", "Fruit", "Teh O kosong", "Kopi O kosong", "Water", "Brown rice", "Grilled fish",
  "Ayam bakar", "Soy milk", "Beans", "Milk"];

// Words never shown, whoever wrote them.
const BANNED = /supplement|powder|pill|capsule|tablet|medic|drug|diagnos|keto|fasting|detox|cleanse|\bkg to lose|lose \d|\d+\s*kcal (a|per) day|calorie target|shake/i;

export const LEAN_RATIO = 0.1; // g protein per kcal for "Eat more" on the phone (40% of kcal from protein)
const RICH = /goreng|fried|lemak|santan|crispy|rangup|curry|kari/i; // cooked in oil or coconut milk: never "lean"
export const FEWER_MAX = 3; // a small step, not a ban

const FAT = /^(fatPct|fatKg|subFat|visceral|whr|bmi|weight)/;
const MUSCLE = /^(skeletal|muscle|lean|softLean|smi)/;

// Which way food can help, or null (in range, steady, or a measurement food doesn't move: bone, BMR, regions…).
export function aiGoal(key, band, up, down) {
  if (key.includes("-")) return null; // arm / trunk / leg readings: food can't target a region
  if (FAT.test(key)) return band === "over" || (!band && up) ? "lower-fat" : null;
  if (MUSCLE.test(key)) return band === "under" || (band !== "over" && down) ? "build-muscle" : null;
  if (key.startsWith("protein")) return band === "under" || (band !== "over" && down) ? "protein" : null;
  return null;
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const r1 = (n) => Math.round(n * 10) / 10;

// The person's last DAYS days of meals → foods by how often they show up, with a serving's numbers.
export function mealSummary(meals, pid, today) {
  const from = addDays(today, -(DAYS - 1));
  const mine = meals.filter((m) => m.person === pid && m.date >= from && m.date <= today);
  const by = new Map();
  const days = new Set();
  const tot = { kcal: 0, protein: 0, carb: 0, fat: 0 };
  for (const m of mine) {
    days.add(m.date);
    for (const it of m.items || []) {
      const name = String(it.name || "").trim();
      if (!name) continue;
      const k = norm(name);
      const f = by.get(k) || { name, times: 0, g: 0, kcal: 0, protein: 0 };
      f.times++; f.g += +it.g || 0; f.kcal += +it.kcal || 0; f.protein += +it.protein || 0;
      by.set(k, f);
      for (const n of Object.keys(tot)) tot[n] += +it[n] || 0;
    }
  }
  const foods = [...by.values()]
    .sort((a, b) => b.times - a.times || b.kcal - a.kcal || a.name.localeCompare(b.name))
    .slice(0, TOP_FOODS)
    .map((f) => ({ name: f.name, times: f.times, g: Math.round(f.g / f.times), kcal: Math.round(f.kcal / f.times), protein: r1(f.protein / f.times), kcalTotal: Math.round(f.kcal) }));
  const n = days.size || 1;
  return { meals: mine.length, days: days.size, foods,
    perDay: { kcal: Math.round(tot.kcal / n), protein: Math.round(tot.protein / n), carb: Math.round(tot.carb / n), fat: Math.round(tot.fat / n) } };
}

// The food list (shared foods + meal sets) as names with per-100 g numbers where known.
export function foodChoices(foods = [], sets = []) {
  const seen = new Set(), out = [];
  const add = (name, f) => {
    const k = norm(name);
    if (!k || seen.has(k) || out.length >= CHOICES_MAX) return;
    seen.add(k);
    out.push(f ? { name: String(name).trim(), kcal: Math.round(+f.kcal || 0), protein: r1(+f.protein || 0) } : { name: String(name).trim() });
  };
  for (const f of [...foods].sort((a, b) => (b.protein || 0) - (a.protein || 0))) add(f.name, f);
  for (const s of sets) add(s.name);
  return out;
}

// The summary sent to Gemini (and the cache key's input). No name, no date of birth, no id.
export function adviceSummary({ key, label, value, suffix, range, band, trend, goal, minutes, strengthDays, logged, choices }) {
  return {
    goal, measurement: label, key, value, unit: suffix.trim(), range: range || null, band: band || null, trend,
    activity: { minutesThisWeek: minutes == null ? null : Math.round(minutes), strengthDays: strengthDays ?? null },
    logged, choices,
  };
}

// A short stable key for one summary (djb2), so the same scan + meals never asks twice.
export function cacheKey(s) {
  const text = JSON.stringify(s);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const clean = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, TEXT_MAX);
const okText = (s) => s && !BANNED.test(s);

// Gemini's answer → only what's grounded: eat-less foods the person logged, eat-more foods and swaps from their
// list or COMMON (spelt as they spell them), no banned words. null when nothing usable is left.
export function checkAdvice(answer, summary) {
  if (!answer || typeof answer !== "object") return null;
  const logged = new Map(summary.logged.foods.map((f) => [norm(f.name), f.name]));
  const known = new Map([...COMMON.map((n) => [norm(n), n]), ...summary.choices.map((f) => [norm(f.name), f.name])]);
  const pick = (rows, from, withSwap) => {
    const out = [], used = new Set();
    for (const row of Array.isArray(rows) ? rows : []) {
      const k = norm(row?.food), name = from.get(k), why = clean(row?.why);
      if (!name || used.has(k) || !okText(why)) continue;
      used.add(k);
      const item = { food: name, why };
      const swap = withSwap && known.get(norm(row.swap));
      if (swap && norm(swap) !== k) item.swap = swap;
      out.push(item);
      if (out.length >= PICKS_MAX) break;
    }
    return out;
  };
  const eatLess = summary.goal === "lower-fat" ? pick(answer.eatLess, logged, true) : [];
  const eatMore = pick(answer.eatMore, new Map([...known, ...logged]), false);
  const action = clean(answer.action), why = clean(answer.why);
  if (!eatLess.length && !eatMore.length) return null;
  return { eatLess, eatMore, action: okText(action) ? action : "", why: okText(why) ? why : "" };
}

// The same shape worked out on the phone: for lower-fat, the logged foods giving the most kcal with the least
// protein; for muscle / protein, the highest-protein foods in the list (then COMMON). Says only what the numbers say.
export function localAdvice(summary) {
  const { goal, logged, choices } = summary;
  const loggedNames = new Set(logged.foods.map((f) => norm(f.name)));
  const lean = choices.filter((f) => f.protein != null && f.kcal > 0 && f.protein / f.kcal >= LEAN_RATIO && !RICH.test(f.name))
    .sort((a, b) => b.protein / b.kcal - a.protein / a.kcal);
  const more = [];
  for (const f of lean) {
    if (more.length >= 2) break;
    more.push({ food: f.name, why: `${f.protein} g protein per 100 g for ${f.kcal} kcal${loggedNames.has(norm(f.name)) ? ", already in your meals" : ", from your food list"}.` });
  }
  for (const n of ["Eggs", "Tofu", "Ikan kembung"]) {
    if (more.length >= 2) break;
    if (!more.some((m) => norm(m.food) === norm(n))) more.push({ food: n, why: "An everyday protein source that’s easy to add to one meal." });
  }
  const heavy = goal !== "lower-fat" ? [] : logged.foods.filter((f) => f.kcal >= 150 && f.protein * 4 / f.kcal < 0.15)
    .sort((a, b) => b.kcalTotal - a.kcalTotal).slice(0, 2);
  const eatLess = heavy.map((f) => ({ food: f.name, why: `${f.times}× in ${DAYS} days, about ${f.kcal} kcal each (${f.kcalTotal} kcal in all).` }));
  const top = heavy[0], fewer = top && Math.min(FEWER_MAX, Math.max(1, Math.floor(top.times / 2)));
  const action = top ? `Have ${top.name} ${fewer} fewer time${fewer === 1 ? "" : "s"} and add ${more[0].food} to one of those meals.`
    : `Add ${more[0].food} to one meal on three days.`;
  return { eatLess, eatMore: more, action, why: `From ${logged.meals} logged meals over ${logged.days} days.` };
}

// Whether to offer suggestions at all, and why not (shown in place of the button).
export function aiOffer(goal, summary, context, level) {
  if (!goal) return { ok: false };
  if (level >= 2) return { ok: false, why: "Check this reading first: food suggestions need a reading that adds up." };
  if (context.pregnancy !== "no") return { ok: false, why: context.pregnancy === "yes" ? "" : "Still loading your meals." };
  if (summary.logged.meals < MIN_MEALS) return { ok: false, why: `Log a few meals first (${summary.logged.meals} of ${MIN_MEALS} in the last ${DAYS} days) and suggestions can use what you really eat.` };
  return { ok: true };
}
