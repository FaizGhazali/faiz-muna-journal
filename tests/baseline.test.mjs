import { test } from "node:test";
import assert from "node:assert/strict";
import {
  healthPatch, checkField, readBox, sleepFrom, sleepText, cleanHealthDay, emptyHealth, startDate, restorePrefs, foodSignature,
  buildDays, lifecycle, weekStrip, oneGap, missingOn, quality, weekChange, energyEstimate, readBaselineFrom, okDay, soFarToday, FOOD_CHECK_MAX,
} from "../public/logic/baseline.js";
import { withEntryRuns } from "../public/logic/training.js";
import { addDays } from "../public/core/util.js";

// Synthetic two-person records: p1 is the subject, p2's data must never leak in.
const entry = (person, date, extra) => ({ id: `${person}_${date}`, person, date, ...extra });
const meal = (id, person, date, items, extra = {}) => ({ id, person, date, slot: "lunch", name: "x", items, at: 1, ...extra });
const item = (kcal, protein = 20, carb = 50, fat = 10, g = 200) => ({ food: "f", name: "f", g, kcal, protein, carb, fat });
const hd = (person, date, f) => ({ person, date, updated: 1, ...f });
const days = (o) => buildDays({ person: "p1", entries: [], joined: [], meals: [], burns: [], health: [], ...o });

test("okDay: real local dates only, leap days included", () => {
  assert.ok(okDay("2028-02-29"));
  assert.ok(!okDay("2026-02-29"));
  assert.ok(!okDay("2026-13-01"));
  assert.ok(!okDay("2026-1-01"));
});

test("fields: blank is unknown, never zero; ranges and whole numbers", () => {
  assert.equal(readBox("waterMl", ""), null);
  assert.equal(readBox("waterMl", "0"), 0); // a real zero is allowed
  assert.ok(Number.isNaN(readBox("steps", "abc")));
  assert.equal(readBox("waistCm", "88.54"), 88.5);
  assert.equal(checkField("hunger", 0), "Hunger can't be under 1.");
  assert.ok(checkField("hunger", 2.5));
  assert.ok(checkField("waistCm", 0)); // waist must be positive
  assert.ok(checkField("restingBpm", 0));
  assert.equal(checkField("sleepMin", 1440), null);
  assert.ok(checkField("sleepMin", 1441));
  assert.ok(checkField("steps", -1));
  assert.ok(checkField("waterMl", Infinity));
  assert.equal(sleepFrom("7", "10"), 430);
  assert.equal(sleepFrom("", ""), null);
  assert.ok(Number.isNaN(sleepFrom("7", "75")));
  assert.equal(sleepText(430), "7 h 10 min");
  assert.equal(sleepText(420), "7 h");
});

test("healthPatch: only touched fields, explicit clears, errors kept apart", () => {
  const saved = { person: "p1", date: "2026-12-16", sleepMin: 420, energy: 3, waterMl: 1500 };
  const p = healthPatch(saved, { sleepMin: 420, energy: null, waterMl: 1750, hunger: null, steps: NaN, restDay: false });
  assert.deepEqual(p.changes, { energy: null, waterMl: 1750 });
  assert.deepEqual(p.clears, ["energy"]);
  assert.ok(p.errors.steps);
  assert.deepEqual(healthPatch({}, { restDay: true }).changes, { restDay: true });
  assert.deepEqual(healthPatch({ restDay: true }, { restDay: false }).changes, { restDay: null });
  assert.deepEqual(healthPatch({}, { sleepMin: 0 }).changes, { sleepMin: 0 }); // zero sleep is a value
});

test("emptyHealth and cleanHealthDay: identity-only days don't count; restore checks id, fields and ranges", () => {
  assert.ok(emptyHealth({ person: "p1", date: "2026-12-16", updated: 1, energy: null }));
  assert.ok(!emptyHealth({ person: "p1", date: "2026-12-16", updated: 1, waterMl: 0 }));
  const ok = { person: "p1", date: "2026-12-16", updated: 5, sleepMin: 400, waistCm: 88.5 };
  assert.deepEqual(cleanHealthDay("p1_2026-12-16", ok), ok);
  assert.equal(cleanHealthDay("p2_2026-12-16", ok), null); // id trick
  assert.equal(cleanHealthDay("p1_2026-12-16", { ...ok, secret: 1 }), null);
  assert.equal(cleanHealthDay("p1_2026-12-16", { ...ok, energy: 9 }), null);
  assert.equal(cleanHealthDay("p1_2026-12-16", { ...ok, updated: "now" }), null);
  assert.equal(cleanHealthDay("p3_2026-12-16", { ...ok, person: "p3" }), null);
  assert.equal(cleanHealthDay("p1_2026-02-30", { ...ok, date: "2026-02-30" }), null);
  assert.equal(cleanHealthDay("p1_2026-12-16", { ...ok, foodCheck: "x".repeat(FOOD_CHECK_MAX + 1) }), null);
});

