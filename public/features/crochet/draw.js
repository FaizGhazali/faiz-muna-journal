// How a design and its rounds are drawn, for the tutorial (crochetui.js) and the sneak peeks (peek.js). Works on a whole
// design and on a sneak peek alike. Data in, HTML out; nothing here listens or saves. A pattern's words go through rich()
// (bold and italics only) and its drawings were checked when the design was loaded.
import { partRows, colours, runs, versionOf } from "../../logic/crochet.js";
import { rich } from "../../logic/crochetfile.js";
import { ico } from "../../core/icons.js";
import { esc } from "../../core/util.js";

const SHAPE_MIN = 8; // a flat piece with a few rounds (the eyes) has no shape worth drawing

let n = 0;
/** One of a design's drawings as SVG, or "" when it has none by that name. Its own id (@@) is new each time it's shown. */
export function drawing(d, name, version) {
  const by = d.art?.[name], svg = by?.[version] ?? by?.all ?? "";
  return svg && svg.replaceAll("@@", `cr${++n}`);
}

export const yarnOf = (d, id) => d.yarns.find((y) => y.id === id);
// Every yarn's colour as --y-<id> for the drawings; a mixed yarn's colours also as --y-<id>-1, -2, …
export const yarnVars = (d) => d.yarns.flatMap((y) => [`--y-${y.id}:${y.hex}`, ...(y.mix || []).map((hex, i) => `--y-${y.id}-${i + 1}:${hex}`)]).join(";");
const wedges = (mix) => `conic-gradient(${mix.map((hex, i) => `${hex} 0 ${((i + 1) / mix.length) * 100}%`).join(", ")})`;
export const swatch = (y) => `<i class="cr-dot" style="--c:${y.mix ? wedges(y.mix) : y.hex}" aria-hidden="true"></i>`;

// A written round for people: × for x, a dot before each yarn name, and "2 sc" or a short "(3 sc, inc)" never split over two lines.
export function roundHtml(d, text) {
  return esc(text).replace(/ x (\d+)/g, " × $1").replace(/(\d|ch|sl) (?=sc|hdc|dc|sl|st\b|\d)/g, "$1 ").replace(/\([^()]{1,18}\)/g, (g) => g.replaceAll(" ", " ")).replace(/(^|, )([a-z]+): /g, (_, pre, c) => {
    const y = yarnOf(d, c);
    return y ? `${pre}<span class="cr-yarn">${swatch(y)} ${esc(y.name.toLowerCase())}</span> ` : _;
  });
}

