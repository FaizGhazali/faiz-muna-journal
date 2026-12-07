import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BUILT_IN, typesOf, typeOf, pickable, checkType, checkSession, repeatDates, weekday, weekStart, moveSession,
  halfPlan, longKm, intervalsFor, LONG_PEAK_KM, HALF_KM, workoutKey, findDuplicate, guessKind, mergeReads, checkRead, fromRead,
  matchSession, dayTotals, weekStats, weekSeries, loadJump, finishEstimate, raceView, milestones, advise, applyChanges,
  withEntryRuns, withWorkouts, hrrTrend, zoneMix, paceTrend,
} from "../public/logic/training.js";
import { parseCoros } from "../public/logic/coros.js";
import { TILES } from "./fixtures/coros-2026-12.mjs";

// The latest COROS run the plan starts from (2.42 km, 28:09, 11:39 / km, HR 126, max 162, HRR 32, load 30).
const LATEST = { km: 2.42, secs: 1689, pace: 699, hr: 126, hrMax: 162, hrr: 32, load: 30 };
const W = (o) => ({ id: o.id || `w${Math.random()}`, person: "p1", source: "typed", ...o });

test("custom training types are checked, and archived ones aren't offered", () => {
  assert.equal(checkType({ name: "  Hill   repeats ", kind: "run", intensity: "hard", zone: "4" }).type.name, "Hill repeats");
  assert.match(checkType({ name: "", kind: "run" }).error, /name/);
  assert.match(checkType({ name: "Swim", kind: "fly" }).error, /kind/);
  assert.match(checkType({ name: "easy walk", kind: "walk" }).error, /already/);
  assert.match(checkType({ name: "Hills", kind: "run", zone: 7 }).error, /zone/);
  const custom = [{ id: "c1", name: "Badminton", kind: "cross" }, { id: "c2", name: "Old", kind: "walk", archived: true }];
  assert.equal(typesOf(custom).length, BUILT_IN.length + 2);
  assert.ok(!pickable(custom).some((t) => t.id === "c2"));
  assert.equal(typeOf("c2", custom).name, "Old"); // still readable on old sessions
  assert.equal(typeOf("gone", custom).name, "Training");
});

test("sessions: optional fields drop out, bad ones are refused", () => {
  const { session } = checkSession({ id: "s", type: "runwalk", date: "2026-12-07", km: "", mins: "35", pace: "", zone: "2", intervals: { run: 1, walk: 2, reps: 10 } });
  assert.deepEqual(session, { id: "s", type: "runwalk", date: "2026-12-07", mins: 35, zone: 2, intervals: { run: 1, walk: 2, reps: 10 } });
  assert.match(checkSession({ type: "walk", date: "7/12" }).error, /day/);
  assert.match(checkSession({ type: "walk", date: "2026-12-07", km: 400 }).error, /Distance/);
  assert.match(checkSession({ type: "walk", date: "2026-12-07", intervals: { run: 1, walk: 2, reps: 0 } }).error, /Intervals/);
  assert.equal(checkSession({ type: "walk", date: "2026-12-07", intervals: { run: "", walk: "", reps: "" } }).session.intervals, undefined);
});

test("scheduling, repeating and moving sessions", () => {
  assert.equal(weekday("2026-12-07"), 0); // a Monday
  assert.equal(weekStart("2026-12-13"), "2026-12-07");
  assert.deepEqual(repeatDates("2026-12-07", [0, 2], "2026-12-16"), ["2026-12-07", "2026-12-09", "2026-12-14", "2026-12-16"]);
  const moved = moveSession([{ id: "a", date: "2026-12-07" }, { id: "b", date: "2026-12-08" }], "a", "2026-12-10", 5);
  assert.deepEqual(moved, [{ id: "a", date: "2026-12-10", updated: 5 }, { id: "b", date: "2026-12-08" }]);
});

