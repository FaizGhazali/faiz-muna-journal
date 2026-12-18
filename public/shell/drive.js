// The family's OneDrive through the private server (modal/onedrive_drive.py; built 18 Dec 2026, "Build the Modal
// server"). The household connects one OneDrive once and the server keeps it connected (no 24-hour limit), so both
// people see every Dearly photo with only their journal sign-in. Same calls as shell/onedrive.js for what Dearly uses
// (upload, thumbnail, download, rename, remove); errors carry `connect` (the server isn't connected) and `status`.
// DRIVE_URL empty = no server: Dearly falls back to each phone's own OneDrive connection (shell/onedrive.js).
const DEMO = sessionStorage.getItem("journal-demo") === "1";
export const DRIVE_URL = "https://faizghazali21--journal-onedrive-web.us-east.modal.run";
const KEY = "journal-drive"; // the last status this phone saw: { connected, since, by, at }
let token = async () => null, state = read(), asked = null;
const listeners = new Set();

function read() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (_) { return null; } }
function save(s) { state = s; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {} listeners.forEach((f) => f(s)); }

export const available = () => !!DRIVE_URL && !DEMO;
// Until the server has answered once, assume it's connected and let the first request say otherwise.
export const connected = () => available() && state?.connected !== false;
export const driveState = () => state;
export const onDrive = (f) => { listeners.add(f); return () => listeners.delete(f); };
export function initDrive({ token: t }) { token = t; if (available()) refresh().catch(() => {}); }

async function call(path, opts = {}) {
  const t = await token();
  if (!t) throw Object.assign(new Error("Sign in to the journal first."), { status: 401 });
  let r;
  try { r = await fetch(`${DRIVE_URL}${path}`, { ...opts, headers: { Authorization: `Bearer ${t}`, ...(opts.headers || {}) } }); }
  catch (_) { throw Object.assign(new Error("No connection to the photo server right now."), { status: 0, offline: true }); }
  if (r.ok) return r;
  const j = await r.json().catch(() => ({}));
  if (r.status === 409) save({ ...(state || {}), connected: false, at: Date.now() });
  const why = r.status === 409 ? "The family OneDrive needs connecting again." : r.status === 404 ? "That photo isn't in OneDrive." : r.status === 507 ? "The family OneDrive is full." : r.status === 403 ? "That wasn't allowed." : j.detail || `The photo server said no (${r.status}).`;
  throw Object.assign(new Error(why), { connect: r.status === 409, status: r.status });
}

export async function refresh() {
  if (!available()) return null;
  if (!asked) asked = call("/status").then((r) => r.json()).then((j) => { save({ connected: !!j.connected, since: j.since || null, by: j.by || null, at: Date.now() }); return state; }).finally(() => { asked = null; });
  return asked;
}

// Leaves for Microsoft's sign-in; the server sends the browser back to `back` with ?drive=connected | cancelled | failed.
export async function connect(back = location.hash) {
  const r = await call("/connect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ back }) });
  location.href = (await r.json()).url;
}
export async function disconnect() { await call("/disconnect", { method: "POST" }); save({ connected: false, since: null, by: null, at: Date.now() }); }

// Back from Microsoft: takes ?drive=… out of the address and says how it went (null when this isn't a return).
export function finishDrive() {
  const u = new URL(location.href), result = u.searchParams.get("drive");
  if (!result) return null;
  u.searchParams.delete("drive");
  history.replaceState(null, "", u.pathname + u.search + u.hash);
  if (result === "connected") save({ ...(state || {}), connected: true, at: Date.now() });
  return result;
}

export async function upload(blob, path) {
  const r = await call(`/upload?path=${encodeURIComponent(path)}`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
  if (state?.connected === false) save({ ...state, connected: true });
  return r.json(); // { id, name, path, size }
}
export const thumbnail = async (item, size = "large") => (await call(`/thumb/${encodeURIComponent(item)}?size=${size}`)).blob();
export const download = async (item) => (await call(`/content/${encodeURIComponent(item)}`)).blob();
// A new name for a file (same folder); OneDrive adds " 1" if it's taken. → { id, name }
export async function rename(item, name) {
  const r = await call(`/item/${encodeURIComponent(item)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
  return r.json();
}
export async function remove(item) {
  try { await call(`/item/${encodeURIComponent(item)}`, { method: "DELETE" }); }
  catch (e) { if (e.status !== 404) throw e; }
}
