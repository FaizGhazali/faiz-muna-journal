import test from "node:test";
import assert from "node:assert/strict";
import { readFoodDraft, readSetDraft, readMade } from "../public/logic/mealslib.js";

const sets = [{ id: "a", name: "Nasi ayam" }];
const draft = (more) => ({ name: "Oat", slots: [], rows: [{ food: "f", g: "40" }], made: "", ingredients: [], serves: "", price: "", ...more });

test("set: fields saved, empty rows and slots left out", () => {
  assert.deepEqual(readSetDraft(draft({ rows: [{ food: "f", g: "40" }, { food: "", g: 100 }] }), sets, "b").fields,
    { name: "Oat", items: [{ food: "f", g: 40 }] });
  assert.deepEqual(readSetDraft(draft({ slots: ["snack", "breakfast"] }), sets, "b").fields.slots, ["breakfast", "snack"]);
});

test("set: messages", () => {
  const err = (more, id = "b", dish) => readSetDraft(draft(more), sets, id, dish).error;
  assert.equal(err({ name: " " }), "Give the set a name.");
  assert.equal(err({ rows: [] }), "Pick at least one food.");
  assert.equal(err({ rows: [] }, "b", "dish1"), undefined);
  assert.equal(err({ rows: [{ food: "f", g: 0 }] }), "Grams go from 1 to 3000.");
  assert.equal(err({ name: "nasi AYAM" }), "There's already a set with that name.");
  assert.equal(err({ name: "nasi ayam" }, "a"), undefined);
});

test("food: duplicate names", () => {
  const foods = [{ id: "r", name: "Rice" }], d = { name: "rice", kcal: "130" };
  assert.equal(readFoodDraft(d, foods, "x").error, "That food is already in the list.");
  assert.equal(readFoodDraft(d, foods, "r").fields.name, "rice");
});

test("made: cooked and bought", () => {
  assert.deepEqual(readMade({ made: "cooked", ingredients: [{ item: "i", qty: "2" }, { item: "", qty: "" }], serves: "" }).made,
    { made: "cooked", ingredients: [{ item: "i", qty: 2 }], serves: 1 });
  assert.ok(readMade({ made: "cooked", ingredients: [{ item: "i", qty: "" }] }).error);
  assert.deepEqual(readMade({ made: "bought", price: "" }).made, { made: "bought" });
  assert.equal(readMade({ made: "bought", price: "8.505" }).made.price, 8.51);
  assert.ok(readMade({ made: "bought", price: "0" }).error);
});

test("readSetName trims, refuses blanks, long names and another set's name", async () => {
  const { readSetName } = await import("../public/logic/mealslib.js");
  const sets = [{ id: "a", name: "Bubur Nasi" }, { id: "b", name: "Mi Goreng" }];
  assert.deepEqual(readSetName("  Bubur   ayam ", sets, "a"), { name: "Bubur ayam" });
  assert.deepEqual(readSetName("bubur nasi", sets, "a"), { name: "bubur nasi" }); // its own name, different case
  assert.ok(readSetName("  ", sets, "a").error);
  assert.ok(readSetName("x".repeat(61), sets, "a").error);
  assert.equal(readSetName("mi goreng", sets, "a").error, "There's already a set with that name.");
});
