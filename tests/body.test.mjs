import { test } from "node:test";
import assert from "node:assert/strict";
import { fromScaleRead, checkBody, weightFromFat, cleanBody, fieldValue, scansOf, latestOf, rangeWord, changeText, freshLean, katch, BODY_FIELDS, MAIN_KEYS } from "../public/logic/body.js";
import { readScaleText, fromGemini, scaleName, SCALES } from "../public/logic/scales/index.js";
import { readStamp, readLabelled, pctOr } from "../public/logic/scales/text.js";
import * as arboleaf from "../public/logic/scales/arboleaf.js";
import { entryBody } from "../public/logic/grow.js";
import { buildDays, readBaselineFrom, energyEstimate } from "../public/logic/baseline.js";
import { ARBOLEAF_OCR, ARBOLEAF_OCR_BROWSER } from "./fixtures/arboleaf-ocr.mjs";

// The real Arboleaf report of 17 Dec 2026 as Gemini is asked to return it (every printed value, its range and the
// ten segment readings): the numbers on the PDF's three pages.
const GEMINI = {
  scale: "Yolanda", date: "2026-12-17", time: "19:37", age: 29, sex: "Male", height_cm: 170,
  values: [
    { field: "score", value: 72.5 }, { field: "waterKg", value: 45.2, low: 40.5, high: 52.7 }, { field: "proteinKg", value: 14.2, low: 9.6, high: 11.74 },
    { field: "boneKg", value: 3.08, low: 3, high: 5 }, { field: "fatKg", value: 18.48, low: 7.62, high: 15.23 }, { field: "softLeanKg", value: 59.49 },
    { field: "leanKg", value: 62.7, low: 48.62, high: 59.43 }, { field: "weight", value: 81.05, low: 53.47, high: 72.25 },
    { field: "skeletalKg", value: 40.4, low: 27.25, high: 33.31 }, { field: "bmi", value: 28, low: 18.5, high: 25 }, { field: "fatPct", value: 22.8, low: 6, high: 25 },
    { field: "visceral", value: 10 }, { field: "subFatPct", value: 19.8, low: 8.6, high: 16.7 }, { field: "bmr", value: 1723, low: 1707.3, high: 2007.2 },
    { field: "musclePct", value: 73.4, low: 55.9, high: 68.3 }, { field: "subFatKg", value: 16.05, low: 6.97, high: 13.54 }, { field: "skeletalPct", value: 49.8, low: 33.6, high: 41.1 },
    { field: "bonePct", value: 3.8, low: 3.7, high: 6.2 }, { field: "proteinPct", value: 17.5, low: 11.9, high: 14.5 }, { field: "waterPct", value: 55.8, low: 50, high: 65 },
    { field: "smi", value: 8.4, low: 7, high: 8.6 }, { field: "whr", value: 0.93, low: null, high: 0.9 }, { field: "idealKg", value: 73.61 },
  ],
  segments: [
    { part: "left_arm", kind: "muscle", kg: 3.33, pct: 100.4 }, { part: "right_arm", kind: "muscle", kg: 3.37, pct: 101.7 }, { part: "trunk", kind: "muscle", kg: 26.34, pct: 97 },
    { part: "left_leg", kind: "muscle", kg: 8.77, pct: 91.6 }, { part: "right_leg", kind: "muscle", kg: 8.86, pct: 92.5 },
    { part: "left_arm", kind: "fat", kg: 1.25, pct: 215.5 }, { part: "right_arm", kind: "fat", kg: 1.28, pct: 221.1 }, { part: "trunk", kind: "fat", kg: 10.15, pct: 250.9 },
    { part: "left_leg", kind: "fat", kg: 2.67, pct: 162.8 }, { part: "right_leg", kind: "fat", kg: 2.67, pct: 162.8 },
  ],
};

test("a Gemini answer for the Arboleaf report becomes one body reading with ranges and segments", () => {
  const read = fromGemini(GEMINI);
  assert.equal(read.scale, "arboleaf"); // Yolanda makes Arboleaf
  const { body, date, time, profile, dropped } = fromScaleRead(read, { by: "gemini", now: 5 });
  assert.equal(date, "2026-12-17"); assert.equal(time, "19:37");
  assert.deepEqual(profile, { age: 29, cm: 170, sex: "Male" });
  assert.deepEqual(dropped, []);
  for (const v of GEMINI.values) assert.equal(body[v.field], v.value, v.field);
  assert.deepEqual(body.ranges.whr, [null, 0.9]);
  assert.deepEqual(body.ranges.fatPct, [6, 25]);
  assert.deepEqual(body.seg.fat.tr, { kg: 10.15, pct: 250.9 });
  assert.deepEqual(body.seg.muscle.la, { kg: 3.33, pct: 100.4 });
  assert.equal(body.scale, "arboleaf"); assert.equal(body.by, "gemini"); assert.equal(body.at, 5);
  assert.deepEqual(checkBody(body, { cm: 170 }), []); // its own numbers agree
});

