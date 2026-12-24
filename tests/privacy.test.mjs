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
