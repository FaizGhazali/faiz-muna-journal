import { test } from "node:test";
import assert from "node:assert/strict";
import { placeName } from "../public/logic/places.js";

test("pages are named by their address", () => {
  assert.equal(placeName("#baseline"), "Baseline");
  assert.equal(placeName("#grow"), "Grow · My day"); // the app-wide Today (#today) is "Today" (decision 02); Grow's is "My day" (21 Dec 2026)
  assert.equal(placeName("#calendar/2026-12-16"), "Calendar");
  assert.equal(placeName("#train/s/abc"), "Running");
  assert.equal(placeName("#mealsets"), "Foods & sets");
  assert.equal(placeName("#meals"), "Meals");
  assert.equal(placeName("#meals/paste"), "Meals");
  assert.equal(placeName("#meals/insights"), "Meals · Insights");
  assert.equal(placeName("#meals/pregnancy"), "Pregnancy menu");
  assert.equal(placeName("#meals/xyz"), "Meals"); // unknown sub-page: its journal's page, as before
  assert.equal(placeName("#diary/read/x"), "Dearly");
  assert.equal(placeName("#ledger/fuel"), "Ledger");
});

test("an empty address is the dashboard, an unknown one is said plainly", () => {
  assert.equal(placeName(""), "your journal"); // no "Dashboard" tab any more (21 Dec 2026)
  assert.equal(placeName("#"), "your journal");
  assert.equal(placeName("#nowhere"), "where you were");
});

test("pages belong to their journal", async () => {
  const { areaOf } = await import("../public/logic/places.js");
  assert.equal(areaOf("#baseline"), "grow");
  assert.equal(areaOf("#train/s/x"), "grow");
  assert.equal(areaOf("#health"), areaOf("#grow"));
  assert.equal(areaOf("#mealsets"), areaOf("#meals"));
  for (const h of ["#meals", "#mealsets", "#meals/insights", "#meals/pregnancy", "#meals/paste"]) assert.equal(areaOf(h), "meals", h);
  assert.equal(areaOf("#mood"), "diary");
  assert.notEqual(areaOf("#baseline"), areaOf("#meals"));
  assert.equal(areaOf("#stocky/add"), "stocky");
  assert.equal(areaOf(""), "");
  assert.equal(areaOf("#guide"), "#guide");
});
