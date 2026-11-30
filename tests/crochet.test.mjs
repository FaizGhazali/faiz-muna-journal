import { test } from "node:test";
import assert from "node:assert/strict";
import { safeDrawing } from "../public/logic/crochetfile.js";
import { tally, colours, runs, partRows, problems, total, doneIn, tapRow, stepRow, progress, nextLabel, versionOf, partsOf, peek, PEEK_ROWS } from "../public/logic/crochet.js";
import { PEEKS } from "../public/features/crochet/peeks.js";
import { readdirSync } from "node:fs";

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
});

// The patterns themselves are private (patterns/, tools/patterns.js, the family's database): what's in public/ is for anyone.
test("the public sneak peeks hold the first rounds and no more", () => {
  assert.ok(PEEKS.length > 0);
  const top = ["id", "name", "blurb", "level", "pick", "start", "versions", "yarns", "yarnNote", "tools", "gauge", "art"], ver = ["id", "name", "size", "time", "first", "rounds", "inside"];
  for (const p of PEEKS) {
    assert.deepEqual(Object.keys(p).filter((k) => !top.includes(k)), [], `${p.id} shows something extra`);
    assert.deepEqual(Object.keys(p.art).sort(), ["finished", "plain"], `${p.id}: only the finished doll is drawn`);
    for (const v of p.versions) {
      assert.deepEqual(Object.keys(v).filter((k) => !ver.includes(k)), [], `${p.id} ${v.id} shows something extra`);
      assert.ok(v.first.rows.length === PEEK_ROWS && v.first.rows.every((r) => r.do && r.st), `${p.id} ${v.id} opens with ${PEEK_ROWS} rounds`);
      assert.ok(v.rounds > 20, `${p.id} ${v.id} keeps most of it`);
      assert.deepEqual([...new Set(v.inside.flatMap(Object.keys))].filter((k) => !["name", "make"].includes(k)), []);
    }
    for (const by of Object.values(p.art)) for (const svg of Object.values(by)) { assert.ok(safeDrawing(svg), p.id); assert.doesNotMatch(svg, />R\d/, "no round numbers on the pictures"); }
  }
});
test("no pattern is in the public folder", () => {
  const files = readdirSync(new URL("../public/features/crochet/", import.meta.url)).sort();
  assert.deepEqual(files, ["crochetui.js", "designs.js", "draw.js", "peek.js", "peeks.js"]);
});
