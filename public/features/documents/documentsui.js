// Documents: one pop-up (#docsSheet) to keep any file now and sort it later, from any page (31 Dec 2026: "store file, then
// transfer it to the designated place; temp saved, but persistent"). Opened by any [data-documents] button. Three views in
// one sheet: the list (add, To sort, folders), one folder, one document (name it, pick where it goes).
// A file is kept on this phone at once and goes to the signed-in person's OneDrive, where it stays until it's sorted;
// nothing runs out. OneDrive is the list (logic/documents.js), so documents never touch Firestore. A document can also go
// to Income Tax or be read by Stocky, through hooks from app.js. The work is docstore.js.
import { $, esc, fmt } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { toast } from "../../core/toast.js";
import { confirmDelete } from "../../core/confirm.js";
import { selfId } from "../../core/owner.js";
import { findByName, SEARCH_MIN } from "../../logic/search.js";
import { fileType, docIcon } from "../../logic/docs.js";
import { TO_SORT, RECEIPTS, FOLDER_MAX, TITLE_MAX, folderChoices, readFolder, sizeText } from "../../logic/documents.js";
import { available, connected, connect, hold, heldJobs, heldJob, dropJob, onResume, resumeUploads, thumbnail, remove } from "../../shell/onedrive.js";
import { ownPrefs } from "../../shell/prefs.js";
import { createDrive } from "../ledger/evidence/graphdrive.js";
import { sha256 } from "../ledger/evidence/engine.js";
import { createDocStore } from "./docstore.js";

const KIND = "docs", REOPEN = "journal-documents-reopen", COUNT = "journal-docs-count-";
const DONE = "taxscanned"; // sorts after "taxscan" in the queue, so the tax copy goes up before the original is let go
const AGAIN_MS = [15000, 60000, 300000];
let h = { person: () => "", changed: () => {}, tax: null, stocky: null }, store;
// What's on screen. remote = { sort: [docs], folders: [names], in: { folder: [docs] } } as last read from OneDrive (null = not yet).
const v = { view: "list", folder: "", doc: null, form: null, q: "", msg: "", busy: "", pic: "", ren: null, lit: "" }; // ren = the row being renamed { d, title, msg }; lit = the row just renamed
let phone = [], going = new Set(), remote = null, problem = null, loading = false, run = 0, tries = 0, timer = 0;

export const documentsOn = () => available();

/** hooks: { person() → this person's folder name, changed() (counts moved), tax: { cases(), send(file, { caseId, type, settle }), saved(sha) },
 *  stocky: { read(file) } } */
export function initDocuments(hooks) {
  h = { ...h, ...hooks };
  store = createDocStore({ drive: { ...createDrive(), remove }, prefs: ownPrefs("documents"), me: selfId, person: () => h.person(),
    queue: { hold: (key, data, files) => hold(KIND, key, data, files), job: (key) => heldJob(KIND, key), drop: (key) => dropJob(KIND, key),
      jobs: async () => (await heldJobs(KIND)).map((j) => ({ key: j.id.slice(KIND.length + 1), data: j.data })) } });
  onResume(KIND, async (_, __, key) => {
    try { await store.send(key); problem = null; tries = 0; }
    catch (e) { if (e.wrongDrive) problem = e; if (!e.gone && !e.connect && !e.wrongDrive) later(); throw e; }
    finally { setTimeout(refresh, 50); }
  }, () => connected() && !!selfId());
  onResume(DONE, letGo, () => connected() && !!selfId());
  const sheet = $("docsSheet");
  // The two pickers stay put while the rest is redrawn: a picker answers to the input it was opened from, so a redraw
  // while the camera is open would lose the photo.
  sheet.innerHTML = `<input type="file" id="dcCam" accept="image/*" capture="environment" hidden data-dc-file><input type="file" id="dcPick" multiple hidden data-dc-file><div id="dcBody"></div>`;
  document.addEventListener("click", (ev) => { if (ev.target.closest?.("[data-documents]")) { ev.preventDefault(); openDocuments(); } });
  sheet.addEventListener("click", onClick);
  sheet.addEventListener("submit", (ev) => { ev.preventDefault(); if (ev.target.matches(".dc-ren")) rename(); else save(); });
  sheet.addEventListener("change", onChange);
  sheet.addEventListener("input", onInput);
  sheet.addEventListener("cancel", (ev) => { if (ev.target !== sheet) return; /* a picker closed with nothing picked */ if (v.busy) ev.preventDefault(); else if (v.ren) { ev.preventDefault(); endRename(); } else if (v.view !== "list") { ev.preventDefault(); back(); } });
  sheet.addEventListener("close", () => { dropPic(); v.ren = null; if (v.view === "doc") v.view = "list"; });
  addEventListener("hashchange", () => { if (sheet.open && !v.busy) sheet.close(); });
  addEventListener("online", () => { tries = 0; resumeUploads(); });
}
/** Once the journal is open: what waits goes up, and the pop-up comes back after connecting OneDrive from it. */
export function startDocuments() {
  if (!available()) return;
  let again = false; try { again = sessionStorage.getItem(REOPEN) === "1"; sessionStorage.removeItem(REOPEN); } catch (_) {}
  if (again) setTimeout(openDocuments, 400);
  countPhone();
}
export function resetDocuments() { const s = $("docsSheet"); if (s?.open) s.close(); Object.assign(v, { view: "list", folder: "", doc: null, form: null, q: "", msg: "", busy: "", ren: null }); phone = []; going = new Set(); remote = null; problem = null; clearTimeout(timer); run++; }

