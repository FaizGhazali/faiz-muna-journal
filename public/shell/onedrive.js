// OneDrive for the family's documents (receipts, bills, payslips) and Dearly's photos: sign in with Microsoft and upload into the
// app's own folder, Apps/Our Journal (scope Files.ReadWrite.AppFolder, so the app can't see anything else there).
// No library and no server: the standard sign-in for a web app (authorization code + PKCE) straight from the
// phone, then Microsoft Graph. Names and folders come from logic/docs.js. Setup: docs/onedrive-setup.md.
//
// CLIENT_ID empty = the feature is hidden (like the cloud writer's CLOUD_URL). The demo never connects.
// Tokens stay on this phone (localStorage "journal-onedrive"). Microsoft lets a single-page app stay connected for
// 24 hours from the sign-in (refreshing doesn't extend it), so connected() says no a little before that and the
// app asks to connect again. A picture that couldn't go up waits on this phone (hold(), IndexedDB) and goes as
// soon as OneDrive is connected again (onResume / resumeUploads). The file never touches Firestore.
import { DEMO } from "./demo.js";
import { SIMPLE_MAX, fitSize } from "../logic/docs.js";
import { toast } from "../core/toast.js";

export const CLIENT_ID = "74f1dd19-aec4-4814-a0a6-3122cd8dd330"; // the app's "Application (client) ID" from Microsoft Entra (docs/onedrive-setup.md)
const AUTH = "https://login.microsoftonline.com/common/oauth2/v2.0";
const GRAPH = "https://graph.microsoft.com/v1.0/me/drive/special/approot";
const SCOPE = "Files.ReadWrite.AppFolder offline_access";
const KEY = "journal-onedrive", PENDING = "journal-onedrive-pkce", WAS = "journal-onedrive-was";
const LIFE_MS = 23 * 3600 * 1000; // Microsoft ends a single-page app's sign-in after 24 h; stop trusting it an hour early
const CHUNK = 10 * 320 * 1024; // pieces for a big file (a multiple of 320 KiB, as OneDrive asks)

const redirect = () => `${location.origin}/`;
const store = {
  get(k, s = localStorage) { try { return JSON.parse(s.getItem(k) || "null"); } catch (_) { return null; } },
  set(k, v, s = localStorage) { try { v == null ? s.removeItem(k) : s.setItem(k, JSON.stringify(v)); } catch (_) {} },
};

// Shown at all? (set up, not the demo)
export const available = () => !!CLIENT_ID && !DEMO;
// Connected on this phone? (a token, or a refresh token to get one)
export const connected = () => { const t = store.get(KEY); return !!t?.refresh && !(t.since && Date.now() - t.since > LIFE_MS); };

// ---------- sign in ----------
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

// Goes to Microsoft's sign-in page; it comes back to this page (finishSignIn) and then to `back` (a hash).
// choose: ask which account, even if Microsoft still knows one (this phone was on the wrong one).
export async function connect(back = location.hash, { choose = false } = {}) {
  const verifier = random(48), state = random(16);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  store.set(PENDING, { verifier, state, back }, sessionStorage);
  const q = new URLSearchParams({
    client_id: CLIENT_ID, response_type: "code", redirect_uri: redirect(), scope: SCOPE, state,
    code_challenge: challenge, code_challenge_method: "S256",
    // The first time, pick the account; after that Microsoft can send us straight back if it still knows you.
    ...(store.get(WAS) && !choose ? {} : { prompt: "select_account" }),
  });
  location.assign(`${AUTH}/authorize?${q}`);
}

// Called once when the app opens: if Microsoft just sent us back with a code, swap it for tokens.
// Returns "connected", "failed" (with the reason) or null when this wasn't a sign-in return.
export async function finishSignIn() {
  const q = new URLSearchParams(location.search), p = store.get(PENDING, sessionStorage);
  if (!p || !(q.has("code") || q.has("error"))) return null;
  store.set(PENDING, null, sessionStorage);
  history.replaceState(null, "", `${location.pathname}${p.back || ""}`); // the code never stays in the address bar
  dispatchEvent(new HashChangeEvent("hashchange")); // back to the page it started on
  if (q.get("state") !== p.state) return { result: "failed", why: "The sign-in didn't match. Try again." };
  if (q.has("error")) return { result: "failed", why: q.get("error") === "access_denied" ? "OneDrive wasn't connected." : "Microsoft sign-in didn't finish. Try again." };
  try {
    await tokenFrom({ grant_type: "authorization_code", code: q.get("code"), code_verifier: p.verifier, redirect_uri: redirect() });
    store.set(WAS, true);
    resumeUploads();
    return { result: "connected" };
  } catch (e) { return { result: "failed", why: e.message }; }
}

