// Reads a FIT file (the activity file a COROS, Garmin or other watch exports) into its messages.
// Pure: no DOM, no network, no library. Tests: tests/fit.test.mjs.
//
// FIT is binary: a 12 or 14 byte header, then records. A definition record says how the data records of one
// "local type" are laid out (which message, which fields, their sizes and types, byte order); data records then
// follow that layout. Developer fields (a watch's own extras, e.g. COROS's) are described in the file itself by
// field_description messages, so they come back by name. Invalid values (all bits set, or 0 for the "z" types)
// are left out, never kept as numbers.
//
// decodeFit(bytes) → { messages: [{ num, f: { <field number>: value }, dev?: { <name>: value } }], ... }
// Values are raw (no scale applied): the profile scales are applied by the reader of each message (logic/fitrun.js).

export class FitError extends Error {}

// Base types: [size, reader name, invalid value]. The low 5 bits of the base-type byte pick the type.
const TYPES = {
  0: [1, "u8", 0xff], 1: [1, "s8", 0x7f], 2: [1, "u8", 0xff], 3: [2, "s16", 0x7fff], 4: [2, "u16", 0xffff],
  5: [4, "s32", 0x7fffffff], 6: [4, "u32", 0xffffffff], 7: [1, "str", null], 8: [4, "f32", null], 9: [8, "f64", null],
  10: [1, "u8", 0], 11: [2, "u16", 0], 12: [4, "u32", 0], 13: [1, "u8", 0xff],
  14: [8, "s64", null], 15: [8, "u64", null], 16: [8, "u64", null],
};

function readOne(dv, at, type, little) {
  switch (type) {
    case "u8": return dv.getUint8(at);
    case "s8": return dv.getInt8(at);
    case "u16": return dv.getUint16(at, little);
    case "s16": return dv.getInt16(at, little);
    case "u32": return dv.getUint32(at, little);
    case "s32": return dv.getInt32(at, little);
    case "f32": return dv.getFloat32(at, little);
    case "f64": return dv.getFloat64(at, little);
    case "u64": return Number(dv.getBigUint64(at, little));
    case "s64": return Number(dv.getBigInt64(at, little));
  }
  return undefined;
}

// One field's bytes → a value, an array of values (when the field holds several), or undefined when invalid.
function readField(dv, at, size, base, little) {
  const [one, type, bad] = TYPES[base & 0x1f] || [1, "u8", null];
  if (type === "str") {
    let s = "";
    for (let i = 0; i < size; i++) { const c = dv.getUint8(at + i); if (!c) break; s += String.fromCharCode(c); }
    try { s = decodeURIComponent(escape(s)); } catch (_) { /* not UTF-8: keep the bytes as read */ }
    return s || undefined;
  }
  const n = Math.floor(size / one);
  if (n < 1) return undefined;
  const vals = [];
  for (let i = 0; i < n; i++) {
    const v = readOne(dv, at + i * one, type, little);
    vals.push(v === bad || (type[0] === "f" && !Number.isFinite(v)) ? undefined : v);
  }
  if (n === 1) return vals[0];
  return vals.every((v) => v === undefined) ? undefined : vals;
}

// The CRC FIT uses (CRC-16, nibble table), so a damaged file is refused rather than read wrong.
const CRC = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
export function fitCrc(bytes, from = 0, to = bytes.length) {
  let crc = 0;
  for (let i = from; i < to; i++) {
    const b = bytes[i];
    let t = CRC[crc & 0xf]; crc = (crc >> 4) & 0x0fff; crc = crc ^ t ^ CRC[b & 0xf];
    t = CRC[crc & 0xf]; crc = (crc >> 4) & 0x0fff; crc = crc ^ t ^ CRC[(b >> 4) & 0xf];
  }
  return crc;
}

// bytes: Uint8Array or ArrayBuffer. Throws FitError("not-fit" | "damaged") when it can't be read.
export function decodeFit(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 14) throw new FitError("not-fit");
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const head = bytes[0];
  if ((head !== 12 && head !== 14) || String.fromCharCode(...bytes.subarray(8, 12)) !== ".FIT") throw new FitError("not-fit");
  const size = dv.getUint32(4, true), end = head + size;
  if (end + 2 > bytes.length) throw new FitError("damaged");
  if (dv.getUint16(end, true) !== fitCrc(bytes, 0, end)) throw new FitError("damaged");

  const defs = {}, devNames = {}, messages = [];
  let at = head, lastTime = 0;
  while (at < end) {
    const h = bytes[at++];
    if (!(h & 0x80) && h & 0x40) { // definition
      const little = bytes[at + 1] === 0, num = dv.getUint16(at + 2, little), nf = bytes[at + 4];
      at += 5;
      const fields = [];
      for (let i = 0; i < nf; i++, at += 3) fields.push({ id: bytes[at], size: bytes[at + 1], base: bytes[at + 2] });
      const dev = [];
      if (h & 0x20) {
        const nd = bytes[at++];
        for (let i = 0; i < nd; i++, at += 3) dev.push({ id: bytes[at], size: bytes[at + 1], index: bytes[at + 2] });
      }
      defs[h & 0x0f] = { little, num, fields, dev };
      continue;
    }
    // data: a normal header, or a compressed-timestamp one (local type in bits 5-6, 5-bit time offset)
    const compressed = !!(h & 0x80), def = defs[compressed ? (h >> 5) & 0x03 : h & 0x0f];
    if (!def) throw new FitError("damaged");
    const m = { num: def.num, f: {} };
    for (const fd of def.fields) {
      const v = readField(dv, at, fd.size, fd.base, def.little);
      if (v !== undefined) m.f[fd.id] = v;
      at += fd.size;
    }
    for (const dd of def.dev) {
      const d = devNames[`${dd.index}:${dd.id}`];
      const v = readField(dv, at, dd.size, d?.base ?? 13, def.little);
      if (v !== undefined) (m.dev ||= {})[d?.name || `dev${dd.index}_${dd.id}`] = d?.scale > 1 && typeof v === "number" ? v / d.scale : v;
      at += dd.size;
    }
    if (compressed) {
      const off = h & 0x1f;
      lastTime = (lastTime & ~0x1f) + off + ((off < (lastTime & 0x1f)) ? 0x20 : 0);
      m.f[253] = lastTime;
    } else if (m.f[253] != null) lastTime = m.f[253];
    // field_description: names a developer field for the records after it
    if (def.num === 206 && m.f[0] != null && m.f[1] != null) {
      devNames[`${m.f[0]}:${m.f[1]}`] = { base: m.f[2] ?? 13, name: String(m.f[3] || `dev${m.f[0]}_${m.f[1]}`).trim(), units: m.f[8], scale: m.f[6] };
    }
    messages.push(m);
  }
  return { messages };
}

// FIT times are seconds since 31 Dec 1989 00:00 UTC.
export const FIT_EPOCH = Date.UTC(1989, 11, 31) / 1000;
export const fitDate = (t) => new Date((t + FIT_EPOCH) * 1000);
