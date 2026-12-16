// Malaysian public holidays: check the provider, merge with the reviewed mapping, write the app's yearly files.
//   npm run holidays                      fetch Google's public Malaysia feed (no credentials), report, write changes
//   npm run holidays -- --from file.ics   use a saved copy instead (offline / tests)
//   npm run holidays -- --check           report only, never write (exit 2 when something would change)
//   --report path.md                      also write the review report there (the workflow uploads it)
//   --out dir/  --review file  --today YYYY-MM-DD   (tests: another folder, mapping or day)
// Keeps a rolling window: the current Malaysian year and the next WINDOW_AHEAD years (my-<year>.json + index.json).
// Earlier years are never rewritten or removed. A year is never replaced by a thinner or failed answer (guardYear()).
// A run that changes nothing writes nothing. A failed fetch or a malformed feed leaves every file as it was and exits 1.
// Nothing about the family is sent anywhere.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseIcs } from "./holidays/ics.mjs";
import { fromGoogle, withIds, mergeYear, guardYear, sameFile } from "./holidays/normalize.mjs";
import { malaysiaDate } from "../public/logic/calendar.js";

export const FEED = "https://calendar.google.com/calendar/ical/en.malaysia%23holiday%40group.v.calendar.google.com/public/basic.ics";
export const WINDOW_AHEAD = 5; // this year + the next five
const TIMEOUT_MS = 20000, TRIES = 3;

export const windowYears = (today) => Array.from({ length: WINDOW_AHEAD + 1 }, (_, i) => +today.slice(0, 4) + i);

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

// The whole decision, without touching the disk: parsed feed + reviewed mapping + the files there now → what to write.
// read(name) gives a current file's JSON (or null). Returns { writes: { name: json }, lines, changed }.
export function planRun({ parsed, review = {}, today, read, source = "" }) {
  const lines = [], writes = {};
  const say = (s = "") => lines.push(s);
  const years = windowYears(today);
  say(`# Holiday check ${today} (Malaysia date)`);
  if (source) say(source);
  say(`Window: ${years[0]} to ${years.at(-1)}. Earlier years are kept as they are.`);
  const yearsSeen = {};
  for (const e of parsed.events) yearsSeen[e.date.slice(0, 4)] = (yearsSeen[e.date.slice(0, 4)] || 0) + 1;
  say(`Years in the feed: ${Object.entries(yearsSeen).map(([y, n]) => `${y} (${n})`).join(", ") || "none"}`);
  if (parsed.rejects?.length) { say(`\n## Refused for review (${parsed.rejects.length})`); parsed.rejects.forEach((r) => say(`- ${r.summary || r.uid}: ${r.reason}`)); }

  const manifest = read("index.json") || { schema: 1, years: {} };
  const nextManifest = { schema: 1, years: { ...manifest.years } }; // years outside the window stay listed
  let changed = 0;
  for (const year of years) {
    const evs = parsed.events.filter((e) => e.date.startsWith(String(year)));
    const name = `my-${year}.json`, old = read(name);
    if (!evs.length) {
      say(`\n## ${year}\nThe provider has nothing for ${year}. ${old ? "The published file is kept." : "Nothing written; the app shows this year as unavailable."}`);
      continue;
    }
    const cands = [], unclassified = [];
    let observances = 0;
    for (const e of evs) {
      const g = fromGoogle(e);
      if (g.skip) observances++;
      else if (g.review) unclassified.push(`${e.date} ${e.summary}: ${g.review}`);
      else cands.push(g.row);
    }
    const merged = mergeYear(year, withIds(cands), review[year], old);
    const { file, held, kept } = guardYear(old, merged.file, merged.report);
    const { report } = merged, coverage = held ? (manifest.years[year]?.coverage || "partial") : merged.coverage;
    say(`\n## ${year}: ${file.rows.length} rows (${report.confirmed} confirmed, ${report.added} added from the official schedule, ${report.provisional} provisional), ${observances} observances left out, coverage ${coverage}`);
    if (held) say(`- **Held:** ${held}. The published file is kept; check the provider before trusting this answer.`);
    unclassified.forEach((u) => say(`- Unclassified, not published: ${u}`));
    report.dropped.forEach((d) => say(`- Dropped by review: ${d.id} (${d.why})`));
    report.missingConfirmed.forEach((id) => say(`- A confirmed row is gone from the provider: ${id}${kept.includes(id) ? " (kept from the published file; take it out of confirm if it was revoked)" : ""}`));
    report.moved.forEach((m) => say(`- Moved: ${m.id} was confirmed for ${m.from}, the provider now says ${m.to}. Shown as not yet confirmed until checked again.`));
    report.unpinned.forEach((id) => say(`- Confirm ${id} has no date: write it as { "ref": …, "date": … } so a moved date is caught.`));
    report.open.forEach((o) => say(`- Open: ${o}`));
    file.rows.filter((r) => r.status !== "official").forEach((r) => say(`- Provisional: ${r.date} ${r.title} [${r.scope === "national" ? "national" : r.states.join(" ")}]${r.tentative ? " (tentative)" : ""} id ${r.id}`));
    if (held) continue;
    nextManifest.years[year] = { file: name, coverage, reviewedAt: file.reviewedAt, rows: file.rows.length };
    if (old && sameFile(old, file)) { say(`No change for ${year}.`); continue; }
    changed++;
    if (old) {
      const before = new Map(old.rows.map((r) => [r.id, r])), after = new Map(file.rows.map((r) => [r.id, r]));
      for (const [id, r] of after) if (!before.has(id)) say(`- New: ${r.date} ${r.title}`); else if (JSON.stringify(before.get(id)) !== JSON.stringify(r)) say(`- Changed: ${id}`);
      for (const id of before.keys()) if (!after.has(id)) say(`- Removed: ${id}`);
    } else say(`- New year file.`);
    writes[name] = file;
  }
  if (!sameFile(manifest, nextManifest)) { changed++; writes["index.json"] = nextManifest; }
  return { writes, lines, changed };
}

