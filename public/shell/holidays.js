// Malaysian public holiday files for any page that shows them (the Calendar, Dearly's holiday tags), loaded once.
// The data is public, reviewed and same-origin (public/data/holidays/, made by tools/holidays.mjs); nothing is fetched
// from Google and nothing about holidays is stored in Firestore. The manifest says which years exist; each year's file is
// fetched once a session and kept on this phone as the last good copy, which is used (marked stale) when the network or
// the file fails. Pure rules: logic/holidays.js.
// Each person's region is their own setting, prefs/{person}.calendar.region (default Selangor): regionOf(pid) reads it
// for either person (reads are family-wide; only the Calendar writes it, for the signed-in person).
import { doc, onSnapshot } from "../core/fs.js";
import { checkFile, isRegion, DEFAULT_REGION } from "../logic/holidays.js";
import { selfId } from "../core/owner.js";

const BASE = "/data/holidays/";
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
};
let db = null;
let manifest, asked = null; // manifest: undefined = loading, null = unavailable
const files = {}, stale = {}, regions = {}, unsubs = {};
const subs = new Set();
const tell = () => subs.forEach((fn) => fn());

export function initHolidays(o) { db = o.db; }
export const onHolidays = (fn) => subs.add(fn);
export const holidayManifest = () => manifest;
export const holidayFiles = () => Object.values(files);
export const holidayFile = (y) => files[y] || null;
export const holidayStale = (y) => !!stale[y];

async function getJson(path) {
  const res = await fetch(path, { cache: "no-cache" });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}
// The manifest, fetched again when `fresh` (the Calendar does on coming back to the app), else once a session.
async function loadManifest(fresh) {
  if (asked && !fresh) return asked;
  asked = (async () => {
    try { manifest = await getJson(`${BASE}index.json`); store.set("journal-hol-index", manifest); }
    catch (_) { manifest = store.get("journal-hol-index", null); }
  })();
  return asked;
}
async function loadYear(y) {
  if (files[y] && !stale[y]) return false;
  const m = manifest?.years?.[y];
  if (!m) return false;
  try {
    const f = await getJson(`${BASE}${m.file}`);
    if (!checkFile(f, y)) throw new Error("bad file");
    files[y] = f; stale[y] = false; store.set(`journal-hol-${y}`, f);
  } catch (_) {
    const last = store.get(`journal-hol-${y}`, null);
    if (!last || !checkFile(last, y) || files[y]) return false;
    files[y] = last; stale[y] = true;
  }
  return true;
}
// Makes sure these years are here; tells every page once something new arrived.
export async function loadHolidays(years, { fresh = false } = {}) {
  const before = manifest;
  await loadManifest(fresh);
  const got = await Promise.all([...new Set(years)].map(loadYear));
  if (manifest !== before || got.some(Boolean)) tell(); // only news: a page redrawing on this may ask again safely
}

// A person's holiday region, kept live. Before their prefs load: this phone's copy for the Calendar's choice, else Selangor.
export function regionOf(pid) {
  if (!pid) return DEFAULT_REGION;
  if (!unsubs[pid] && db) {
    unsubs[pid] = onSnapshot(doc(db, "prefs", pid), (s) => {
      const r = s.exists() ? s.data()?.calendar?.region : null, was = regions[pid];
      regions[pid] = isRegion(r) ? r : DEFAULT_REGION;
      if (regions[pid] !== was) tell();
    }, () => {});
  }
  const here = pid === selfId() ? store.get("journal-cal-region", null) : null;
  return regions[pid] || (isRegion(here) ? here : DEFAULT_REGION);
}
export function stopHolidays() { Object.values(unsubs).forEach((u) => u()); for (const k of Object.keys(unsubs)) delete unsubs[k]; for (const k of Object.keys(regions)) delete regions[k]; }
