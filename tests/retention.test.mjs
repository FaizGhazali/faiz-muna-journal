import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanRetention, memoryState, checkIdentity, retentionPatch, keepRetention, visibleMemories, progress, plannedOn,
  milestones, newMilestone, chapters, chapterOf, anniversary, todayCard, cleanDismissed, LABEL_MAX,
} from "../public/logic/retention.js";

// Made-up history (handoff 06): a Tue / Thu / Sat walk started Fri 20 Nov 2026, logged five times, then two weeks away.
const T = "2026-12-17"; // a Thursday
const walk = { id: "walk", owner: "p1", type: "habit", status: "active", title: "Walk after lunch", days: [2, 4, 6], started: "2026-11-20" };
const read = { id: "read", owner: "p1", type: "habit", status: "active", title: "Read a chapter", started: "2026-11-20" };
const logs = () => ({
  "2026-11-21": { done: ["walk"] }, "2026-11-24": { done: ["walk"] }, "2026-11-26": { done: ["walk"] },
  "2026-11-28": { done: ["walk"] }, "2026-12-01": { done: ["walk"] }, [T]: { done: ["read"], skipped: [] },
});

test("06-04: two weeks away is 5 of 12; one tap today makes 6 of 12; rest instead makes 5 of 11", () => {
  const L = logs();
  let p = progress(walk, L, T, 28);
  assert.equal(p.from, "2026-11-20");
  assert.deepEqual([p.logged, p.planned], [5, 12]);
  assert.equal(p.today, "open");
  assert.deepEqual([progress(walk, L, T, 7).logged, progress(walk, L, T, 7).planned], [0, 3]);
  L[T] = { done: ["read", "walk"], skipped: [] }; // one walk today, the same write the habit tick makes
  p = progress(walk, L, T, 28);
  assert.deepEqual([p.logged, p.planned, p.today], [6, 12, "done"]);
  assert.deepEqual([progress(walk, L, T, 7).logged, progress(walk, L, T, 7).planned], [1, 3]);
  L[T] = { done: ["read"], skipped: ["walk"] }; // undo, then Rest today
  p = progress(walk, L, T, 28);
  assert.deepEqual([p.logged, p.planned, p.rest, p.today], [5, 11, 1, "rest"]);
  assert.deepEqual([progress(walk, L, T, 7).logged, progress(walk, L, T, 7).planned], [0, 2]);
  assert.deepEqual(L[T].done, ["read"], "the other habit's tick is kept");
});

test("06-04: off-plan logs are kept apart, future and paused days aren't planned", () => {
  const L = { "2026-12-14": { done: ["walk"] } }; // a Monday: not a walk day
  const p = progress(walk, L, T, 7);
  assert.equal(p.extra, 1);
  assert.equal(p.logged, 0);
  assert.equal(p.days.find((d) => d.date === "2026-12-14").state, "extra");
  assert.equal(progress({ ...walk, status: "paused" }, L, T, 28).planned, 0);
  assert.equal(plannedOn(walk, "2026-11-19"), false, "before it started");
  assert.equal(plannedOn({ ...walk, status: "done", doneOn: "2026-12-01" }, "2026-12-03"), false, "after it became part of you");
  assert.equal(progress({ ...walk, days: [] }, {}, T, 7).planned, 7, "no days listed = every day");
});

test("06-01: an identity needs a label and one of your own going habits", () => {
  assert.equal(checkIdentity("  ", walk, "p1").field, "label");
  assert.equal(checkIdentity("x".repeat(LABEL_MAX + 1), walk, "p1").field, "label");
  assert.equal(checkIdentity("Someone who walks", null, "p1").field, "habit");
  assert.equal(checkIdentity("Someone who walks", { ...walk, owner: "p2" }, "p1").field, "habit");
  assert.equal(checkIdentity("Someone who walks", { ...walk, status: "archived" }, "p1").field, "habit");
  assert.equal(checkIdentity("Someone who walks", { ...walk, type: "task" }, "p1").field, "habit");
  assert.equal(checkIdentity("Someone who walks", walk, null).field, "habit", "nobody signed in");
  assert.deepEqual(checkIdentity("  Someone\nwho   gets outdoors ", walk, "p1"), { identity: { label: "Someone who gets outdoors", habitId: "walk" } });
});

