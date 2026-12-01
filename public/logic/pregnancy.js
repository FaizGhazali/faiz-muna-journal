import { addDays, dayNum, iso, parse } from "../core/util.js";

// Months are browsing groups. The clinic's due date anchors the 40 menu weeks.
export const MONTHS = [
  { from: 1, to: 4, title: "Folate from the start", why: "Folate supports the early development of the baby's brain and spine. Try dhal, bayam or beans daily and take folic acid as advised by your antenatal clinic.", tip: "At nasi campur, add a scoop of leafy greens. At the mamak, ask for extra dhal." },
  { from: 5, to: 8, title: "Gentle meals on queasy days", why: "If smells or large portions bring on nausea, small, frequent meals may be easier to manage.", tip: "Start with plain toast or bubur. Try chicken, tofu or egg when your appetite returns, and sip water between meals." },
  { from: 9, to: 12, title: "Build a little variety", why: "Different protein foods bring different nutrients. Eggs supply choline, legumes supply folate and milk supplies calcium.", tip: "Rotate an egg breakfast, a tofu dish and a dhal meal over the week. Keep taking the supplements your clinic recommends." },
  { from: 13, to: 17, title: "Make room for iron", why: "Your body needs iron to make more red blood cells during pregnancy. Lean beef, beans and tempeh offer familiar choices.", tip: "Pair tempeh or dhal with guava or an orange. Vitamin C helps your body use iron from plants." },
  { from: 18, to: 22, title: "Calcium in everyday foods", why: "Calcium supports bones and teeth. Milk, yoghurt and fortified soya drinks make it easy to include between meals.", tip: "Look for pasteurised or UHT milk. If choosing soya milk, check the label for added calcium." },
  { from: 23, to: 27, title: "Fibre and regular meals", why: "Constipation is common in pregnancy. Wholegrains, pulses, vegetables, fruit and enough water can help.", tip: "Swap one white-bread breakfast for wholemeal toast and beans. Keep water nearby throughout the day." },
  { from: 28, to: 31, title: "Protein across the day", why: "Energy and protein needs rise as pregnancy progresses. A snack can help when a bigger lunch feels uncomfortable.", tip: "Try egg with crackers or yoghurt with banana between meals. Adjust the amount to your appetite and clinic advice." },
  { from: 32, to: 35, title: "Smaller plates if you feel full", why: "Smaller, more frequent meals can ease heartburn. You can split a meal and have the second part later.", tip: "Try sup ayam or tofu broth. Keep sambal on the side if it triggers heartburn and stay upright after eating." },
  { from: 36, to: 40, title: "Easy meals for the final weeks", why: "Quick, familiar meals help you keep eating regularly when cooking feels tiring. Keep protein, vegetables and a staple together.", tip: "Order rice, cooked greens and a protein at a mixed-rice stall. UHT milk and a banana make a simple extra snack." },
];

export function monthOf(week) {
  return MONTHS.findIndex((month) => week >= month.from && week <= month.to);
}

export function calendarDay(due, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due || "") || iso(parse(due)) !== due) return null;
  const elapsed = Math.max(0, Math.min(279, 280 + dayNum(date) - dayNum(due)));
  return { week: Math.floor(elapsed / 7) + 1, day: elapsed % 7 + 1 };
}

// Trimesters as the clinic counts them.
export const trimester = (week) => (week <= 12 ? 1 : week <= 28 ? 2 : 3);
export const WEEKS = 40;
export const daysToGo = (due, date) => dayNum(due) - dayNum(date);
// "I'm 9 weeks along" typed instead of a due date (weeks finished, counted the way clinics do).
export const dueFromWeeks = (weeks, date) => addDays(date, (WEEKS - weeks) * 7);

