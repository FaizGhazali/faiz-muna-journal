// Run with: npm test
// Primary navigation (21 Dec 2026, CLAUDE-NAVIGATION.md): who owns which page, each journal's root, the saved pick
// and what a deliberate pick does to the address and the history.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NAV, JOURNAL_IDS, DEFAULT_JOURNAL, cleanJournal, rootView, rootHash, journalOfView, navOf, navById, isBare, pickPlan } from "../public/logic/nav.js";
import { viewOf, growTab, GROW_TABS } from "../public/logic/grow.js";
import { areaOf } from "../public/logic/places.js";

test("one row, in order: Today, the five journals, then the Calendar", () => {
  assert.deepEqual(NAV.map((n) => n.label), ["Today", "Meals", "Grow", "Dearly", "Stocky", "Ledger", "Calendar"]);
  assert.deepEqual(NAV.map((n) => n.href), ["#today", "#meals", "#grow", "#diary", "#stocky", "#ledger", "#calendar"]);
  assert.deepEqual(NAV.filter((n) => n.journal).map((n) => n.journal), JOURNAL_IDS); // the wheel's ids, in the wheel's order
  assert.equal(navById("today").journal, null); // shared views save no pick
  assert.equal(navById("calendar").journal, null);
  assert.equal(new Set(NAV.map((n) => n.id)).size, NAV.length);
});

test("every link opens the page it names (viewOf) and is its own root", () => {
  for (const n of NAV) {
    assert.equal(viewOf(n.href, "meals"), n.root, n.id);
    assert.equal(navOf(n.root), n.id, `${n.id} is current on its own root`);
  }
});

test("canonical roots for the saved pick, with the legacy weight id", () => {
  assert.equal(rootView("weight"), "grow"); // Grow was Weight; the saved id stays
  assert.equal(rootHash("weight"), "#grow");
  assert.equal(rootHash("meals"), "#meals");
  assert.equal(rootHash("diary"), "#diary");
  assert.equal(rootHash("stocky"), "#stocky");
  assert.equal(rootHash("ledger"), "#ledger");
  for (const id of JOURNAL_IDS) assert.equal(viewOf(rootHash(id), "x"), rootView(id), id);
});

test("unset, unknown or an old placeholder pick falls back to Meals", () => {
  for (const id of [null, undefined, "", "soon", "dashboard", "grow", "today", "calendar"]) {
    assert.equal(cleanJournal(id), DEFAULT_JOURNAL, String(id));
    assert.equal(rootView(id), "meals", String(id));
  }
});

test("Grow owns every view with a Grow tab, nested routes included", () => {
  for (const v of ["grow", "home", "baseline", "train", "hbview", "fitness", "activities", "mastery", "crochet"]) {
    assert.ok(growTab(v), v);
    assert.equal(journalOfView(v), "weight", v);
    assert.equal(navOf(v), "grow", v);
  }
  for (const h of ["#health", "#baseline", "#habits", "#mastery", "#mastery/avp", "#crochet/spider-gwen", "#train/s/abc", "#train/history", "#fitness/p1", "#fitness/p1/journey", "#activities", "#pursuits"])
    assert.equal(navOf(viewOf(h, "meals")), "grow", h);
});

test("Meals, Dearly, Stocky and Ledger own their nested pages", () => {
  const cases = { "#meals": "meals", "#mealsets": "meals", "#meals/pregnancy": "meals", "#meals/insights": "meals", "#meals/paste": "meals", "#diary": "dearly", "#diary/write": "dearly", "#diary/read/x1": "dearly",
    "#diary/chapters/2026-12": "dearly", "#mood": "dearly", "#stocky": "stocky", "#stocky/prices": "stocky", "#stocky/item/x": "stocky",
    "#ledger": "ledger", "#ledger/analytics": "ledger", "#ledger/fuel": "ledger", "#ledger/spend/all": "ledger", "#ledger/tax": "ledger",
    "#today": "today", "#calendar": "calendar", "#calendar/2026-12-21": "calendar" };
  for (const [h, id] of Object.entries(cases)) assert.equal(navOf(viewOf(h, "grow")), id, h);
});