test("saved settings: missing, malformed and valid", () => {
  assert.deepEqual(cleanRetention(undefined), { identity: null, hiddenIds: [], reminders: false });
  assert.deepEqual(cleanRetention({ identity: { label: "", habitId: "walk" }, hiddenIds: "x", reminders: "yes" }), { identity: null, hiddenIds: [], reminders: false });
  assert.deepEqual(cleanRetention({ identity: { label: "<b>Me</b>", habitId: "walk" }, hiddenIds: ["a", "a", 3, "b c"], reminders: true }),
    { identity: { label: "<b>Me</b>", habitId: "walk" }, hiddenIds: ["a"], reminders: true });
  assert.equal(memoryState(undefined).known, false, "not loaded yet: fail closed");
  assert.equal(memoryState(null).known, true);
  assert.equal(memoryState({ retention: { hiddenIds: "a" } }).known, false, "malformed: fail closed");
  assert.equal(memoryState({ retention: [] }).known, false);
  assert.deepEqual([...memoryState({ retention: { hiddenIds: ["a"] } }).hidden], ["a"]);
});

test("06-02: a patch changes only what it says", () => {
  const cur = { identity: { label: "Walker", habitId: "walk" }, hiddenIds: ["a"], reminders: true };
  assert.deepEqual(retentionPatch(cur, { hide: "b" }), { identity: cur.identity, hiddenIds: ["a", "b"], reminders: true });
  assert.deepEqual(retentionPatch(cur, { hide: "a" }).hiddenIds, ["a"], "no duplicates");
  assert.deepEqual(retentionPatch(cur, { unhide: "a" }).hiddenIds, []);
  assert.deepEqual(retentionPatch(cur, { identity: { label: "Reader", habitId: "read" } }).identity, { label: "Reader", habitId: "read" });
  assert.equal(retentionPatch(cur, { identity: null }).identity, null);
  assert.equal(retentionPatch(cur, { reminders: false }).reminders, false);
  assert.equal(retentionPatch(null, { reminders: true }).reminders, true);
  const many = Array.from({ length: 900 }, (_, i) => `id${i}`);
  assert.equal(retentionPatch({ hiddenIds: many }, { hide: "x" }).hiddenIds.length, 901, "never trimmed to fit");
});

test("06-09: an older backup never removes hides or switches reminders on", () => {
  const now = { person: "p1", retention: { identity: { label: "Walker", habitId: "walk" }, hiddenIds: ["a"], reminders: false } };
  const old = { person: "p1", retention: { identity: { label: "Old", habitId: "read" }, hiddenIds: ["b", "bad id"], reminders: true } };
  const out = keepRetention(old, now);
  assert.deepEqual(out.retention, { identity: { label: "Walker", habitId: "walk" }, hiddenIds: ["a", "b"], reminders: false });
  assert.equal(keepRetention({ person: "p1", retention: { hiddenIds: ["b"], reminders: true } }, null).retention.reminders, false, "a restore never opts in");
  assert.deepEqual(keepRetention({ person: "p1" }, now).retention.hiddenIds, ["a"], "a backup without the field keeps today's hides");
  assert.deepEqual(keepRetention({ person: "p1" }, { person: "p1" }), { person: "p1" });
});

// Dearly, made up: one a year ago, March, two in November, one in December, one hidden, one deleted, one in the future.
const diary = [
  { id: "garden", person: "p1", date: "2025-12-17", title: "The little balcony garden", body: "Mint in the blue pot." },
  { id: "train", person: "p1", date: "2026-03-07", body: "Paddy fields." },
  { id: "tomato", person: "p1", date: "2026-11-09", body: "Split it over toast." },
  { id: "rain", person: "p1", date: "2026-11-23", body: "A flower stall." },
  { id: "slow", person: "p1", date: "2026-12-01", body: "Coffee by the window." },
  { id: "gone", person: "p1", date: "2026-12-02", body: "x", deleted: 1 },
  { id: "later", person: "p1", date: "2026-12-30", body: "not yet" },
  { id: "lina", person: "p2", date: "2026-11-10", body: "Hers" },
];
const states = (hidden = [], p2 = null) => (p) => (p === "p1" ? memoryState({ retention: { hiddenIds: hidden } }) : memoryState(p2));

