import { csvRows } from "../core/csv.js";
import { iso, parse, addDays } from "../core/util.js";
import { SLOTS, MACROS, readFood } from "./meals.js";
import { G_MAX } from "./daily.js";
import { splitCount, pieceFrom } from "./pieces.js";

const fields = "date,time,meal_type,food_name,weight_g,calories_kcal,carbs_g,protein_g,fat_g".split(",");

// Accept a single Markdown code block copied from chat, without guessing where prose ends.
export function pastedCsv(raw) {
  if (new Blob([raw]).size > 256 * 1024) throw new Error("Paste up to 256 KB at a time.");
  const text = raw.trim();
  const csv = text.match(/^```(?:csv|text)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i)?.[1].trim() ?? text;
  if (!csv) throw new Error("Paste the CSV header and at least one food row.");
  return csv;
}

// A blank time takes the meal's usual hour, so a file without times still groups each meal.
export const SLOT_TIME = { breakfast: "08:00", lunch: "13:00", dinner: "19:30", snack: "16:00" };
const pad = n => String(n).padStart(2, "0");
const hm = (h, m) => (h >= 0 && h < 24 && m >= 0 && m < 60 ? pad(h) + ":" + pad(m) : null);

// Any time an AI or a spreadsheet tends to write, as 24-hour "HH:MM" (null = can't tell).
// 08:30, 8:30, 8.30, 0830, 830, 13h00, 13:00:00, 8:30 AM, 8:30pm, 8 p.m., 12 noon, midnight,
// 2026-12-20T08:30:00(Z|+08:00), 2026-12-20 08:30, an Excel day fraction (0.354…) or a Unix time.
// A zone or offset is ignored: the time is read as written, which is what the person ate by their clock.
export function readTime(raw) {
  let s = String(raw ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!s) return null;
  if (s === "noon" || s === "12 noon" || s === "midday") return "12:00";
  if (s === "midnight") return "00:00";
  if (/^\d{10}(\d{3})?$/.test(s)) { // Unix seconds or milliseconds, read on this phone's clock
    const d = new Date(Number(s) * (s.length === 10 ? 1000 : 1));
    return hm(d.getHours(), d.getMinutes());
  }
  if (/^0?\.\d+$/.test(s)) { // spreadsheet time: a fraction of a day
    const mins = Math.round(Number(s) * 1440) % 1440;
    return hm(Math.floor(mins / 60), mins % 60);
  }
  s = s.replace(/^\d{4}-\d\d-\d\d[t ]/, "").replace(/(z|[+-]\d\d:?\d\d)$/, "").trim();
  const ap = s.match(/\s?([ap])\.?\s?m\.?$/);
  if (ap) s = s.slice(0, ap.index).trim();
  let h, m;
  let t = s.match(/^(\d{1,2})(?:[:.h](\d{2})(?:[:.]\d{2}(?:\.\d+)?)?)?h?$/);
  if (t) { h = +t[1]; m = t[2] ? +t[2] : 0; }
  else if ((t = s.match(/^(\d{1,2})(\d{2})$/))) { h = +t[1]; m = +t[2]; }
  else return null;
  if (ap) {
    if (h < 1 || h > 23) return null;
    if (h <= 12) h = (h % 12) + (ap[1] === "p" ? 12 : 0); // "13:00 PM" is just 13:00
  } else if (/^\d{1,2}$/.test(s) && h >= 1 && h <= 12) {
    // A bare "8" could be morning or night: ask for am / pm (8h, 20 and 0800 are fine).
    return null;
  }
  return hm(h, m);
}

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
    const [date, rawTime, type, name, ...values] = fields.map(k => row[keys.indexOf(k)].trim());
    const slot = type.toLowerCase();
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || date < earliest || date > today || iso(parse(date)) !== date)
      fail("Use YYYY-MM-DD from " + earliest + " through " + today + ".");
    if (!Object.hasOwn(SLOTS, slot)) fail("Choose breakfast, lunch, dinner or snack.");
    const time = rawTime ? readTime(rawTime) : SLOT_TIME[slot];
    if (!time) fail(`Couldn't read the time "${rawTime}". Try 13:00 or 1:00 PM.`);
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
    // "Dark Chocolate 99% (3 small bars)" is the food "Dark Chocolate 99%" eaten as 3 small bars, so 2 bars next time
    // is still the same food and set, and the plate can count it in bars.
    const c = splitCount(name);
    const item = { food: id + "-" + body.items.length, name: c.name, g, kcal, carb, protein, fat };
    if (c.n) item.count = { n: c.n, one: c.one, many: c.many };
    item.csvPer100 = Object.fromEntries(MACROS.map(k => [k, item[k] * 100 / g]));
    body.items.push(item);
    body.name = body.items.map(x => x.name).join(" + ").slice(0, 80);
  }
  if (!groups.size) throw new Error("Add at least one food under the header.");
  return [...groups.values()];
}

