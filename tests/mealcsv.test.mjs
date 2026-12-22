import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseMeals, pastedCsv, saveNewMeals } from "../public/logic/mealcsv.js";
import { editRows, mealPatch } from "../public/logic/daily.js";
import { dayTotal } from "../public/logic/meals.js";
import * as mem from "../public/core/memdb.js";

const csv = name => readFileSync(new URL("../public/meal-" + name + ".csv", import.meta.url), "utf8").trim();
const example = csv("example"), header = csv("template");
const parse = (text, person = "p1") => parseMeals(text, person, "2026-12-21");

test("pasting plain or fenced CSV gives the same meals as uploading", () => {
  for (const raw of [example, "\n```csv\r\n" + example + "\r\n```\n", "```\n" + example + "\n```"])
    assert.deepEqual(parse(pastedCsv(raw)), parse(example));
  assert.throws(() => pastedCsv("  "), /header/);
  assert.throws(() => pastedCsv("é".repeat(131073)), /256 KB/);
  assert.throws(() => parse(pastedCsv("Here's the CSV:\n" + example)));
});

test("downloaded files match, group portions and support changing grams", () => {
  assert.equal(example.split(/\r?\n/)[0], header);
  const entries = parse("\ufeff" + example);
  assert.equal(entries.length, 2);
  const { body } = entries[0];
  assert.equal(body.items[0].name, "Nasi lemak, plain");
  assert.equal(dayTotal(entries.map(e => e.body)).kcal, 1038);
  const rows = editRows(body);
  rows[0].g = 100;
  assert.equal(mealPatch(body, { rows, now: 1 }).patch.items[0].kcal, 185);
});

test("reject empty, malformed, repeated, out of range or incomplete data before saving", () => {
  for (const bad of [header, example.replace("time", "when"), example.replace("08:30", "24:00"),
    example.replace("2026-12-20", "2026-02-30"), example.replace("2026-12-20", "2026-12-22"),
    example.replace("350", "3001"), example.replace("590", ""), example.replace("590", "-1"),
    example.replace("lunch", "other"), example.replace("Chicken", '"Chicken'),
    example + "\n" + example.split("\n").at(-1)]) assert.throws(() => parse(bad));
});

test("demo transactions skip previous imports including corrections and separate people", async () => {
  const db = mem.openMemory(() => ({})), ref = id => mem.doc(mem.collection(db, "meals"), id);
  const save = rows => mem.runTransaction(db, tx => saveNewMeals(tx, rows, ref));
  const rows = parse(example);
  assert.equal(await save(rows.slice(0, 1)), 1);
  assert.equal(await save(rows), 1);
  assert.equal(await save(parse(example.replace("370", "350"))), 0);
  assert.equal((await mem.getDoc(ref(rows[0].id))).data().items[0].kcal, 370);
  assert.equal(await save(parse(example, "p2")), 2);
});

test("times are read in any usual format and a blank time takes the meal's hour", async () => {
  const { readTime } = await import("../public/logic/mealcsv.js");
  const want = { "08:30": "08:30", "8:30": "08:30", "8.30": "08:30", "0830": "08:30", "830": "08:30",
    "13h00": "13:00", "13:00:00": "13:00", "8:30 AM": "08:30", "8:30pm": "20:30", "8 p.m.": "20:00",
    "12:00 am": "00:00", "12 PM": "12:00", "13:00 PM": "13:00", noon: "12:00", "20": "20:00",
    "2026-12-20T08:30:00Z": "08:30", "2026-12-20 19:45": "19:45", "2026-12-20T08:30:00+08:00": "08:30",
    "0.354166": "08:30" };
  for (const [t, v] of Object.entries(want)) assert.equal(readTime(t), v, t);
  for (const t of ["8", "24:00", "25:61", "abc", "13 xm"]) assert.equal(readTime(t), null, t);
  const pm = parse(example.replace("13:00", "1:00 PM").replace(/08:30/g, ""));
  assert.equal(pm[0].time, "08:00");
  assert.equal(pm[1].id, parse(example)[1].id);
});

test("imports become library foods and meal sets, reusing names already saved", async () => {
  const { presetsFrom, linkFoods } = await import("../public/logic/mealcsv.js");
  const entries = parse(example);
  let n = 0;
  const lib = [{ id: "egg", name: "boiled  EGG", kcal: 155 }];
  const plan = presetsFrom(entries, lib, [], () => "id" + n++, 5);
  assert.deepEqual(plan.foods.map(f => f.body.name), ["Nasi lemak, plain", "Chicken rice"]);
  assert.equal(plan.foods[0].body.kcal, 185);
  assert.deepEqual(plan.sets.map(s => [s.body.name, s.body.slots[0]]), [["Nasi lemak, plain + Boiled egg", "breakfast"], ["Chicken rice", "lunch"]]);
  assert.deepEqual(plan.sets[0].body.items, [{ food: "id0", g: 200 }, { food: "egg", g: 50 }]);
  const linked = linkFoods(entries, plan.foodOf);
  assert.equal(linked[0].body.items[1].food, "egg");
  assert.equal(linked[0].body.items[1].csvPer100.kcal, 156);
  // Second time round: everything is already in the library.
  const foods = [...lib, ...plan.foods.map(f => ({ id: f.id, ...f.body }))];
  const again = presetsFrom(entries, foods, plan.sets.map(s => ({ id: s.id, ...s.body })), () => "x");
  assert.equal(again.foods.length + again.sets.length, 0);
});