test("the phone's reading of the same report finds most numbers, flags the misread weight and offers the fat sum", () => {
  const found = readScaleText(ARBOLEAF_OCR);
  assert.equal(found.scale, "arboleaf");
  const { body, date, time, profile } = fromScaleRead(found.read, { by: "phone", scale: found.scale });
  assert.equal(date, "2026-12-17"); assert.equal(time, "19:37");
  assert.deepEqual(profile, { age: 29, cm: 170, sex: "Male" });
  const want = { score: 72.5, proteinKg: 14.2, fatKg: 18.48, leanKg: 62.7, bmr: 1723, skeletalKg: 40.4, musclePct: 73.4, subFatPct: 19.8,
    subFatKg: 16.05, skeletalPct: 49.8, bonePct: 3.8, proteinPct: 17.5, waterPct: 55.8, whr: 0.93 };
  for (const [k, v] of Object.entries(want)) assert.equal(body[k], v, k);
  assert.deepEqual(body.ranges.bmr, [1707.3, 2007.2]);
  assert.deepEqual(body.ranges.leanKg, [48.62, 59.43]);
  assert.equal(body.boneKg, undefined); // "308" can't be bone mass in kg: dropped, never guessed
  assert.equal(body.bmi, undefined); // the BMI row didn't come through: no other number takes its place
  assert.equal(Object.keys(body.seg.muscle).length, 5); assert.deepEqual(body.seg.fat.tr, { kg: 10.15, pct: 250.9 });
  assert.equal(body.weight, 51.05); // the reader saw 81.05 as 51.05
  const doubts = checkBody(body, { cm: 170 });
  assert.equal(doubts[0].field, "weight");
  assert.equal(weightFromFat(body), 81.18);
});

test("the browser's lossier reading: a label on the value's own line wins, the missing weight is offered from the fat numbers", () => {
  const { body } = fromScaleRead(readScaleText(ARBOLEAF_OCR_BROWSER).read, { by: "phone" });
  assert.equal(body.skeletalKg, 40.4); // not fat-free mass, though "LBM … Fat-free Body Weight" went unanswered above it
  assert.equal(body.leanKg, undefined);
  assert.equal(body.fatKg, 18.48); assert.equal(body.fatPct, 22.8); assert.equal(body.bmi, 28); assert.equal(body.boneKg, 3.08);
  assert.equal(body.weight, undefined);
  assert.equal(weightFromFat(body), 81.05);
  assert.deepEqual(checkBody(body).map((d) => d.field), ["weight"]);
});

test("readLabelled: side-by-side tables, a label under its value, axes and ticked boxes", () => {
  const labels = [{ re: /subcutaneous\s*fat/i, field: pctOr("subFatPct", "subFatKg") }, { re: /\bLBM\b|fat-free/i, field: "leanKg" }, { re: /weight/i, field: "weight" }, { re: /protein/i, field: "proteinKg" }];
  const rows = readLabelled([
    "Subcutaneous Fat      LBM",
    "19.8%     8.6~16.7      62.7kg    48.62~59.43",
    "Percentage       Fat-free Body Weight",
    "Weight     55     85    115    145    175    205%",
    "   81.05      53.47~72.25",
    "Protein    [1 Lack",
  ].join("\n"), { labels });
  assert.deepEqual(rows, [
    { field: "subFatPct", value: 19.8, low: 8.6, high: 16.7 },
    { field: "leanKg", value: 62.7, low: 48.62, high: 59.43 },
    { field: "weight", value: 81.05, low: 53.47, high: 72.25 },
  ]);
});

test("readStamp: month first as the apps print it, day first when it can't be a month, unsure when both fit", () => {
  assert.deepEqual(readStamp("12/17/2026 19:37"), { date: "2026-12-17", time: "19:37", unsure: false });
  assert.deepEqual(readStamp("17/12/2026"), { date: "2026-12-17", time: null, unsure: false });
  assert.equal(readStamp("03/04/2026 7:05").unsure, true);
  assert.equal(readStamp("no date").date, null);
});

