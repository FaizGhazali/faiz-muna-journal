// Crochet pattern files: what a whole design must look like before the journal takes it in, and how its words and
// drawings are made safe to show. Pure: no DOM, no Firestore. A file comes from outside the app, so nothing in it is trusted.
//
// A file → { app: "our-journal-crochet", version: 1, designs: [design] }. A design is the one in crochet.js plus
// { blurb, level, terms, credit, care, yarnNote, gauge, tools, stitches, basics, fixes, art: { <drawing>: { <version id> | all: svg } } }.
import { problems, copies, pieceKey, partRows, colours } from "./crochet.js";
import { esc } from "../core/util.js";

export const FILE_APP = "our-journal-crochet", FILE_VERSION = 1;
const MAX_BYTES = 900000; // a Firestore doc holds 1 MiB
const MAX_ART = 60000;    // one drawing

/** A pattern's words as HTML: <b> and <i> kept, everything else shown as typed. */
export const rich = (text) => esc(text ?? "").replace(/&lt;(\/?[bi])&gt;/g, "<$1>");

// ---------- drawings ----------
const TAGS = new Set("svg g defs pattern path circle ellipse rect text tspan use clipPath".split(" "));
const PAINT = /^(none|#[0-9a-f]{3,8}|var\(--[\w-]+\)|url\(#[\w@-]+\))$/i, NUMBERS = /^[\w\s.,()%+-]*$/, ID = /^[\w@-]+$/;
// The attributes a drawing may use, and what each may hold.
const ATTRS = {
  fill: PAINT, stroke: PAINT, "clip-path": PAINT, id: ID, href: /^#[\w@-]+$/, class: /^[\w -]+$/, role: /^img$/, "aria-label": /^[^<>]*$/,
  style: /^(font-size|stroke-width):[\d.]+(px)?$/, transform: NUMBERS, patternTransform: NUMBERS, patternUnits: /^userSpaceOnUse$/, viewBox: NUMBERS, d: NUMBERS, points: NUMBERS,
  "text-anchor": /^(start|middle|end)$/, "stroke-linejoin": /^\w+$/, "stroke-linecap": /^\w+$/, "stroke-dasharray": NUMBERS,
};
for (const a of "fill-opacity stroke-width stroke-opacity opacity width height x y x1 y1 x2 y2 cx cy r rx ry".split(" ")) ATTRS[a] = /^-?[\d.]+%?$/;
const TOKEN = /<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"<>]*")*)\s*\/?>|[^<>]+/y;

/** Is this an SVG made only of shapes, words and colours? Anything else (scripts, links, event handlers, styles) and it isn't shown. */
export function safeDrawing(svg) {
  if (typeof svg !== "string" || svg.length > MAX_ART || !svg.startsWith("<svg ") || !svg.endsWith("</svg>")) return false;
  for (let at = 0; at < svg.length;) {
    TOKEN.lastIndex = at;
    const m = TOKEN.exec(svg);
    if (!m) return false;
    at = TOKEN.lastIndex;
    if (!m[2]) continue; // words between tags
    if (!TAGS.has(m[2])) return false;
    for (const [, name, value] of m[3].matchAll(/([\w:-]+)="([^"]*)"/g)) if (!ATTRS[name]?.test(value)) return false;
  }
  return true;
}

// ---------- a whole design ----------
const text = (v) => typeof v === "string" && v.trim() !== "";
const list = (v, ok) => Array.isArray(v) && v.length > 0 && v.every(ok);
const whole = (v) => Number.isInteger(v) && v >= 0 && v < 1000;
const HEX = /^#[0-9a-f]{6}$/i, NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

function rowProblem(r, part, yarns) {
  if (!r || typeof r !== "object") return "has an empty step";
  if (r.do !== undefined ? !text(r.do) || !whole(r.st) : !(text(r.text) || (list(r.text, text) && r.text.length === copies(part)))) return "has a step with nothing in it";
  for (const k of ["lead", "note"]) if (r[k] !== undefined && !text(r[k])) return `has an odd ${k}`;
  for (const k of ["n", "from", "chain"]) if (r[k] !== undefined && !(whole(r[k]) && r[k] > 0)) return `has an odd ${k}`;
  return r.yarn !== undefined && !yarns.has(r.yarn) ? `uses a yarn that isn't listed (${r.yarn})` : "";
}

