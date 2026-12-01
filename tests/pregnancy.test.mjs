import test from "node:test";
import assert from "node:assert/strict";
import { DISHES } from "../public/features/meals/pregnancymenu.js";
import { MONTHS, calendarDay, dailyMenu, guideLogId, guideStats, monthOf } from "../public/logic/pregnancy.js";

test("the nine month menus cover every day through week 40", () => {
  const dishes = Object.values(DISHES).flat();
  assert.equal(new Set(dishes.map((d) => d.id)).size, dishes.length);
  const seen = new Set();
  for (let week = 1; week <= 40; week++) {
    assert.equal(MONTHS.filter((m) => m.from <= week && m.to >= week).length, 1);
    assert.ok(MONTHS[monthOf(week)]);
    const fish = [];
    for (let day = 1; day <= 7; day++) {
      const menu = dailyMenu(DISHES, week, day);
      assert.deepEqual(menu.filter((d) => d.slot !== "snack").map((d) => d.slot), ["breakfast", "lunch", "dinner"]);
      assert.equal(menu.filter((d) => d.slot === "snack").length, week <= 12 ? 1 : week <= 28 ? 2 : 3);
      assert.equal(new Set(menu.map((d) => d.id)).size, menu.length);
      for (const dish of menu) {
        assert.ok(dish.name && dish.why && dish.serve);
        seen.add(dish.id);
        if (/tilapia|sardin|kembung/i.test(dish.name)) fish.push(dish.id);
      }
    }
    assert.equal(fish.length, 2);
  }
  assert.equal(seen.size, dishes.length);
});

test("clinic due dates select the menu using local calendar days, including leap day", () => {
  assert.deepEqual(calendarDay("2024-12-05", "2024-02-29"), { week: 1, day: 1 });
  assert.deepEqual(calendarDay("2024-12-05", "2024-03-07"), { week: 2, day: 1 });
  assert.deepEqual(calendarDay("2024-12-05", "2024-12-04"), { week: 40, day: 7 });
  assert.deepEqual(calendarDay("2024-12-05", "2024-12-10"), { week: 40, day: 7 });
  for (const invalid of ["2024-02-31", "", null]) assert.equal(calendarDay(invalid, "2024-02-29"), null);
});

test("guide history counts actual logs for one person in the selected seven days", () => {
  const dish = DISHES.breakfast[0];
  const row = { person: "p1", date: "2026-11-30", pregnancyDish: dish.id };
  const meals = [row, { ...row, date: "2026-11-25" }, { ...row, person: "p2" }, { ...row, date: "2026-11-24" }, { ...row, date: "2026-12-02" }, { ...row, pregnancyDish: null }];
  assert.deepEqual(guideStats(meals, "p1", "2026-12-01"), { meals: 2, days: 2, dishes: 1 });
  assert.equal(guideLogId("p1", row.date, dish), guideLogId("p1", row.date, { ...dish, name: "Renamed" }));
  assert.notEqual(guideLogId("p1", row.date, dish), guideLogId("p2", row.date, dish));
});
