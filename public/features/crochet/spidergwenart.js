// Drawings for the Spider-Gwen design, as SVG text. Our own drawings of our own pattern; pure strings, no DOM.
import { LINE, svg, stitchDefs, uid } from "./artkit.js";
import { spiderGwen, SPOKE_EVERY } from "./spidergwen.js";
import { partRows, places } from "../../logic/crochet.js";

// The hood's lining: from the round into the back loops (it leaves the ridge) to the last round. Its web has a spoke
// every SPOKE_EVERY stitches of the last round, and the drawings count them from the same numbers as the words.
function lining() {
  const rounds = partRows(spiderGwen.parts.find((p) => p.id === "hood")).filter((r) => r.do);
  return rounds.slice(rounds.findIndex((r) => r.lead?.includes("BLO")));
}
const LINING = lining(), SPOKES = LINING.at(-1).st / SPOKE_EVERY;

const HOOD = "M300 16C196 16 124 92 104 188 98 222 74 262 76 312 78 354 120 384 182 391 250 398 350 398 418 391 480 384 522 354 524 312 526 262 502 222 496 188 476 92 404 16 300 16Z";
const OPENING = "M300 112C222 112 162 152 126 214 102 256 94 286 98 318 102 350 142 362 192 368 262 377 338 377 408 368 458 362 498 350 502 318 506 286 498 256 474 214 438 152 378 112 300 112Z";
const FACE = "M300 126C230 126 174 162 144 214 122 254 118 292 130 320 146 348 230 358 300 358 370 358 454 348 470 320 482 292 478 254 456 214 426 162 370 126 300 126Z";
const EYE = "M272 252C258 284 206 310 164 300 134 292 122 262 132 232 140 204 164 176 190 172 218 186 254 218 272 252Z";

// The head in its hood, as seen from the front.
function headFront(id) {
  const spokes = Array.from({ length: SPOKES }, (_, i) => { const a = (i / SPOKES) * Math.PI * 2; return `M300 245L${(300 + Math.cos(a) * 300).toFixed(1)} ${(245 + Math.sin(a) * 220).toFixed(1)}`; }).join("");
  const eye = `<path d="${EYE}" fill="var(--y-white)" stroke="var(--y-magenta)" stroke-width="19" stroke-linejoin="round"/>`;
  return `<clipPath id="${id}-o"><path d="${OPENING}"/></clipPath>
    <path d="${HOOD}" fill="var(--y-white)" ${LINE}/><path d="${HOOD}" fill="url(#${id}-v)"/>
    <path d="${OPENING}" fill="var(--y-magenta)" ${LINE}/>
    <g clip-path="url(#${id}-o)" fill="none" stroke="var(--y-teal)" stroke-width="4"><path d="${spokes}"/>
      <path d="M300 119C226 119 168 157 135 214 112 255 106 289 114 319 124 349 186 355 246 363 280 366 320 366 354 363 414 355 476 349 486 319 494 289 488 255 465 214 432 157 374 119 300 119Z"/></g>
    <path d="${FACE}" fill="var(--y-white)" ${LINE}/><path d="${FACE}" fill="url(#${id}-v)"/>
    ${eye}<g transform="translate(600 0) scale(-1 1)">${eye}</g>`;
}

function bodyFront(id) {
  const arm = `<g><path d="M268 408L206 444" fill="none" stroke="var(--cr-line)" stroke-width="33" stroke-linecap="round"/>
      <circle cx="184" cy="456" r="19" fill="var(--y-white)" ${LINE}/><circle cx="186" cy="436" r="9" fill="var(--y-white)" ${LINE}/>
      <path d="M268 408L206 444" fill="none" stroke="var(--y-white)" stroke-width="27" stroke-linecap="round"/>
      <path d="M222 435L203 446" fill="none" stroke="var(--y-magenta)" stroke-width="28"/>
      <path d="M229 444L206 426M220 449L197 431M212 433L219 446" fill="none" stroke="var(--y-teal)" stroke-width="3" stroke-linecap="round"/></g>`;
  const leg = `<rect x="252" y="516" width="46" height="84" rx="16" fill="var(--y-black)" ${LINE}/>
      <path d="M245 618C240 592 256 580 273 580 288 580 300 592 298 618Z" fill="var(--y-teal)" ${LINE}/>
      <path d="M240 618H298.500C299 634 290 638 270 638 248 638 236 634 240 618Z" fill="var(--y-white)" ${LINE}/>`;
  const torso = "M256 384H344C350 424 338 446 334 466 338 486 352 504 350 528 330 538 270 538 250 528 248 504 262 486 266 466 262 446 250 424 256 384Z";
  return `${leg}<g transform="translate(600 0) scale(-1 1)">${leg}</g>
    <path d="${torso}" fill="var(--y-black)" ${LINE}/><path d="${torso}" fill="url(#${id}-w)"/>
    <path d="M255 384H345L341 404 300 438 259 404Z" fill="var(--y-white)"/>
    <path d="M252 508L266 520 252 526Z" fill="var(--y-white)"/><path d="M348 508L334 520 348 526Z" fill="var(--y-white)"/>
    ${arm}<g transform="translate(600 0) scale(-1 1)">${arm}</g>`;
}

