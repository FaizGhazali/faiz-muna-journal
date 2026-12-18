import { test } from "node:test";
import assert from "node:assert/strict";
import { aiGoal, mealSummary, foodChoices, adviceSummary, cacheKey, checkAdvice, localAdvice, aiOffer, MIN_MEALS } from "../public/logic/bodyAI.js";

const today = "2026-12-18";
const item = (name, g, kcal, protein) => ({ name, g, kcal, protein, carb: 0, fat: 0 });
const meals = [
  ...[1, 2, 3, 4, 5].map((d) => ({ person: "p1", date: `2026-12-1${d}`, items: [item("Nasi lemak", 300, 640, 14), item("Teh tarik", 250, 120, 3)] })),
  { person: "p1", date: "2026-12-17", items: [item("Tofu", 100, 76, 8)] },
  { person: "p1", date: "2026-11-01", items: [item("Old cake", 100, 400, 4)] }, // too old
  { person: "p2", date: "2026-12-17", items: [item("Roti canai", 100, 300, 7)] }, // someone else
];
const foods = [{ name: "Tofu", kcal: 76, protein: 8 }, { name: "Ayam goreng", kcal: 260, protein: 30 }, { name: "Chicken breast", kcal: 165, protein: 31 }, { name: "Nasi putih", kcal: 130, protein: 2.7 }];

const make = (goal = "lower-fat") => adviceSummary({
  key: "visceral", label: "Visceral fat", value: 14, suffix: "", range: [null, 9], band: "over", trend: [12, 13, 14],
  goal, minutes: 90, strengthDays: 0, logged: mealSummary(meals, "p1", today), choices: foodChoices(foods, [{ name: "Ayam bakar set" }]),
});

test("goal follows the measurement, its band and its trend", () => {
  assert.equal(aiGoal("visceral", "over"), "lower-fat");
  assert.equal(aiGoal("fatPct", null, true), "lower-fat");
  assert.equal(aiGoal("fatPct", "normal", true), "keep");
  assert.equal(aiGoal("skeletalKg", "under"), "build-muscle");
  assert.equal(aiGoal("skeletalKg", "normal", false, true), "build-muscle");
  assert.equal(aiGoal("proteinPct", "under"), "protein");
  assert.equal(aiGoal("boneKg", "under"), "bone");
  assert.equal(aiGoal("waterPct", "normal"), "hydrate");
  assert.equal(aiGoal("bmr"), "balance");
  assert.equal(aiGoal("fat-trunk", "over"), "lower-fat");
  assert.equal(aiGoal("muscle-la", "normal"), "keep");
  assert.equal(aiGoal("skeletalKg", "normal"), "keep");
});

test("meal summary: own meals in the last 14 days, most often first", () => {
  const s = mealSummary(meals, "p1", today);
  assert.equal(s.meals, 6);
  assert.equal(s.days, 6);
  assert.deepEqual(s.foods.map((f) => f.name), ["Nasi lemak", "Teh tarik", "Tofu"]);
  assert.deepEqual(s.foods[0], { name: "Nasi lemak", times: 5, g: 300, kcal: 640, protein: 14, kcalTotal: 3200 });
});

test("food choices: deduped, highest protein first, sets after", () => {
  const c = foodChoices([...foods, { name: "tofu", kcal: 1, protein: 1 }], [{ name: "Ayam bakar set" }]);
  assert.deepEqual(c.map((f) => f.name), ["Chicken breast", "Ayam goreng", "Tofu", "Nasi putih", "Ayam bakar set"]);
});

test("summary carries no name and the key is stable", () => {
  const s = make();
  assert.ok(!JSON.stringify(s).includes("p1"));
  assert.equal(cacheKey(s), cacheKey(make()));
  assert.notEqual(cacheKey(s), cacheKey(make("protein")));
});

test("check keeps only grounded foods and drops banned words", () => {
  const s = make();
  const out = checkAdvice({
    eatLess: [
      { food: "teh tarik", why: "9 cups", swap: "Teh O kosong" },
      { food: "Pizza", why: "never logged" },
      { food: "Nasi lemak", why: "Try a protein powder instead", swap: "x" },
    ],
    eatMore: [{ food: "Chicken breast", why: "Lean" }, { food: "Whey", why: "no" }, { food: "Tofu", why: "You buy it" }],
    action: "Swap 3 teh tarik", why: "Visceral 14 over 9",
  }, s);
  assert.deepEqual(out.eatLess, [{ food: "Teh tarik", why: "9 cups", swap: "Teh O kosong" }]);
  assert.deepEqual(out.eatMore.map((f) => f.food), ["Chicken breast", "Tofu"]);
  assert.equal(out.action, "Swap 3 teh tarik");
  assert.equal(checkAdvice({ eatLess: [], eatMore: [{ food: "Whey", why: "x" }], action: "", why: "" }, s), null);
  assert.equal(checkAdvice({ action: "Lose 5 kg", why: "", eatLess: [], eatMore: [{ food: "Eggs", why: "ok" }] }, s).action, "");
});

