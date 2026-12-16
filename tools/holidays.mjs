// Malaysian public holidays: check the provider, merge with the reviewed mapping, write the app's yearly files.
//   npm run holidays                      fetch Google's public Malaysia feed (no credentials), report, write changes
//   npm run holidays -- --from file.ics   use a saved copy instead (offline / tests)
//   npm run holidays -- --check           report only, never write (exit 2 when something would change)
//   --report path.md                      also write the review report there (the workflow uploads it)
// Writes public/data/holidays/my-<year>.json for the current and next Malaysian year (the previous year is kept,
// never rewritten) and public/data/holidays/index.json. A run that changes nothing writes nothing. A failed fetch
// or a malformed feed leaves every file as it was and exits 1. Nothing about the family is sent anywhere.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { parseIcs } from "./holidays/ics.mjs";
import { fromGoogle, withIds, mergeYear, sameFile } from "./holidays/normalize.mjs";
import { malaysiaDate } from "../public/logic/calendar.js";

export const FEED = "https://calendar.google.com/calendar/ical/en.malaysia%23holiday%40group.v.calendar.google.com/public/basic.ics";
const OUT = new URL("../public/data/holidays/", import.meta.url);
const REVIEW = new URL("./holidays/reviewed.json", import.meta.url);
const TIMEOUT_MS = 20000, TRIES = 3;

const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const CHECK = args.includes("--check");

async function fetchFeed() {
  let last;
  for (let i = 0; i < TRIES; i++) {
    try {
      const res = await fetch(FEED, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "User-Agent": "holiday-check" } });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!/text\/calendar/.test(res.headers.get("content-type") || "")) throw new Error(`unexpected content type ${res.headers.get("content-type")}`);
      return { text, status: res.status };
    } catch (e) { last = e; await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
  }
  throw last;
}
const readJson = (u) => { try { return JSON.parse(readFileSync(u, "utf8")); } catch (_) { return null; } };
const write = (u, v) => writeFileSync(u, JSON.stringify(v, null, 1) + "\n");

async function main() {
  const lines = [];
  const say = (s = "") => { lines.push(s); console.log(s); };
  const from = opt("--from");
  let text, status = "file";
  try {
    if (from) text = readFileSync(from, "utf8");
    else ({ text, status } = await fetchFeed());
  } catch (e) { fail(`Couldn't fetch the provider feed: ${e.message}. The last good files are unchanged.`); }
  let parsed;
  try { parsed = parseIcs(text); } catch (e) { fail(`The provider feed was refused (${e.message}). The last good files are unchanged.`); }
  const review = readJson(REVIEW) || {};
  const thisYear = +malaysiaDate(Date.now()).slice(0, 4), years = [thisYear, thisYear + 1];
  say(`# Holiday check ${malaysiaDate(Date.now())} (Malaysia date)`);
  say(`Provider: Google public Malaysia holidays (${from ? `saved file ${from}` : `HTTP ${status}`}), ${text.length} bytes, ${parsed.count} events, ${parsed.events.length} after duplicates, ${parsed.cancelled.length} cancelled.`);
  const yearsSeen = {};
  for (const e of parsed.events) yearsSeen[e.date.slice(0, 4)] = (yearsSeen[e.date.slice(0, 4)] || 0) + 1;
  say(`Years in the feed: ${Object.entries(yearsSeen).map(([y, n]) => `${y} (${n})`).join(", ")}`);
  if (parsed.rejects.length) { say(`\n## Refused for review (${parsed.rejects.length})`); parsed.rejects.forEach((r) => say(`- ${r.summary || r.uid}: ${r.reason}`)); }

  const manifest = readJson(new URL("index.json", OUT)) || { schema: 1, years: {} };
  const nextManifest = { schema: 1, years: { ...manifest.years } };
  let changed = 0;
  for (const year of years) {
    const evs = parsed.events.filter((e) => e.date.startsWith(String(year)));
    if (!evs.length) { say(`\n## ${year}\nThe provider has nothing for ${year}. Nothing written; the app shows this year as unavailable.`); continue; }
    const cands = [], unclassified = [];
    let observances = 0;
    for (const e of evs) {
      const g = fromGoogle(e);
      if (g.skip) observances++;
      else if (g.review) unclassified.push(`${e.date} ${e.summary}: ${g.review}`);
      else cands.push(g.row);
    }
    const { file, report, coverage } = mergeYear(year, withIds(cands), review[year]);
    say(`\n## ${year}: ${file.rows.length} rows (${report.confirmed} confirmed, ${report.added} added from the official schedule, ${report.provisional} provisional), ${observances} observances left out, coverage ${coverage}`);
    unclassified.forEach((u) => say(`- Unclassified, not published: ${u}`));
    report.dropped.forEach((d) => say(`- Dropped by review: ${d.id} (${d.why})`));
    report.missingConfirmed.forEach((id) => say(`- A confirmed row is gone from the provider: ${id} (check a change or revocation)`));
    report.open.forEach((o) => say(`- Open: ${o}`));
    file.rows.filter((r) => r.status !== "official").forEach((r) => say(`- Provisional: ${r.date} ${r.title} [${r.scope === "national" ? "national" : r.states.join(" ")}]${r.tentative ? " (tentative)" : ""} id ${r.id}`));
    const path = new URL(`my-${year}.json`, OUT), old = readJson(path);
    nextManifest.years[year] = { file: `my-${year}.json`, coverage, reviewedAt: file.reviewedAt, rows: file.rows.length };
    if (old && sameFile(old, file)) { say(`No change for ${year}.`); continue; }
    changed++;
    if (old) {
      const before = new Map(old.rows.map((r) => [r.id, r])), after = new Map(file.rows.map((r) => [r.id, r]));
      for (const [id, r] of after) if (!before.has(id)) say(`- New: ${r.date} ${r.title}`); else if (JSON.stringify(before.get(id)) !== JSON.stringify(r)) say(`- Changed: ${id}`);
      for (const id of before.keys()) if (!after.has(id)) say(`- Removed: ${id}`);
    }
    if (!CHECK) { mkdirSync(OUT, { recursive: true }); write(path, file); say(`Wrote my-${year}.json.`); }
  }
  if (!sameFile(manifest, nextManifest)) { changed++; if (!CHECK) write(new URL("index.json", OUT), nextManifest); }
  say(changed ? `\n${CHECK ? "Would change" : "Changed"} ${changed} file(s). Review before publishing (docs/holidays.md).` : "\nNo changes.");
  if (opt("--report")) writeFileSync(opt("--report"), lines.join("\n") + "\n");
  if (CHECK && changed) process.exit(2);
}
function fail(msg) {
  console.error(msg);
  if (opt("--report")) writeFileSync(opt("--report"), `# Holiday check failed\n\n${msg}\n`);
  process.exit(1);
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll("\\", "/").split("/").pop())) await main();