test("start date: saved once, never replaced; old backups keep the start", () => {
  assert.equal(startDate(null, "2026-12-16"), "2026-12-16");
  assert.equal(startDate(undefined, "2026-12-16"), "2026-12-16");
  assert.equal(startDate("2026-12-01", "2026-12-16"), null);
  assert.deepEqual(restorePrefs({ person: "p1", focus: "x" }, { baselineSince: "2026-12-01" }), { person: "p1", focus: "x", baselineSince: "2026-12-01" });
  assert.deepEqual(restorePrefs({ person: "p1", baselineSince: "2026-11-01" }, { baselineSince: "2026-12-01" }), { person: "p1", baselineSince: "2026-11-01" });
});

test("weight: 80 and 79.6 kg over four eligible days give 79.8 kg with 2/4; never carried forward", () => {
  const map = days({ entries: [entry("p1", "2026-12-01", { weight: 80 }), entry("p1", "2026-12-03", { weight: 79.6 }), entry("p2", "2026-12-02", { weight: 60 }), entry("p1", "2026-12-02", { mood: 4, note: "fine" })] });
  const r = readBaselineFrom({ dayMap: map, person: "p1", asOf: "2026-12-04", days: 4, today: "2026-12-05", since: null });
  assert.equal(r.body.weight.value, 79.8);
  assert.equal(r.body.weight.coverage, "2/4");
  assert.equal(r.body.weight.lastDate, "2026-12-03");
  assert.ok(!map.has("2026-12-02"), "a mood or note alone is not a health record");
});

test("today's partial intake never changes yesterday's mean; inputs aren't changed", () => {
  const meals = [meal("a", "p1", "2026-12-14", [item(2000)]), meal("b", "p1", "2026-12-15", [item(300)]), meal("c", "p2", "2026-12-14", [item(9000)])];
  const health = [hd("p1", "2026-12-14", { foodCheck: foodSignature([meals[0]]) })];
  const frozen = JSON.stringify({ meals, health });
  const map = days({ meals, health });
  const r = readBaselineFrom({ dayMap: map, person: "p1", asOf: "2026-12-14", days: 7, today: "2026-12-15", since: null });
  assert.equal(r.nutrition.kcal.value, 2000);
  assert.equal(r.nutrition.kcal.n, 1);
  assert.equal(JSON.stringify({ meals, health }), frozen);
});

test("nutrition: partial logs shown separately, unweighed dishes and zero-filled macros flagged, confirmation goes stale", () => {
  const breakfast = meal("m1", "p1", "2026-12-10", [item(400)]);
  const guide = meal("m2", "p1", "2026-12-11", [], { pregnancyDish: "x" }); // no grams
  const legacy = meal("m3", "p1", "2026-12-12", [item(500, 0, 0, 0)]); // old food code defaulted macros to 0
  const map = days({ meals: [breakfast, guide, legacy], health: [
    hd("p1", "2026-12-10", { foodCheck: "m1:999" }), // stale: the meal changed since
    hd("p1", "2026-12-11", { foodCheck: foodSignature([guide]) }), // unweighed: can't confirm
    hd("p1", "2026-12-12", { foodCheck: foodSignature([legacy]) }),
  ] });
  assert.ok(map.get("2026-12-10").food.stale && !map.get("2026-12-10").food.confirmed);
  assert.ok(map.get("2026-12-11").food.unweighed && !map.get("2026-12-11").food.confirmed);
  const r = readBaselineFrom({ dayMap: map, person: "p1", asOf: "2026-12-13", days: 7, today: "2026-12-14", since: null });
  assert.equal(r.nutrition.kcal.value, 500);
  assert.equal(r.nutrition.protein.value, null); // uncertain zero isn't a real zero
  assert.match(r.nutrition.protein.reason, /no protein/);
  assert.equal(r.nutrition.logged.days, 3);
  assert.equal(r.nutrition.logged.partial, 1);
  assert.equal(r.nutrition.logged.partialKcal, 400);
  // a new meal changes the signature
  assert.notEqual(foodSignature([breakfast]), foodSignature([breakfast, meal("m9", "p1", "2026-12-10", [item(10)])]));
});

