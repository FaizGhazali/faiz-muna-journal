// Counting a food in pieces (bars, slices, keping) as well as grams. Pure: no DOM, no Firestore.
// A food may carry piece = { g, one, many }: how many grams one piece weighs and its name ("small bar" / "small bars").
// Grams stay the one record on every meal; a piece is only how the plate counts and shows them.

export const PIECE_MAX_G = 1000; // one piece weighs at most this
export const COUNT_MAX = 50; // a name says at most this many pieces
export const PIECE_NAME_MAX = 20;

// Words that are a weight or volume, never a piece: "(250 ml)" is how much, not how many.
const MEASURE = new Set(["g", "gm", "gr", "gram", "grams", "gramme", "kg", "mg", "ml", "l", "litre", "liter", "litres", "liters",
  "oz", "lb", "lbs", "kcal", "cal", "calorie", "calories", "cm", "mm", "kj", "%"]);
// Malay words for a piece have no plural.
const NO_PLURAL = new Set(["ikat", "keping", "biji", "ketul", "mangkuk", "cawan", "gelas", "pinggan", "bungkus", "batang", "helai", "sudu", "senduk", "potong", "cucuk", "kotak", "tin", "botol", "paket", "ulas", "tangkai"]);
const VULGAR = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };

const num = (s) => {
  if (VULGAR[s] != null) return VULGAR[s];
  const f = s.match(/^(\d+)\/(\d+)$/);
  if (f) return +f[2] ? +f[1] / +f[2] : NaN;
  return Number(s.replace(",", "."));
};

export function singular(word) {
  const w = String(word);
  if (NO_PLURAL.has(w.toLowerCase())) return w;
  if (/[^aeiou]ies$/i.test(w)) return w.slice(0, -3) + "y";
  if (/(ss|sh|ch|x)es$/i.test(w)) return w.slice(0, -2);
  if (/[^s]s$/i.test(w) && w.length > 3) return w.slice(0, -1);
  return w;
}
export function plural(word) {
  const w = String(word);
  if (NO_PLURAL.has(w.toLowerCase())) return w;
  if (/[^aeiou]y$/i.test(w)) return w.slice(0, -1) + "ies";
  if (/(s|sh|ch|x)$/i.test(w)) return w + "es";
  return w + "s";
}
// "small bars" → "small bar": only the last word changes.
const lastWord = (phrase, fn) => { const ws = phrase.split(" "); ws[ws.length - 1] = fn(ws[ws.length - 1]); return ws.join(" "); };

// One count phrase ("3 small bars", "x2", "2x", "1 can", "½ piece") → { n, unit } or null.
function readCount(s) {
  const t = s.trim().toLowerCase().replace(/\s+/g, " ");
  let m = t.match(/^(?:x|×)\s?(\d+(?:[.,]\d+)?)$/) || t.match(/^(\d+(?:[.,]\d+)?)\s?(?:x|×)$/);
  if (m) return { n: num(m[1]), unit: "" };
  m = t.match(/^(\d+(?:[.,]\d+)?|\d+\/\d+|[½¼¾⅓⅔])\s?(?:x\s)?([\p{L}][\p{L}\s-]{0,30})?$/u);
  if (!m) return null;
  const unit = (m[2] || "").trim();
  if (unit.split(" ").length > 3 || unit.split(" ").some((w) => MEASURE.has(w))) return null;
  return { n: num(m[1]), unit };
}

/** A name that carries a count, as the food and how many: "Dark Chocolate 99% (3 small bars)" →
 *  { name: "Dark Chocolate 99%", n: 3, one: "small bar", many: "small bars" }; "Teh tarik x2" → { …, n: 2, one: "piece" }.
 *  No count found = { name } with no n. Only a count at the end is read (in brackets, or a bare "x2"), so
 *  "7 Up" or "Nasi lemak (ayam)" are left as they are. A bracket like "(1 can, 320 ml)" takes its first part. */
export function splitCount(raw) {
  const name = String(raw ?? "").trim();
  let base = null, c = null;
  const br = name.match(/^(.*\S)\s*\(([^()]*)\)$/);
  if (br) {
    c = readCount(br[2].split(/[,;]/)[0]);
    if (c) base = br[1];
  }
  if (!c) {
    const x = name.match(/^(.*\S)\s+(?:x|×)\s?(\d+)$/i);
    if (x) { c = { n: +x[2], unit: "" }; base = x[1]; }
  }
  if (!c || !(c.n > 0 && c.n <= COUNT_MAX) || !base) return { name };
  const unit = c.unit.slice(0, PIECE_NAME_MAX).trim();
  if (!unit) return { name: base.trim(), n: c.n, one: "piece", many: "pieces" };
  const one = c.n > 1 ? lastWord(unit, singular) : unit;
  const many = c.n > 1 ? unit : lastWord(unit, plural);
  return { name: base.trim(), n: c.n, one, many };
}

