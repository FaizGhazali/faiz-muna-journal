// How a design and its rounds are drawn, for the tutorial (crochetui.js) and the landing page's sneak peek (peek.js).
// Data in, HTML out; nothing here listens or saves.
import { drawing } from "./designs.js";
import { partRows, colours, runs, peek, PEEK_ROWS } from "../../logic/crochet.js";
import { ico } from "../../core/icons.js";
import { esc } from "../../core/util.js";

const SHAPE_MIN = 8; // a flat piece with a few rounds (the eyes) has no shape worth drawing

export const yarnOf = (d, id) => d.yarns.find((y) => y.id === id);
// Every yarn's colour as --y-<id> for the drawings; a mixed yarn's colours also as --y-<id>-1, -2, …
export const yarnVars = (d) => d.yarns.flatMap((y) => [`--y-${y.id}:${y.hex}`, ...(y.mix || []).map((hex, i) => `--y-${y.id}-${i + 1}:${hex}`)]).join(";");
const wedges = (mix) => `conic-gradient(${mix.map((hex, i) => `${hex} 0 ${((i + 1) / mix.length) * 100}%`).join(", ")})`;
export const yarnFill = (y) => (y.mix ? wedges(y.mix) : y.hex);
export const swatch = (y) => `<i class="cr-dot" style="--c:${yarnFill(y)}" aria-hidden="true"></i>`;

// A written round for people: × for x, a dot before each yarn name, and "2 sc" or a short "(3 sc, inc)" never split over two lines.
export function roundHtml(d, text) {
  return esc(text).replace(/ x (\d+)/g, " × $1").replace(/(\d|ch|sl) (?=sc|hdc|dc|sl|st\b|\d)/g, "$1 ").replace(/\([^()]{1,18}\)/g, (g) => g.replaceAll(" ", " ")).replace(/(^|, )([a-z]+): /g, (_, pre, c) => {
    const y = yarnOf(d, c);
    return y ? `${pre}<span class="cr-yarn">${swatch(y)} ${esc(y.name.toLowerCase())}</span> ` : _;
  });
}

/** What one row says (its label, yarn, words, a job's small steps and its note), without its tick. */
export function stepHtml(d, r, { copy = 1, version } = {}) {
  const text = Array.isArray(r.text) ? r.text[copy - 1] : r.text;
  return `${r.do
    ? `<p class="cr-head"><b class="cr-r">${r.label}</b>${r.changed && yarnOf(d, r.yarn) ? `<span class="cr-use">${swatch(yarnOf(d, r.yarn))} ${esc(yarnOf(d, r.yarn).name)}</span>` : ""}</p>
       ${r.lead ? `<p class="cr-lead-in">${r.lead}</p>` : ""}<p class="cr-do">${roundHtml(d, r.do)} <span class="cr-st">[${r.st}]</span></p>`
    : `<p class="cr-job">${text}</p>${r.steps ? `<ol class="cr-sub">${r.steps.map((s) => `<li>${s}</li>`).join("")}</ol>` : ""}`}
    ${r.note ? `<p class="cr-note">${r.note}</p>` : ""}${r.art ? `<figure class="cr-fig">${drawing(d, r.art, { version })}</figure>` : ""}`;
}

// The shape a piece comes out as: one bar per round, as wide as its stitches, in its yarn.
export function shapeHtml(part, d) {
  const rounds = partRows(part).filter((r) => r.do).flatMap((r) => Array.from({ length: r.n }, () => ({ st: r.st, parts: colours(r, r.yarn, r.have) })));
  if (rounds.length < SHAPE_MIN) return "";
  const max = Math.max(...rounds.map((r) => r.st)), h = 5, bars = rounds.map((r, i) => {
    let x = 50 - (r.st / max) * 46;
    return r.parts.flatMap((c) => runs(yarnOf(d, c.yarn), c.n, i)).map((c) => { const w = (c.n / max) * 92, b = `<rect x="${x.toFixed(2)}" y="${i * h}" width="${w.toFixed(2)}" height="${h - 0.8}" rx="1" fill="${c.hex}"/>`; x += w; return b; }).join("");
  }).join("");
  // Magic rings sit at the top, except for pieces that grow from the floor up.
  const up = part.up ? ` transform="matrix(1 0 0 -1 0 ${rounds.length * h})"` : "";
  return `<svg class="cr-shape" viewBox="0 0 100 ${rounds.length * h}" role="img" aria-label="Its shape: ${rounds.length} rounds, ${max} stitches at the widest"><g${up}>${bars}</g></svg>`;
}

// Where a sneak peek ends: the next rows out of focus, then what's inside and the way in. Nothing past the peek is in
// the page: the rows under the blur are empty bars.
export function lockHtml(d, versionId, button) {
  const p = peek(d, versionId);
  return `<div class="cr-lock">
    <div class="cr-blur" aria-hidden="true">${[64, 88, 46].map((w) => `<div><i></i><span style="width:${w}%"></span></div>`).join("")}</div>
    <div class="cr-lockbox">
      <p class="cr-lockhead">${ico("lock")} <b>Sign in to see the whole tutorial</b></p>
      <p class="note">That was the first ${PEEK_ROWS} rounds. ${p.rounds} more rounds to go, with drawings, sewing steps and fixes:</p>
      <ul class="cr-inside" aria-label="What's inside">${p.parts.map((x) => `<li>${esc(x.name)}${x.make > 1 ? ` × ${x.make}` : ""}</li>`).join("")}</ul>
      <div class="actions">${button}</div>
      <p class="note">Only our family can sign in for now.</p>
    </div></div>`;
}
