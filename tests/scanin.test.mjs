import { test } from "node:test";
import assert from "node:assert/strict";
import { CAPTURE_MS, KEEP_DAYS, PREFIX, intakeKey, intakeId, acceptable, captureFor, waiting, expired, suggestion, scanLink, landingFor, newScanId } from "../public/logic/scanin.js";

const NOW = Date.UTC(2026, 11, 24, 6, 0, 0), DAY = 86400000;

test("each scan has its own key; only well-formed ids are accepted", () => {
  assert.equal(intakeKey("mjz3k2abc123"), PREFIX + "mjz3k2abc123");
  assert.equal(intakeKey("../latest"), null);
  assert.equal(intakeId("https://x.web.app/receipt-inbox/i/mjz3k2abc123"), "mjz3k2abc123");
  assert.equal(intakeId("/receipt-inbox/latest"), null);
  assert.equal(intakeId("/receipt-inbox/i/BAD id"), null);
  const a = newScanId(NOW, () => 0.1), b = newScanId(NOW, () => 0.2);
  assert.notEqual(a, b);
  assert.ok(intakeKey(a) && intakeKey(b));
});

test("pictures and PDFs come in; empty or huge files don't", () => {
  assert.ok(acceptable("image/jpeg", 300000));
  assert.ok(acceptable("application/pdf", 300000));
  assert.ok(!acceptable("image/jpeg", 0));
  assert.ok(!acceptable("image/jpeg", 21 * 1024 * 1024));
  assert.ok(!acceptable("text/html", 100));
});

test("a capture holds only for its owner, a known destination and a short while", () => {
  const cap = { id: "c1", owner: "p1", for: "tax", caseId: "p_abc", at: NOW - 60000 };
  assert.deepEqual(captureFor(cap, "p1", NOW), { id: "c1", owner: "p1", for: "tax", caseId: "p_abc", at: cap.at });
  assert.equal(captureFor(cap, "p2", NOW), null, "someone else's");
  assert.equal(captureFor({ ...cap, at: NOW - CAPTURE_MS - 1 }, "p1", NOW), null, "too old");
  assert.equal(captureFor({ ...cap, for: "ledger-transfer" }, "p1", NOW), null, "unknown destination");
  assert.equal(captureFor({ ...cap, caseId: "<script>" }, "p1", NOW).caseId, null, "a bad case id is dropped, not trusted");
  assert.equal(captureFor(null, "p1", NOW), null);
});

test("waiting scans: oldest first, not expired, never another person's", () => {
  const items = [
    { id: "b", at: NOW - 1000 },
    { id: "a", at: NOW - 5000 },
    { id: "old", at: NOW - (KEEP_DAYS + 1) * DAY },
    { id: "lina", at: NOW - 2000, owner: "p2" },
  ];
  assert.deepEqual(waiting(items, "p1", NOW).map((x) => x.id), ["a", "b"]);
  assert.deepEqual(expired(items, NOW).map((x) => x.id), ["old"]);
});

test("only a scan that follows the capture gets its suggestion; a plain share suggests nothing", () => {
  const cap = { for: "tax", caseId: "p_abc", at: NOW - 60000 };
  assert.deepEqual(suggestion({ at: NOW }, cap), { for: "tax", caseId: "p_abc" });
  assert.deepEqual(suggestion({ at: cap.at - 1 }, cap), { for: null, caseId: null }, "came in before the scanner opened");
  assert.deepEqual(suggestion({ at: NOW }, null), { for: null, caseId: null });
  assert.deepEqual(suggestion({ at: NOW }, { for: "stocky", at: NOW - 1000, caseId: "x" }), { for: "stocky", caseId: null });
});

test("the scanner link names only known destinations, and falls back to the page", () => {
  const l = scanLink("tax", "https://x.web.app/#ledger/tax");
  assert.match(l, /^intent:\/\/scan\?for=tax#Intent;scheme=journalscan;package=com\.faizmuna\.journal\.widget;/);
  assert.match(l, /S\.browser_fallback_url=https%3A%2F%2Fx\.web\.app%2F%23ledger%2Ftax;end$/);
  assert.match(scanLink("anything", "https://x"), /\?for=stocky#/);
});

test("the page under the sheet: tax → Income Tax, Stocky → receipts, else where you were", () => {
  assert.equal(landingFor({ for: "tax" }, "#meals"), "#ledger/tax");
  assert.equal(landingFor({ for: "stocky" }, "#meals"), "#stocky/receipts");
  assert.equal(landingFor(null, "#meals"), "#meals");
  assert.equal(landingFor(null, "#scan"), "");
  assert.equal(landingFor(null, "javascript:x"), "");
});
