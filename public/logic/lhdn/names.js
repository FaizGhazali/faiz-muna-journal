// LHDN evidence: file names, YYYY-MM-DD_Merchant_RMAmount_DocumentType_Reference.ext. Pure. Tests: tests/lhdn.test.mjs.
//   2026-03-15_Machines_RM3999.00_Receipt_A81F92.pdf
// Always the same five parts, so a name can be read (and read back: parseName) without the app. What isn't known is
// said, never guessed: Undated, UnknownIssuer, AmountUnknown; papers that carry no amount of their own say NoAmount.
// A second file with the same five parts gets _2, _3… after the reference.
import { extOf } from "../docs.js";

export const PART_MAX = 40;
// [id (kept on records, and in the name), words shown, carries an amount]
export const DOC_TYPES = [
  ["Receipt", "Receipt", true], ["Invoice", "Invoice", true], ["Statement", "Statement", false], ["Certificate", "Certificate", false],
  ["MedicalLetter", "Medical letter", false], ["EAForm", "EA form", false], ["Other", "Other proof", false],
];
export const docTypeLabel = (id) => DOC_TYPES.find((t) => t[0] === id)?.[1] ?? "Other proof";
export const isDocType = (id) => DOC_TYPES.some((t) => t[0] === id);
const FROM_NEED = { Receipt: "Receipt", "Medical letter": "MedicalLetter", Invoice: "Invoice", Statement: "Statement", Certificate: "Certificate", "Other proof": "Other" };
// English and Malay words in the file's own name.
const WORDS = [
  ["EAForm", /\bea\b|\bec\b|borang ea/], ["MedicalLetter", /\bletter\b|\bsurat\b|\breferral\b/], ["Invoice", /invoice|\binv\b|invois/],
  ["Statement", /statement|penyata/], ["Certificate", /certificate|\bcert\b|sijil/], ["Receipt", /receipt|resit/],
];
/** The best guess at what a paper is: its own file name, else the proof the claim is waiting for, else the usual one
 *  for that kind of entry. The person can change it on the file's row. */
export function guessDocType({ name = "", need = "", kind = "relief" } = {}) {
  const s = String(name).toLowerCase().replace(/[_\-.]+/g, " ");
  const hit = WORDS.find(([, re]) => re.test(s));
  if (kind === "ea") return "EAForm";
  return hit?.[0] ?? FROM_NEED[need] ?? "Receipt";
}

/** One part of a name: words run together with a capital each ("Klinik Sentosa" → KlinikSentosa), letters and numbers
 *  of any language only, so nothing OneDrive or Windows refuses, and never a "_". */
export function namePart(s, max = PART_MAX) {
  const words = String(s ?? "").normalize("NFC").replace(/['’`]/g, "").split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
  return [...words.map((w) => w[0].toUpperCase() + w.slice(1)).join("")].slice(0, max).join("");
}

const isDay = (d) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d || "");
const amountPart = (sen, type) => (Number.isSafeInteger(sen) && sen > 0 ? `RM${(sen / 100).toFixed(2)}`
  : DOC_TYPES.find((t) => t[0] === type)?.[2] ? "AmountUnknown" : "NoAmount");

/** The name for a paper. n = 1 for the first with these parts, 2 for the next… */
export function evidenceName({ date, merchant, amountSen, docType, ref, ext }, n = 1) {
  const base = [isDay(date) ? date : "Undated", namePart(merchant) || "UnknownIssuer", amountPart(amountSen, docType), isDocType(docType) ? docType : "Other", ref].join("_");
  return `${base}${n > 1 ? `_${n}` : ""}${ext ? `.${ext}` : ""}`;
}
/** Reads a name back: { date, merchant, amountSen, docType, ref, n, ext }, or null when it isn't one of ours. */
export function parseName(name) {
  const m = String(name).match(/^(\d{4}-\d{2}-\d{2}|Undated)_([^_]+)_(RM\d+\.\d{2}|AmountUnknown|NoAmount)_([A-Za-z]+)_([0-9A-F]{6})(?:_(\d+))?(?:\.([a-z0-9]{1,8}))?$/);
  if (!m || !isDocType(m[4])) return null;
  return { date: m[1] === "Undated" ? "" : m[1], merchant: m[2] === "UnknownIssuer" ? "" : m[2], amountSen: m[3].startsWith("RM") ? Math.round(Number(m[3].slice(2)) * 100) : null,
    docType: m[4], ref: m[5], n: Number(m[6] || 1), ext: m[7] ?? "" };
}
/** The original's own extension, as it came (a JPEG stays .jpeg); from its type only when the name has none. */
export const evidenceExt = (name, mime) => extOf(name, mime);

// ---------- the case reference (A81F92) ----------
// Worked out from the claim's id, so every phone gets the same one and nothing extra is stored on the claim. The parts
// of a split receipt share their first claim's; an old checklist row keeps its reference when it becomes a claim.
const refKey = (id, group) => String(group || id).replace(/^legacy[_:]/, "");
function hash24(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0 & 0xffffff).toString(16).toUpperCase().padStart(6, "0");
}
/** taken: Map reference → refKey already using it (from saved evidence); two claims that land on the same six
 *  characters get different ones. */
export function caseRef(id, group = null, taken = new Map()) {
  const key = refKey(id, group);
  for (const [ref, k] of taken) if (k === key) return ref; // the one its papers already carry
  for (let i = 0; ; i++) { const ref = hash24(i ? `${key}#${i}` : key); if (!taken.has(ref)) return ref; }
}
export const caseKey = refKey;
