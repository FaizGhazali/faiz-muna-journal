// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCoros } from "../public/logic/coros.js";
import { TILES } from "./fixtures/coros-2026-12.mjs";

test("newer tile layout: every number, including effort pace and calories the reader garbles", () => {
  assert.deepEqual(parseCoros(TILES), {
    km: 2.42, secs: 28 * 60 + 9, pace: 11 * 60 + 39, effort: 11 * 60 + 43, best: 11 * 60 + 19,
    hr: 126, hrMax: 162, hrr: 32, power: 123, kcal: 238, load: 30,
  });
});

test("effort pace with the minute mark read properly too", () => {
  const r = parseCoros(`2.42 km\nDistance\n28:09 11'39" 11'43"\nActivity Time Avg. Pace Average Effort\nPace`);
  assert.equal(r.pace, 699);
  assert.equal(r.effort, 703);
});

test("older layout: the lap table's Total row and a date", () => {
  const r = parseCoros(`Outdoor Run\nNov 16, 2026 07:02\nTotal 5.02 40:37 8'05" 148\n9'29" 9'34"\nAvg. Pace Average Effort Pace\n420 kcal`);
  assert.equal(r.date, "2026-11-16");
  assert.equal(r.km, 5.02);
  assert.equal(r.secs, 2437);
  assert.equal(r.pace, 485);
  assert.equal(r.hr, 148);
  assert.equal(r.effort, 574);
  assert.equal(r.kcal, 420);
});

test("nothing readable gives nothing, not guesses", () => {
  assert.deepEqual(parseCoros("hello\nworld"), {});
});