// The finished thing: { version: "head" | "body" }.
function finished({ version = "head" } = {}) {
  const id = uid(), body = version === "body";
  return svg(body ? "40 0 520 656" : "40 -22 520 440", body ? "The finished doll with its body" : "The finished head in its hood",
    `<defs>${stitchDefs(id)}</defs>${body ? bodyFront(id) : `<circle cx="300" cy="4" r="13" fill="none" stroke="var(--cr-line)" stroke-width="5"/>`}${headFront(id)}`, "cr-hero");
}

// A teardrop on its side, the same above and below, `w` half its length, the point on the right.
// at(share) = the place that share of the way round it (0 = the back, 0.5 = the point, against the clock), and which way is out.
function teardrop(x, y, w) {
  const N = 240, pts = Array.from({ length: N + 1 }, (_, i) => { const t = Math.PI * (1 + (2 * i) / N); return [x + w * Math.cos(t), y - w * Math.sin(t) * Math.abs(Math.sin(t / 2))]; });
  const run = [0];
  for (let i = 1; i <= N; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const at = (share) => {
    const i = run.findIndex((d) => d >= share * run[N]), a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)];
    return { x: pts[i][0], y: pts[i][1], out: Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2 };
  };
  return { at, path: `M${pts.filter((_, i) => i % 4 === 0).map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L")}Z` };
}

// How an eye piece is built up, round by round.
function eye() {
  const ring = (r) => `<circle cx="138" cy="96" r="${r}" fill="none" stroke="var(--cr-line)" stroke-width="2" stroke-dasharray="5 5"/>`;
  return svg("0 0 340 192", "One eye: a white teardrop with a magenta outline, the point made by the chain two in round three",
    `<path d="${teardrop(164, 96, 100).path}" fill="var(--y-magenta)" ${LINE}/><path d="${teardrop(157, 96, 74).path}" fill="var(--y-white)" ${LINE}/>${ring(36)}${ring(18)}
    <g class="cr-words onyarn"><text x="138" y="101" text-anchor="middle">R1</text><text x="138" y="128" text-anchor="middle">R2</text><text x="193" y="101" text-anchor="middle">R3</text></g>
    <g class="cr-words"><text x="26" y="101" text-anchor="middle">R4</text><path d="M42 96H62" class="cr-lead"/>
    <text x="292" y="40" text-anchor="middle">ch 2 point,</text><text x="292" y="58" text-anchor="middle">to the nose</text><path d="M284 66L268 88" class="cr-lead"/></g>`);
}

