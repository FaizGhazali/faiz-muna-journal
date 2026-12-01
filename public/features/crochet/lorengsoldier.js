// The Loreng Soldier amigurumi (loreng = camouflage), small or medium. Our own pattern, written from scratch.
// Pure data: the shape is described in logic/crochet.js, and tests/crochet.test.mjs adds up every round.
// Both sizes use the same yarn and hook; the small one just has fewer stitches. SMALL and MEDIUM hold each size's
// rounds and measurements, partsFor() the words they share. The round numbers named in the words are tested too.
import { STITCH, BASICS, TERMS } from "./stitches.js";

export const ALL = "sc in each st";
const SOLE = "This ridge is the edge of the sole.";
const PATCHES = "Don't try to match the two legs. Patches that fall anywhere are what makes it look like loreng.";
const HOLE = "Don't pull the ring quite shut. The little hole is the middle of the badge.";
const SHIFT = "The increases shift on every other round so it stays round, not six-sided.";
const EYES = { eyes: true }; // where the safety eyes go in: partsFor() writes the words from `put`

const SMALL = {
  k: "s", hang: true, // it hangs from a bag
  legs: [
    { do: "6 sc in magic ring", st: 6, start: true, yarn: "black" },
    { do: "inc x 6", st: 12 },
    { do: ALL, st: 12, lead: "In <b>BLO</b>:", note: SOLE },
    { do: ALL, st: 12 },
    { do: ALL, st: 12, n: 5, yarn: "loreng", note: PATCHES },
  ],
  body: [
    { do: "12 sc, sc, 12 sc, sc", st: 26, from: 26, yarn: "loreng", lead: "<b>Ch 1.</b> Hold the legs side by side and join into the 1st leg, in the stitch after its last one:", art: "join",
      note: "That's 12 round the 1st leg, 1 in the ch, 12 round the 2nd leg, 1 in the other side of the ch. Your round now starts at the <b>centre back</b>, and the sc in the ch halfway round is the <b>centre front</b>." },
    { do: ALL, st: 26 },
    { do: "(11 sc, dec) x 2", st: 24, note: "The waist." },
    { do: ALL, st: 24, lead: "In <b>BLO</b>:", note: "The front loops left behind are for the belt." },
    { do: ALL, st: 24, n: 4 },
    { text: "Close the gap between the legs with the 1st leg's tail. Stuff the hips and tummy firmly." },
    { do: "(2 sc, dec) x 6", st: 18, note: "The shoulders." },
    { do: "(sc, dec) x 6", st: 12 },
    { text: "Stuff right up to the neck with a chopstick. It should feel firm and stand up straight." },
  ],
  head: [
    { do: ALL, st: 12, from: 12, yarn: "skin", lead: "In <b>BLO</b>:", note: "The neck. Change to skin on the last yarn over of R19. The front loops left behind are for the collar." },
    { do: "(sc, inc) x 6", st: 18, note: "Back to both loops." },
    { do: "sc, inc, (2 sc, inc) x 5, sc", st: 24 },
    { do: "(3 sc, inc) x 6", st: 30 },
    { do: "2 sc, inc, (4 sc, inc) x 5, 2 sc", st: 36 },
    { do: ALL, st: 36, n: 7 },
    EYES,
    { do: "(4 sc, dec) x 6", st: 30 },
    { text: "Push a small, tight roll of stuffing down through the neck, half in the body and half in the head. That's what stops it wobbling. Then stuff the head firmly, cheeks first." },
    { do: "sc, dec, (3 sc, dec) x 5, 2 sc", st: 24 },
    { do: "(2 sc, dec) x 6", st: 18 },
    { do: "(sc, dec) x 6", st: 12 },
    { do: "dec x 6", st: 6 },
  ],
  belt: { do: "24 sl st", st: 24, from: 24, at: "R12" },
  collar: [
    { do: "3 dc in next st, (hdc, 2 hdc in next st) x 5, 3 dc in next st", st: 21, from: 12, yarn: "loreng", at: "R19", ch: 2, note: "The 3 dc at each end are the collar points. They meet at the centre front." },
  ],
  arms: [
    { do: "6 sc in magic ring", st: 6, start: true, yarn: "skin" },
    { do: ALL, st: 6, note: "The hand." },
    { do: "(2 sc, inc) x 2", st: 8, yarn: "loreng", note: "The sleeve starts here." },
    { do: ALL, st: 8, n: 4, note: "Don't stuff the arms, they're tiny." },
    { do: "4 sc", st: 4, from: 4, lead: "Flatten the opening and work through <b>both layers</b>:" },
  ],
  ears: [
    { do: "5 sc in magic ring", st: 5, start: true, yarn: "skin", note: "Don't join. Pull the ring tight and it curls into a half-moon." },
  ],
  beret: [
    { do: "6 sc in magic ring", st: 6, start: true, yarn: "green" },
    { do: "inc x 6", st: 12 },
    { do: "(sc, inc) x 6", st: 18 },
    { do: "sc, inc, (2 sc, inc) x 5, sc", st: 24, note: SHIFT },
    { do: "(3 sc, inc) x 6", st: 30 },
    { do: "2 sc, inc, (4 sc, inc) x 5, 2 sc", st: 36 },
    { do: "(5 sc, inc) x 6", st: 42 },
    { do: "3 sc, inc, (6 sc, inc) x 5, 3 sc", st: 48 },
    { do: "(7 sc, inc) x 6", st: 54 },
    { do: ALL, st: 54, note: "The edge. From here it turns under." },
    { do: "(7 sc, dec) x 6", st: 48 },
    { do: "3 sc, dec, (6 sc, dec) x 5, 3 sc", st: 42, note: "Try it on. It should go on easily and just hold." },
    { do: ALL, st: 42, n: 2, note: "The band." },
  ],
  badge: [{ do: "8 sc in magic ring", st: 8, start: true, yarn: "yellow", note: HOLE }],
  tail: { arm: "20 cm", beret: "35 cm" },
  // Where things go, in rounds and stitches, for the words in partsFor() and the drawings.
  put: { eyes: [27, 28], apart: 5, mm: 6, edge: 30, tilt: 1, ears: [26, 28], quarter: 9, smile: 26, wide: 3, arms: 18, front: [13, 18] },
};

