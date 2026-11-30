// Drawings for the Loreng Soldier design, as SVG text, and the ones the tudung version (lorengtudungart.js) has too.
// Our own drawings of our own pattern; pure strings, no DOM.
// The round numbers on them are read from the pattern itself, so a drawing can't say something the rounds don't.
import { LINE, svg, stitchDefs, mixDef, uid } from "./artkit.js";
import { lorengSoldier, SIZES, pieceId } from "./lorengsoldier.js";
import { partRows } from "../../logic/crochet.js";

export const defs = (id) => `<defs>${stitchDefs(id)}${mixDef(id, lorengSoldier.yarns.find((y) => y.mix))}</defs>`;

// One shape in a yarn: the colour, its stitches on top, then the outline.
export const piece = (d, fill, tex) => `<path d="${d}" fill="${fill}"/><path d="${d}" fill="url(#${tex})" ${LINE}/>`;
// A piece on the other side. Its loreng is the moved-along copy (n), so left and right never match.
export const mirror = (draw, id) => `<g transform="translate(500 0) scale(-1 1)">${draw(id, "n")}</g>`;

const HEAD = "M250 48C324 48 375 97 375 157 375 216 322 258 250 258 178 258 125 216 125 157 125 97 176 48 250 48Z";
const SHIRT = "M206 252C182 258 164 274 160 300 157 326 159 352 160 380H340C341 352 343 326 340 300 336 274 318 258 294 252Z";
const TROUSERS = "M160 374C155 396 150 418 151 448 153 486 157 524 160 560H243C247 524 249 484 250 452 251 484 253 524 257 560H340C343 524 347 486 349 448 350 418 345 396 340 374Z";
const BOOT = "M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z";
const FLAP = "M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z";
const SLEEVE = "M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z";
const HAND = "M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z";
const EAR = "M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z";
const BERET = "M110 153C86 156 60 146 57 121 55 92 98 47 162 13 224-20 300-53 352-42 392-33 409 14 404 57 402 83 396 97 385 104 320 143 200 168 110 153Z";
const BAND = "M110 153C200 168 320 143 385 104";
const WAIST = "M160 374C205 388 295 388 340 374";
export const NECK = "M206 236H294V262H206Z";

const arm = (id, mix = "m") => `<g transform="translate(176 292) rotate(25)">${piece(HAND, "var(--y-skin)", `${id}-v`)}${piece(SLEEVE, `url(#${id}-${mix})`, `${id}-v`)}</g>`;
const boot = (id) => piece(BOOT, "var(--y-black)", `${id}-w`);
export const flap = (id, mix = "m") => piece(FLAP, `url(#${id}-${mix})`, `${id}-v`);
const ear = (id) => piece(EAR, "var(--y-skin)", `${id}-v`);
const suit = (id) => `${piece(TROUSERS, `url(#${id}-m)`, `${id}-v`)}${boot(id)}${mirror(boot, id)}${piece(SHIRT, `url(#${id}-n)`, `${id}-v`)}`;

export function body(id) {
  const band = (style) => `<path d="${WAIST}" fill="none" stroke-linecap="round" ${style}/>`;
  return `${suit(id)}<path d="M250 276V374" fill="none" stroke="var(--y-loreng-3)" stroke-width="6" stroke-linecap="round" stroke-dasharray="11 4"/>
    ${band(`stroke="var(--cr-line)" stroke-width="19"`)}${band(`stroke="var(--y-green)" stroke-width="14"`)}${band(`stroke="#fff" stroke-opacity=".2" stroke-width="7" stroke-dasharray="5 9"`)}
    ${arm(id)}${mirror(arm, id)}${flap(id)}${mirror(flap, id)}`;
}
const EYE = `<circle cx="196" cy="182" r="17" fill="var(--y-black)"/><circle cx="191" cy="176" r="5" fill="#fff"/>`;
function head(id) {
  return `${ear(id)}${mirror(ear, id)}${piece(HEAD, "var(--y-skin)", `${id}-v`)}
    ${EYE}<g transform="translate(108 0)">${EYE}</g>
    <path d="M223 208C234 225 264 226 278 207" fill="none" stroke="var(--y-black)" stroke-width="5" stroke-linecap="round"/>`;
}
export function beret(id) {
  const ring = (d) => `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".13" stroke-width="3" stroke-linecap="round"/>`;
  const bumps = Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2; return `<circle cx="${(346 + Math.cos(a) * 17).toFixed(1)}" cy="${(58 + Math.sin(a) * 17).toFixed(1)}" r="10"/>`; }).join("");
  return `${piece(BERET, "var(--y-green)", `${id}-w`)}${ring("M78 122C120 74 250 0 388 18")}${ring("M92 136C150 96 280 40 396 54")}
    <path d="M100 138C196 152 314 126 393 84" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="4" stroke-linecap="round"/><path d="${BAND}" fill="none" ${LINE}/>
    <g fill="var(--y-yellow)" ${LINE}>${bumps}</g><g fill="var(--y-yellow)">${bumps}</g><circle cx="346" cy="58" r="13" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="3"/><circle cx="346" cy="58" r="4.5" fill="#000" fill-opacity=".5"/>`;
}
const doll = (id) => `${body(id)}${head(id)}${beret(id)}`;

