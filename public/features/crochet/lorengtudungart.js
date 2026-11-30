// Drawings for the Loreng Soldier with a tudung, as SVG text: her head, the tudung, and how it's sewn on. The uniform, the
// beret and the drawings both soldiers have come from lorengsoldierart.js. Pure strings, no DOM.
import { LINE, svg, uid } from "./artkit.js";
import { defs, piece, mirror, body, flap, beret, artFor, lookup, span, NECK } from "./lorengsoldierart.js";
import { lorengTudung, SIZES, fitOf } from "./lorengtudung.js";

const { sizeOf, rowsOf } = lookup(lorengTudung, SIZES);
const MOSS = "var(--y-moss)", SKIN = "var(--y-skin)", BLACK = "var(--y-black)";

const HEAD = "M250 20C324 20 375 72 375 143 375 209 322 262 250 262 178 262 125 209 125 143 125 72 176 20 250 20Z";
const UNDER = "M100 196C170 264 330 264 400 196V290H100Z"; // below the ridge, for the bare head
const TUDUNG = "M250 8C331 8 388 64 388 140 388 212 331 268 250 268 169 268 112 212 112 140 112 64 169 8 250 8Z";
const OPENING = "M250 110C297 110 327 121 337 149 346 179 337 211 309 231 292 243 272 246 250 246 228 246 208 243 191 231 163 211 154 179 163 149 173 121 203 110 250 110Z";
const both = (one) => `${one}<g transform="translate(500 0) scale(-1 1)">${one}</g>`; // the same on the other side
const line = (d, style) => `<path d="${d}" fill="none" stroke-linecap="round" ${style}/>`;

// Eyes with lashes, pink cheeks and a smile.
const FACE = `${both(`${line("M197 170L186 161M193 180L180 176", `stroke="${BLACK}" stroke-width="4.5"`)}<circle cx="210" cy="182" r="17" fill="${BLACK}"/>${line("M182 209H201M185 217H199", `stroke="var(--y-pink)" stroke-width="5.5"`)}`)}
  <circle cx="205" cy="176" r="5" fill="#fff"/><circle cx="285" cy="176" r="5" fill="#fff"/>
  ${line("M236 211C242 222 258 222 264 211", `stroke="${BLACK}" stroke-width="5"`)}`;

// The edge round the face: a line of slip stitches.
const edge = `${line(OPENING, `stroke="var(--cr-line)" stroke-width="11"`)}${line(OPENING, `stroke="${MOSS}" stroke-width="7"`)}${line(OPENING, `stroke="#fff" stroke-opacity=".3" stroke-width="3.5" stroke-dasharray="3 8"`)}`;

// Her head with the tudung on. The soft lines are the folds down the sides and under the chin.
function head(id) {
  const soft = (d) => line(d, `stroke="#000" stroke-opacity=".2" stroke-width="3.5"`);
  return `${piece(TUDUNG, MOSS, `${id}-v`)}${both(soft("M150 96C122 138 122 196 170 244M134 190C142 222 170 248 212 259"))}${soft("M226 254C240 261 260 261 274 254")}
    <path d="${OPENING}" fill="${SKIN}"/><path d="${OPENING}" fill="url(#${id}-v)"/>${edge}${FACE}`;
}
const doll = (id) => `${body(id)}${head(id)}${flap(id)}${mirror(flap, id)}<g transform="translate(-16 -64) scale(1.067)">${beret(id)}</g>`; // the collar lies over the tudung; the beret is one round bigger

// Neck and head before anything is sewn on: moss green up to the ridge, then skin.
const bare = (id) => `${piece(NECK, MOSS, `${id}-v`)}${piece(HEAD, SKIN, `${id}-v`)}<clipPath id="${id}-h"><path d="${HEAD}"/></clipPath>
  <g clip-path="url(#${id}-h)">${piece(UNDER, MOSS, `${id}-v`)}</g><path d="${HEAD}" fill="none" ${LINE}/>`;

