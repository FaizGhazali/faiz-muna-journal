import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HABITS_MAX, HABIT_COLORS, dayState, monthHabits, habitColors, rate, streaks, monthSummary, weekdayRates, slipDay,
  monthTrend, goesWith, usualHour, roomForHabit, monthDays, shiftMonth,
} from "../public/logic/habits.js";

const H = (id, extra = {}) => ({ id, owner: "p1", type: "habit", status: "active", title: id, created: "2026-11-01", ...extra });
const logsOf = (done = {}, skipped = {}) => {
  const out = {};
  for (const [d, ids] of Object.entries(done)) (out[d] ||= { done: [], skipped: [] }).done.push(...ids);
  for (const [d, ids] of Object.entries(skipped)) (out[d] ||= { done: [], skipped: [] }).skipped.push(...ids);
  return out;
};
const TODAY = "2026-11-21";

test("month helpers", () => {
  assert.equal(monthDays("2026-11").length, 30);
  assert.equal(monthDays("2024-02").length, 29);
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
});

test("dayState: done, skip, missed, open, off, future", () => {
  const h = H("w", { days: [1, 3, 5] }); // Mon Wed Fri
  const logs = logsOf({ "2026-11-02": ["w"] }, { "2026-11-04": ["w"] });
  assert.equal(dayState(h, logs, "2026-11-02", TODAY), "done");
  assert.equal(dayState(h, logs, "2026-11-04", TODAY), "skip");
  assert.equal(dayState(h, logs, "2026-11-06", TODAY), "missed");
  assert.equal(dayState(h, logs, "2026-11-03", TODAY), "off"); // a Tuesday
  assert.equal(dayState(h, logs, "2026-11-25", TODAY), "future");
  assert.equal(dayState(H("x"), {}, TODAY, TODAY), "open");
  assert.equal(dayState(H("x", { created: "2026-11-10" }), {}, "2026-11-05", TODAY), "off");
  assert.equal(dayState(H("x", { status: "done", doneOn: "2026-11-10" }), {}, "2026-11-12", TODAY), "off");
  assert.equal(dayState(H("x", { status: "paused" }), {}, "2026-11-12", TODAY), "off");
  // a tick counts even on a day it wasn't planned
  assert.equal(dayState(h, logsOf({ "2026-11-03": ["w"] }), "2026-11-03", TODAY), "done");
});

test("monthHabits: going or ticked, capped, in start order", () => {
  const hs = [H("b", { created: "2026-11-05" }), H("a"), H("old", { status: "done", doneOn: "2026-10-01" }), H("later", { created: "2026-12-02" }), { ...H("t"), type: "task" }];
  const { shown, extra } = monthHabits(hs, {}, "2026-11", TODAY);
  assert.deepEqual(shown.map((h) => h.id), ["a", "b"]);
  assert.equal(extra, 0);
  // a finished habit still shows in a month it was ticked
  const oct = monthHabits(hs, logsOf({ "2026-10-01": ["old"] }), "2026-10", TODAY);
  assert.ok(oct.shown.some((h) => h.id === "old"));
  const many = Array.from({ length: HABITS_MAX + 2 }, (_, i) => H(`h${i}`));
  const capped = monthHabits(many, {}, "2026-11", TODAY);
  assert.equal(capped.shown.length, HABITS_MAX);
  assert.equal(capped.extra, 2);
});

test("roomForHabit stops at the cap", () => {
  const acts = Array.from({ length: HABITS_MAX }, (_, i) => H(`h${i}`));
  assert.equal(roomForHabit(acts, "p1"), false);
  assert.equal(roomForHabit(acts.slice(1), "p1"), true);
  assert.equal(roomForHabit([...acts.slice(1), H("p", { status: "paused" })], "p1"), true);
  assert.equal(roomForHabit(acts, "p2"), true);
});

test("habitColors: one colour each, stable when another is added", () => {
  const hs = Array.from({ length: 6 }, (_, i) => H(`id${i}`));
  const c = habitColors(hs);
  assert.equal(new Set(Object.values(c)).size, 6);
  Object.values(c).forEach((v) => assert.ok(HABIT_COLORS.includes(v)));
  const more = habitColors([...hs, H("new", { created: "2026-11-20" })]);
  for (const h of hs) assert.equal(more[h.id], c[h.id]);
});

test("rate and streaks", () => {
  const h = H("w");
  const logs = logsOf({ "2026-11-01": ["w"], "2026-11-02": ["w"], "2026-11-04": ["w"], "2026-11-05": ["w"], "2026-11-06": ["w"] }, { "2026-11-03": ["w"] });
  const r = rate(h, logs, "2026-11-01", "2026-11-07", TODAY);
  assert.deepEqual(r, { done: 5, due: 6, pct: 5 / 6 }); // the 7th was missed, the 3rd skipped
  const s = streaks(h, logs, "2026-11-01", "2026-11-06", TODAY);
  assert.deepEqual(s, { best: 5, now: 5 }); // skipping didn't break it
  assert.deepEqual(streaks(h, logs, "2026-11-01", "2026-11-07", TODAY).now, 0);
  // today not ticked yet keeps the streak alive
  assert.equal(streaks(h, logsOf({ "2026-11-20": ["w"] }), "2026-11-20", TODAY, TODAY).now, 1);
  assert.equal(rate(H("n", { created: "2026-12-01" }), {}, "2026-11-01", "2026-11-30", TODAY).pct, null);
});

