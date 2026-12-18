import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../public/core/util.js";
import {
  BUILT_IN, typesOf, typeOf, pickable, checkType, checkSession, repeatDates, weekday, weekStart, moveSession,
  HALF_KM, weekRows, planWeeks, checkWeeks, setupOf, pickDays, refillPlan, FIRST_WEEKS, DEFAULT_DAYS, DEFAULT_LONG_DAY, DAYS_MAX, workoutKey, findDuplicate, guessKind, mergeReads, checkRead, fromRead,
  matchSession, dayTotals, weekStats, weekSeries, loadJump, finishEstimate, raceView, milestones, advise, applyChanges,
  withEntryRuns, withWorkouts, hrrTrend, zoneMix, paceTrend, planCheck,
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

// A smart plan made from typed long runs (Sundays), as the app would make it on `today`.
const PLAN = (o = {}) => ({ id: "p", start: "2026-11-30", setup: { days: 4, longDay: 6 }, goal: { km: 21.1 }, weeks: [
  { from: "2026-11-30", km: 3, pace: 690 }, { from: "2026-12-07", km: 3.5, pace: 690 }, { from: "2026-12-14", km: 4, pace: 680 }, { from: "2026-12-21", km: 4.5, pace: 680 }], ...o });
const made = (plan, today = "2026-11-29", workouts = []) => refillPlan({ plan, sessions: [], workouts, today, now: 1 }).sessions;

test("the long-run table: one row a week to race week, checked as typed", () => {
  const plan = { start: "2026-12-09", goal: { date: "2027-01-03" }, setup: { longDay: 5 }, weeks: [{ from: "2026-12-14", km: 5, pace: 680, mode: "detail" }] };
  const rows = weekRows(plan, "2026-12-09");
  assert.deepEqual(rows.map((r) => r.from), ["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
  assert.deepEqual(rows[1], { from: "2026-12-14", mode: "detail", longDay: 5, km: 5, pace: 680 });
  assert.equal(rows[0].mode, "smart"); // nothing typed yet: smart, no long run
  assert.equal(rows[3].race, "2027-01-03");
  assert.equal(planWeeks({ start: "2026-12-07" }, "2026-12-07").length, FIRST_WEEKS); // no race date yet
  assert.deepEqual(checkWeeks([{ from: "a", km: "5.04", pace: 690.4, mode: "smart" }, { from: "b", km: "", mode: "detail" }]).weeks,
    [{ from: "a", mode: "smart", km: 5, pace: 690 }, { from: "b", mode: "detail" }]);
  assert.match(checkWeeks([{ from: "a", km: "80" }]).error, /long run/);
  assert.match(checkWeeks([{ from: "a", pace: 690 }]).error, /distance/);
  assert.deepEqual(setupOf({}), { days: DEFAULT_DAYS, longDay: DEFAULT_LONG_DAY });
  assert.equal(setupOf({ setup: { days: 12 } }).days, DAYS_MAX);
});

test("training days are spread out, the day before the long run only when needed", () => {
  assert.deepEqual(pickDays([6], [0, 1, 2, 3, 4, 5], 2, 5), [1, 3]); // Sunday long run: Tue and Thu
  assert.deepEqual(pickDays([6], [0, 1, 2, 3, 4, 5], 3, 5).includes(5), false);
  assert.equal(pickDays([6], [0, 1, 2, 3, 4, 5], 6, 5).length, 6);
  assert.deepEqual(pickDays([6], [0, 1, 2], 0, 5), []);
});

test("a smart week: the long run as typed, easy days from it, strength, rest", () => {
  const s = made(PLAN());
  const wk = s.filter((x) => x.date >= "2026-12-07" && x.date <= "2026-12-13");
  assert.equal(wk.length, 7); // every day has something, rest included
  const long = wk.find((x) => x.type === "long");
  assert.deepEqual([long.date, long.km, long.pace, long.auto], ["2026-12-13", 3.5, 690, "long"]);
  const train = wk.filter((x) => x.type !== "rest");
  assert.equal(train.length, 4); // 4 days a week, long run included
  assert.equal(wk.find((x) => x.date === "2026-12-12").type, "rest"); // nothing the day before the long run
  assert.ok(train.some((x) => x.type === "strength"));
  const easy = train.filter((x) => x.type === "runwalk");
  assert.ok(easy.every((x) => x.km === 2 && x.pace === 690 && x.intensity === "easy")); // half the long run, no recent runs: its pace
  assert.ok(wk.filter((x) => x.type === "rest").every((x) => x.optional));
  assert.ok(s.every((x) => x.auto));
  assert.equal(new Set(s.map((x) => x.id)).size, s.length);
});

test("detail weeks only get their long run; empty weeks get nothing", () => {
  const plan = PLAN({ weeks: [{ from: "2026-12-07", km: 5, mode: "detail" }] });
  const s = made(plan);
  assert.deepEqual(s.map((x) => x.type), ["long"]);
  // Switching a smart week to detail leaves its future days as the person's own, to change as they like.
  const smart = made(PLAN());
  const after = refillPlan({ plan: PLAN({ weeks: [{ from: "2026-11-30", km: 3, pace: 690, mode: "detail" }, ...PLAN().weeks.slice(1)] }), sessions: smart, workouts: [], today: "2026-11-29", now: 2 }).sessions;
  const wk = after.filter((x) => x.date < "2026-12-07");
  assert.equal(wk.length, 7);
  assert.ok(wk.filter((x) => x.type !== "long").every((x) => !x.auto));
});

test("re-suggesting: future smart days follow recent runs, nothing else moves", () => {
  const plan = PLAN(), today = "2026-12-09", s0 = made(plan, "2026-12-06");
  const tue = s0.find((x) => x.date === "2026-12-07" && x.type === "runwalk");
  const ran = [W({ date: "2026-12-07", kind: "run", km: 2, secs: 1020, pace: 510, session: tue.id }), W({ date: "2026-12-05", kind: "run", km: 3, secs: 1530, pace: 510 })];
  const mine = { ...s0.find((x) => x.date === "2026-12-17"), auto: undefined, km: 9 }; // changed by hand
  const sessions = s0.map((x) => (x.id === mine.id ? mine : x));
  const r = refillPlan({ plan: { ...plan, fit: { pace: 690 } }, sessions, workouts: ran, today, now: 2 });
  assert.equal(r.why, "your recent pace got faster");
  assert.ok(r.changed.length && r.changed.every((d) => d >= today)); // today stays open until it's done
  assert.ok(r.moved.length && r.moved.every((d) => d >= today));
  assert.deepEqual(refillPlan({ plan, sessions: [], workouts: [], today, now: 1 }).moved, []); // filling empty days is not news
  assert.equal(r.sessions.find((x) => x.id === tue.id), s0.find((x) => x.id === tue.id)); // done: untouched
  assert.equal(r.sessions.find((x) => x.id === mine.id), mine); // the person's own: untouched
  const next = r.sessions.filter((x) => x.date > today && x.auto === "day" && x.km);
  assert.ok(next.every((x) => x.type === "easy")); // running pace now
  assert.equal(next.find((x) => x.date === "2026-12-11").pace, 660); // but never 30 s faster than that week's long run (11:30)
  // Run again with the same data: nothing changes, so nothing is saved.
  assert.deepEqual(refillPlan({ plan, sessions: r.sessions, workouts: ran, today, now: 3 }).changed, []);
  // Pain: the easy days get shorter.
  const sore = refillPlan({ plan, sessions: r.sessions, workouts: [...ran, W({ date: "2026-12-09", kind: "run", km: 1, secs: 600, pain: true })], today, now: 4 });
  assert.match(sore.why, /felt hard/);
  assert.equal(sore.sessions.find((x) => x.date === "2026-12-11").km, 1.5); // 2 km before
  // A deleted smart day left as a rest day counts as one of the week's days: nothing new takes its place.
  const fri = s0.find((x) => x.date === "2026-12-18" && x.type !== "rest") || s0.find((x) => x.date >= "2026-12-14" && x.type === "runwalk");
  const cleared = s0.map((x) => (x.id === fri.id ? { id: fri.id, plan: "p", type: "rest", date: fri.date, cleared: true } : x));
  const r2 = refillPlan({ plan, sessions: cleared, workouts: [], today: "2026-12-06", now: 5 }).sessions;
  assert.equal(r2.filter((x) => x.date >= "2026-12-14" && x.date <= "2026-12-20" && x.type !== "rest").length, 3);
});

test("race week: the race is the long run", () => {
  const plan = PLAN({ goal: { km: 21.1, date: "2026-12-20" } });
  const race = made(plan).find((x) => x.type === "race");
  assert.deepEqual([race.date, race.km, race.auto], ["2026-12-20", 21.1, "race"]);
  assert.ok(!made(plan).some((x) => x.date > "2026-12-20"));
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
  const today = "2026-12-14", plan = made(PLAN());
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
  const plan = made(PLAN()), today = "2026-12-14";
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

test("filling is stable: the same day, the same data, nothing moves", () => {
  for (const today of ["2026-12-07", "2026-12-09", "2026-12-12"]) {
    const plan = { id: "p", start: today, setup: { days: 4, longDay: 6 }, goal: { km: 21.1, date: "2027-03-07" }, weeks: [{ from: "2026-12-07", km: 3, pace: 690 }, { from: "2026-12-14", km: 4, pace: 690 }] };
    const once = refillPlan({ plan, sessions: [], workouts: [], today, now: 1 }).sessions;
    const twice = refillPlan({ plan, sessions: once, workouts: [], today, now: 2 });
    assert.deepEqual([twice.changed, twice.moved], [[], []], today);
  }
});

test("a plan from the old fixed template: typing a long run replaces its untouched days", () => {
  const WEEK = ["runwalk", "walk", "runwalk", "strength", "runwalk", "rest", "long"];
  const old = [0, 1].flatMap((w) => WEEK.map((type, d) => { const date = `2026-12-${String(7 + w * 7 + d).padStart(2, "0")}`; return { id: `p_${date}_${type}`, plan: "p", type, date, week: w + 1, ...(type === "long" ? { km: 3 } : {}), created: 1, updated: 1 }; }));
  const mine = { ...old[2], km: 4, updated: 9 };            // Wed of week 1, changed by hand
  const done = W({ date: "2026-12-07", kind: "runwalk", km: 2, secs: 1500, session: old[0].id });
  const plan = { id: "p", setup: { days: 4, longDay: 6 }, goal: { km: 21.1 }, weeks: [{ from: "2026-12-07", km: 3.5, pace: 690 }] };
  const r = refillPlan({ plan, sessions: old.map((s) => (s.id === mine.id ? mine : s)), workouts: [done], today: "2026-12-07", now: 2 }).sessions;
  const wk1 = r.filter((s) => s.date <= "2026-12-13"), wk2 = r.filter((s) => s.date > "2026-12-13");
  assert.equal(wk1.filter((s) => s.type === "long").length, 1); // one long run, the typed one
  assert.equal(wk1.find((s) => s.type === "long").km, 3.5);
  assert.ok(wk1.some((s) => s.id === old[0].id) && wk1.some((s) => s === mine)); // done and changed ones stay
  assert.ok(wk1.some((s) => s.auto === "day"));            // the rest is suggested again
  assert.equal(wk1.filter((s) => s.type !== "rest").length, 4);
  assert.deepEqual(wk2, old.slice(7));                     // no long run typed for week 2: left as it was
});

test("the old plan's race day isn't doubled, and re-filling settles at once", () => {
  const WEEK = ["runwalk", "walk", "runwalk", "strength", "runwalk", "rest", "long"];
  const old = [0, 1, 2].flatMap((w) => WEEK.map((type, d) => { const date = addDays("2026-12-07", w * 7 + d); return { id: `p_${date}_${type}`, plan: "p", type, date, week: w + 1, created: 1, updated: 1 }; }));
  old.push({ id: "p_2026-12-27_race", plan: "p", type: "race", date: "2026-12-27", km: 21.1, created: 1, updated: 1 });
  for (const weeks of [[], [{ from: "2026-12-07", km: 3, pace: 690 }], [{ from: "2026-12-14", km: 4, mode: "detail" }]]) {
    const plan = { id: "p", goal: { km: 21.1, date: "2026-12-27" }, weeks };
    const once = refillPlan({ plan, sessions: old, workouts: [], today: "2026-12-07", now: 2 }).sessions;
    assert.equal(once.filter((s) => s.type === "race").length, 1);
    assert.equal(new Set(once.map((s) => s.id)).size, once.length);
    assert.deepEqual(refillPlan({ plan, sessions: once, workouts: [], today: "2026-12-07", now: 3 }).changed, [], JSON.stringify(weeks));
  }
});

test("a run from the weight form ticks off the one session it fits that day, and only once", () => {
  const sessions = [{ id: "s1", plan: "p", type: "runwalk", date: "2026-12-07" }, { id: "s2", plan: "p", type: "walk", date: "2026-12-08" }];
  const entries = [{ id: "e1", person: "p1", date: "2026-12-07", run: { source: "coros", km: 2.42, secs: 1689, pace: 698 } },
    { id: "e2", person: "p1", date: "2026-12-07", run: { source: "coros", km: 1.5, secs: 900, pace: 600 } }];
  const out = withEntryRuns([], entries, "p1", { sessions });
  assert.deepEqual(out.map((w) => w.session), ["s1", undefined]); // the second run that day finds s1 taken
  assert.equal(withEntryRuns([], entries, "p1")[0].session, undefined); // no sessions given: nothing ticked
  const two = [...sessions, { id: "s3", plan: "p", type: "easy", date: "2026-12-07" }];
  assert.equal(withEntryRuns([], entries.slice(0, 1), "p1", { sessions: two })[0].session, undefined); // two fit: ask
});

// ---------- a workout against its planned session ----------
test("planCheck: distance, pace and zone each get hit / close / miss, with one plain sentence", () => {
  const easy = { id: "s1", type: "easy", km: 5, pace: 540, zone: 2 };
  const fast = planCheck(easy, { km: 5.12, secs: Math.round(5.12 * 522), zones: [100, 300, 500, 60, 0] });
  assert.deepEqual(fast.items.map((i) => [i.key, i.verdict, i.say]), [["km", "hit", "done"], ["pace", "close", "a bit fast"], ["zone", "miss", "mostly zone 3"]]);
  assert.equal(fast.line, "You got the distance in, but it was harder than easy: slow down so easy days stay easy.");
  assert.equal(fast.all, false);
  // Slower than an easy pace is fine; the zone needs most of the time at or under it.
  const right = planCheck(easy, { km: 5, secs: 5 * 600, zones: [100, 900, 50, 0, 0] });
  assert.equal(right.line, "Right on plan.");
  assert.equal(right.all, true);
  assert.equal(planCheck(easy, { km: 3, secs: 3 * 600 }).line, "You did 3 of 5 km. That's fine: carry on with the next one.");
  assert.equal(planCheck(easy, { km: 4.2, secs: 4.2 * 600 }).items[0].verdict, "close");
  assert.equal(planCheck(easy, { km: 7, secs: 7 * 600 }).line, "You went a lot further than planned.");
});

test("planCheck: hard sessions want the pace or faster; only goals the session sets, from numbers the workout has", () => {
  const tempo = { id: "t", type: "tempo", km: 5, pace: 400 };
  assert.equal(planCheck(tempo, { km: 5, secs: 5 * 460 }).line, "You got the distance in, but it was slower than the target pace.");
  assert.equal(planCheck(tempo, { km: 5, secs: 5 * 380 }).all, true); // faster than a hard pace is fine
  // Zone from the type (tempo = zone 4): judged only when the workout has zones.
  assert.equal(planCheck(tempo, { km: 5, secs: 2000 }).items.some((i) => i.key === "zone"), false);
  assert.equal(planCheck(tempo, { km: 5, secs: 2000, zones: [0, 0, 600, 1000, 400] }).items.find((i) => i.key === "zone").verdict, "hit");
  // Time instead of distance, and nothing to judge.
  assert.equal(planCheck({ id: "w", type: "walk", mins: 30 }, { secs: 31 * 60 }).line, "Right on plan.");
  assert.equal(planCheck({ id: "w", type: "walk" }, { secs: 1800 }), null);
  assert.equal(planCheck({ id: "r", type: "rest", mins: 20 }, { secs: 1800 }), null);
  assert.equal(planCheck(null, { km: 1 }), null);
});

test("mergeReads compares laps and zones by value, not by list", () => {
  const a = { km: 5, zones: [1, 2, 3, 4, 5] }, b = { km: 5, zones: [1, 2, 3, 4, 5] };
  assert.deepEqual(mergeReads([a, b]).conflicts, []);
  assert.deepEqual(mergeReads([a, { zones: [9, 2, 3, 4, 5] }]).conflicts, ["zones"]);
});

test("fromRead: Gemini's walk is a walk; a run is still checked against the pace", () => {
  assert.equal(fromRead({ sport: "walk", km: 3, secs: 1800 }, { person: "p1", date: "2026-12-16" }).workout.kind, "walk");
  const { workout } = fromRead({ sport: "run", km: 3, secs: 3 * 650 }, { person: "p1", date: "2026-12-16" });
  assert.equal(workout.kind, "runwalk");
  assert.equal(workout.sport, undefined);
});

test("a session with a distance ticks off only once the runs naming it reach it; short of it, it's part done", async () => {
  const { doneMap, partMap, sessionProgress, matchSession, weekStats } = await import("../public/logic/training.js");
  const s = { id: "s1", type: "easy", date: "2026-12-16", km: 5 }, free = { id: "s2", type: "easy", date: "2026-12-16" };
  const short = { id: "w1", person: "p1", kind: "run", date: "2026-12-16", km: 3.2, secs: 1200, session: "s1" };
  assert.equal(doneMap([short])["s1"], short, "without sessions: what's been touched");
  assert.equal(doneMap([short], [s])["s1"], undefined, "3.2 of 5 km isn't done");
  const p = partMap([short], [s]).s1;
  assert.deepEqual([p.unit, p.got, p.want, p.left, p.reached], ["km", 3.2, 5, 1.8, false]);
  assert.equal(weekStats([short], [s], "2026-12-14", "2026-12-17").done, 0);
  // the session stays open, so a second run that day can top it up
  const more = { id: "w2", person: "p1", kind: "run", date: "2026-12-16", km: 1.78, secs: 600 };
  assert.equal(matchSession(more, [s], [short]).pick, "s1");
  const both = [short, { ...more, session: "s1" }];
  assert.ok(doneMap(both, [s]).s1, "4.98 km is within the watch's rounding of 5");
  assert.equal(sessionProgress(both, [s]).s1.left, 0, "reached: nothing left");
  assert.deepEqual(partMap(both, [s]), {});
  // no distance or time planned: any workout ticks it
  assert.ok(doneMap([{ ...short, session: "s2" }], [free]).s2);
  // a time instead: 9 of 30 min is part done, 21 min left; a second run tops it up
  const timed = { id: "s3", type: "runwalk", date: "2026-12-16", mins: 30 }, nine = { ...short, id: "w3", km: 1, secs: 513, session: "s3" };
  const t = partMap([nine], [timed]).s3;
  assert.deepEqual([t.unit, t.got, t.want, t.left], ["min", 8, 30, 22]);
  assert.ok(doneMap([nine, { ...nine, id: "w4", secs: 1290 }], [timed]).s3, "8:33 + 21:30 is 30 min");
  // both set: the distance leads
  assert.equal(sessionProgress([{ ...short, secs: 3000 }], [{ ...s, mins: 30 }]).s1.reached, false);
});

test("heartLoad: minutes in each zone × the zone number; none without zones", async () => {
  const { heartLoad, weekStats } = await import("../public/logic/training.js");
  assert.equal(heartLoad({ zones: [600, 1200, 600, 0, 0] }), 10 + 40 + 30);
  assert.equal(heartLoad({ zones: [0, 0, 0, 0, 0] }), null);
  assert.equal(heartLoad({ secs: 1800 }), null);
  const wk = weekStats([{ id: "a", date: "2026-12-07", kind: "run", km: 5, secs: 2400, zones: [0, 2400, 0, 0, 0] }, { id: "b", date: "2026-12-08", kind: "run", km: 3, secs: 1200, load: 40 }], [], "2026-12-07", "2026-12-09");
  assert.equal(wk.hload, 80); assert.equal(wk.noZones, 1); assert.equal(wk.load, 40);
});
