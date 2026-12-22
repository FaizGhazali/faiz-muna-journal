// The Daily log's rules (logic/meals.js): the missing-meal row, a meal's own time, the order and the day's totals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { missingMeal, mealTime, mealOrder, daySummary } from "../public/logic/meals.js";
import { iso } from "../public/core/util.js";

const now = (hour) => ({ isToday: true, hour });
test("the missing meal follows the clock and what's in", () => {
  assert.equal(missingMeal([], now(8)), "breakfast");
  assert.equal(missingMeal(["breakfast"], now(8)), "lunch"); // the next one ahead
  assert.equal(missingMeal(["breakfast", "lunch"], now(14)), "dinner");
  assert.equal(missingMeal([], now(20)), "dinner"); // not breakfast at 8 pm
  assert.equal(missingMeal(["dinner"], now(20)), "lunch");
  assert.equal(missingMeal(["breakfast", "lunch", "dinner"], now(20)), null);
  assert.equal(missingMeal(["snack", "snack"], now(13)), "lunch"); // a snack never fills a meal
  assert.equal(missingMeal(["lunch"], { isToday: false, hour: 9 }), "breakfast");
});
test("a meal typed the day after has no known time", () => {
  const at = new Date(2026, 11, 22, 8, 15).getTime();
  assert.equal(mealTime({ date: "2026-12-22", at }, iso).getHours(), 8);
  assert.equal(mealTime({ date: "2026-12-21", at }, iso), null);
  assert.equal(mealTime({ date: "2026-12-22" }, iso), null);
});
test("the log reads breakfast to snack, several of one kind by time", () => {
  const ms = [{ id: 1, slot: "snack", at: 1 }, { id: 2, slot: "lunch", at: 9 }, { id: 3, slot: "breakfast", at: 5 }, { id: 4, slot: "lunch", at: 3 }];
  assert.deepEqual(mealOrder(ms).map((m) => m.id), [3, 4, 2, 1]);
});
test("a day without grams is unknown, not zero", () => {
  assert.deepEqual(daySummary([]), { t: null, n: 0, left: 0 });
  assert.equal(daySummary([{ slot: "lunch", pregnancyDish: "x" }]).t, null);
  const s = daySummary([{ items: [{ kcal: 450, protein: 14, carb: 49, fat: 22 }] }, { items: [{ kcal: 650, protein: 42, carb: 80, fat: 18 }] }, { pregnancyDish: "x" }]);
  assert.deepEqual(s, { t: { kcal: 1100, carb: 129, protein: 56, fat: 40 }, n: 3, left: 1 });
});