/** What's wrong with a design, in words; an empty list = it's complete, adds up and is safe to show. */
export function designProblems(d) {
  if (!d || typeof d !== "object" || !NAME.test(d.id || "") || !text(d.name)) return ["There's a design with no name."];
  const out = [], say = (what) => out.push(`${d.name}: ${what}.`);
  for (const k of ["blurb", "level", "terms", "credit", "care", "yarnNote", "gauge"]) if (!text(d[k])) say(`no ${k}`);
  if (!list(d.yarns, (y) => /^[a-z]+$/.test(y?.id || "") && text(y.name) && HEX.test(y.hex) && (y.mix === undefined || list(y.mix, (h) => HEX.test(h))) && y.need && typeof y.need === "object")) { say("its yarns don't read right"); return out; }
  if (!list(d.parts, (p) => NAME.test(p?.id || "") && text(p.name) && text(p.intro) && (p.make === undefined || (whole(p.make) && p.make > 0 && p.make < 20)) && Array.isArray(p.rows) && p.rows.length)) { say("its pieces don't read right"); return out; }
  if (!list(d.versions, (v) => NAME.test(v?.id || "") && text(v.name) && text(v.size) && text(v.time) && list(v.parts, text))) { say("its versions don't read right"); return out; }
  if (!list(d.tools, (t) => text(t?.text)) || !list(d.basics, text) || !list(d.stitches, (s) => text(s?.k) && text(s.name) && text(s.how)) || !list(d.fixes, (f) => text(f?.q) && text(f.a))) say("its tools, stitches or fixes don't read right");
  if (d.start !== undefined && !d.versions.some((v) => v.id === d.start)) say("it starts on a version it doesn't have");
  const ids = new Set(d.parts.map((p) => p.id)), yarns = new Set(d.yarns.map((y) => y.id));
  for (const v of d.versions) for (const id of v.parts) if (!ids.has(id)) say(`${v.name} needs a piece that isn't there (${id})`);
  const keys = d.parts.flatMap((p) => Array.from({ length: copies(p) }, (_, i) => pieceKey(p, i + 1)));
  if (new Set(keys).size !== keys.length) say("two pieces share a name");
  for (const p of d.parts) {
    const wrong = p.rows.map((r) => rowProblem(r, p, yarns)).find(Boolean);
    if (wrong) { say(`${p.name} ${wrong}`); continue; }
    for (const what of problems(p)) say(what);
    for (const r of partRows(p)) if (r.do) for (const c of colours(r, r.yarn, r.have)) if (!yarns.has(c.yarn)) say(`${p.name} ${r.label} uses a yarn that isn't listed`);
  }
  for (const [name, by] of Object.entries(d.art || {})) for (const svg of Object.values(by || {})) if (!safeDrawing(svg)) { say(`its drawing "${name}" can't be shown`); break; }
  return [...new Set(out)];
}

/** A pattern file's text → { designs, problems }. With problems, nothing in it should be saved. */
export function readPatternFile(raw) {
  let file;
  try { file = JSON.parse(raw); } catch (_) { return { designs: [], problems: ["That isn't a crochet pattern file."] }; }
  if (file?.app !== FILE_APP || !Array.isArray(file.designs) || !file.designs.length) return { designs: [], problems: ["That isn't a crochet pattern file."] };
  if (file.version > FILE_VERSION) return { designs: [], problems: ["That file is from a newer version of the app. Reload the app and try again."] };
  const found = file.designs.flatMap((d) => [...designProblems(d), ...(JSON.stringify(d).length > MAX_BYTES ? [`${d?.name || "A design"} is too big to save.`] : [])]);
  return { designs: found.length ? [] : file.designs, problems: found };
}
