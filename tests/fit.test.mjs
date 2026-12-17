// Run with: npm test
// tests/fixtures/coros-run.fit is a real COROS PACE 4 run with every GPS position blanked (the repo is public).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeFit, fitCrc, FitError } from "../public/logic/fit.js";
import { fromFit, bestKm, seriesOf, routeShape, ROUTE_MAX, ROUTE_BOX, SERIES_STEP } from "../public/logic/fitrun.js";
import { fromRead, checkRead } from "../public/logic/training.js";

const FILE = readFileSync(new URL("./fixtures/coros-run.fit", import.meta.url));

test("decodes every message, developer fields by name", () => {
  const { messages } = decodeFit(FILE);
  const count = (n) => messages.filter((m) => m.num === n).length;
  assert.equal(count(18), 1); // session
  assert.equal(count(19), 5); // laps
  assert.equal(count(20), 3262); // one record a second
  assert.equal(messages.find((m) => m.num === 18).dev["Effort Pace"].toFixed(3), "1.533");
});

test("refuses what isn't a FIT file, and a damaged one", () => {
  assert.throws(() => decodeFit(new Uint8Array(40)), FitError);
  assert.throws(() => decodeFit(new TextEncoder().encode("this is a picture, not a watch file at all")), /not-fit/);
  const bad = new Uint8Array(FILE); bad[500] ^= 0xff;
  assert.throws(() => decodeFit(bad), /damaged/);
  assert.equal(fitCrc(new Uint8Array(0)), 0);
});

test("the run's numbers, as the COROS app shows them", () => {
  const r = fromFit(FILE, { hrMax: 184 });
  assert.equal(r.date, "2026-12-17");
  assert.equal(r.time, "18:20"); // the watch's own local time (+8), whatever this computer's time zone
  assert.equal(r.sport, "run");
  assert.equal(r.km, 5);
  assert.equal(r.secs, 54 * 60 + 21);
  assert.equal(r.elapsed, undefined); // no pauses
  assert.equal(r.pace, 10 * 60 + 51);
  assert.equal(r.effort, 10 * 60 + 52);
  assert.equal(r.best, 8 * 60 + 57); // fastest 1 km anywhere, a little under the fastest lap (9:00)
  assert.deepEqual([r.hr, r.hrMax, r.hrMin, r.kcal], [135, 175, 89, 532]);
  assert.deepEqual([r.cadence, r.cadenceMax, r.steps, r.stride], [130, 176, 7368, 70]);
  assert.deepEqual([r.power, r.powerMax, r.ground, r.vo, r.vratio], [129, 254, 343, 8.9, 13]);
  assert.deepEqual([r.ascent, r.descent, r.temp, r.device], [14, 18, 32, "COROS PACE 4"]);
  assert.equal(r.load, undefined); // COROS keeps training load in its app, not the file
  assert.equal(r.hrr, undefined);
  assert.equal(r.route, undefined); // the fixture has no GPS
});

test("each lap", () => {
  const { splits } = fromFit(FILE, { hrMax: 184 });
  assert.equal(splits.length, 5);
  assert.deepEqual(splits[0], { km: 1, secs: 782, pace: 782, hr: 129, hrMax: 143, cadence: 134, power: 107, up: 2, down: 5 });
  assert.deepEqual(splits.map((l) => l.pace), [782, 686, 540, 698, 552]);
});

test("heart-rate zones from each second, against the person's max", () => {
  const r = fromFit(FILE, { hrMax: 184 });
  assert.equal(r.zones.length, 5);
  assert.equal(r.zoneMax, 184);
  const total = r.zones.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(total - 3260) <= 2, `zone time ${total} ≈ the run`);
  assert.equal(r.zones.indexOf(Math.max(...r.zones)) + 1, 3); // mostly zone 3 at 135 of 184
  assert.equal(fromFit(FILE).zones, undefined); // no max heart rate: no zones, never guessed
});

test("charts: pace, heart rate and elevation every 30 s", () => {
  const { series } = fromFit(FILE, { hrMax: 184 });
  assert.equal(series.step, SERIES_STEP);
  assert.equal(series.pace.length, 109);
  assert.equal(series.hr.length, 109);
  assert.ok(series.alt.every((a) => a == null || (a > 0 && a < 60)));
  assert.ok(series.pace.filter((p) => p != null).every((p) => p >= 150 && p <= 1500));
});

test("the whole read stays small enough for a workout doc", () => {
  assert.ok(JSON.stringify(fromFit(FILE, { hrMax: 184 })).length < 20000);
});

test("a review form's workout: nothing missing, nothing doubtful", () => {
  const read = fromFit(FILE, { hrMax: 184 });
  const { workout, worked } = fromRead(read, { person: "p1", date: "2026-12-18" });
  assert.equal(workout.kind, "runwalk"); // the watch says run; at 10:51 a km it's guessed as a run-walk, as before
  assert.equal(workout.date, "2026-12-17");
  assert.equal(workout.key, "2026-12-17_500_3261");
  assert.deepEqual(worked, []);
  assert.deepEqual(checkRead(read, "2026-12-18"), { missing: [], doubtful: [] });
});

test("best km: none on a run under 1 km; interpolated within the second", () => {
  const recs = (n, mps) => Array.from({ length: n }, (_, i) => ({ 253: i, 5: Math.round(i * mps * 100) }));
  assert.equal(bestKm(recs(100, 3)), undefined); // 297 m
  assert.equal(bestKm(recs(600, 2.5)), 400); // 2.5 m/s = 6:40 / km
});

test("series: a pause leaves a gap, never a zero", () => {
  const recs = [...Array.from({ length: 60 }, (_, i) => ({ 253: i, 3: 120, 6: 2500 })), ...Array.from({ length: 60 }, (_, i) => ({ 253: 120 + i, 3: 130, 6: 2000 }))];
  const s = seriesOf(recs, 0);
  assert.deepEqual(s.hr, [120, 120, null, null, 130, 130]);
  assert.deepEqual(s.pace, [400, 400, null, null, 500, 500]);
  assert.equal(s.alt, undefined);
});

test("route: the shape only, scaled and thinned, no coordinates", () => {
  const SEMI = 2 ** 31 / 180;
  // a made-up loop near 0°, 0° with 2,000 points
  const recs = Array.from({ length: 2000 }, (_, i) => {
    const a = (i / 2000) * 2 * Math.PI;
    return { 253: i, 0: Math.round((0.01 * Math.sin(a) + 0.002 * Math.sin(7 * a)) * SEMI), 1: Math.round(0.02 * Math.cos(a) * SEMI) };
  });
  const r = routeShape(recs);
  assert.ok(r.pts.length / 2 <= ROUTE_MAX && r.pts.length / 2 > 20);
  assert.ok(r.pts.every((v) => Number.isInteger(v) && v >= 0 && v <= ROUTE_BOX));
  assert.equal(Math.max(r.w, r.h), ROUTE_BOX);
  assert.ok(r.w > r.h); // wider than tall, as drawn
  assert.equal(routeShape(recs.slice(0, 5)), undefined);
});
