import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { REGIONS, CODES, codeOfName, appliesTo, holidaysFor, nextHoliday, coverage, checkFile, yearsIn, holidayItems, DEFAULT_REGION } from "../public/logic/holidays.js";
import { parseIcs, IcsError } from "../tools/holidays/ics.mjs";
import { fromGoogle, withIds, mergeYear, guardYear, sameFile } from "../tools/holidays/normalize.mjs";
import { planRun, windowYears, WINDOW_AHEAD } from "../tools/holidays.mjs";
import { mkdtempSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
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
  for (let y = 2026; y <= 2026 + WINDOW_AHEAD; y++) assert.ok(manifest.years[y], `year ${y} published`);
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

// ---------- the rolling window and the guard (tools/holidays.mjs planRun, normalize.mjs guardYear) ----------
const ics = (evs) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${evs.map(([date, summary, desc = "Public holiday"]) => {
  const d = date.replaceAll("-", ""), next = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6) + 1)).toISOString().slice(0, 10).replaceAll("-", "");
  return `BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:${d}\r\nDTEND;VALUE=DATE:${next}\r\nUID:${d}_${summary.length}@google.com\r\nSUMMARY:${summary}\r\nDESCRIPTION:${desc}\r\nEND:VEVENT\r\n`;
}).join("")}END:VCALENDAR\r\n`;
const yearOf = (y, extra = []) => [[`${y}-01-01`, "New Year's Day"], [`${y}-05-01`, "Labour Day"], [`${y}-08-31`, "National Day"], [`${y}-12-25`, "Christmas Day"], ...extra];
const feed = (years, extra = {}) => parseIcs(ics(years.flatMap((y) => yearOf(y, extra[y] || []))));
const disk = (files) => (n) => (files[n] ? structuredClone(files[n]) : null);
const apply = (files, writes) => ({ ...files, ...structuredClone(writes) });

test("window: this year and the next five, rolling over on 1 January", () => {
  assert.deepEqual(windowYears("2026-12-31"), [2026, 2027, 2028, 2029, 2030, 2031]);
  assert.deepEqual(windowYears("2027-01-01"), [2027, 2028, 2029, 2030, 2031, 2032]);
});
test("rollover: a new year is added, earlier years are never rewritten or dropped", () => {
  const years = [2025, 2026, 2027, 2028, 2029, 2030, 2031, 2032];
  let files = apply({}, planRun({ parsed: feed(years), today: "2026-12-16", read: disk({}) }).writes);
  assert.deepEqual(Object.keys(files["index.json"].years), ["2026", "2027", "2028", "2029", "2030", "2031"]);
  assert.equal(files["my-2032.json"], undefined);
  const y26 = structuredClone(files["my-2026.json"]);
  // New Year: 2026 leaves the window but stays published as it was, 2032 arrives; the feed may even drop 2026 entirely.
  const run = planRun({ parsed: feed(years.filter((y) => y !== 2026)), today: "2027-01-01", read: disk(files) });
  assert.ok(run.writes["my-2032.json"]);
  assert.equal(run.writes["my-2026.json"], undefined);
  files = apply(files, run.writes);
  assert.deepEqual(files["my-2026.json"], y26);
  assert.deepEqual(Object.keys(files["index.json"].years), ["2026", "2027", "2028", "2029", "2030", "2031", "2032"]);
  // Running again changes nothing.
  assert.equal(planRun({ parsed: feed(years), today: "2027-01-01", read: disk(files) }).changed, 0);
});
test("provider failure: a missing year, a thin answer and a broken feed never replace a good year", () => {
  const files = apply({}, planRun({ parsed: feed([2026, 2027]), today: "2026-12-16", read: disk({}) }).writes);
  // The provider suddenly has nothing for 2027: kept, still listed.
  const gone = planRun({ parsed: feed([2026]), today: "2026-12-16", read: disk(files) });
  assert.equal(gone.writes["my-2027.json"], undefined);
  assert.equal(gone.changed, 0);
  assert.match(gone.lines.join("\n"), /The published file is kept/);
  // Only half the holidays come back: held.
  const thin = parseIcs(ics([...yearOf(2026), ["2027-01-01", "New Year's Day"], ["2027-05-01", "Labour Day"]]));
  const run = planRun({ parsed: thin, today: "2026-12-16", read: disk(files) });
  assert.equal(run.writes["my-2027.json"], undefined);
  assert.match(run.lines.join("\n"), /Held:.*2 rows where 4 are published/);
  // A broken response makes the tool exit 1 and leaves every file alone.
  const dir = mkdtempSync(join(tmpdir(), "hol-")), bad = join(dir, "bad.ics"), out = join(dir, "out");
  writeFileSync(bad, "<!doctype html><html>Sorry</html>");
  let code = 0;
  try { execFileSync(process.execPath, ["tools/holidays.mjs", "--from", bad, "--out", out, "--today", "2026-12-16"], { stdio: "pipe" }); } catch (e) { code = e.status; }
  assert.equal(code, 1);
  assert.throws(() => readdirSync(out)); // nothing written, not even the folder
});
test("corrections: a moved confirmed date goes back to provisional; a confirmed row the feed loses is kept", () => {
  const review = { 2026: { confirm: { "2026-labour-day": { ref: "official:x", date: "2026-05-01" }, "2026-national-day": { ref: "official:y", date: "2026-08-31" } } } };
  const files = apply({}, planRun({ parsed: feed([2026]), review, today: "2026-12-16", read: disk({}) }).writes);
  const st = (f, id) => f["my-2026.json"].rows.find((r) => r.id === id);
  assert.equal(st(files, "2026-labour-day").status, "official");
  // The provider moves Labour Day to 2 May and loses National Day.
  const moved = parseIcs(ics([["2026-01-01", "New Year's Day"], ["2026-05-02", "Labour Day"], ["2026-12-25", "Christmas Day"], ["2026-06-01", "Harvest Festival", "Public holiday in Sabah"]]));
  const run = planRun({ parsed: moved, review, today: "2026-12-16", read: disk(files) });
  const next = apply(files, run.writes);
  assert.deepEqual([st(next, "2026-labour-day").date, st(next, "2026-labour-day").status], ["2026-05-02", "provisional"]);
  assert.equal(st(next, "2026-national-day").status, "official"); // kept from the published file
  assert.match(run.lines.join("\n"), /Moved: 2026-labour-day was confirmed for 2026-05-01/);
  // A reviewer confirms the new date: official again.
  review[2026].confirm["2026-labour-day"].date = "2026-05-02";
  const again = apply(next, planRun({ parsed: moved, review, today: "2026-12-16", read: disk(next) }).writes);
  assert.equal(st(again, "2026-labour-day").status, "official");
  // A bare ref (older form) is checked against the published official date and reported.
  const bare = mergeYear(2026, withIds([{ date: "2026-05-03", title: "Labour Day", scope: "national", states: [], excludedStates: [], kind: "holiday", observedFor: null, sourceRef: "google:a", status: "provisional" }]),
    { confirm: { "2026-labour-day": "official:x" } }, again["my-2026.json"]);
  assert.deepEqual(bare.report.moved, [{ id: "2026-labour-day", from: "2026-05-02", to: "2026-05-03" }]);
  assert.deepEqual(bare.report.unpinned, ["2026-labour-day"]);
  // guardYear on its own: nothing published = take the answer.
  assert.equal(guardYear(null, { rows: [] }, { missingConfirmed: [] }).held, null);
});
