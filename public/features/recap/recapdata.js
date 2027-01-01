// Fitness recap's data. Private to its owner: firestore.rules lets nobody else read or change either collection, not even
// the other person in the journal, so every read here asks for the signed-in person's own only.
//   recaps/{person}_{key}             { owner, kind, key, …fields in logic/recap.js, created, updated }
//   recapPhotos/{person}_{key}_{slot} { owner, recap, slot, data (JPEG bytes), w, h, at }
// A photo's id is its box, so replacing one overwrites it; a photo and the box that shows it are always written and deleted
// in one batch, so no stored picture is ever left behind. Photos sit in Firestore (not Firebase Storage, which needs the paid plan).
import { collection, doc, onSnapshot, query, where, writeBatch, getDoc, getDocFromCache, toBytes } from "../../core/fs.js";
import { selfId } from "../../core/owner.js";

let db, demo = false, changed = () => {}, unsub = null;
let docs = {}, state = "idle"; // idle | loading | ready | failed
const pics = new Map(), loading = new Map(); // photo id + version → decoded picture, while the app is open
const PICS_MAX = 36;

export function initRecapData(o) { ({ db, demo = false, changed } = o); }
export const recapState = () => state;
export const byKind = (kind) => Object.fromEntries(Object.values(docs).filter((d) => d.kind === kind).map((d) => [d.key, d]));

export function startRecapData() {
  if (unsub || !selfId()) return;
  state = "loading";
  unsub = onSnapshot(query(collection(db, "recaps"), where("owner", "==", selfId())), (snap) => {
    docs = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()])); state = "ready"; changed();
  }, (e) => { console.error("Recap read failed", e); unsub = null; state = "failed"; changed(); });
}
export function stopRecapData() { unsub?.(); unsub = null; docs = {}; state = "idle"; pics.clear(); loading.clear(); }

const idOf = (key) => `${selfId()}_${key}`;
const photoId = (key, slot) => `${idOf(key)}_${slot}`;

// Adds a change to a batch. patch = { km: "12", "days.4": true, "ph.0": null, … }; only those fields are written, so a
// change made on another phone at the same time survives. null = cleared.
function put(batch, kind, key, patch, now) {
  const body = {}, fields = { owner: selfId(), kind, key, updated: now, ...(docs[idOf(key)]?.created ? {} : { created: now }), ...patch };
  for (const [path, v] of Object.entries(fields)) {
    const [a, b] = path.split(".");
    if (b == null) body[a] = v; else (body[a] ||= {})[b] = v;
  }
  batch.set(doc(db, "recaps", idOf(key)), body, { mergeFields: Object.keys(fields) });
}
export function saveFields(kind, key, patch) { const b = writeBatch(db); put(b, kind, key, patch, Date.now()); return b.commit(); }

/** Saves a prepared photo ({ bytes, img, w, h }) into a box, replacing what was there. */
export function savePhoto(kind, key, slot, p) {
  const at = Date.now(), id = photoId(key, slot), b = writeBatch(db);
  keep(`${id}@${at}`, p.img);
  if (!demo) b.set(doc(db, "recapPhotos", id), { owner: selfId(), recap: idOf(key), slot, data: toBytes(p.bytes), w: p.w, h: p.h, at }); // the demo's stays in memory
  put(b, kind, key, { [`ph.${slot}`]: { at, z: 1, x: 0.5, y: 0.4 }, ...(kind === "week" ? { [`rest.${slot}`]: null } : {}) }, at);
  return b.commit();
}
export function deletePhoto(kind, key, slot) {
  const b = writeBatch(db);
  if (!demo) b.delete(doc(db, "recapPhotos", photoId(key, slot)));
  put(b, kind, key, { [`ph.${slot}`]: null }, Date.now());
  return b.commit();
}
export const countAll = () => ({ recaps: Object.keys(docs).length, photos: Object.values(docs).reduce((n, d) => n + Object.values(d.ph || {}).filter(Boolean).length, 0) });
/** Deletes every recap this person has, with its stored photos. Also what a future "Delete my account" must call first. */
export async function deleteAllRecaps() {
  await Promise.all(Object.values(docs).map((d) => {
    const b = writeBatch(db);
    if (!demo) for (const [slot, p] of Object.entries(d.ph || {})) if (p) b.delete(doc(db, "recapPhotos", photoId(d.key, slot)));
    b.delete(doc(db, "recaps", idOf(d.key)));
    return b.commit();
  }));
  pics.clear();
}

function keep(k, img) { pics.delete(k); pics.set(k, img); if (pics.size > PICS_MAX) pics.delete(pics.keys().next().value); return img; }
const keyFor = (p) => `${photoId(p.from.key, p.from.slot)}@${p.at}`;
export const pictureNow = (p) => pics.get(keyFor(p));
/** The photo's picture: this phone's copy when it's the same version, else the database's. null = couldn't be loaded. */
export function picture(p) {
  const k = keyFor(p);
  if (pics.has(k)) return Promise.resolve(keep(k, pics.get(k)));
  if (demo) return Promise.resolve(null);
  if (!loading.has(k)) loading.set(k, fetchPicture(p, k).finally(() => loading.delete(k)));
  return loading.get(k);
}
async function fetchPicture(p, k) {
  const ref = doc(db, "recapPhotos", photoId(p.from.key, p.from.slot)), who = selfId();
  try {
    let snap = null;
    try { snap = await getDocFromCache(ref); } catch (_) { /* not on this phone yet */ }
    if (!snap?.exists() || snap.data().at !== p.at) snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const img = await createImageBitmap(new Blob([snap.data().data.toUint8Array()], { type: "image/jpeg" }));
    return who === selfId() ? keep(k, img) : null; // someone else signed in meanwhile
  } catch (e) { console.error("Recap photo failed", e); return null; }
}
