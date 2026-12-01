import test from "node:test";
import assert from "node:assert/strict";
import { DISHES } from "../public/features/meals/pregnancymenu.js";
import { AISLES, AKA, GROCERIES } from "../public/features/meals/pregnancygroceries.js";
import { MONTHS, calendarDay, dailyMenu, dueFromWeeks, groceryList, guideLogId, guideStats, guideWeek, menuDay, monthOf, nextDish, withSwaps } from "../public/logic/pregnancy.js";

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

test("one strip of seven real days: the pregnancy week, or Monday to Sunday when there's none", () => {
  const w = guideWeek("2024-12-05", "2024-03-09"); // week 2, day 3
  assert.deepEqual([w.week, w.following, w.days[0].date, w.days[6].date], [2, true, "2024-03-07", "2024-03-13"]);
  assert.deepEqual(menuDay("2024-12-05", "2024-03-09"), { week: 2, day: 3 });
  const b = guideWeek("", "2026-12-06", 7); // a Sunday, just browsing
  assert.deepEqual([b.week, b.following, b.days[0].date, b.days[6].date], [7, false, "2026-11-30", "2026-12-06"]);
  // Past the due date the menu keeps turning instead of repeating one day.
  assert.notDeepEqual(menuDay("2024-12-05", "2024-12-09"), menuDay("2024-12-05", "2024-12-10"));
  assert.equal(guideWeek("2024-12-05", "2024-12-09").week, 40);
  assert.equal(guideWeek("2024-12-05", "2024-02-01").week, 1);
  assert.equal(dueFromWeeks(0, "2024-02-29"), "2024-12-05");
  assert.deepEqual(menuDay(dueFromWeeks(9, "2026-12-01"), "2026-12-01"), { week: 10, day: 1 });
});

test("swapping a dish never repeats one that day, brings in more fish, or touches the rest", () => {
  for (let week = 1; week <= 40; week += 3) for (let day = 1; day <= 7; day++) {
    const menu = dailyMenu(DISHES, week, day);
    assert.equal(new Set(menu.map((d) => d.key)).size, menu.length);
    for (const { key, id } of menu) {
      let picks = {};
      const seen = new Set();
      for (let i = 0; i < 20; i++) {
        const d = nextDish(DISHES, menu, picks, key);
        picks = { [key]: d.id };
        seen.add(d.id);
        const now = withSwaps(menu, DISHES, picks);
        assert.equal(new Set(now.map((x) => x.id)).size, now.length);
        assert.deepEqual(now.filter((x) => x.key !== key), menu.filter((x) => x.key !== key));
        if (d.id !== id) assert.doesNotMatch(d.name, /tilapia|sardin|kembung/i);
      }
      assert.ok(seen.has(id), "you can get back to the day's own dish");
    }
  }
  assert.deepEqual(withSwaps(dailyMenu(DISHES, 1, 1), DISHES, { lunch: "gone" }), dailyMenu(DISHES, 1, 1));
});

test("a week's shopping says each grocery once, in an aisle, and every dish has groceries", () => {
  const all = Object.values(DISHES).flat();
  for (const d of all) assert.ok(GROCERIES[d.id], d.id);
  const list = groceryList(all, GROCERIES, AISLES);
  assert.deepEqual(list.find((a) => a.name === "Other"), undefined);
  const names = list.flatMap((a) => a.items.map((i) => i.name));
  assert.equal(new Set(names).size, names.length);
  assert.equal(list.flatMap((a) => a.items).find((i) => i.name === "Eggs").uses, all.filter((d) => GROCERIES[d.id].split("|").includes("Eggs")).length);
  for (const n of Object.keys(AKA)) assert.ok(names.includes(n), n);
  assert.deepEqual(groceryList([], GROCERIES, AISLES), []);
});
