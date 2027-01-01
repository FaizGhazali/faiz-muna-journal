// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { FEATURES, ACCESS, JOURNAL_NAMES, canUse, availableFeatures, searchFeatures, firstHit, featureById, tipEligible, BROWSE, browseGroups } from "../public/logic/discovery.js";
import { readFileSync } from "node:fs";
import { searchKey } from "../public/logic/search.js";
import { viewOf } from "../public/logic/grow.js";
import { areaOf, placeName } from "../public/logic/places.js";
import { FUEL_PAGE, ANALYTICS_PAGE } from "../public/logic/fuel.js";

const ME = { self: "p1", viewed: "p1", widget: false };
const PARTNER = { self: "p1", viewed: "p2", widget: false };
const ids = (r) => r.map((f) => f.id);

// D04-01: one catalogue
test("ids are unique and every guide from Show me how is still there", () => {
  const all = ids(FEATURES);
  assert.equal(new Set(all).size, all.length);
  for (const id of ["weigh", "body", "meal", "run", "mood", "diary", "stocky", "crochet", "fold", "shops", "widget", "zoom"]) assert.ok(all.includes(id), id);
});

test("every feature has words, a known journal, access and a handler that resolves", () => {
  const known = new Set(["home", "grow", "meals", "mealsets", "diary", "stocky", "ledger", "calendar", "crochet", "mastery", "train", "activities", "baseline", "hbview", "recap"]); // + Baseline and Habits (21 Dec 2026), Fitness recap (1 Jan 2027)
  for (const f of FEATURES) {
    assert.ok(f.title && f.blurb && f.icon, f.id);
    assert.ok(JOURNAL_NAMES[f.journal], `${f.id} journal`);
    assert.ok(ACCESS.includes(f.access), `${f.id} access`);
    assert.ok(Array.isArray(f.aliases) && f.aliases.length && f.aliases.every((a) => searchKey(a)), `${f.id} aliases`);
    assert.ok(["go", "page", "shops", "documents", "widget", null].includes(f.open), `${f.id} open`);
    if (f.open === "go") {
      assert.match(f.destination, /^#[a-z]+(\/[a-z]+)?$/, `${f.id} destination`);
      assert.ok(known.has(viewOf(f.destination, "meals")), `${f.id} → ${viewOf(f.destination, "meals")}`);
      assert.notEqual(placeName(f.destination), "where you were", `${f.id} has a page name for the way back`);
    } else if (f.open === "page") {
      assert.match(f.destination, /^\/[a-z]+\.html$/);
      assert.ok(readFileSync(new URL("../public" + f.destination, import.meta.url), "utf8").length);
    } else assert.equal(f.destination, null, f.id);
  }
});

test("no alias belongs to two features", () => {
  const seen = new Map();
  for (const f of FEATURES) for (const a of f.aliases) {
    const k = searchKey(a);
    assert.ok(!seen.has(k), `"${a}" is on ${seen.get(k)} and ${f.id}`);
    seen.set(k, f.id);
  }
});

test("Fuel has one path, the same page Analytics links to", () => {
  const fuel = featureById("fuel");
  assert.equal(fuel.destination, FUEL_PAGE);
  assert.equal(FUEL_PAGE, "#ledger/fuel");
  assert.equal(ANALYTICS_PAGE, "#ledger/analytics");
  assert.equal(viewOf(FUEL_PAGE, "meals"), "ledger");
  assert.equal(areaOf(FUEL_PAGE), "ledger");
  assert.equal(FEATURES.filter((f) => f.destination === FUEL_PAGE).length, 1);
  assert.ok(fuel.tour);
});

// D04-04: English and Malay
test("minyak, PETROL, isi minyak and Setel put Fuel first", () => {
  for (const q of ["minyak", "PETROL", "isi minyak", "Setel", "  bahan   api ", "petrol!", "Fuel"]) assert.equal(searchFeatures(q, ME).hits[0]?.id, "fuel", q);
});

test("petrol is Fuel before Shops, whose words only contain petronas", () => {
  const r = ids(searchFeatures("petrol", ME).hits);
  assert.equal(r[0], "fuel");
  assert.ok(r.indexOf("shops") > 0);
});

test("barang dapur, berat, harga, kalendar and makan reach the right place, one row per id", () => {
  const cases = { "barang dapur": "stocky", berat: "weigh", harga: "price", kalendar: "calendar", makan: "meal", "set makanan": "sets", belanja: "spend", lari: "run", diari: "diary", mengait: "crochet" };
  for (const [q, id] of Object.entries(cases)) {
    const r = searchFeatures(q, ME).hits;
    assert.equal(r[0]?.id, id, q);
    assert.equal(new Set(ids(r)).size, r.length, `${q} no duplicates`);
  }
});

test("an empty query lists everything available", () => {
  assert.deepEqual(ids(searchFeatures("  ", ME).hits), ids(availableFeatures(ME)));
});

// D04-05: recovery
test("a typo offers Fuel as Did you mean, and Enter opens nothing", () => {
  const r = searchFeatures("petorl", ME);
  assert.deepEqual(r.hits, []);
  assert.equal(r.close[0]?.id, "fuel");
  assert.equal(firstHit("petorl", ME), null);
  assert.equal(firstHit("minyak", ME)?.id, "fuel");
  assert.equal(firstHit("", ME), null);
});

test("unknown words and markup find nothing", () => {
  assert.deepEqual(searchFeatures("zzqx", ME), { hits: [], close: [] });
  assert.deepEqual(searchFeatures("<img src=x onerror=alert(1)>", ME).hits.length < FEATURES.length, true);
  assert.equal(firstHit("#ledger/fuel", ME)?.id, "fuel"); // matched as words ("ledger fuel"), never used as an address
});

// D04-07: two people
test("nobody signed in sees nothing", () => {
  assert.deepEqual(availableFeatures({ self: null, viewed: "p1" }), []);
  assert.equal(canUse(featureById("fuel"), {}), false);
});

test("the other person's view hides personal actions, even among close matches; Fuel stays", () => {
  const avail = ids(availableFeatures(PARTNER));
  for (const id of ["weigh", "body", "meal", "run", "mood", "diary"]) assert.ok(!avail.includes(id), id);
  assert.ok(avail.includes("fuel"));
  assert.deepEqual(searchFeatures("berat", PARTNER).hits, []);
  assert.ok(!ids(searchFeatures("brat", PARTNER).close).includes("weigh"));
  assert.equal(searchFeatures("minyak", PARTNER).hits[0].id, "fuel");
});

test("an unknown For hides personal actions too", () => {
  assert.equal(canUse(featureById("weigh"), { self: "p1", viewed: null }), false);
  assert.equal(canUse(featureById("weigh"), ME), true);
});

test("the widget is only for Android phones (not desktop, not the demo)", () => {
  assert.equal(canUse(featureById("widget"), ME), false);
  assert.equal(canUse(featureById("widget"), { ...ME, widget: true }), true);
});

// D04-09 (rules only; the tip itself isn't switched on)
test("tipEligible: own fills on Analytics, once a day, never after dismissal or adoption", () => {
  const base = { onAnalytics: true, ownView: true, ownFills: 2, busy: false, flags: {}, today: "2026-12-17" };
  assert.equal(tipEligible(base), true);
  assert.equal(tipEligible({ ...base, ownFills: 0 }), false);
  assert.equal(tipEligible({ ...base, ownView: false }), false);
  assert.equal(tipEligible({ ...base, busy: true }), false);
  assert.equal(tipEligible({ ...base, onAnalytics: false }), false);
  assert.equal(tipEligible({ ...base, flags: { lastShown: "2026-12-17" } }), false);
  assert.equal(tipEligible({ ...base, flags: { lastShown: "2026-12-18" } }), false); // a clock set backwards can't repeat it
  assert.equal(tipEligible({ ...base, flags: { lastShown: "2026-12-16" } }), true);
  assert.equal(tipEligible({ ...base, flags: { dismissed: { fuel: true } } }), false);
  assert.equal(tipEligible({ ...base, flags: { adopted: { fuel: true } } }), false);
});

// ---------- Find a feature: the blank directory (21 Dec 2026, CLAUDE-NAVIGATION.md) ----------
const ANDROID = { ...ME, widget: true };
test("Browse by journal: groups in order Meals, Grow, Dearly, Stocky, Ledger, Calendar, Anywhere", () => {
  assert.deepEqual(BROWSE.map((b) => JOURNAL_NAMES[b.journal]), ["Meals", "Grow", "Dearly", "Stocky", "Ledger", "Calendar", "Anywhere"]);
  assert.deepEqual(browseGroups(ANDROID).map((g) => g.name), ["Meals", "Grow", "Dearly", "Stocky", "Ledger", "Calendar", "Anywhere"]);
  assert.deepEqual(browseGroups(ME).map((g) => g.hint), ["Food and meal sets", "Health, habits and running", "Diary and mood", "Groceries and prices", "Spending and fuel", "Plans and dates", "Tools and tips"]);
});

test("each usable feature appears exactly once, under its own journal, in catalogue order", () => {
  for (const c of [ME, PARTNER, ANDROID]) {
    const groups = browseGroups(c), all = groups.flatMap((g) => ids(g.features));
    assert.equal(new Set(all).size, all.length);
    assert.deepEqual([...all].sort(), ids(availableFeatures(c)).sort());
    for (const g of groups) {
      assert.ok(g.features.every((f) => f.journal === g.journal), g.journal);
      assert.deepEqual(ids(g.features), ids(availableFeatures(c).filter((f) => f.journal === g.journal)));
    }
  }
  for (const f of FEATURES) assert.ok(BROWSE.some((b) => b.journal === f.journal), `${f.id} has a group`);
});

test("empty groups are left out, and nobody signed in gets none", () => {
  assert.deepEqual(browseGroups({ self: null, viewed: null }), []);
  const only = browseGroups(PARTNER, FEATURES.filter((f) => f.access === "self" || f.journal === "calendar"));
  assert.deepEqual(only.map((g) => g.journal), ["calendar"]);
  assert.ok(browseGroups(PARTNER).every((g) => g.features.length > 0));
});

test("a hint never advertises a feature the person can't use now", () => {
  const groups = Object.fromEntries(browseGroups(PARTNER).map((g) => [g.journal, g]));
  assert.ok(!groups.diary, "Dearly's features are all personal: no group on the other person's view");
  assert.equal(groups.meals.hint, "Foods & sets · Meal insights · 1 more"); // not "Food and …": logging food is yours only
  assert.ok(!/health|habit|running/i.test(groups.weight.hint), groups.weight.hint);
  assert.ok(groups.weight.features.every((f) => groups.weight.hint.includes(f.title) || /more$/.test(groups.weight.hint)));
  assert.equal(groups.stocky.hint, "Groceries and prices"); // shared: the usual hint
  for (const b of BROWSE) for (const id of b.covers) assert.ok(featureById(id), `${b.journal} covers ${id}`);
});

// ---------- Habits and Baseline in the catalogue ----------
test("Habits and Baseline are in the catalogue with real destinations and personal access", () => {
  const h = featureById("habits"), b = featureById("baseline");
  assert.equal(h.destination, "#habits"); assert.equal(viewOf(h.destination, "meals"), "hbview");
  assert.equal(b.destination, "#baseline"); assert.equal(viewOf(b.destination, "meals"), "baseline");
  for (const f of [h, b]) {
    assert.equal(f.journal, "weight"); assert.equal(f.open, "go"); assert.equal(f.access, "self"); assert.ok(f.tour, f.id);
    assert.equal(areaOf(f.destination), "grow");
  }
  assert.equal(placeName("#habits"), "Habits");
  assert.equal(placeName("#baseline"), "Baseline");
});

test("English and Malay words find them; other people's view doesn't", () => {
  for (const q of ["habits", "habit tracker", "tabiat", "rutin harian", "Tabiat"]) assert.equal(searchFeatures(q, ME).hits[0]?.id, "habits", q);
  for (const q of ["baseline", "health summary", "ringkasan kesihatan", "Ringkasan  Kesihatan"]) assert.equal(searchFeatures(q, ME).hits[0]?.id, "baseline", q);
  for (const q of ["tabiat", "ringkasan kesihatan"]) assert.deepEqual(searchFeatures(q, PARTNER).hits, [], q);
  assert.equal(searchFeatures("habbits", ME).close[0]?.id, "habits"); // a typo: Did you mean, never opened by Enter
  assert.equal(firstHit("habbits", ME), null);
});

test("the new entries don't take over an older, more specific answer", () => {
  const cases = { health: "weigh", berat: "weigh", "check in": "body", tick: "crochet", month: "calendar", ring: "spend", minyak: "fuel", petrol: "fuel", makan: "meal", mood: "mood" };
  for (const [q, id] of Object.entries(cases)) assert.equal(searchFeatures(q, ME).hits[0]?.id, id, q);
});

test("every walkthrough in the catalogue has real steps in shell/tour.js, and only those", () => {
  const src = readFileSync(new URL("../public/shell/tour.js", import.meta.url), "utf8");
  const steps = /const STEPS = \{([^}]*)\}/.exec(src)[1].split(",").map((p) => p.split(":")[0].trim()).filter(Boolean).sort();
  assert.deepEqual(steps, ids(FEATURES.filter((f) => f.tour)).sort());
  assert.deepEqual(steps, ["baseline", "fuel", "habits", "weigh"]);
  for (const id of ["habits", "baseline"]) assert.match(src, new RegExp(`${id}: \\["`), `${id} has a finish card`);
});

