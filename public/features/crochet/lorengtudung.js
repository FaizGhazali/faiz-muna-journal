// The Loreng Soldier with a tudung (headscarf), small or medium: the female version. Our own pattern, written from scratch.
// Pure data, like lorengsoldier.js, which has everything the two share (boots, uniform, arms, badge). Hers are: a head two
// rounds taller, in the tudung's colour up to a ridge under the chin; the tudung, sewn to that ridge; a beret one round
// bigger to go over it; and her face. No ears, they're under the tudung.
// What one piece says about another (the ridge, what's left free, the edge) is worked out from the rounds by fitOf().
import { ALL, SIZES as HIS, lorengSoldier, piecesFor, sewingFor, pieceId, bodyEnd, rounds, tilt, TOGETHER } from "./lorengsoldier.js";

const STUFF = "Push a tight roll of stuffing down through the neck, half in the body and half in the head. That's what stops it wobbling. Then stuff the head firmly, cheeks first, until it's nice and round.";
// Her head is his with the neck and the part under the chin in moss green. Its last increase round is worked in the back
// loops, in skin, which leaves the ridge, and there are two more straight rounds so the tudung's edge fits above the eyes.
function headFor(his) {
  const at = his.head.findIndex((r) => r.n > 1), [neck, ...grow] = his.head.slice(0, at), jaw = grow.pop(), end = bodyEnd(his);
  return [
    { ...neck, yarn: "moss", note: `The neck. Change to moss green on the last yarn over of R${end}. The front loops left behind are for the collar.` },
    ...grow,
    { ...jaw, yarn: "skin", lead: "In <b>BLO</b>:", note: `The face starts here. Change to skin on the last yarn over of R${end + at - 1}. The front loops left behind make the ridge the tudung is sewn to.` },
    { ...his.head[at], n: his.head[at].n + 2, note: "Back to both loops." },
    ...his.head.slice(at + 1).map((r) => (r.text ? { text: STUFF } : r)),
  ];
}
// The tudung starts like the beret, with the same flat circle.
const crown = (his, n) => his.beret.slice(0, n).map((r) => (r.start ? { ...r, yarn: "moss" } : r));
const TRY = "Try it on over the tudung. It should go on easily and just hold. Loose? Work one more round with 6 decreases.";
const EDGE = "The edge. From here it turns under.";
const BAND = "The band.";

const SMALL = {
  ...HIS.small, k: "ts",
  head: headFor(HIS.small),
  tudung: {
    top: [...crown(HIS.small, 7), { do: ALL, st: 42, n: 2 }],
    rows: [ // flat, round the back from one side of the face to the other
      { do: "34 sc", st: 34, from: 34 },
      { do: "dec, 30 sc, dec", st: 32 },
      { do: ALL, st: 32, n: 4 },
      { do: "3 sc, dec, (6 sc, dec) x 3, 3 sc", st: 28 },
      { do: "2 sc, dec, (5 sc, dec) x 3, 3 sc", st: 24 },
    ],
  },
  beret: [
    ...HIS.small.beret.slice(0, 9),
    { do: "4 sc, inc, (8 sc, inc) x 5, 4 sc", st: 60 },
    { do: ALL, st: 60, note: EDGE },
    { do: "(8 sc, dec) x 6", st: 54 },
    { do: "4 sc, dec, (7 sc, dec) x 5, 3 sc", st: 48, note: TRY },
    { do: ALL, st: 48, n: 2, note: BAND },
  ],
  tail: { ...HIS.small.tail, beret: "40 cm", tudung: "45 cm" },
  put: { eyes: [27, 28], apart: 4, mm: 6, smile: 26, wide: 2, cheeks: 26, tilt: 1, arms: 18, front: [13, 18] },
};

