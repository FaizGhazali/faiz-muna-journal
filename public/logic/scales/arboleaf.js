// Arboleaf (made by Yolanda): the "Body Composition Analysis" report the Arboleaf app exports as a PDF (three pages of
// pictures, so there's no text in it to take) or shows on screen. This adapter reads that report's words, as the phone's
// text reader sees them, into logic/body.js's read. Gemini doesn't need it: it reads any scale's report straight into
// the same shape (modal/receipt_reader.py, /read-scale). Pure; tests in tests/body.test.mjs.
import { readLabelled, readStamp, segmentPairs, pctOr } from "./text.js";

export const id = "arboleaf";
export const name = "Arboleaf";
// The report's footer names Yolanda; its title and "Fitness score" together are Arboleaf's layout.
export const detect = (text) => /yolanda|arboleaf/i.test(text) || (/body composition analysis/i.test(text) && /fitness score/i.test(text));

// Most specific first: "Body Water Percentage" before "Body Water", "Skeletal Muscle (%)" is the same label read by unit.
const LABELS = [
  { re: /muscle\s*mass\s*percentage/i, field: "musclePct" },
  { re: /skeletal\s*muscle(?:\s*\(%\))?/i, field: pctOr("skeletalPct", "skeletalKg") },
  { re: /soft\s*lean\s*mass/i, field: "softLeanKg" },
  { re: /fat[\s-]*free\s*(?:mass|body\s*weight)|\bLBM\b/i, field: "leanKg" },
  { re: /body\s*water(?:\s*percentage)?/i, field: pctOr("waterPct", "waterKg") },
  { re: /bone\s*mass(?:\s*percentage)?/i, field: pctOr("bonePct", "boneKg") },
  { re: /protein(?:\s*percentage)?/i, field: pctOr("proteinPct", "proteinKg") },
  { re: /subcutaneous\s*fat(?:\s*percentage)?/i, field: pctOr("subFatPct", "subFatKg") },
  { re: /body\s*fat\s*mass/i, field: "fatKg" },
  { re: /\bPBF\b|body\s*fat\s*percentage/i, field: "fatPct" },
  { re: /visceral\s*fat/i, field: "visceral" },
  { re: /\bBMI\b/i, field: "bmi" },
  { re: /basal\s*metabolic\s*rate|\bBMR\b/i, field: "bmr" },
  { re: /\bSMI\b/i, field: "smi" },
  { re: /waist[\s-]*hip\s*ratio/i, field: "whr" },
  { re: /normal\s*weight/i, field: "idealKg" },
  { re: /^weight$|^weight\s|weight\s*\(kg\)/i, field: "weight" },
];
// The header row ("kisame1990  29  Male  170cm  12/17/2026 19:37") and the score ("72.5/100") are read on their own.
const HEADER = /\b(male|female)\b.*\d{2,3}\s*cm|\d{1,2}\/\d{1,2}\/\d{4}|^\s*\d{1,3}(?:\.\d)?\s*\/?\s*100\s*$|fitness\s*score/i;

/** text → logic/body.js read (values, segments, date, time, profile), or null when it isn't this report. */
export function parse(text) {
  if (!detect(text)) return null;
  const values = readLabelled(text, { labels: LABELS, byUnit: { kcal: "bmr" }, skip: (l) => HEADER.test(l || "") });
  const score = String(text).match(/^\s*(\d{1,2}(?:\.\d)?)\s*\/?\s*100\s*$/m) || String(text).match(/(\d{1,2}\.\d)\s*\/\s*100/);
  if (score) values.unshift({ field: "score", value: Number(score[1]) });
  const head = String(text).match(/\b(\d{1,3})\s+(male|female)\b/i), cm = String(text).match(/\b(\d{3})\s*cm\b/i);
  const { date, time, unsure } = readStamp(text);
  return { scale: id, date, time, dateUnsure: unsure, profile: { age: head ? Number(head[1]) : undefined, sex: head?.[2], cm: cm ? Number(cm[1]) : undefined },
    values, segments: segmentsOf(text) };
}

// Muscle balance and segmental fat sit side by side, so the ten "kg / %" readings come in this order (three rows:
// arms, trunk, legs; each row muscle left then right, then fat left then right). Anything other than ten: left out.
const ORDER = [["muscle", "la"], ["muscle", "ra"], ["fat", "la"], ["fat", "ra"], ["muscle", "tr"], ["fat", "tr"],
  ["muscle", "ll"], ["muscle", "rl"], ["fat", "ll"], ["fat", "rl"]];
function segmentsOf(text) {
  const pairs = segmentPairs(text);
  if (pairs.length !== ORDER.length) return [];
  return pairs.map((p, i) => ({ kind: ORDER[i][0], part: ORDER[i][1], kg: p.kg, pct: p.pct }));
}
