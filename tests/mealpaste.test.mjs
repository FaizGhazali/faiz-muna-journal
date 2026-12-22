import test from "node:test";
import assert from "node:assert/strict";
import { parseMeals, pastedCsv } from "../public/logic/mealcsv.js";
import { reviewOf, receiptText } from "../public/logic/mealpaste.js";

const head = "date,time,meal_type,food_name,weight_g,calories_kcal,carbs_g,protein_g,fat_g";
const csv = (...rows) => [head, ...rows].join("\n");
const dinner = d => [`${d},19:30,dinner,Ikan bakar,150,210,0,31,9`, `${d},19:30,dinner,Rice,190,250,52,5,3`];
const parse = text => parseMeals(pastedCsv(text), "p1", "2026-12-22");

test("a new meal is fresh, with its day's ids and kcal", () => {
  const r = reviewOf(parse(csv(...dinner("2026-12-22"))), []);
  assert.equal(r.fresh.length, 1);
  assert.equal(r.skipped.length, 0);
  assert.deepEqual(r.days, [{ date: "2026-12-22", ids: ["csv-p1-2026-12-22-dinner-1930"], count: 1, kcal: 460 }]);
});

test("the same paste again has nothing new", () => {
  const text = csv(...dinner("2026-12-22"));
  const first = reviewOf(parse(text), []);
  const again = reviewOf(parse(text), first.fresh.map(e => e.id));
  assert.equal(again.fresh.length, 0);
  assert.equal(again.skipped.length, 1);
  assert.deepEqual(again.days, []);
});

test("several days come oldest first", () => {
  const r = reviewOf(parse(csv(...dinner("2026-12-22"), ...dinner("2026-12-21"),
    "2026-12-21,08:00,breakfast,Egg,50,78,1,6,5")), []);
  assert.deepEqual(r.days.map(d => [d.date, d.count, d.kcal]), [["2026-12-21", 2, 538], ["2026-12-22", 1, 460]]);
});

test("receipt words and plurals", () => {
  assert.equal(receiptText({ saved: 1, kcal: 460 }), "1 meal saved · 460 kcal");
  assert.equal(receiptText({ saved: 2, skipped: 1, kcal: 1560, sets: 2, foods: 1 }),
    "2 meals saved · 1,560 kcal · 1 already in your log · 2 meal sets and 1 food saved for next time");
  assert.equal(receiptText({ saved: 0, skipped: 3 }), "No new meals: already in your log");
  assert.equal(receiptText({ saved: 0, sets: 1 }), "No new meals: already in your log · 1 meal set saved for next time");
});