test("22 Dec 2026 entries: English and Malay find them, destinations are real, older answers unchanged", () => {
  const cases = { tax: ["income tax", "cukai", "LHDN"], statement: ["import statement", "penyata kad"], review: ["review my day", "semak hari"],
    weekly: ["weekly reflection", "refleksi mingguan"], chapters: ["year in review", "imbas kembali"], backup: ["backup", "sandaran"] };
  for (const [id, qs] of Object.entries(cases)) for (const q of qs) assert.equal(searchFeatures(q, ME).hits[0]?.id, id, q);
  assert.equal(viewOf(featureById("tax").destination, "meals"), "ledger");
  assert.equal(viewOf(featureById("chapters").destination, "meals"), "diary");
  for (const q of ["semak hari", "refleksi mingguan"]) assert.deepEqual(searchFeatures(q, PARTNER).hits, [], q); // personal: own view only
  assert.equal(searchFeatures("cukai", PARTNER).hits[0]?.id, "tax"); // shared page: still found
  const older = { card: "fold", hide: "fold", save: searchFeatures("save", ME).hits[0]?.id, find: "shops", chart: "zoom" };
  for (const [q, id] of Object.entries(older)) assert.equal(searchFeatures(q, ME).hits[0]?.id, id, q);
});

// ---------- Meals' local views (22 Dec 2026): Paste CSV, Insights, Pregnancy menu ----------
test("csv, paste and tampal csv find Paste meal CSV for your own view, and nothing for the partner's", () => {
  for (const q of ["paste csv", "csv", "paste", "tampal csv", "Import Meal CSV"]) {
    assert.ok(ids(searchFeatures(q, ME).hits).includes("mealcsv"), q);
    assert.ok(!ids(searchFeatures(q, PARTNER).hits).includes("mealcsv"), `${q} hidden on the partner's view`);
  }
  assert.equal(searchFeatures("paste csv", ME).hits[0]?.id, "mealcsv");
  assert.equal(searchFeatures("tampal csv", ME).hits[0]?.id, "mealcsv");
  assert.equal(searchFeatures("csv", ME).hits[0]?.id, "mealcsv");
  assert.equal(viewOf(featureById("mealcsv").destination, "grow"), "meals");
  assert.equal(placeName("#meals/paste"), "Meals");
});

test("Meal insights and the Pregnancy menu find their pages, and the partner's view only gets Insights", () => {
  assert.equal(searchFeatures("calorie history", ME).hits[0]?.id, "mealinsights");
  assert.equal(searchFeatures("sejarah kalori", ME).hits[0]?.id, "mealinsights");
  assert.equal(searchFeatures("calorie trend", PARTNER).hits[0]?.id, "mealinsights");
  assert.equal(searchFeatures("menu hamil", ME).hits[0]?.id, "pregnancymenu");
  assert.equal(searchFeatures("expecting", ME).hits[0]?.id, "pregnancymenu");
  assert.equal(featureById("pregnancymenu").destination, "#meals/pregnancy");
  assert.equal(viewOf("#meals/pregnancy", "grow"), "meals");
  assert.equal(viewOf("#meals/insights", "grow"), "meals");
  assert.equal(placeName("#meals/insights"), "Meals · Insights");
  assert.equal(placeName("#meals/pregnancy"), "Pregnancy menu");
  assert.equal(placeName("#mealsets"), "Foods & sets");
  assert.equal(featureById("sets").title, "Foods & sets");
});