test("only the scale's own report is read as Arboleaf; anything else is nobody's", () => {
  assert.equal(arboleaf.detect(ARBOLEAF_OCR), true);
  assert.equal(readScaleText("Total  1.00 km  9:29  /km  148 bpm"), null);
  assert.ok(SCALES.every((s) => s.id && s.name && typeof s.detect === "function" && typeof s.parse === "function"));
  assert.equal(scaleName("arboleaf"), "Arboleaf"); assert.equal(scaleName("renpho"), "Renpho"); assert.equal(scaleName(null), "Smart scale");
});

test("fieldValue and cleanBody keep only real readings", () => {
  assert.equal(fieldValue("fatPct", "22.84"), 22.8);
  assert.equal(fieldValue("fatPct", 120), null);
  assert.equal(fieldValue("nope", 1), null);
  assert.equal(cleanBody({ fatPct: 999, scale: "x" }), null);
  assert.deepEqual(cleanBody({ fatPct: 22.8, junk: 1, scale: "BAD SCALE!", by: "who", seg: { fat: { tr: { kg: 1, x: 2 } } } }), { fatPct: 22.8, seg: { fat: { tr: { kg: 1 } } }, scale: "scale", by: "typed" });
  assert.ok(MAIN_KEYS.every((k) => BODY_FIELDS[k].main));
});

test("scans, latest readings, changes and range words", () => {
  const e = (date, weight, body) => ({ person: "p1", date, weight, body: { scale: "arboleaf", by: "gemini", ...body } });
  const entries = [e("2026-12-17", 81.1, { fatPct: 22.8, leanKg: 62.7, bmr: 1723, ranges: { fatPct: [6, 25] } }), e("2026-12-01", 82, { fatPct: 23.6 }),
    { person: "p2", date: "2026-12-10", body: { fatPct: 30 } }, { person: "p1", date: "2026-12-05", weight: 81.5 }];
  const scans = scansOf(entries, "p1");
  assert.deepEqual(scans.map((s) => s.date), ["2026-12-01", "2026-12-17"]);
  const l = latestOf(scans, "fatPct");
  assert.equal(l.value, 22.8); assert.equal(l.change, -0.8); assert.equal(l.previousDate, "2026-12-01"); assert.deepEqual(l.range, [6, 25]);
  assert.equal(latestOf(scans, "fatPct", "2026-12-10").value, 23.6);
  assert.equal(latestOf(scans, "weight").change, -0.9);
  assert.equal(rangeWord(22.8, [6, 25]), "normal"); assert.equal(rangeWord(0.93, [null, 0.9]), "over"); assert.equal(rangeWord(5, null), null);
  assert.equal(changeText(-0.8, "%"), "−0.8 points"); assert.equal(changeText(1.2, "kg"), "+1.2 kg");
  assert.deepEqual(freshLean(scans, "2026-12-20"), { kg: 62.7, date: "2026-12-17", bmr: 1723, from: "fat-free mass" });
  assert.equal(freshLean(scans, "2027-02-01"), null); // over 30 days old
  assert.equal(Math.round(katch(62.7)), 1724);
});

test("entryBody keeps the day's scale reading on a later save and drops it when an edit takes it off", () => {
  const was = { person: "p1", date: "2026-12-17", weight: 81.1, body: { fatPct: 22.8, scale: "arboleaf" }, created: 1 };
  assert.deepEqual(entryBody({ person: "p1", date: "2026-12-17", was, typed: { note: "ran" }, now: 2 }).body, was.body);
  assert.equal(entryBody({ person: "p1", date: "2026-12-17", was, typed: { weight: 81.1 }, editing: true, now: 2 }).body, undefined);
  const only = entryBody({ person: "p1", date: "2026-12-18", typed: { body: { fatPct: 22 } }, now: 3 });
  assert.deepEqual(only.body, { fatPct: 22 });
});

