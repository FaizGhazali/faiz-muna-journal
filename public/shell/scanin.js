// Scans coming into the journal (24 Dec 2026): Next Move's scanner, or any app's Share, hands a picture to the
// installed journal; the service worker keeps each under its own id (sw.js shareIn) and opens #scan. This sheet
// (#scanSheet, made on first use) asks where it goes: a tax receipt (one picked, or a new one) or Stocky's receipt
// reader, or keep it for later. Nothing is decided for the person: when the journal opened the scanner itself it
// noted what for (markCapture), and that only pre-selects the answer. A scan leaves the inbox only once its new home
// has it (the tax receipt's upload queue, or Stocky reading it). One left for later goes to Documents (31 Dec 2026: it
// used to wait here with no way back, and was dropped after 7 days): kept, listed, and sorted from there any time. Rules: logic/scanin.js. Destinations come from
// app.js as hooks (no feature is imported here).
import { $, esc } from "../core/util.js";
import { selfId } from "../core/owner.js";
import { toast } from "../core/toast.js";
import { confirmDelete } from "../core/confirm.js";
import { WIDGET_PKG, INBOX, PREFIX, intakeId, intakeKey, captureFor, waiting, expired, suggestion, landingFor, newScanId, scanLink, KEEP_DAYS } from "../logic/scanin.js";

const CAPTURE = "journal-scan-capture"; // { id, owner, for, caseId?, at } on this phone, set just before opening the scanner
let hooks = {}, items = [], cur = null, busy = false, choice = null, pickOpen = false, url = "", told = false, failed = false, first = true;
const inForm = new Set(); // scans a new tax receipt's open form holds: they leave only when it's saved

/** hooks: { canTax(), cases() → [{ id, label }], toTax(blob, { caseId, type }) → Promise<bool>, canStocky(), toStocky(blob),
 *  docs: { on(), keep(files, { ids, ats }) → Promise<{ kept }>, open() } } */
export function initScanIn(h) {
  hooks = h;
  // Any [data-scan-for] link (the scanner's intent:// link) notes what the scan is for before Android opens Next Move.
  document.addEventListener("click", (ev) => {
    const a = ev.target.closest("a[data-scan-for]"); if (a) markCapture(a.dataset.scanFor, a.dataset.scanCase || null);
  }, true);
  addEventListener("hashchange", fromHash);
  fromHash();
}

/** Notes, on this phone, what the next scan is for. */
export function markCapture(forWhat, caseId = null) {
  try { localStorage.setItem(CAPTURE, JSON.stringify({ id: newScanId(), owner: selfId(), for: forWhat, caseId, at: Date.now() })); } catch (_) {}
}
const capture = () => { try { return captureFor(JSON.parse(localStorage.getItem(CAPTURE) || "null"), selfId()); } catch (_) { return null; } };
const forget = () => { try { localStorage.removeItem(CAPTURE); } catch (_) {} };

// Is Next Move on this phone? (Chrome on Android tells, through related_applications in the manifest.) Asked once.
let scanner = false, asked = null;
export const scannerOnPhone = () => scanner;
export function findScanner() {
  asked ??= (async () => { try { const apps = await navigator.getInstalledRelatedApps?.(); scanner = !!apps?.some((a) => a.id === WIDGET_PKG); } catch (_) {} return scanner; })();
  return asked;
}

/** The link (and its data attributes) for a "Scan with Next Move" button. */
export const scanButton = (forWhat, label, { caseId = "", cls = "mini" } = {}) =>
  `<a class="btn ${cls}" href="${esc(scanLink(forWhat, location.origin + location.pathname + location.hash))}" data-scan-for="${esc(forWhat)}"${caseId ? ` data-scan-case="${esc(caseId)}"` : ""}>${label}</a>`;

