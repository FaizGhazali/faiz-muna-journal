// Dearly photos in OneDrive (built 18 Dec 2026, the plan agreed 17 Dec; rules in logic/photos.js):
//   - picked photos are shrunk on the phone, the bytes go to the family's OneDrive app folder (shell/onedrive.js) and
//     diaryPhotos/{id} keeps only the link; offline or not connected, they wait on this phone (hold / onResume) and the
//     doc says `pending` so the other phone can say where the photo is;
//   - every photo seen is kept on this phone (Cache Storage "dearly-photos", by photo id and size), so it shows at once,
//     offline and after the Microsoft sign-in has run out; a soft blur (from the 32-character code) shows until then;
//   - "Move my photos to OneDrive" copies older photos across, checks each copy and only then swaps the JPEG for the link;
//   - deleting forever also deletes the OneDrive file (or queues it until OneDrive is connected).
// The demo and a phone without OneDrive set up keep the old way: the JPEG in the database.
// Since 18 Dec 2026 the family server (shell/drive.js, modal/onedrive_drive.py) carries the bytes when it's set up:
// one household connection that doesn't run out, and both people see every photo. Without it, each phone's own
// OneDrive connection (shell/onedrive.js) as before.
import * as od from "../../shell/onedrive.js";
import * as dr from "../../shell/drive.js";
import { hold, onResume, resumeUploads } from "../../shell/onedrive.js";
import { photoPath, renameTo, withName, linkDoc, blurEncode, blurDecode, photoState, isOneDrive, isInline, toMove, PROVIDER, BIG_PX, BIG_Q, THUMB_PX, COLS, ROWS } from "../../logic/photos.js";
import { doc, getDoc, getDocs, query, where, runTransaction, updateDoc } from "../../core/fs.js";
import { toast } from "../../core/toast.js";
import { esc } from "../../core/util.js";
import { S } from "./state.js";

const CACHE = "dearly-photos"; // never "journal-*", so a new app version doesn't throw the photos away (sw.js)
const ORDER = { thumb: ["thumb", "large", "full"], large: ["large", "full", "thumb"], full: ["full", "large", "thumb"] };
const urls = new Map(); // cache key → blob URL, while the app is open
const docs = new Map(); // photo id → its doc, for the boxes drawn on screen

const B = () => (dr.available() ? dr : od); // which way the bytes go
const connected = () => B().connected();
const upload = (blob, path) => B().upload(blob, path), download = (item) => B().download(item);
const thumbnail = (item, size) => B().thumbnail(item, size), removeItem = (item) => B().remove(item);
const renameItem = (item, name) => B().rename(item, name);
export const viaServer = () => dr.available();
export const useOneDrive = () => B().available() && !S.demo;
export const onedriveOn = () => useOneDrive() && connected();
// Says why when it can't start (offline, or the server knows Microsoft would refuse it) instead of doing nothing.
export const reconnect = async () => { try { await B().connect(location.hash); } catch (e) { toast(e.message, { kind: "error" }); } };

// ---------- this phone's copy ----------
const keyOf = (id, size) => `${location.origin}/__dearly/${encodeURIComponent(id)}/${size}`;
async function cacheGet(id, size) {
  for (const s of ORDER[size]) {
    const k = keyOf(id, s);
    if (urls.has(k)) return urls.get(k);
    try {
      const hit = await (await caches.open(CACHE)).match(k);
      if (hit) { const u = URL.createObjectURL(await hit.blob()); urls.set(k, u); return u; }
    } catch (_) { return null; } // no Cache Storage (private mode): memory only
  }
  return null;
}
export async function keep(id, size, blob) {
  const k = keyOf(id, size);
  if (!urls.has(k)) urls.set(k, URL.createObjectURL(blob));
  try { await (await caches.open(CACHE)).put(k, new Response(blob, { headers: { "Content-Type": blob.type || "image/jpeg" } })); } catch (_) {}
  return urls.get(k);
}
// Signing out of the journal takes this phone's copies too.
export async function clearPhotos() {
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear(); docs.clear();
  try { await caches.delete(CACHE); } catch (_) {}
}

