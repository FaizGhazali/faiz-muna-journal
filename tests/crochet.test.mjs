import { test } from "node:test";
import assert from "node:assert/strict";
import { places, tally, colours, runs, partRows, problems, total, doneIn, tapRow, stepRow, progress, nextLabel, versionOf, partsOf, pieceKey, peek, PEEK_ROWS } from "../public/logic/crochet.js";
import { DESIGNS, drawing, family } from "../public/features/crochet/designs.js";
import { SIZES } from "../public/features/crochet/lorengsoldier.js";
import { SIZES as HERS, fitOf } from "../public/features/crochet/lorengtudung.js";
import { SPOKE_EVERY } from "../public/features/crochet/spidergwen.js";

test("tally reads the written rounds", () => {
  assert.deepEqual(tally("6 sc in magic ring"), { uses: 0, makes: 6 });
  assert.deepEqual(tally("inc x 6"), { uses: 6, makes: 12 });
  assert.deepEqual(tally("(2 sc, dec) x 6"), { uses: 24, makes: 18 });
  assert.deepEqual(tally("sc, inc, (2 sc, inc) x 5, sc"), { uses: 18, makes: 24 });
  assert.deepEqual(tally("sc in each st", 48), { uses: 48, makes: 48 });
  assert.deepEqual(tally("(dc, ch 2, dc) in next st"), { uses: 1, makes: 2 });
  assert.deepEqual(tally("(sc, ch 1, sc) in ch-2 space"), { uses: 0, makes: 2 });
  assert.deepEqual(tally("3 sc in next st, bob"), { uses: 2, makes: 4 });
  assert.deepEqual(tally("black: 8 sc, white: 2 sc"), { uses: 10, makes: 10 });
});

test("tally says when it can't read something", () => {
  assert.equal(tally("6 zz"), null);
  assert.equal(tally("(sc, wiggle) x 6"), null);
  assert.equal(tally("sc in each st"), null); // nothing to work into
});

test("places writes a round out, stitch by stitch", () => {
  assert.deepEqual(places("sc, inc, dec"), [{ uses: 1, makes: ["sc"] }, { uses: 1, makes: ["sc", "sc"] }, { uses: 2, makes: ["sc"] }]);
  assert.deepEqual(places("(inc, 2 sc) x 2").map((p) => p.makes.length), [2, 1, 1, 2, 1, 1]);
  assert.deepEqual(places("(dc, ch 2, dc) in next st"), [{ uses: 1, makes: ["dc", "ch 2", "dc"] }]);
  assert.deepEqual(places("(sc, ch 1, sc) in ch-2 space"), [{ uses: 0, space: 2, makes: ["sc", "ch 1", "sc"] }]);
  assert.deepEqual(places("sc in each st", 2), [{ uses: 1, makes: ["sc"] }, { uses: 1, makes: ["sc"] }]);
  assert.equal(places("sc, wiggle"), null);
});