// /#scan (and /#scan/failed) from the service worker: land under the sheet, then open it once the journal shows.
function fromHash() {
  const h = location.hash;
  if (h !== "#scan" && h !== "#scan/failed") return;
  failed = h === "#scan/failed";
  let last = ""; try { last = JSON.parse(localStorage.getItem("journal-page")) || ""; } catch (_) {}
  // Before sign-in nobody is known yet: the capture only picks the page underneath; whose it is is checked later.
  let raw = null; try { raw = JSON.parse(localStorage.getItem(CAPTURE) || "null"); } catch (_) {}
  const c = captureFor(raw, raw?.owner);
  history.replaceState(null, "", location.pathname + location.search + landingFor(c ? { for: c.for } : null, last));
  if (!$("app")?.hidden) dispatchEvent(new HashChangeEvent("hashchange"));
  wanted = true;
  checkScans();
}
let wanted = false;

/** Called by app.js once the journal is open (and on resume): opens the sheet when a scan just came in, otherwise
 *  says once per visit that scans are waiting. */
export async function checkScans() {
  if (!selfId() || $("app")?.hidden) return;
  await load();
  const opening = first; first = false;
  if (wanted || failed) {
    wanted = false;
    if (items.length || failed) {
      if (opening) await toDocuments(items.slice(0, -1)); // older ones, left behind earlier: only the new one is asked about
      return open();
    }
  }
  if (docsOn()) {
    const n = $("scanSheet")?.open ? 0 : await toDocuments(items);
    if (n) toast(n === 1 ? "A scan is in Documents, ready to sort." : `${n} scans are in Documents, ready to sort.`, { action: { label: "Open", run: hooks.docs.open } });
    if (n || !items.length) return;
  }
  if (items.length && !told && !$("scanSheet")?.open) {
    told = true;
    toast(items.length === 1 ? "A scan is waiting to be sorted." : `${items.length} scans are waiting to be sorted.`, { action: { label: "Sort it", run: open } });
  }
}

const docsOn = () => !!hooks.docs?.on();
/** Scans into Documents; each leaves this inbox only once it's kept there. The scan's own id is the document's, so a
 *  half-finished move done again is still one document. → how many went */
async function toDocuments(list) {
  if (!docsOn()) return 0;
  let n = 0;
  for (const x of list.filter((i) => !inForm.has(i.id))) {
    const blob = await blobOf(x.id); if (!blob) continue;
    try { if ((await hooks.docs.keep([new File([blob], "", { type: x.type })], { ids: [x.id], ats: [x.at] })).kept) { await drop(x.id); n++; } }
    catch (e) { console.warn("Scan not moved to Documents", e); }
  }
  if (n) await load();
  return n;
}

async function load() {
  try {
    const c = await caches.open(INBOX), keys = await c.keys(), all = [];
    for (const req of keys) {
      const id = intakeId(req.url); if (!id) continue;
      const res = await c.match(req);
      all.push({ id, at: Number(res?.headers.get("X-At")) || 0, type: res?.headers.get("Content-Type") || "image/jpeg", size: Number(res?.headers.get("X-Size")) || 0 });
    }
    const days = docsOn() ? Infinity : KEEP_DAYS;
    for (const x of expired(all, Date.now(), days)) await c.delete(intakeKey(x.id));
    items = waiting(all, selfId(), Date.now(), days).filter((x) => !inForm.has(x.id));
  } catch (_) { items = []; }
}
async function blobOf(id) {
  try { const r = await (await caches.open(INBOX)).match(intakeKey(id)); return r ? await r.blob() : null; } catch (_) { return null; }
}
async function drop(id) { try { await (await caches.open(INBOX)).delete(intakeKey(id)); } catch (_) {} }