// R4 of an eye, stitch by stitch, seen from the right side. Drawn from the round's own words, so the two can't disagree.
function outline() {
  const r4 = partRows(spiderGwen.parts.find((p) => p.id === "eyes")).find((r) => r.art === "outline"), list = places(r4.do, r4.have);
  const X = 142, Y = 124, W = 94, edge = teardrop(X, Y, W), room = r4.have + list.reduce((n, p) => n + (p.space || 0), 0); // a chain takes up a stitch's room
  const point = { x: X + W, y: Y, out: 0 }, V = 0.3, incs = [];
  const near = ({ x, y, out }, d, turn = 0) => [(x + Math.cos(out + turn) * d).toFixed(1), (y + Math.sin(out + turn) * d).toFixed(1)];
  const tick = (at, turn = 0, inc = turn !== 0) => `<path d="M${near(at, 10, turn).join(" ")}L${near(at, inc ? 31 : 25, turn).join(" ")}" stroke="${inc ? "var(--y-magenta)" : "var(--cr-line)"}" stroke-width="${inc ? 7 : 4}" stroke-linecap="round"/>`;
  let st = 0, past = 0, before = 0;
  const marks = list.map((p) => {
    if (p.space) { past = p.space; before = st; return tick(point, -2 * V) + tick(point, 2 * V); }
    const inc = p.makes.length > 1, at = edge.at((++st + past) / room), [x, y] = near(at, -15);
    if (inc) incs.push(st);
    return `${inc ? tick(at, -V) + tick(at, V) : tick(at)}<text x="${x}" y="${(Number(y) + 5).toFixed(1)}" text-anchor="middle"${inc ? ` style="fill:var(--y-magenta);font-weight:800"` : ""}>${st}</text>`;
  }).join("");
  return svg("0 0 320 250", `Round 4, seen from the right side. It starts at the outer end, next to the stitch straight opposite the point, and goes against the clock. The increases are in stitches ${incs.slice(0, -1).join(", ")} and ${incs.at(-1)} of round 3. The ch-2 space comes after stitch ${before}`,
    `<path d="${edge.path}" fill="var(--y-white)" ${LINE}/><g class="cr-words onyarn">${marks}<text x="${X - 22}" y="${Y - 4}" text-anchor="middle">R3's</text><text x="${X - 22}" y="${Y + 14}" text-anchor="middle">stitches</text></g>
    <ellipse cx="${point.x - 14}" cy="${Y}" rx="7" ry="5" fill="var(--surface)" ${LINE}/><circle cx="${point.x + 27}" cy="${Y}" r="5" fill="none" stroke="var(--y-magenta)" stroke-width="3.5"/>
    <path d="M18 172A112 112 0 0 0 57 219" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/><path d="M63 224l-15-2 9-12z" fill="var(--accent)"/>
    <g class="cr-words"><text x="4" y="224">start</text>
      <text x="318" y="34" text-anchor="end">in the ch-2 space:</text><text x="318" y="52" text-anchor="end">sc, ch 1, sc</text><path d="M282 60L268 98" class="cr-lead"/>
      <path d="M252 226l-6-20M252 226l6-20" stroke="var(--y-magenta)" stroke-width="6" stroke-linecap="round"/><text x="268" y="222">= inc</text></g>`);
}

// The hood cut in half, seen from the side: how the rounds run and where the lining folds.
function hood() {
  const wall = "M62 152C62 88 108 48 166 48 190 48 206 46 222 28", low = "M62 152C62 216 108 256 166 256 190 256 206 258 222 276";
  return svg("0 0 360 300", "Side view of the hood: rounds 1 to 9 grow at the back, 10 to 17 go straight, 18 to 20 flare out at the front, and the lining folds inside to meet the head",
    `<ellipse cx="172" cy="152" rx="92" ry="80" fill="none" stroke="var(--cr-line)" stroke-width="2" stroke-dasharray="6 6"/><text class="cr-words" x="172" y="157" text-anchor="middle">head</text>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${wall}${low}" stroke="var(--cr-line)" stroke-width="15"/><path d="${wall}${low}" stroke="var(--y-white)" stroke-width="10"/>
      <path d="M226 30C230 48 220 66 206 78M226 274C230 256 220 238 206 226" stroke="var(--y-magenta)" stroke-width="9"/></g>
    <circle cx="62" cy="152" r="6" fill="var(--accent)"/>
    <g class="cr-words"><text x="50" y="148" text-anchor="end">magic</text><text x="50" y="164" text-anchor="end">ring</text>
      <text x="62" y="46" text-anchor="middle">R1–R9</text><text x="62" y="62" text-anchor="middle">grow</text>
      <text x="140" y="26" text-anchor="middle">R10–R17 straight</text>
      <text x="242" y="24">R18–R20 flare</text>
      <text x="250" y="76">R21–R24 lining,</text><text x="250" y="92">folds inside</text><path d="M246 72L226 60" class="cr-lead"/>
      <text x="290" y="157">face</text><path d="M284 152H268" class="cr-lead"/>
      <text x="242" y="284">chin marker</text></g>`);
}

