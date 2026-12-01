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

// Two seven-day main-meal rotations keep fish spaced across the week. Breakfast and
// snacks shift independently, so revisiting the same main dish gives a different day.
export function dailyMenu(dishes, week, day) {
  const weekIndex = week - 1, dayIndex = day - 1;
  const main = (dayIndex + Math.floor(weekIndex / 2)) % 7 + (weekIndex % 2) * 7;
  const snackIndex = dayIndex + weekIndex;
  const snack = (offset, moment) => ({ ...dishes.snack[(snackIndex + offset) % dishes.snack.length], moment });
  return [dishes.breakfast[(dayIndex + weekIndex * 3) % dishes.breakfast.length],
    snack(0, "Morning snack"), dishes.lunch[main],
    ...(week >= 13 ? [snack(2, "Afternoon snack")] : []), dishes.dinner[main],
    ...(week >= 29 ? [snack(4, "Evening snack")] : [])];
}

export function guideLogId(person, date, dish) {
  return `guide_${person}_${date}_${dish.id}`;
}

export function guideStats(meals, person, date) {
  const first = addDays(date, -6);
  const rows = meals.filter((m) => m.person === person && m.date >= first && m.date <= date && m.pregnancyDish);
  return { meals: rows.length, days: new Set(rows.map((m) => m.date)).size, dishes: new Set(rows.map((m) => m.pregnancyDish)).size };
}