test("Baseline: body composition from scans, and Katch–McArdle from a fresh fat-free mass", () => {
  const entries = [
    { person: "p1", date: "2026-12-10", weight: 82, body: { fatPct: 23.6, leanKg: 62.6, skeletalKg: 40.1, scale: "arboleaf", by: "gemini" } },
    { person: "p1", date: "2026-12-17", weight: 81.1, body: { fatPct: 22.8, leanKg: 62.7, skeletalKg: 40.4, bmr: 1723, scale: "arboleaf", by: "gemini" } },
  ];
  const dayMap = buildDays({ person: "p1", entries });
  assert.equal(dayMap.get("2026-12-17").body.fatPct, 22.8);
  const r = readBaselineFrom({ dayMap, person: "p1", asOf: "2026-12-17", days: 7, today: "2026-12-18", since: null, profile: null });
  assert.equal(r.body.composition.scans, 2);
  assert.equal(r.body.composition.fatPct.change, -0.8);
  assert.equal(r.body.composition.skeletalKg.value, 40.4);
  assert.equal(r.energy.formula, "katch"); // no profile needed with a measured fat-free mass
  assert.equal(r.energy.restingShown, 1724);
  assert.equal(r.energy.scaleBmr, 1723);
  const old = energyEstimate({ profile: { sex: "Male", cm: 170, age: 29 }, kg: 81, asOf: "2026-12-17", pregnancy: "no" });
  assert.equal(old.formula, "mifflin");
  assert.equal(energyEstimate({ profile: null, kg: 81, asOf: "2026-12-17", pregnancy: "yes", lean: { kg: 62.7 } }).off, "pregnancy");
});

test("raceBody: the scan at the plan's start against the latest, or one scan so far", async () => {
  const { raceBody } = await import("../public/logic/body.js");
  const s = (date, weight, body) => ({ date, weight, body: { scale: "arboleaf", ...body } });
  const scans = [s("2026-10-01", 84, { fatPct: 25.1, skeletalKg: 39.5 }), s("2026-10-20", 83, { fatPct: 24.6 }), s("2026-12-17", 81.1, { fatPct: 22.8, skeletalKg: 40.4, leanKg: 62.7 })];
  const r = raceBody(scans, "2026-10-12", "2026-12-18");
  assert.equal(r.from, "2026-10-01"); assert.equal(r.to, "2026-12-17"); assert.equal(r.beforeStart, true); assert.equal(r.single, false);
  assert.deepEqual(r.rows.map((x) => [x.key, x.change]), [["weight", -2.9], ["fatPct", -2.3], ["skeletalKg", 0.9], ["leanKg", null]]);
  const later = raceBody(scans, "2026-09-01", "2026-12-18"); // no scan before the plan: the first one after it
  assert.equal(later.from, "2026-10-01"); assert.equal(later.beforeStart, false);
  const one = raceBody(scans.slice(2), "2026-10-12", "2026-12-18");
  assert.equal(one.single, true); assert.equal(one.rows[1].change, null);
  assert.equal(raceBody([], "2026-10-12", "2026-12-18"), null);
  assert.equal(raceBody(scans, "2026-10-12", "2026-09-01"), null); // nothing yet by then
});

test("sinceFirst: the first scan against the latest, the weight split, every reading for the lines", async () => {
  const { sinceFirst, splitOf } = await import("../public/logic/body.js");
  const s = (date, weight, body) => ({ date, weight, body: { scale: "arboleaf", ...body } });
  const scans = [s("2026-10-01", 84, { fatPct: 25, skeletalKg: 39.5 }), s("2026-10-20", 83, { fatPct: 24.6, visceral: 11 }),
    s("2026-12-17", 81.1, { fatPct: 22.8, fatKg: 18.49, leanKg: 62.61, skeletalKg: 40.4, visceral: 10 })];
  const r = sinceFirst(scans);
  assert.equal(r.n, 3); assert.equal(r.days, 77); assert.equal(r.single, false);
  assert.deepEqual(splitOf(scans[0]), { date: "2026-10-01", fat: 21, lean: 63, muscle: 39.5, other: 23.5, total: 84, worked: true });
  assert.deepEqual(r.split.change, { fat: -2.51, lean: -0.39, muscle: 0.9, other: -1.29 });
  const by = Object.fromEntries(r.rows.map((x) => [x.key, x]));
  assert.equal(by.weight.change, -2.9); assert.equal(by.weight.series.length, 3);
  assert.equal(by.visceral.fromDate, "2026-10-20"); assert.equal(by.visceral.change, -1); // from the first scan that has it
  assert.equal(by.leanKg.change, null); assert.equal(by.fatPct.lower, true);
  const one = sinceFirst(scans.slice(2));
  assert.equal(one.single, true); assert.equal(one.split, null); assert.equal(one.rows[0].change, null);
  assert.equal(sinceFirst([]), null);
  assert.equal(sinceFirst([s("2026-10-01", 84, { visceral: 9 }), s("2026-10-02", 83, { visceral: 8 })]).split, null); // no fat: no split
});
