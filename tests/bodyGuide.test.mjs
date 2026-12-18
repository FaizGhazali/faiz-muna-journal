import test from "node:test";
import assert from "node:assert/strict";
import { BODY_FIELDS, scansOf } from "../public/logic/body.js";
import { bodyDetail, chartSvg } from "../public/logic/bodyGuide.js";
import { bodyCardHtml } from "../public/features/grow/bodyui.js";

const entry = (date, fatPct) => ({ person: "a", date, weight: 80, body: {
  scale: "arboleaf", fatPct, skeletalKg: 32, seg: { muscle: { la: { kg: 3 } }, fat: { tr: { pct: 119 } } }
} });

test("every scale field has a single-reading chart and three explanations", () => {
  for (const [key, f] of Object.entries(BODY_FIELDS)) {
    const detail = bodyDetail([{ date: "2026-12-01", weight: 80, body: { [key]: f.min } }], key);
    assert.equal(detail.guide.filter(Boolean).length, 3, key);
    const svg = chartSvg(detail);
    assert.match(svg, /First reading/);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
  }
});

test("every button on a multi-scan card opens a chart for the selected person", () => {
  const entries = [entry("2026-12-11", 21), entry("2026-12-01", 22), {...entry("2026-12-12", 25), person: "b"}];
  const scans = scansOf(entries, "a");
  const keys = [...bodyCardHtml(entries, { id: "a", name: "A" }).matchAll(/data-body="([^"]+)"/g)].map(m => m[1]);
  for (const key of ["other", "fatKg", "skeletalKg", "fatPct", "muscle-la", "fat-tr"]) assert.ok(keys.includes(key), key);
  for (const key of keys) {
    const detail = bodyDetail(scans, key);
    assert.equal(detail.points.length, 2, key);
    assert.doesNotMatch(chartSvg(detail), /NaN|undefined|Infinity|2026-12-12/);
  }
  assert.equal(bodyDetail(scans, "fat-tr").suffix, "%");
  assert.equal(bodyDetail(scans, "muscle-la").suffix, " kg");
  assert.deepEqual(bodyDetail(scans, "fatPct").points.map(p => p.value), [22, 21]);
});

import { bodyAdvice } from "../public/logic/bodyAdvice.js";

test("advice follows the supplied range, comparable readings and logged movement", () => {
  const scans = [11,12,13].map((visceral,i) => ({date:"2026-12-0"+(i+1),body:{scale:"arboleaf",visceral,ranges:{visceral:[null,10]}}}));
  const advice = mins => bodyAdvice(scans, "visceral", bodyDetail(scans,"visceral"), mins);
  assert.match(advice(20).evidence,/Last three.*Above/);
  assert.match(advice(20).action,/10-minute walk/);
  assert.match(advice(170).action,/unsweetened/);
  delete scans[2].body.ranges;
  scans[2].body.scale = "other";
  assert.match(advice(0).evidence,/One comparable.*No scale range/);
  assert.doesNotMatch(advice(0).action,/blood sugar/);
});

test("low fat estimate does not advise cutting calories", () => {
  const scans = [{date:"2026-12-01",body:{fatPct:9,ranges:{fatPct:[10,20]}}}];
  assert.match(bodyAdvice(scans,"fatPct",bodyDetail(scans,"fatPct"),0).action,/Avoid cutting/);
});