// ---------- the soft blur ----------
const blurs = new Map();
export function blurUrl(code) {
  if (!code) return "";
  if (blurs.has(code)) return blurs.get(code);
  const cols = blurDecode(code); if (!cols) return "";
  const c = document.createElement("canvas"); c.width = COLS; c.height = ROWS;
  const g = c.getContext("2d"), img = g.createImageData(COLS, ROWS);
  cols.forEach(([r, gr, b], i) => img.data.set([r, gr, b, 255], i * 4));
  g.putImageData(img, 0, 0);
  const u = c.toDataURL(); blurs.set(code, u); return u;
}

// ---------- a picked photo, ready to save ----------
const blobOf = (canvas, q) => new Promise((ok) => canvas.toBlob(ok, "image/jpeg", q));
function drawn(bmp, max) {
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}
function codeOf(bmp) { const c = drawn(bmp, 24); return blurEncode(c.getContext("2d").getImageData(0, 0, c.width, c.height).data, c.width, c.height); }

// → { big: Blob, thumb: Blob, url (thumb, for the editor), blur, w, h } with OneDrive, else the old inline
// { data, thumbData, w, h } (longest side 1280, JPEG small enough for one database document).
export async function preparePhoto(file) {
  const bmp = await createImageBitmap(file);
  try {
    if (!useOneDrive()) {
      let big = drawn(bmp, 1280), data = big.toDataURL("image/jpeg", 0.72);
      if (data.length > 700000) { big = drawn(bmp, 1000); data = big.toDataURL("image/jpeg", 0.6); }
      if (data.length > 900000) throw new Error("big");
      const thumbData = drawn(bmp, 200).toDataURL("image/jpeg", 0.6);
      return { data, thumbData, url: thumbData, w: big.width, h: big.height };
    }
    const big = drawn(bmp, BIG_PX), thumb = await blobOf(drawn(bmp, THUMB_PX), 0.7);
    return { big: await blobOf(big, BIG_Q), thumb, url: URL.createObjectURL(thumb), blur: codeOf(bmp), w: big.width, h: big.height };
  } finally { bmp.close?.(); }
}
// A small preview of an older inline photo, for the entry's cover when it becomes the first photo.
export async function thumbDataOf(dataUrl) {
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
  try { return drawn(bmp, 200).toDataURL("image/jpeg", 0.6); } finally { bmp.close?.(); }
}

// ---------- sending ----------
// The doc saved straight away for a new OneDrive photo: no bytes, just where it's going.
export const pendingDoc = (entryId, p, now) => ({ entry: entryId, person: S.me(), provider: PROVIDER, pending: true, w: p.w, h: p.h, ...(p.blur ? { blur: p.blur } : {}), created: now });

// Uploads one photo and swaps its pending doc for the link. If the photo or entry was deleted meanwhile, the file is
// taken back out of OneDrive and the job is dropped (`gone`).
async function sendOne({ id, date, entry, label }, blob) {
  const e = S.list.find((x) => x.id === entry); // the entry as it is now: a label or day changed meanwhile wins
  const item = await upload(blob, photoPath(e?.date || date, id, e ? e.photoLabel : label));
  const ref = doc(S.photosCol, id);
  const ok = await runTransaction(S.db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    tx.set(ref, linkDoc(snap.data(), item, snap.data().blur, Date.now()));
    return true;
  });
  if (!ok) { await removeItem(item.id).catch(() => {}); throw Object.assign(new Error("deleted"), { gone: true }); }
  if (e?.coverPhoto === id && !e.coverItem) await updateDoc(doc(S.diaryCol, entry), { coverItem: item.id }).catch(() => {});
  return item;
}
onResume("dearly", (data, files) => sendOne(data, files[0]), connected);
onResume("dearly-del", (data) => removeItem(data.item), connected);
onResume("dearly-ren", (data) => renameOne(data), connected);

// ---------- the photo label in the file names ----------
// Renames one photo's file to match its entry's day and label now (nothing when it already does), then the doc's path.
async function renameOne({ id, entry }) {
  const e = S.list.find((x) => x.id === entry); if (!e) return;
  const snap = await getDoc(doc(S.photosCol, id)); if (!snap.exists()) return;
  const p = { id, ...snap.data() }, name = renameTo(p, e.date, e.photoLabel);
  if (!name) return;
  const out = await renameItem(p.item, name);
  await updateDoc(doc(S.photosCol, id), { path: withName(p.path, out.name || name), updated: Date.now() });
}
// After an entry's label or day changed: its photos already in OneDrive get the new name (or wait until connected).
// Pending ones take the label when they go up (sendOne).
export async function relabel(entryId, ids) {
  let waiting = 0;
  for (const id of ids) {
    if (connected()) { try { await renameOne({ id, entry: entryId }); continue; } catch (e) { if (e.status === 404) continue; } }
    if (await hold("dearly-ren", id, { id, entry: entryId }, [])) waiting++;
  }
  if (waiting) toast(`The photo label is saved. ${waiting === 1 ? "The photo gets" : `${waiting} photos get`} the new name in OneDrive once it's connected.`, { action: { label: "Try again", run: () => resumeUploads() } });
}

