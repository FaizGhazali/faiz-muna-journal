// Pure rules for the Foods & sets library (features/meals/mealslib.js): what a typed food or set saves, or what's wrong.
import { SLOTS, readFood } from "./meals.js";
import { SERVES_MAX } from "./stocky.js";
import { readPiece } from "./pieces.js";

const taken = (list, id, name) => list.some((x) => x.id !== id && String(x.name).toLowerCase() === name.toLowerCase());

// `id` = the doc being written (so its own name, or an earlier try of this save, never counts as a duplicate).
export function readFoodDraft(d, foods, id) {
  const { food, error } = readFood(d);
  if (error) return { error };
  if (taken(foods, id, food.name)) return { error: "That food is already in the list." };
  // The editor saves the whole doc, so no piece = the field left out (a food stops counting in pieces).
  const p = readPiece(d.pieceG, d.pieceName);
  if (p.error) return { error: p.error };
  return { fields: p.piece ? { ...food, piece: p.piece } : food };
}

// The "Made" part of the set form as fields to save: {} when not picked.
export function readMade({ made, price, ingredients: rows = [], serves: typed }) {
  if (made === "bought") {
    if (price === "" || price == null) return { made: { made: "bought" } };
    const p = Math.round(Number(price) * 100) / 100;
    return p > 0 && p <= 1000 ? { made: { made: "bought", price: p } } : { error: "A plate costs between RM 0.10 and RM 1000." };
  }
  if (made !== "cooked") return { made: {} };
  const ingredients = rows.filter((r) => r.item).map((r) => ({ item: r.item, qty: Number(r.qty) || 0 }));
  if (ingredients.some((r) => !(r.qty > 0 && r.qty <= 100000))) return { error: "Put how much of each ingredient goes in the pot." };
  const serves = typed === "" || typed == null ? 1 : Math.round(Number(typed));
  if (!(serves >= 1 && serves <= SERVES_MAX)) return { error: `A pot makes 1 to ${SERVES_MAX} plates.` };
  return { made: { made: "cooked", ingredients, serves } };
}

// A new name for a saved set (renamed in place on the meal card): trimmed, 1–60 characters, never another set's name.
export function readSetName(name, sets, id) {
  const n = String(name || "").trim().replace(/\s+/g, " ");
  if (!n) return { error: "Give the set a name." };
  if (n.length > 60) return { error: "Keep the name to 60 characters." };
  if (taken(sets, id, n)) return { error: "There's already a set with that name." };
  return { name: n };
}

// d = { name, slots, rows: [{ food, g }], made, ingredients: [{ item, qty }], serves, price }
export function readSetDraft(d, sets, id, pregnancyDish) {
  const name = String(d.name || "").trim();
  const items = d.rows.filter((r) => r.food).map((r) => ({ food: r.food, g: Math.round(Number(r.g)) || 0 }));
  if (!name) return { error: "Give the set a name." };
  if (!items.length && !pregnancyDish) return { error: "Pick at least one food." };
  if (items.some((x) => !(x.g >= 1 && x.g <= 3000))) return { error: "Grams go from 1 to 3000." };
  if (taken(sets, id, name)) return { error: "There's already a set with that name." };
  const slots = Object.keys(SLOTS).filter((k) => d.slots.includes(k));
  const { made, error } = readMade(d);
  if (error) return { error };
  return { fields: { name, items, ...(slots.length ? { slots } : {}), ...(pregnancyDish ? { pregnancyDish } : {}), ...made } };
}
