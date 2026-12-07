// Picks the numbers out of the text read from a COROS run picture (features/weight/coros.js does the reading).
// Pure: no DOM, no network. Tests: tests/coros.test.mjs.
//
// Two layouts are known: the older long share with a lap table ("Total 5.02 40:37 8'05" 148") and the
// newer one (Dec 2026) with a tile grid at the top: values sit on one line above their labels
//   2.42 km / Distance
//   28:09 11'39" 11'43"  /  Activity Time  Avg. Pace  Average Effort Pace
//   11'19" 126 238       /  Best km  Average Heart Rate  Calories
//   100 % 30             /  Efficiency  Training Load
// The reader often drops the minute mark in a small pace ("1143"" for 11'43"), so the tile line is read
// with a looser pace pattern that still needs the seconds mark after it.
import { pad } from "../core/util.js";

const Q = "['’‘′`´°]"; // what the minute mark in 9'29" may be read as
const PACE = new RegExp(`(\\d{1,2})\\s*${Q}\\s*(\\d{2})`);
const PACES = new RegExp(PACE.source, "g");
const LOOSE = new RegExp(`(?<![\\d:])(\\d{1,2})\\s*(?:${Q}\\s*)?(\\d{2})\\s*["”″]`, "g"); // 11'43" or 1143"
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const within = (n, lo, hi) => (Number.isFinite(n) && n >= lo && n <= hi ? n : undefined);
const clockSecs = (t) => t.split(":").map(Number).reduce((a, n) => a * 60 + n, 0);

// text: what the reader saw, one line per row of the picture. Returns only the numbers it is sure it found:
// { date?, km?, secs?, pace?, effort?, best?, hr?, hrMax?, hrr?, cadence?, stride?, power?, ground?, kcal?, load? }
export function parseCoros(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const all = lines.join("\n");
  const first = (re) => all.match(re);
  const above = (re) => { const i = lines.findIndex((l) => re.test(l)); return i > 0 ? lines[i - 1] : ""; }; // values sit above their labels
  const num = (m, lo, hi, i = 1) => (m ? within(Number(String(m[i]).replace(",", ".")), lo, hi) : undefined);
  const pace = (m, i = 1) => (m ? within(Number(m[i]) * 60 + Number(m[i + 1]), 150, 1500) : undefined);
  const out = {};

  const d = first(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2}),? (20\d{2})\b/i);
  if (d && Number(d[2]) >= 1 && Number(d[2]) <= 31) out.date = `${d[3]}-${pad(MONTHS.indexOf(d[1].toLowerCase()) + 1)}-${pad(Number(d[2]))}`;

  // Older pictures: the last row of the lap table has distance, time, pace and heart rate together.
  const total = first(new RegExp(`Total\\s+(\\d{1,3}[.,]\\d{1,2})\\s+(\\d{1,3}:\\d{2}(?::\\d{2})?)\\S*\\s+${PACE.source}\\S*\\s+(\\d{2,3})\\b`, "i"));
  if (total) {
    out.km = num(total, 0.1, 100);
    out.secs = within(clockSecs(total[2]), 60, 86400);
    out.pace = pace(total, 3);
    out.hr = num(total, 60, 220, 5);
  }
  out.km ??= num(first(/(\d{1,3}[.,]\d{2})\s*km\b/i), 0.1, 100);
  if (out.secs == null) { const t = above(/Activity Time/i).match(/(\d{1,3}:\d{2}(?::\d{2})?)/); if (t) out.secs = within(clockSecs(t[1]), 60, 86400); }

  // The tile line above "Avg. Pace ... Effort": time, then average pace, then effort pace.
  const tiles = [...above(/Avg\.? ?Pace|Effort/i).matchAll(LOOSE)].map((m) => pace(m)).filter(Boolean);
  out.pace ??= pace(first(new RegExp(`Average\\s+${PACE.source}`, "i"))) ?? tiles[0];
  if (tiles.length >= 2) out.effort = tiles[tiles.length - 1];
  else out.effort = pace([...above(/Effort/i).matchAll(PACES)].pop());
  out.best = pace(first(new RegExp(`Best\\s*km\\s+${PACE.source}`, "i"))) ?? pace([...above(/Best\s*km/i).matchAll(LOOSE)][0]);

  const hr = first(/Heart Rate\s*\(?bpm\)?\s+Max\s+(\d{2,3})\s+Average\s+(\d{2,3})/i);
  out.hrMax = num(hr, 100, 220);
  out.hr ??= num(hr, 60, 220, 2) ?? num(above(/Average Heart|Heart Rate$/i).match(/(\d{2,3})\s*bpm/i), 60, 220) ?? num(first(/(\d{2,3})\s*bpm\b/i), 60, 220);
  out.hrr = num(first(/\bHRR\s+(\d{1,3})\b/), 1, 120);

  out.cadence = num(first(/Cadence.*?Average\s+(\d{2,3})/i), 60, 260);
  out.stride = num(first(/Stride Length.*?Average\s+(\d{2,3})/i), 20, 250);
  out.power = num(first(/Running Power.*?Average\s+(\d{2,4})/i), 20, 1000);
  out.ground = num(first(/Ground Time.*?Average\s+(\d{2,3})/i), 100, 600);
  // Calories: "238 kcal", or the last number on the tile line above "Calories" (the unit is often misread).
  out.kcal = num(first(/(\d{2,4})\s*k?cal\b/i), 10, 9999)
    ?? within(Number(above(/Calories/i).replace(LOOSE, " ").match(/\d{2,4}/g)?.pop()), 10, 9999);
  const load = above(/Training Load/i).replace(/\d+\s*%/g, "").match(/\d+/g);
  if (load) out.load = within(Number(load[load.length - 1]), 1, 2000);

  Object.keys(out).forEach((k) => out[k] === undefined && delete out[k]);
  return out;
}