test("the half-marathon plan follows the weekly shape and grows gently", () => {
  const s = halfPlan({ plan: "p", start: "2026-12-07", now: 1 });
  assert.deepEqual(s.slice(0, 7).map((x) => x.type), ["runwalk", "walk", "runwalk", "strength", "runwalk", "rest", "long"]);
  assert.equal(s[0].date, "2026-12-07");
  assert.ok(s.find((x) => x.type === "rest").optional);
  const longs = longKm(24);
  for (let i = 1; i < longs.length; i++) assert.ok(longs[i] <= Math.max(...longs.slice(0, i)) * 1.11 + 0.05, `week ${i + 1} grows too fast`);
  assert.equal(longs[3], Math.round(longs[2] * 1.1 * 0.8 * 10) / 10); // every 4th week is easier
  assert.ok(Math.max(...longs) <= LONG_PEAK_KM);
  assert.ok(longs[23] < longs[21]); // taper
  assert.deepEqual(intervalsFor(0), { run: 1, walk: 2, reps: 8 });
  // A race date: the plan starts the next Monday and ends with the race.
  const r = halfPlan({ plan: "p", start: "2026-12-09", race: "2027-06-06" });
  assert.equal(r[0].date, "2026-12-14");
  assert.deepEqual(r[r.length - 1], { id: "p_2027-06-06_race", plan: "p", type: "race", date: "2027-06-06", km: HALF_KM, created: 0, updated: 0 });
  assert.ok(r.every((x) => x.date <= "2027-06-06"));
  assert.equal(new Set(r.map((x) => x.id)).size, r.length);
});

test("COROS pictures: read, merged, checked, nothing invented", () => {
  const read = parseCoros(TILES); // the reader's real output from the newer picture
  const { workout, worked } = fromRead(read, { person: "p1", date: "2026-12-07" });
  assert.equal(workout.date, "2026-12-07"); // the newer picture has no date: today, to check
  assert.equal(workout.km, 2.42); assert.equal(workout.secs, 1689); assert.equal(workout.hr, 126); assert.equal(workout.load, 30);
  assert.equal(workout.kind, "runwalk");
  assert.deepEqual(worked, []);
  assert.equal(workout.cadence, undefined); // not in the picture, so not made up
  assert.deepEqual(checkRead(read, "2026-12-07").missing, ["date"]);
  // Missing pace: worked out from distance and time, and said so.
  assert.deepEqual(fromRead({ km: 5, secs: 1800 }, { person: "p1", date: "2026-12-07" }).worked, ["pace"]);
  // A misread pace is pointed at.
  assert.equal(checkRead({ km: 2.42, secs: 1689, pace: 399 }).doubtful[0].field, "pace");
  assert.equal(checkRead({ hr: 170, hrMax: 162 }).doubtful[0].field, "hr");
  // Two pictures of one run: combined, with disagreements listed.
  assert.deepEqual(mergeReads([{ km: 2.42, hr: 126 }, { km: 2.42, hrMax: 162, hr: 128 }]), { read: { km: 2.42, hr: 126, hrMax: 162 }, conflicts: ["hr"] });
  assert.equal(guessKind({ pace: 420 }), "run");
  assert.equal(guessKind({ km: 1.5, secs: 1500 }), "walk");
});

test("the same workout twice is a duplicate, two walks aren't", () => {
  const a = W({ id: "a", date: "2026-12-07", ...LATEST });
  a.key = workoutKey(a);
  assert.equal(a.key, "2026-12-07_242_1689");
  assert.equal(findDuplicate({ ...a, id: undefined }, [a]), a);
  assert.equal(findDuplicate({ person: "p1", date: "2026-12-07", km: 2.43, secs: 1700 }, [a]), a); // a misread digit
  assert.equal(findDuplicate({ person: "p2", date: "2026-12-07", km: 2.42, secs: 1689 }, [a]), null); // the other person
  assert.equal(findDuplicate({ person: "p1", date: "2026-12-07", km: 1.5, secs: 1100 }, [a]), null);
});

test("matching a workout to a planned session asks when it isn't clear", () => {
  const sessions = [{ id: "rw", type: "runwalk", date: "2026-12-07" }, { id: "st", type: "strength", date: "2026-12-07" }, { id: "w", type: "runwalk", date: "2026-12-08" }];
  assert.equal(matchSession(W({ date: "2026-12-07", kind: "runwalk" }), sessions, []).pick, "rw");
  // Already done by another workout: no longer open; the walk the next day is offered, not picked.
  const m = matchSession(W({ date: "2026-12-07", kind: "runwalk" }), sessions, [W({ id: "x", session: "rw" })]);
  assert.equal(m.pick, undefined); assert.deepEqual(m.options.map((s) => s.id), ["w"]);
  const two = matchSession(W({ date: "2026-12-07", kind: "run" }), [...sessions, { id: "e", type: "easy", date: "2026-12-07" }], []);
  assert.equal(two.pick, undefined); assert.equal(two.options.length, 2);
  assert.equal(matchSession(W({ date: "2026-12-07", kind: "cross" }), sessions, []).options.length, 0);
  // A walk never ticks off a run-walk by itself (a day of walks isn't the run-walk session).
  assert.equal(matchSession(W({ date: "2026-12-07", kind: "walk" }), sessions, []).pick, undefined);
});

