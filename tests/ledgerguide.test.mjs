// "Start using Ledger" (public/logic/ledgerguide.js): lessons and completion from real records. G01 from TESTS.md.
import test from "node:test";
import assert from "node:assert/strict";
import { LESSONS, checklist, lessonState, withLesson, restarted, pausedNow, showStart, recordsShow, GUIDE_WORDS } from "../public/logic/ledgerguide.js";

test("nine lessons, four needed to start, in the order of the guide", () => {
  assert.equal(LESSONS.length, 9);
  assert.deepEqual(LESSONS.filter((l) => !l.optional).map((l) => l.id), ["money", "owe", "spend", "day"]);
  for (const w of ["akaun", "baki", "pindahan", "belanja", "hutang", "penyata"]) assert.ok(GUIDE_WORDS.includes(w));
});

test("G01: a first-time user starts with one balance; nothing is done until the records show it", () => {
  const c = checklist({}, {});
  assert.equal(c.next.id, "money"); assert.equal(c.finished, 0); assert.equal(c.started, false);
  assert.equal(showStart({}, {}), true);
  // A tap on Next alone can't mark a real step done.
  assert.equal(lessonState("day", {}, { lessons: { day: { state: "done" } } }), "todo");
  assert.equal(lessonState("day", { myPurchases: 1 }, {}), "done");
});

test("G01: a returning user with part of the setup, and a partner whose household is already set up", () => {
  const facts = { knownAccounts: 2, debts: 1, plan: true, income: 0, planIncome: true };
  const c = checklist(facts, {});
  assert.deepEqual(c.rows.filter((r) => r.state === "done").map((r) => r.id), ["money", "owe", "spend"]);
  assert.equal(c.next.id, "day");
  // The partner: the household records are the same, so they aren't asked to redo them.
  const partner = checklist({ ...facts, myPurchases: 3 }, {});
  assert.equal(partner.ready, true); assert.equal(showStart({ ...facts, myPurchases: 3 }, {}), false);
});

test("G01: practice, skip, pause, reload and restart keep the right state per person, and never touch records", () => {
  let p = withLesson({}, "move", "practised", 1);
  p = withLesson(p, "cards", "skipped", 2);
  p = withLesson(p, "money", "learned", 3);
  const saved = JSON.parse(JSON.stringify(p)); // a reload
  assert.equal(lessonState("move", {}, saved), "practised");
  assert.equal(lessonState("cards", {}, saved), "skipped");
  assert.equal(checklist({}, saved).next.id, "owe");
  assert.equal(checklist({}, pausedNow(saved, 4)).paused, true);
  const again = restarted(saved, 5);
  assert.deepEqual(again.lessons, {});
  assert.equal(lessonState("money", { knownAccounts: 1 }, again), "done", "what the records prove stays done after a restart");
  assert.equal(recordsShow("owe", { noDebts: true }), true, "\"I have no debts\" finishes lesson 2");
});

test("G01: when the account behind a lesson disappears, the lesson simply isn't done any more", () => {
  assert.equal(lessonState("money", { knownAccounts: 1 }, {}), "done");
  assert.equal(lessonState("money", { knownAccounts: 0 }, {}), "todo");
});
