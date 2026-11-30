import { test } from "node:test";
import assert from "node:assert/strict";
import { tally, colours, runs, partRows, problems, total, doneIn, tapRow, stepRow, progress, nextLabel, versionOf, partsOf, pieceKey, peek, PEEK_ROWS } from "../public/logic/crochet.js";
import { DESIGNS, drawing } from "../public/features/crochet/designs.js";
import { SIZES } from "../public/features/crochet/lorengsoldier.js";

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

// The Loreng Soldier's two sizes: what one piece says about another must be true in both.
const loreng = DESIGNS.find((d) => d.id === "loreng-soldier");
const rowsOf = (z, name) => partRows(loreng.parts.find((p) => p.id === `${z.k}-${name}`));
const lastRound = (r) => r.round + r.n - 1;
for (const [size, z] of Object.entries(SIZES)) test(`loreng soldier, ${size}: the pieces fit each other`, () => {
  const round = (name) => rowsOf(z, name).filter((r) => r.do), legs = round("legs"), body = round("body"), head = round("head"), beret = round("beret"), widest = (rows) => Math.max(...rows.map((r) => r.st));
  // One piece from the boots up: the rounds count on, and each piece starts on the stitches the last one left.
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
  // The arm's flat top and the beret's band.
  const arm = round("arms");
  assert.equal(arm.at(-1).from * 2, arm.at(-2).st);
  assert.equal(beret.at(-1).st, widest(head) + 6, "the band is a little wider than the head");
  assert.ok(widest(beret) >= widest(head) * 1.4, "the beret is much wider than the head");
  // Where things go: eyes on the straight rounds, then the beret's edge, ears level with the eyes, smile under them.
  const p = z.put, straight = head.find((r) => r.n > 1);
  assert.equal(p.eyes[1], p.eyes[0] + 1);
  for (const r of [p.eyes[0], p.eyes[1], p.edge, p.smile]) assert.ok(r >= straight.round && r <= lastRound(straight), `R${r} is on the straight rounds`);
  assert.ok(p.smile < p.eyes[0] && p.eyes[1] < p.edge);
  assert.ok(p.ears[0] <= p.eyes[0] && p.eyes[1] <= p.ears[1] && p.ears[1] < p.edge);
  assert.equal(p.quarter * 4, widest(head));
  assert.ok(p.apart < p.quarter);
  // Arms on the shoulders, the shirt's line from just above the belt up to them.
  const shoulders = body.filter((r) => r.do.includes("dec") && r.round > 0).at(-1);
  assert.ok(p.arms < lastRound(shoulders) && p.arms >= p.front[0]);
  assert.equal(p.front[0], body.find((r) => r.lead?.includes("BLO")).round);
  assert.equal(p.front[1], p.arms);
});

test("loreng soldier: both sizes have the same pieces, the small one with fewer stitches", () => {
  const [small, medium] = loreng.versions.map((v) => partsOf(loreng, v.id));
  assert.deepEqual(small.map((p) => p.name), medium.map((p) => p.name));
  assert.deepEqual(small.map((p) => p.make), medium.map((p) => p.make));
  const stitches = (parts) => parts.reduce((n, p) => n + partRows(p).filter((r) => r.do).reduce((a, r) => a + r.st * r.n, 0), 0);
  assert.ok(stitches(small) < stitches(medium) * 0.6);
});