// New photos of a saved entry: kept on this phone at once, then sent (or left waiting) without holding up the page.
export async function sendNew(list, entryId, date, label = "") {
  if (!list.length) return;
  for (const { id, p } of list) { await keep(id, "thumb", p.thumb); await keep(id, "full", p.big); }
  let waiting = 0, why = null;
  for (const { id, p } of list) {
    if (connected()) {
      try { await sendOne({ id, date, entry: entryId, label }, p.big); continue; }
      catch (e) { if (e.gone) continue; why = e; }
    }
    if (await hold("dearly", id, { id, date, entry: entryId, label }, [p.big])) waiting++;
  }
  if (!waiting) return;
  const pics = waiting === 1 ? "photo is" : `${waiting} photos are`;
  toast(!connected() || why?.connect ? `The entry is saved. The ${pics} waiting on this phone: connect OneDrive and ${waiting === 1 ? "it goes" : "they go"} up.`
    : `The entry is saved. The ${pics} waiting on this phone. ${why?.message || ""}`,
  { kind: "error", action: !connected() || why?.connect ? { label: "Connect", run: reconnect } : { label: "Try again", run: () => resumeUploads() } });
}

// OneDrive files to delete (a photo taken off an entry, an entry deleted forever). Not connected: they wait.
export async function dropItems(items) {
  for (const item of items) {
    if (connected()) { try { await removeItem(item); continue; } catch (e) { if (e.status === 404) continue; } }
    await hold("dearly-del", item, { item }, []);
  }
}

// ---------- showing ----------
// One photo box: the blur (or nothing), the picture fading in once it's here, and a line when it can't come.
// size: thumb (lists, editor) | large (reading view) | full (opened big).
export function photoBox(p, size = "large", cls = "") {
  docs.set(p.id, p);
  const ratio = p.w && p.h ? `${p.w} / ${p.h}` : "1";
  const blur = blurUrl(p.blur);
  return `<span class="ph ${cls}" data-ph="${esc(p.id)}" data-size="${size}" style="--ratio:${ratio}">${blur ? `<i class="ph-blur" style="background-image:url(${blur})"></i>` : ""}<img alt="" hidden></span>`;
}

// Fills every photo box under `root` that isn't filled yet.
export async function fillPhotos(root) {
  if (!root) return;
  for (const box of root.querySelectorAll(".ph[data-ph]:not(.is-on)")) {
    const p = docs.get(box.dataset.ph); if (!p) continue;
    const size = box.dataset.size;
    let url = isInline(p) ? p.data : await cacheGet(p.id, size);
    const st = photoState(p, { cached: !!url, connected: connected(), available: useOneDrive() });
    if (!url && st === "fetch") {
      try { url = await keep(p.id, size, size === "full" ? await download(p.item) : await thumbnail(p.item, size === "thumb" ? "medium" : "large")); }
      catch (e) {
        if (e.connect) { say(box, "connect"); continue; }
        // The bytes couldn't be fetched here (some browsers block the redirect): show OneDrive's address, uncached.
        if (viaServer()) { say(box, e.offline ? "offline" : "failed"); continue; }
        try { url = await od.thumbnailUrl(p.item, size === "thumb" ? "medium" : "large"); } catch (_) { say(box, "failed"); continue; }
      }
    }
    if (!url) { say(box, st); continue; }
    show(box, url);
  }
}
function show(box, url) {
  const img = box.querySelector("img"); if (!img) return;
  img.onload = () => box.classList.add("is-on");
  img.src = url; img.hidden = false;
  if (img.complete) box.classList.add("is-on");
}
const SAY = {
  connect: ["Connect OneDrive to see it", true], pending: ["Still on its way from the phone it was added on", false],
  failed: ["Couldn't open it from OneDrive", true], offline: ["Shows once you're online", true], unavailable: ["Photos need OneDrive, which isn't set up here", false], missing: ["This photo isn't here", false],
};
function say(box, st) {
  if (box.classList.contains("is-thumb") || box.querySelector(".ph-say")) return; // lists stay quiet: just the blur
  const [text, btn] = st === "connect" && viaServer() ? ["The family OneDrive needs connecting", true] : SAY[st] || SAY.missing;
  box.insertAdjacentHTML("beforeend", `<span class="ph-say">${esc(text)}${btn ? ` <button type="button" class="mini" data-dy="${st === "connect" ? "odconnect" : "odretry"}">${st === "connect" ? "Connect" : "Try again"}</button>` : ""}</span>`);
}
export function retry(root) { root?.querySelectorAll(".ph-say").forEach((x) => x.remove()); fillPhotos(root); }

