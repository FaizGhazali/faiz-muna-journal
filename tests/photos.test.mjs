// Dearly photos in OneDrive (logic/photos.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { photoPath, photoName, cleanLabel, labelKey, labelStats, pickLabel, labelMatches, renameTo, withName, LABEL_MAX, blurEncode, blurDecode, linkDoc, toMove, isOneDrive, isPending, photoState, itemsOf } from "../public/logic/photos.js";

const JPEG = "data:image/jpeg;base64,AAAA";

test("path: by the entry's day, safe name", () => {
  assert.equal(photoPath("2026-12-18", "abC12"), "Dearly/2026/2026-12/2026-12-18 abC12.jpg");
  assert.equal(photoPath("nope", "x/y"), "Dearly/Undated/undated xy.jpg");
});

test("label: tidied for a filename, near-copies are one", () => {
  assert.equal(cleanLabel("  Zayn   growth  "), "Zayn growth");
  assert.equal(cleanLabel("zayn/growth: 1?"), "zayn growth 1");
  assert.equal(cleanLabel("Hari Raya — Aidilfitri"), "Hari Raya Aidilfitri");
  assert.equal(cleanLabel("..--"), "");
  assert.equal(cleanLabel(null), "");
  assert.ok(cleanLabel("a".repeat(60)).length <= LABEL_MAX);
  assert.equal(labelKey("Zayn-Growth"), labelKey("zayn  growth"));
});

test("label: suggestions and the known spelling", () => {
  const entries = [{ photoLabel: "zayn growth" }, { photoLabel: "Zayn growth" }, { photoLabel: "zayn growth" }, { photoLabel: "aisyah growth" }, { photoLabel: "" }, {}];
  const stats = labelStats(entries);
  assert.deepEqual(stats, [{ label: "zayn growth", n: 3 }, { label: "aisyah growth", n: 1 }]);
  assert.equal(pickLabel("ZAYN-growth", stats), "zayn growth");
  assert.equal(pickLabel(" zayn first steps ", stats), "zayn first steps");
  assert.equal(pickLabel("  ", stats), "");
  assert.deepEqual(labelMatches("gro", stats).map((s) => s.label), ["zayn growth", "aisyah growth"]);
  assert.deepEqual(labelMatches("zay", stats).map((s) => s.label), ["zayn growth"]);
  assert.deepEqual(labelMatches("zayn growth", stats), []);
  assert.equal(labelMatches("", stats).length, 2);
});

test("name: the label goes in, the plain name stays as before", () => {
  assert.equal(photoName("2026-12-18", "DjIFak4xSFfM0hRTpYkH"), "2026-12-18 DjIFak4xSFfM0hRTpYkH.jpg");
  assert.equal(photoName("2026-12-18", "DjIFak4xSFfM0hRTpYkH", "zayn growth"), "2026-12-18 zayn growth DjIFak4x.jpg");
  assert.equal(photoPath("2026-12-18", "DjIFak4xSFfM0hRTpYkH", "zayn growth"), "Dearly/2026/2026-12/2026-12-18 zayn growth DjIFak4x.jpg");
  // The photo server's own path check (modal/onedrive_drive.py PATH_OK) takes letters, digits, spaces, dashes and dots.
  assert.match(photoPath("2026-12-18", "abc", "Zayn é growth"), /^Dearly\/[\p{L}\p{N}\- ./]+\.jpg$/u);
});

test("rename: only a OneDrive photo whose name is wrong, kept in its folder", () => {
  const p = { id: "DjIFak4xSFfM0hRTpYkH", provider: "onedrive", item: "I1", path: "Dearly/2026/2026-12/2026-12-18 DjIFak4xSFfM0hRTpYkH.jpg" };
  assert.equal(renameTo(p, "2026-12-18", ""), null);
  assert.equal(renameTo(p, "2026-12-18", "zayn growth"), "2026-12-18 zayn growth DjIFak4x.jpg");
  assert.equal(renameTo({ ...p, item: null, pending: true }, "2026-12-18", "zayn growth"), null);
  assert.equal(withName(p.path, "x.jpg"), "Dearly/2026/2026-12/x.jpg");
});

test("blur code: 32 characters that come back as the same colours (within RGB565)", () => {
  const w = 8, h = 6, px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; px.set(x < 4 ? [250, 10, 10, 255] : [10, 10, 250, 255], i); }
  const code = blurEncode(px, w, h);
  assert.equal(code.length, 32);
  const cols = blurDecode(code);
  assert.equal(cols.length, 12);
  assert.ok(cols[0][0] > 240 && cols[0][2] < 20);   // left: red
  assert.ok(cols[3][2] > 240 && cols[3][0] < 20);   // right: blue
  assert.equal(blurDecode("short"), null);
  assert.equal(blurDecode(code.slice(0, 31) + "!"), null);
  assert.equal(blurEncode(px, 0, 0), null);
});

test("link replaces the JPEG and keeps the rest, same doc", () => {
  const p = { id: "ph1", entry: "e1", person: "p1", data: JPEG, w: 10, h: 8, created: 1 };
  const d = linkDoc(p, { id: "ITEM", path: "Dearly/x.jpg", size: 1234 }, "B".repeat(32), 5);
  assert.deepEqual(d, { entry: "e1", person: "p1", w: 10, h: 8, created: 1, provider: "onedrive", item: "ITEM", path: "Dearly/x.jpg", size: 1234, blur: "B".repeat(32), updated: 5 });
  assert.equal("data" in d, false);
  assert.ok(isOneDrive(d));
});

test("what to move: only your own inline photos", () => {
  const list = [{ id: "a", person: "p1", data: JPEG }, { id: "b", person: "p2", data: JPEG }, { id: "c", person: "p1", provider: "onedrive", item: "I" }];
  assert.deepEqual(toMove(list, "p1").map((p) => p.id), ["a"]);
  assert.deepEqual(itemsOf(list), ["I"]);
});

test("what a photo can show", () => {
  const od = { provider: "onedrive", item: "I" }, wait = { provider: "onedrive", pending: true };
  assert.ok(isPending(wait));
  assert.equal(photoState(od, { cached: true }), "cached");
  assert.equal(photoState({ data: JPEG }, {}), "inline");
  assert.equal(photoState(wait, { connected: true, available: true }), "pending");
  assert.equal(photoState(od, { connected: false, available: true }), "connect");
  assert.equal(photoState(od, { connected: true, available: true }), "fetch");
  assert.equal(photoState(od, { connected: true, available: false }), "unavailable");
  assert.equal(photoState({}, {}), "missing");
});