/** What one row says (its label, yarn, words and note), without its tick. */
export function stepHtml(d, r, { copy = 1, version } = {}) {
  const text = Array.isArray(r.text) ? r.text[copy - 1] : r.text, art = r.art ? drawing(d, r.art, version) : "";
  return `${r.do
    ? `<p class="cr-head"><b class="cr-r">${esc(r.label)}</b>${r.changed && yarnOf(d, r.yarn) ? `<span class="cr-use">${swatch(yarnOf(d, r.yarn))} ${esc(yarnOf(d, r.yarn).name)}</span>` : ""}</p>
       ${r.lead ? `<p class="cr-lead-in">${rich(r.lead)}</p>` : ""}<p class="cr-do">${roundHtml(d, r.do)} <span class="cr-st">[${Number(r.st)}]</span></p>`
    : `<p class="cr-job">${rich(text)}</p>`}
    ${r.note ? `<p class="cr-note">${rich(r.note)}</p>` : ""}${art ? `<figure class="cr-fig">${art}</figure>` : ""}`;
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

// ---------- pieces of a page ----------
/** A card in a list of designs; `tag` (HTML) is what it says at the bottom. */
export const cardBody = (d, tag, { on = false, version = versionOf(d).id } = {}) => `<span class="cr-thumb" aria-hidden="true">${drawing(d, "plain", version)}</span>
    <span class="cr-txt"><b>${esc(d.name)}</b><span>${esc(d.blurb)}</span>
      <span class="cr-meta">${esc(d.level)} · ${d.versions.map((x) => esc(x.name.toLowerCase())).join(" or ")}</span>
      <span class="gtag${on ? " on" : ""}">${tag}</span></span>`;

const only = (list, v) => list.filter((x) => !x.only || x.only === v.id);
/** "What you need" for one version. */
export const needHtml = (d, v) => `<section class="panel cr-need" id="cr-need" aria-labelledby="crNeed">
    <h2 id="crNeed">What you need</h2>
    <ul class="cr-yarns">${d.yarns.filter((y) => y.need[v.id]).map((y) => `<li>${swatch(y)}<b>${esc(y.name)}</b><span>${esc(y.need[v.id])}</span></li>`).join("")}</ul>
    <p class="note">${esc(d.yarnNote)}</p>
    <ul class="cr-tools">${only(d.tools, v).map((t) => `<li>${rich(t.text)}</li>`).join("")}</ul>
    <h3>Gauge</h3><p class="note">${rich(d.gauge)}</p>
  </section>`;
/** The top card: picture, name, versions to pick, size and time. `kind` = the line above the name. */
export const topHtml = (d, v, kind) => `<section class="panel cr-top" id="cr-top" aria-labelledby="crName">
    <div class="cr-pic">${drawing(d, "finished", v.id)}</div>
    <div class="cr-about">
      <p class="eyebrow">${kind}</p>
      <h2 id="crName">${esc(d.name)}</h2>
      <p>${esc(d.blurb)}</p>
      <div class="chips" role="group" aria-label="${esc(d.pick || "Version")}">${d.versions.map((x) => `<button type="button" class="chip" data-cr="version" data-v="${esc(x.id)}" aria-pressed="${x.id === v.id}">${esc(x.name)}</button>`).join("")}</div>
      <dl class="cr-facts"><div><dt>Level</dt><dd>${esc(d.level)}</dd></div><div><dt>Size</dt><dd>${esc(v.size)}</dd></div><div><dt>Time</dt><dd>${esc(v.time)}</dd></div></dl>
      <div data-hero></div>
    </div>
  </section>`;
const makeLine = (p) => [p.make > 1 ? `Make ${p.make}` : "", p.hook ? `${p.hook} hook` : ""].filter(Boolean).join(" · ");
export const partNote = (p) => `<p class="note">${esc(makeLine(p))}</p>`;
export const glossHtml = (d, v) => only(d.stitches, v).map((s) => `<div><dt>${esc(s.k)}</dt><dd><b>${esc(s.name)}.</b> ${rich(s.how)}</dd></div>`).join("");

// ---------- the sneak peek (peeks.js) ----------
/** A peek's first rounds, to read. */
export const firstRows = (p, v) => `<ol class="cr-rows">${v.first.rows.map((r) => `<li class="cr-row is-read"><div class="cr-step">${stepHtml(p, r, { version: v.id })}</div></li>`).join("")}</ol>`;
// Where it ends: the next rows out of focus, then what's inside and the way in. Nothing past the peek is in the page
// (or on the device): the rows under the blur are empty bars. `how` = { title, buttons, note }, HTML.
export const lockHtml = (v, how) => `<div class="cr-lock">
    <div class="cr-blur" aria-hidden="true">${[64, 88, 46].map((w) => `<div><i></i><span style="width:${w}%"></span></div>`).join("")}</div>
    <div class="cr-lockbox">
      <p class="cr-lockhead">${ico("lock")} <b>${how.title}</b></p>
      <p class="note">That was the first ${v.first.rows.length} rounds. ${v.rounds} more rounds to go, with drawings, sewing steps and fixes:</p>
      <ul class="cr-inside" aria-label="What's inside">${v.inside.map((x) => `<li>${esc(x.name)}${x.make > 1 ? ` × ${x.make}` : ""}</li>`).join("")}</ul>
      <div class="actions">${how.buttons}</div>
      ${how.note ? `<p class="note">${how.note}</p>` : ""}
    </div></div>`;
export const FAMILY_ONLY = "Only our family can sign in for now.";