test("importing again after deleting the meal reuses the saved set and foods", async () => {
  const { presetsFrom } = await import("../public/logic/mealcsv.js");
  const row = (name, g = 100) => `2026-12-20,13:00,lunch,"${name}",${g},150,10,10,5`;
  const file = (...rows) => parse([header, ...rows].join("\n"));
  const long = "Nasi goreng kampung with fried egg, anchovies and plenty of water spinach";
  let n = 0;
  const id = () => "n" + n++;
  const first = presetsFrom(file(row("Grilled chicken"), row(long)), [], [], id);
  const foods = first.foods.map(f => ({ id: f.id, ...f.body })), sets = first.sets.map(s => ({ id: s.id, ...s.body }));
  assert.equal(sets.length, 1);
  const nothingNew = (entries, lib = foods, saved = sets) => {
    const p = presetsFrom(entries, lib, saved, id);
    assert.deepEqual([p.foods.length, p.sets.length, p.reused], [0, 0, [saved[0].name]]);
  };
  nothingNew(file(row("Grilled chicken"), row(long)));
  nothingNew(file(row(long, 180), row("grilled chicken.", 120))); // other order, grams and punctuation
  // Set and foods renamed since: still found.
  nothingNew(file(row("Grilled chicken"), row(long)), foods.map((f, i) => ({ ...f, name: "Mine " + i })), [{ ...sets[0], name: "My lunch" }]);
  // Foods saved before csvName, with the long name cut short.
  nothingNew(file(row("Grilled chicken"), row(long)), foods.map(({ csvName, ...f }) => f), [{ ...sets[0], name: "My lunch" }]);
  // A really different plate is still its own set.
  assert.equal(presetsFrom(file(row("Grilled chicken"), row("Papaya")), foods, sets, id).sets.length, 1);
});

test("a deleted meal imported again with reworded foods offers its old set", async () => {
  const { presetsFrom, presetWrites } = await import("../public/logic/mealcsv.js");
  const file = (name, time = "13:00", type = "lunch") => parse(`${header}\n2026-12-20,${time},${type},${name},100,150,10,10,5`);
  let n = 0;
  const id = () => "n" + n++;
  const first = presetsFrom(file("Ayam goreng"), [], [], id, 1);
  const foods = first.foods.map(f => ({ id: f.id, ...f.body })), sets = first.sets.map(s => ({ id: s.id, ...s.body, serves: 2 }));
  const again = (entries, saved = sets, ids = []) => presetsFrom(entries, foods, saved, id, 9, ids);

  const plan = again(file("Fried chicken", "13:30")); // another time, same meal
  assert.equal(plan.sets[0].was.id, sets[0].id);
  const up = presetWrites(plan);
  assert.deepEqual([up.sets.length, up.added, up.updated, up.sets[0].id], [1, 0, 1, sets[0].id]);
  const { name, created, updated, serves, items } = up.sets[0].body;
  assert.deepEqual([name, created, updated, serves, items[0].food], ["Fried chicken", 1, 9, 2, plan.foods[0].id]);
  assert.equal("id" in up.sets[0].body, false);
  const key = plan.sets[0].id;
  assert.equal(presetWrites(plan, { [key]: "keep" }).sets.length, 0);
  assert.equal(presetWrites(plan, { [key]: "new" }).sets[0].id, key);
  // The family's own name for the set stays.
  assert.equal(again(file("Fried chicken"), [{ ...sets[0], name: "My lunch" }]).sets[0].was.body.name, "My lunch");
  // Not offered: the first meal is still in the log, another meal type, or a set with no link.
  assert.equal(again(file("Fried chicken", "13:30"), sets, [sets[0].csvMeal]).sets[0].was, undefined);
  assert.equal(again(file("Fried chicken", "19:00", "dinner")).sets[0].was, undefined);
  assert.equal(again(file("Fried chicken"), sets.map(({ csvMeal, ...s }) => s)).sets[0].was, undefined);
  // Not offered while another meal in the file still uses that set.
  assert.equal(again([...file("Fried chicken"), ...file("Ayam goreng", "20:00", "dinner")]).sets[0].was, undefined);
});