/** Looks things up in one soldier's pattern: the size a version means, and a piece's rounds in it. */
export const lookup = (design, sizes) => ({
  sizeOf: (version) => (sizes[version] ? version : design.start),
  rowsOf: (v, name) => partRows(design.parts.find((p) => p.id === pieceId(sizes[v], name))).filter((r) => r.do),
});
export const span = (list) => { const a = list[0].round, b = list.at(-1).round + list.at(-1).n - 1; return a === b ? `R${a}` : `R${a}–R${b}`; };
const FLOOR = 608; // where the boots stand
const SKY = -130; // the top of the picture with both sizes, the same for both soldiers so nothing moves when you switch

/**
 * The drawings both soldiers have. What differs: `doll(id)` the finished one, `what` it is in words, `box` { x, y, w } where its
 * picture starts, `pair` the x of the small and the medium one side by side and the small one's scale; for the map, `bare(id)` the
 * neck and head before anything is sewn on, `heads(rows)` the words beside them, `neck` their yarn, `sky` the top of the picture.
 */
export function artFor({ design, sizes, doll, what, box, pair, bare, heads, neck, sky }) {
  const { sizeOf, rowsOf } = lookup(design, sizes);
  const tall = Object.fromEntries(design.versions.map((v) => [v.id, /\d+ cm/.exec(v.size)[0]]));

  // The finished doll: { version: "small" | "medium", plain }. Both sizes side by side, the picked one in full; just the doll when `plain`.
  function finished({ version, plain = false } = {}) {
    const id = uid(), v = sizeOf(version), [smallX, mediumX, smaller] = pair;
    if (plain) return svg(`${box.x} ${box.y} ${box.w} ${FLOOR + 8 - box.y}`, what, `${defs(id)}${doll(id)}`, "cr-hero");
    const at = (size, x, k) => `<g${size === v ? "" : ' opacity=".28"'}><g transform="translate(${x} ${(FLOOR - FLOOR * k).toFixed(1)}) scale(${k})"><use href="#${id}-d"/></g><text class="cr-words" style="font-size:38px" x="${x + 250 * k}" y="656" text-anchor="middle">${tall[size]}</text></g>`;
    return svg(`0 ${SKY} 728 ${FLOOR + 62 - SKY}`, `${what}. Small is ${tall.small} tall, medium ${tall.medium}`, `${defs(id)}<defs><g id="${id}-d">${doll(id)}</g></defs>${at("small", smallX, smaller)}${at("medium", mediumX, 1)}`, "cr-hero cr-pair");
  }

  // ---------- the how-to drawings ----------
  // The whole doll in one piece, from the boots up: which rounds make what.
  function map({ version } = {}) {
    const id = uid(), v = sizeOf(version), legs = rowsOf(v, "legs"), trunk = rowsOf(v, "body"), waist = trunk.findIndex((r) => r.lead?.includes("BLO"));
    // [what, its rounds, how far down, where its line starts]
    const marks = [
      ...heads(rowsOf(v, "head")), ["Shirt", span(trunk.slice(waist)), 318, 342], ["Belt goes here", "", 378, 342],
      ["Hips", span(trunk.slice(0, waist)), 424, 348], ["Trousers", span(legs.filter((r) => r.yarn === "loreng")), 496, 346], ["Boots", span(legs.filter((r) => r.yarn === "black")), 580, 350],
    ];
    return svg(`110 ${sky} 440 ${620 - sky}`, "The doll in one piece from the boots up, with the rounds that make each bit", `${defs(id)}
    ${suit(id)}${bare(id)}
    <path d="${WAIST}" fill="none" stroke="var(--y-green)" stroke-width="8" stroke-dasharray="10 9" stroke-linecap="round"/>
    <g class="cr-words big">${marks.map(([what, r, y, x]) => `<path d="M${x} ${y}H392" class="cr-lead"/><text x="400" y="${r ? y - 2 : y + 7}">${what}</text>${r ? `<text x="400" y="${y + 22}" class="cr-dim">${r}</text>` : ""}`).join("")}</g>`);
  }

  // The legs from above, about to be joined.
  function join({ version } = {}) {
    const id = uid(), ch = sizeOf(version) === "small" ? "ch 1" : "ch 2";
    const tube = (x, label) => `<circle cx="${x}" cy="124" r="62" fill="url(#${id}-m)" ${LINE}/><circle cx="${x}" cy="124" r="40" fill="var(--surface-2)" ${LINE}/><text class="cr-words" x="${x}" y="129" text-anchor="middle">${label}</text>`;
    return svg("0 0 360 252", "The two legs from above, side by side, joined by a short chain. The round goes all the way round both and starts at the back", `${defs(id)}
    ${tube(98, "1st leg")}${tube(262, "2nd leg")}
    <path d="M160 124H200" stroke="var(--accent)" stroke-width="9" stroke-linecap="round"/><circle cx="160" cy="124" r="7" fill="var(--accent)"/><circle cx="200" cy="124" r="7" fill="var(--accent)"/>
    <g class="cr-words"><text x="180" y="26" text-anchor="middle">centre front</text><path d="M180 34V92" class="cr-lead"/><text x="180" y="108" text-anchor="middle">${ch}</text>
    <text x="180" y="240" text-anchor="middle">centre back: your round starts here</text><path d="M180 222V140" class="cr-lead"/></g>`);
  }

  // The collar seen from above: a C round the neck, open at the front, with a point at each end.
  function collar({ version } = {}) {
    const id = uid(), two = rowsOf(sizeOf(version), "collar").length > 1;
    const wrap = "M166 168C120 162 92 132 92 98 92 54 130 20 180 20 230 20 268 54 268 98 268 132 240 162 194 168L212 238C226 222 248 210 268 194 296 172 312 138 312 98 312 28 254-22 180-22 106-22 48 28 48 98 48 138 64 172 92 194 112 210 134 222 148 238Z";
    return svg("0 -32 360 312", "The collar from above: it goes round the neck and stays open at the front, with a point of three double crochet at each end", `${defs(id)}
    ${piece("M180 18C228 18 270 54 270 98 270 142 228 176 180 176 132 176 90 142 90 98 90 54 132 18 180 18Z", `var(--y-${neck})`, `${id}-v`)}${piece(wrap, `url(#${id}-m)`, `${id}-v`)}
    ${two ? `<path d="M161 194C112 188 70 148 70 98 70 42 118 0 180 0 242 0 290 42 290 98 290 148 248 188 199 194" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="3" stroke-dasharray="3 7" stroke-linecap="round"/>` : ""}
    <path d="M180 178V232" stroke="var(--accent)" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round"/>
    <g class="cr-words onyarn"><text x="180" y="94" text-anchor="middle">neck, in the</text><text x="180" y="112" text-anchor="middle">front loops</text></g>
    <g class="cr-words"><text x="180" y="260" text-anchor="middle">centre front:</text><text x="180" y="277" text-anchor="middle">start and stop here</text>
      <text x="4" y="250">3 dc point</text><path d="M78 242L138 224" class="cr-lead"/><text x="356" y="250" text-anchor="end">3 dc point</text><path d="M282 242L222 224" class="cr-lead"/></g>`);
  }

  // The beret cut in half: how the rounds run.
  function beretCut({ version } = {}) {
    const rows = rowsOf(sizeOf(version), "beret"), widest = Math.max(...rows.map((r) => r.st));
    const edge = rows.filter((r) => r.st === widest && r.do === "sc in each st"), at = rows.indexOf(edge[0]), after = rows.slice(at + edge.length);
    const under = after.filter((r) => r.do.includes("dec")), band = after.filter((r) => !r.do.includes("dec"));
    const wall = "M40 92C40 60 60 48 92 44 140 38 220 38 268 44 300 48 320 60 320 92M40 92C40 108 62 114 92 116V138M320 92C320 108 298 114 268 116V138";
    return svg("0 0 360 218", "The beret cut in half: a flat top, an edge, then it turns under to a narrow band", `
    <g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${wall}" stroke="var(--cr-line)" stroke-width="15"/><path d="${wall}" stroke="var(--y-green)" stroke-width="10"/></g>
    <path d="M100 138C104 176 140 200 180 200 220 200 256 176 260 138" fill="none" stroke="var(--cr-line)" stroke-width="2" stroke-dasharray="6 6"/><g class="cr-words"><text x="180" y="176" text-anchor="middle">head</text></g>
    <g class="cr-words"><text x="4" y="24">${span(rows.slice(0, at))} grow, flat</text><path d="M120 30L134 38" class="cr-lead"/>
      <text x="356" y="24" text-anchor="end">${span(edge)} edge</text><path d="M322 32L320 66" class="cr-lead"/>
      <text x="4" y="150">${span(under)}</text><text x="4" y="168">turn under</text><path d="M44 136L62 118" class="cr-lead"/>
      <text x="356" y="164" text-anchor="end">${span(band)} band</text><path d="M290 150L274 132" class="cr-lead"/></g>`);
  }

  return { finished, map, join, collar, beret: beretCut };
}

// ---------- only his ----------
const { sizeOf } = lookup(lorengSoldier, SIZES);

// Where the eyes, smile and ears go, and where the beret's edge will sit.
function face({ version } = {}) {
  const id = uid(), p = SIZES[sizeOf(version)].put;
  return svg("40 30 520 270", `Face placement: eyes between rounds ${p.eyes.join(" and ")}, ${p.apart} stitches apart, the smile over round ${p.smile}, ears level with the eyes`, `${defs(id)}${head(id)}
    <path d="M118 182H382" fill="none" stroke="var(--accent)" stroke-width="3" stroke-dasharray="8 7"/>
    <path d="M196 182V128M304 182V128M200 136H300" fill="none" stroke="var(--accent)" stroke-width="3"/>
    <path d="M126 112C190 122 310 122 374 112" fill="none" stroke="var(--y-green)" stroke-width="5" stroke-dasharray="10 8" stroke-linecap="round"/>
    <g class="cr-words big onyarn"><text x="250" y="160" text-anchor="middle">${p.apart} sts</text></g>
    <g class="cr-words big"><text x="412" y="100">beret edge</text><text x="412" y="124" class="cr-dim">R${p.edge}</text><path d="M406 106H378" class="cr-lead"/>
      <text x="412" y="176">eyes</text><text x="412" y="200" class="cr-dim">R${p.eyes[0]} | R${p.eyes[1]}</text>
      <text x="412" y="250">smile <tspan class="cr-dim">R${p.smile}</tspan></text><path d="M406 242L284 214" class="cr-lead"/></g>
    <g class="cr-words big"><text x="48" y="238">ear</text><text x="48" y="262" class="cr-dim">R${p.ears[0]}–R${p.ears[1]}</text><path d="M76 220L106 190" class="cr-lead"/></g>`);
}

// Where everything goes.
function whole({ version } = {}) {
  const id = uid(), p = SIZES[sizeOf(version)].put;
  return svg("-110 -90 740 720", "Assembly: the beret tilted, its badge above the right eye and its top caught down on the left, ears level with the eyes, arms under the ears, belt and shirt front", `${defs(id)}${doll(id)}
    <g class="cr-words huge"><text x="-100" y="-40">catch the top</text><text x="-100" y="-6">down here</text><path d="M-10 6L56 92" class="cr-lead"/>
      <text x="424" y="-40">badge above</text><text x="424" y="-6">this eye</text><path d="M416-20L372 42" class="cr-lead"/>
      <text x="440" y="160">ears level</text><text x="440" y="194">with the eyes</text><path d="M434 166L404 172" class="cr-lead"/>
      <text x="440" y="306">arms under</text><text x="440" y="340">the ears, R${p.arms}</text><path d="M434 300L346 290" class="cr-lead"/>
      <text x="-100" y="340">shirt front</text><path d="M44 332L240 320" class="cr-lead"/>
      <text x="-100" y="600">belt</text><path d="M-36 590L190 398" class="cr-lead"/></g>`);
}

export const ART = {
  ...artFor({
    design: lorengSoldier, sizes: SIZES, doll, what: "The finished soldier: loreng uniform, dark green beret with a yellow badge, black boots",
    box: { x: 46, y: -66, w: 408 }, pair: [-36, 272, 0.73], neck: "skin", sky: 30,
    bare: (id) => `${piece(NECK, "var(--y-skin)", `${id}-v`)}${piece(HEAD, "var(--y-skin)", `${id}-v`)}`,
    heads: (rows) => [["Head", span(rows.slice(1)), 140, 368], ["Neck", span(rows.slice(0, 1)), 254, 298]],
  }),
  face, whole,
};