function sheet() {
  let d = $("scanSheet");
  if (d) return d;
  d = document.createElement("dialog");
  d.id = "scanSheet"; d.className = "gsheet sc-sheet"; d.setAttribute("aria-labelledby", "scanTitle");
  document.body.append(d);
  d.addEventListener("click", onClick);
  d.addEventListener("change", (ev) => { if (ev.target.name === "scCase") { choice = { for: "tax", caseId: ev.target.value || null }; paint(); } });
  d.addEventListener("cancel", (ev) => { ev.preventDefault(); if (!busy) leave(); });
  d.addEventListener("close", () => { if (url) URL.revokeObjectURL(url); url = ""; cur = null; });
  return d;
}

async function open() {
  await load();
  const d = sheet();
  if (!items.length) {
    if (!failed) return;
    d.innerHTML = `<div class="gsin"><div class="mhead"><h3 id="scanTitle">The scan didn't come through</h3><button type="button" class="mini lsx" data-sc="close" aria-label="Close">✕</button></div>
      <p class="note">The picture couldn't be kept on this phone (it may be too big, or storage is full). Scan it again, or attach it from your gallery.</p>
      <div class="actions"><button type="button" class="primary" data-sc="close">OK</button></div></div>`;
    failed = false;
    if (!d.open) d.showModal();
    return;
  }
  failed = false;
  show(items[items.length - 1]); // the newest first: it's the one just scanned
  if (!d.open) d.showModal();
}

async function show(item) {
  cur = item;
  const c = capture(), s = suggestion(item, c);
  const cases = hooks.canTax?.() ? hooks.cases() : [];
  const caseOk = s.caseId && cases.some((x) => x.id === s.caseId);
  choice = s.for ? { for: s.for, caseId: caseOk ? s.caseId : null } : null;
  pickOpen = false;
  if (url) URL.revokeObjectURL(url);
  const blob = await blobOf(item.id);
  url = blob && /^image\//.test(item.type) ? URL.createObjectURL(blob) : "";
  paint();
}

function paint() {
  const d = sheet(), item = cur; if (!item) return;
  const cases = hooks.canTax?.() ? hooks.cases() : [], tax = hooks.canTax?.(), stocky = hooks.canStocky?.();
  const n = items.length, i = items.findIndex((x) => x.id === item.id);
  const named = choice?.caseId ? cases.find((x) => x.id === choice.caseId) : null;
  const opt = (v, title, body, on) => `<button type="button" class="sc-opt" data-sc="pick" data-v="${v}" aria-pressed="${on}"${busy ? " disabled" : ""}><b>${title}</b><small>${body}</small></button>`;
  d.innerHTML = `<div class="gsin">
    <div class="mhead"><h3 id="scanTitle">Where does this scan go?</h3><button type="button" class="mini lsx" data-sc="close" aria-label="Close"${busy ? " disabled" : ""}>✕</button></div>
    ${n > 1 ? `<p class="note">${i + 1} of ${n} waiting · ${n - 1} more after this</p>` : ""}
    <div class="sc-pic">${url ? `<img src="${esc(url)}" alt="The scanned picture">` : `<span class="note">${item.type === "application/pdf" ? "A PDF" : "A picture"}, ${Math.max(1, Math.round(item.size / 1024))} KB</span>`}</div>
    <div class="sc-opts" role="group" aria-label="Where it goes">
      ${tax ? opt("tax", named ? `Tax receipt: ${esc(named.label)}` : "A tax receipt", named ? "The picture is added to this receipt and saved to your OneDrive." : "Add it to one of your receipts, or start a new one.", choice?.for === "tax") : ""}
      ${stocky ? opt("stocky", "Stocky: groceries", "Stocky reads the receipt and adds what you bought, with prices. The picture isn't kept.", choice?.for === "stocky") : ""}
    </div>
    ${choice?.for === "tax" ? `<label class="sc-case">Which receipt?<select name="scCase"${busy ? " disabled" : ""}>
        <option value=""${choice.caseId ? "" : " selected"}>A new tax receipt</option>
        ${cases.map((x) => `<option value="${esc(x.id)}"${x.id === choice.caseId ? " selected" : ""}>${esc(x.label)}</option>`).join("")}
      </select></label>` : ""}
    <p class="msg" aria-live="polite">${busy ? esc(busy) : ""}</p>
    <div class="actions">
      <button type="button" class="primary" data-sc="go"${!choice || busy ? " disabled" : ""}>${!choice ? "Pick where it goes" : choice.for === "stocky" ? "Read it in Stocky" : choice.caseId ? "Add to this receipt" : "Start a new receipt with it"}</button>
      <button type="button" data-sc="later"${busy ? " disabled" : ""}>${docsOn() ? "Save to Documents" : "Keep for later"}</button>
      <button type="button" class="mini" data-sc="discard"${busy ? " disabled" : ""}>Discard…</button>
    </div>
  </div>`;
}