test("movement: 3 km entry mirrored by a workout + 2 km run + walk = 5 km, two runs, longest 3 km, 45 min", () => {
  const d = "2026-12-10";
  const entries = [entry("p1", d, { run: { source: "coros", km: 3, secs: 1200, hr: 150 }, minutes: 20 })];
  const workouts = [
    { id: "w1", person: "p1", date: d, kind: "run", km: 3, secs: 1200, source: "coros", key: `${d}_300_1200` },
    { id: "w2", person: "p1", date: d, kind: "run", km: 2, secs: 900, source: "typed" },
    { id: "w3", person: "p1", date: d, kind: "walk", km: 0.8, secs: 600, source: "typed" },
    { id: "w4", person: "p2", date: d, kind: "run", km: 10, secs: 3600, source: "typed" },
  ];
  const joined = withEntryRuns(workouts, entries, "p1");
  const map = buildDays({ person: "p1", entries, joined, meals: [], burns: [], health: [] });
  const m = map.get(d).move;
  assert.equal(m.runKm, 5);
  assert.equal(m.runs, 2);
  assert.equal(m.longestRun, 3);
  assert.equal(Math.round(m.secs / 60), 45);
  const r = readBaselineFrom({ dayMap: map, person: "p1", asOf: d, days: 7, today: "2026-12-11", since: null });
  assert.equal(r.activity.running.km, 5);
  assert.equal(r.activity.running.runs, 2);
  assert.equal(r.activity.running.longest, 3);
  assert.equal(r.activity.exercise.totalMin, 45);
});

test("movement: legacy minutes alone count, overlap prefers sessions, time-only run has unknown km, rest is a real zero", () => {
  const entries = [
    entry("p1", "2026-12-01", { minutes: 30 }), // legacy alone
    entry("p1", "2026-12-02", { minutes: 40 }), // legacy + a workout: ambiguous
    entry("p1", "2026-12-03", { run: { source: "coros", secs: 1500, hr: 140 } }), // time-only run
  ];
  const workouts = [
    { id: "a", person: "p1", date: "2026-12-02", kind: "strength", secs: 1200, source: "typed" },
    { id: "b", person: "p1", date: "2026-12-05", kind: "run", km: 4, source: "typed" }, // no time
    { id: "c", person: "p1", date: "2026-12-06", kind: "run", km: 5, secs: 1800, source: "typed" }, // supersedes rest
  ];
  const health = [hd("p1", "2026-12-04", { restDay: true }), hd("p1", "2026-12-06", { restDay: true })];
  const map = buildDays({ person: "p1", entries, joined: withEntryRuns(workouts, entries, "p1"), meals: [], burns: [], health });
  assert.equal(map.get("2026-12-01").move.secs, 1800);
  assert.ok(map.get("2026-12-02").move.overlap);
  assert.equal(map.get("2026-12-02").move.secs, 1200);
  assert.equal(map.get("2026-12-03").move.runsNoKm, 1);
  assert.ok(map.get("2026-12-04").move.rest && map.get("2026-12-04").move.secs === 0);
  assert.ok(map.get("2026-12-05").move.partial);
  assert.ok(map.get("2026-12-06").move.staleRest && !map.get("2026-12-06").move.rest);
  const r = readBaselineFrom({ dayMap: map, person: "p1", asOf: "2026-12-07", days: 7, today: "2026-12-08", since: null });
  assert.equal(r.activity.running.runsNoKm, 1);
  assert.equal(r.activity.running.timed, r.activity.running.sessions - 1); // "3 timed of 4"
  assert.equal(r.activity.exercise.restDays, 1);
  assert.match(r.activity.exercise.reason, /older typed minutes/);
});

test("watch total, active calories and steps stay separate and are never added", () => {
  const map = days({ burns: [{ person: "p1", date: "2026-12-10", kcal: 2500 }], health: [hd("p1", "2026-12-10", { activeKcal: 2600, steps: 7000 })] });
  const r = readBaselineFrom({ dayMap: map, person: "p1", asOf: "2026-12-10", days: 7, today: "2026-12-11", since: null });
  assert.equal(r.activity.burn.value, 2500);
  assert.equal(r.activity.activeKcal.value, 2600);
  assert.match(r.activity.activeKcal.reason, /over the watch total/);
});

