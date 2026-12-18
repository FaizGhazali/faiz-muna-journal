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
  "Ayam bakar", "Soy milk", "Beans", "Milk", "Ikan bilis", "Sardines", "Cucumber", "Watermelon", "Soup",
  "Green vegetables"];

// Words never shown, whoever wrote them.
const BANNED = /supplement|powder|pill|capsule|tablet|medic|drug|diagnos|keto|fasting|detox|cleanse|\bkg to lose|lose \d|\d+\s*kcal (a|per) day|calorie target|shake/i;

export const LEAN_RATIO = 0.1; // g protein per kcal for "Eat more" on the phone (40% of kcal from protein)
const RICH = /goreng|fried|lemak|santan|crispy|rangup|curry|kari/i; // cooked in oil or coconut milk: never "lean"
export const FEWER_MAX = 3; // a small step, not a ban

const FAT = /^(fatPct|fatKg|subFat|visceral|whr|bmi|weight)/;
const MUSCLE = /^(skeletal|muscle|lean|softLean|smi)/;

// What food can do for each reading. Every measurement gets one, so every sheet can suggest something:
//   lower-fat     a fat reading over the scale's range (or rising with no range)
//   build-muscle  a muscle reading under its range or falling
//   protein       a protein estimate under its range or falling
//   keep          in range and steady: keep what works, one small upgrade, nothing to cut unless clearly heavy
//   hydrate       body water: water-rich foods, fewer sweet drinks
//   bone          bone mass: calcium-rich everyday foods (a scale can't measure bone, said on the sheet)
//   balance       the scale's own mixes (score, body age, BMR, ideal weight): aim at outOfRange()
export const GOALS = ["lower-fat", "build-muscle", "protein", "keep", "hydrate", "bone", "balance"];
export const GOAL_TEXT = {
  "lower-fat": "Aim: ease the fat reading down", "build-muscle": "Aim: support muscle", protein: "Aim: more protein",
  keep: "Aim: keep it steady", hydrate: "Aim: better hydration", bone: "Aim: bone-friendly foods",
  balance: "Aim: what’s pulling this scan down",
};
const CUTS = new Set(["lower-fat", "keep", "hydrate", "balance"]); // goals that may list foods to eat less