async function main() {
  const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  const CHECK = args.includes("--check");
  const OUT = opt("--out") ? pathToFileURL(opt("--out").replace(/[\\/]?$/, "/")) : new URL("../public/data/holidays/", import.meta.url);
  const REVIEW = opt("--review") ? pathToFileURL(opt("--review")) : new URL("./holidays/reviewed.json", import.meta.url);
  const readJson = (u) => { try { return JSON.parse(readFileSync(u, "utf8")); } catch (_) { return null; } };
  const fail = (msg) => {
    console.error(msg);
    if (opt("--report")) writeFileSync(opt("--report"), `# Holiday check failed\n\n${msg}\n`);
    process.exit(1);
  };
  const from = opt("--from");
  let text, status = "file";
  try {
    if (from) text = readFileSync(from, "utf8");
    else ({ text, status } = await fetchFeed());
  } catch (e) { fail(`Couldn't fetch the provider feed: ${e.message}. The last good files are unchanged.`); }
  let parsed;
  try { parsed = parseIcs(text); } catch (e) { fail(`The provider feed was refused (${e.message}). The last good files are unchanged.`); }
  const today = opt("--today") || malaysiaDate(Date.now());
  const source = `Provider: Google public Malaysia holidays (${from ? `saved file ${from}` : `HTTP ${status}`}), ${text.length} bytes, ${parsed.count} events, ${parsed.events.length} after duplicates, ${parsed.cancelled.length} cancelled.`;
  const { writes, lines, changed } = planRun({ parsed, review: readJson(REVIEW) || {}, today, read: (n) => readJson(new URL(n, OUT)), source });
  if (!CHECK) {
    mkdirSync(OUT, { recursive: true });
    for (const [n, v] of Object.entries(writes)) { writeFileSync(new URL(n, OUT), JSON.stringify(v, null, 1) + "\n"); lines.push(`Wrote ${n}.`); }
  }
  lines.push(changed ? `\n${CHECK ? "Would change" : "Changed"} ${changed} file(s). Review before publishing (docs/holidays.md).` : "\nNo changes.");
  lines.forEach((l) => console.log(l));
  if (opt("--report")) writeFileSync(opt("--report"), lines.join("\n") + "\n");
  if (CHECK && changed) process.exit(2);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