test("lifecycle: 1 / 7 / 8 / 14 / 15 / 28 / 29 / 30 day boundaries for a 1 December start", () => {
  const S = "2026-12-01";
  assert.equal(lifecycle(null, "2026-12-16").stage, "before");
  assert.equal(lifecycle(S, S).window, null); // day 1: waiting for the first full day
  const d7 = lifecycle(S, "2026-12-07");
  assert.deepEqual([d7.stage, d7.day, d7.closed, d7.preliminary, d7.window.from, d7.window.to], ["week1", 7, 6, true, S, "2026-12-06"]);
  const at = (d) => { const w = lifecycle(S, d).window; return [w.days, w.from, w.to]; };
  assert.deepEqual(at("2026-12-08"), [7, "2026-12-01", "2026-12-07"]);
  assert.deepEqual(at("2026-12-14"), [7, "2026-12-07", "2026-12-13"]);
  assert.deepEqual(at("2026-12-15"), [14, "2026-12-01", "2026-12-14"]);
  assert.deepEqual(at("2026-12-28"), [14, "2026-12-14", "2026-12-27"]);
  assert.deepEqual(at("2026-12-29"), [28, "2026-12-01", "2026-12-28"]);
  assert.deepEqual(at("2026-12-30"), [28, "2026-12-02", "2026-12-29"]);
  // a leap day inside the window
  assert.deepEqual(lifecycle("2028-02-26", "2028-03-04").window.to, "2028-03-03");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
});

test("week strip: distinct dates with records including today; missing days never restart", () => {
  const map = days({ entries: [entry("p1", "2026-12-14", { weight: 80 }), entry("p1", "2026-12-16", { weight: 79.6 })],
    health: [hd("p1", "2026-12-17", { sleepMin: 410 })], meals: [meal("x", "p1", "2026-12-16", [item(500)])] });
  const s = weekStrip(map, "2026-12-14", "2026-12-17");
  assert.deepEqual(s.slots.map((x) => x.state), ["recorded", "missing", "recorded", "today", "upcoming", "upcoming", "upcoming"]);
  assert.equal(s.count.days, 3);
  assert.equal(s.count.weight, 2);
  assert.equal(s.count.sleep, 1);
  assert.deepEqual(oneGap(map, "2026-12-14", "2026-12-16"), { date: "2026-12-15", what: "anything" });
  assert.deepEqual(missingOn(map.get("2026-12-14")), ["meals", "movement", "sleep"]);
  assert.equal(soFarToday(map, "2026-12-17").day.sleepMin, 410);
});

test("quality thresholds: 4/7 vs 5/7, 9/14 vs 10/14, 19/28 vs 20/28; zero, one, incomplete", () => {
  assert.equal(quality(0, 7), "unavailable");
  assert.equal(quality(1, 7), "reading");
  assert.equal(quality(4, 7), "limited");
  assert.equal(quality(5, 7), "preliminary");
  assert.equal(quality(9, 14), "limited");
  assert.equal(quality(10, 14), "improving");
  assert.equal(quality(19, 28), "limited");
  assert.equal(quality(20, 28), "consistent");
  assert.equal(quality(4, 4, { complete: false }), "early");
  assert.equal(quality(20, 28, { lower: true }), "improving");
});

test("weekly change needs four readings in each full block; backdated edits change both windows", () => {
  const w = (d, kg) => entry("p1", d, { weight: kg });
  const base = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"].map((d) => w(d, 80)).concat(["2026-12-08", "2026-12-09", "2026-12-10"].map((d) => w(d, 79)));
  assert.equal(weekChange(days({ entries: base }), "2026-12-14", "weight").eligible, false); // 3 in the latest block
  const late = base.concat(w("2026-12-12", 79)); // a late weigh-in, typed afterwards
  const c = weekChange(days({ entries: late }), "2026-12-14", "weight");
  assert.deepEqual([c.eligible, c.change], [true, -1]);
});

test("energy: 30-year-old male, 170 cm, 80 kg = 1,717.5 resting, about 2,320 a day; 2,500 watch total stays separate", () => {
  const p = { sex: "Male", cm: 170, born: "1996-06-01" };
  const e = energyEstimate({ profile: p, kg: 80, asOf: "2026-12-15", pregnancy: "no" });
  assert.equal(e.age, 30);
  assert.equal(e.resting, 1717.5);
  assert.equal(e.daily, 2320);
  const map = days({ entries: [entry("p1", "2026-12-15", { weight: 80 })], burns: [{ person: "p1", date: "2026-12-15", kcal: 2500 }] });
  const r = readBaselineFrom({ dayMap: map, person: "p1", asOf: "2026-12-15", days: 7, today: "2026-12-16", since: null, profile: p });
  assert.equal(r.energy.daily, 2320);
  assert.equal(r.activity.burn.value, 2500);
});