async function tokenFrom(params) {
  const r = await fetch(`${AUTH}/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, scope: SCOPE, ...params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    if (params.grant_type === "refresh_token") store.set(KEY, null); // expired: connect again
    throw new Error("OneDrive needs you to connect again.");
  }
  const since = params.grant_type === "refresh_token" ? store.get(KEY)?.since : Date.now(); // when this sign-in began
  store.set(KEY, { access: j.access_token, refresh: j.refresh_token ?? params.refresh_token, until: Date.now() + (j.expires_in - 120) * 1000, since });
  return j.access_token;
}

async function token() {
  const t = store.get(KEY);
  if (!t?.refresh || !connected()) throw Object.assign(new Error("OneDrive needs you to connect again."), { connect: true });
  if (t.access && t.until > Date.now()) return t.access;
  try { return await tokenFrom({ grant_type: "refresh_token", refresh_token: t.refresh }); }
  catch (e) { throw Object.assign(e, { connect: true }); }
}

// For Settings: { on, until (ms when it stops, or null if unknown) }.
export function connection() {
  const t = store.get(KEY);
  return { on: connected(), until: t?.since ? t.since + LIFE_MS : null };
}

// Forget OneDrive on this phone (the files stay in OneDrive).
export const disconnect = () => store.set(KEY, null);

// ---------- upload ----------
const enc = (path) => path.split("/").map(encodeURIComponent).join("/");

// A phone photo redrawn at most SHRINK_PX on its longest side, as JPEG. The original if the browser can't open it.
export async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file);
    const { w, h } = fitSize(bmp.width, bmp.height), c = document.createElement("canvas");
    c.width = w; c.height = h; c.getContext("2d").drawImage(bmp, 0, 0, w, h); bmp.close?.();
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? blob : file;
  } catch (_) { return file; }
}

// Uploads `blob` to `path` (inside the app folder); OneDrive adds " 1" to the name if it's taken.
// onProgress(0..1). Returns { id, name, path, size, url }.
export async function upload(blob, path, onProgress = () => {}) {
  const auth = { Authorization: `Bearer ${await token()}` };
  let item;
  if (blob.size <= SIMPLE_MAX) {
    const r = await fetch(`${GRAPH}:/${enc(path)}:/content?@microsoft.graph.conflictBehavior=rename`, { method: "PUT", headers: { ...auth, "Content-Type": blob.type || "application/octet-stream" }, body: blob });
    if (!r.ok) throw await failed(r);
    item = await r.json();
  } else {
    const s = await fetch(`${GRAPH}:/${enc(path)}:/createUploadSession`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "rename" } }) });
    if (!s.ok) throw await failed(s);
    const { uploadUrl } = await s.json();
    for (let at = 0; at < blob.size; at += CHUNK) {
      const end = Math.min(at + CHUNK, blob.size);
      const r = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Range": `bytes ${at}-${end - 1}/${blob.size}` }, body: blob.slice(at, end) });
      if (!r.ok) throw await failed(r);
      onProgress(end / blob.size);
      if (end === blob.size) item = await r.json();
    }
  }
  onProgress(1);
  const folder = path.split("/").slice(0, -1).join("/");
  return { id: item.id, name: item.name, path: `${folder}/${item.name}`, size: item.size ?? blob.size, url: item.webUrl ?? "" };
}

// The file already at `path` (inside the app folder): { id, name, path, size, url }, or null when nothing is there. Lets a
// retry find its own earlier upload instead of sending a second copy (OneDrive would add " 1").
export async function itemAt(path) {
  const r = await fetch(`${GRAPH}:/${enc(path)}`, { headers: { Authorization: `Bearer ${await token()}` } });
  if (r.status === 404) return null;
  if (!r.ok) throw await failed(r);
  const item = await r.json(), folder = path.split("/").slice(0, -1).join("/");
  return { id: item.id, name: item.name, path: `${folder}/${item.name}`, size: item.size ?? 0, url: item.webUrl ?? "" };
}

// ---------- read and remove (Dearly photos) ----------
const ITEMS = "https://graph.microsoft.com/v1.0/me/drive/items";
// The file's bytes. Graph answers with a redirect to a short-lived download address, which the browser follows.
export async function downloadPath(path) {
  const r = await fetch(`${GRAPH}:/${enc(path)}:/content`, { headers: { Authorization: `Bearer ${await token()}` } });
  if (!r.ok) throw await failed(r);
  return r.blob();
}

export async function download(itemId) {
  const r = await fetch(`${ITEMS}/${encodeURIComponent(itemId)}/content`, { headers: { Authorization: `Bearer ${await token()}` } });
  if (!r.ok) throw await failed(r);
  return r.blob();
}
// OneDrive's own preview (small ≈ 96 px, medium ≈ 176 px, large ≈ 800 px on the longest side), as bytes.
export async function thumbnail(itemId, size = "large") {
  const r = await fetch(`${ITEMS}/${encodeURIComponent(itemId)}/thumbnails/0/${size}/content`, { headers: { Authorization: `Bearer ${await token()}` } });
  if (!r.ok) throw await failed(r);
  return r.blob();
}
// The preview's short-lived address, for an <img> when the browser can't fetch the bytes themselves.
export async function thumbnailUrl(itemId, size = "large") {
  const r = await fetch(`${ITEMS}/${encodeURIComponent(itemId)}/thumbnails?select=${size}`, { headers: { Authorization: `Bearer ${await token()}` } });
  if (!r.ok) throw await failed(r);
  const url = (await r.json()).value?.[0]?.[size]?.url;
  if (!url) throw new Error("No preview yet.");
  return url;
}
// A new name for a file (same folder); OneDrive adds " 1" if it's taken. → { id, name }
export async function rename(itemId, name) {
  const r = await fetch(`${ITEMS}/${encodeURIComponent(itemId)}?@microsoft.graph.conflictBehavior=rename`, { method: "PATCH",
    headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
  if (!r.ok) throw await failed(r);
  const j = await r.json();
  return { id: j.id, name: j.name };
}
// Deletes a file (to OneDrive's recycle bin). Already gone counts as done.
export async function remove(itemId) {
  const r = await fetch(`${ITEMS}/${encodeURIComponent(itemId)}`, { method: "DELETE", headers: { Authorization: `Bearer ${await token()}` } });
  if (!r.ok && r.status !== 404) throw await failed(r);
}

// Any other Graph call (features/ledger/evidence/graphdrive.js), with this phone's sign-in: a path under /v1.0 or a
// next-page link → the answer's JSON, or the Response itself with raw. bare = an upload session's own address, which
// must not be sent the sign-in. Throws like the rest: { status, connect, offline }.
export async function graph(path, init = {}, { raw = false, bare = false } = {}) {
  const url = /^https:/.test(path) ? path : `https://graph.microsoft.com/v1.0${path}`;
  if (!bare && !url.startsWith("https://graph.microsoft.com/")) throw new Error("Not a OneDrive address.");
  const auth = bare ? {} : { Authorization: `Bearer ${await token()}` };
  let r;
  try { r = await fetch(url, { ...init, headers: { ...init.headers, ...auth } }); }
  catch (_) { throw Object.assign(new Error("OneDrive can't be reached. Check your connection."), { offline: true }); }
  if (!r.ok) throw await failed(r);
  return raw ? r : r.json();
}

async function failed(r) {
  if (r.status === 401) { const t = store.get(KEY); if (t) store.set(KEY, { ...t, until: 0 }); }
  const j = await r.json().catch(() => ({}));
  const why = r.status === 401 ? "OneDrive needs you to connect again." : r.status === 404 ? "That file isn't in this OneDrive." : r.status === 507 ? "Your OneDrive is full." : j.error?.message || `OneDrive said no (${r.status}).`;
  return Object.assign(new Error(why), { connect: r.status === 401, status: r.status });
}

// ---------- pictures waiting for OneDrive ----------
// When an upload can't happen (the connection ran out, no signal), the files wait in this phone's IndexedDB,
// because Connect leaves the page and memory would lose them. Each feature says how to finish its own kind
// (onResume); resumeUploads() runs them once OneDrive is connected and someone is signed in (uploadsReady()).
const DB = "journal-uploads", STORE = "waiting";
const handlers = {};
let ready = false, running = null, again = false;

function idb(mode, fn) {
  return new Promise((ok, no) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: "id" });
    open.onerror = () => no(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => { open.result.close(); ok(req?.result); };
      tx.onerror = () => { open.result.close(); no(tx.error); };
    };
  });
}

