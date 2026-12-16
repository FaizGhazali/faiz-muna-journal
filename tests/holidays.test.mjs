import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { REGIONS, CODES, codeOfName, appliesTo, holidaysFor, nextHoliday, coverage, checkFile, yearsIn, holidayItems, DEFAULT_REGION } from "../public/logic/holidays.js";
import { parseIcs, IcsError } from "../tools/holidays/ics.mjs";
import { fromGoogle, withIds, mergeYear, sameFile } from "../tools/holidays/normalize.mjs";
import { ICS_FOLDED, ICS_REVISIONS, ICS_UNSUPPORTED } from "./fixtures/holidays-ics.mjs";

const data = new URL("../public/data/holidays/", import.meta.url);
const y26 = JSON.parse(readFileSync(new URL("my-2026.json", data), "utf8"));
const y27 = JSON.parse(readFileSync(new URL("my-2027.json", data), "utf8"));
const manifest = JSON.parse(readFileSync(new URL("index.json", data), "utf8"));
const on = (region, date) => holidaysFor([y26, y27], region, date, date).map((r) => r.title);

test("all 16 regions with stable codes; Selangor by default", () => {
  assert.equal(REGIONS.length, 16);
  assert.equal(new Set(CODES).size, 16);
  assert.equal(DEFAULT_REGION, "SGR");
  assert.equal(codeOfName("Malacca"), "MLK");
  assert.equal(codeOfName("Kuala Lumpur"), "KUL");
  assert.equal(codeOfName("Atlantis"), null);
});

test("the published files have the right shape and stable ids", () => {
  assert.ok(checkFile(y26, 2026) && checkFile(y27, 2027));
  assert.ok(!checkFile({ ...y26, year: 2027 }, 2027));
  assert.ok(!checkFile({ schema: 1, year: 2026, rows: [{ id: "x", date: "2026-01-01", title: "t", scope: "states", states: ["XXX"], excludedStates: [], status: "official" }] }, 2026));
  for (const f of [y26, y27]) assert.equal(new Set(f.rows.map((r) => r.id)).size, f.rows.length);
  assert.deepEqual(Object.keys(manifest.years).sort(), ["2026", "2027"]);
});

test("checks from the brief: Selangor vs Kelantan, Christmas, KL on 1 Feb 2026", () => {
  assert.deepEqual(on("SGR", "2026-12-11"), ["Sultan of Selangor's Birthday"]);
  assert.deepEqual(on("KTN", "2026-12-11"), []);
  assert.deepEqual(on("SGR", "2026-12-25"), ["Christmas Day"]);
  assert.deepEqual(on("SBH", "2026-12-25"), ["Christmas Day"]);
  assert.deepEqual(on("SGR", "2027-01-01"), ["New Year's Day"]);
  assert.deepEqual(on("KTN", "2027-01-01"), []);
  assert.deepEqual(on("KUL", "2026-02-01"), ["Federal Territory Day", "Thaipusam"]); // two distinct holidays, same day
  assert.equal(on("KUL", "2026-02-02").length, 2); // both replacement days stay distinct
  // Christmas Eve in Sabah isn't readable in the official table yet: never guessed
  assert.deepEqual(on("SBH", "2026-12-24"), []);
});

test("national rows and exclusions, overlap, next holiday", () => {
  const n = { scope: "national", states: [], excludedStates: ["SWK"] };
  assert.ok(appliesTo(n, "SGR") && !appliesTo(n, "SWK"));
  assert.ok(!appliesTo({ scope: "states", states: ["SGR"], excludedStates: [] }, "KUL"));
  assert.equal(nextHoliday([y26, y27], "SGR", "2026-12-16").title, "Christmas Day");
  assert.equal(nextHoliday([y26], "SGR", "2026-12-26"), null); // only 2026 loaded: nothing after Christmas
  assert.deepEqual(yearsIn("2026-11-30", "2027-01-03"), [2026, 2027]);
  const items = holidayItems(holidaysFor([y27], "SGR", "2027-01-01", "2027-01-01"), "SGR");
  assert.equal(items[0].status, "provisional");
  assert.match(items[0].subtitle, /Not yet confirmed/);
});