export function aiGoal(key, band, up, down) {
  if (/^(score|metaAge|bmr|idealKg)$/.test(key)) return "balance";
  const [kind, part] = key.split("-");
  if (part) return kind === "fat" && band === "over" ? "lower-fat" : kind === "muscle" && (band === "under" || down) ? "build-muscle" : "keep";
  if (FAT.test(key)) return band === "over" || (!band && up) ? "lower-fat" : "keep";
  if (MUSCLE.test(key) || key === "other") return band === "under" || (band !== "over" && down) ? "build-muscle" : "keep";
  if (key.startsWith("protein")) return band === "under" || (band !== "over" && down) ? "protein" : "keep";
  if (key.startsWith("water")) return "hydrate";
  if (key.startsWith("bone")) return "bone";
  return "balance";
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
export function adviceSummary({ key, label, value, suffix, range, band, trend, goal, minutes, strengthDays, logged, choices, outOfRange = [] }) {
  return {
    goal, measurement: label, key, value, unit: suffix.trim(), range: range || null, band: band || null, trend, outOfRange,
    activity: { minutesThisWeek: minutes == null ? null : Math.round(minutes), strengthDays: strengthDays ?? null },
    logged, choices,
  };
}

// The scan's whole-body readings outside the scale's own range (arm / trunk / leg readings left out), for "balance".
// fields = BODY_FIELDS; rangeWord = body.js's.
export function outOfRange(body, fields, rangeWord) {
  const out = [];
  for (const [key, f] of Object.entries(fields)) {
    const value = body[key], band = rangeWord(value, body.ranges?.[key]);
    if (band === "under" || band === "over") out.push({ key, label: f.label, value, unit: f.unit, band, range: body.ranges[key] });
  }
  return out;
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
  const eatLess = CUTS.has(summary.goal) ? pick(answer.eatLess, logged, true) : [];
  const eatMore = pick(answer.eatMore, new Map([...known, ...logged]), false);
  const action = clean(answer.action), why = clean(answer.why);
  if (!eatLess.length && !eatMore.length) return null;
  return { eatLess, eatMore, action: okText(action) ? action : "", why: okText(why) ? why : "" };
}

const SWEET = /teh tarik|teh c\b|milo|sirap|soda|cola|boba|bubble|bandung|juice|\bjus\b|frappe|latte|kopi(?!.*kosong)/i;
const CALCIUM = /ikan bilis|sardin|tofu|tauhu|tempe|susu|milk|yoghurt|yogurt|keju|cheese|kailan|bayam|sawi|brokoli|broccoli/i;
const WATERY = /\b(sup|soup|timun|cucumber|tembikai|watermelon|oren|orange|sayur|ulam|water|air kosong)\b/i;

// The same shape worked out on the phone, per goal, from the person's own numbers only:
// cuts = the logged foods giving the most kcal with the least protein (fat goals) or sweet drinks (hydrate);
// adds = the leanest protein in the list, or calcium / water-rich foods, then COMMON.
export function localAdvice(summary) {
  const { goal, logged, choices, outOfRange: off = [] } = summary;
  const cut = goal === "lower-fat" || (goal === "balance" && off.some((o) => FAT.test(o.key) && o.band === "over"));
  const loggedNames = new Set(logged.foods.map((f) => norm(f.name)));
  const where = (name) => loggedNames.has(norm(name)) ? "already in your meals" : "from your food list";
  const more = [];
  const add = (food, why) => { if (more.length < 2 && !more.some((m) => norm(m.food) === norm(food))) more.push({ food, why }); };
  if (goal === "bone" || goal === "hydrate") {
    const re = goal === "bone" ? CALCIUM : WATERY;
    for (const f of [...logged.foods, ...choices.filter((c) => c.kcal != null)]) if (re.test(f.name)) add(f.name, goal === "bone" ? `A calcium source, ${where(f.name)}.` : `Water-rich, ${where(f.name)}.`);
    for (const n of goal === "bone" ? ["Ikan bilis", "Tofu", "Milk"] : ["Water", "Cucumber", "Soup"])
      add(n, goal === "bone" ? "An everyday calcium source." : "Adds water without sugar.");
  } else {
    const lean = choices.filter((f) => f.protein != null && f.kcal > 0 && f.protein / f.kcal >= LEAN_RATIO && !RICH.test(f.name))
      .sort((a, b) => b.protein / b.kcal - a.protein / a.kcal);
    for (const f of lean) add(f.name, `${f.protein} g protein per 100 g for ${f.kcal} kcal, ${where(f.name)}.`);
    for (const n of ["Eggs", "Tofu", "Ikan kembung"]) add(n, "An everyday protein source that’s easy to add to one meal.");
  }
  let picks = [];
  if (cut) picks = logged.foods.filter((f) => f.kcal >= 150 && f.protein * 4 / f.kcal < 0.15).sort((a, b) => b.kcalTotal - a.kcalTotal).slice(0, 2);
  else if (goal === "hydrate") picks = logged.foods.filter((f) => SWEET.test(f.name)).slice(0, 2);
  const eatLess = picks.map((f) => ({ food: f.name, why: `${f.times}× in ${DAYS} days, about ${f.kcal} kcal each (${f.kcalTotal} kcal in all).`,
    ...(goal === "hydrate" ? { swap: "Water" } : {}) }));
  const top = picks[0], fewer = top && Math.min(FEWER_MAX, Math.max(1, Math.floor(top.times / 2)));
  const action = top ? (goal === "hydrate" ? `Swap ${fewer} ${top.name} for water.` : `Have ${top.name} ${fewer} fewer time${fewer === 1 ? "" : "s"} and add ${more[0].food} to one of those meals.`)
    : goal === "keep" ? `Keep your usual meals and add ${more[0].food} to one meal on three days.`
    : goal === "hydrate" ? `Have ${more[0].food} with two meals a day.`
    : `Add ${more[0].food} to one meal on three days.`;
  const pulls = off.length ? ` The scan's readings outside the scale's range: ${off.map((o) => `${o.label} ${o.band === "over" ? "high" : "low"}`).join(", ")}.` : "";
  return { eatLess, eatMore: more, action, why: `From ${logged.meals} logged meals over ${logged.days} days.${pulls}` };
}

// Whether to offer suggestions at all, and why not (shown in place of the button).
export function aiOffer(goal, summary, context, level) {
  if (!goal) return { ok: false };
  if (level >= 2) return { ok: false, why: "Check this reading first: food suggestions need a reading that adds up." };
  if (context.pregnancy !== "no") return { ok: false, why: context.pregnancy === "yes" ? "" : "Still loading your meals." };
  if (summary.logged.meals < MIN_MEALS) return { ok: false, why: `Log a few meals first (${summary.logged.meals} of ${MIN_MEALS} in the last ${DAYS} days) and suggestions can use what you really eat.` };
  return { ok: true };
}