// Keeps `files` (Blobs) and `data` for later; `key` names the record they belong to (a second hold replaces it).
export async function hold(kind, key, data, files) {
  try { await idb("readwrite", (s) => s.put({ id: `${kind}:${key}`, kind, data, files, at: Date.now() })); return true; }
  catch (e) { console.warn("Couldn't keep the picture on this phone", e); return false; }
}
// The jobs of a kind still waiting on this phone: [{ id, kind, data, at }] (no file bytes). [] when there's no IndexedDB.
export async function heldJobs(kind) {
  if (DEMO) return [];
  try { return ((await idb("readonly", (s) => s.getAll())) ?? []).filter((j) => j.kind === kind).map(({ id, kind: k, data, at }) => ({ id, kind: k, data, at })); }
  catch (_) { return []; }
}
// One waiting job with its files ({ data, files }), or null when it isn't waiting. Throws when this phone can't say, so a
// storage hiccup is never taken for "gone".
export async function heldJob(kind, key) { return (await idb("readonly", (s) => s.get(`${kind}:${key}`))) ?? null; }
export async function dropJob(kind, key) { await idb("readwrite", (s) => s.delete(`${kind}:${key}`)); }
// Forgets every job of a kind still waiting on this phone (run pictures, no longer kept since 16 Dec 2026).
export async function dropHeld(kind) {
  if (DEMO) return;
  try {
    const jobs = (await idb("readonly", (s) => s.getAll())) ?? [];
    for (const j of jobs.filter((x) => x.kind === kind)) await idb("readwrite", (s) => s.delete(j.id));
  } catch (_) { /* no IndexedDB: nothing waiting */ }
}
// fn(data, files, key) sends one waiting job (throws if it can't). can() says whether that kind can go now (default: this
// phone's own OneDrive connection; Dearly's photos go through the family server, shell/drive.js, instead).
export function onResume(kind, fn, can = connected) { handlers[kind] = Object.assign(fn, { can }); }
// Called by app.js once someone is signed in, so the links can be saved on their records.
export function uploadsReady() { ready = true; resumeUploads(); }

