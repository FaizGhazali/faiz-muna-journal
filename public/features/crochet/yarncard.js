// "What you need" for a crochet tutorial: the yarn to buy as a sticker, a ball per colour, Yes / Nope tiles with a little
// drawing of each kind of yarn, and a shop checklist. Data in (the design, its YARN guide from stitches.js), HTML out;
// crochetui.js keeps the checklist's ticks and listens.
import { yarnFill } from "./draw.js";
import { ico } from "../../core/icons.js";
import { esc } from "../../core/util.js";

const TINTS = ["--peach", "--sky", "--sage", "--blush", "--butter"];
const TILTS = ["-2.5deg", "1.5deg", "-1deg", "2deg"];

// The wraps on a ball of yarn; the ball itself is a CSS circle in the yarn's colour.
const BALL = `<svg viewBox="0 0 44 44" aria-hidden="true"><g fill="none" stroke="#000" stroke-opacity=".17" stroke-width="1.7" stroke-linecap="round">
  <path d="M5 15c10 5 23 6 34 0"/><path d="M3 23c12 5 26 5 38-2"/><path d="M7 32c10 3 21 2 30-5"/><path d="M15 4c-5 10-4 25 4 37"/><path d="M27 3c6 10 6 23 0 37"/></g></svg>`;
export const ballHtml = (y) => `<span class="cr-ball" style="--c:${yarnFill(y)}">${BALL}</span>`;

// One strand of each kind of yarn, in the design's main colour (--tex).
const WAVE = "M4 18c10-9 18 9 32 0s22 9 32 0";
const strand = (w, marks) => `<path d="${WAVE}" stroke="var(--tex)" stroke-width="${w}"/><path d="${WAVE}" stroke="#fff" stroke-opacity=".55" stroke-width="1.4" stroke-dasharray="${marks}"/>`;
function hairs() {
  let out = "";
  for (let i = 0; i < 26; i++) {
    const t = i / 25, x = 4 + t * 64, y = 18 + Math.sin(t * Math.PI * 4) * 4.5, a = (i * 137) % 360 * (Math.PI / 180), l = 5 + (i % 3) * 2;
    out += `M${x.toFixed(1)} ${y.toFixed(1)}l${(Math.cos(a) * l).toFixed(1)} ${(Math.sin(a) * l).toFixed(1)}`;
  }
  return `<path d="${out}" stroke="var(--tex)" stroke-width="1.3" stroke-opacity=".8"/><path d="${WAVE}" stroke="var(--tex)" stroke-width="3"/>`;
}
const LOOKS = {
  smooth: strand(6, "2 5"),
  dk: strand(9, "2 6"),
  plush: `<path d="${WAVE}" stroke="var(--tex)" stroke-width="15"/><path d="${WAVE}" stroke="var(--tex)" stroke-width="19" stroke-dasharray="0 8"/><path d="${WAVE}" stroke="#fff" stroke-opacity=".3" stroke-width="5" stroke-dasharray="0 8"/>`,
  fluffy: hairs(),
  mixed: `<path d="M4 10c12-6 20 6 32 0s22 6 32 0" stroke="var(--tex)" stroke-width="3.5"/><path d="M4 26c12-6 20 6 32 0s22 6 32 0" stroke="var(--tex)" stroke-width="11"/>`,
};
const texture = (look) => `<svg class="cr-tex" viewBox="0 0 72 36" aria-hidden="true"><g fill="none" stroke-linecap="round">${LOOKS[look] || ""}</g></svg>`;

const tileHtml = (t, ok) => `<li class="cr-kind ${ok ? "is-yes" : "is-no"}">${texture(t.look)}
    <span class="cr-badge" aria-hidden="true">${ok ? "✓" : "✕"}</span>
    <b>${esc(t.name)}</b><span>${t.why}</span></li>`;

/** The shop checklist, drawn again in place on every tick. `ticked` = indices of the checks done. */
export function shopCheckHtml(g, ticked) {
  const n = g.checks.filter((_, i) => ticked.includes(i)).length, all = n === g.checks.length;
  return `<div class="cr-shophead"><h3>Shop check</h3><span class="cr-count" aria-live="polite">${all ? "Ready to buy ✨" : `${n} of ${g.checks.length}`}</span></div>
    <span class="cr-shopbar" aria-hidden="true"><i style="width:${(n / g.checks.length) * 100}%"></i></span>
    <ul class="cr-checks">${g.checks.map((c, i) => `<li><button type="button" class="cr-check" data-cr="yarncheck" data-i="${i}" aria-pressed="${ticked.includes(i)}">
      <span class="cr-box" aria-hidden="true">${ticked.includes(i) ? ico("check") : ""}</span>${esc(c)}</button></li>`).join("")}</ul>`;
}

/** The yarn part of "What you need": the sticker, the balls, Yes / Nope and the shop checklist. */
export function yarnCardHtml(d, v, ticked = []) {
  const g = d.yarnGuide, main = d.yarns.find((y) => !/white|skin/i.test(y.id)) || d.yarns[0];
  const balls = `<ul class="cr-balls">${d.yarns.filter((y) => y.need[v.id]).map((y) => `<li>${ballHtml(y)}<b>${esc(y.name)}</b><span>${esc(y.need[v.id])}</span></li>`).join("")}</ul>`;
  if (!g) return `${balls}<p class="note">${esc(d.yarnNote)}</p>`;
  return `<div class="cr-get">
      <p class="eyebrow">Get this yarn</p>
      <p class="cr-getname">${esc(g.name)}</p>
      <p class="cr-getaka">${esc(g.aka)}</p>
      <div class="cr-tags">${g.tags.map((t, i) => `<span style="--t:var(${TINTS[i % TINTS.length]});--r:${TILTS[i % TILTS.length]}">${esc(t)}</span>`).join("")}</div>
    </div>
    ${balls}
    <p class="note">${esc(d.yarnNote)}</p>
    <div class="cr-yn" style="--tex:${main.mix ? main.mix[0] : main.hex}">
      <h3>Yes</h3><ul class="cr-kinds">${g.yes.map((t) => tileHtml(t, true)).join("")}</ul>
      <h3>Nope</h3><ul class="cr-kinds">${g.nope.map((t) => tileHtml(t, false)).join("")}</ul>
    </div>
    <div class="cr-shop" data-yarncheck>${shopCheckHtml(g, ticked)}</div>`;
}