const MEDIUM = {
  k: "m",
  legs: [
    { do: "6 sc in magic ring", st: 6, start: true, yarn: "black" },
    { do: "inc x 6", st: 12 },
    { do: "(sc, inc) x 6", st: 18 },
    { do: ALL, st: 18, lead: "In <b>BLO</b>:", note: SOLE },
    { do: ALL, st: 18, n: 2 },
    { do: ALL, st: 18, n: 8, yarn: "loreng", note: PATCHES },
  ],
  body: [
    { do: "18 sc, 2 sc, 18 sc, 2 sc", st: 40, from: 40, yarn: "loreng", lead: "<b>Ch 2.</b> Hold the legs side by side and join into the 1st leg, in the stitch after its last one:", art: "join",
      note: "That's 18 round the 1st leg, 2 along the ch, 18 round the 2nd leg, 2 along the other side of the ch. Your round now starts at the <b>centre back</b>, and the 2 sc on the ch halfway round are the <b>centre front</b>." },
    { do: ALL, st: 40, n: 2 },
    { do: "(8 sc, dec) x 4", st: 36, note: "The waist." },
    { do: ALL, st: 36, lead: "In <b>BLO</b>:", note: "The front loops left behind are for the belt." },
    { do: ALL, st: 36, n: 6 },
    { text: "Close the gap between the legs with the 1st leg's tail. Stuff the hips and tummy firmly." },
    { do: "(4 sc, dec) x 6", st: 30, note: "The shoulders." },
    { do: "sc, dec, (3 sc, dec) x 5, 2 sc", st: 24 },
    { do: "(2 sc, dec) x 6", st: 18 },
    { text: "Stuff right up to the neck. It should feel firm and stand up straight." },
  ],
  head: [
    { do: ALL, st: 18, from: 18, yarn: "skin", lead: "In <b>BLO</b>:", note: "The neck. Change to skin on the last yarn over of R28. The front loops left behind are for the collar." },
    { do: "(2 sc, inc) x 6", st: 24, note: "Back to both loops." },
    { do: "sc, inc, (3 sc, inc) x 5, 2 sc", st: 30 },
    { do: "(4 sc, inc) x 6", st: 36 },
    { do: "2 sc, inc, (5 sc, inc) x 5, 3 sc", st: 42 },
    { do: "(6 sc, inc) x 6", st: 48 },
    { do: ALL, st: 48, n: 9 },
    EYES,
    { do: "(6 sc, dec) x 6", st: 42 },
    { do: "2 sc, dec, (5 sc, dec) x 5, 3 sc", st: 36 },
    { do: "(4 sc, dec) x 6", st: 30 },
    { text: "Push a tight roll of stuffing down through the neck, half in the body and half in the head. That's what stops it wobbling. Then stuff the head firmly, cheeks first, so it's a little wider than it's tall." },
    { do: "sc, dec, (3 sc, dec) x 5, 2 sc", st: 24 },
    { do: "(2 sc, dec) x 6", st: 18 },
    { do: "(sc, dec) x 6", st: 12 },
    { do: "dec x 6", st: 6 },
  ],
  belt: { do: "36 sl st", st: 36, from: 36, at: "R18" },
  collar: [
    { do: "(2 sc, inc) x 6", st: 24, from: 18, yarn: "loreng", at: "R28", ch: 1 },
    { do: "3 dc in next st, (5 hdc, 2 hdc in next st) x 3, 4 hdc, 3 dc in next st", st: 31, lead: "<b>Ch 2</b> (doesn't count) and <b>turn</b>:", note: "The 3 dc at each end are the collar points. They meet at the centre front." },
  ],
  arms: [
    { do: "6 sc in magic ring", st: 6, start: true, yarn: "skin" },
    { do: "(sc, inc) x 3", st: 9 },
    { do: ALL, st: 9, n: 2, note: "The hand." },
    { do: "(2 sc, inc) x 3", st: 12, yarn: "loreng", note: "The sleeve starts here." },
    { do: ALL, st: 12, n: 7 },
    { text: "Stuff the hand and the lower half of the sleeve lightly. Leave the top flat so the arm hangs down." },
    { do: "6 sc", st: 6, from: 6, lead: "Flatten the opening and work through <b>both layers</b>:" },
  ],
  ears: [
    { do: "6 sc in magic ring", st: 6, start: true, yarn: "skin" },
    { do: ALL, st: 6 },
  ],
  beret: [
    { do: "6 sc in magic ring", st: 6, start: true, yarn: "green" },
    { do: "inc x 6", st: 12 },
    { do: "(sc, inc) x 6", st: 18 },
    { do: "sc, inc, (2 sc, inc) x 5, sc", st: 24, note: SHIFT },
    { do: "(3 sc, inc) x 6", st: 30 },
    { do: "2 sc, inc, (4 sc, inc) x 5, 2 sc", st: 36 },
    { do: "(5 sc, inc) x 6", st: 42 },
    { do: "3 sc, inc, (6 sc, inc) x 5, 3 sc", st: 48 },
    { do: "(7 sc, inc) x 6", st: 54 },
    { do: "4 sc, inc, (8 sc, inc) x 5, 4 sc", st: 60 },
    { do: "(9 sc, inc) x 6", st: 66 },
    { do: "5 sc, inc, (10 sc, inc) x 5, 5 sc", st: 72 },
    { do: ALL, st: 72, n: 2, note: "The edge. From here it turns under." },
    { do: "(10 sc, dec) x 6", st: 66 },
    { do: "4 sc, dec, (9 sc, dec) x 5, 5 sc", st: 60 },
    { do: "(8 sc, dec) x 6", st: 54, note: "Try it on. It should go on easily and just hold." },
    { do: ALL, st: 54, n: 2, note: "The band." },
  ],
  badge: [
    { do: "6 sc in magic ring", st: 6, start: true, yarn: "yellow", note: HOLE },
    { do: "inc x 6", st: 12 },
  ],
  tail: { arm: "25 cm", beret: "45 cm" },
  put: { eyes: [38, 39], apart: 7, mm: 8, edge: 42, tilt: 2, ears: [37, 40], quarter: 12, smile: 36, wide: 4, arms: 26, front: [19, 26] },
};

