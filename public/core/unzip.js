// Opens a zip file on the device, including one locked with a password the classic way ("ZipCrypto",
// what Setel's statement zips use). No library: the zip layout is read here and the browser's own
// DecompressionStream inflates. Knows nothing about any journal. Tests: tests/unzip.test.mjs.
//
// unzip(bytes, password?) -> [{ name, data: Uint8Array }]   (folders left out)
// Fails with a ZipError whose `code` says what to tell the person:
//   "not-zip"        not a zip file (or a broken one)
//   "password"       it's locked and no password was given
//   "wrong-password" the password didn't open it
//   "unsupported"    locked with AES or packed in a way browsers can't unpack
//   "corrupt"        the file is damaged

export class ZipError extends Error {
  constructor(code, message) { super(message || code); this.name = "ZipError"; this.code = code; }
}

const SIG_END = 0x06054b50, SIG_CENTRAL = 0x02014b50, SIG_LOCAL = 0x04034b50;
const STORED = 0, DEFLATE = 8, AES = 99;
const FLAG_LOCKED = 1, FLAG_DESCRIPTOR = 8;
const HEADER = 12; // ZipCrypto's encryption header in front of each file's data

// ---------- CRC-32 (also drives ZipCrypto's keys) ----------

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

const crcStep = (crc, byte) => (CRC[(crc ^ byte) & 0xff] ^ (crc >>> 8)) >>> 0;

export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = crcStep(c, b);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------- ZipCrypto ----------

// The three keys every locked file starts from, mixed with the password.
export function zipKeys(password) {
  const keys = [0x12345678, 0x23456789, 0x34567890];
  for (const b of new TextEncoder().encode(password)) mixKey(keys, b);
  return keys;
}

export function mixKey(keys, byte) {
  keys[0] = crcStep(keys[0], byte);
  keys[1] = (keys[1] + (keys[0] & 0xff)) >>> 0;
  keys[1] = (Math.imul(keys[1], 134775813) + 1) >>> 0;
  keys[2] = crcStep(keys[2], keys[1] >>> 24);
}

export function keyByte(keys) {
  const t = (keys[2] | 2) & 0xffff;
  return (Math.imul(t, t ^ 1) >>> 8) & 0xff;
}

function decrypt(data, password) {
  const keys = zipKeys(password), out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const b = data[i] ^ keyByte(keys);
    mixKey(keys, b);
    out[i] = b;
  }
  return out;
}

// ---------- reading the layout ----------

function findEnd(view) {
  const last = view.byteLength - 22, first = Math.max(0, last - 0xffff);
  for (let i = last; i >= first; i--) if (view.getUint32(i, true) === SIG_END) return i;
  throw new ZipError("not-zip", "This isn't a zip file.");
}

// Every file listed in the zip's central directory, without unpacking anything.
export function zipEntries(bytes) {
  const u8 = asBytes(bytes);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 22) throw new ZipError("not-zip", "This isn't a zip file.");
  const end = findEnd(view);
  const count = view.getUint16(end + 10, true);
  let p = view.getUint32(end + 16, true);
  const names = new TextDecoder();
  const list = [];
  for (let i = 0; i < count; i++) {
    if (p + 46 > u8.length || view.getUint32(p, true) !== SIG_CENTRAL) throw new ZipError("corrupt", "This zip file is damaged.");
    const nameLen = view.getUint16(p + 28, true), extraLen = view.getUint16(p + 30, true), noteLen = view.getUint16(p + 32, true);
    list.push({
      name: names.decode(u8.subarray(p + 46, p + 46 + nameLen)),
      flags: view.getUint16(p + 8, true),
      method: view.getUint16(p + 10, true),
      time: view.getUint16(p + 12, true),
      crc: view.getUint32(p + 16, true),
      packed: view.getUint32(p + 20, true),
      size: view.getUint32(p + 24, true),
      at: view.getUint32(p + 42, true),
    });
    p += 46 + nameLen + extraLen + noteLen;
  }
  return list.map((e) => ({ ...e, locked: !!(e.flags & FLAG_LOCKED), folder: e.name.endsWith("/") }));
}

// True when any file in the zip needs a password.
export const isLocked = (bytes) => zipEntries(bytes).some((e) => e.locked && !e.folder);

// ---------- unpacking ----------

async function inflate(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function openEntry(u8, view, e, password) {
  if (e.method === AES) throw new ZipError("unsupported", "This zip uses a lock the app can't open (AES).");
  if (e.method !== STORED && e.method !== DEFLATE) throw new ZipError("unsupported", "This zip is packed in a way the app can't open.");
  if (view.getUint32(e.at, true) !== SIG_LOCAL) throw new ZipError("corrupt", "This zip file is damaged.");
  const start = e.at + 30 + view.getUint16(e.at + 26, true) + view.getUint16(e.at + 28, true);
  let data = u8.subarray(start, start + e.packed);
  if (data.length !== e.packed) throw new ZipError("corrupt", "This zip file is damaged.");

  if (e.locked) {
    if (!password) throw new ZipError("password", "This zip is locked.");
    const plain = decrypt(data, password);
    // The header's last byte must match the file's check byte, so most wrong passwords stop here.
    const check = e.flags & FLAG_DESCRIPTOR ? (e.time >>> 8) & 0xff : e.crc >>> 24;
    if (plain[HEADER - 1] !== check) throw wrong();
    data = plain.subarray(HEADER);
  }

  let out;
  try { out = e.method === DEFLATE ? await inflate(data) : data.slice(); }
  catch { throw e.locked ? wrong() : new ZipError("corrupt", "This zip file is damaged."); }
  // About 1 wrong password in 256 slips past the check byte; the CRC catches it.
  if (out.length !== e.size || crc32(out) !== e.crc) throw e.locked ? wrong() : new ZipError("corrupt", "This zip file is damaged.");
  return { name: e.name, data: out };
}

const wrong = () => new ZipError("wrong-password", "That password didn't open it.");

export async function unzip(bytes, password) {
  const u8 = asBytes(bytes);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const files = [];
  for (const e of zipEntries(u8)) if (!e.folder) files.push(await openEntry(u8, view, e, password));
  return files;
}

// A file's text (UTF-8, byte-order mark dropped).
export const zipText = (file) => new TextDecoder().decode(file.data).replace(/^﻿/, "");

function asBytes(b) {
  if (b instanceof Uint8Array) return b;
  if (b instanceof ArrayBuffer) return new Uint8Array(b);
  if (ArrayBuffer.isView(b)) return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  throw new ZipError("not-zip", "This isn't a zip file.");
}
