import test from "node:test";
import assert from "node:assert/strict";
import { maskText } from "../public/core/privacy.js";
import { rm } from "../public/logic/ledger.js";

test("every way Ledger writes an amount is covered, whatever its size", () => {
  for (const sen of [0, 5, 880, 231492, 123456789, -5805]) {
    for (const whole of [false, true]) assert.doesNotMatch(maskText(rm(sen, { whole })), /\d/);
  }
  assert.equal(maskText("RM12k"), "RM••••");
  assert.equal(maskText("RM 1,250.50 left"), "RM•••• left");
  assert.equal(maskText(rm(5)), maskText(rm(123456789)), "the length gives nothing away");
});
test("the words around it stay: dates, names, counts, card digits, percentages", () => {
  assert.equal(maskText("RM20.50 of RM50 cap · due 10 Jan · ··1234 · 8%"), "RM•••• of RM•••• cap · due 10 Jan · ··1234 · 8%");
  assert.equal(maskText("ALARM123 and RMs"), "ALARM123 and RMs");
  assert.equal(maskText("Paid"), "Paid");
});
test("bare amounts are covered only where the page says they're money", () => {
  assert.equal(maskText("1,240"), "1,240");
  assert.equal(maskText("1,240", true), "••••");
  assert.equal(maskText("−2,314.92", true), "−••••");
});
test("masking twice changes nothing", () => {
  const once = maskText("RM5 and 6", true);
  assert.equal(maskText(once, true), once);
});

// ---------- which kinds stay visible ----------
import { KINDS, PLACES, cleanShown, isShown } from "../public/logic/amounts.js";

test("nothing chosen, or a choice that can't be read, keeps every amount covered", () => {
  for (const bad of [null, undefined, "due", { due: true }, ["nope"]]) assert.deepEqual(cleanShown(bad), []);
  assert.deepEqual(cleanShown(["due", "due", "x", "cash"]), ["due", "cash"]);
  for (const k of KINDS) assert.equal(isShown(k.id, []), false);
});
test("showing one kind leaves the others covered; mixed places need every kind they give away", () => {
  assert.equal(isShown("cashback", ["cashback"]), true);
  assert.equal(isShown("total", ["cashback"]), false);
  assert.equal(isShown("total cashback", ["cashback"]), false);
  assert.equal(isShown("total cashback", ["cashback", "total"]), true);
  assert.equal(isShown("", ["due"]), false, "an amount with no place is Everything else");
  assert.equal(isShown("", ["other"]), true);
});
test("every place names real kinds", () => {
  const ids = KINDS.map((k) => k.id);
  for (const [sel, kinds] of PLACES) for (const k of kinds.split(" ")) assert.ok(ids.includes(k), `${sel}: ${k}`);
});
