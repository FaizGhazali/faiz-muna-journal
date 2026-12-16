import { test } from "node:test";
import assert from "node:assert/strict";
import { identityScore, identityDay, classifyScore, dayKind, identityMonth, livedText, crossOf } from "../public/logic/identity.js";

const T = "2026-12-16";
const h = (id, extra = {}) => ({ id, type: "habit", status: "active", owner: "p1", started: "2026-11-01", ...extra });

test("the brief's table, on the boundaries", () => {
  const want = { 0: "failed", 1: "failed", 29: "failed", 30: "gloomy", 31: "gloomy", 60: "gloomy", 61: "success", 100: "success" };
  for (const [s, k] of Object.entries(want)) assert.equal(classifyScore(+s), k, `score ${s}`);
  for (const bad of [null, undefined, NaN, -1, 101]) assert.equal(classifyScore(bad), "unrecorded");
});

test("score = done out of due; skipped and off days don't count; nothing due = no score", () => {
  const habits = [h("a"), h("b"), h("c")];
  const logs = { "2026-12-10": { done: ["a", "b"], skipped: ["c"] }, "2026-12-11": { done: ["a"] } };
  assert.equal(identityScore(habits, logs, "2026-12-10", T), 100);
  assert.equal(identityScore(habits, logs, "2026-12-11", T), 33);
  assert.equal(identityScore(habits, logs, "2026-12-12", T), 0);          // all missed = exactly 0 (Failed)
  assert.equal(identityScore(habits, logs, "2026-10-01", T), null);       // before any habit started: missing
  assert.equal(identityScore([], logs, "2026-12-10", T), null);
  assert.equal(identityScore(habits, logs, "2026-12-20", T), null);       // future
  assert.equal(identityScore([h("p", { status: "paused" })], {}, "2026-12-10", T), null);
});

test("today is in progress and the future stays unclassified; tomorrow the day gets its kind", () => {
  const habits = [h("a"), h("b")], logs = { [T]: { done: ["a"] } };
  assert.equal(identityScore(habits, logs, T, T), 50);
  assert.equal(dayKind(identityDay(habits, logs, T, T), T, T), "today");
  assert.equal(dayKind(identityDay(habits, logs, "2026-12-17", T), "2026-12-17", T), "future");
  assert.equal(dayKind(identityDay(habits, logs, T, "2026-12-17"), T, "2026-12-17"), "gloomy");
  assert.equal(dayKind(identityDay(habits, logs, "2026-10-01", T), "2026-10-01", T), "unrecorded");
});

test("the month counts only finished days of that month with a score", () => {
  const habits = [h("a", { started: "2026-12-01" })];
  const logs = { "2026-12-01": { done: ["a"] }, "2026-12-02": { done: ["a"] }, "2026-12-03": { skipped: ["a"] }, [T]: { done: ["a"] } };
  const m = identityMonth(habits, logs, "2026-12", T);
  // 1st, 2nd success; 3rd skipped = nothing due = normal; 4th–15th missed = failed (0%); today left out
  assert.deepEqual(m.counts, { success: 2, gloomy: 0, failed: 12, normal: 1 });
  assert.equal(m.lived, 15); assert.equal(m.unwritten, 16);
  assert.equal(livedText(m), "15 days lived. 16 days still unwritten.");
  const past = identityMonth(habits, logs, "2026-11", T);
  assert.deepEqual(past.counts, { success: 0, gloomy: 0, failed: 0, normal: 0 }); // before the habit began
  assert.equal(livedText(past), "All 30 days lived.");
  assert.equal(livedText(identityMonth(habits, logs, "2027-02", T)), "All 28 days still unwritten.");
  assert.equal(livedText({ lived: 1, unwritten: 30, total: 31 }), "1 day lived. 30 days still unwritten.");
});

test("one person's ticks never score the other's habits", () => {
  const mine = [h("a")], logs = { "2026-12-10": { done: ["zzz"] } }; // a tick for someone else's habit id
  assert.equal(identityScore(mine, logs, "2026-12-10", T), 0);
});

test("the cross for a day is fixed by its date", () => {
  assert.equal(crossOf("2026-12-10"), crossOf("2026-12-10"));
  const seen = new Set(Array.from({ length: 12 }, (_, i) => crossOf(`2026-12-${String(i + 1).padStart(2, "0")}`)));
  assert.equal(seen.size, 6);
  for (const n of seen) assert.ok(n >= 1 && n <= 6);
  assert.ok(crossOf("1969-12-31") >= 1); // before 1970 too
});

test("only the wheel's habits count: an old archived or paused habit never drags a day down", () => {
  const habits = [h("a", { started: "2026-12-07" }), h("old", { status: "archived", started: "2026-06-01" }), h("p", { status: "paused", started: "2026-06-01" })];
  const logs = { "2026-12-08": { done: ["a"] }, "2026-12-14": { done: [] } };
  assert.equal(identityScore(habits, logs, "2026-12-08", T), 100);
  assert.equal(dayKind(identityDay(habits, logs, "2026-12-14", T), "2026-12-14", T), "failed");
  // before the habit started: nothing going, so no stamp (not Normal)
  assert.equal(dayKind(identityDay(habits, logs, "2026-12-03", T), "2026-12-03", T), "unrecorded");
  // a day it wasn't due (only on Mondays, and the 15th is a Tuesday) = Normal
  const mon = [h("m", { started: "2026-12-01", days: [1] })];
  assert.equal(dayKind(identityDay(mon, {}, "2026-12-15", T), "2026-12-15", T), "normal");
  assert.equal(dayKind(identityDay(mon, {}, "2026-12-14", T), "2026-12-14", T), "failed");
});
