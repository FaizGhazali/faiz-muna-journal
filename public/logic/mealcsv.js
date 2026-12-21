import { csvRows } from "../core/csv.js";
import { iso, parse, addDays } from "../core/util.js";
import { SLOTS, MACROS } from "./meals.js";
import { G_MAX } from "./daily.js";

const fields = "date,time,meal_type,food_name,weight_g,calories_kcal,carbs_g,protein_g,fat_g".split(",");

export function parseMeals(text, person, today) {
  const [header = [], ...rows] = csvRows(text, { strict: true });
  const keys = header.map(k => k.trim().toLowerCase());
  if (keys.length !== fields.length || fields.some(k => !keys.includes(k)))
    throw new Error("Use the nine column names in the template. Column order can vary.");
  const groups = new Map(), seen = new Set(), earliest = addDays(today, -380);
  for (const [i, row] of rows.entries()) {
    if (row.length === 1 && !row[0].trim()) continue;
    const fail = message => { throw new Error("Row " + (i + 2) + ": " + message); };
    if (row.length !== fields.length) fail("Expected nine cells. Put quotes around names containing commas.");
    const [date, time, type, name, ...values] = fields.map(k => row[keys.indexOf(k)].trim());
    const slot = type.toLowerCase();
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || date < earliest || date > today || iso(parse(date)) !== date)
      fail("Use YYYY-MM-DD from " + earliest + " through " + today + ".");
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail("Use 24-hour HH:MM.");
    if (!Object.hasOwn(SLOTS, slot)) fail("Choose breakfast, lunch, dinner or snack.");
    if (!name || name.length > 80 || /[\x00-\x1f\ufffd]/.test(name)) fail("Use a single food name of 1–80 characters.");
    const [g, kcal, carb, protein, fat] = values.map((v, j) => {
      if (!/^\d+(\.\d+)?$/.test(v) || !Number.isFinite(Number(v))) fail("Check " + fields[j + 4] + ". Use a non-negative number without units.");
      return Number(v);
    });
    if (!Number.isInteger(g) || g < 1 || g > G_MAX) fail("Use whole grams from 1 to " + G_MAX + ".");
    if (kcal > 10 * g || Math.max(carb, protein, fat) > g) fail("Check the nutrition values for this portion.");
    // Stable across retries, reordered files and edits. Never replace an existing import.
    const id = ["csv", person, date, slot, time.replace(":", "")].join("-");
    const key = JSON.stringify([id, name.toLowerCase(), g, kcal, carb, protein, fat]);
    if (seen.has(key)) fail("Repeated food row. Combine identical portions or use separate times.");
    seen.add(key);
    if (seen.size > 500) fail("Split this file into batches of up to 500 foods.");
    if (!groups.has(id)) {
      if (groups.size >= 100) fail("Import up to 100 meals at once.");
      groups.set(id, { id, time, body: { person, date, slot, at: new Date(date + "T" + time).getTime(), items: [] } });
    }
    const { body } = groups.get(id);
    const item = { food: id + "-" + body.items.length, name, g, kcal, carb, protein, fat };
    item.csvPer100 = Object.fromEntries(MACROS.map(k => [k, item[k] * 100 / g]));
    body.items.push(item);
    body.name = body.items.map(x => x.name).join(" + ").slice(0, 80);
  }
  if (!groups.size) throw new Error("Add at least one food under the header.");
  return [...groups.values()];
}

// Firestore requires all reads before writes, including on a transaction retry.
export async function saveNewMeals(tx, entries, ref) {
  const refs = entries.map(e => ref(e.id));
  const snapshots = await Promise.all(refs.map(r => tx.get(r)));
  let saved = 0;
  snapshots.forEach((s, i) => {
    if (s.exists()) return;
    tx.set(refs[i], entries[i].body);
    saved++;
  });
  return saved;
}