// The lining from the front before it's folded: where the spokes go. They're counted along the last round, where they come
// out even; the ridge has more stitches, so they spread out toward it.
function spokes() {
  const id = uid(), last = LINING.at(-1), k = last.st / LINING[0].st, X = 240, Y = 178, RX = 136, RY = 120;
  const f = (n) => n.toFixed(1);
  const at = (i, s) => { const a = Math.PI / 2 + (i / SPOKES) * Math.PI * 2; return `${f(X + Math.cos(a) * RX * s)} ${f(Y + Math.sin(a) * RY * s)}`; };
  const oval = (s) => `M${f(X - RX * s)} ${Y}a${f(RX * s)} ${f(RY * s)} 0 1 0 ${f(2 * RX * s)} 0a${f(RX * s)} ${f(RY * s)} 0 1 0 ${f(-2 * RX * s)} 0Z`;
  const band = oval(1) + oval(k), bottom = f(Y + RY * k), arc = 0.86 * k;
  return svg("0 0 480 392", `The lining from the front, before it's folded: ${SPOKES} spokes, one every ${SPOKE_EVERY} stitches of R${last.round}, starting in line with the chin marker. Each goes straight across the magenta to the ridge, where they spread out`,
    `<defs>${stitchDefs(id)}</defs>
    <path d="${oval(1.2)}" fill="var(--y-white)" ${LINE}/><path d="${oval(1.2)}" fill="url(#${id}-v)"/>
    <path d="${band}" fill="var(--y-magenta)" fill-rule="evenodd"/><path d="${band}" fill="url(#${id}-w)" fill-rule="evenodd"/>
    <path d="${oval(k)}" fill="var(--y-white)" ${LINE}/><path d="${oval(k)}" fill="#000" fill-opacity=".2"/>
    <g fill="none" stroke-linecap="round"><path d="${oval(1)}" stroke="var(--cr-line)" stroke-width="12"/><path d="${oval(1)}" stroke="var(--y-white)" stroke-width="8"/>
      <path d="${oval(1)}" stroke="#000" stroke-opacity=".2" stroke-width="8" stroke-dasharray="2 7"/>
      <path d="${Array.from({ length: SPOKES }, (_, i) => `M${at(i, k + 0.015)}L${at(i, 0.955)}`).join("")}" stroke="var(--y-teal)" stroke-width="5"/>
      <path d="M${at(0, arc)}A${f(RX * arc)} ${f(RY * arc)} 0 0 1 ${at(1, arc)}" stroke="var(--accent)" stroke-width="3.5"/>
      <circle cx="${X}" cy="${bottom}" r="9" stroke="var(--accent)" stroke-width="3.5"/></g>
    <circle cx="${X}" cy="${f(Y + RY * 1.1)}" r="7" fill="var(--accent)" stroke="var(--y-white)" stroke-width="2"/>
    <g class="cr-words big onyarn"><text x="${X}" y="${Y + 6}" text-anchor="middle">${SPOKES} spokes</text>
      <text x="${X - 10}" y="${Y + 62}" text-anchor="end">${SPOKE_EVERY} sts</text><text x="${X + 12}" y="${Y + 62}">start</text><path d="M${X + 22} ${Y + 68}L${X + 9} ${f(Y + RY * k - 9)}" class="cr-lead"/></g>
    <g class="cr-words big"><text x="8" y="30">ridge</text><path d="M64 36L138 88" class="cr-lead"/>
      <text x="472" y="30" text-anchor="end">last round</text><path d="M404 38L314 112" class="cr-lead"/>
      <text x="${X}" y="384" text-anchor="middle">chin marker</text><path d="M${X} 362V${f(Y + RY * 1.1 + 10)}" class="cr-lead"/></g>`);
}

