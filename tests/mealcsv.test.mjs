import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseMeals, saveNewMeals } from "../public/logic/mealcsv.js";
import { editRows, mealPatch } from "../public/logic/daily.js";
import { dayTotal } from "../public/logic/meals.js";
import * as mem from "../public/core/memdb.js";

const csv = name => readFileSync(new URL("../public/meal-" + name + ".csv", import.meta.url), "utf8").trim();
const example = csv("example"), header = csv("template");
const parse = (text, person = "p1") => parseMeals(text, person, "2026-12-21");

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
