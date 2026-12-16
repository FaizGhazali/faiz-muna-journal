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

// Gemini's answer (modal/receipt_reader.py, /read-run) for the same picture as TILES, as printed text.
test("Gemini's answer: times and paces as printed become seconds, the six COROS zones fold into five", async () => {
  const { fromGemini } = await import("../public/logic/coros.js");
  const r = fromGemini({
    sport: "run", date: "2026-12-07", start: "06:42", km: 2.42, time: "28:09", pace: `11'39"`, effort_pace: `11'43"`, best_km: `11'19"`,
    hr: 126, hr_max: 162, hrr: 32, kcal: 238, load: 30, power: 123,
    laps: [{ km: 1, time: "11:19", pace: `11'19"`, hr: 120 }, { km: 1, time: "11:58", pace: `11'58"`, hr: 128 }, { km: 0.42, time: "4:52", hr: 131 }],
    hr_zones: [{ zone: 1, time: "18:43" }, { zone: 2, time: "08:00" }, { zone: 3, time: "01:25" }, { zone: 4, time: "00.01" }, { zone: 5, time: "00:00" }, { zone: 6, time: "00:05" }],
  });
  assert.deepEqual(r, {
    date: "2026-12-07", time: "06:42", sport: "run", km: 2.42, secs: 1689, pace: 699, effort: 703, best: 679,
    hr: 126, hrMax: 162, hrr: 32, kcal: 238, load: 30, power: 123,
    splits: [{ km: 1, secs: 679, pace: 679, hr: 120 }, { km: 1, secs: 718, pace: 718, hr: 128 }, { km: 0.42, secs: 292, hr: 131 }],
    zones: [1123, 480, 85, 1, 5],
  });
});

test("Gemini's answer: out-of-range numbers, bad dates and a half-read lap table are left out", async () => {
  const { fromGemini } = await import("../public/logic/coros.js");
  const r = fromGemini({ sport: "other", date: "7 Dec", start: "25:00", km: 0, time: "abc", hr: 300, cadence: 170, laps: [{ km: 1, time: "9:00" }, { km: 1 }], hr_zones: [{ zone: 9, time: "1:00" }] });
  assert.deepEqual(r, { cadence: 170 });
  assert.deepEqual(fromGemini(null), {});
});

test("Gemini's answer: hundredths after the activity time are dropped, never read as hours", async () => {
  const { fromGemini } = await import("../public/logic/coros.js");
  assert.equal(fromGemini({ time: "8:33·57" }).secs, 513);
  assert.equal(fromGemini({ time: "8:33 57" }).secs, 513);
  assert.equal(fromGemini({ time: "1:02:15" }).secs, 3735);
});