/** How many wait to be sorted, for a row on another page: this phone's, plus OneDrive's as last seen from here. */
export function documentsWaiting() {
  let n = 0; try { n = Number(localStorage.getItem(COUNT + selfId())) || 0; } catch (_) {}
  return phone.filter((d) => d.folder === TO_SORT).length + (remote ? remote.sort.length : n);
}
/** Keeps files here (a scan nobody sorted, shell/scanin.js). → { kept, refused } */
export async function keepDocuments(files, opts) {
  const r = await store.keep(files, opts);
  if (r.kept) { await countPhone(); resumeUploads(); }
  return r;
}
export function openDocuments() {
  if (!available()) { toast("Documents need OneDrive, which isn't used in the demo.", { kind: "info" }); return; }
  Object.assign(v, { view: "list", q: "", msg: "", ren: null });
  paint();
  const s = $("docsSheet"); if (!s.open) s.showModal();
  s.scrollTop = 0;
  resumeUploads(); refresh();
}

// ---------- what's there ----------
function later() { clearTimeout(timer); if (tries < 6) timer = setTimeout(resumeUploads, AGAIN_MS[Math.min(tries++, AGAIN_MS.length - 1)]); }
async function countPhone() {
  const was = documentsWaiting();
  phone = await store.onPhone();
  going = new Set((await heldJobs(DONE)).map((j) => j.data.id));
  if (documentsWaiting() !== was) h.changed();
}
async function refresh() {
  const mine = ++run, open = $("docsSheet").open;
  await countPhone();
  if (open && connected()) {
    loading = true; paintLive();
    try {
      const [sort, folders, inside] = [await store.inFolder(TO_SORT), await store.folders(), v.view !== "list" && v.folder ? await store.inFolder(v.folder) : null];
      if (mine !== run) return;
      remote = { sort, folders, in: { ...(remote?.in ?? {}), ...(inside ? { [v.folder]: inside } : {}) } };
      problem = null;
      try { localStorage.setItem(COUNT + selfId(), String(sort.length)); } catch (_) {}
      h.changed();
    } catch (e) { if (mine !== run) return; problem = e; }
    loading = false;
  }
  paintLive();
}
const inHere = (folder) => {
  const local = phone.filter((d) => d.folder === folder), refs = new Set(local.map((d) => d.ref));
  const up = (folder === TO_SORT ? remote?.sort : remote?.in[folder]) ?? [];
  return [...local, ...up.filter((d) => !refs.has(d.ref) || !d.ref)].sort((a, b) => (a.file < b.file ? 1 : -1));
};
const folderNames = () => [...new Set([...(remote?.folders ?? []), ...phone.map((d) => d.folder).filter((f) => f !== TO_SORT)])];

