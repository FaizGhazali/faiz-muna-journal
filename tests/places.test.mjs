import { test } from "node:test";
import assert from "node:assert/strict";
import { placeName } from "../public/logic/places.js";

test("pages are named by their address", () => {
  assert.equal(placeName("#baseline"), "Baseline");
  assert.equal(placeName("#grow"), "Today");
  assert.equal(placeName("#calendar/2026-12-16"), "Calendar");
  assert.equal(placeName("#train/s/abc"), "Running");
  assert.equal(placeName("#mealsets"), "Meal sets");
  assert.equal(placeName("#meals"), "Meals");
  assert.equal(placeName("#diary/read/x"), "Dearly");
  assert.equal(placeName("#ledger/fuel"), "Ledger");
});

test("an empty address is the dashboard, an unknown one is said plainly", () => {
  assert.equal(placeName(""), "Dashboard");
  assert.equal(placeName("#"), "Dashboard");
  assert.equal(placeName("#nowhere"), "where you were");
});