export const SIZES = { small: SMALL, medium: MEDIUM };

export const rounds = (rows) => rows.reduce((n, r) => n + (r.do ? r.n || 1 : 0), 0);
export const pieceId = (z, name) => `${z.k}-${name}`;
export const bodyEnd = (z) => rounds(z.legs) + rounds(z.body); // the body's last round, right under the neck

/** The pieces both soldiers have, by name (the other one is lorengtudung.js). */
export function piecesFor(z) {
  const id = (name) => pieceId(z, name), p = z.put, bodyFrom = rounds(z.legs) + 1;
  const eyes = { art: "face", text: `<b>Eyes.</b> Find the <b>centre front</b> by looking straight up from the gap between the legs. Spirals drift, so don't count to it. Push the ${p.mm} mm eyes in between <b>R${p.eyes[0]} and R${p.eyes[1]}, ${p.apart} stitches apart</b>, the same distance from the centre. Check from the front before you press the washers on.` };
  return {
    legs: {
      id: id("legs"), name: "Legs and boots", make: 2, copies: ["1st leg", "2nd leg"], hook: "2.5 mm", up: true,
      intro: "From the sole up: a black boot, then loreng trousers. Both legs are the same, and the body carries on from the second one.",
      rows: [
        ...z.legs,
        { text: "Push the card circle down to the sole if you're using one. Stuff the boot firmly and the leg a little softer toward the top." },
        { text: ["Fasten off with a <b>15 cm tail</b>. It closes the gap between the legs later.", "<b>Don't fasten off.</b> The body carries on from here."] },
      ],
    },
    body: {
      id: id("body"), name: "Body", hook: "2.5 mm", up: true, art: "map", firstRound: bodyFrom,
      intro: `Carry on from the 2nd leg, in loreng. The rounds keep counting from the legs, so this starts at R${bodyFrom}.`,
      rows: z.body,
    },
    head: {
      id: id("head"), name: "Head", hook: "2.5 mm", up: true, firstRound: bodyEnd(z) + 1,
      intro: "Straight on from the body, so there's no head to sew on. The top ends up under the beret, so only the face has to look perfect.",
      rows: [...z.head.map((r) => (r === EYES ? eyes : r)), { text: "Fasten off, close the last 6 stitches and hide the tail. It doesn't have to be pretty, the beret covers it." }],
    },
    belt: {
      id: id("belt"), name: "Belt", hook: "2.5 mm",
      intro: "A line of slip stitches round the waist, worked straight onto the body.",
      rows: [
        { do: z.belt.do, st: z.belt.st, from: z.belt.from, yarn: "green", lead: `Join dark green at the centre back. In the <b>front loops</b> left at ${z.belt.at}:`, note: "Keep them loose, or the waist pulls in." },
        { text: "Sl st in the first one, fasten off and hide both tails inside." },
      ],
    },
    collar: {
      id: id("collar"), name: "Collar", hook: "2.5 mm", art: "collar",
      intro: "Worked onto the neck with the doll upside down, so it falls over the shoulders and stays open at the front.",
      rows: [
        ...z.collar.map(({ at, ch, ...r }) => (at ? { ...r, lead: `Hold the doll upside down, join loreng at the <b>centre front</b> and ch ${ch} (doesn't count). In the <b>front loops</b> left at ${at}:` } : r)),
        { text: "Fasten off with a 15 cm tail. Fold the collar down and catch each point to the chest with one small stitch." },
      ],
    },
    arms: {
      id: id("arms"), name: "Arms", make: 2, copies: ["1st arm", "2nd arm"], hook: "2.5 mm", up: true,
      intro: "Hand first, then up the sleeve to the shoulder.",
      rows: [...z.arms, { text: `Fasten off with a <b>${z.tail.arm} tail</b> for sewing.` }],
    },
    beret: {
      id: id("beret"), name: "Beret", hook: "2.5 mm", art: "beret",
      intro: "A flat circle that turns under at the edge, then a narrow band. It's much wider than the head on purpose, so it can flop to one side.",
      rows: [...z.beret, { text: `Sl st in the first stitch and fasten off with a <b>${z.tail.beret} tail</b> for sewing.` }],
    },
    badge: {
      id: id("badge"), name: "Badge", hook: "2.5 mm",
      intro: "The gold badge on the front of the beret.",
      rows: [...z.badge, { text: "Sl st in the first stitch and fasten off with a <b>20 cm tail</b> for sewing." }],
    },
  };
}