// Same food or set name, whatever the case, spacing, punctuation or a plural "s" ("Nasi lemak, plain" = "nasi lemak (plain)").
export const nameKey = s => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}.%]+/gu, " ")
  .split(" ").map(w => w.replace(/^\.+|\.+$/g, "")).filter(Boolean)
  .map(w => (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w)).join(" ");
const SET_NAME_MAX = 60, FOOD_NAME_MAX = 60; // FOOD_NAME_MAX = where readFood() cuts a name

// The library foods and meal sets a CSV adds, so next time it's one tap on the meal card.
// A food already in the library is reused (its numbers are never changed), found by its name or by the name a CSV
// first gave it (csvName, kept when the family renames it); a new one is saved per 100 g from the portion.
// One set per distinct plate, offered at that meal. A set already saved with the same foods (any order or grams) or
// the same name is reused, never saved again. newId() gives a doc id, called once per new doc, so the caller can keep
// the plan for a retry. Returns { foods, sets, reused (names of saved sets), foodOf (name key → id), bad (names) }.
// A set remembers the meal it came from (csvMeal). When that meal was deleted and one comes in for the same person,
// day and meal with other foods (an AI reworded them), the new set carries `was` = { id, name, body }: the saved set and
// what it becomes if the person says "update that set". mealIds = every meal id already in the log.
export function presetsFrom(entries, library, savedSets, newId, now = Date.now(), mealIds = []) {
  const foodOf = new Map();
  const know = (name, id) => { const k = nameKey(name); if (k && !foodOf.has(k)) foodOf.set(k, id); };
  for (const f of library) know(f.name, f.id);
  for (const f of library) know(f.csvName, f.id);
  // A food saved before counts were read ("… (3 small bars)") is the same food as "…" now.
  for (const f of library) { know(splitCount(f.name).name, f.id); know(splitCount(f.csvName).name, f.id); }
  // Two library foods with one name count as the same food when plates are compared.
  const same = new Map(library.map(f => [f.id, foodOf.get(nameKey(f.name)) || f.id]));
  const plateKey = items => [...new Set(items.map(x => same.get(x.food) || x.food))].sort().join("|");
  const foods = [], sets = [], bad = [], reused = new Map();
  const logged = new Set(mealIds), claimed = new Set();
  const plates = new Map(), names = new Map(); // key → the saved set, or null for one this file adds
  for (const s of savedSets) {
    if (s.items?.length) plates.set(plateKey(s.items), s);
    names.set(nameKey(s.name), s);
  }
  for (const { body } of entries) for (const it of body.items) {
    const k = nameKey(it.name);
    if (foodOf.has(k) || bad.includes(it.name)) continue;
    // Foods imported before csvName was kept have long names cut short.
    const cut = it.name.length > FOOD_NAME_MAX && foodOf.get(nameKey(it.name.slice(0, FOOD_NAME_MAX)));
    if (cut && library.some(f => f.id === cut && !f.csvName)) { foodOf.set(k, cut); continue; }
    const { food } = readFood({ name: it.name, ...it.csvPer100 });
    if (!food) { bad.push(it.name); continue; }
    const id = newId(), piece = it.count && pieceFrom(it.g, it.count.n, it.count.one, it.count.many);
    foods.push({ id, body: { ...food, ...(piece ? { piece } : {}), from: "csv", csvName: it.name, created: now, updated: now } });
    foodOf.set(k, id);
  }
  for (const { id: mealId, body } of entries) {
    const items = body.items.map(it => ({ food: foodOf.get(nameKey(it.name)), g: it.g }));
    if (items.some(x => !x.food)) continue;
    const name = (body.items.length === 1 ? body.items[0].name : body.name).slice(0, SET_NAME_MAX).trim();
    const pk = plateKey(items), nk = nameKey(name);
    if (plates.has(pk) || names.has(nk)) {
      const old = plates.get(pk) || names.get(nk);
      if (old) reused.set(old.id, old.name);
      continue;
    }
    plates.set(pk, null); names.set(nk, null);
    const set = { id: newId(), body: { name, items, slots: [body.slot], from: "csv", csvMeal: mealId, csvName: name, created: now, updated: now } };
    const old = !logged.has(mealId) && savedSets.filter(s => s.csvMeal && !claimed.has(s.id) && !logged.has(s.csvMeal) && slotKey(s.csvMeal) === slotKey(mealId))
      .sort((a, b) => (b.csvMeal === mealId) - (a.csvMeal === mealId))[0];
    if (old) {
      claimed.add(old.id);
      const { id, ...rest } = old;
      // A name the family gave the set stays; the CSV's own name follows the new foods.
      set.was = { id, name: old.name, body: { ...rest, name: old.name === old.csvName ? name : old.name, items, csvMeal: mealId, csvName: name, updated: now } };
    }
    sets.push(set);
  }
  // A saved set another meal in this file still uses as it is isn't offered for updating.
  for (const s of sets) if (s.was && reused.has(s.was.id)) delete s.was;
  return { foods, sets, reused: [...reused.values()], foodOf, bad };
}