// ---------- drawing ----------
// Live news never redraws a document being named, a busy sheet, or a search box in use.
function paintLive() {
  if (!$("docsSheet").open || v.view === "doc" || v.busy || $("dcRen")) return;
  if (document.activeElement?.id === "dcQ") { const r = $("dcRows"); if (r) r.innerHTML = rowsHtml(v.view === "folder" ? v.folder : TO_SORT); return; }
  paint();
}
const btn = (act, label, cls = "", more = "") => `<button type="button" class="${cls}" data-dc="${act}"${more}${v.busy ? " disabled" : ""}>${label}</button>`;
function paint() {
  const sheet = $("docsSheet"), f = document.activeElement, focus = sheet.contains(f) ? (f.id ? `#${f.id}` : f.dataset.dc ? `[data-dc="${f.dataset.dc}"]${f.dataset.k ? `[data-k="${CSS.escape(f.dataset.k)}"]` : ""}` : "") : "";
  $("dcBody").innerHTML = `<div class="gsin dc-in">${v.view === "doc" ? docHtml() : v.view === "folder" ? folderHtml() : listHtml()}</div>`;
  if (focus) sheet.querySelector(focus)?.focus({ preventScroll: true });
}
const head = (title, where = "") => `<div class="mhead">${where ? btn("back", "←", "mini", ` aria-label="${where}"`) : ""}<h3 id="docsTitle" tabindex="-1">${title}</h3>${btn("close", "✕", "mini lsx", ` aria-label="Close"`)}</div>`;

