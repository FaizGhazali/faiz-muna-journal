// Documents: names and folders, and the real store on a pretend OneDrive, cut off before and after every call. Made-up data.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeOneDrive } from "./fixtures/fake-onedrive.mjs";
import { fileName, readName, retitled, numbered, folderChoices, readFolder, refOf, STARTERS } from "../public/logic/documents.js";
import { waiting, expired } from "../public/logic/scanin.js";

globalThis.sessionStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.document ??= { getElementById: () => null, querySelectorAll: () => [], addEventListener() {} };
globalThis.location ??= { hash: "", hostname: "test", search: "" };
const { createDrive } = await import("../public/features/ledger/evidence/graphdrive.js");
const { createDocStore } = await import("../public/features/documents/docstore.js");

const AT = new Date(2026, 11, 31, 13, 4).getTime();

test("names: the day, a title and the document's own reference; retitling keeps the rest", () => {
  const f = fileName({ id: "mjz3k2abc123", at: AT, name: "", type: "image/jpeg" });
  assert.equal(f, "2026-12-31 Scan ABC123.jpg");
  assert.deepEqual(readName(f), { date: "2026-12-31", title: "Scan", ref: "ABC123", ext: "jpg" });
  assert.equal(retitled(f, " Clinic / letter "), "2026-12-31 Clinic letter ABC123.jpg");
  assert.equal(retitled(f, "  "), f);
  assert.equal(readName(numbered(f, 2)).ref, "ABC123");
  assert.equal(fileName({ id: "x-1", at: AT, name: "Offer Letter.PDF", type: "application/pdf" }), "2026-12-31 Offer Letter 0000X1.pdf");
  assert.deepEqual(readName("notes.txt"), { date: "", title: "notes", ref: "", ext: "txt" }, "put there by hand");
  assert.equal(retitled("notes.txt", "plans"), "plans.txt");
  assert.equal(refOf("a"), "00000A");
});

test("folders: your own first, starters once, a typed name never makes a near copy", () => {
  assert.deepEqual(folderChoices(["medical", "Aqil", "To sort"]).slice(0, 3), ["Aqil", "medical", "Receipts"]);
  assert.equal(folderChoices([]).length, STARTERS.length);
  assert.equal(readFolder("MEDICAL", ["Medical"]).name, "Medical");
  assert.equal(readFolder("a/b").name, "a b");
  assert.ok(readFolder(" ").error && readFolder("to sort").error);
});

test("with Documents on, a waiting scan never runs out", () => {
  const old = [{ id: "a", at: AT - 60 * 86400000 }];
  assert.equal(waiting(old, "p1", AT, Infinity).length, 1);
  assert.equal(expired(old, AT, Infinity).length, 0);
  assert.equal(expired(old, AT).length, 1);
});

// The phone's queue and settings, kept while the app restarts.
function phone() {
  const jobs = new Map(); let saved = null;
  return { jobs, prefs: { get: () => saved, save: async (x) => { saved = x; } },
    queue: { hold: async (k, data, files) => { jobs.set(k, { data, files }); return true; }, job: async (k) => jobs.get(k) ?? null, drop: async (k) => { jobs.delete(k); }, jobs: async () => [...jobs].map(([key, j]) => ({ key, data: j.data })) } };
}
const open = (od, ph, { me = "p1", person = "Amir", call = od.call } = {}) => createDocStore({ drive: { ...createDrive(call), remove: async (id) => od.drop(id) }, queue: ph.queue, prefs: ph.prefs, me: () => me, person: () => person, now: () => AT });
const pic = (t = "picture") => new File([t], "", { type: "image/jpeg" });
const sendAll = async (s, ph) => { for (const k of [...ph.jobs.keys()]) { await s.send(k); ph.jobs.delete(k); } };

test("three scans are kept, go up, and are listed; keeping one twice is still one", async () => {
  const od = fakeOneDrive(), ph = phone(), s = open(od, ph);
  const ids = ["mjz3k2aaa111", "mjz3k2bbb222", "mjz3k2ccc333"], files = ids.map((x) => pic(x));
  assert.equal((await s.keep(files, { ids, ats: [AT, AT, AT] })).kept, 3);
  await s.keep([files[0]], { ids: [ids[0]], ats: [AT] });
  assert.equal((await s.onPhone()).length, 3);
  await sendAll(s, ph);
  assert.deepEqual((await s.inFolder("To sort")).map((d) => d.ref).sort(), ["AAA111", "BBB222", "CCC333"]);
  assert.ok(od.files().every((f) => f.startsWith("Documents/Amir/To sort/2026-12-31 Scan ")));
});

test("sorting moves the same file; nothing is copied, and the new folder shows", async () => {
  const od = fakeOneDrive(), ph = phone(), s = open(od, ph);
  await s.keep([pic()], { ids: ["idaaaa11"] }); await sendAll(s, ph);
  const [d] = await s.inFolder("To sort"), now = await s.sort(d, { folder: "Medical", title: "Clinic letter" });
  assert.equal(now.id, d.id);
  assert.deepEqual(od.files(), ["Documents/Amir/Medical/2026-12-31 Clinic letter AAAA11.jpg"]);
  assert.deepEqual(await s.folders(), ["Medical"]);
  od.seed("Documents/Amir/House/2026-12-31 Clinic letter AAAA11.jpg", "another");
  assert.match((await s.sort(now, { folder: "House", title: "Clinic letter" })).file, / \(2\)\.jpg$/, "never over another file");
});

