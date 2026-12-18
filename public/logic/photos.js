// Dearly photos in OneDrive (built 18 Dec 2026, the plan agreed 17 Dec). Pure: no DOM, no network.
//
// A photo's bytes live in the family's OneDrive app folder (Apps › Our Journal › Dearly/<year>/<YYYY-MM>/…). Its
// diaryPhotos/{id} doc keeps the same id and only the link: { entry, person, provider: "onedrive", item, path, size,
// w, h, blur, created, updated }, or while it waits on the writer's phone for OneDrive { …, pending: true }. Older
// photos still hold the JPEG as `data` until "Move my photos to OneDrive" swaps it for the link (same id, so the
// entry's photo order never changes). The entry keeps `coverPhoto` (the first photo's id) and `coverBlur` instead of
// the old inline `cover` thumbnail.
//
// The blur code: the picture averaged into a COLS × ROWS grid, each cell as 16-bit RGB565, base64url. 4 × 3 = 32
// characters, drawn soft and stretched until the real preview fades in.

export const PROVIDER = "onedrive";
export const COLS = 4, ROWS = 3;
export const BIG_PX = 1600;    // a photo's longest side in OneDrive
export const BIG_Q = 0.82;
export const THUMB_PX = 400;   // the preview kept on this phone for lists and the editor
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export const isOneDrive = (p) => p?.provider === PROVIDER && !!p.item;
export const isPending = (p) => p?.provider === PROVIDER && !p.item && !!p.pending;
export const isInline = (p) => typeof p?.data === "string" && /^data:image\//.test(p.data);
// Still to move: the writer's own photos whose JPEG is in the database.
export const toMove = (photos, person) => photos.filter((p) => p.person === person && isInline(p) && !isOneDrive(p));

// Where a photo goes inside the app folder: by the entry's day, named so a person browsing OneDrive can tell.
export function photoPath(date, id) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date || "") ? date : "undated";
  const folder = d === "undated" ? "Dearly/Undated" : `Dearly/${d.slice(0, 4)}/${d.slice(0, 7)}`;
  return `${folder}/${d} ${String(id).replace(/[^\w-]/g, "")}.jpg`;
}

// The link that replaces the JPEG once OneDrive has it (and the doc's other fields are kept).
export function linkDoc(p, item, blur, now) {
  const { data: _data, pending: _pending, ...rest } = p;
  delete rest.id;
  return { ...rest, provider: PROVIDER, item: item.id, path: item.path, size: item.size, ...(blur ? { blur } : {}), updated: now };
}

// ---------- blur code ----------
// rgba: Uint8ClampedArray-like of w × h pixels → 32 characters.
export function blurEncode(rgba, w, h) {
  if (!(w > 0 && h > 0) || rgba.length < w * h * 4) return null;
  let bits = "";
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x0 = Math.floor((c * w) / COLS), x1 = Math.max(x0 + 1, Math.floor(((c + 1) * w) / COLS));
    const y0 = Math.floor((r * h) / ROWS), y1 = Math.max(y0 + 1, Math.floor(((r + 1) * h) / ROWS));
    let R = 0, G = 0, B = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; R += rgba[i]; G += rgba[i + 1]; B += rgba[i + 2]; n++; }
    const v = ((Math.round(R / n) >> 3) << 11) | ((Math.round(G / n) >> 2) << 5) | (Math.round(B / n) >> 3);
    bits += v.toString(2).padStart(16, "0");
  }
  let out = "";
  for (let i = 0; i < bits.length; i += 6) out += B64[parseInt(bits.slice(i, i + 6).padEnd(6, "0"), 2)];
  return out;
}
// 32 characters → COLS × ROWS colours [[r, g, b], …] row by row, or null for anything else.
export function blurDecode(code) {
  if (typeof code !== "string" || code.length !== Math.ceil((COLS * ROWS * 16) / 6) || /[^\w-]/.test(code)) return null;
  const bits = [...code].map((ch) => B64.indexOf(ch).toString(2).padStart(6, "0")).join("");
  const out = [];
  for (let i = 0; i < COLS * ROWS; i++) {
    const v = parseInt(bits.slice(i * 16, i * 16 + 16), 2);
    const r = (v >> 11) & 31, g = (v >> 5) & 63, b = v & 31;
    out.push([Math.round((r * 255) / 31), Math.round((g * 255) / 63), Math.round((b * 255) / 31)]);
  }
  return out;
}

// What a photo can show on this phone: "cached" beats everything; otherwise OneDrive needs connecting, the photo is
// still waiting on its writer's phone, or it's an old inline one.
export function photoState(p, { cached, connected, available }) {
  if (cached) return "cached";
  if (isInline(p)) return "inline";
  if (isPending(p)) return "pending";
  if (!isOneDrive(p)) return "missing";
  if (!available) return "unavailable";
  return connected ? "fetch" : "connect";
}

// Permanent delete: which OneDrive items to remove with these photo docs (the rest are only database copies).
export const itemsOf = (photos) => photos.filter(isOneDrive).map((p) => p.item);
