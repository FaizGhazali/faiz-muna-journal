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