test("four walks in a day: 5 km in all, but the longest session is still 1.5 km", () => {
  const ws = [1.5, 1, 1.5, 1].map((km, i) => W({ date: "2026-12-08", kind: "walk", km, secs: km * 720 }));
  const d = dayTotals([...ws, W({ date: "2026-12-07", kind: "run", km: 3, secs: 1500 })], "2026-12-08");
  assert.deepEqual(d, { count: 4, km: 5, secs: 3600, runKm: 0, walkKm: 5, longest: 1.5 });
  const sessions = [{ id: "a", type: "runwalk", date: "2026-12-07" }, { id: "b", type: "walk", date: "2026-12-08" }, { id: "c", type: "rest", date: "2026-12-12", optional: true }];
  ws[0].session = "b";
  const wk = weekStats([...ws, W({ date: "2026-12-07", kind: "runwalk", km: 2.42, secs: 1689 })], sessions, "2026-12-07", "2026-12-09");
  assert.equal(wk.planned, 2); assert.equal(wk.done, 1); assert.equal(wk.missed, 1); assert.equal(wk.rate, 50);
  assert.equal(wk.km, 7.42); assert.equal(wk.walkKm, 5); assert.equal(wk.runKm, 2.42); assert.equal(wk.longest, 2.42);
});

test("deleting or correcting a workout changes the totals (nothing is stored)", () => {
  const ws = [W({ id: "a", date: "2026-12-07", kind: "run", km: 5, secs: 2400, session: "s" })], sessions = [{ id: "s", type: "easy", date: "2026-12-07" }];
  assert.equal(weekStats(ws, sessions, "2026-12-07", "2026-12-08").done, 1);
  assert.equal(weekStats([], sessions, "2026-12-07", "2026-12-08").done, 0);
  assert.equal(weekStats([{ ...ws[0], km: 4 }], sessions, "2026-12-07", "2026-12-08").km, 4);
  assert.deepEqual(milestones(ws).map((m) => m.key), ["first-run", "5k"]);
  assert.deepEqual(milestones([{ ...ws[0], km: 4 }]).map((m) => m.key), ["first-run"]);
});

test("milestones are earned once, from the first workout that earns them", () => {
  const ws = [W({ id: "a", date: "2026-12-07", kind: "runwalk", km: 5.1, secs: 3600 }), W({ id: "b", date: "2026-12-14", kind: "runwalk", km: 6, secs: 4000 }), W({ id: "c", date: "2026-12-21", kind: "runwalk", km: 5.5, secs: 3800 })];
  const m = milestones(ws);
  assert.equal(m.filter((x) => x.key === "5k").length, 1);
  assert.equal(m.find((x) => x.key === "5k").workout, "a");
  assert.equal(m.find((x) => x.key === "longest").workout, "b");
});

test("quick jumps in training volume are flagged", () => {
  const ws = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"].map((d, i) => W({ date: d, kind: "run", km: 3, secs: i === 3 ? 6000 : 3000 }));
  assert.deepEqual(loadJump(weekSeries(ws, [], "2026-11-30", 5)), { pct: 100, from: "2026-11-23" });
  assert.equal(loadJump(weekSeries(ws.slice(0, 3), [], "2026-11-23", 4)), null);
});

test("a finish time is only estimated from a long enough session", () => {
  assert.match(finishEstimate([W({ date: "2026-12-07", kind: "run", ...LATEST })], HALF_KM, "2026-12-07").why, /10 km/);
  const e = finishEstimate([W({ date: "2027-04-01", kind: "runwalk", km: 12, secs: 8400 })], HALF_KM, "2027-04-10");
  assert.ok(e.secs > 8400 * (21.1 / 12)); // slower per km over the longer distance
  const r = raceView({ event: "Twincity Half Marathon 2027", km: 21.1, date: "2027-06-06" }, [], "2026-12-07");
  assert.equal(r.daysLeft, 181); assert.equal(r.longest, 0);
  assert.equal(raceView({ event: "Twincity" }, [], "2026-12-07").daysLeft, null); // no date yet: not assumed
});