test("06-06: chapters count visible live entries by month; the current year is partial", () => {
  const vis = visibleMemories(diary, states(), T).filter((e) => e.person === "p1");
  const ys = chapters(vis, T);
  assert.deepEqual(ys.map((y) => [y.year, y.partial]), [["2026", true], ["2025", false]]);
  assert.deepEqual(ys[0].months.map((m) => [m.month, m.count]), [["2026-03", 1], ["2026-11", 2], ["2026-12", 1]]);
  assert.deepEqual(chapterOf(vis, "2026-11", T).entries.map((e) => e.id), ["tomato", "rain"]);
  assert.equal(chapterOf(vis, "2026-05", T), null, "empty months aren't there");
});

test("06-08: a hidden entry leaves every lookback; unknown state holds back that writer's entries", () => {
  const vis = visibleMemories(diary, states(["garden", "tomato"]), T);
  assert.ok(!vis.some((e) => ["garden", "tomato", "later"].includes(e.id)));
  assert.equal(anniversary(vis.filter((e) => e.person === "p1"), T), null);
  assert.deepEqual(chapters(vis.filter((e) => e.person === "p1"), T)[0].months.find((m) => m.month === "2026-11").count, 1);
  assert.ok(vis.some((e) => e.id === "lina"), "the other person's entries follow their own (empty) list");
  assert.ok(!visibleMemories(diary, (p) => (p === "p1" ? memoryState(undefined) : memoryState(null)), T).some((e) => e.person === "p1"));
  assert.equal(anniversary(visibleMemories(diary, states(), T), T).id, "garden");
});

test("anniversary: 29 Feb shows on 28 Feb in an ordinary year, not in a leap year", () => {
  const leap = [{ id: "l", person: "p1", date: "2024-02-29", body: "x" }];
  assert.equal(anniversary(leap, "2026-02-28").id, "l");
  assert.equal(anniversary(leap, "2028-02-28"), null);
  assert.equal(anniversary(leap, "2028-02-29").id, "l");
});

test("06-10: the first walk and the best seven days; nothing from incomplete history", () => {
  const m = milestones(walk, logs(), T, true);
  assert.equal(m.first, "2026-11-21");
  assert.deepEqual(m.best, { from: "2026-11-20", to: "2026-11-26", count: 3 }, "the earliest of the tied windows");
  assert.equal(milestones(walk, logs(), T, false), null);
  const L = logs(); delete L["2026-11-21"];
  assert.equal(milestones(walk, L, T, true).first, "2026-11-24", "a removed log moves the first");
  assert.equal(milestones(walk, {}, T, true).best, null);
});

test("06-10: a new record must beat every earlier week; a tie isn't new", () => {
  const L = { "2026-12-11": { done: ["walk"] }, "2026-12-12": { done: ["walk"] }, "2026-12-15": { done: ["walk"] }, [T]: { done: ["walk"] } };
  assert.deepEqual(newMilestone(walk, { ...logs(), ...L }, T, true), { kind: "record", date: T, count: 4 });
  const tie = { "2026-12-12": { done: ["walk"] }, "2026-12-15": { done: ["walk"] }, [T]: { done: ["walk"] } };
  assert.equal(newMilestone(walk, { ...logs(), ...tie }, T, true), null);
  assert.deepEqual(newMilestone({ ...walk, started: T }, { [T]: { done: ["walk"] } }, T, true), { kind: "first", date: T });
  assert.equal(newMilestone(walk, logs(), T, false), null);
});

test("06-11: one Today card, off by default, dismissed for today only", () => {
  const memory = diary[0];
  assert.equal(todayCard({ reminders: false, self: "p1", today: T, memory }), null);
  const c = todayCard({ reminders: true, self: "p1", today: T, memory, milestone: { kind: "record" }, habit: walk });
  assert.equal(c.kind, "anniversary");
  const after = todayCard({ reminders: true, self: "p1", today: T, memory, milestone: { kind: "record" }, habit: walk, dismissed: { [c.key]: T } });
  assert.equal(after.kind, "record", "the next one, never a queue of missed ones");
  assert.deepEqual(cleanDismissed({ a: T, b: "2026-12-16" }, T), { a: T });
});