/** The sewing steps both have, by name. `to` = what the beret is sewn to, `arms` = where the arms go. */
export function sewingFor(z, { to, arms }) {
  const p = z.put;
  return {
    pin: { text: `Pin it all the way round. Tuck a little stuffing in at the front on the right, so that side stands up. Whip-stitch the band to the ${to} with the tail.` },
    flop: { text: `Pull the top of the beret over to the <b>left</b> and down a bit. Catch it to the ${to} with 3 or 4 hidden stitches through the band, so it stays flopped to that side.` },
    badge: { text: "Sew the badge on the front of the beret, right above the eye on the <b>right</b>." },
    smile: { text: `Smile, in black split to 2 strands: one stitch ${p.wide} stitches wide over R${p.smile}, centred between the eyes. Leave it a bit loose and hold its middle down with a tiny stitch.` },
    arms: { text: `Pin the arms ${arms}, the flat edge along R${p.arms}, just under the collar. Sew them on, then take one hidden stitch under each arm so they hang a little out from the body.` },
    front: { text: `Shirt front: with the light green thread, back-stitch one straight line down the centre front, from the collar to the belt (R${p.front[0]} to R${p.front[1]}).` },
    hang: z.hang ? [{ text: "To hang it: pull a loop of dark green through the top of the beret and the head, <b>ch 10</b>, sl st in the same place and fasten off. Sew back and forth through the loop's base into the head 4 or 5 times, then slip the key ring on." }] : [],
    done: { text: "Weave in everything, stand it up and give it a salute. <b>Done!</b>" },
  };
}
export const TOGETHER = { name: "Put it all together", jobs: true, art: "whole", intro: "The beret goes on first, because everything on the face is placed under it. Left and right here are as you look at the doll." };
export const tilt = (z) => `<b>Tilt it</b>: about ${z.put.tilt} round${z.put.tilt > 1 ? "s" : ""} higher on the right, and lower on the left`;