test("muscle goals never list foods to cut", () => {
  const out = checkAdvice({ eatLess: [{ food: "Nasi lemak", why: "x" }], eatMore: [{ food: "Eggs", why: "Protein" }], action: "a", why: "b" }, make("build-muscle"));
  assert.deepEqual(out.eatLess, []);
});

test("local advice: high-kcal low-protein logged foods out, lean list foods in", () => {
  const out = localAdvice(make());
  assert.equal(out.eatLess[0].food, "Nasi lemak");
  assert.ok(!out.eatLess.some((f) => f.food === "Teh tarik")); // under 150 kcal a serving
  assert.equal(out.eatMore[0].food, "Chicken breast");
  assert.ok(!out.eatMore.some((f) => f.food === "Ayam goreng")); // fried is never "lean"
  assert.match(out.action, /^Have Nasi lemak 2 fewer times/);
  assert.deepEqual(localAdvice(make("protein")).eatLess, []);
});

test("offer: needs a goal, a clean reading, no pregnancy and a few meals", () => {
  const s = make();
  assert.equal(aiOffer("lower-fat", s, { pregnancy: "no" }, 0).ok, true);
  assert.equal(aiOffer(null, s, { pregnancy: "no" }, 0).ok, false);
  assert.equal(aiOffer("lower-fat", s, { pregnancy: "no" }, 2).ok, false);
  assert.equal(aiOffer("lower-fat", s, { pregnancy: "yes" }, 0).ok, false);
  const few = { ...s, logged: { ...s.logged, meals: MIN_MEALS - 1 } };
  assert.match(aiOffer("lower-fat", few, { pregnancy: "no" }, 0).why, /Log a few meals/);
});

test("score and body age aim at the readings outside the scale's range", async () => {
  const { outOfRange } = await import("../public/logic/bodyAI.js");
  const { rangeWord, BODY_FIELDS } = await import("../public/logic/body.js");
  assert.equal(aiGoal("score", null), "balance");
  assert.equal(aiGoal("metaAge", null), "balance");
  const body = { fatPct: 26, skeletalKg: 30, waterPct: 55, ranges: { fatPct: [10, 20], skeletalKg: [32, 40], waterPct: [50, 65] } };
  const off = outOfRange(body, BODY_FIELDS, rangeWord);
  assert.deepEqual(off.map((o) => [o.key, o.band]), [["fatPct", "over"], ["skeletalKg", "under"]]);
  const withFat = localAdvice({ ...make("balance"), outOfRange: off });
  assert.equal(withFat.eatLess[0].food, "Nasi lemak");
  assert.match(withFat.why, /Body fat high/);
  const lowMuscleOnly = localAdvice({ ...make("balance"), outOfRange: off.filter((o) => o.key !== "fatPct") });
  assert.deepEqual(lowMuscleOnly.eatLess, []);
  const kept = checkAdvice({ eatLess: [{ food: "Teh tarik", why: "often" }], eatMore: [{ food: "Eggs", why: "protein" }], action: "a", why: "b" }, make("balance"));
  assert.equal(kept.eatLess.length, 1);
});

test("hydrate cuts sweet drinks, bone adds calcium, keep cuts nothing", () => {
  const h = localAdvice(make("hydrate"));
  assert.deepEqual(h.eatLess.map((f) => [f.food, f.swap]), [["Teh tarik", "Water"]]);
  assert.match(h.action, /^Swap 2 Teh tarik for water\.$/);
  const b = localAdvice(make("bone"));
  assert.equal(b.eatMore[0].food, "Tofu");
  assert.deepEqual(b.eatLess, []);
  const k = localAdvice(make("keep"));
  assert.deepEqual(k.eatLess, []);
  assert.match(k.action, /^Keep your usual meals/);
  assert.deepEqual(checkAdvice({ eatLess: [{ food: "Teh tarik", why: "x" }], eatMore: [{ food: "Milk", why: "calcium" }], action: "", why: "" }, make("bone")).eatLess, []);
});

test("water-rich match is by whole word (goreng is not oren)", () => {
  const s = make("hydrate");
  const out = localAdvice({ ...s, logged: { ...s.logged, foods: [...s.logged.foods, { name: "Ayam goreng", times: 3, g: 100, kcal: 260, protein: 24, kcalTotal: 780 }] } });
  assert.ok(!out.eatMore.some((f) => f.food === "Ayam goreng"));
});