async function onClick(ev) {
  const d = sheet();
  if (ev.target === d && !busy) return leave();
  const b = ev.target.closest("button[data-sc]"); if (!b || busy) return;
  const a = b.dataset.sc;
  if (a === "close") return leave();
  if (a === "pick") { choice = { for: b.dataset.v, caseId: b.dataset.v === "tax" ? choice?.caseId ?? null : null }; return paint(); }
  if (a === "later" && docsOn()) return leave();
  if (a === "later") { d.close(); return toast("Kept on this phone. You'll be asked again next time you open the journal."); }
  if (a === "discard") {
    const item = cur;
    const ok = await confirmDelete({ title: "Discard this scan?", body: "<p>The picture is removed from this phone. Nothing else changes.</p>", yes: "Discard" });
    if (!ok || !item) return;
    await drop(item.id); forget(); await load();
    toast("Scan discarded.");
    return items.length ? show(items[items.length - 1]) : d.close();
  }
  if (a === "go") return send();
}

/** Closed without choosing (✕, Escape, outside, or "Save to Documents"): every scan here goes to Documents. */
async function leave() {
  const list = items; sheet().close();
  if (!list.length || !docsOn()) return;
  const n = await toDocuments(list);
  if (n) toast(`${n === 1 ? "The scan is" : `${n} scans are`} in Documents. Sort ${n === 1 ? "it" : "them"} any time.`, { action: { label: "Open", run: hooks.docs.open } });
  else toast("Kept on this phone. You'll be asked again next time you open the journal.");
}

async function send() {
  const item = cur, ch = choice; if (!item || !ch) return;
  const blob = await blobOf(item.id);
  if (!blob) { toast("That scan is no longer on this phone."); await load(); return items.length ? show(items[items.length - 1]) : sheet().close(); }
  busy = ch.for === "stocky" ? "Sending it to Stocky…" : "Keeping it with the receipt…"; paint();
  let ok = false;
  const settle = async () => { await drop(item.id); forget(); };
  try {
    ok = ch.for === "stocky" ? (hooks.toStocky(blob), true) : await hooks.toTax(blob, { caseId: ch.caseId, type: item.type, settle });
  } catch (e) { console.warn("Scan hand-off failed", e); }
  busy = "";
  if (!ok) { paint(); return toast("That didn't work. The scan is still here; try again.", { kind: "error" }); }
  // A new tax receipt: its form has the picture now; the scan leaves the list only once that receipt is saved.
  if (ok === "form") { inForm.add(item.id); sheet().close(); return; }
  await drop(item.id); forget(); await load();
  // Stocky and a new tax receipt take the page; any other scans are offered next time.
  if (items.length && ch.for === "tax" && ch.caseId) return show(items[items.length - 1]);
  sheet().close();
  if (items.length) { if (docsOn()) first = false; told = false; setTimeout(checkScans, 1500); }
}

/** On sign-out: nothing of the last person's stays on screen. */
export function resetScanIn() { const d = $("scanSheet"); if (d?.open) d.close(); items = []; told = false; wanted = false; first = true; inForm.clear(); }
