import { test } from "node:test";
import assert from "node:assert/strict";
import { tally, colours, partRows, problems, total, doneIn, tapRow, stepRow, progress, nextLabel, partsOf, pieceKey } from "../public/logic/crochet.js";
import { DESIGNS } from "../public/features/crochet/designs.js";
import { ART } from "../public/features/crochet/spidergwenart.js";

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
        for (const a of [p.art, r.art]) if (a) assert.equal(typeof ART[a], "function", `no drawing ${a}`);
      }
    }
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
