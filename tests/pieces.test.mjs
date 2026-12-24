import test from "node:test";
import assert from "node:assert/strict";
import { namedPortion, splitCount, pieceFrom, pieceOf, countOf, gramsOf, snapToPieces, countText, guessPiece, readPiece, singular, plural } from "../public/logic/pieces.js";
import { parseMeals, presetsFrom } from "../public/logic/mealcsv.js";
import { plateOf, rowFor } from "../public/logic/meals.js";
import { readFoodDraft } from "../public/logic/mealslib.js";

const header = "date,time,meal_type,food_name,weight_g,calories_kcal,carbs_g,protein_g,fat_g";

test("a count at the end of a name is read off it", () => {
  assert.deepEqual(splitCount("Dark Chocolate 99% (3 small bars)"), { name: "Dark Chocolate 99%", n: 3, one: "small bar", many: "small bars" });
  assert.deepEqual(splitCount("Ayam Goreng McD (2 pieces)"), { name: "Ayam Goreng McD", n: 2, one: "piece", many: "pieces" });
  assert.deepEqual(splitCount("Roti canai (1 keping)"), { name: "Roti canai", n: 1, one: "keping", many: "keping" });
  assert.deepEqual(splitCount("Kuih (3 biji)"), { name: "Kuih", n: 3, one: "biji", many: "biji" });
  assert.deepEqual(splitCount("Teh tarik x2"), { name: "Teh tarik", n: 2, one: "piece", many: "pieces" });
  assert.deepEqual(splitCount("Egg (x2)"), { name: "Egg", n: 2, one: "piece", many: "pieces" });
  assert.deepEqual(splitCount("Coke (1 can, 320 ml)"), { name: "Coke", n: 1, one: "can", many: "cans" });
  assert.deepEqual(splitCount("Bread (2 slices)"), { name: "Bread", n: 2, one: "slice", many: "slices" });
  assert.equal(splitCount("Pizza (½ slice)").n, 0.5);
});

test("names without a count, or with a weight, are left alone", () => {
  for (const s of ["7 Up", "Nasi lemak (ayam)", "Milo (250 ml)", "Rice (150 g)", "Chicken breast", "Sardine (2 kg)", "Burger (200 kcal)", "Bites (99 x 2 y)", ""])
    assert.equal(splitCount(s).n, undefined, s);
  assert.equal(splitCount("Snack (500 pieces)").n, undefined); // past COUNT_MAX
});

test("singular and plural", () => {
  assert.equal(singular("berries"), "berry");
  assert.equal(singular("glasses"), "glass");
  assert.equal(plural("berry"), "berries");
  assert.equal(plural("glass"), "glasses");
  assert.equal(plural("ketul"), "ketul");
});

test("pieces and grams", () => {
  const p = pieceFrom(30, 3, "small bar", "small bars");
  assert.deepEqual(p, { g: 10, one: "small bar", many: "small bars" });
  assert.equal(countOf(25, p), 2.5);
  assert.equal(gramsOf(4, p), 40);
  assert.equal(snapToPieces(28, p), 30);
  assert.equal(snapToPieces(2, p), 10); // never under one piece
  assert.equal(countText(1, p), "1 small bar");
  assert.equal(countText(3, p), "3 small bars");
  assert.equal(pieceFrom(3, 50), null); // under 1 g a piece
  assert.equal(pieceOf({ piece: { g: 0 } }), null);
});

test("the CSV import keeps the food's name without the count and saves its piece", () => {
  const rows = parseMeals(`${header}\n2026-12-20,13:00,lunch,Dark Chocolate 99% (3 small bars),30,165,2.4,3,15.3`, "p1", "2026-12-21");
  const it = rows[0].body.items[0];
  assert.equal(it.name, "Dark Chocolate 99%");
  assert.deepEqual(it.count, { n: 3, one: "small bar", many: "small bars" });
  let n = 0;
  const plan = presetsFrom(rows, [], [], () => "id" + n++);
  assert.deepEqual(plan.foods[0].body.piece, { g: 10, one: "small bar", many: "small bars" });
  assert.equal(plan.foods[0].body.name, "Dark Chocolate 99%");
  assert.equal(plan.sets[0].body.name, "Dark Chocolate 99%");
  // 2 bars another day is the same food and the same set.
  const later = parseMeals(`${header}\n2026-12-21,13:00,lunch,Dark Chocolate 99% (2 small bars),20,110,1.6,2,10.2`, "p1", "2026-12-21");
  const lib = plan.foods.map(f => ({ id: f.id, ...f.body })), sets = plan.sets.map(s => ({ id: s.id, ...s.body }));
  const again = presetsFrom(later, lib, sets, () => "new");
  assert.equal(again.foods.length, 0);
  assert.equal(again.sets.length, 0);
  assert.equal(again.foodOf.get("dark chocolate 99%"), plan.foods[0].id);
});