function partsFor(z) {
  const id = (name) => pieceId(z, name), p = z.put, all = piecesFor(z), sew = sewingFor(z, { to: "head", arms: "right below the ears" });
  const ears = {
    id: id("ears"), name: "Ears", make: 2, copies: ["1st ear", "2nd ear"], hook: "2.5 mm",
    intro: "Two tiny ears, both the same.",
    rows: [...z.ears, { text: "Fasten off with a <b>15 cm tail</b> for sewing. Don't stuff it." }],
  };
  const together = {
    id: id("together"), ...TOGETHER,
    rows: [
      { text: `Pull the beret over the head. At the front its band sits on R${p.edge}, ${p.edge - p.eyes[1]} rounds above the eyes. ${tilt(z)}, almost down to the ear.` },
      sew.pin, sew.flop, sew.badge,
      { text: `Pin an ear on each side over R${p.ears[0]} to R${p.ears[1]}, a quarter of the way round from the centre front (${p.quarter} stitches). They sit level with the eyes. Sew them on with the open edge flat against the head.` },
      sew.smile,
      { text: "Optional: one short slanted black stitch above each eye for the eyebrows." },
      sew.arms, sew.front, ...sew.hang, sew.done,
    ],
  };
  return [all.legs, all.body, all.head, all.belt, all.collar, all.arms, ears, all.beret, all.badge, together];
}

const small = partsFor(SMALL), medium = partsFor(MEDIUM), ids = (parts) => parts.map((p) => p.id);