const MEDIUM = {
  ...HIS.medium, k: "tm",
  head: headFor(HIS.medium),
  tudung: {
    top: [...crown(HIS.medium, 9), { do: ALL, st: 54, n: 2 }],
    rows: [
      { do: "44 sc", st: 44, from: 44 },
      { do: "dec, 40 sc, dec", st: 42 },
      { do: ALL, st: 42, n: 6 },
      { do: "4 sc, dec, (8 sc, dec) x 3, 6 sc", st: 38 },
      { do: "4 sc, dec, (7 sc, dec) x 3, 5 sc", st: 34 },
    ],
  },
  beret: [
    ...HIS.medium.beret.slice(0, 12),
    { do: "(11 sc, inc) x 6", st: 78 },
    { do: ALL, st: 78, n: 2, note: EDGE },
    { do: "(11 sc, dec) x 6", st: 72 },
    { do: "5 sc, dec, (10 sc, dec) x 5, 5 sc", st: 66 },
    { do: "(9 sc, dec) x 6", st: 60, note: TRY },
    { do: ALL, st: 60, n: 2, note: BAND },
  ],
  tail: { ...HIS.medium.tail, beret: "50 cm", tudung: "60 cm" },
  put: { eyes: [38, 39], apart: 5, mm: 8, smile: 36, wide: 3, cheeks: 37, tilt: 2, arms: 26, front: [19, 26] },
};

export const SIZES = { small: SMALL, medium: MEDIUM };

/** How the tudung meets the head: the ridge's round and loops, the round the beret sits on (`band`), the first row and how
 *  many there are (`high`), the stitches left free over the face (`free`) and the loops left free at the chin, the edge's stitches. */
export function fitOf(z) {
  const { top, rows } = z.tudung, full = top.at(-1), at = z.head.findIndex((r) => r.yarn === "skin"), loops = z.head[at - 1].st;
  const free = full.st - rows[0].st, chin = loops - rows.at(-1).st, high = rounds(rows);
  return { ridge: bodyEnd(z) + at, loops, band: rounds(top) - full.n + 1, first: rounds(top) + 1, high, free, chin, edge: free + chin + 2 * high };
}

function tudungFor(z) {
  const { top, rows } = z.tudung, f = fitOf(z), above = f.high - (z.put.eyes[0] - f.ridge); // rounds from the eyes to the opening's top
  return {
    id: pieceId(z, "tudung"), name: "Tudung", hook: "2.5 mm", art: "tudung",
    intro: "A cap that comes down over the back and sides, with an opening for the face. You make it on its own, then sew it to the ridge under the chin. The beret hides the top, so only the edge round the face has to look neat.",
    rows: [
      ...top.slice(0, -1),
      { ...top.at(-1), note: `Try it on. It should slip on easily, with its edge ${above - 1} or ${above} rounds above the eyes.` },
      { ...rows[0], lead: "<b>Rows from here</b>, to leave an opening for the face:", note: `Leave the last ${f.free} stitches alone. They're the top of the opening.` },
      { ...rows[1], lead: "<b>Ch 1 and turn</b>, now and before every row:", note: "In rows, work the decreases through both loops." },
      ...rows.slice(2, -1),
      { ...rows.at(-1), note: "One stitch for each loop it's sewn to." },
      { text: `Fasten off with a <b>${z.tail.tudung} tail</b> for sewing.` },
      { text: `Find the ridge on the head, the loops left at R${f.ridge}. Put a pin on each side of the <b>${f.chin} loops in the middle of the front</b>, ${f.chin / 2} each side of the point between the eyes. They stay free: that's the chin.` },
      { art: "sew", text: "Pull the tudung on with its opening to the front. Pin its two front corners next to your pins, then pin the last row along the ridge, one stitch to each loop. Whip-stitch it on, all round the back." },
      { do: `${f.edge} sl st`, st: f.edge, from: f.edge, lead: "<b>The edge.</b> Join moss green at the chin with the face toward you. Round the opening:", note: `${f.chin} in the free loops, ${f.high} up the ends of the rows, ${f.free} along the top, ${f.high} down the other side. Snug along the top, loose down the sides.` },
      { text: "Fasten off. Catch the edge to the head with a few hidden stitches at the forehead and the cheeks, so it hugs the face." },
      { text: "Optional, a fold in the cloth: in moss green, chain-stitch one curved line down each side, 3 stitches behind the edge." },
    ],
  };
}