const slotKey = id => id.slice(0, id.lastIndexOf("-")); // a CSV meal id without its time

// The library docs to write. choices[set id] = "update" (default) | "keep" | "new", for the sets that carry `was`.
export function presetWrites(plan, choices = {}) {
  const sets = [];
  let added = 0, updated = 0;
  for (const s of plan.sets) {
    const pick = s.was ? choices[s.id] || "update" : "new";
    if (pick === "new") { sets.push({ id: s.id, body: s.body }); added++; }
    else if (pick === "update") { sets.push({ id: s.was.id, body: s.was.body }); updated++; }
  }
  return { foods: plan.foods, sets, added, updated };
}

// The meals pointing at the library foods, so usual grams are learned from imports too.
// Each item keeps its own csvPer100, so a later edit still uses the file's numbers.
export const linkFoods = (entries, foodOf) => entries.map(e => ({ ...e, body: { ...e.body,
  items: e.body.items.map(it => ({ ...it, food: foodOf.get(nameKey(it.name)) || it.food })) } }));

// Firestore requires all reads before writes, including on a transaction retry.
// extra = [{ ref, body }] library docs (new, or a set being updated) written in the same transaction.
export async function saveNewMeals(tx, entries, ref, extra = []) {
  const refs = entries.map(e => ref(e.id));
  const snapshots = await Promise.all(refs.map(r => tx.get(r)));
  let saved = 0;
  snapshots.forEach((s, i) => {
    if (s.exists()) return;
    tx.set(refs[i], entries[i].body);
    saved++;
  });
  for (const x of extra) tx.set(x.ref, x.body);
  return saved;
}