// The cover on a memory card: the old inline thumbnail, else this phone's copy / OneDrive's preview of the first photo.
export function coverHtml(e) {
  if (e.cover) return `<img class="dy-cover" src="${esc(e.cover)}" alt="" loading="lazy">`;
  if (!e.coverPhoto) return "";
  return photoBox({ id: e.coverPhoto, item: e.coverItem, provider: PROVIDER, pending: !e.coverItem, blur: e.coverBlur, w: 1, h: 1 }, "thumb", "dy-cover is-thumb");
}

// ---------- moving older photos ----------
export async function ownInline() {
  const snap = await getDocs(query(S.photosCol, where("person", "==", S.me())));
  return toMove(snap.docs.map((d) => ({ id: d.id, ...d.data() })), S.me());
}
const sameBytes = async (a, b) => {
  if (a.size !== b.size) return false;
  const [x, y] = await Promise.all([a, b].map(async (bl) => new Uint8Array(await crypto.subtle.digest("SHA-256", await bl.arrayBuffer()))));
  return x.every((v, i) => v === y[i]);
};
// One at a time: upload, download again and compare, then swap the JPEG for the link only if the doc is unchanged.
// Anything that fails stays exactly as it was. onStep({ done, total }).
export async function moveMine(onStep = () => {}) {
  const list = await ownInline(), total = list.length, out = { moved: 0, failed: 0, skipped: 0, stop: null };
  const touched = new Set();
  for (const p of list) {
    if (!connected()) { out.stop = "connect"; break; }
    let item = null;
    try {
      const blob = await (await fetch(p.data)).blob();
      const bmp = await createImageBitmap(blob), blur = codeOf(bmp); bmp.close?.();
      const e = S.list.find((x) => x.id === p.entry);
      item = await upload(blob, photoPath(e?.date, p.id, e?.photoLabel));
      let back = null;
      try { back = await download(item.id); } catch (err) { if (err.connect) throw err; }
      if (back ? !(await sameBytes(blob, back)) : item.size !== blob.size) throw new Error("The copy in OneDrive didn't match.");
      const ref = doc(S.photosCol, p.id);
      const swapped = await runTransaction(S.db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists() || snap.data().data !== p.data) return false; // changed or deleted meanwhile: leave it
        tx.set(ref, linkDoc(snap.data(), item, blur, Date.now()));
        return true;
      });
      if (!swapped) { await removeItem(item.id).catch(() => {}); out.skipped++; continue; }
      await keep(p.id, "full", blob);
      touched.add(p.entry);
      out.moved++;
    } catch (err) {
      if (item) await removeItem(item.id).catch(() => {});
      out.failed++;
      if (err.connect) { out.stop = "connect"; break; }
    } finally { onStep({ done: out.moved + out.failed + out.skipped, total }); }
  }
  for (const id of touched) await coverToLink(id).catch(() => {});
  return out;
}
// Once an entry's first photo is in OneDrive, its inline cover makes way for the link and blur.
async function coverToLink(entryId) {
  const first = S.list.find((x) => x.id === entryId)?.photos?.[0]; if (!first) return;
  const ref = doc(S.diaryCol, entryId), pref = doc(S.photosCol, first);
  await runTransaction(S.db, async (tx) => {
    const [snap, ph] = [await tx.get(ref), await tx.get(pref)];
    if (!snap.exists() || !ph.exists() || !isOneDrive(ph.data()) || !snap.data().cover) return;
    const { cover: _cover, ...rest } = snap.data();
    tx.set(ref, { ...rest, coverPhoto: first, coverItem: ph.data().item, ...(ph.data().blur ? { coverBlur: ph.data().blur } : {}) });
  });
}