test("monthSummary adds up and compares with last month", () => {
  const a = H("a", { created: "2026-10-01" }), b = H("b", { created: "2026-10-01" });
  const done = {};
  for (let d = 1; d <= 20; d++) done[`2026-11-${String(d).padStart(2, "0")}`] = d % 2 ? ["a", "b"] : ["a"];
  for (let d = 1; d <= 31; d++) if (d % 3 === 0) done[`2026-10-${String(d).padStart(2, "0")}`] = ["a"];
  const s = monthSummary([a, b], logsOf(done), "2026-11", TODAY);
  assert.equal(s.rows[0].done, 20);
  assert.equal(s.rows[1].done, 10);
  assert.equal(s.total.due, 40);          // 20 days each; today is open
  assert.equal(s.best.id, "a");
  assert.equal(s.best.best, 20);
  assert.ok(s.prev.pct < s.total.pct);
});

test("weekdayRates and slipDay find the weekday that slips", () => {
  const h = H("s", { created: "2026-08-01" });
  const done = {};
  for (let d = "2026-08-01"; d < "2026-11-21"; ) {
    const day = new Date(d).getUTCDay();
    if (day !== 6) done[d] = ["s"]; // never on Saturdays
    const t = new Date(d); t.setUTCDate(t.getUTCDate() + 1); d = t.toISOString().slice(0, 10);
  }
  const w = weekdayRates(h, logsOf(done), "2026-09-01", "2026-11-20", TODAY);
  assert.equal(w[6].done, 0);
  assert.ok(w[6].due >= 10);
  const slip = slipDay([h], logsOf(done), "2026-09-01", "2026-11-20", TODAY);
  assert.equal(slip.id, "s");
  assert.equal(slip.day, 6);
  assert.equal(slipDay([h], logsOf({}), "2026-09-01", "2026-11-20", TODAY), null); // all missed: no weekday stands out
});

test("monthTrend gives one value per month, null before it started", () => {
  const h = H("w", { created: "2026-10-01" });
  const t = monthTrend(h, logsOf({ "2026-10-05": ["w"], "2026-11-05": ["w"], "2026-11-06": ["w"] }), "2026-11", TODAY, 3);
  assert.deepEqual(t.map((x) => x.month), ["2026-09", "2026-10", "2026-11"]);
  assert.equal(t[0].pct, null);
  assert.equal(t[1].pct, 1 / 31);
  assert.equal(t[2].pct, 2 / 20);
});

test("goesWith compares done days with missed days, and needs enough of both", () => {
  const h = H("w");
  const done = { "2026-11-01": ["w"], "2026-11-02": ["w"], "2026-11-03": ["w"] };
  const mood = { "2026-11-01": 5, "2026-11-02": 4, "2026-11-03": 3, "2026-11-04": 2, "2026-11-05": 2, "2026-11-06": 2 };
  const g = goesWith(h, logsOf(done), mood, "2026-11-01", "2026-11-20", TODAY);
  assert.deepEqual(g, { with: 4, without: 2, nWith: 3, nWithout: 3 });
  delete mood["2026-11-06"];
  assert.equal(goesWith(h, logsOf(done), mood, "2026-11-01", "2026-11-20", TODAY), null);
  const ran = { "2026-11-01": true, "2026-11-02": true, "2026-11-03": false, "2026-11-04": false, "2026-11-05": true, "2026-11-06": false };
  assert.deepEqual(goesWith(h, logsOf(done), ran, "2026-11-01", "2026-11-20", TODAY), { with: 2 / 3, without: 1 / 3, nWith: 3, nWithout: 3 });
});

test("usualHour is the median tick hour", () => {
  const m = (hour, item = "w") => ({ item, act: "done", hour });
  assert.equal(usualHour([m(21), m(22)], "w"), null);
  assert.equal(usualHour([m(21), m(22), m(9), m(23), m(5, "x"), { item: "w", act: "later", hour: 1 }], "w"), 21);
});

test("nextTick: done, and a second tap clears it; canTick: today only", async () => {
  const { nextTick, canTick } = await import("../public/logic/habits.js");
  assert.equal(nextTick("open"), "done");
  assert.equal(nextTick("off"), "done");
  assert.equal(nextTick("done"), null);
  const h = H("w", { created: "2026-11-05" });
  assert.equal(canTick(h, TODAY, TODAY), true);
  assert.equal(canTick(h, "2026-11-20", TODAY), false); // the past can't be changed
  assert.equal(canTick(h, "2026-11-22", TODAY), false);
  assert.equal(canTick(H("x", { created: "2026-11-22" }), TODAY, TODAY), false);
  assert.equal(canTick(H("x", { status: "done", doneOn: "2026-11-10" }), TODAY, TODAY), false);
  assert.equal(canTick(H("x", { status: "paused" }), TODAY, TODAY), false);
});