// The week on screen and its seven real days, so one strip of days is all there is to pick from.
// Following: the pregnancy week around `date`. Otherwise (browsing, before the start or past the due date):
// the calendar week around `date`, Monday first, with the menu of week `browse`.
export function guideWeek(due, date, browse = 1) {
  const at = calendarDay(due, date), gone = at ? WEEKS * 7 - daysToGo(due, date) : -1;
  const following = gone >= 0 && gone < WEEKS * 7;
  const week = at ? at.week : Math.max(1, Math.min(WEEKS, browse));
  const first = addDays(date, following ? 1 - at.day : -((parse(date).getDay() + 6) % 7));
  return { week, following, days: Array.from({ length: 7 }, (_, i) => ({ date: addDays(first, i), day: i + 1 })) };
}
// Where a date's menu comes from: { week, day }.
export function menuDay(due, date, browse = 1) {
  const w = guideWeek(due, date, browse);
  return { week: w.week, day: w.days.find((d) => d.date === date).day };
}

// Two seven-day main-meal rotations keep fish spaced across the week. Breakfast and
// snacks shift independently, so revisiting the same main dish gives a different day.
// Each dish says which part of the day it fills (`key`), so it can be swapped on its own.
export function dailyMenu(dishes, week, day) {
  const weekIndex = week - 1, dayIndex = day - 1;
  const main = (dayIndex + Math.floor(weekIndex / 2)) % 7 + (weekIndex % 2) * 7;
  const snackIndex = dayIndex + weekIndex, t = trimester(week);
  const at = (slot, i) => ({ ...dishes[slot][i], key: slot });
  const snack = (offset, moment, key) => ({ ...dishes.snack[(snackIndex + offset) % dishes.snack.length], moment, key });
  return [at("breakfast", (dayIndex + weekIndex * 3) % dishes.breakfast.length),
    snack(0, "Morning snack", "snack1"), at("lunch", main),
    ...(t >= 2 ? [snack(2, "Afternoon snack", "snack2")] : []), at("dinner", main),
    ...(t >= 3 ? [snack(4, "Evening snack", "snack3")] : [])];
}

// The day's menu with the family's own swaps ({ key: dish id }) put in. A swap to a dish that's gone is ignored.
export function withSwaps(menu, dishes, picks = {}) {
  return menu.map((d) => {
    const other = picks[d.key] && picks[d.key] !== d.id && dishes[d.slot].find((x) => x.id === picks[d.key]);
    return other ? { ...other, key: d.key, ...(d.moment ? { moment: d.moment } : {}), swapped: true } : d;
  });
}
// The next dish for one part of the day: around the list, skipping what's already on the menu that day.
// Fish is never swapped in (the rotation keeps it to two a week), except back to the day's own dish.
const FISH = /tilapia|sardin|kembung/i;
export function nextDish(dishes, menu, picks, key) {
  const now = withSwaps(menu, dishes, picks), cur = now.find((d) => d.key === key), own = menu.find((d) => d.key === key);
  if (!cur) return null;
  const all = dishes[cur.slot], from = all.findIndex((d) => d.id === cur.id);
  for (let i = 1; i < all.length; i++) {
    const d = all[(from + i) % all.length];
    if (now.some((x) => x.key !== key && x.id === d.id)) continue;
    if (d.id === own.id || !FISH.test(d.name)) return d;
  }
  return null;
}

// What to buy for these dishes: each grocery once, with how many of the dishes use it, most used first in each aisle.
// `groceries`: dish id → "Eggs|Rice"; `aisles`: [[aisle, "Eggs|…"], …]; anything in no aisle goes last.
export function groceryList(dishes, groceries, aisles) {
  const uses = new Map();
  for (const d of dishes) for (const n of (groceries[d.id] || "").split("|").filter(Boolean)) uses.set(n, (uses.get(n) || 0) + 1);
  const groups = [...aisles.map(([name, list]) => ({ name, of: new Set(list.split("|")), items: [] })), { name: "Other", items: [] }];
  for (const [name, n] of uses) groups.find((a) => !a.of || a.of.has(name)).items.push({ name, uses: n });
  return groups.filter((a) => a.items.length)
    .map(({ name, items }) => ({ name, items: items.sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name)) }));
}

export function guideLogId(person, date, dish) {
  return `guide_${person}_${date}_${dish.id}`;
}

export function guideStats(meals, person, date) {
  const first = addDays(date, -6);
  const rows = meals.filter((m) => m.person === person && m.date >= first && m.date <= date && m.pregnancyDish);
  return { meals: rows.length, days: new Set(rows.map((m) => m.date)).size, dishes: new Set(rows.map((m) => m.pregnancyDish)).size };
}
