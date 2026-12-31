// Documents: keep any file now, sort it later (31 Dec 2026). Pure: folder and file names. Tests: tests/documents.test.mjs.
// OneDrive itself is the list, so nothing about a document (a medical letter, say) is ever in Firestore. Inside the app's
// own folder (Apps/Our Journal):
//   Documents/<person>/To sort/2026-12-31 Scan 9F3K2A.jpg     kept, not sorted yet
//   Documents/<person>/Medical/2026-12-31 MC December 9F3K2A.jpg   sorted: the same file, moved
// The 6 characters at the end come from the document's own id: two files never clash, and a retry finds its own upload.
import { cleanName, extOf } from "./docs.js";

export const DOCS_ROOT = "Documents";
export const TO_SORT = "To sort";
export const STARTERS = ["Medical", "Receipts", "Work", "House", "Car", "Family", "Insurance", "Other"]; // offered; made only when used
export const RECEIPTS = "Receipts"; // where a receipt stays once Stocky has read it
export const FOLDER_MAX = 40, TITLE_MAX = 60;
export const FILE_MAX = 100 * 1024 * 1024;

const pad = (n) => String(n).padStart(2, "0");
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const NAME_RE = /^(\d{4}-\d{2}-\d{2}) (.+) ([0-9A-Z]{6})(?: \(\d+\))?(\.[a-z0-9]{1,8})?$/;

export const refOf = (id) => String(id).toUpperCase().replace(/[^0-9A-Z]/g, "").slice(-6).padStart(6, "0");
export const baseFolder = (person) => `${DOCS_ROOT}/${person}`;

/** The name a new document is kept under. at = ms (this phone's own day). */
export function fileName({ id, at, name = "", type = "" }) {
  const d = new Date(at), ext = extOf(name, type);
  const own = cleanName(String(name).replace(/\.[a-z0-9]{1,8}$/i, ""), TITLE_MAX);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${own || "Scan"} ${refOf(id)}${ext ? `.${ext}` : ""}`;
}
/** What a file's name says: { date, title, ref, ext }. One put there by hand has only its name. */
export function readName(file) {
  const m = NAME_RE.exec(file);
  if (m) return { date: m[1], title: m[2], ref: m[3], ext: (m[4] ?? "").slice(1) };
  const ext = extOf(file);
  return { date: "", title: ext ? file.slice(0, -(ext.length + 1)) : file, ref: "", ext };
}
/** The same file under a new title; the date, the reference and the type stay. An empty title keeps the old one. */
export function retitled(file, title) {
  const n = readName(file), t = cleanName(title, TITLE_MAX) || n.title;
  return t === n.title ? file : `${[n.date, t, n.ref].filter(Boolean).join(" ")}${n.ext ? `.${n.ext}` : ""}`;
}
/** "x.jpg" → "x (2).jpg", for a name already taken by another file. */
export const numbered = (file, n) => { const ext = extOf(file); return n < 2 ? file : ext ? `${file.slice(0, -(ext.length + 1))} (${n}).${ext}` : `${file} (${n})`; };

/** The folders to offer: the person's own first (A to Z), then the starters they don't have yet. */
export function folderChoices(have) {
  const own = have.filter((f) => !same(f, TO_SORT)).sort((a, b) => a.localeCompare(b));
  return [...own, ...STARTERS.filter((s) => !own.some((f) => same(f, s)))];
}
/** A typed folder name → { name } (the spelling already there wins) or { error }. */
export function readFolder(text, have = []) {
  const name = cleanName(text, FOLDER_MAX);
  if (!name) return { error: "Type a name for the folder." };
  if (same(name, TO_SORT)) return { error: `"${TO_SORT}" is where new documents wait. Pick another name.` };
  return { name: folderChoices(have).find((f) => same(f, name)) ?? name };
}

export const sizeText = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