test("coverage: unknown year, partial, full", () => {
  assert.equal(coverage(undefined, null, 2026), "loading");
  assert.equal(coverage(manifest, null, 2030), "missing");
  assert.equal(coverage(manifest, y26, 2026), "partial");
  assert.equal(coverage({ years: { 2026: { coverage: "full" } } }, { rows: [{ status: "official" }] }, 2026), "full");
  assert.equal(coverage({ years: { 2026: { coverage: "full" } } }, { rows: [{ status: "provisional" }] }, 2026), "partial");
});

test("ICS: folded lines, escaped text, exclusive DTEND", () => {
  const { events, rejects } = parseIcs(ICS_FOLDED);
  assert.equal(rejects.length, 0);
  assert.equal(events.length, 2);
  assert.equal(events[0].date, "2026-02-01");
  assert.equal(events[0].description, "Public holiday in Kuala Lumpur, Labuan, Putrajaya");
  assert.equal(events[1].description.split("\n")[0], "Observance");
});
test("ICS: duplicate revisions keep the newest, cancellations remove", () => {
  const { events, cancelled } = parseIcs(ICS_REVISIONS);
  assert.deepEqual(events.map((e) => [e.uid, e.date]), [["a@x", "2026-03-21"]]);
  assert.deepEqual(cancelled, ["b@x"]);
});
test("ICS: unsupported encodings go to review, not lost", () => {
  const { events, rejects } = parseIcs(ICS_UNSUPPORTED);
  assert.equal(events.length, 0);
  assert.deepEqual(rejects.map((r) => r.reason), ["repeat rule (not supported, check by hand)", "not an all-day date", "spans more than one day"]);
});
test("ICS: outage, HTML, empty and truncated responses fail closed", () => {
  assert.throws(() => parseIcs(""), IcsError);
  assert.throws(() => parseIcs("<!doctype html><html>Sign in</html>"), IcsError);
  assert.throws(() => parseIcs("BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:a\n"), IcsError);
  assert.throws(() => parseIcs("x".repeat(2_000_001)), IcsError);
});

test("normalise: observances skipped, unknown regions to review, observed days marked", () => {
  const ev = (summary, description) => ({ uid: "u", date: "2026-02-02", summary, description });
  assert.equal(fromGoogle(ev("Valentine's Day", "Observance\nTo hide observances")).skip, "observance");
  assert.match(fromGoogle(ev("X Day (regional holiday)", "Public holiday in Atlantis")).review, /unknown region/);
  assert.match(fromGoogle(ev("X Day", "Something else")).review, /unclassified/);
  const r = fromGoogle(ev("Day off for Thaipusam (regional holiday)", "Public holiday in Selangor, Kuala Lumpur")).row;
  assert.deepEqual([r.kind, r.observedFor, r.states, r.status], ["observed", "Thaipusam", ["KUL", "SGR"], "provisional"]);
  const t = fromGoogle(ev("Hari Raya Puasa (tentative)", "Public holiday\nDate is tentative and may change.")).row;
  assert.deepEqual([t.scope, t.title, t.tentative], ["national", "Hari Raya Puasa", true]);
});
test("merge: confirm, add, drop; unknowns never promoted; a missing confirmed row is reported", () => {
  const cands = withIds([
    { date: "2026-05-01", title: "Labour Day", scope: "national", states: [], excludedStates: [], kind: "holiday", observedFor: null, sourceRef: "google:a", status: "provisional" },
    { date: "2026-05-02", title: "Odd Day", scope: "national", states: [], excludedStates: [], kind: "holiday", observedFor: null, sourceRef: "google:b", status: "provisional" },
  ]);
  const { file, report, coverage: cov } = mergeYear(2026, cands, {
    confirm: { "2026-labour-day": "official:x", "2026-gone": "official:y" },
    add: [{ date: "2026-12-11", title: "Sultan of Selangor's Birthday", states: ["SGR"], sourceRef: "official:z" }],
  });
  assert.equal(file.rows.find((r) => r.id === "2026-labour-day").status, "official");
  assert.equal(file.rows.find((r) => r.id === "2026-odd-day").status, "provisional");
  assert.equal(file.rows.find((r) => r.id === "2026-sultan-of-selangors-birthday").scope, "states");
  assert.deepEqual(report.missingConfirmed, ["2026-gone"]);
  assert.equal(cov, "partial");
  assert.ok(sameFile(file, mergeYear(2026, cands, { confirm: { "2026-labour-day": "official:x", "2026-gone": "official:y" }, add: [{ date: "2026-12-11", title: "Sultan of Selangor's Birthday", states: ["SGR"], sourceRef: "official:z" }] }).file));
});
