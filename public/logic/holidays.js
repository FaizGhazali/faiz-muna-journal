// Malaysian public holidays for the Calendar (built 16 Dec 2026). Pure rules only, tested in tests/holidays.test.mjs.
// The data is a reviewed, same-origin yearly file (public/data/holidays/my-<year>.json, made by tools/holidays.js);
// the app never asks Google itself. A row is { id, date, title, scope: national|states, states, excludedStates,
// kind: holiday|observed, observedFor, sourceRef, status: official|provisional }. Holidays are read-only.
import { addDays } from "../core/util.js";

export const SCHEMA = 1;
// The 13 states and 3 federal territories, stable codes. `aka` = how other sources (Google) spell them.
export const REGIONS = [
  { code: "JHR", name: "Johor" }, { code: "KDH", name: "Kedah" }, { code: "KTN", name: "Kelantan" },
  { code: "MLK", name: "Melaka", aka: ["Malacca"] }, { code: "NSN", name: "Negeri Sembilan" }, { code: "PHG", name: "Pahang" },
  { code: "PNG", name: "Penang", aka: ["Pulau Pinang"] }, { code: "PRK", name: "Perak" }, { code: "PLS", name: "Perlis" },
  { code: "SBH", name: "Sabah" }, { code: "SWK", name: "Sarawak" }, { code: "SGR", name: "Selangor" }, { code: "TRG", name: "Terengganu" },
  { code: "KUL", name: "Kuala Lumpur" }, { code: "LBN", name: "Labuan" }, { code: "PJY", name: "Putrajaya" },
];
export const CODES = REGIONS.map((r) => r.code);
export const DEFAULT_REGION = "SGR"; // this household: Selangor, shown and changeable
export const regionName = (code) => REGIONS.find((r) => r.code === code)?.name || "";
export const isRegion = (code) => CODES.includes(code);
// A state name as written by a source → its code, or null (unknown names go to the review report, never guessed).
export function codeOfName(name) {
  const n = String(name || "").trim().toLowerCase();
  const r = REGIONS.find((x) => x.name.toLowerCase() === n || (x.aka || []).some((a) => a.toLowerCase() === n));
  return r ? r.code : null;
}

export const appliesTo = (row, region) => (row.scope === "national"
  ? !(row.excludedStates || []).includes(region) : (row.states || []).includes(region));

// Every year's rows for one region inside [from, to], one per holiday id, in date order.
export function holidaysFor(files, region, from, to) {
  const seen = new Set(), out = [];
  for (const f of files) for (const r of f?.rows || []) {
    if (r.date < from || r.date > to || seen.has(r.id) || !appliesTo(r, region)) continue;
    seen.add(r.id); out.push(r);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}
export function nextHoliday(files, region, today, days = 400) {
  return holidaysFor(files, region, today, addDays(today, days))[0] || null;
}
// The calendar projection for holiday rows.
export const holidayItems = (rows, region) => rows.map((r) => ({
  key: `holiday:${r.id}`, source: "holiday", sourceId: r.id, date: r.date, endDate: r.date, start: "", end: "",
  title: r.title, subtitle: [r.kind === "observed" ? "Replacement day" : "", r.status === "provisional" ? "Not yet confirmed" : "", regionName(region)].filter(Boolean).join(" · "),
  owner: "both", status: r.status, actionKey: "holiday", row: r,
}));

// How much we know about a year: "loading", "missing" (no file: holiday data unavailable for this year),
// "partial" (some rows still provisional or the file says so), "full".
export function coverage(manifest, file, year) {
  if (manifest === undefined) return "loading";
  const m = manifest?.years?.[year];
  if (!m || !file) return "missing";
  return m.coverage === "full" && !(file.rows || []).some((r) => r.status !== "official") ? "full" : "partial";
}
export function coverageText(state, year, region) {
  if (state === "missing") return `Holiday data for ${year} isn't available yet.`;
  if (state === "partial") return `${year}: some ${regionName(region)} holidays aren't confirmed yet.`;
  return "";
}

// A file is used only when it has the right shape; anything else counts as unavailable (last good kept by the app).
export function checkFile(f, year) {
  if (!f || f.schema !== SCHEMA || f.year !== year || !Array.isArray(f.rows)) return false;
  return f.rows.every((r) => r && typeof r.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date.startsWith(String(year))
    && typeof r.title === "string" && (r.scope === "national" || r.scope === "states")
    && Array.isArray(r.states) && r.states.every(isRegion) && Array.isArray(r.excludedStates) && r.excludedStates.every(isRegion)
    && ["official", "provisional"].includes(r.status));
}
// Years a window touches (holiday years run on Malaysian civil dates, which is all a date string is).
export function yearsIn(from, to) {
  const out = [];
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) out.push(y);
  return out;
}