function bandHtml() {
  if (problem?.wrongDrive) return `<div class="dc-band" role="status"><p>${esc(problem.message)} Nothing is sent or moved until you choose.</p><div class="actions">${btn("choose", "Connect the other one", "primary")}${btn("usethis", "Use this one")}</div></div>`;
  if (!connected()) { const n = phone.length; return `<div class="dc-band" role="status"><p>${n ? `${n === 1 ? "1 document is" : `${n} documents are`} safe on this phone and will go to OneDrive once it's connected.` : "Connect OneDrive to see what you've saved. You can add files before that; they wait on this phone."}</p><div class="actions">${btn("connect", "Connect OneDrive", "primary")}</div></div>`; }
  if (problem) return `<div class="dc-band" role="status"><p>${navigator.onLine ? `OneDrive couldn't be read. ${esc(problem.message || "")}` : "You're offline. What's on this phone is safe."}</p><div class="actions">${btn("again", "Try again")}</div></div>`;
  return "";
}
function listHtml() {
  const all = inHere(TO_SORT), folders = folderNames().sort((a, b) => a.localeCompare(b)), waiting = connected() && !remote && loading;
  return `${head("Documents")}
    <p class="note">Save it now, sort it later. Files stay in your OneDrive until you move or delete them.</p>
    <div class="actions dc-add">
      <button type="button" class="btn primary" data-dc="camera"${v.busy ? " disabled" : ""}>${ico("camera")} Take a photo</button>
      <button type="button" class="btn" data-dc="pick"${v.busy ? " disabled" : ""}>${ico("folder")} Choose files</button>
    </div>
    <p class="msg" role="status">${esc(v.busy || v.msg)}</p>
    ${bandHtml()}
    <h4 class="sh-h">To sort${all.length ? ` (${all.length})` : ""}</h4>
    ${waiting && !all.length ? `<p class="note">Looking in your OneDrive…</p>` : all.length ? `${findHtml(all)}<div id="dcRows">${rowsHtml(TO_SORT)}</div>` : `<p class="note">${remote ? "Nothing to sort." : connected() ? "" : "Nothing waiting on this phone."}</p>`}
    ${folders.length ? `<h4 class="sh-h">Folders</h4><div class="sh-list">${folders.map((n) => `<button type="button" class="sh-row" data-dc="folder" data-k="${esc(n)}"><span class="sh-ic lg">${ico("folder")}</span><span class="sh-main"><b>${esc(n)}</b></span><span aria-hidden="true">›</span></button>`).join("")}</div>` : ""}`;
}
function folderHtml() {
  const all = inHere(v.folder), known = remote?.in[v.folder];
  return `${head(esc(v.folder), "Back to Documents")}${bandHtml()}<p class="msg" role="status">${esc(v.msg)}</p>
    ${all.length ? `${findHtml(all)}<div id="dcRows">${rowsHtml(v.folder)}</div>` : `<p class="note">${known || !connected() ? "Nothing here." : problem ? "" : "Looking in your OneDrive…"}</p>`}`;
}
const findHtml = (all) => (all.length > SEARCH_MIN || v.q ? `<input type="search" id="dcQ" class="gsearch" placeholder="Search ${all.length} documents" aria-label="Search documents" autocomplete="off" enterkeyhint="search" value="${esc(v.q)}">` : "");
function rowsHtml(folder) {
  const all = inHere(folder), r = v.q.trim() ? findByName(all, v.q, (d) => d.title) : null, list = r ? (r.hits.length ? r.hits : r.close) : all;
  return `${r && !r.hits.length ? `<p class="note">${r.close.length ? "Did you mean…" : `Nothing called "${esc(v.q.trim())}".`}</p>` : ""}
    <div class="sh-list">${list.map((d) => isIt(d, v.ren?.d) ? renameHtml(d) : `<div class="dc-row${v.lit && v.lit === d.file ? " lflash" : ""}"><button type="button" class="sh-row" data-dc="open" data-k="${esc(d.id)}"><span class="sh-ic${d.where === "phone" ? " fuel" : " lg"}">${ico(docIcon(fileType(d.file, d.type)))}</span>
      <span class="sh-main"><b>${esc(d.title)}</b><small>${[d.date ? fmt(d.date, { day: "numeric", month: "short", year: "numeric" }) : "", sizeText(d.size), going.has(d.id) ? "Going to Income Tax" : d.where === "phone" ? "On this phone, going to OneDrive" : "In OneDrive"].filter(Boolean).join(" · ")}</small>${d.error ? `<small class="dc-err">${esc(d.error)}</small>` : ""}</span></button>${btn("rename", "Rename", "mini", ` data-k="${esc(d.id)}" aria-label="Rename ${esc(d.title)}"`)}</div>`).join("")}</div>`;
}
// The same document, even if it went up to OneDrive (and got another id) since the row was drawn.
const isIt = (d, x) => !!x && (d.id === x.id || (!!d.ref && d.ref === x.ref));
const renameHtml = (d) => `<form class="dc-ren" novalidate><label for="dcRen">New name</label><input id="dcRen" type="text" maxlength="${TITLE_MAX}" autocomplete="off" enterkeyhint="done" value="${esc(v.ren.title)}"${v.busy ? " disabled" : ""}>
  <p class="msg" role="status">${esc(v.busy || v.ren.msg)}</p><div class="actions"><button type="submit" class="primary"${v.busy ? " disabled" : ""}>Save</button>${btn("norename", "Cancel")}</div></form>`;
function docHtml() {
  const d = v.doc, f = v.form, sorted = d.folder !== TO_SORT, kind = fileType(d.file, d.type), cases = h.tax?.cases() ?? [];
  const chip = (to, label, on) => `<button type="button" class="chip" data-dc="to" data-k="${esc(to)}" aria-pressed="${on}"${v.busy ? " disabled" : ""}>${label}</button>`;
  const at = (to) => f.to === to;
  const go = at("tax") ? (f.caseId ? "Add to this receipt" : "Start a new receipt with it") : at("stocky") ? "Read it in Stocky" : at("new") ? "Move to the new folder" : !f.to || f.to === `f:${d.folder}` ? "Save the name" : `Move to ${esc(f.to.slice(2))}`;
  const ready = f.to && f.to !== `f:${d.folder}` ? true : f.title.trim() && f.title.trim() !== d.title;
  return `${head(sorted ? "Document" : "Sort this document", sorted ? `Back to ${esc(d.folder)}` : "Back to Documents")}
    <div class="sc-pic" id="dcPic">${picHtml(kind)}</div>
    <p class="note">${sizeText(d.size)} · ${d.where === "phone" ? "On this phone, going to OneDrive" : `In OneDrive › ${esc(d.folder)}`}${going.has(d.id) ? " · on its way to Income Tax" : ""}</p>
    <form class="dc-form" novalidate>
      <label for="dcName">Name<input id="dcName" type="text" maxlength="${TITLE_MAX}" autocomplete="off" value="${esc(f.title)}"${v.busy ? " disabled" : ""}></label>
      <div><b class="dc-lab" id="dcTo">Where does it go?</b>
        <div class="chips" role="group" aria-labelledby="dcTo">${folderChoices(folderNames()).map((n) => chip(`f:${n}`, esc(n), at(`f:${n}`))).join("")}${chip("new", `${ico("plus")} New folder`, at("new"))}</div>
        <div class="chips dc-else" role="group" aria-label="Or another journal">${h.tax ? chip("tax", `${ico("bank")} Income Tax receipt`, at("tax")) : ""}${h.stocky && kind === "image" ? chip("stocky", `${ico("cart")} Stocky groceries`, at("stocky")) : ""}</div></div>
      ${at("new") ? `<label for="dcFolder">New folder's name<input id="dcFolder" type="text" maxlength="${FOLDER_MAX}" autocomplete="off" value="${esc(f.folder)}"${v.busy ? " disabled" : ""}></label>` : ""}
      ${at("tax") ? `<label for="dcCase">Which receipt?<select id="dcCase"${v.busy ? " disabled" : ""}><option value="">A new tax receipt</option>${cases.map((c) => `<option value="${esc(c.id)}"${c.id === f.caseId ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</select></label><p class="note">It's filed with your tax papers in OneDrive, and leaves Documents once it's there.</p>` : ""}
      ${at("stocky") ? `<p class="note">The picture is sent to Gemini to read what you bought. The file is kept in your ${RECEIPTS} folder.</p>` : ""}
      <p class="msg" role="status">${esc(v.busy || v.msg)}</p>
      <div class="actions"><button type="submit" class="primary" id="dcGo"${v.busy || !ready ? " disabled" : ""}>${go}</button></div>
      <div class="actions dc-more">
        ${d.url ? `<a class="btn" href="${esc(d.url)}" target="_blank" rel="noopener">Open in OneDrive</a>` : ""}${btn("delete", "Delete…", "danger")}</div>
    </form>`;
}
const picHtml = (kind) => (v.pic ? `<img src="${esc(v.pic)}" alt="${esc(v.doc.title)}">` : `<span class="note">${v.pic === null ? "Getting the picture…" : kind === "pdf" ? "A PDF" : kind === "image" ? "No preview for this picture" : "No preview for this kind of file"}</span>`);

// ---------- a new name, in its row ----------
function startRename(id) {
  const d = inHere(v.view === "folder" ? v.folder : TO_SORT).find((x) => x.id === id); if (!d) return;
  Object.assign(v, { ren: { d, title: d.title, msg: "" }, msg: "", lit: "" });
  paint(); $("dcRen").focus(); $("dcRen").select();
}
function endRename(lit = "") {
  const d = v.ren.d; v.ren = null; v.lit = lit; paint(); v.lit = "";
  const rows = [...$("docsSheet").querySelectorAll('[data-dc="rename"]')];
  (rows.find((b) => b.dataset.k === d.id) ?? $("docsTitle")).focus({ preventScroll: true });
  refresh();
}
async function rename() {
  const { d, title } = v.ren; if (v.busy) return;
  if (!title.trim()) { v.ren.msg = "Type a name first."; paint(); $("dcRen").focus(); return; }
  if (title.trim() === d.title) return endRename();
  await busy("Saving…", async () => {
    const now = await store.sort(d, { folder: d.folder, title });
    forget(d);
    if (now.where === "phone") { phone.push(now); resumeUploads(); }
    else if (remote) (now.folder === TO_SORT ? remote.sort : remote.in[now.folder])?.push(now);
    v.busy = ""; v.ren.d = now; toast(`Renamed to ${now.title}.`); endRename(now.file);
  });
  if (v.ren && $("dcRen")) { v.ren.msg = v.msg; v.msg = ""; paint(); $("dcRen").focus(); }
}

// ---------- one document ----------
function dropPic() { if (v.pic) URL.revokeObjectURL(v.pic); v.pic = ""; }
async function openDoc(id) {
  const d = [...inHere(v.view === "folder" ? v.folder : TO_SORT)].find((x) => x.id === id); if (!d) return;
  dropPic();
  Object.assign(v, { view: "doc", doc: d, ren: null, msg: "", pic: null, form: { title: d.title, to: d.folder === TO_SORT ? "" : `f:${d.folder}`, folder: "", caseId: "" } });
  paint(); $("docsSheet").scrollTop = 0; $("docsTitle").focus({ preventScroll: true });
  let blob = null;
  try { blob = d.where === "phone" ? (fileType(d.file, d.type) === "image" ? await store.blob(d) : null) : await thumbnail(d.id, "large"); } catch (_) {}
  if (v.doc !== d || v.view !== "doc") return;
  v.pic = blob ? URL.createObjectURL(blob) : "";
  $("dcPic").innerHTML = picHtml(fileType(d.file, d.type));
}
function back(msg = "") {
  dropPic();
  const to = v.view === "doc" && v.folder ? "folder" : "list";
  if (to === "list") v.folder = "";
  Object.assign(v, { view: to, doc: null, form: null, msg });
  paint(); $("docsTitle").focus({ preventScroll: true }); refresh();
}
// The document left its place: gone from the lists at once, not after OneDrive is asked again.
function forget(d) {
  phone = phone.filter((x) => x.id !== d.id);
  if (remote) { remote.sort = remote.sort.filter((x) => x.id !== d.id); for (const k of Object.keys(remote.in)) remote.in[k] = remote.in[k].filter((x) => x.id !== d.id); }
}

async function busy(text, fn) {
  if (v.busy) return;
  v.busy = text; v.msg = ""; paint();
  try { return await fn(); }
  catch (e) {
    console.warn("Documents", e);
    if (e.wrongDrive) problem = e;
    v.msg = e.gone ? e.message : e.connect ? "Connect OneDrive first, then try again. Nothing was changed." : `That didn't work. ${e.message || ""} Nothing was lost; try again.`;
  } finally { v.busy = ""; if ($("docsSheet").open) paint(); }
}
async function save() {
  const d = v.doc, f = v.form; if (!d || v.busy || $("dcGo").disabled) return;
  if (f.to === "tax") return toTax(d, f);
  if (f.to === "stocky") return toStocky(d, f);
  let folder = f.to ? f.to.slice(2) : d.folder;
  if (f.to === "new") { const r = readFolder(f.folder, folderNames()); if (r.error) { v.msg = r.error; paint(); $("dcFolder").focus(); return; } folder = r.name; }
  await busy(folder === d.folder ? "Saving…" : "Moving it…", async () => {
    const now = await store.sort(d, { folder, title: f.title });
    forget(d);
    if (now.where === "phone") { phone.push(now); resumeUploads(); }
    else if (remote) { if (folder === TO_SORT) remote.sort.push(now); else { remote.in[folder]?.push(now); if (!remote.folders.includes(folder)) remote.folders.push(folder); } }
    v.busy = ""; h.changed();
    toast(folder === d.folder ? `Saved as ${now.title}.` : `${now.title} is in ${folder}.`);
    back();
  });
}
// The tax papers take their own copy first (their queue, on this phone); the original goes only once that one is in OneDrive.
async function toTax(d, f) {
  await busy("Getting it ready…", async () => {
    const file = await store.blob(d), now = await store.fresh(d);
    const settle = async () => {
      if (now.where === "phone") await dropJob(KIND, now.id);
      else await hold(DONE, now.id, { id: now.id, sha: await sha256(file), owner: selfId() }, []);
      forget(now); await countPhone(); resumeUploads(); h.changed();
    };
    const ok = await h.tax.send(file, { caseId: f.caseId || null, type: file.type, settle });
    if (!ok) throw new Error("Income Tax couldn't take it.");
    if (ok !== "form") await settle();
    v.busy = ""; $("docsSheet").close();
  });
}
async function letGo(data) {
  if (data.owner !== selfId()) throw new Error("someone else's");
  if (!h.tax.saved(data.sha)) throw new Error("the tax copy isn't in OneDrive yet");
  await store.base(); await remove(data.id);
  setTimeout(refresh, 50);
}
async function toStocky(d, f) {
  await busy("Sending it to Stocky…", async () => {
    const file = await store.blob(d);
    const now = await store.sort(d, { folder: RECEIPTS, title: f.title });
    forget(d); if (now.where === "phone") { phone.push(now); resumeUploads(); }
    v.busy = ""; h.changed(); $("docsSheet").close();
    h.stocky.read(file);
  });
}

// ---------- taps and typing ----------
async function add(files) {
  if (v.busy || v.view !== "list" || v.ren) { // something else is under way here: keep them without touching it
    const r = await keepDocuments(files);
    toast([r.kept ? "Saved in To sort." : "", ...r.refused].filter(Boolean).join(" "), r.kept ? {} : { kind: "error" });
    return refresh();
  }
  await busy("Keeping it on this phone…", async () => {
    const r = await keepDocuments(files);
    v.msg = [r.kept ? `${r.kept === 1 ? "Saved." : `${r.kept} files saved.`} Sort ${r.kept === 1 ? "it" : "them"} any time.` : "", ...r.refused].filter(Boolean).join(" ");
  });
  refresh();
}
function onChange(ev) {
  if (ev.target.matches("[data-dc-file]") && ev.target.files.length) { const files = [...ev.target.files]; ev.target.value = ""; add(files); return; }
  if (ev.target.id === "dcCase") { v.form.caseId = ev.target.value; paint(); }
}
function onInput(ev) {
  if (ev.target.id === "dcQ") { v.q = ev.target.value; $("dcRows").innerHTML = rowsHtml(v.view === "folder" ? v.folder : TO_SORT); }
  if (ev.target.id === "dcRen") { v.ren.title = ev.target.value; v.ren.msg = ""; ev.target.form.querySelector(".msg").textContent = ""; }
  if (ev.target.id === "dcFolder") v.form.folder = ev.target.value;
  if (ev.target.id === "dcName") { v.form.title = ev.target.value; const f = v.form, d = v.doc; if (!f.to || f.to === `f:${d.folder}`) $("dcGo").disabled = !f.title.trim() || f.title.trim() === d.title; }
}
async function onClick(ev) {
  const sheet = $("docsSheet");
  if (ev.target === sheet) { if (!v.busy && v.view !== "doc" && !v.ren) sheet.close(); return; } // never over a name being typed
  const b = ev.target.closest("button[data-dc]"); if (!b || v.busy) return;
  const a = b.dataset.dc, k = b.dataset.k;
  if (a === "close") sheet.close();
  if (a === "camera") $("dcCam").click();
  if (a === "pick") $("dcPick").click();
  if (a === "back") { v.ren = null; back(); }
  if (a === "rename") startRename(k);
  if (a === "norename") endRename();
  if (a === "open") openDoc(k);
  if (a === "folder") { Object.assign(v, { view: "folder", folder: k, q: "", msg: "", ren: null }); paint(); sheet.scrollTop = 0; $("docsTitle").focus({ preventScroll: true }); refresh(); }
  if (a === "to") { v.form.to = v.form.to === k && v.doc.folder === TO_SORT ? "" : k; v.msg = ""; paint(); if (v.form.to === "new") $("dcFolder").focus(); }
  if (a === "again") { problem = null; tries = 0; paint(); resumeUploads(); refresh(); }
  if (a === "connect" || a === "choose") { try { sessionStorage.setItem(REOPEN, "1"); } catch (_) {} connect(location.hash, { choose: a === "choose" }); }
  if (a === "usethis" && await confirmDelete({ title: "Use this OneDrive for your documents?", yes: "Use this one", note: "You can switch back by connecting the earlier OneDrive.", body: "<p>New documents go to the OneDrive this phone is connected to now. The ones already saved stay in the earlier one.</p>" })) {
    await busy("Switching…", async () => { await store.useThisDrive(); problem = null; remote = null; }); resumeUploads(); refresh();
  }
  if (a === "delete") {
    const d = v.doc, up = d.where === "onedrive";
    if (!await confirmDelete({ title: `Delete ${d.title}?`, yes: "Delete it", body: `<p>${up ? "The file goes to your OneDrive's recycle bin." : "It's only on this phone so far, so this removes the only copy here."}</p>`, ...(up ? { note: "You can restore it from OneDrive's recycle bin for a while." } : {}) }) || v.doc !== d) return;
    await busy("Deleting…", async () => { await store.remove(d); forget(d); v.busy = ""; h.changed(); toast("Document deleted."); back(); });
  }
}