// Sends everything waiting, one at a time; what fails stays for next time.
export function resumeUploads() {
  if (running) { again = true; return running; } // something was added meanwhile: one more round before stopping
  if (!ready || DEMO || !Object.values(handlers).some((h) => h.can())) return running;
  running = (async () => {
    try {
     do {
      again = false;
      const jobs = (await idb("readonly", (s) => s.getAll())) ?? [];
      for (const j of jobs) {
        const fn = handlers[j.kind]; if (!fn || !fn.can()) continue;
        try { await fn(j.data, j.files, j.id.slice(j.kind.length + 1)); await idb("readwrite", (s) => s.delete(j.id)); }
        catch (e) {
          if (e.gone) { await idb("readwrite", (s) => s.delete(j.id)); continue; } // its record was deleted meanwhile
          console.warn("Upload still waiting", e); if (e.connect) break;
        }
      }
     } while (again);
    } catch (_) { /* no IndexedDB: nothing waiting */ }
    finally { running = null; }
  })();
  return running;
}

// Sends `files` now if OneDrive is connected; otherwise (or if that fails) keeps them waiting and says so, with
// Connect or Try again. `what` = "run" or "workout", for the words. The record itself is already saved.
export async function sendOrHold(kind, key, data, files, what = "run") {
  const send = handlers[kind];
  if (connected()) {
    toast(`Saving the ${files.length > 1 ? "pictures" : "picture"} to OneDrive…`);
    try { await send(data, files); return; }
    catch (e) { if (e.gone) return; await waitOrSay(kind, key, data, files, what, e); return; }
  }
  await waitOrSay(kind, key, data, files, what, { connect: true });
}
async function waitOrSay(kind, key, data, files, what, e) {
  const pic = files.length > 1 ? "pictures are" : "picture is", reconnect = { label: "Connect", run: () => connect(location.hash) };
  if (!(await hold(kind, key, data, files))) {
    toast(`The ${what} is saved, but the ${pic} not kept. ${e.connect ? "Connect OneDrive, then add it again." : e.message || ""}`, { kind: "error", action: e.connect ? reconnect : null });
    return;
  }
  toast(e.connect ? `The ${what} is saved. The ${pic} waiting on this phone: connect OneDrive and it goes up.`
    : `The ${what} is saved. The ${pic} waiting on this phone. ${e.message || ""}`,
  { kind: "error", action: e.connect ? reconnect : { label: "Try again", run: () => resumeUploads() } });
}
