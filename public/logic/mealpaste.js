// What a pasted meal CSV is about to do, and the short receipt afterwards. Pure; tested in tests/mealpaste.test.mjs.
import { total } from "./meals.js";

/** entries = parseMeals() output; existingIds = meal ids already saved. days (oldest first) cover the new meals only. */
export function reviewOf(entries, existingIds) {
  const have = new Set(existingIds);
  const fresh = entries.filter(e => !have.has(e.id)), skipped = entries.filter(e => have.has(e.id));
  const byDate = new Map();
  for (const { id, body } of fresh) {
    const d = byDate.get(body.date) || { date: body.date, ids: [], count: 0, kcal: 0 };
    d.ids.push(id);
    d.count++;
    d.kcal += total(body.items).kcal;
    byDate.set(body.date, d);
  }
  return { fresh, skipped, days: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)) };
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** kcal 0 = not known (leave it out). sets / foods = library docs saved for next time; updated = saved sets changed. */
export function receiptText({ saved = 0, skipped = 0, kcal = 0, sets = 0, foods = 0, updated = 0 } = {}) {
  const parts = saved
    ? [`${plural(saved, "meal")} saved`, kcal && `${Math.round(kcal).toLocaleString("en-US")} kcal`, skipped && `${skipped} already in your log`]
    : ["No new meals: already in your log"];
  const extra = [sets && plural(sets, "meal set"), foods && plural(foods, "food")].filter(Boolean).join(" and ");
  if (extra) parts.push(`${extra} saved for next time`);
  if (updated) parts.push(`${plural(updated, "meal set")} updated`);
  return parts.filter(Boolean).join(" · ");
}