function partsFor(z) {
  const all = piecesFor(z), sew = sewingFor(z, { to: "tudung", arms: "at the sides" }), f = fitOf(z);
  const head = { ...all.head, intro: "Straight on from the body, so there's no head to sew on. The neck and the part under the chin are moss green, so the tudung goes right down into the collar. The rest ends up under the tudung, so only the face has to look perfect." };
  const together = {
    id: pieceId(z, "together"), ...TOGETHER,
    rows: [
      { text: `Pull the beret over the tudung. At the front its band sits on the tudung's R${f.band}, so R${f.band + 1} shows under it. ${tilt(z)}, level with the top of the face.` },
      sew.pin, sew.flop, sew.badge, sew.smile,
      { text: "Eyelashes, in black split to 2 strands: two short stitches at the outer corner of each eye, going up and out." },
      { text: `Cheeks, in pink: two short stitches, one under the other, just below the outer side of each eye, over R${z.put.cheeks}. A little blusher on a cotton bud works too.` },
      sew.arms, sew.front, ...sew.hang, sew.done,
    ],
  };
  return [all.legs, all.body, head, all.belt, all.collar, tudungFor(z), all.arms, all.beret, all.badge, together];
}

const small = partsFor(SMALL), medium = partsFor(MEDIUM), ids = (parts) => parts.map((p) => p.id);
const yarn = (id, small, medium) => ({ ...lorengSoldier.yarns.find((y) => y.id === id), need: { small, medium } });

export const lorengTudung = {
  ...lorengSoldier, // the same tools, gauge, stitches, basics and care
  id: "loreng-soldier-tudung",
  name: "Loreng Soldier with Tudung",
  look: "Female, with tudung",
  blurb: "A little soldier in loreng (camouflage) and a tudung (headscarf), with a floppy beret on top. Make her small for a bag, or medium for a desk.",
  credit: "Our own pattern, written from scratch to go with the Loreng Soldier.",

  versions: [
    { id: "small", name: "Small", size: "about 12 cm tall", time: "5 to 7 hours", parts: ids(small) },
    { id: "medium", name: "Medium", size: "about 16 cm tall", time: "9 to 11 hours", parts: ids(medium) },
  ],

  yarns: [
    lorengSoldier.yarns.find((y) => y.id === "loreng"),
    { id: "moss", name: "Moss green", hex: "#75864f", need: { small: "9 g (about 22 m)", medium: "14 g (about 36 m)" } },
    yarn("green", "8 g (about 21 m)", "14 g (about 37 m)"),
    yarn("skin", "7 g (about 17 m)", "11 g (about 29 m)"),
    lorengSoldier.yarns.find((y) => y.id === "black"),
    lorengSoldier.yarns.find((y) => y.id === "yellow"),
    { id: "pink", name: "Pink", hex: "#e29a94", need: { small: "a scrap, for the cheeks", medium: "a scrap, for the cheeks" } },
  ],
  yarnNote: "5-ply milk cotton, or a DK (8-ply) cotton blend. Loreng is a multicolour camouflage yarn; pick one with short colour changes. The tudung can be any plain colour; a shade lighter than the beret shows up best. Amounts are a little generous so you don't run out.",

  parts: [...small, ...medium],

  fixes: [
    { q: "The tudung is too loose or too tight", a: "Use a hook half a size smaller or bigger, for the tudung only. The counts stay the same." },
    { q: "The tudung's last row doesn't match the ridge", a: "Pin both front corners first, then the middle of the back, and ease the rest in between. A stitch or two more or less at the back doesn't show." },
    { q: "The edge stands away from the face", a: "Work the sl st edge again a bit tighter along the top, and add hidden stitches from the edge into the head at the cheeks." },
    { q: "The opening isn't in the middle", a: "Go by the eyes, not by the rounds: the corners of the opening should be the same distance from each eye. Unpick the sewing along the ridge and turn the tudung a stitch or two." },
    ...lorengSoldier.fixes,
  ],
};