test("Show me how and Coming soon light no destination; the app Today is not Grow's My day", () => {
  assert.equal(navOf("guide"), null);
  assert.equal(navOf("soon"), null);
  assert.equal(journalOfView("today"), null);
  assert.equal(journalOfView("calendar"), null);
  assert.equal(navOf(viewOf("#today", "grow")), "today");
  assert.equal(navOf(viewOf("#grow", "meals")), "grow");
  assert.equal(GROW_TABS[0].label, "My day");
  assert.equal(GROW_TABS[0].href, "#grow");
});

test("a bare address is current for whatever journal is picked (from the page, not a fixed tab)", () => {
  assert.ok(isBare("") && isBare("#") && !isBare("#meals"));
  for (const id of JOURNAL_IDS) assert.equal(navOf(viewOf("", rootView(id))), navById(NAV.find((n) => n.journal === id).id).id, id);
});

test("the primary links agree with the way-back areas (a tap inside one journal never offers a way back)", () => {
  const AREA = { meals: "meals", grow: "grow", dearly: "diary", stocky: "stocky", ledger: "ledger", today: "today", calendar: "calendar" };
  for (const n of NAV) assert.equal(areaOf(n.href), AREA[n.id], n.id);
});

// ---------- a deliberate pick ----------
test("from a bare Meals dashboard, picking Ledger pins #meals first so Back returns to Meals", () => {
  assert.deepEqual(pickPlan("", "meals", "ledger"), { pin: "#meals", go: "#ledger", save: "ledger" });
  assert.deepEqual(pickPlan("#", "weight", "stocky"), { pin: "#grow", go: "#stocky", save: "stocky" });
});

test("the wheel's ids and the links' ids give the same plan", () => {
  assert.deepEqual(pickPlan("#ledger", "ledger", "weight"), pickPlan("#ledger", "ledger", "grow"));
  assert.deepEqual(pickPlan("#ledger", "ledger", "diary"), pickPlan("#ledger", "ledger", "dearly"));
});

test("from an explicit address nothing is pinned; the pick is saved and its root opened", () => {
  assert.deepEqual(pickPlan("#health", "weight", "meals"), { pin: null, go: "#meals", save: "meals" });
  assert.deepEqual(pickPlan("#calendar/2026-12-01", "meals", "ledger"), { pin: null, go: "#ledger", save: "ledger" });
});

test("the same journal from a child page opens its root", () => {
  assert.deepEqual(pickPlan("#ledger/analytics", "ledger", "ledger"), { pin: null, go: "#ledger", save: "ledger" });
  assert.deepEqual(pickPlan("#baseline", "weight", "grow"), { pin: null, go: "#grow", save: "weight" });
  assert.deepEqual(pickPlan("#mood", "diary", "dearly"), { pin: null, go: "#diary", save: "diary" });
});

test("already on that root (explicit or bare): back to the top, no new history entry", () => {
  assert.deepEqual(pickPlan("#stocky", "stocky", "stocky"), { pin: null, go: null, save: "stocky" });
  assert.deepEqual(pickPlan("", "meals", "meals"), { pin: null, go: null, save: "meals" });
  assert.deepEqual(pickPlan("#today", "ledger", "today"), { pin: null, go: null, save: null });
});

test("Today and the Calendar save no pick and never pin", () => {
  assert.deepEqual(pickPlan("", "ledger", "today"), { pin: null, go: "#today", save: null });
  assert.deepEqual(pickPlan("#calendar/2026-12-05", "ledger", "calendar"), { pin: null, go: "#calendar", save: null });
});

test("an unknown target does nothing", () => {
  assert.equal(pickPlan("#meals", "meals", "soon"), null);
  assert.equal(pickPlan("#meals", "meals", ""), null);
});