test("a food saved with a count in its name before is reused by the name without it", () => {
  const old = { id: "f1", name: "Dark Chocolate 99% (3 small bars)", kcal: 550, carb: 8, protein: 10, fat: 51, csvName: "Dark Chocolate 99% (3 small bars)" };
  const rows = parseMeals(`${header}\n2026-12-21,13:00,lunch,Dark Chocolate 99% (2 small bars),20,110,1.6,2,10.2`, "p1", "2026-12-21");
  const plan = presetsFrom(rows, [old], [], () => "new");
  assert.equal(plan.foods.length, 0);
  assert.equal(plan.foodOf.get("dark chocolate 99%"), "f1");
});

test("an old food logged as a count can offer its piece", () => {
  const f = { id: "f1", name: "Dark Chocolate 99% (3 small bars)", kcal: 550 };
  const meals = [
    { date: "2026-12-10", items: [{ food: "f1", name: "Dark Chocolate 99% (3 small bars)", g: 30 }] },
    { date: "2026-12-12", items: [{ food: "f1", name: "Dark Chocolate 99%", g: 24, count: { n: 2, one: "bar", many: "bars" } }] },
  ];
  assert.deepEqual(guessPiece(f, meals), { g: 12, one: "bar", many: "bars" }); // the latest one
  assert.equal(guessPiece({ ...f, piece: { g: 10, one: "bar", many: "bars" } }, meals), null);
  assert.equal(guessPiece({ id: "f2" }, meals), null);
});

test("the plate starts a piece food on whole pieces", () => {
  const food = { id: "f1", name: "Choc", kcal: 550, carb: 8, protein: 10, fat: 51, piece: { g: 10, one: "bar", many: "bars" } };
  assert.equal(rowFor(food, [], "p1").g, 10);
  const meals = [{ person: "p1", date: "2026-12-01", items: [{ food: "f1", g: 28 }] }];
  assert.equal(rowFor(food, meals, "p1").g, 30);
  assert.equal(plateOf({ items: [{ food: "f1", g: 24 }] }, [food], [], "p1")[0].g, 20);
});

test("Foods & sets saves the piece or leaves it out", () => {
  const d = { name: "Choc", kcal: "550", carb: "8", protein: "10", fat: "51", pieceG: "10", pieceName: "small bars" };
  assert.deepEqual(readFoodDraft(d, [], "x").fields.piece, { g: 10, one: "small bar", many: "small bars" });
  assert.equal(readFoodDraft({ ...d, pieceG: "" }, [], "x").fields.piece, undefined);
  assert.ok(readFoodDraft({ ...d, pieceG: "0" }, [], "x").error);
  assert.deepEqual(readPiece("5", ""), { piece: { g: 5, one: "piece", many: "pieces" } });
});

test("multipliers use the named unit and respect explicit piece settings", () => {
  const packet = namedPortion({ name: "Indomie Mi Goreng (1 packet)" }, 85);
  const meat = namedPortion({ name: "Shabu Mutton (80g)" }, 160);
  assert.equal(gramsOf(2, packet), 170);
  assert.equal(gramsOf(2, meat), 160);
  assert.equal(gramsOf(0.5, meat), 40);
  assert.equal(gramsOf(2, namedPortion({ name: "Chocolate (3 small bars)" }, 30)), 20);
  assert.equal(namedPortion({ name: "Fresh milk (150ml)" }), null);
  assert.equal(namedPortion({ name: "Fresh milk (150ml)" }, 155).g, 155);
  assert.equal(namedPortion({ name: "Nasi" }, 85), null);
  assert.equal(namedPortion({ name: "Noodles (1 packet)" }), null);
  assert.equal(namedPortion({ name: "Noodles (1 packet)", piece: { g: 90, one: "packet" } }, 85), null);
});

test("ikat works as a count with or without parentheses and stays ikat in the plural", () => {
  for (const name of ["Kangkung (1 ikat)", "Kangkung 1 ikat", "Bayam (2 ikat)"]) {
    const unit = namedPortion({ name }, name.includes("2") ? 300 : 150);
    assert.equal(countText(1, unit), "1 ikat");
    assert.equal(countText(3, unit), "3 ikat");
    assert.equal(gramsOf(3, unit), 450);
  }
});