test("problems finds wrong counts", () => {
  const part = (rows) => ({ id: "x", name: "X", rows });
  const ring = { do: "6 sc in magic ring", st: 6, start: true };
  assert.deepEqual(problems(part([ring, { do: "inc x 6", st: 12 }])), []);
  assert.match(problems(part([ring, { do: "inc x 6", st: 11 }]))[0], /R2: makes 12, says 11/);
  assert.match(problems(part([ring, { do: "inc x 5", st: 10 }]))[0], /uses 5 of 6/);
  assert.match(problems(part([ring, { do: "inc x 6", st: 12, n: 2 }]))[0], /repeats a round/);
  assert.match(problems(part([{ do: "sc in each st", st: 6 }]))[0], /can't read/);
  assert.match(problems(part([{ do: "5 sc", st: 5 }]))[0], /nothing to work into/);
  assert.match(problems(part([{ do: "sc, inc", st: 3, start: true, chain: 4 }]))[0], /the chain has 5/);
});

test("problems finds a ch space that isn't where the round before left it", () => {
  const eye = (last) => problems({ id: "x", name: "X", rows: [{ do: "6 sc in magic ring", st: 6, start: true }, { do: "inc, (dc, ch 2, dc) in next st, 4 sc", st: 8 }, { do: last, st: 10 }] });
  assert.deepEqual(eye("3 sc, (sc, ch 1, sc) in ch-2 space, 5 sc"), []);
  assert.deepEqual(eye("4 sc, (sc, ch 1, sc) in ch-2 space, 4 sc"), ["X R3: a ch-2 space after 4 stitches, the round before has a ch 2 after 3"]);
  assert.match(eye("3 sc, (sc, ch 1, sc) in ch-3 space, 5 sc")[0], /a ch-3 space after 3 stitches, the round before has a ch 2 after 3/);
  const plain = { id: "x", name: "X", rows: [{ do: "6 sc in magic ring", st: 6, start: true }, { do: "3 sc, (sc, sc) in ch-2 space, 3 sc", st: 8 }] };
  assert.match(problems(plain)[0], /the round before has none/);
});

test("every design's stitch counts add up", () => {
  for (const d of DESIGNS) for (const p of d.parts) assert.deepEqual(problems(p), [], `${d.name}: ${p.name}`);
});

test("every design is complete", () => {
  const ids = new Set();
  for (const d of DESIGNS) {
    assert.match(d.id, /^[a-z0-9-]+$/);
    assert.ok(!ids.has(d.id)); ids.add(d.id);
    if (d.start) assert.ok(d.versions.some((v) => v.id === d.start), `${d.id} starts on a version it doesn't have`);
    const used = new Set(d.versions.flatMap((v) => v.parts));
    for (const v of d.versions) assert.ok(partsOf(d, v.id).every(Boolean), `${v.id} names a part that isn't there`);
    const keys = d.parts.flatMap((p) => Array.from({ length: p.make || 1 }, (_, i) => pieceKey(p, i + 1)));
    assert.equal(new Set(keys).size, keys.length, "two pieces share a key");
    const yarns = new Set(d.yarns.map((y) => y.id));
    for (const p of d.parts) {
      assert.ok(used.has(p.id), `${p.id} is in no version`);
      for (const r of partRows(p)) {
        assert.ok(r.do || r.text, `${p.id} has an empty row`);
        if (r.do) for (const c of colours(r, r.yarn, r.have)) assert.ok(yarns.has(c.yarn), `${p.id} ${r.label}: yarn ${c.yarn}`);
        if (Array.isArray(r.text)) assert.equal(r.text.length, p.make);
        for (const a of [p.art, r.art, "finished"]) if (a) for (const v of d.versions) {
          const svg = drawing(d, a, { version: v.id });
          assert.match(svg, /^<svg /, `no drawing ${a}`);
          assert.doesNotMatch(svg, /undefined|NaN/, `${d.id} ${a} (${v.id})`);
        }
      }
    }
    for (const y of d.yarns) if (y.mix) assert.equal(y.mix[0], y.hex, `${y.id}: its main colour comes first`);
    // Each version lists every yarn its parts use.
    for (const v of d.versions) {
      const worn = new Set(partsOf(d, v.id).flatMap((p) => partRows(p).filter((r) => r.do).flatMap((r) => colours(r, r.yarn, r.have).map((c) => c.yarn))));
      for (const y of worn) assert.ok(d.yarns.find((x) => x.id === y).need[v.id], `${v.id} needs ${y}`);
    }
  }
});

test("round labels count on, also from the legs into the body", () => {
  const d = DESIGNS.find((x) => x.id === "spider-gwen"), labels = (id) => partRows(d.parts.find((p) => p.id === id)).filter((r) => r.do).map((r) => r.label);
  assert.deepEqual(labels("head").slice(7, 10), ["R8", "R9–R16", "R17"]);
  assert.equal(labels("head").at(-1), "R23");
  assert.equal(labels("hood").at(-1), "R24");
  assert.equal(labels("legs").at(-1), "R6–R9");
  assert.equal(labels("body")[0], "R10");
  assert.equal(labels("body").at(-1), "R19");
});

// They're a pair: one is turned round to face the other, and a crochet piece has a right side, so it can't just be flipped over.
test("Spider-Gwen's eyes are the same on both sides of the point, and the words and the map say so", () => {
  const d = DESIGNS.find((x) => x.id === "spider-gwen"), [r3, r4] = partRows(d.parts.find((p) => p.id === "eyes")).filter((r) => r.do && r.round > 2);
  for (const r of [r3, r4]) {
    const list = places(r.do, r.have).map((p) => p.makes.join()), point = list.findIndex((makes) => makes.includes("ch"));
    assert.deepEqual(list.slice(point + 1, -1), list.slice(0, point).reverse(), `${r.label}, outward from the point`); // the last stitch is straight opposite it
  }
  const before = places(r3.do, r3.have).flatMap((p) => p.makes).indexOf("ch 2"), into = places(r4.do, r4.have);
  const incs = into.filter((p) => !p.space).flatMap((p, i) => (p.makes.length > 1 ? [i + 1] : [])), inSpace = into.find((p) => p.space).makes.filter((s) => s === "sc").length;
  assert.ok(r3.note.includes(`${before} stitches come before it and ${r3.st - before} after`), r3.note);
  const made = into.slice(0, into.findIndex((p) => p.space)).flatMap((p) => p.makes).length;
  assert.ok(r4.note.includes(`after <b>${before} of R3's stitches</b> (you've made ${made})`), r4.note);
  assert.ok(r4.note.includes(`${r3.st} + ${incs.length} increases + ${inSpace} in the space = ${r4.st}`), r4.note);
  assert.ok(d.fixes.some((f) => f.a.includes(`${before} stitches, the ch 2, then ${r3.st - before} stitches`)));
  const map = drawing(d, r4.art);
  assert.ok(map.includes(`stitches ${incs.slice(0, -1).join(", ")} and ${incs.at(-1)} of round 3. The ch-2 space comes after stitch ${before}"`));
  assert.deepEqual([...map.matchAll(/>(\d+)<\/text>/g)].map((m) => Number(m[1])), Array.from({ length: r3.st }, (_, i) => i + 1)); // every stitch of R3, once
});

// Which leg is which decides where the body's round starts: swapped, it starts at the front and the V neck lands on the back.
test("Spider-Gwen's legs say which one is which, the same as where the body joins them", () => {
  const d = DESIGNS.find((x) => x.id === "spider-gwen"), part = (id) => d.parts.find((p) => p.id === id);
  const [first, second] = part("legs").rows.at(-1).text, { lead } = part("body").rows[0];
  assert.match(first, /doll's <b>left<\/b> leg.*<b>away from you<\/b>.*on its <b>right<\/b> side/);
  assert.match(second, /doll's <b>right<\/b> leg.*<b>away from you<\/b>.*on its <b>left<\/b> side/);
  assert.match(lead, /<b>away from you<\/b>.*2nd leg on the <b>right<\/b>/);
  const map = drawing(d, "join"), x = (label) => Number(new RegExp(`x="(\\d+)"[^>]*>${label}<`).exec(map)[1]);
  assert.ok(x("1st") < x("2nd"), "the drawing has the 2nd leg on the right too");
});

// Muna couldn't follow the web steps (2 Dec 2026). The spokes are now counted along the last round, where they come out
// even ("about every 4" at the ridge didn't), and the words, the numbers and every drawing of the web must agree.
test("Spider-Gwen's web: the spokes come out even, and the words and drawings agree", () => {
  const d = DESIGNS.find((x) => x.id === "spider-gwen"), rows = partRows(d.parts.find((p) => p.id === "hood"));
  const rounds = rows.filter((r) => r.do), lining = rounds.slice(rounds.findIndex((r) => r.lead?.includes("BLO"))), last = lining.at(-1);
  const step = (art) => rows.find((r) => r.art === art), words = (art) => [step(art).text, ...(step(art).steps || []), step(art).note].join(" ");
  const n = last.st / SPOKE_EVERY, spokesIn = (svg, re) => re.exec(svg)[1].split("M").length - 1;
  assert.ok(Number.isInteger(n), `${last.st} stitches in the last round, a spoke every ${SPOKE_EVERY}`);
  assert.match(words("spokes"), new RegExp(`\\b${n} spokes`));
  assert.match(words("spokes"), new RegExp(`<b>${SPOKE_EVERY} stitches</b> along`));
  assert.ok(drawing(d, "spokes").includes(`${n} spokes, one every ${SPOKE_EVERY} stitches of R${last.round}`));
  assert.equal(spokesIn(drawing(d, "spokes"), /d="([^"]+)" stroke="var\(--y-teal\)" stroke-width="5"/), n, "the drawing has that many");
  assert.equal(spokesIn(drawing(d, "finished"), /stroke="var\(--y-teal\)" stroke-width="4"><path d="([^"]+)"/), n, "and so has the finished doll");
  // The ring goes halfway across the lining's 4 rounds, where the 2nd and 3rd meet.
  assert.equal(lining.length, 4);
  assert.match(words("ring"), new RegExp(`2nd and 3rd rounds meet \\(R${lining[1].round} and R${lining[2].round}\\)`));
  assert.ok(drawing(d, "ring").includes(`where R${lining[1].round} and R${lining[2].round} meet`));
  const at = (art) => rows.indexOf(step(art));
  assert.ok(at("spokes") < at("ring") && at("ring") < at("fold"), "spokes, then the ring, then fold it in");
});

test("every short form a design uses is explained in it", () => {
  const FORMS = {
    sc: /\bsc\b/, inc: /\binc\b/, dec: /\bdec\b/, hdc: /\bhdc\b/, dc: /\bdc\b/, bob: /\bbob\b/, "sl st": /\bsl st\b/i, ch: /\bch\b/i,
    MR: /magic ring/, BLO: /\bBLO\b/, FLO: /\bFLO\b/, "ch-2 space": /ch-2 space/, "( ) in st": /\) in next st/,
  };
  for (const d of DESIGNS) for (const v of d.versions) {
    const words = partsOf(d, v.id).flatMap((p) => p.rows.flatMap((r) => [r.do, r.lead, r.text, r.steps, r.note].flat())).filter(Boolean).join("\n");
    const explained = d.stitches.filter((s) => !s.only || s.only === v.id).map((s) => s.k);
    for (const [k, used] of Object.entries(FORMS)) if (used.test(words)) assert.ok(explained.includes(k), `${d.id} (${v.id}) uses "${k}" without explaining it`);
  }
});

test("colours across a round", () => {
  assert.deepEqual(colours({ do: "black: 8 sc, white: 2 sc, black: 8 sc" }, "black"), [{ yarn: "black", n: 8 }, { yarn: "white", n: 2 }, { yarn: "black", n: 8 }]);
  assert.deepEqual(colours({ do: "sc, inc" }, "white"), [{ yarn: "white", n: 3 }]);
});

const tiny = {
  id: "tiny", name: "Tiny", versions: [{ id: "a", parts: ["ball", "ear"] }, { id: "b", parts: ["ball"] }],
  parts: [
    { id: "ball", name: "Ball", rows: [{ do: "6 sc in magic ring", st: 6, start: true }, { do: "sc in each st", st: 6, n: 3 }, { text: "Close." }] },
    { id: "ear", name: "Ears", make: 2, copies: ["Left ear", "Right ear"], rows: [{ do: "5 sc in magic ring", st: 5, start: true }] },
  ],
};

test("ticking rows", () => {
  const rows = partRows(tiny.parts[0]);
  assert.equal(total(tiny.parts[0]), 5);
  assert.equal(tapRow(rows[0], 0), 1); // tick
  assert.equal(tapRow(rows[1], 1), 4); // all 3 rounds
  assert.equal(tapRow(rows[1], 4), 1); // untick takes it back to before the row
  assert.equal(tapRow(rows[1], 2), 4); // halfway: finish it
  assert.equal(stepRow(rows[1], 1, 1), 2);
  assert.equal(stepRow(rows[1], 4, 1), 4); // stays inside the row
  assert.equal(stepRow(rows[1], 1, -1), 1);
  assert.equal(doneIn(tiny.parts[0], 1, { ball: 99 }), 5); // an older, longer version of the pattern
  assert.equal(doneIn(tiny.parts[0], 1, { ball: "x" }), 0);
  assert.equal(doneIn(tiny.parts[0], 1, undefined), 0);
});

test("progress and what's next", () => {
  let p = progress(tiny, "a", {});
  assert.equal(p.pct, 0); assert.equal(p.started, false); assert.equal(nextLabel(p.next), "Ball, R1");
  p = progress(tiny, "a", { ball: 2 });
  assert.equal(nextLabel(p.next), "Ball, R3"); assert.ok(p.pct > 0 && p.pct < 100);
  assert.equal(nextLabel(progress(tiny, "a", { ball: 4 }).next), "Ball, finishing");
  assert.equal(nextLabel(progress(tiny, "a", { ball: 5, ear: 1 }).next), "Right ear, R1");
  p = progress(tiny, "a", { ball: 5, ear: 1, "ear-2": 1 });
  assert.equal(p.pct, 100); assert.equal(p.next, null); assert.equal(nextLabel(p.next), "");
  assert.equal(progress(tiny, "b", { ball: 5 }).pct, 100); // the same head counts in both versions
  assert.equal(progress(tiny, "gone", {}).next.part.id, "ball"); // an unknown version falls back to the first
});

test("a mixed yarn works up in short runs of its colours; a plain one is one run", () => {
  const mixed = { hex: "#111", mix: ["#111", "#222", "#333"] };
  assert.deepEqual(runs({ hex: "#abc" }, 18), [{ hex: "#abc", n: 18 }]);
  for (const n of [1, 6, 18, 72]) {
    const out = runs(mixed, n, n);
    assert.equal(out.reduce((a, r) => a + r.n, 0), n);
    assert.ok(out.every((r) => r.n >= 1 && r.n <= 5 && mixed.mix.includes(r.hex)));
  }
  assert.deepEqual(runs(mixed, 40, 3), runs(mixed, 40, 3)); // the same every time it's drawn
  assert.notDeepEqual(runs(mixed, 40, 3), runs(mixed, 40, 4)); // but not the same every round
});

test("the version shown first", () => {
  const d = { versions: [{ id: "small" }, { id: "medium" }], start: "medium" };
  assert.equal(versionOf(d).id, "medium");
  assert.equal(versionOf(d, "small").id, "small");
  assert.equal(versionOf(d, "gone").id, "medium");
  assert.equal(versionOf({ versions: d.versions }).id, "small");
});

test("the sneak peek: the first rounds, and only a count of the rest", () => {
  const p = peek(tiny, "a");
  assert.equal(p.part.id, "ball");
  assert.deepEqual(p.rows.map((r) => r.label || "job"), ["R1", "R2–R4", "job"]);
  assert.equal(p.rounds, 2); // both ears; the ball's four rounds all show
  assert.deepEqual(p.parts.map((x) => [x.name, x.make, x.rounds]), [["Ball", 1, 4], ["Ears", 2, 2]]);
  for (const d of DESIGNS) for (const v of d.versions) {
    const q = peek(d, v.id);
    assert.equal(q.rows.length, PEEK_ROWS);
    assert.ok(q.rows.every((r) => r.do), `${d.id} ${v.id} opens with rounds, so there's something to see`);
    assert.ok(q.rounds > 20, `${d.id} ${v.id} keeps most of it`);
  }
});

// The Loreng Soldier, male and with a tudung, each in two sizes: what one piece says about another must be true in all four.
const him = DESIGNS.find((d) => d.id === "loreng-soldier"), her = DESIGNS.find((d) => d.id === "loreng-soldier-tudung");
const rowsOf = (d, z, name) => partRows(d.parts.find((p) => p.id === `${z.k}-${name}`));
const roundsOf = (d, z) => (name) => rowsOf(d, z, name).filter((r) => r.do);
const lastRound = (r) => r.round + r.n - 1;
const widest = (rows) => Math.max(...rows.map((r) => r.st));
const straightOf = (head) => head.find((r) => r.st === widest(head) && r.n > 1);

for (const [d, sizes] of [[him, SIZES], [her, HERS]]) for (const [size, z] of Object.entries(sizes)) test(`${d.name}, ${size}: one piece from the boots up, and the uniform fits it`, () => {
  const round = roundsOf(d, z), legs = round("legs"), body = round("body"), head = round("head"), p = z.put;
  // The rounds count on, and each piece starts on the stitches the last one left.
  assert.equal(body[0].round, lastRound(legs.at(-1)) + 1);
  assert.equal(head[0].round, lastRound(body.at(-1)) + 1);
  assert.equal(head[0].from, body.at(-1).st);
  const leg = legs.at(-1).st, ch = Number(/Ch (\d)/.exec(body[0].lead)[1]);
  assert.equal(body[0].st, 2 * leg + 2 * ch);
  // Belt and collar go into the front loops a back-loops round left behind.
  for (const [name, rows] of [["belt", body], ["collar", head]]) {
    const i = rows.findIndex((r) => r.lead?.includes("BLO")), first = round(name)[0], under = i > 0 ? rows[i - 1] : body.at(-1);
    assert.equal(first.from, under.st, name);
    assert.ok(first.lead.includes(`R${lastRound(under)}:`), `${name}: ${first.lead}`);
  }
  // Colour changes named in the words happen on the round before.
  assert.ok(head[0].note.includes(`R${lastRound(body.at(-1))}.`));
  // The arm's flat top.
  const arm = round("arms");
  assert.equal(arm.at(-1).from * 2, arm.at(-2).st);
  // Arms on the shoulders, the shirt's line from just above the belt up to them.
  const shoulders = body.filter((r) => r.do.includes("dec")).at(-1);
  assert.ok(p.arms < lastRound(shoulders) && p.arms >= p.front[0]);
  assert.equal(p.front[0], body.find((r) => r.lead?.includes("BLO")).round);
  assert.equal(p.front[1], p.arms);
  // The eyes and smile are on the straight rounds, the smile under the eyes.
  const straight = straightOf(head);
  assert.equal(p.eyes[1], p.eyes[0] + 1);
  for (const r of [...p.eyes, p.smile]) assert.ok(r >= straight.round && r <= lastRound(straight), `R${r} is on the straight rounds`);
  assert.ok(p.smile < p.eyes[0]);
});

for (const [size, z] of Object.entries(SIZES)) test(`Loreng Soldier, ${size}: the beret fits the head, with the ears under it`, () => {
  const round = roundsOf(him, z), head = round("head"), beret = round("beret"), p = z.put, straight = straightOf(head);
  assert.equal(beret.at(-1).st, widest(head) + 6, "the band is a little wider than the head");
  assert.ok(widest(beret) >= widest(head) * 1.4, "the beret is much wider than the head");
  // The beret's edge above the eyes, ears level with them.
  assert.ok(p.edge >= straight.round && p.edge <= lastRound(straight) && p.eyes[1] < p.edge);
  assert.ok(p.ears[0] <= p.eyes[0] && p.eyes[1] <= p.ears[1] && p.ears[1] < p.edge);
  assert.equal(p.quarter * 4, widest(head));
  assert.ok(p.apart < p.quarter);
});

const MM = 4; // one stitch is about 4 mm wide (the gauge: 10 sc = 4 cm)
for (const [size, z] of Object.entries(HERS)) test(`Loreng Soldier with Tudung, ${size}: the tudung fits the head and the beret fits the tudung`, () => {
  const round = roundsOf(her, z), head = round("head"), rows = round("tudung"), beret = round("beret"), f = fitOf(z), p = z.put;
  // The ridge: moss green up to it, then the face in skin, in the back loops.
  const face = head.find((r) => r.yarn === "skin"), jaw = head[head.indexOf(face) - 1];
  assert.equal(jaw.yarn, "moss");
  assert.match(face.lead, /BLO/);
  assert.equal(f.ridge, lastRound(jaw));
  assert.equal(f.loops, jaw.st);
  assert.ok(face.note.includes(`R${f.ridge}.`));
  // A cap one increase bigger than the head, then flat rows that leave the opening and end on a stitch for each loop but the chin's.
  const edge = rows.at(-1), last = rows.at(-2), at = rows.findIndex((r) => r.round === f.first), first = rows[at], full = rows[at - 1];
  assert.equal(full.st, widest(head) + 6);
  assert.equal(full.st, widest(rows));
  assert.equal(full.round, f.band);
  assert.equal(first.from, full.st - f.free);
  assert.equal(last.st, f.loops - f.chin);
  assert.equal(lastRound(last) - first.round + 1, f.high);
  assert.equal(edge.st, f.free + f.chin + 2 * f.high);
  for (const n of [f.free, f.chin]) assert.ok(n > 0 && n % 2 === 0, "the same on both sides of the middle");
  // As deep as the head: rows and straight rounds reach from the ridge to the head's last straight round.
  assert.equal(f.high + full.n, lastRound(straightOf(head)) - f.ridge);
  assert.equal(lastRound(last), lastRound(head.at(-1)) - f.ridge + 2, "two more rounds than the head has above the ridge, because it lies on the outside");
  // The eyes are where the opening is widest, and fit it with some cheek left on both sides.
  const over = (r) => { const n = f.first + f.high - (r - f.ridge); return rows.find((x) => n >= x.round && n <= lastRound(x)); };
  const sides = over(p.eyes[0]).st, opening = (full.st - sides) / full.st;
  for (const r of [...p.eyes, p.cheeks, p.smile]) assert.equal(over(r).st, sides, `the opening is widest at R${r}`);
  for (const [end, share] of [["top", f.free / full.st], ["chin", f.chin / f.loops]]) assert.ok(share < opening && share > opening * 0.7, `an egg shape, a bit narrower at the ${end}`);
  assert.ok((p.apart + 1 + p.mm / MM) / widest(head) < opening * 0.85, "the eyes fit");
  // From the bottom up: chin, smile and cheeks, eyes, then the top of the opening.
  assert.ok(f.ridge + 1 < p.smile && p.smile <= p.cheeks && p.cheeks < p.eyes[0] && p.wide < p.apart);
  const above = f.high - (p.eyes[0] - f.ridge);
  assert.ok(above >= 3);
  assert.ok(full.note.includes(`${above - 1} or ${above} rounds above the eyes`));
  // The beret goes over the tudung: one round bigger than his, its band on the first straight round so the next one shows.
  assert.equal(beret.at(-1).st, widest(rows) + 6, "the band is a little wider than the tudung");
  assert.ok(widest(beret) >= widest(rows) * 1.4, "the beret is much wider than the tudung");
  assert.equal(widest(beret), widest(roundsOf(him, SIZES[size])("beret")) + 6);
  assert.equal(lastRound(full), f.band + 1);
  const words = rowsOf(her, z, "together")[0].text;
  assert.ok(words.includes(`R${f.band},`) && words.includes(`R${f.band + 1} shows`), words);
});

test("the two Loreng Soldiers wear the same uniform; one has a tudung where the other has ears", () => {
  const said = (rows) => rows.map((r) => [r.do, r.st, r.n, r.yarn, r.text]);
  for (const [size, z] of Object.entries(HERS)) {
    for (const name of ["legs", "body", "belt", "collar", "arms", "badge"]) assert.deepEqual(said(rowsOf(her, z, name)), said(rowsOf(him, SIZES[size], name)), `${size} ${name}`);
    const names = (d) => partsOf(d, size).map((p) => p.name);
    assert.ok(names(him).includes("Ears") && names(her).includes("Tudung"));
    assert.deepEqual(names(her).filter((n) => n !== "Tudung"), names(him).filter((n) => n !== "Ears"));
    const words = JSON.stringify(partsOf(her, size));
    assert.doesNotMatch(words, /\bears?\b/, "nothing she's told to do is about ears");
  }
});

for (const d of [him, her]) test(`${d.name}: both sizes have the same pieces, the small one with fewer stitches`, () => {
  const [small, medium] = d.versions.map((v) => partsOf(d, v.id));
  assert.deepEqual(small.map((p) => p.name), medium.map((p) => p.name));
  assert.deepEqual(small.map((p) => p.make), medium.map((p) => p.make));
  const stitches = (parts) => parts.reduce((n, p) => n + partRows(p).filter((r) => r.do).reduce((a, r) => a + r.st * r.n, 0), 0);
  assert.ok(stitches(small) < stitches(medium) * 0.6);
});

test("looks of the same doll belong together and have the same sizes", () => {
  assert.deepEqual(family(him).map((d) => d.look), ["Male", "Female, with tudung"]);
  assert.deepEqual(family(her), family(him));
  const gwen = DESIGNS.find((d) => d.id === "spider-gwen");
  assert.deepEqual(family(gwen), [gwen]);
  for (const d of DESIGNS) for (const x of family(d)) {
    assert.ok(family(d).length === 1 || x.look, `${x.id} needs a look`);
    assert.deepEqual(x.versions.map((v) => v.id), d.versions.map((v) => v.id)); // the size carries over when you switch
  }
  // Folded cards and which copy shows are remembered by part, so no two designs may share one.
  const ids = DESIGNS.flatMap((d) => d.parts.map((p) => p.id));
  assert.equal(new Set(ids).size, ids.length);
});