// Where the eyes go on the bare head, with the ridge, the loops that stay free and where the tudung's edge will be.
function face({ version } = {}) {
  const id = uid(), z = SIZES[sizeOf(version)], p = z.put, f = fitOf(z);
  return svg("40 0 520 312", `Face placement: eyes between rounds ${p.eyes.join(" and ")}, ${p.apart} stitches apart, the smile over round ${p.smile}. The ridge is at round ${f.ridge}; ${f.chin} of its loops stay free at the chin`, `${defs(id)}${bare(id)}${FACE}
    ${line(OPENING, `stroke="${MOSS}" stroke-width="5" stroke-dasharray="10 8"`)}
    <path d="M210 182V142M290 182V142M214 147H286" fill="none" stroke="var(--accent)" stroke-width="3"/>
    ${line("M212 240C236 246 264 246 288 240", `stroke="var(--accent)" stroke-width="6"`)}
    <g class="cr-words big onyarn"><text x="250" y="171" text-anchor="middle">${p.apart} sts</text></g>
    <g class="cr-words big"><text x="412" y="92">tudung's edge</text><path d="M406 88L338 140" class="cr-lead"/>
      <text x="412" y="170">eyes</text><text x="412" y="194" class="cr-dim">R${p.eyes[0]} | R${p.eyes[1]}</text><path d="M406 176L320 182" class="cr-lead"/>
      <text x="412" y="250">smile <tspan class="cr-dim">R${p.smile}</tspan></text><path d="M406 242L274 217" class="cr-lead"/>
      <text x="48" y="248">ridge</text><text x="48" y="272" class="cr-dim">R${f.ridge}</text><path d="M96 238L146 220" class="cr-lead"/>
      <text x="250" y="302" text-anchor="middle">chin: ${f.chin} loops stay free</text><path d="M250 282V250" class="cr-lead"/></g>`);
}

// The tudung on its own, from the front: a cap that turns into rows, open for the face.
function tudung({ version } = {}) {
  const id = uid(), z = SIZES[sizeOf(version)], f = fitOf(z), rows = rowsOf(sizeOf(version), "tudung"), upTo = (a, b) => span(rows.filter((r) => r.round >= a && r.round < b));
  const cap = "M84 236C70 120 108 36 180 36 252 36 290 120 276 236 262 246 238 251 208 252L212 236 226 218 230 174 222 152 208 136H152L138 152 130 174 134 218 148 236 152 252C122 251 98 246 84 236Z";
  return svg("0 0 360 300", `The tudung from the front: rounds ${upTo(1, f.band)} are a flat circle, ${upTo(f.band, f.first)} go straight, then ${f.high} rows leave an opening for the face. ${f.free} stitches stay free above it`, `${defs(id)}
    <path d="M140 140H220L234 180 230 224 212 244C196 248 164 248 148 244L130 224 126 180Z" fill="var(--surface-2)"/>${piece(cap, MOSS, `${id}-v`)}
    ${line("M96 110C150 100 210 100 264 110M85 140H148M212 140H275", `stroke="#000" stroke-opacity=".34" stroke-width="2" stroke-dasharray="5 5"`)}
    ${line("M86 238C100 247 124 252 150 252M274 238C260 247 236 252 210 252", `stroke="var(--accent)" stroke-width="4"`)}
    <g class="cr-words"><text x="4" y="36">${upTo(1, f.band)} grow</text><path d="M62 42L112 74" class="cr-lead"/>
      <text x="356" y="72" text-anchor="end">${upTo(f.band, f.first)}</text><text x="356" y="90" text-anchor="end">straight</text><path d="M304 92L258 122" class="cr-lead"/>
      <text x="180" y="164" text-anchor="middle">${f.free} sts</text><text x="180" y="182" text-anchor="middle">left free</text><path d="M180 150V139" class="cr-lead"/>
      <text x="4" y="166">${upTo(f.first, f.first + f.high)}</text><text x="4" y="184">rows</text><path d="M66 172L96 184" class="cr-lead"/>
      <text x="4" y="282">last row: sewn to the ridge</text><path d="M96 268L112 252" class="cr-lead"/>
      <text x="356" y="282" text-anchor="end">gap: the chin</text><path d="M276 268L186 246" class="cr-lead"/></g>`);
}

