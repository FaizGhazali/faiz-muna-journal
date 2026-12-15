// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { savedPass, savePass, forgetPass, passHtml } from "../public/features/ledger/setelpass.js";

const fakeStore = () => {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test("saved per person on this phone; each person sees only their own", () => {
  const s = fakeStore();
  assert.equal(savedPass("p1", s), "");
  assert.equal(savePass("p1", "rahsia 123", s), true);
  assert.equal(savedPass("p1", s), "rahsia 123"); // spaces kept
  assert.equal(savedPass("p2", s), "");
  assert.deepEqual([...s.m.keys()], ["journal-setel-pw-p1"]);
});

test("changing replaces it; removing forgets it", () => {
  const s = fakeStore();
  savePass("p1", "old", s);
  savePass("p1", "new", s);
  assert.equal(savedPass("p1", s), "new");
  forgetPass("p1", s);
  assert.equal(savedPass("p1", s), "");
  forgetPass("p1", s); // removing twice is fine
});

test("nothing saved without a person or a password", () => {
  const s = fakeStore();
  assert.equal(savePass("p1", "", s), false);
  assert.equal(savePass(null, "pw", s), false);
  assert.equal(s.m.size, 0);
  assert.equal(savedPass(null, s), "");
});

test("a phone that won't store (private mode, full) doesn't break anything", () => {
  const broken = { getItem() { throw new Error("no"); }, setItem() { throw new Error("full"); }, removeItem() { throw new Error("no"); } };
  assert.equal(savedPass("p1", broken), "");
  assert.equal(savePass("p1", "pw", broken), false);
  forgetPass("p1", broken);
});

test("the block never shows the password itself", () => {
  // passHtml reads the real localStorage, which Node doesn't have: it says "not saved".
  const html = passHtml("p1");
  assert.match(html, /not saved/);
  assert.match(html, /Save one/);
  assert.doesNotMatch(html, /Remove/);
  const form = passHtml("p1", { editing: true, msg: "<b>x</b>" });
  assert.match(form, /type="password"/);
  assert.match(form, /&lt;b&gt;x&lt;\/b&gt;/); // message escaped
  assert.doesNotMatch(form, /value=/); // never filled in
});