// A close-up of the lining between four spokes, the ridge at the top: a V in each gap where R22 and R23 meet, its point
// half a round toward the last round. It narrows toward the last round, as the lining does.
function ring() {
  const id = uid(), k = LINING.at(-1).st / LINING[0].st, top = 74, H = 44, bottom = top + LINING.length * H, X = 268, GAP = 92;
  const p = (o, y) => `${(X + o * GAP * (1 - ((1 - k) * (y - top)) / (bottom - top))).toFixed(1)} ${y}`; // o gaps from the middle
  const yR = top + 2 * H, yV = yR + H / 2; // the ring, where the 2nd and 3rd rounds meet, and the points of the Vs
  const strip = (o, y1, y2) => `M${p(-o, y1)}L${p(o, y1)}L${p(o, y2)}L${p(-o, y2)}Z`;
  const loops = (y, fill) => { const [a] = p(-2, y).split(" "), [b] = p(2, y).split(" "), n = Math.round((b - a) / 15);
    return Array.from({ length: n + 1 }, (_, i) => `<circle cx="${(+a + ((b - a) * i) / n).toFixed(1)}" cy="${y}" r="7" fill="${fill}" stroke="var(--cr-line)" stroke-width="2"/>`).join(""); };
  const vs = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5].map((o, i) => `${i ? "L" : "M"}${p(o, i % 2 ? yV : yR)}`).join("");
  return svg("0 0 480 336", `A close-up of the lining between four spokes, the ridge at the top. The ring is a V in each gap, starting where R${LINING[1].round} and R${LINING[2].round} meet, its point half a round toward the last round. For each V the needle comes out beside a spoke and goes in at the point, twice`,
    `<defs>${stitchDefs(id)}</defs>
    <path d="${strip(2.12, top - 30, top)}" fill="var(--y-white)" ${LINE}/><path d="${strip(2.12, top - 30, top)}" fill="url(#${id}-v)"/>
    <path d="${strip(2, top, bottom)}" fill="var(--y-magenta)" ${LINE}/><path d="${strip(2, top, bottom)}" fill="url(#${id}-w)"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${[1, 2, 3].map((r) => `M${p(-2, top + r * H)}L${p(2, top + r * H)}`).join("")}" stroke="#fff" stroke-opacity=".3" stroke-width="2"/>
      <path d="${[-1.5, -0.5, 0.5, 1.5].map((o) => `M${p(o, bottom - 4)}L${p(o, top + 4)}`).join("")}" stroke="var(--y-teal)" stroke-width="5"/>
      <path d="${vs}" stroke="var(--y-teal)" stroke-width="5"/>
      <circle cx="${p(-0.5, yR).split(" ")[0]}" cy="${yR}" r="9" stroke="var(--accent)" stroke-width="3.5"/><circle cx="${p(0.5, yR).split(" ")[0]}" cy="${yR}" r="9" stroke="var(--accent)" stroke-width="3.5"/></g>
    <circle cx="${p(0, yV).split(" ")[0]}" cy="${yV}" r="7" fill="var(--accent)"/>
    ${loops(top, "var(--y-white)")}${loops(bottom, "var(--y-magenta)")}
    <g class="cr-words big">${LINING.map((r, i) => `<text x="8" y="${top + i * H + H / 2 + 8}">R${r.round}</text>`).join("")}
      <text x="8" y="${top - 12}">ridge</text>
      <text x="${X}" y="${bottom + 38}" text-anchor="middle">last round: the face side</text>
      <circle cx="134" cy="${bottom + 70}" r="9" fill="none" stroke="var(--accent)" stroke-width="3.5"/><text x="150" y="${bottom + 77}">needle out</text>
      <circle cx="294" cy="${bottom + 70}" r="7" fill="var(--accent)"/><text x="308" y="${bottom + 77}">needle in</text></g>`);
}

// Folding the lining in, the hood cut in half and seen from the side. Now the magenta sticks out of the front; folded,
// it bends back at the ridge and lines the opening, its web facing in.
function fold() {
  const wall = "M34 140C34 78 66 42 112 42H160C170 42 178 38 186 28M34 140C34 202 66 238 112 238H160C170 238 178 242 186 252";
  const hood = `<path d="${wall}" stroke="var(--cr-line)" stroke-width="17"/><path d="${wall}" stroke="var(--y-white)" stroke-width="12"/>`;
  const lin = (d) => `<path d="${d}" stroke="var(--cr-line)" stroke-width="15"/><path d="${d}" stroke="var(--y-magenta)" stroke-width="10"/><path d="${d}" stroke="var(--y-teal)" stroke-width="3" stroke-dasharray="4 6"/>`;
  return svg("0 0 480 300", "Folding the lining in, the hood cut in half and seen from the side. Now the magenta sticks out of the front. Folded, it bends back at the ridge and lines the opening, the web facing in",
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${hood}${lin("M188 30C206 34 220 48 226 68M188 250C206 246 220 232 226 212")}
      <path d="M230 86C226 110 196 118 180 105" stroke="var(--accent)" stroke-width="3.5"/><path d="M232 150H254" stroke="var(--accent)" stroke-width="3.5"/>
      <g transform="translate(250 0)">${hood}${lin("M186 34C186 54 174 70 154 78M186 246C186 226 174 210 154 202")}</g></g>
    <path d="M173 100L185 102L178 112Z M264 150L253 143V157Z" fill="var(--accent)"/>
    <g class="cr-words big"><text x="174" y="24" text-anchor="end">ridge</text><text x="424" y="24" text-anchor="end">ridge</text>
      <text x="112" y="290" text-anchor="middle">now: sticks out</text><text x="362" y="290" text-anchor="middle">folded in</text></g>`);
}

// R18 laid out like a clock: where the increases go.
function flare() {
  const at = (st, r) => { const a = Math.PI / 2 + (st / 54) * Math.PI * 2; return [150 + Math.cos(a) * r, 150 + Math.sin(a) * r]; };
  const incs = [8, 11, 24, 31, 44, 47];
  const ticks = Array.from({ length: 54 }, (_, i) => {
    const on = incs.includes(i + 1), [x1, y1] = at(i + 0.5, 88), [x2, y2] = at(i + 0.5, on ? 112 : 99);
    return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${on ? "var(--y-magenta)" : "var(--cr-line)"}" stroke-width="${on ? 7 : 3}" stroke-linecap="round"/>`;
  }).join("");
  return svg("0 0 300 316", "Round 18 as a clock: it starts at the bottom centre under the chin. Increases are in stitches 8 and 11, 24 and 31, 44 and 47",
    `<circle cx="150" cy="150" r="80" fill="var(--y-white)" ${LINE}/>${ticks}
    <path d="M150 238l-8 14h16z" fill="var(--accent)"/>
    <g class="cr-words onyarn"><text x="150" y="146" text-anchor="middle">looking into</text><text x="150" y="164" text-anchor="middle">the opening</text></g>
    <g class="cr-words"><text x="150" y="272" text-anchor="middle">start of R18 = chin</text>
      <text x="150" y="24" text-anchor="middle">top: 24 and 31</text>
      <text x="4" y="304">corner: 8 and 11</text><text x="296" y="304" text-anchor="end">corner: 44 and 47</text></g>`);
}