// The tudung on the head, from the side: which rounds go where and where it's sewn.
function sew({ version } = {}) {
  const id = uid(), z = SIZES[sizeOf(version)], f = fitOf(z), rows = rowsOf(sizeOf(version), "tudung"), upTo = (a, b) => span(rows.filter((r) => r.round >= a && r.round < b));
  const skull = "M186 42C238 42 278 82 278 132 278 182 238 220 186 220 134 220 94 182 94 132 94 82 134 42 186 42Z";
  return svg("0 0 360 290", `The tudung on the head, from the side. It is sewn along the ridge at round ${f.ridge}, all round the back. The neck and the part under the chin are already moss green`, `${defs(id)}
    ${piece("M96 288C100 250 132 232 186 232 240 232 272 250 276 288Z", `url(#${id}-m)`, `${id}-v`)}${piece("M156 206H216V240H156Z", MOSS, `${id}-v`)}
    ${piece("M124 250C130 232 152 226 186 226 220 226 242 232 248 250 214 262 158 262 124 250Z", `url(#${id}-n)`, `${id}-v`)}
    ${piece(skull, SKIN, `${id}-v`)}<clipPath id="${id}-s"><path d="${skull}"/></clipPath><g clip-path="url(#${id}-s)">${piece("M80 184C150 194 230 194 290 180V230H80Z", MOSS, `${id}-v`)}</g><path d="${skull}" fill="none" ${LINE}/>
    <ellipse cx="271" cy="138" rx="7" ry="11" fill="${BLACK}"/>
    ${piece("M277 86H262C257 101 255 116 255 130 255 150 257 170 260 185 210 194 150 194 102 185A101 99 0 1 1 277 86Z", MOSS, `${id}-v`)}
    ${line("M85 96C130 74 220 62 284 66", `stroke="var(--y-green)" stroke-width="5" stroke-dasharray="10 8"`)}
    ${line("M260 185C210 194 150 194 102 185", `stroke="var(--accent)" stroke-width="5" stroke-dasharray="9 7"`)}
    <g class="cr-words onyarn"><text x="172" y="140" text-anchor="middle">${upTo(f.first, f.first + f.high)}</text></g>
    <g class="cr-words"><text x="356" y="30" text-anchor="end">the beret will sit here</text><path d="M300 36L276 60" class="cr-lead"/>
      <text x="356" y="128" text-anchor="end">face</text><path d="M322 126L286 128" class="cr-lead"/>
      <text x="356" y="196" text-anchor="end">chin, ${f.chin}</text><text x="356" y="214" text-anchor="end">loops free</text><path d="M298 194L272 184" class="cr-lead"/>
      <text x="4" y="206">sew along</text><text x="4" y="224">the ridge, R${f.ridge}</text><path d="M62 192L108 188" class="cr-lead"/>
      <text x="4" y="30">${upTo(1, f.band)} on top</text><path d="M84 36L128 52" class="cr-lead"/></g>`);
}

// Where everything goes.
function whole({ version } = {}) {
  const id = uid(), z = SIZES[sizeOf(version)], p = z.put, f = fitOf(z);
  return svg("-110 -150 740 780", "Assembly: the beret tilted over the tudung, its badge above the right eye and its top caught down on the left, lashes and cheeks, arms at the sides, belt and shirt front", `${defs(id)}${doll(id)}
    <g class="cr-words huge"><text x="-100" y="-96">catch the top</text><text x="-100" y="-62">down here</text><path d="M-10-50L44 44" class="cr-lead"/>
      <text x="430" y="-96">badge above</text><text x="430" y="-62">this eye</text><path d="M424-76L374-4" class="cr-lead"/>
      <text x="440" y="82">tudung's R${f.band + 1}</text><text x="440" y="116">shows here</text><path d="M434 90L330 108" class="cr-lead"/>
      <text x="440" y="196">lashes and</text><text x="440" y="230">cheeks, R${p.cheeks}</text><path d="M434 204L338 208" class="cr-lead"/>
      <text x="440" y="306">arms at the</text><text x="440" y="340">sides, R${p.arms}</text><path d="M434 300L346 290" class="cr-lead"/>
      <text x="-100" y="340">shirt front</text><path d="M44 332L240 320" class="cr-lead"/>
      <text x="-100" y="600">belt</text><path d="M-36 590L190 398" class="cr-lead"/></g>`);
}

export const ART = {
  ...artFor({
    design: lorengTudung, sizes: SIZES, doll, what: "The finished soldier: loreng uniform, moss green tudung, dark green beret with a yellow badge, black boots",
    box: { x: 34, y: -130, w: 396 }, pair: [-24, 298, 0.75], neck: "moss", sky: 2, bare,
    heads: (rows) => [["Head", span(rows.filter((r) => r.yarn === "skin")), 120, 368], ["Neck and chin", span(rows.filter((r) => r.yarn === "moss")), 246, 306]],
  }),
  face, tudung, sew, whole,
};