test("sorted while still on the phone, or while it's going up: it ends in the right folder", async () => {
  const od = fakeOneDrive(), ph = phone(), s = open(od, ph);
  await s.keep([pic("a"), pic("b")], { ids: ["idaaaa11", "idbbbb22"] });
  const [a, b] = await s.onPhone();
  await s.sort(a, { folder: "Work", title: "Offer" });
  await s.send("idaaaa11"); ph.jobs.delete("idaaaa11");
  let once = false;
  const slow = open(od, ph, { call: async (p, i) => { const r = await od.call(p, i); if (i?.method === "PUT" && !once) { once = true; await s.sort(b, { folder: "Car", title: "Road tax" }); } return r; } });
  await slow.send("idbbbb22"); ph.jobs.delete("idbbbb22");
  assert.deepEqual(od.files(), ["Documents/Amir/Car/2026-12-31 Road tax BBBB22.jpg", "Documents/Amir/Work/2026-12-31 Offer AAAA11.jpg"]);
});

test("a page drawn before the upload finished still sorts the right file", async () => {
  const od = fakeOneDrive(), ph = phone(), s = open(od, ph);
  await s.keep([pic()], { ids: ["idaaaa11"] });
  const [drawn] = await s.onPhone(); await sendAll(s, ph);
  await s.sort(drawn, { folder: "Medical", title: "Letter" });
  assert.equal(od.files().length, 1); assert.match(od.files()[0], /Medical\/.*Letter/);
});

test("deleted while going up: it doesn't stay in OneDrive; deleted before: never sent", async () => {
  const od = fakeOneDrive(), ph = phone(), s = open(od, ph);
  await s.keep([pic()], { ids: ["idaaaa11"] });
  const cut = open(od, ph, { call: async (p, i) => { const r = await od.call(p, i); if (i?.method === "PUT") ph.jobs.delete("idaaaa11"); return r; } });
  await cut.send("idaaaa11");
  assert.deepEqual(od.files(), []);
  await assert.rejects(s.send("idaaaa11"), (e) => e.gone === true);
});

test("cut off before or after any call, sending and sorting end with exactly one file", async () => {
  for (const after of [false, true]) for (let at = 0; at < 14; at++) {
    const od = fakeOneDrive(), ph = phone(); let n = 0;
    const call = async (p, i) => { const k = n++; if (k === at && !after) throw new Error("cut"); const r = await od.call(p, i); if (k === at) throw new Error("answer lost"); return r; };
    const s = open(od, ph, { call }), retry = async (fn) => { for (let i = 0; i < 3; i++) try { return await fn(); } catch (e) { if (i === 2) throw e; } };
    await s.keep([pic()], { ids: ["idaaaa11"] });
    await retry(() => s.send("idaaaa11")); ph.jobs.clear();
    const [d] = await retry(() => s.inFolder("To sort"));
    await retry(() => s.sort(d, { folder: "Medical", title: "Letter" }));
    assert.deepEqual(od.files(), ["Documents/Amir/Medical/2026-12-31 Letter AAAA11.jpg"], `call ${at} ${after ? "after" : "before"}`);
  }
});

test("a different OneDrive is refused until chosen; a new profile name keeps the folder; the other person's files wait", async () => {
  const a = fakeOneDrive({ driveId: "A" }), b = fakeOneDrive({ driveId: "B" }), ph = phone(), s = open(a, ph);
  await s.keep([pic()], { ids: ["idaaaa11"] }); await sendAll(s, ph);
  assert.equal((await open(a, ph, { person: "Amir Hakim" }).inFolder("To sort")).length, 1);
  const other = open(b, ph);
  await other.keep([pic()], { ids: ["idbbbb22"] });
  await assert.rejects(other.send("idbbbb22"), (e) => e.wrongDrive === true);
  assert.equal(ph.jobs.size, 1); assert.deepEqual(b.files(), []);
  await assert.rejects(open(a, ph, { me: "p2", person: "Lina" }).send("idbbbb22"), (e) => e.early === true);
  await other.useThisDrive(); await other.send("idbbbb22");
  assert.equal(b.files().length, 1);
});

test("the file comes back whole, named and typed, for Income Tax or Stocky", async () => {
  const od = fakeOneDrive(), ph = phone(), s = open(od, ph);
  await s.keep([pic("hello")], { ids: ["idaaaa11"] }); await sendAll(s, ph);
  const f = await s.blob((await s.inFolder("To sort"))[0]);
  assert.equal(await f.text(), "hello"); assert.equal(f.type, "image/jpeg"); assert.match(f.name, /AAAA11\.jpg$/);
});

test("empty and huge files are refused with a reason; a full phone says so", async () => {
  const ph = phone(), s = open(fakeOneDrive(), ph);
  const r = await s.keep([new File([], "blank.pdf"), { name: "film.mov", size: 101 * 1024 * 1024 }]);
  assert.equal(r.kept, 0); assert.equal(r.refused.length, 2);
  ph.queue.hold = async () => false;
  assert.match((await s.keep([pic()])).refused[0], /storage/);
});
