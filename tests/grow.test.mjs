import { test } from "node:test";
import assert from "node:assert/strict";
import { viewOf, growTab, GROW_TABS, weightTrend, trendScale, changeText, cleanFocus, FOCUS_MAX, entryBody, minutesThisWeek, greeting } from "../public/logic/grow.js";
import { scoreOf, pickNext, describe } from "../public/logic/suggest.js";

test("routes: old links land on the right Grow page", () => {
  assert.equal(viewOf("", "grow"), "grow"); // the wheel's Grow (saved id "weight") opens Today
  assert.equal(viewOf("#", "meals"), "meals");
  assert.equal(viewOf("#grow", "meals"), "grow");
  assert.equal(viewOf("#health", "meals"), "home");
  assert.equal(viewOf("#fitness/p1", "meals"), "fitness");
  for (const h of ["#train", "#train/weeks", "#train/s/abc-1", "#train/log", "#train/import"]) assert.equal(viewOf(h, "meals"), "train");
  assert.equal(viewOf("#habits", "meals"), "hbview");
  assert.equal(viewOf("#activities", "meals"), "activities");
  assert.equal(viewOf("#pursuits", "meals"), "activities");
  assert.equal(viewOf("#crochet", "meals"), "crochet");
  assert.equal(viewOf("#crochet/loreng-soldier", "meals"), "crochet");
  assert.equal(viewOf("#mood", "grow"), "mood");
  assert.equal(viewOf("#diary/read/x1", "grow"), "diary");
  assert.equal(viewOf("#ledger/spend/fun", "grow"), "ledger");
  assert.equal(viewOf("#meals/pregnancy", "grow"), "meals");
  assert.equal(viewOf("#baseline", "meals"), "baseline"); // Health's Baseline page
  assert.equal(viewOf("#baseline/x", "meals"), "meals"); // exact only
  // Meals' local views (22 Dec 2026): Daily log, Foods & sets, Insights, the menu and the paste sheet are all "meals"
  for (const h of ["#meals", "#meals/insights", "#meals/pregnancy", "#meals/paste"]) assert.equal(viewOf(h, "grow"), "meals", h);
  assert.equal(viewOf("#mealsets", "grow"), "mealsets");
  assert.equal(viewOf("#meals/xyz", "grow"), "grow"); // unknown sub-pages keep their old fall-through (the given home view)
});

test("tabs: four, in order, and each page lights the right one", () => {
  assert.deepEqual(GROW_TABS.map((t) => t.label), ["My day", "Health", "Habits", "Pursuits"]);
  assert.equal(growTab("grow"), "today");
  assert.equal(growTab("home"), "health");
  assert.equal(growTab("train"), "health");
  assert.equal(growTab("fitness"), "health");
  assert.equal(growTab("baseline"), "health");
  assert.equal(growTab("hbview"), "habits");
  assert.equal(growTab("activities"), "pursuits");
  assert.equal(growTab("crochet"), "pursuits");
  for (const v of ["meals", "diary", "stocky", "ledger", "mood", "mealsets", "guide"]) assert.equal(growTab(v), null);
});

const E = (date, weight, extra = {}) => ({ person: "p1", date, weight, ...extra });
test("weightTrend: latest weigh-in, the period's points and the change", () => {
  const es = [E("2026-11-01", 80), E("2026-12-01", 79.4), E("2026-12-10", 78.9), E("2026-12-14", 78.6), { person: "p2", date: "2026-12-14", weight: 60 }, { person: "p1", date: "2026-12-13", note: "no weight" }];
  const w7 = weightTrend(es, "p1", 7, "2026-12-15");
  assert.deepEqual(w7.points.map((p) => p.date), ["2026-12-10", "2026-12-14"]);
  assert.equal(w7.change, -0.3);
  assert.equal(w7.latest.weight, 78.6);
  assert.equal(w7.ago, 1);
  const w30 = weightTrend(es, "p1", 30, "2026-12-15");
  assert.equal(w30.change, -0.8);
  const w90 = weightTrend(es, "p1", 90, "2026-12-15");
  assert.equal(w90.points.length, 4);
  assert.equal(weightTrend(es, "p1", 7, "2026-12-11").change, null); // one weigh-in: no change worked out
  assert.equal(weightTrend([], "p1", 30, "2026-12-15").latest, null); // no data
});

test("changeText reads plainly", () => {
  assert.equal(changeText(-0.8, 30), "−0.8 kg in 30 days");
  assert.equal(changeText(1.2, 7), "+1.2 kg in 7 days");
  assert.equal(changeText(0, 90), "No change in 90 days");
  assert.equal(changeText(null, 7), "");
});

test("focus line: one short line, blank allowed", () => {
  assert.equal(cleanFocus("  I'm   becoming\na runner. "), "I'm becoming a runner.");
  assert.equal(cleanFocus(""), "");
  assert.equal(cleanFocus(null), "");
  assert.equal(cleanFocus("x".repeat(200)).length, FOCUS_MAX);
});

test("greeting follows the time of day", () => {
  assert.equal(greeting(7), "Good morning");
  assert.equal(greeting(13), "Good afternoon");
  assert.equal(greeting(21), "Good evening");
});

