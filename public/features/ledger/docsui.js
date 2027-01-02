// Ledger: receipts and documents on an entry (#ldSheet, a <dialog class="gsheet"> outside #ledger), opened by
// The paperclip on a Recent item or a paid bill. Take a photo or choose any file (several at once); each goes to the
// family's OneDrive (shell/onedrive.js) under a name and folder from logic/docs.js, and the entry keeps a link
// (`docs` on ledgerTxns / ledgerPaid). Adding later is the point: open the entry any time and add the official
// receipt. A tax entry (e.claim) is different: its files are kept on this phone first and go up as they are, through
// evidence/papers.js, which names and files them. Removing takes away the link only; the file stays in OneDrive. Only your own entries can be changed.
// Every other file (receipts, bills, payslips) is kept on this phone first too (2 Jan 2027): it waits in IndexedDB
// (hold(), kind LEDGER_KIND) until OneDrive has it and its link is on the entry, so a lapsed sign-in or no signal never
// drops it. The sheet and the Income rows say Synced / Pending / Failed (logic/docsync.js), with Retry.
import { doc, getDoc, updateDoc, arrayUnion, arrayRemove } from "../../core/fs.js";
import { $, esc } from "../../core/util.js";
import { confirmDelete } from "../../core/confirm.js";
import { docPlan, docIcon, DOCS_MAX } from "../../logic/docs.js";
import { available, connected, connect, finishSignIn, shrink, upload, itemAt, hold, heldJobs, onResume, resumeUploads } from "../../shell/onedrive.js";
import { LEDGER_KIND, SYNC_LABEL, jobKey, jobsFor, syncState, uploadStep } from "../../logic/docsync.js";
import { toast } from "../../core/toast.js";
import { ico } from "../../core/icons.js";
import { addPapers, waitingFor, evidenceOf, setPaperType } from "./evidence/papers.js";
import { DOC_TYPES } from "../../logic/lhdn/names.js";

const REOPEN = "journal-docs-reopen"; // the entry to come back to after connecting OneDrive (this tab only)
let ctx, cur = null, busy = "", msg = "", held = [], reloading = null;
const watchers = new Set();

export const docsOn = () => available();
// Files kept on this phone for an entry, and the entry's state (synced | pending | failed | none).
export const heldFor = (coll, id) => jobsFor(held, coll, id);
export const syncOf = (e) => syncState(e.docs ?? [], heldFor(e.coll, e.id));
export const syncLabel = (state) => SYNC_LABEL[state];
// fn() runs whenever what's waiting on this phone changes (the Income rows redraw their status).
export const onHeld = (fn) => { watchers.add(fn); return () => watchers.delete(fn); };
function reloadHeld() {
  reloading ??= heldJobs(LEDGER_KIND).then((j) => { held = j; }).finally(() => { reloading = null; watchers.forEach((f) => f()); if (cur && !busy) paint(); });
  return reloading;
}
// Sends what's waiting (this entry's and every other), then says what's left.
async function sendWaiting() { await resumeUploads(); await reloadHeld(); }
// Retry: connect first when the sign-in has lapsed (the files stay kept), else try again now.
export function retrySync(e) {
  if (!connected()) { try { sessionStorage.setItem(REOPEN, JSON.stringify({ coll: e.coll, id: e.id })); } catch (_) {} return connect(location.hash); }
  return sendWaiting();
}

export function initDocs(c) {
  ctx = c;
  const sheet = $("ldSheet");
  sheet.addEventListener("click", (ev) => {
    if (ev.target === sheet && !busy) return close();
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.ld === "close") close();
    if (b.dataset.ld === "retry") { if (busy) return; busy = "Trying again…"; paint(); Promise.resolve(retrySync(cur)).finally(() => { busy = ""; if (cur) paint(); }); }
    if (b.dataset.ld === "connect") { try { sessionStorage.setItem(REOPEN, JSON.stringify({ coll: cur.coll, id: cur.id })); } catch (_) {} connect(location.hash); }
    if (b.dataset.ld === "remove") remove(Number(b.dataset.i));
  });
  sheet.addEventListener("change", (ev) => {
    if (ev.target.matches("select[data-ldtype]")) return retype(ev.target);
    if (ev.target.matches("input[type=file]") && ev.target.files.length) add([...ev.target.files]); });
  sheet.addEventListener("close", () => { if (!sheet.open) close(); });
  sheet.addEventListener("cancel", (ev) => { if (busy) ev.preventDefault(); }); // Escape doesn't stop an upload halfway
  addEventListener("hashchange", () => { if (!busy) close(); });
  onResume(LEDGER_KIND, sendJob, () => connected() && !!ctx.me());
  sendWaiting(); // anything kept from last time goes now if it can (resumeUploads waits for the sign-in itself)
}

