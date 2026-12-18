// Dearly's photo loading and permanent deletes (diary/{id}, diaryPhotos/{id}; the photos themselves: photos.js).
import { doc, deleteDoc, getDocs, query, where } from "../../core/fs.js";
import { expired } from "../../logic/diary.js";
import { isInline, isOneDrive, isPending, itemsOf } from "../../logic/photos.js";
import { dropItems } from "./photos.js";
import { S } from "./state.js";

export const photoCache = new Map(); // entry id -> its photos, so going back and forth doesn't reload them

export async function loadPhotos(e) {
  if (photoCache.has(e.id)) return photoCache.get(e.id);
  try {
    const snap = await getDocs(query(S.photosCol, where("entry", "==", e.id)));
    const order = e.photos || [];
    const out = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => isInline(p) || isOneDrive(p) || isPending(p)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    if (!out.some(isPending)) photoCache.set(e.id, out); // one still on its way is asked for again next time
    return out;
  } catch (_) { return []; }
}

// Deletes the entry, its photo docs and their OneDrive files (now, or from this phone once OneDrive is connected).
export async function removeForever(e) {
  const snap = await getDocs(query(S.photosCol, where("entry", "==", e.id))).catch(() => null);
  const items = snap ? itemsOf(snap.docs.map((d) => d.data())) : [];
  await S.commit(() => Promise.all([deleteDoc(doc(S.diaryCol, e.id)), ...(snap ? snap.docs.map((d) => deleteDoc(doc(S.photosCol, d.id))) : [])]));
  photoCache.delete(e.id);
  if (items.length) await dropItems(items);
}

// Entries kept in Recently deleted for longer than the keep period go for good, photos too.
let purging = false;
export async function purge() {
  if (purging) return;
  const old = S.list.filter((e) => expired(e, Date.now()));
  if (!old.length) return;
  purging = true;
  try { for (const e of old) await removeForever(e); } finally { purging = false; }
}
