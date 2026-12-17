// Reads a scale report's words (from the PDF's own text, or the phone's text reader on a picture of it) into the one
// "read" shape of logic/body.js. Knows no scale: each adapter (arboleaf.js, …) gives its labels and anything special.
// Pure; tests in tests/body.test.mjs on the real reader output of an Arboleaf report (tests/fixtures/arboleaf-ocr.mjs).
//
// A report lays numbers out in tables, often two side by side, and a reader keeps big gaps as 3+ spaces. So each line is
// cut into cells; a label cell joins a queue and the next value cell takes a label from its own line first, else the
// oldest label still waiting from the two lines above. That copes with "Label  value  range", with two tables side by side ("Subcutaneous Fat  LBM" over
// "19.8%  8.6~16.7  62.7kg  48.62~59.43") and with a label on the line above its value. A range ("8.6~16.7", "<=0.9")
// belongs to the value just before it. Chart axes (a row of 5+ bare numbers) give their labels but never values.

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const RANGE_RE = new RegExp(String.raw`${NUM}\s*~\s*${NUM}|<=?\s*${NUM}`, "g");
const VALUE_RE = new RegExp(String.raw`(?<![\d.~\[])${NUM}\s*(kg|kcal|%|L|cm)?(?![\d~\]])`, "gi"); // "[1" / "1]" are ticked boxes
const SEG_RE = new RegExp(String.raw`${NUM}\s*kg\s*\/\s*${NUM}\s*%?`, "gi");
const KEEP_LINES = 2; // a label waits at most this many lines for its value
const n = (s) => Number(String(s).replace(",", "."));

/** text → [cells] per line. */
export function cellsOf(text) {
  return String(text || "").split(/\r?\n/).map((l) => l.split(/\s{3,}|\s*\|\s*|\t/).map((c) => c.trim()).filter(Boolean));
}

/** Every "3.33kg / 100.4%" in reading order (segment readings), for an adapter that knows their order. */
export function segmentPairs(text) {
  return [...String(text || "").matchAll(SEG_RE)].map((m) => ({ kg: n(m[1]), pct: n(m[2]) }));
}

/**
 * Labelled values → read.values. `labels` = [{ re, field }] in order (more specific first); `field` is a key or a
 * function (unit) → key, so "Skeletal Muscle 40.4kg" and "Skeletal Muscle (%) 49.8%" share one label.
 * `byUnit` = { kcal: "bmr" }: a value with that unit goes there even with no label waiting (a label printed under it).
 * `skip(line)` = lines the adapter reads itself (a header). Returns [{ field, value, low?, high? }].
 */
export function readLabelled(text, { labels, byUnit = {}, skip = () => false }) {
  const rows = [], queue = [], filled = new Map(); // filled: label → the line its value was taken on
  let last = null; // the row a following range belongs to
  const lines = String(text || "").split(/\r?\n/), cells = cellsOf(text);
  cells.forEach((line, i) => {
    if (skip(lines[i])) return;
    while (queue.length && queue[0].line < i - KEEP_LINES) queue.shift();
    const found = [];
    let numbers = 0;
    const parsed = line.map((cell) => {
      let rest = cell.replace(SEG_RE, " "); // segment readings are the adapter's
      const ls = [];
      for (const l of labels) { const m = rest.match(l.re); if (m) { ls.push({ l, at: m.index }); rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(m.index + m[0].length); } }
      ls.sort((a, b) => a.at - b.at);
      const ranges = [...rest.matchAll(RANGE_RE)].map((m) => ({ at: m.index, low: m[3] ? null : n(m[1]), high: n(m[3] ?? m[2]) }));
      for (const r of [...rest.matchAll(RANGE_RE)]) rest = rest.slice(0, r.index) + " ".repeat(r[0].length) + rest.slice(r.index + r[0].length);
      const values = [...rest.matchAll(VALUE_RE)].map((m) => ({ at: m.index, value: n(m[1]), unit: (m[2] || "").toLowerCase() }));
      if (/^\s*\d+(?:[.,]\d+)?\s*%?\s*$/.test(cell)) numbers++;
      found.push(...ls);
      return { ls, items: [...values.map((v) => ({ kind: "v", ...v })), ...ranges.map((r) => ({ kind: "r", ...r }))].sort((a, b) => a.at - b.at) };
    });
    const axis = numbers >= 5;
    const header = found.length >= 3 && parsed.every((p) => !p.items.length);
    // A second chart axis means the first one's value row didn't come through: its label stops waiting.
    if (axis) for (let k = queue.length - 1; k >= 0; k--) if (queue[k].axis) queue.splice(k, 1);
    for (const p of parsed) {
      // A label printed again under its value ("LBM 62.7kg" then "Fat-free Body Weight") doesn't wait for another.
      if (!header) for (const { l } of p.ls) if (!(filled.get(l) >= i - 1)) queue.push({ l, line: i, axis });
      if (axis) continue;
      for (const it of p.items) {
        if (it.kind === "r") { if (last && !last.range && last.line >= i - 1) { last.row.low = it.low; last.row.high = it.high; last.range = true; } continue; }
        const unitField = byUnit[it.unit];
        let field = null;
        if (unitField && !(queue[0] && typeof queue[0].l.field === "function")) { field = unitField; for (const l of labels) if (l.field === unitField) filled.set(l, i); }
        else if (queue.length) {
          // A label earlier on this same line wins over one still waiting from above ("1723kcal | Skeletal Muscle 40.4kg"
          // after an unanswered "LBM"); with none on this line, the oldest waiting label (a table printed side by side).
          const at = Math.max(0, queue.findIndex((q) => q.line === i)), { l } = queue.splice(at, 1)[0]; field = typeof l.field === "function" ? l.field(it.unit) : l.field; filled.set(l, i); }
        if (!field) { last = null; continue; }
        const row = { field, value: it.value };
        rows.push(row);
        last = { row, line: i, range: false };
      }
    }
  });
  return rows;
}

/** "12/17/2026 19:37" or "17/12/2026" → { date, time, unsure } (month first unless that can't be, as the apps print). */
export function readStamp(text) {
  const m = String(text || "").match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m) return { date: null, time: null, unsure: false };
  let [a, b] = [Number(m[1]), Number(m[2])];
  const dayFirst = a > 12 && b <= 12;
  const [mo, d] = dayFirst ? [b, a] : [a, b];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return { date: null, time: null, unsure: false };
  const date = `${m[3]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const time = m[4] ? `${m[4].padStart(2, "0")}:${m[5]}` : null;
  return { date, time, unsure: a <= 12 && b <= 12 && a !== b };
}

/** Picks the field by the printed unit: % → pct, anything else → kg (L counts as kg for water). */
export const pctOr = (pct, kg) => (unit) => (unit === "%" ? pct : kg);