// One kept file → OneDrive → a link on its entry. Safe to repeat: a file already up at its place is linked, not sent
// again. Throws (and stays kept) when it can't; a refusal that isn't the sign-in is saved on the job as Failed.
async function sendJob(data, files, key) {
  const ref = doc(ctx.db(), data.coll, data.id), snap = await getDoc(ref);
  if (!snap.exists()) throw Object.assign(new Error("Its entry was deleted."), { gone: true });
  const file = files?.[0];
  if (!file) throw Object.assign(new Error("The file wasn't kept."), { gone: true });
  try {
    const docs = snap.data().docs ?? [], spec = { ...data.spec, file: { name: data.name, type: data.type } };
    let plan = docPlan(spec), blob = file;
    if (plan.shrink) { blob = await shrink(file); if (blob === file) plan = docPlan({ ...spec, asIs: true }); } // the name always matches what's sent
    const there = await itemAt(plan.path), step = uploadStep(there, blob.size, docs);
    if (step === "linked") return;
    const item = step === "reuse" ? there : await upload(blob, plan.path);
    await updateDoc(ref, { docs: arrayUnion({ ...item, folder: plan.folder, type: plan.type, at: data.at, by: data.by }), updated: Date.now() });
  } catch (err) {
    if (!err.connect && !err.offline) await hold(LEDGER_KIND, key, { ...data, error: err.message || "That didn't upload." }, files);
    throw err;
  } finally { setTimeout(reloadHeld, 400); }
}

// Back from Microsoft's sign-in: say so, and reopen the entry once its data has loaded (ledgerui asks with `find`).
export async function afterSignIn() {
  const r = await finishSignIn();
  if (r?.result === "connected") { toast("OneDrive connected."); sendWaiting(); }
  if (r?.result === "failed") toast(r.why);
}
export function resumeDocs(find) {
  let want; try { want = JSON.parse(sessionStorage.getItem(REOPEN) || "null"); } catch (_) {}
  if (!want || !connected()) return;
  const e = find(want.coll, want.id); if (!e) return;
  try { sessionStorage.removeItem(REOPEN); } catch (_) {}
  openDocs(e);
}

// e: { claim? (tax: { key, owner, year, need?, kind? }), coll, id, kind, date, what, amountSen, person, docs, canEdit, title }
// file: one just picked elsewhere (a payslip in Add income); it's kept on this phone at once, connected or not.
export function openDocs(e, file = null) {
  if (busy) return;
  cur = { ...e, docs: [...(e.docs ?? [])] }; msg = "";
  paint();
  const d = $("ldSheet"); if (!d.open) d.showModal();
  if (file) add([file]);
}
// The live data changed (the other phone, or our own save): keep the sheet's list current.
export function refreshDocs(find) {
  if (!cur || busy || !$("ldSheet").open) return;
  const e = find(cur.coll, cur.id);
  if (!e) return close();
  cur = { ...cur, ...e, docs: [...(e.docs ?? [])] }; paint();
}
function close() { cur = null; busy = ""; const d = $("ldSheet"); if (d.open) d.close(); d.innerHTML = ""; }

