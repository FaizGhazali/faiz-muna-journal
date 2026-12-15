// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { unzip, zipText, zipEntries, isLocked, crc32, zipKeys, mixKey, keyByte, ZipError } from "../public/core/unzip.js";
import { CRYPTO, AES, PLAIN } from "./fixtures/zips.mjs";

const bytes = (b64) => new Uint8Array(Buffer.from(b64, "base64"));
const CSV = "Custom statement,,\nWhen,Amount (RM)\n\"01 Dec 2026, 07:00 AM\",-12.34\n\"02 Dec 2026, 08:00 AM\",-56.78\n";

async function fails(promise, code) {
  await assert.rejects(promise, (e) => e instanceof ZipError && e.code === code);
}

// ---------- zips made by a real tool (7-Zip) ----------

test("opens a ZipCrypto zip made by 7-Zip with the right password", async () => {
  const z = bytes(CRYPTO);
  assert.equal(isLocked(z), true);
  const files = await unzip(z, "secret123");
  assert.equal(files.length, 1);
  assert.equal(files[0].name, "sample.csv");
  assert.equal(zipText(files[0]), CSV); // byte-order mark dropped
});

test("a locked zip without a password asks for one; a wrong one says so", async () => {
  await fails(unzip(bytes(CRYPTO)), "password");
  await fails(unzip(bytes(CRYPTO), ""), "password");
  await fails(unzip(bytes(CRYPTO), "Secret123"), "wrong-password");
  for (const pw of ["secret", "secret1234", "123", "password", "x"]) await fails(unzip(bytes(CRYPTO), pw), "wrong-password");
});

test("a zip without a lock opens with or without a password", async () => {
  assert.equal(isLocked(bytes(PLAIN)), false);
  assert.equal(zipText((await unzip(bytes(PLAIN)))[0]), CSV);
  assert.equal(zipText((await unzip(bytes(PLAIN), "anything"))[0]), CSV);
});

test("an AES-locked zip is named as one the app can't open", async () => {
  assert.equal(isLocked(bytes(AES)), true);
  await fails(unzip(bytes(AES), "secret123"), "unsupported");
});

test("not a zip, or a damaged one, says so", async () => {
  await fails(unzip(new TextEncoder().encode("When,Amount\n1,2\n")), "not-zip");
  await fails(unzip(new Uint8Array(0)), "not-zip");
  const cut = bytes(PLAIN);
  cut[40] ^= 0xff; // a byte of the packed data
  await fails(unzip(cut), "corrupt");
});

test("takes an ArrayBuffer as well as bytes", async () => {
  const z = bytes(CRYPTO);
  const buf = z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength);
  assert.equal(zipText((await unzip(buf, "secret123"))[0]), CSV);
});

// ---------- zips built here: several files, folders, stored, data descriptor ----------

async function deflate(data) {
  const s = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

function encrypt(data, password, check) {
  const keys = zipKeys(password);
  const plain = new Uint8Array(12 + data.length);
  plain.set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, check]);
  plain.set(data, 12);
  return plain.map((b) => { const c = b ^ keyByte(keys); mixKey(keys, b); return c; });
}

// entries: [{ name, text?, password?, store?, descriptor? }]
async function makeZip(entries) {
  const enc = new TextEncoder(), parts = [], central = [];
  let at = 0;
  const TIME = 0x5a31;
  for (const e of entries) {
    const name = enc.encode(e.name), data = enc.encode(e.text ?? "");
    const crc = crc32(data);
    let body = e.store ? data : await deflate(data);
    let flags = 0;
    if (e.password) {
      flags |= 1;
      if (e.descriptor) flags |= 8;
      body = encrypt(body, e.password, e.descriptor ? TIME >>> 8 : crc >>> 24);
    }
    const method = e.store ? 0 : 8;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, flags, true);
    local.setUint16(8, method, true); local.setUint16(10, TIME, true);
    if (!e.descriptor) { local.setUint32(14, crc, true); local.setUint32(18, body.length, true); local.setUint32(22, data.length, true); }
    local.setUint16(26, name.length, true);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(6, 20, true); cen.setUint16(8, flags, true);
    cen.setUint16(10, method, true); cen.setUint16(12, TIME, true); cen.setUint32(16, crc, true);
    cen.setUint32(20, body.length, true); cen.setUint32(24, data.length, true); cen.setUint16(28, name.length, true);
    cen.setUint32(42, at, true);
    parts.push(new Uint8Array(local.buffer), name, body);
    at += 30 + name.length + body.length;
    if (e.descriptor) {
      const d = new DataView(new ArrayBuffer(16));
      d.setUint32(0, 0x08074b50, true); d.setUint32(4, crc, true); d.setUint32(8, body.length, true); d.setUint32(12, data.length, true);
      parts.push(new Uint8Array(d.buffer)); at += 16;
    }
    central.push(new Uint8Array(cen.buffer), name);
  }
  const cenSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, cenSize, true); end.setUint32(16, at, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

test("several files, in order, folders left out", async () => {
  const z = await makeZip([
    { name: "statements/" },
    { name: "statements/a.csv", text: "a,b\n1,2\n", password: "pw" },
    { name: "statements/b.csv", text: "x".repeat(5000), password: "pw" },
  ]);
  assert.deepEqual(zipEntries(z).map((e) => e.folder), [true, false, false]);
  const files = await unzip(z, "pw");
  assert.deepEqual(files.map((f) => f.name), ["statements/a.csv", "statements/b.csv"]);
  assert.equal(zipText(files[1]).length, 5000);
});

test("stored (not packed) files and the data-descriptor check byte both work", async () => {
  const z = await makeZip([
    { name: "stored.csv", text: "plain stored", password: "kunci", store: true },
    { name: "late.csv", text: "check byte from the time", password: "kunci", descriptor: true },
  ]);
  const files = await unzip(z, "kunci");
  assert.deepEqual(files.map(zipText), ["plain stored", "check byte from the time"]);
  await fails(unzip(z, "salah"), "wrong-password");
});

test("passwords with non-English letters are read as UTF-8", async () => {
  const z = await makeZip([{ name: "a.csv", text: "ok", password: "kâta-laluan" }]);
  assert.equal(zipText((await unzip(z, "kâta-laluan"))[0]), "ok");
});

test("an empty file inside a zip opens as empty", async () => {
  const z = await makeZip([{ name: "empty.csv", text: "", password: "pw" }]);
  assert.equal(zipText((await unzip(z, "pw"))[0]), "");
});

test("crc32 matches the standard check value", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});
