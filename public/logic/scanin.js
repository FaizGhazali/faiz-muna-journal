// Scanned pictures coming into the journal (24 Dec 2026, Ledger-Tax-Handoff part 4): the pure rules behind
// shell/scanin.js. A scan from Next Move (or any app's Share) lands in the service worker's inbox with its own id;
// the journal then asks where it goes (a tax receipt or Stocky) instead of always reading it in Stocky. When the
// journal itself opened the scanner it first notes a short-lived "capture" (what it was for, whose, which receipt),
// so the answer can be suggested; it's only ever a suggestion, never acted on by itself.

export const SCAN_FOR = ["stocky", "tax"]; // where a scan may be meant for (Next Move takes the same words)
export const CAPTURE_MS = 15 * 60 * 1000; // a capture older than this is forgotten: the scan is then a plain share
export const KEEP_DAYS = 7; // only where Documents isn't on (no OneDrive set up): a scan nobody sorted is dropped after this
export const INBOX = "receipt-inbox"; // the cache sw.js keeps shared pictures in (not "journal-*", which updates clear)
export const PREFIX = "/receipt-inbox/i/"; // one entry per scan: PREFIX + id
export const LATEST = "/receipt-inbox/latest"; // the single slot older service workers used (Stocky still reads it)
export const MAX_BYTES = 20 * 1024 * 1024; // the service worker refuses anything bigger
export const WIDGET_PKG = "com.faizmuna.journal.widget";

const DAY = 86400000;
const ID_RE = /^[a-z0-9]{6,40}$/;

export const intakeKey = (id) => (ID_RE.test(String(id)) ? PREFIX + id : null);
export function intakeId(url) {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  if (!path.startsWith(PREFIX)) return null;
  const id = path.slice(PREFIX.length);
  return ID_RE.test(id) ? id : null;
}

/** What may come in: a picture or a PDF, not empty, not too big. */
export function acceptable(type = "", size = 0) {
  if (!(size > 0) || size > MAX_BYTES) return false;
  return /^image\//.test(type) || type === "application/pdf" || type === "";
}

/** A capture the journal noted before opening the scanner: { id, owner, for, caseId?, at }, or null when it doesn't
 *  hold (too old, someone else's, unknown destination). */
export function captureFor(capture, owner, now = Date.now()) {
  if (!capture || typeof capture !== "object") return null;
  if (!owner || capture.owner !== owner) return null;
  if (!SCAN_FOR.includes(capture.for)) return null;
  if (!(capture.at <= now) || now - capture.at > CAPTURE_MS) return null;
  const caseId = typeof capture.caseId === "string" && /^[A-Za-z0-9_:-]{1,80}$/.test(capture.caseId) ? capture.caseId : null;
  return { id: String(capture.id || ""), owner, for: capture.for, caseId, at: capture.at };
}

/** Scans to sort, oldest first: not expired, and either nobody's in particular or this person's. */
export function waiting(items = [], owner, now = Date.now(), days = KEEP_DAYS) {
  return items.filter((x) => x && x.id && x.at > now - days * DAY && (!x.owner || x.owner === owner)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}
/** Scans past KEEP_DAYS, to drop. (days = Infinity: none; Documents keeps them, so nothing runs out.) */
export const expired = (items = [], now = Date.now(), days = KEEP_DAYS) => items.filter((x) => x && !(x.at > now - days * DAY));

/** The chooser's suggestion for one scan. Only the newest scan, arriving within CAPTURE_MS of the capture, gets it:
 *  { for: "tax" | "stocky" | null, caseId }. A plain share (no capture) suggests nothing. */
export function suggestion(item, capture) {
  if (!item || !capture) return { for: null, caseId: null };
  if (item.at < capture.at || item.at - capture.at > CAPTURE_MS) return { for: null, caseId: null };
  return { for: capture.for, caseId: capture.for === "tax" ? capture.caseId : null };
}

/** The intent:// link that opens Next Move's scanner for `forWhat`; Chrome opens `fallback` if the app isn't there.
 *  Older Next Move versions ignore ?for= and scan as before. */
export function scanLink(forWhat, fallback, pkg = WIDGET_PKG) {
  const f = SCAN_FOR.includes(forWhat) ? forWhat : "stocky";
  return `intent://scan?for=${f}#Intent;scheme=journalscan;package=${pkg};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
}

/** Where to land under the chooser when a scan opens the journal (#scan). */
export function landingFor(sugg, lastPage = "") {
  if (sugg?.for === "tax") return "#ledger/tax";
  if (sugg?.for === "stocky") return "#stocky/receipts";
  return typeof lastPage === "string" && lastPage.startsWith("#") && lastPage !== "#scan" ? lastPage : "";
}

/** A new id for one scan (lowercase letters and digits). */
export function newScanId(now = Date.now(), rand = Math.random) {
  return now.toString(36) + Math.floor(rand() * 36 ** 6).toString(36).padStart(6, "0");
}
