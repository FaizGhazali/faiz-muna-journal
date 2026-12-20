import { test } from "node:test";
import assert from "node:assert/strict";
import { KINDS, RANK_AT, summary, nextUp, withState, withRating, withNote, cleanItem, rankOf, tracksOf, xpOf, stateOf, hoursText, ranksOf } from "../public/logic/mastery.js";
import { UNIVERSES } from "../public/features/mastery/universes.js";

const tiny = { id: "t", name: "Tiny", tracks: [
  { id: "a", name: "A", badge: "Ace", items: [{ id: "a1", title: "One", kind: "film" }, { id: "a2", title: "Two", kind: "film" }] },
  { id: "b", name: "B", badge: "Bee", items: [{ id: "b1", title: "Show", kind: "series" }, { id: "b2", title: "Extra", kind: "film", optional: true }] },
] };
const D = "2026-12-20";

test("every universe has unique ids, known kinds, six ranks or none, and its drawings", () => {
  const kinds = new Set(KINDS.map((k) => k.id)), uids = new Set();
  for (const u of UNIVERSES) {
    assert.ok(!uids.has(u.id), u.id); uids.add(u.id);
    assert.match(u.id, /^[a-z0-9-]+$/);
    assert.ok(u.name && u.tagline && u.blurb && u.tracks.length, u.id);
    if (u.ranks) assert.equal(u.ranks.length, RANK_AT.length);
    assert.match(u.art(), /^<svg/);
    const ids = new Set();
    for (const t of u.tracks) {
      assert.ok(t.name && t.badge && t.items.length, t.id);
      assert.match(u.trackArt[t.id](), /^<svg/, t.id);
      for (const i of t.items) {
        assert.match(i.id, /^[a-z0-9-]+$/, i.id);
        assert.ok(!ids.has(i.id), `${i.id} twice`); ids.add(i.id);
        assert.ok(kinds.has(i.kind), `${i.id} kind`);
        assert.ok(i.title, i.id);
        if (i.link) assert.match(i.link, /^https:\/\//);
      }
    }
  }
});

test("nothing started: newcomer, the first item is next", () => {
  const s = summary(tiny, null);
  assert.equal(s.xp, 0); assert.equal(s.xpMax, 10 + 10 + 20 + 10);
  assert.equal(s.rank.name, "Newcomer"); assert.equal(s.next.id, "a1"); assert.equal(s.started, false);
  assert.equal(s.badges, 0);
});

test("XP, ranks and the step's badge as items are done", () => {
  let p = withState(null, "a1", "done", D);
  p = withState(p, "a2", "done", D);
  const s = summary(tiny, p);
  assert.equal(s.xp, 20); assert.equal(s.pct, 40); assert.equal(s.rank.name, "Fan");
  assert.equal(s.steps[0].complete, true); assert.equal(s.badges, 1);
  assert.equal(s.next.id, "b1");
  assert.equal(s.toNext, Math.ceil(0.55 * 50) - 20);
  assert.equal(p.started, D);
});

test("skipping takes an item out of the sums; the last rank only when everything left is done", () => {
  let p = withState(null, "b2", "skip", D);
  ["a1", "a2"].forEach((id) => { p = withState(p, id, "done", D); });
  let s = summary(tiny, p);
  assert.equal(s.xpMax, 40); assert.equal(s.skipped, 1); assert.equal(s.rank.name, "Fan");
  assert.equal(s.steps[1].count, 1);
  p = withState(p, "b1", "done", D);
  s = summary(tiny, p);
  assert.equal(s.finished, true); assert.equal(s.rank.name, "Master"); assert.equal(s.next, null); assert.equal(s.badges, 2);
});

test("99.9% is still Expert, never Master", () => {
  const big = { id: "x", name: "X", tracks: [{ id: "a", name: "A", badge: "A", items: [...Array(200)].map((_, i) => ({ id: `i${i}`, title: "t", kind: "film" })) }] };
  let p = null;
  for (let i = 0; i < 199; i++) p = withState(p, `i${i}`, "done", D);
  assert.equal(summary(big, p).rank.name, "Expert");
});

test("something being watched comes before the next untouched item", () => {
  const p = withState(null, "b1", "now", D);
  assert.equal(nextUp(tiny, p).id, "b1");
  assert.equal(summary(tiny, p).watching.length, 1);
});

test("ratings stay only on finished items; clearing writes empty values, never removes a key", () => {
  let p = withState(null, "a1", "done", D);
  p = withRating(p, "a1", 5);
  assert.equal(p.items.a1.r, 5);
  assert.equal(summary(tiny, p).favourite.id, "a1");
  p = withRating(p, "a1", 5); // the same star again clears it
  assert.equal(p.items.a1.r, 0);
  assert.equal(summary(tiny, p).favourite, null);
  p = withRating(p, "a1", 4);
  p = withNote(p, "a1", "  Loved the ship  ");
  p = withState(p, "a1", "now", D);
  assert.equal(p.items.a1.r, 0); assert.equal(p.items.a1.note, "Loved the ship");
  p = withState(p, "a1", "todo", D);
  assert.equal(stateOf(p, "a1"), "todo"); assert.equal(p.items.a1.note, "Loved the ship");
  p = withNote(p, "a1", "");
  assert.equal(p.items.a1.note, "");
  assert.equal(summary(tiny, p).started, false);
});

test("own items join their step at the end and count like any other", () => {
  const p = { extras: [{ id: "x1", track: "a", title: "Fan film", kind: "film" }] };
  assert.deepEqual(tracksOf(tiny, p)[0].items.map((i) => i.id), ["a1", "a2", "x1"]);
  assert.equal(tracksOf(tiny, p)[0].items[2].own, true);
  assert.equal(summary(tiny, p).xpMax, 60);
});

test("cleanItem checks what was typed", () => {
  const ids = ["a", "b"];
  assert.equal(cleanItem({ title: " ", track: "a" }, ids).ok, false);
  assert.equal(cleanItem({ title: "X", track: "z" }, ids).ok, false);
  assert.equal(cleanItem({ title: "X", track: "a", year: "86" }, ids).ok, false);
  assert.equal(cleanItem({ title: "X", track: "a", mins: "1.5" }, ids).ok, false);
  assert.deepEqual(cleanItem({ title: "  Alien   Day ", track: "a", kind: "weird", year: "2026", mins: "", note: " fun " }, ids),
    { ok: true, item: { title: "Alien Day", track: "a", kind: "other", year: 2026, note: "fun" } });
});

test("small helpers", () => {
  assert.equal(xpOf({ kind: "series" }), 20); assert.equal(xpOf({ kind: "film", xp: 3 }), 3); assert.equal(xpOf({ kind: "?" }), 8);
  assert.equal(rankOf(tiny, 0).next.name, "Initiate"); assert.equal(rankOf(tiny, 100).next, null);
  assert.equal(ranksOf(UNIVERSES[0])[2], "Colonial Marine");
  assert.equal(hoursText(0), ""); assert.equal(hoursText(45), "about 45 min"); assert.equal(hoursText(600), "about 10 h");
});

// ---------- universes made in the app ----------
import { cleanWorld, cleanStep, stepsFromLines, parseList, worldOf, moveIn, newId, itemCount, TINTS } from "../public/logic/mastery.js";

test("cleanWorld: a name is needed, ranks are all six or none, an unknown colour falls back", () => {
  assert.equal(cleanWorld({ name: "  " }).ok, false);
  assert.equal(cleanWorld({ name: "Dune", ranks: ["A", "B"] }).ok, false);
  assert.deepEqual(cleanWorld({ name: " Dune ", tagline: "Spice", tint: "--nope", ranks: ["", "", "", "", "", ""] }),
    { ok: true, world: { name: "Dune", tagline: "Spice", blurb: "", tint: TINTS[0].id, ranks: [] } });
  assert.deepEqual(cleanWorld({ name: "Dune", tint: "--s4", ranks: ["Off-worlder", "Fremen", "Sietch", "Fedaykin", "Naib", "Kwisatz Haderach"] }).world.ranks.length, 6);
});

test("cleanStep: a badge defaults to the step's name", () => {
  assert.equal(cleanStep({ name: "" }).ok, false);
  assert.deepEqual(cleanStep({ name: "The novels" }).step, { name: "The novels", intro: "", badge: "The novels" });
});

test("stepsFromLines: one per line, blanks dropped, unique ids", () => {
  const s = stepsFromLines("The novels\n\n  The films \nGames", 1000);
  assert.deepEqual(s.map((x) => x.name), ["The novels", "The films", "Games"]);
  assert.equal(new Set(s.map((x) => x.id)).size, 3);
  assert.deepEqual(s[0].items, []);
});

test("parseList reads the ways people write a list", () => {
  const { items } = parseList("1. Dune (1965)\n2) Dune Messiah, 1969\n- Dune: Part Two - 2024\n• Dune: Prophecy (series)\n\nDune: Spice Wars game\nChildren of Dune (novel)\nBlade Runner 2049\n1984", "film");
  assert.deepEqual(items, [
    { title: "Dune", kind: "film", year: 1965 },
    { title: "Dune Messiah", kind: "film", year: 1969 },
    { title: "Dune: Part Two", kind: "film", year: 2024 },
    { title: "Dune: Prophecy", kind: "series" },
    { title: "Dune: Spice Wars game", kind: "game" },
    { title: "Children of Dune", kind: "book" },
    { title: "Blade Runner 2049", kind: "film" },
    { title: "1984", kind: "film" },
  ]);
  assert.equal(parseList([...Array(70)].map((_, i) => `T${i}`).join("\n")).skipped, 10);
});

test("worldOf tidies a saved world; moveIn and newId", () => {
  const w = worldOf("abc", { name: "Dune", tracks: [{ id: "s1", name: "Books", items: [{ id: "i1", title: "Dune", kind: "weird" }, { title: "no id" }] }, { name: "no id" }] });
  assert.equal(w.made, true); assert.equal(w.tracks.length, 1); assert.equal(w.tracks[0].items[0].kind, "other"); assert.equal(w.tracks[0].badge, "Books");
  assert.equal(itemCount(w.tracks), 1);
  assert.equal(summary(w, null).next.id, "i1");
  assert.deepEqual(moveIn([1, 2, 3], 0, -1), [1, 2, 3]); assert.deepEqual(moveIn([1, 2, 3], 0, 1), [2, 1, 3]);
  assert.notEqual(newId("i", 5, .1), newId("i", 5, .2)); assert.match(newId("s"), /^s-[a-z0-9]+$/);
});

test("an empty made world has nothing next and isn't finished", () => {
  const s = summary(worldOf("x", { name: "New", tracks: [{ id: "s", name: "S", items: [] }] }), null);
  assert.equal(s.next, null); assert.equal(s.finished, false); assert.equal(s.count, 0);
});

test("cleanItem takes a tip, a link and optional", () => {
  assert.equal(cleanItem({ title: "X", track: "a", link: "javascript:alert(1)" }, ["a"]).ok, false);
  assert.deepEqual(cleanItem({ title: "X", track: "a", link: "https://dune.fandom.com", tip: " t ", optional: true }, ["a"]).item,
    { title: "X", track: "a", kind: "other", tip: "t", link: "https://dune.fandom.com", optional: true });
});