// Where the eyes sit on the face.
function face() {
  const id = uid();
  return svg("60 0 480 430", "Eye placement: points toward the nose and three stitches apart, centred on the middle of the head, top edges slanting up and out",
    `<defs>${stitchDefs(id)}</defs>${headFront(id)}
    <path d="M110 250H490" fill="none" stroke="var(--y-teal)" stroke-width="3" stroke-dasharray="8 7"/>
    <path d="M284 226V274M316 226V274" fill="none" stroke="var(--y-teal)" stroke-width="4" stroke-linecap="round"/>
    <g class="cr-words big onyarn"><text x="300" y="210" text-anchor="middle">3 sts</text><text x="300" y="302" text-anchor="middle">R12 | R13</text></g>
    <g class="cr-words big"><text x="300" y="422" text-anchor="middle">hood marker under the chin</text></g>`);
}

// The legs from above, about to be joined.
function join() {
  const leg = (x, label) => `<path d="M${x} 60C${x + 46} 60 ${x + 50} 104 ${x + 44} 150 ${x + 38} 188 ${x - 38} 188 ${x - 44} 150 ${x - 50} 104 ${x - 46} 60 ${x} 60Z" fill="var(--y-black)" ${LINE}/><ellipse cx="${x}" cy="126" rx="24" ry="40" fill="var(--surface-2)" ${LINE}/>
    <text class="cr-words" x="${x}" y="131" text-anchor="middle">${label}</text>`;
  return svg("0 0 360 252", "The two legs from above, side by side with toes to the front. The inner stitches are marked and joined by one chain, and the round goes all the way round both",
    `${leg(112, "1st")}${leg(248, "2nd")}
    <path d="M159 128H201" stroke="var(--accent)" stroke-width="9" stroke-linecap="round"/>
    <circle cx="158" cy="128" r="7" fill="var(--accent)"/><circle cx="202" cy="128" r="7" fill="var(--accent)"/>
    <g class="cr-words"><text x="180" y="30" text-anchor="middle">front (toes)</text><text x="180" y="112" text-anchor="middle">ch 1</text><text x="180" y="244" text-anchor="middle">back: your round starts here</text><path d="M180 226V150" class="cr-lead"/></g>`);
}

// Where each piece is sewn on.
function whole() {
  const id = uid();
  return svg("0 4 600 660", "Assembly: the neck goes under the hood behind the chin, the arms at body round 17, white patches on the hips",
    `<defs>${stitchDefs(id)}</defs>${bodyFront(id)}${headFront(id)}
    <g class="cr-words huge"><text x="430" y="520">neck under</text><text x="430" y="550">the hood</text><path d="M424 506L338 404" class="cr-lead"/>
      <text x="14" y="534">arms at</text><text x="14" y="564">body R17</text><path d="M124 522L250 428" class="cr-lead"/>
      <text x="430" y="620">hip patch</text><path d="M424 606L350 524" class="cr-lead"/></g>`);
}

export const ART = { finished, eye, outline, hood, flare, spokes, ring, fold, face, join, whole };