test("suggestions explain themselves and never come back after a no", () => {
  const today = "2026-12-14", plan = halfPlan({ plan: "p", start: "2026-11-30" });
  const tired = [W({ date: "2026-12-12", kind: "runwalk", km: 3, secs: 2000, fatigue: 5 }), W({ date: "2026-12-13", kind: "runwalk", km: 3, secs: 2000, fatigue: 4 })];
  const ease = advise({ sessions: plan, workouts: tired, today }).find((a) => a.kind === "ease");
  assert.ok(ease.changes.length > 0);
  assert.ok(ease.changes.every((c) => c.patch.intensity === "easy"));
  assert.equal(advise({ sessions: plan, workouts: tired, today, dismissed: [ease.key] }).find((a) => a.kind === "ease"), undefined);
  // Pain: always ease, and say who to see.
  assert.match(advise({ sessions: plan, workouts: [W({ date: "2026-12-13", kind: "run", km: 2, secs: 900, pain: true })], today }).find((a) => a.kind === "ease").why, /physio/);
  // Missed sessions: make next week lighter.
  assert.ok(advise({ sessions: plan, workouts: [], today }).some((a) => a.kind === "review"));
  // A long session far beyond anything done lately is held back.
  const hold = advise({ sessions: [{ id: "L", type: "long", date: "2026-12-20", km: 8 }], workouts: [W({ date: "2026-12-10", kind: "runwalk", km: 3, secs: 2000 })], today });
  assert.deepEqual(hold.find((a) => a.kind === "hold").changes, [{ id: "L", patch: { km: 3.3 } }]);
  // Accepting changes only the sessions named.
  const after = applyChanges(plan, ease.changes.slice(0, 1), 9);
  assert.equal(after.filter((s, i) => s !== plan[i]).length, 1);
});

test("completing a workout never makes the plan harder on its own", () => {
  const plan = halfPlan({ plan: "p", start: "2026-11-30" }), today = "2026-12-14";
  const done = plan.filter((s) => s.date < today && s.type !== "rest").map((s) => W({ date: s.date, kind: "runwalk", km: s.km || 2, secs: 1800, session: s.id }));
  // Done, but no fatigue said: nothing grows (it only grows on a yes, and only when it felt easy).
  assert.ok(!advise({ sessions: plan, workouts: done, today }).some((a) => a.kind === "grow"));
});

test("runs from the weight entry form count once, and walks fold into the day", () => {
  const entries = [{ id: "p1_2026-12-07", person: "p1", date: "2026-12-07", weight: 80, run: { ...LATEST, source: "coros" }, minutes: 28 }];
  const ws = [W({ id: "a", date: "2026-12-07", kind: "runwalk", ...LATEST }), W({ id: "b", date: "2026-12-08", kind: "walk", km: 1.5, secs: 1080 }), W({ id: "c", date: "2026-12-08", kind: "walk", km: 1, secs: 720 })];
  assert.equal(withEntryRuns(ws, entries, "p1").length, 3); // the entry's run is workout "a"
  assert.equal(withEntryRuns([], entries, "p1").length, 1);
  const days = withWorkouts(entries, ws);
  assert.equal(days.find((e) => e.date === "2026-12-07").minutes, 28); // not counted twice
  const tue = days.find((e) => e.date === "2026-12-08");
  assert.equal(tue.virtual, true); assert.equal(tue.minutes, 30); assert.equal(tue.run, undefined); // walks aren't a run
  assert.equal(withWorkouts(entries, []).length, 1);
});

test("each person's workouts stay their own", () => {
  const entries = [{ id: "p2_2026-12-07", person: "p2", date: "2026-12-07", run: { km: 5, secs: 1800, hr: 150 } }];
  const ws = [W({ date: "2026-12-07", kind: "run", km: 3, secs: 1500 }), { ...W({ date: "2026-12-07", kind: "run", km: 4, secs: 1600 }), person: "p2" }];
  assert.deepEqual(withEntryRuns(ws, entries, "p1").map((w) => w.km), [3]);
  assert.equal(withEntryRuns(ws, entries, "p2").length, 2);
  const days = withWorkouts(entries, ws);
  assert.equal(days.find((e) => e.person === "p1").minutes, 25);
  assert.equal(days.find((e) => e.person === "p2").run.km, 5); // their own entry's run stays
});

test("trends only compare what can be compared", () => {
  const ws = [W({ date: "2026-12-01", kind: "run", km: 2.4, secs: 1700, hrr: 28 }), W({ date: "2026-12-05", kind: "run", km: 10, secs: 6000, hrr: 20 }), W({ date: "2026-12-07", kind: "run", km: 2.42, secs: 1689, hrr: 32 }), W({ date: "2026-12-06", kind: "walk", km: 2, secs: 1500 })];
  assert.deepEqual(hrrTrend(ws).map((x) => x.hrr), [28, 32]);
  assert.deepEqual(paceTrend(ws).map((x) => x.date), ["2026-12-01", "2026-12-05", "2026-12-07"]);
  assert.equal(zoneMix(ws), null);
  assert.deepEqual(zoneMix([{ zones: [60, 240, 300, 0, 0] }]), [10, 40, 50, 0, 0]);
});
