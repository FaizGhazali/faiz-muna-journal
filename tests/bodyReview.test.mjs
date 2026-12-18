import { test } from "node:test";
import assert from "node:assert/strict";
import { BODY_FIELDS, SEGMENT_PARTS } from "../public/logic/body.js";
import { reviewBody } from "../public/logic/bodyReview.js";
import { adviceContext, bodyAdvice } from "../public/logic/bodyAdvice.js";
import { bodyDetail } from "../public/logic/bodyGuide.js";

const row = (n, body, person = "a") => ({ date:"2026-12-"+n, person, body:{scale:"one", ...body} });
for (const [key, f] of Object.entries(BODY_FIELDS)) {
  test("history check · " + key, () => {
    const old = row(10,{[key]:f.max}), next = row(11,{[key]:f.min});
    assert.ok(reviewBody(next,[old]).some(i => i.focus === key && i.level === 3));
    assert.deepEqual(reviewBody(next,[{...old,person:"b"}]),[]);
    assert.deepEqual(reviewBody(next,[row(10,{[key]:f.min})]),[]);
  });
}
for (const part of Object.keys(SEGMENT_PARTS)) for (const kind of ["fat","muscle"]) for (const unit of ["kg","pct"]) {
  test("regional check · "+kind+" "+part+" "+unit, () => {
    const segment = value => ({seg:{[kind]:{[part]:{[unit]:value}}}});
    const high = unit === "kg" ? 4 : 120;
    const issues = reviewBody(row(11,segment(high/2)),[row(10,segment(high))]);
    assert.equal(issues[0].focus,kind+"-"+part+"-"+unit);
    assert.equal(issues[0].level,3);
  });
}

test("compares weight-only records, same-day changes and backfills", () => {
  const old = {person:"a", date:"2026-12-10", weight:81};
  const next = {person:"a", date:"2026-12-11", weight:41};
  assert.equal(reviewBody(next,[old])[0].level,3);
  assert.equal(reviewBody(old,[next],{saving:true})[0].level,3);
  assert.equal(reviewBody({...old,weight:181},[old],{saving:true,original:old})[0].level,3);
  assert.deepEqual(reviewBody({...old,note:"edited"},[old],{saving:true,original:old}),[]);
  assert.equal(reviewBody({...next,weight:86},[old])[0].level,2);
  assert.deepEqual(reviewBody({...next,weight:81.3},[old]),[]);
});

test("scale boundaries, no other device comparisons and no stale range warnings on note edits", () => {
  const reading = row(11,{proteinPct:12,ranges:{proteinPct:[14,20]}});
  assert.equal(reviewBody(reading,[row(10,{scale:"two",proteinPct:24})])[0].level,1);
  assert.deepEqual(reviewBody(reading,[],{original:reading,saving:true}),[]);
  assert.deepEqual(reviewBody(row(11,{proteinPct:14,ranges:{proteinPct:[14,20]}}),[]),[]);
});

test("recent median catches accumulating deviations", () => {
  const history = [80,80,80,83,86].map((weight,i)=>row(10+i,{weight}));
  assert.match(reviewBody(row(15,{weight:88}),history)[0].text,/median/);
});

test("cross checks related components even with no history", () => {
  const flags = reviewBody(row(10,{weight:80,leanKg:60,fatKg:30,proteinKg:16,proteinPct:10,waterKg:50,waterPct:40,skeletalKg:63,bmi:20}),[],{cm:170});
  for (const key of ["weight","leanKg","fatKg","proteinKg","proteinPct","waterKg","waterPct","skeletalKg","bmi"]) {
    assert.ok(flags.some(f=>f.level===3 && f.keys.includes(key)),key);
  }
});

test("meal and strength logs are person and date scoped and handle missing data", () => {
  const meal = {date:"2026-12-11",person:"a",items:[{protein:18}]};
  const source = {ready:{meals:true},failed:{},meals:[meal,{...meal,person:"b"},{...meal,date:"2026-12-04"},{...meal,date:"2026-12-12"}],pregnancy:()=>"no"};
  const w = {...meal,kind:"strength"};
  const ctx = adviceContext("a",meal.date,source,[w,w,{...w,person:"b"}],true);
  assert.equal(ctx.mealCount,1);
  assert.equal(ctx.protein,18);
  assert.equal(ctx.strengthDays,1);
  assert.equal(ctx.sessions,2);
  const missing = adviceContext("a",meal.date,{...source,failed:{meals:true}},[],false);
  assert.equal(missing.protein,null);
  assert.equal(missing.strengthDays,null);
  const scans = [row(10,{proteinPct:18}),row(11,{proteinPct:17.9})];
  const detail = bodyDetail(scans,"proteinPct");
  assert.match(bodyAdvice(scans,"proteinPct",detail,45,ctx).action,/post-workout/);
  assert.match(bodyAdvice(scans,"proteinPct",detail,45,missing).action,/Log the portions/);
  assert.match(bodyAdvice(scans,"proteinPct",detail,45,{...ctx,pregnancy:"yes"}).action,/maternity/);
});

test("an abrupt protein drop redirects to checking the measurement, not a diet change", () => {
  const scans = [row(10,{proteinPct:19}),row(11,{proteinPct:7})];
  const flags = reviewBody(scans[1],scans);
  const result = bodyAdvice(scans,"proteinPct",bodyDetail(scans,"proteinPct"),90,{},flags);
  assert.equal(result.level,3);
  assert.match(result.action,/Check the original/);
  assert.match(result.action,/clinician/);
  assert.doesNotMatch(result.action,/powder|eat more/);
});

test("a first protein reading far below a printed reference is flagged without history", () => {
  assert.equal(reviewBody(row(11,{proteinPct:6,ranges:{proteinPct:[14,20]}}),[])[0].level,3);
});

test("percentages and muscle subsets can be checked without a weight", () => {
  const flags = reviewBody(row(10,{proteinPct:19, waterPct:59, fatPct:30, skeletalKg:45, muscleKg:40}),[]);
  assert.ok(flags.some(i=>i.keys.includes("proteinPct")));
  assert.ok(flags.some(i=>i.keys.includes("skeletalKg")));
});
