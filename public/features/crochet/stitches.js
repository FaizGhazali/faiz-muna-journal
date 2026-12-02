// The stitches and basics every design explains in the same words. A design lists the ones it uses and adds its own.
// Pure data; text may use <b> and <i>.

export const TERMS = "US terms. In UK terms sc is dc, hdc is htr and dc is tr.";

export const STITCH = {
  mr: { k: "MR", name: "Magic ring", how: "Wrap the yarn around your finger, pull up a loop, ch 1 (doesn't count), work the stitches into the ring, then pull the tail to close it. The ch 2 start works too: ch 2 and work the first round into the 2nd ch from the hook." },
  sc: { k: "sc", name: "Single crochet", how: "Insert, yarn over, pull up a loop, yarn over, pull through both. Yarn <b>under</b> instead of over makes neat little x stitches; pick one and stay with it." },
  inc: { k: "inc", name: "Increase", how: "2 sc in the same stitch." },
  dec: { k: "dec", name: "Invisible decrease", how: "Insert into the <b>front loop only</b> of the next 2 stitches, yarn over, pull through both front loops, yarn over, pull through both loops. Uses 2 stitches, makes 1." },
  blo: { k: "BLO", name: "Back loops only", how: "Insert under the back loop only (the one further from you). The front loops left behind make a ridge that the fabric folds along." },
  flo: { k: "FLO", name: "Front loops only", how: "Insert under the front loop only (the one closer to you)." },
  hdc: { k: "hdc", name: "Half double crochet", how: "Yarn over, insert, pull up a loop, yarn over, pull through all 3 loops." },
  dc: { k: "dc", name: "Double crochet", how: "Yarn over, insert, pull up a loop, (yarn over, pull through 2) twice." },
  slst: { k: "sl st", name: "Slip stitch", how: "Insert, yarn over, pull straight through everything." },
  ch: { k: "ch", name: "Chain", how: "Yarn over, pull through the loop on the hook. Chains aren't counted as stitches." },
  space: { k: "ch-2 space", name: "Chain space", how: "Put the hook in the gap under the 2 chains, not into a stitch. It doesn't use up a stitch of the round before." },
  into: { k: "( ) in st", name: "All in one stitch", how: "Work everything in the brackets into the same stitch." },
  repeat: { k: "( ) × 6", name: "Repeat", how: "Work what's in the brackets that many times." },
  count: { k: "[48]", name: "Stitch count", how: "How many stitches the round has when you finish it." },
};

// The yarn every design is written for, said exactly so nobody buys the wrong kind (decided 2 Dec 2026: Muna made
// Spider-Gwen in velvet yarn and the folded hood lining got so thick the head looked over-stuffed).
export const YARN = {
  name: "5-ply milk cotton",
  aka: "also called sport weight",
  tags: ["Hook 2.5–3.5 mm on the label", "50 g balls", "1 brand for all colours"],
  // look = which little yarn drawing the tile gets (yarncard.js)
  yes: [
    { name: "5-ply milk cotton", why: "What every round here is made for.", look: "smooth" },
    { name: "8-ply DK cotton", why: "OK if <b>every</b> colour is DK. The doll comes out a bit bigger.", look: "dk" },
  ],
  nope: [
    { name: "Velvet or plush", why: "Too fat. Folded parts (hood lining, tudung) get stuffed and the head won't sit right.", look: "plush" },
    { name: "Fluffy or furry", why: "Hides the stitches, so you can't count them.", look: "fluffy" },
    { name: "Mixed thickness", why: "One fat colour and the pieces stop fitting each other.", look: "mixed" },
  ],
  checks: ["Label says hook 2.5–3.5 mm", "Same brand and name for every colour", "Twist the strands together: same thickness", "Smooth, not velvet or fluffy"],
};

export const BASICS = {
  spiral: "Work in a <b>continuous spiral</b>: don't join and don't turn. Move the marker to the first stitch of every round.",
  right: "The right side faces out the whole time.",
  colour: "<b>Change colour</b> on the last yarn over of the stitch <b>before</b> the new colour, so the new stitch starts clean. Carry the old yarn along the inside, or cut and knot it if you won't need it again.",
  close: "To <b>close the last 6 stitches</b>: fasten off with a 15 cm tail, thread it through the 6 front loops, pull tight, then poke the tail out somewhere hidden and trim.",
  left: "Left-handed? Everything works the same, just mirrored.",
};