function paint() {
  const kept = e.claim ? [] : heldFor(e.coll, e.id), full = e.docs.length + kept.length >= DOCS_MAX;
  const waits = e.claim ? waitingFor(e.claim.key) : [], away = !connected();
  $("ldSheet").innerHTML = `<div class="gsin">
    <div class="mhead"><h3 id="ldSheetTitle">Receipts and documents</h3><button type="button" class="mini lsx" data-ld="close" aria-label="Close"${busy ? " disabled" : ""}>✕</button></div>
    <p class="note">${esc(e.title)}</p>
    ${e.docs.length ? `<ul class="ldlist">${e.docs.map((x, i) => `<li>
      <a href="${esc(x.url)}" target="_blank" rel="noopener">${ico(docIcon(x.type))}<span><b>${esc(x.name)}</b><small>${e.claim ? "" : "Synced · "}${esc(x.path.split("/").slice(0, -1).join(" › "))}</small></span></a>
      ${e.claim && e.canEdit && evidenceOf(x.id) ? typeHtml(evidenceOf(x.id), x) : ""}${e.canEdit ? `<button type="button" class="mini" data-ld="remove" data-i="${i}" aria-label="Remove ${esc(x.name)}"${busy ? " disabled" : ""}>Remove</button>` : ""}
    </li>`).join("")}</ul>` : kept.length ? "" : `<p class="note">Nothing yet. ${e.canEdit ? "Add the receipt now, or come back any time." : ""}</p>`}
    ${kept.length ? `<ul class="ldlist">${kept.map((j) => `<li><span class="ldkept">${ico("clip")}<span><b>${esc(j.data.name || "File")}</b><small class="${j.data.error ? "dc-err" : ""}">${j.data.error ? `Failed · ${esc(j.data.error)}` : `Pending · kept on this phone${away ? " until OneDrive is connected" : ", going to OneDrive"}`}</small></span></span></li>`).join("")}</ul>
      <div class="actions"><button type="button" class="primary" data-ld="retry"${busy ? " disabled" : ""}>${away ? "Connect OneDrive" : "Retry"}</button></div>` : ""}
    ${waits.length ? `<p class="note" role="status">${waits.length === 1 ? "1 file is" : `${waits.length} files are`} kept on this phone, waiting for OneDrive. ${esc(waits.find((w) => w.error)?.error ?? "")}</p>` : ""}
    ${!e.canEdit ? "" : away && !e.claim ? (kept.length ? "" : `<p class="note">Connect OneDrive first. Files go to your OneDrive, in Apps › Our Journal › Ledger, named for you.</p>
      <div class="actions"><button type="button" class="primary" data-ld="connect">Connect OneDrive</button></div>`)
      : full ? `<p class="note">That's ${DOCS_MAX} files, the most for one entry.</p>`
      : `<div class="actions ldadd">
        <label class="btn primary${busy ? " disabled" : ""}">${ico("camera")} Take a photo<input type="file" accept="image/*" capture="environment" hidden${busy ? " disabled" : ""}></label>
        <label class="btn${busy ? " disabled" : ""}">${ico("folder")} Choose files<input type="file" multiple hidden${busy ? " disabled" : ""}></label>
      </div>
      ${e.claim ? `<p class="note">Kept exactly as they are, and named and filed for you under Ledger › LHDN.</p>${away ? `<div class="actions"><button type="button" data-ld="connect">Connect OneDrive</button></div>` : ""}`
      : `<p class="note">Photos, PDFs or any document. Photos are made smaller so they upload quickly; PDFs and other files stay as they are.</p>`}`}
    <p class="msg" aria-live="polite">${esc(busy || msg)}</p>
  </div>`;
}

const typeHtml = (r, x) => `<select data-ldtype="${esc(r.id)}" aria-label="What ${esc(x.name)} is"${busy ? " disabled" : ""}>${DOC_TYPES.map(([id, label]) => `<option value="${id}"${id === r.docType ? " selected" : ""}>${label}</option>`).join("")}</select>`;
async function retype(sel) {
  busy = "Saving…"; paint();
  try { await setPaperType(sel.dataset.ldtype, sel.value); msg = "Saved. The file's name follows."; }
  catch (_) { msg = "Couldn't save that. Try again."; }
  busy = ""; if (cur) { paint(); ctx.refresh(); } // what arrived while busy
}
async function addTax(e, files) {
  const room = DOCS_MAX - e.docs.length - waitingFor(e.claim.key).length;
  busy = "Keeping it safe on this phone…"; msg = ""; paint();
  try {
    const r = await addPapers(e.claim, files.slice(0, Math.max(0, room)));
    msg = [...r.refused, files.length > room ? `Only ${Math.max(0, room)} more fit on one entry.` : ""].filter(Boolean).join(" ");
  } catch (_) { msg = "That file couldn't be read. Choose it again."; }
  busy = ""; if (cur) paint();
}

async function add(files) {
  const e = cur; if (!e || busy) return;
  if (e.claim) return addTax(e, files);
  const room = Math.max(0, DOCS_MAX - e.docs.length - heldFor(e.coll, e.id).length), list = files.slice(0, room);
  busy = "Keeping it safe on this phone…"; msg = ""; paint();
  const spec = { income: e.coll === "ledgerIncome", date: e.date, kind: e.kind, what: e.what, amountSen: e.amountSen, person: e.person };
  let lost = 0;
  for (const file of list) {
    const key = jobKey(e.coll, e.id, crypto.randomUUID());
    const data = { coll: e.coll, id: e.id, spec, name: file.name, type: file.type, size: file.size, at: Date.now(), by: ctx.me() };
    if (await hold(LEDGER_KIND, key, data, [file])) continue;
    // This phone can't keep files (private browsing, storage full): send it straight away, or say so.
    if (!connected()) { lost++; continue; }
    try { busy = "Uploading…"; paint(); await sendJob(data, [file], key); } catch (err) { msg = err.message || "That didn't upload. Try again."; }
  }
  await reloadHeld();
  if (connected() && heldFor(e.coll, e.id).length) { busy = "Uploading to OneDrive…"; paint(); await sendWaiting(); }
  const left = heldFor(e.coll, e.id);
  if (lost) msg = "This phone couldn't keep the file while OneDrive is disconnected. Connect OneDrive, then choose it again.";
  else if (!msg && left.length) msg = connected() ? "" : "Kept on this phone. Connect OneDrive and it goes up by itself.";
  else if (!msg && list.length) msg = list.length === 1 ? "Saved to OneDrive." : `${list.length} files saved to OneDrive.`;
  if (files.length > room) msg = `${msg} Only ${room} more fit on one entry.`.trim();
  busy = "";
  if (cur) paint();
}

// Takes the link off the entry; the file stays in OneDrive (safe-delete: it asks first).
async function remove(i) {
  const e = cur, x = e?.docs[i]; if (!x || busy) return;
  const ok = await confirmDelete({ title: `Remove ${x.name}?`, body: `<p>It comes off this entry. The file stays in your OneDrive, in ${esc(x.path.split("/").slice(0, -1).join(" › "))}.</p>`, yes: "Remove", note: "You can add it again any time." });
  if (!ok || cur !== e) return;
  const docs = e.docs.filter((_, j) => j !== i);
  try {
    await ctx.commit(() => updateDoc(doc(ctx.db(), e.coll, e.id), { docs: arrayRemove(x), updated: Date.now() }), "Removed from this entry.");
    cur.docs = docs; msg = ""; paint();
  } catch (_) {}
}