test("energy guards: pregnancy, loading, unsupported sex, missing height, ages, stale stored age", () => {
  const p = { sex: "Male", cm: 170, born: "1996-06-01" };
  assert.equal(energyEstimate({ profile: p, kg: 80, asOf: "2026-12-15", pregnancy: "yes" }).off, "pregnancy");
  assert.equal(energyEstimate({ profile: p, kg: 80, asOf: "2026-12-15", pregnancy: "loading" }).off, "loading");
  assert.equal(energyEstimate({ profile: { ...p, sex: "Other" }, kg: 80, asOf: "2026-12-15" }).off, "profile");
  assert.equal(energyEstimate({ profile: { ...p, cm: undefined }, kg: 80, asOf: "2026-12-15" }).off, "profile");
  assert.equal(energyEstimate({ profile: p, kg: null, asOf: "2026-12-15" }).off, "weight");
  assert.equal(energyEstimate({ profile: { ...p, born: "2010-01-01" }, kg: 60, asOf: "2026-12-15" }).off, "age");
  assert.equal(energyEstimate({ profile: { ...p, born: "1940-01-01" }, kg: 60, asOf: "2026-12-15" }).off, "age");
  const stale = energyEstimate({ profile: { sex: "Female", cm: 160, age: 31 }, kg: 62, asOf: "2026-12-15" });
  assert.ok(stale.caveat);
  assert.equal(energyEstimate({ profile: { sex: "Female", cm: 160, age: 31 }, kg: 62, asOf: "2026-11-01", current: false }).off, "age");
  // birthday change: the day before turning 31 the age is still 30
  assert.equal(energyEstimate({ profile: { ...p, born: "1995-12-16" }, kg: 80, asOf: "2026-12-15" }).age, 30);
});

test("no cross-person leaks: p2's records never reach p1's days", () => {
  const map = buildDays({ person: "p1", entries: [entry("p2", "2026-12-10", { weight: 60 })], joined: [], meals: [meal("x", "p2", "2026-12-10", [item(800)])],
    burns: [{ person: "p2", date: "2026-12-10", kcal: 2000 }], health: [hd("p2", "2026-12-10", { sleepMin: 400 })] });
  assert.equal(map.size, 0);
});

test("unloaded dates are named, never zeros", () => {
  const r = readBaselineFrom({ dayMap: new Map(), person: "p1", asOf: "2026-12-10", days: 7, today: "2026-12-11", since: null, loadedFrom: "2026-12-08" });
  assert.deepEqual(r.unloaded, ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"]);
  assert.equal(r.body.weight.value, null);
});

// A read-only future-goal fixture: a goal module reads the same result and checks only what it needs, with the
// reasons, then would ask for what's missing. No collection, registry or plan of its own.
const NEEDS = {
  weightLoss: (r) => [["weight", r.body.weight], ["confirmed nutrition", r.nutrition.kcal]],
  marathon: (r) => [["running workload", { n: r.activity.running.runs, reason: r.activity.running.reason }], ["sleep", r.recovery.sleep]],
  strength: (r) => [["protein", r.nutrition.protein], ["weight trend", r.body.weight]],
  fitness: (r) => [["movement", r.activity.exercise], ["sleep", r.recovery.sleep]],
};
const goalReads = (r, goal) => NEEDS[goal](r).map(([what, m]) => ({ what, ready: m.n > 0, reason: m.reason || "" }));
test("future goals read the same summary without a new store", () => {
  const map = days({ entries: [entry("p1", "2026-12-10", { weight: 80 })], health: [hd("p1", "2026-12-10", { sleepMin: 420 })] });
  const r = readBaselineFrom({ dayMap: map, person: "p1", asOf: "2026-12-13", days: 7, today: "2026-12-14", since: null });
  assert.deepEqual(goalReads(r, "weightLoss").map((x) => x.ready), [true, false]);
  assert.match(goalReads(r, "weightLoss")[1].reason, /No meals logged/);
  assert.deepEqual(goalReads(r, "marathon").map((x) => x.ready), [false, true]);
  assert.deepEqual(goalReads(r, "strength").map((x) => x.ready), [false, true]);
  assert.deepEqual(goalReads(r, "fitness").map((x) => x.ready), [false, true]);
});
