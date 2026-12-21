import test from "node:test";
import assert from "node:assert/strict";
import { roomDay, compareNights } from "../public/logic/bedroom.js";
import { cleanHealthDay, healthPatch, buildDays } from "../public/logic/baseline.js";

const date = "2026-12-17";
const end = Date.parse(date + "T07:00:00+08:00");
const samples = Object.fromEntries(Array.from({length: 108}, (_, i) => ["s" + (i + 180), [60, 25]]));
test("Malaysia wake date, excludes daytime, invalid samples and unfinished nights", () => {
  const d = roomDay({date, samples: {...samples, s179:[10,10], s200:[null,20], s287:[70,24]}}, end);
  assert.equal(d.latest.at, end);
  assert.equal(d.rh.min, 60);
  assert.equal(d.rh.max, 70);
  assert.equal(d.c.min, 24);
  assert.equal(d.points.length, 107);
  assert.equal(d.complete, true);
  assert.equal(roomDay({date, samples}, end - 1).complete, false);
  assert.equal(roomDay({date, samples:{s180:[45,25]}}, end).complete, false);
});
test("ratings persist independently and can be cleared without changing duration", () => {
  const health = ["p1","p2"].map((person,i) => cleanHealthDay(person + "_" + date, {person,date,updated:1,sleepQuality:i+2}));
  assert.equal(buildDays({person:"p2",health}).get(date).sleepQuality, 3);
  assert.equal(buildDays({person:"p1",health}).get(date).sleepQuality, 2);
  assert.deepEqual(healthPatch({...health[0],sleepMin:420},{sleepQuality:null}).changes,{sleepQuality:null});
  assert.equal(cleanHealthDay("p1_"+date,{...health[0],sleepQuality:6}), null);
});
test("30 matched nights per person, humidity boundaries and sparse ratings", () => {
  const nights = Array.from({length:31}, (_,i) => ({date:String(i), complete:i<30, rh:{avg:[49,50,60,70][i%4]}}));
  const ratings = nights.flatMap(({date},i) => [{date,person:"p1",sleepQuality:4},{date,person:"p2",sleepQuality:i ? 2 : null}]);
  const a = compareNights(nights,ratings,"p1"), b = compareNights(nights,ratings,"p2");
  assert.deepEqual(a.groups.map(g=>g.n),[8,8,7,7]);
  assert.equal(a.groups[1].mean,4);
  assert.equal(b.count,29);
  assert.equal(b.groups[1].mean,null);
});