export const lorengSoldier = {
  id: "loreng-soldier",
  name: "Loreng Soldier",
  family: "loreng", look: "Male", // the same soldier in another look: lorengtudung.js
  blurb: "A little soldier in loreng (camouflage) with a big floppy beret. Make it small for a bag, or medium to stand on a desk.",
  level: "Easy to intermediate",
  terms: TERMS,
  credit: "Our own pattern, written from scratch from a photo of finished dolls.",

  pick: "Size", // what its versions are, for screen readers
  start: "medium", // the usual size, shown until someone picks
  versions: [
    { id: "small", name: "Small", size: "about 11 cm tall", time: "4 to 6 hours", parts: ids(small) },
    { id: "medium", name: "Medium", size: "about 15 cm tall", time: "7 to 9 hours", parts: ids(medium) },
  ],

  yarns: [
    // `mix`: a yarn with several colours in it. Drawings scatter them the way they work up.
    { id: "loreng", name: "Loreng", hex: "#3c8a5e", mix: ["#3c8a5e", "#1f5a46", "#b9cf52", "#75625f"], need: { small: "7 g (about 18 m)", medium: "15 g (about 38 m)" } },
    { id: "green", name: "Dark green", hex: "#25492f", need: { small: "7 g (about 18 m)", medium: "12 g (about 32 m)" } },
    { id: "skin", name: "Skin", hex: "#f3dec4", need: { small: "7 g (about 18 m)", medium: "12 g (about 32 m)" } },
    { id: "black", name: "Black", hex: "#26242e", need: { small: "2 g (about 4 m)", medium: "3 g (about 8 m)" } },
    { id: "yellow", name: "Yellow", hex: "#e5b420", need: { small: "under 1 g (about 1 m)", medium: "1 g (about 2 m)" } },
  ],
  yarnNote: "5-ply milk cotton, or a DK (8-ply) cotton blend. Loreng is a multicolour camouflage yarn; pick one with short colour changes. Amounts are a little generous so you don't run out.",
  tools: [
    { text: "<b>2.5 mm hook</b> for everything, in both sizes" },
    { text: "<b>6 mm safety eyes</b>, one pair", only: "small" },
    { text: "<b>8 mm safety eyes</b>, one pair", only: "medium" },
    { text: "Fibrefill, about 10 g", only: "small" },
    { text: "Fibrefill, about 25 g", only: "medium" },
    { text: "About 50 cm of light green yarn or embroidery thread, for the shirt front" },
    { text: "Yarn needle, scissors, pins and 2 stitch markers" },
    { text: "2 circles of card or thin plastic, 1 cm wide, so the boots stand flat (optional)", only: "small" },
    { text: "2 circles of card or thin plastic, 2 cm wide, so the boots stand flat (optional)", only: "medium" },
    { text: "Key ring or ball chain (optional)", only: "small" },
  ],
  gauge: "10 sc and 11 rounds = about 4 cm, worked tight. Hold the piece to the light: if you can see the stuffing side through the stitches, go down half a hook size. Want it bigger still? Use thicker yarn and a bigger hook; the counts stay the same.",

  stitches: [
    STITCH.mr, STITCH.sc, STITCH.inc, STITCH.dec, STITCH.blo, STITCH.flo, STITCH.hdc, STITCH.dc, STITCH.slst, STITCH.ch, STITCH.repeat, STITCH.count,
  ],
  basics: [
    BASICS.spiral, BASICS.right, BASICS.colour,
    "<b>No loreng yarn?</b> Use 4 plain colours (green, dark green, lime and brown) and change every 3 to 6 stitches, anywhere you like. Carry the others along the inside.",
    BASICS.close,
    "For a small child, sew the eyes on in black instead of using safety eyes, and leave out the card circles.",
    BASICS.left,
  ],

  parts: [...small, ...medium],

  fixes: [
    { q: "My loreng makes stripes, not patches", a: "The colours are lining up with your round. Start the next round from another place in the yarn, or use two balls and swap them every second round." },
    { q: "The head wobbles", a: "The neck isn't stuffed hard enough. Push another tight roll of stuffing down through the neck before you close the head. Already closed? Take a few deep stitches from the collar up into the head, all the way round." },
    { q: "It won't stand up", a: "Put a circle of card or thin plastic in each boot and stuff the boots harder. Press the soles flat with your thumb. If it still falls back, there's too much stuffing in the back of the beret." },
    { q: "The legs are different lengths", a: "Count the rounds above the sole ridge on both. If they match, one is just stuffed harder: roll it between your hands." },
    { q: "The beret is too loose or too tight", a: "Loose: work the first band round as one more round of 6 decreases. Tight: leave out the last decrease round and go straight to the band." },
    { q: "The beret sits up like a hat", a: "Take out the stuffing, press it flat, pull the top further to the left and add more hidden stitches to hold it there." },
    { q: "The line down the front leans", a: "That's the spiral, not you. Sew the line where it looks straight from the front, not up one column of stitches." },
    { q: "My count is off by one", a: "Fix it in the next plain round with one hidden inc or dec at the back." },
  ],
  care: "Hand wash cool, squeeze in a towel, reshape and dry flat. Keep safety eyes and key rings away from babies.",
};