const r1 = (n) => Math.round(n * 10) / 10;

/** The piece a portion of g grams counted as n pieces makes, or null when it doesn't make sense. */
export function pieceFrom(g, n, one = "piece", many = plural(one)) {
  const pg = r1(g / n);
  return n > 0 && pg >= 1 && pg <= PIECE_MAX_G ? { g: pg, one, many } : null;
}

/** A food's piece, checked, or null. */
export function pieceOf(food) {
  const p = food?.piece;
  return p && p.g >= 1 && p.g <= PIECE_MAX_G && p.one ? p : null;
}

// Counts step in the named unit. A measured serving steps in multiples of the whole serving.
// Counts and volumes need a recorded weight. Never assume a packet is 100 g or a ml is a gram.
export function namedPortion(food, savedGrams) {
  if (pieceOf(food)) return null;
  const name = String(food?.name || "").trim();
  const weight = name.match(/\((\d+(?:[.,]\d+)?)\s*(kg|g|gm|grams?)\)$/i);
  const volume = /\(\d+(?:[.,]\d+)?\s*(?:ml|l|litres?|liters?)\)$/i.test(name);
  if (!weight && !volume) {
    const count = splitCount(name.replace(/\s+(\d+(?:[.,]\d+)?\s+(?:ikat|biji|keping|bungkus|ketul|packets?|pieces?|bars?|slices?))$/i, " ($1)"));
    if (!count.n || !(savedGrams > 0 && savedGrams <= 3000)) return null;
    return { g: savedGrams / count.n, one: count.one, many: count.many, start: Number(savedGrams) };
  }
  const g = weight ? num(weight[1]) * (weight[2].toLowerCase() === "kg" ? 1000 : 1) : Number(savedGrams);
  return g >= 1 && g <= 3000 ? { g, one: "portion", many: "portions", measured: true } : null;
}

/** How many pieces g grams is, to one decimal ("2.5 bars"). */
export const countOf = (g, piece) => r1((Number(g) || 0) / piece.g);
/** Grams for n pieces, whole. */
export const gramsOf = (n, piece) => Math.max(0, Math.round((Number(n) || 0) * piece.g));
/** Grams rounded to whole pieces, never under one piece (for a usual portion or a set's grams). */
export const snapToPieces = (g, piece) => Math.max(1, Math.round((Number(g) || 0) / piece.g)) * piece.g;
/** "3 small bars", "1 bar", "½ keping"… */
export function countText(n, piece) {
  const w = n === 0.5 ? "½" : String(n);
  return `${w} ${n === 1 || n === 0.5 ? piece.one : piece.many}`;
}

/** The piece a food without one could use, from how many it was logged as: the latest logged item of that food
 *  with a count (kept by the CSV import, or still in an older item's name). null = nothing to go on. */
export function guessPiece(food, meals) {
  if (pieceOf(food)) return null;
  let best = null;
  for (const m of meals) for (const it of m.items || []) {
    if (it.food !== food.id || !(it.g > 0)) continue;
    const c = it.count?.n > 0 ? it.count : splitCount(it.name); // an import keeps the count it read off the name
    if (!c.n) continue;
    const when = (m.date || "") + String(m.at || 0).padStart(15, "0");
    if (!best || when > best.when) best = { when, piece: pieceFrom(it.g, c.n, c.one, c.many) };
  }
  return best?.piece || null;
}

/** What the Foods & sets form saves for its two piece boxes: { piece } (null = no piece) or { error }. */
export function readPiece(g, name) {
  const gs = String(g ?? "").trim(), nm = String(name ?? "").trim().replace(/\s+/g, " ").slice(0, PIECE_NAME_MAX);
  if (!gs) return { piece: null };
  const x = Number(gs);
  if (!(x >= 1 && x <= PIECE_MAX_G)) return { error: `One piece weighs from 1 to ${PIECE_MAX_G} g.` };
  const one = singular(nm || "piece");
  return { piece: { g: r1(x), one, many: plural(one) } };
}
