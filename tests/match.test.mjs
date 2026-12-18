// Fitness Match v1 (logic/match.js). Synthetic runs only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { grade, snapshot, journey, replay, collection, cover, periodSummary, compare, stateOn, ageFrom, ANIMALS } from "../public/logic/match.js";
import { ageOn } from "../public/logic/runweight.js";

const rows = Array.from({ length: 12 }, (_, i) => ({ person: "p1", id: String(i), kind: "run", date: "2026-01-" + String(i + 1).padStart(2, "0"), secs: 2400, km: 10, hr: 140, hrr: 50 }));
const snap = (r, d = "2026-01-12") => snapshot(r, "p1", d, 30);
const slow = rows.map((r) => ({ ...r, secs: 4500, hr: 160, hrr: null }));

test("ten levels, each with its 380 × 157 scene", () => {
  for (const [i, a] of ANIMALS.entries()) {
    assert.equal(grade(i * 10).animal, a.name);
    assert.equal(grade(i * 10 + 9.99).level, i + 1);
    assert.ok(readFileSync(new URL(`../public/assets/fitness/${a.id}.svg`, import.meta.url), "utf8").includes('viewBox="0 0 380 157"'));
  }
  assert.equal(grade(100).level, 10);
  assert.equal(grade(100).progress, 100);
  assert.deepEqual([grade(63).remaining, grade(63).progress, grade(63).next], [7, 30, "Horse"]);
});

test("eligibility: days, heart rate, kind, person, window and length", () => {
  assert.equal(snap(rows).score, 100);
  assert.equal(snap(rows.slice(0, 2)).level, null);
  assert.equal(snap(rows.slice(0, 2)).neededDays, 1);
  assert.equal(snap(rows.map((x) => ({ ...x, hr: null }))).level, null);
  assert.equal(snap(rows.map((x) => ({ ...x, hr: null }))).neededHR, 3);
  assert.equal(snap(rows.map((x) => ({ ...x, kind: "walk" }))).km, 0);
  assert.equal(snap(rows.map((x) => ({ ...x, person: "p2" }))).km, 0);
  assert.equal(snap(rows.map((x) => ({ ...x, deleted: true }))).km, 0);
  assert.equal(snap(rows, "2026-01-28").days, 12);
  assert.equal(snap(rows, "2026-01-29").days, 11);
  assert.equal(snap(rows, "2026-01-03").days, 3);
  assert.equal(snap([...rows, { ...rows[0], id: "extra" }]).days, 12); // two runs on one day = one day, both distances
  assert.equal(snap([...rows, { ...rows[0], id: "extra" }]).km, 130);
  assert.equal(snap(rows.map((x) => ({ ...x, secs: 299 }))).km, 0);
});

test("the worked example: age 30, twelve 10 km runs at 4,500 s and HR 160 → Wolf 63", () => {
  const s = snap(slow);
  assert.equal(s.score, 63);
  assert.equal(s.animal, "Wolf");
  assert.equal(s.remaining, 7);
  assert.equal(s.progress, 30);
  assert.equal(Math.round(s.parts.efficiency * 1e4) / 1e4, 23.1556);
  assert.ok(snap(slow.map((x) => ({ ...x, hrr: 40 }))).median > s.median); // recovery as recorded nudges it
  assert.ok(s.score < snap(rows).score);
});

test("age: birth date, else profile age, else assumed and said", () => {
  assert.equal(snapshot(rows, "p1", "2026-01-12", null).ageAssumed, true);
  assert.equal(snapshot(rows, "p1", "2026-01-12", null).ageUsed, 35);
  const a = ageFrom({ born: "1990-01-10" }, ageOn);
  assert.deepEqual([a("2026-01-09"), a("2026-01-10")], [35, 36]);
  assert.equal(ageFrom({ age: 40 }, ageOn)("2020-01-01"), 40);
  assert.equal(ageFrom({}, ageOn)("2026-01-01"), null);
});

test("journey: replay order never matters, pauses and resumes are logged", () => {
  const all = rows.concat(slow.map((x) => ({ ...x, id: "s" + x.id, date: x.date.replace("-01-", "-03-") })));
  const h = journey(all, "p1", "2026-03-12", () => 30);
  assert.equal(h.high, 10);
  assert.equal(h.unlocks.length, 10);
  assert.equal(h.unlocks[0].date, "2026-01-03");
  assert.ok(h.events.some((e) => e.type === "paused"));
  assert.ok(h.events.some((e) => e.type === "resumed"));
  assert.deepEqual(h, journey([...all].reverse(), "p1", "2026-03-12", () => 30));
  assert.equal(h.current.today, true);
  assert.equal(stateOn(h, "2026-02-20").level, null); // the January runs have left the window
  assert.equal(stateOn(h, "2025-12-31"), null);
});

test("the acceptance case: 47 → 63 → 51 → unrated → 63", () => {
  const s = (date, score) => ({ date, score, level: score == null ? null : grade(score).level });
  const r = replay([s("2026-01-01", 47), s("2026-01-10", 63), s("2026-01-20", 51), s("2026-02-20", null), s("2026-03-05", 63)]);
  assert.deepEqual(r.unlocks.filter((u) => u.date === "2026-01-01").map((u) => [u.level, u.crossed]), [[1, true], [2, true], [3, true], [4, true], [5, false]]);
  assert.deepEqual(r.unlocks.filter((u) => u.date === "2026-01-10").map((u) => [u.animal, u.crossed]), [["Deer", true], ["Wolf", false]]);
  assert.equal(r.landed[6], "2026-01-20"); // the first actual Deer landing
  assert.equal(r.unlocks.filter((u) => u.level === 7).length, 1);
  assert.equal(r.high, 7);
  assert.deepEqual(r.events.map((e) => e.type), ["first", "up", "down", "paused", "resumed"]);
  assert.deepEqual(r.bests.map((b) => b.score), [47, 63]);
});

test("collection: now, reached, crossed, locked; last seen is the day before it changed", () => {
  const s = (date, score) => ({ date, score, level: score == null ? null : grade(score).level });
  const history = [s("2026-01-01", 47), s("2026-01-10", 63), s("2026-01-20", 51)];
  const c = collection({ ...replay(history), history, current: history[2] });
  assert.deepEqual(c.map((a) => a.state), ["crossed", "crossed", "crossed", "crossed", "reached", "now", "reached", "locked", "locked", "locked"]);
  assert.equal(c[6].lastSeen, "2026-01-19");
  assert.equal(c[5].lastSeen, "2026-01-20");
  assert.equal(c[6].best.score, 63);
});

test("cover: elapsed-time estimates, laps, and beyond the longest run", () => {
  const s = snap(slow);
  assert.deepEqual(cover(s, 5), { km: 5, secs: 2250, laps: 12.5, beyond: false });
  assert.equal(cover({ ...s, longest: 3 }, 5).beyond, true);
  assert.equal(cover(snap([]), 1), null);
});

test("period summary counts each source run once; compare gives the change", () => {
  const h = journey(rows, "p1", "2026-01-31", () => 30);
  const p = periodSummary(h, rows, "2026-01-01", "2026-01-31");
  assert.equal(p.km, 120);
  assert.equal(p.runs, 12);
  assert.equal(p.highest.score, 100);
  assert.equal(p.newAnimals.length, 10);
  const c = compare(snap(rows, "2026-01-03"), snap(rows));
  assert.deepEqual([c.km, c.days], [90, 9]);
});