test("entryBody: a weight and a note on a day with a mood keep every field", () => {
  const was = { id: "p1_2026-12-15", person: "p1", date: "2026-12-15", mood: 4, moodAt: 111, created: 100, updated: 100 };
  const a = entryBody({ person: "p1", date: "2026-12-15", was, typed: { weight: 78.4 }, now: 200 });
  assert.deepEqual(a, { person: "p1", date: "2026-12-15", mood: 4, moodAt: 111, weight: 78.4, created: 100, updated: 200 });
  const b = entryBody({ person: "p1", date: "2026-12-15", was: { ...a, id: "p1_2026-12-15" }, typed: { note: "Slept well" }, now: 300 });
  assert.equal(b.weight, 78.4); // saving only a note keeps the weight
  assert.equal(b.mood, 4);
  assert.equal(b.moodAt, 111);
  assert.equal(b.note, "Slept well");
  assert.equal(b.created, 100);
  assert.equal("id" in b, false);
});

test("entryBody: editing clears a box left empty, but never the mood", () => {
  const was = { person: "p1", date: "2026-12-15", weight: 78, note: "old", mood: 2 };
  const b = entryBody({ person: "p1", date: "2026-12-15", was, typed: { weight: 77.8 }, editing: true, now: 5 });
  assert.equal(b.note, undefined);
  assert.equal(b.weight, 77.8);
  assert.equal(b.mood, 2);
});

test("entryBody: nothing typed on a new day is refused; legacy minutes and runs carry over", () => {
  assert.equal(entryBody({ person: "p1", date: "2026-12-15", was: { mood: 3 }, typed: {}, now: 1 }), null);
  const legacy = entryBody({ person: "p1", date: "2026-12-01", was: { person: "p1", date: "2026-12-01", minutes: 30 }, typed: { note: "walk" }, now: 1 });
  assert.equal(legacy.minutes, 30);
  const run = { km: 3, secs: 1800 };
  const withRun = entryBody({ person: "p1", date: "2026-12-02", was: { run, minutes: 30 }, typed: { weight: 70 }, now: 1 });
  assert.deepEqual(withRun.run, run);
  assert.equal(withRun.minutes, 30);
});

test("minutesThisWeek counts Monday to today", () => {
  const es = [{ person: "p1", date: "2026-12-13", minutes: 40 }, { person: "p1", date: "2026-12-14", minutes: 30 }, { person: "p1", date: "2026-12-15", minutes: 20 }, { person: "p2", date: "2026-12-15", minutes: 99 }];
  assert.equal(minutesThisWeek(es, "p1", "2026-12-15"), 50); // 15 Dec 2026 is a Tuesday: Sunday the 13th is last week
});

const ctx = { today: "2026-12-15", hour: 9, logs: {}, recent: [], all: [] };
test("next move: today's planned run leads, an overdue task still comes first", () => {
  const run = { id: "run:s1", type: "run", status: "active", title: "Easy run", created: "2026-12-15" };
  const skill = { id: "a", type: "skill", status: "active", title: "Guitar", created: "2026-12-01" };
  assert.equal(pickNext([skill, run], ctx).a.id, "run:s1");
  assert.equal(scoreOf(run, ctx).why, "Planned for today");
  const late = { id: "t", type: "task", status: "active", title: "Renew road tax", due: "2026-12-10", created: "2026-12-01" };
  assert.equal(pickNext([run, late], ctx).a.id, "t");
  assert.equal(pickNext([run, skill], { ...ctx, skip: new Set(["run:s1"]) }).a.id, "a"); // "Suggest another" moves on
});

test("next move: a resting crochet design rises slowly, like a skill", () => {
  const fresh = { id: "craft:x", type: "craft", status: "active", title: "Doll", lastDone: "2026-12-15", created: "2026-12-15" };
  const rested = { ...fresh, lastDone: "2026-12-01" };
  assert.ok(scoreOf(rested, ctx).score > scoreOf(fresh, ctx).score - 10);
  assert.match(scoreOf(rested, ctx).why, /Resting for 14 days|usually/);
  assert.ok(describe({ type: "craft" }).detail);
  assert.ok(describe({ type: "run" }).detail);
});

test("Not now for today: an item snoozed through today is hidden today, back tomorrow", () => {
  const a = { id: "a", type: "task", status: "active", title: "Call", created: "2026-12-01", snoozed: "2026-12-15" };
  assert.equal(scoreOf(a, ctx), null);
  assert.ok(scoreOf(a, { ...ctx, today: "2026-12-16" }));
});

test("trendScale: whole-kg lines, never squashed to a small wobble", () => {
  assert.deepEqual(trendScale([81, 81.1, 81.5, 80.8, 80.2]), { lo: 79, hi: 83, ticks: [79, 80, 81, 82, 83].filter((_, i, a) => i % 2 === 0 || i === a.length - 1) });
  const flat = trendScale([70, 70]); assert.ok(flat.hi - flat.lo >= 2); // one weight all period still gets a scale
  const big = trendScale([60, 75]); assert.equal(big.ticks.every((t) => t % 2 === 0), true); // every 2 kg past 6 kg
  assert.ok(big.lo <= 60 && big.hi >= 75);
});

test("every home-screen shortcut opens a real page, not the saved home (22 Dec 2026: #next fell through)", async () => {
  const { readFile } = await import("node:fs/promises");
  const m = JSON.parse(await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
  const OVER_LAST_PAGE = new Set(["#idea"]); // opens the brain-dump sheet over whatever page was last open, by design
  for (const s of m.shortcuts) {
    const hash = new URL(s.url, "https://x").hash;
    if (OVER_LAST_PAGE.has(hash)) continue;
    assert.notEqual(viewOf(hash, "__home__"), "__home__", `${s.name} (${hash}) has no page`);
  }
  assert.equal(viewOf("#next", "meals"), "grow");
});
