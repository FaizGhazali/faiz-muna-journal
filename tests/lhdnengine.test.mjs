// LHDN evidence: the real engine, store and OneDrive addresses against a pretend OneDrive and the in-memory database, broken
// at every step (before a call, and after it when only the answer is lost), then tried again as a restarted app would.
// Made-up data only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as nodeModule from "node:module";
import { fakeOneDrive } from "./fixtures/fake-onedrive.mjs";
import { claimOfCase, claimOfRecord } from "../public/logic/lhdn/evidence.js";
import { personFolders } from "../public/logic/lhdn/folders.js";
import { buildIndexes, INDEX_FILES } from "../public/logic/lhdn/indexes.js";
import { csvRows } from "../public/core/csv.js";

const skip = typeof nodeModule.registerHooks !== "function";
let M;
if (!skip) {
  globalThis.sessionStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  const el = () => new Proxy({ style: {}, dataset: {} }, { get: (o, k) => (k in o ? o[k] : () => null) });
  globalThis.document ??= { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, documentElement: el(), head: el(), body: el(), createElement: el, createElementNS: el };
  globalThis.addEventListener ??= () => {}; globalThis.location ??= { hash: "", hostname: "test", search: "" };
  const names = ["collection", "doc", "setDoc", "updateDoc", "deleteDoc", "getDoc", "getDocs", "onSnapshot", "writeBatch", "query", "where", "arrayUnion", "arrayRemove", "increment", "runTransaction"];
  const stub = "data:text/javascript," + encodeURIComponent(names.map((n) => `export const ${n} = () => {};`).join(""));
  nodeModule.registerHooks({ resolve: (s, c, next) => (s.startsWith("https://www.gstatic.com/") ? { url: stub, shortCircuit: true } : next(s, c)) });
  const fs = await import("../public/core/fs.js"); fs.useMemory();
  M = { fs, mem: await import("../public/core/memdb.js"), ...(await import("../public/features/ledger/evidence/engine.js")), ...(await import("../public/features/ledger/evidence/store.js")), ...(await import("../public/features/ledger/evidence/graphdrive.js")) };
}
const quiet = console.warn; test.before(() => { console.warn = () => {}; }); test.after(() => { console.warn = quiet; });

const T0 = Date.now(), people = [{ id: "p1", name: "Amir" }, { id: "p2", name: "Lina" }];
const kase = (o = {}) => ({ schemaVersion: 1, owner: "p1", year: "2026", merchant: "Machines", date: "2026-03-15", datePrecision: "day", paidSen: 399900, refundSen: 0, claimSen: 250000, category: "Lifestyle", disposition: "linked", payment: "t1", paymentSen: 399900,
  reviewed: true, reviewedRev: 3, rev: 3, docs: [], group: null, legacyRef: null, history: [], created: 1, updated: 1, ...o });
const TXNS = { t1: { date: "2026-03-15", merchant: "Machines", amountSen: 399900, type: "purchase", spentBy: "p2", docs: [{ id: "shop-1", name: "till.jpg", folder: "Ledger/2026/2026-03/Receipts", path: "x" }] }, t2: { date: "2026-05-20", merchant: "Klinik", amountSen: 28000, type: "purchase", spentBy: "p1" } };
let live = [];
async function clear() { live.forEach((w) => w.store.stop()); live = []; for (const c of ["taxCases", "ledgerIncome", "ledgerTxns", "taxEvidence", "taxStore"]) for (const d of (await M.fs.getDocs(M.fs.collection({}, c))).docs) await M.fs.deleteDoc(M.fs.doc({}, c, d.id)); }
const all = async (c) => Object.fromEntries((await M.fs.getDocs(M.fs.collection({}, c))).docs.map((d) => [d.id, d.data()]));
const put = (c, id, d) => M.fs.setDoc(M.fs.doc({}, c, id), d);
const edit = (c, id, d) => M.fs.updateDoc(M.fs.doc({}, c, id), d);
const tick = () => new Promise((r) => setTimeout(r, 4));

/** The app, just opened: a new store and engine over whatever the database and OneDrive hold. bomb = { at, after }:
 *  the call with that number breaks (OneDrive's and the database's counted together). */
async function app(od, { me = "p1", at = T0, bomb = null } = {}) {
  let n = 0, ids = 0; const w = { clock: at };
  const guard = (fn) => async (...a) => {
    const k = n++; if (bomb?.at === k && !bomb.after) throw Object.assign(new Error("power cut"), { cut: true });
    const r = await fn(...a); if (bomb?.at === k) throw Object.assign(new Error("answer lost"), { cut: true }); return r;
  };
  let cases = [], rows = [];
  const watch = (c, take) => M.fs.onSnapshot(M.fs.collection({}, c), (s) => take(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
  const offs = [watch("taxCases", (x) => { cases = x; }), watch("ledgerIncome", (x) => { rows = x; })];
  const txn = (id) => (TXNS[id] ? { id, ...TXNS[id] } : null);
  const claimOf = (col, id, d) => (col === "taxCases" ? claimOfCase({ id, ...d }, txn(d.payment)) : claimOfRecord({ id, ...d }));
  const claims = () => [...cases.map((c) => claimOf("taxCases", c.id, c)), ...rows.map((r) => claimOf("ledgerIncome", r.id, r))].filter((c) => c.owner === me);
  const real = M.createStore({ db: () => ({}), me: () => me, claims, claimOf });
  real.start(); await tick();
  const store = { ...real, stop: () => { real.stop(); offs.forEach((f) => f()); } };
  for (const k of ["record", "create", "patch", "claim", "link", "relink", "settings", "claimDrive", "setDrive", "index", "leaseIndex", "saveIndexFile", "releaseIndex", "migration", "migrationStep"]) store[k] = guard(real[k]);
  const engine = M.createEngine({ drive: M.createDrive(guard(od.call)), store, me: () => me, folders: () => personFolders(people), now: () => w.clock, newId: () => `op${ids++}-${Math.random()}` });
  Object.assign(w, { store, engine, claims, calls: () => n });
  live.push(w); return w;
}
const pic = (text, type = "image/jpeg") => new Blob([text], { type });
const job = async (id, blob, o = {}) => ({ id, key: "taxCases/c1", owner: "p1", year: "2026", name: "IMG_1.jpg", type: blob.type, ext: "jpg", size: blob.size, sha256: await M.sha256(blob), docType: "Receipt", heldAt: T0, ...o });
/** Sends the way the phone's queue does: progress saved on the job, tried again until it's through. */
async function sendTill(od, j, blob, bombs = []) {
  let kept = { ...j };
  for (let i = 0; i < 6; i++) {
    const w = await app(od, { bomb: bombs[i] ?? null });
    try { const r = await w.engine.send(kept, blob, async (p) => { kept = { ...kept, ...p }; }); return { ...r, tries: i + 1, w, job: kept }; }
    catch (e) { if (!e.cut && !bombs[i]) throw e; }
    finally { w.store.stop(); }
  }
  throw new Error("never got through");
}
const F = "Ledger/LHDN/YA2026/Amir";
const ALLOWED = [...(await readFile(new URL("../firestore.rules", import.meta.url), "utf8")).match(/function paper\(d\) \{[\s\S]*?hasOnly\(\[([\s\S]*?)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
const T = (name, fn) => test(name, { skip }, async () => { await clear(); for (const [id, t] of Object.entries(TXNS)) await put("ledgerTxns", id, t); await fn(); assert.deepEqual(await all("ledgerTxns"), TXNS, "spending is exactly as it was");
  for (const r of Object.values(await all("taxEvidence"))) { assert.deepEqual(Object.keys(r).filter((k) => !ALLOWED.includes(k)), [], "firestore.rules allows every field saved"); assert.ok(r.history.length <= 60); } });

T("an upload: right place and name, original bytes, one record, one link, nothing empty", async () => {
  await put("taxCases", "c1", kase()); const od = fakeOneDrive(), b = pic("the original bytes");
  const { evidence: e } = await sendTill(od, await job("ev1", b), b);
  assert.equal(od.files().length, 1); assert.match(od.files()[0], new RegExp(`^${F}/02 - Lifestyle/2026-03-15_Machines_RM3999\\.00_Receipt_${e.ref}\\.jpg$`));
  assert.equal(od.text(od.files()[0]), "the original bytes");
  assert.deepEqual(od.folders(), ["Ledger", "Ledger/LHDN", "Ledger/LHDN/YA2026", F, `${F}/02 - Lifestyle`]);
  const r = (await all("taxEvidence")).ev1, c = (await all("taxCases")).c1;
  for (const k of ["ref", "keys", "txn", "claimant", "payer", "year", "category", "docType", "originalName", "name", "driveId", "itemId", "folder", "size", "sha256", "upload", "check", "created", "updated", "history"]) assert.ok(k in r, k);
  assert.deepEqual([r.claimant, r.payer, r.txn, r.originalName, r.check, r.upload], ["p1", "p2", "t1", "IMG_1.jpg", "verified", "saved"]);
  assert.deepEqual([c.docs.length, c.docs[0].id, c.docs[0].ev], [1, r.itemId, "ev1"]);
  assert.deepEqual([c.rev, c.reviewed], [3, true], "adding a file is not a change to the claim's figures");
});
T("a big file goes up in pieces, whole", async () => {
  await put("taxCases", "c1", kase()); const od = fakeOneDrive(), b = pic("x".repeat(5 * 1024 * 1024), "application/pdf");
  await sendTill(od, await job("ev1", b, { ext: "pdf" }), b); assert.equal(od.files().length, 1); assert.equal(od.byPath(od.files()[0]).bytes.length, b.size);
});
T("several papers on one claim share the reference; the same kind gets _2; none replaces another", async () => {
  await put("taxCases", "c1", kase()); const od = fakeOneDrive();
  for (const [i, t] of ["Receipt", "Receipt", "Invoice"].entries()) { const b = pic(`paper ${i}`); await sendTill(od, await job(`ev${i}`, b, { docType: t }), b); }
  const names = od.files().map((f) => f.split("/").pop());
  assert.equal(new Set(names.map((n) => n.match(/_([0-9A-F]{6})/)[1])).size, 1);
  assert.deepEqual([names.length, names.filter((n) => /_2\.jpg$/.test(n)).length], [3, 1]);
  assert.deepEqual(od.files().map((f) => od.text(f)).sort(), ["paper 0", "paper 1", "paper 2"]);
});
T("the same file picked twice is one file and one link", async () => {
  await put("taxCases", "c1", kase()); await put("taxCases", "c2", kase({ merchant: "Other shop" })); const od = fakeOneDrive(), b = pic("same");
  await sendTill(od, await job("ev1", b), b);
  assert.equal((await sendTill(od, await job("ev2", b), b)).reused, true);
  assert.equal((await sendTill(od, await job("ev3", b, { key: "taxCases/c2" }), b)).reused, true, "and on another claim it's the same file");
  const c = await all("taxCases");
  assert.deepEqual([od.files().length, Object.keys(await all("taxEvidence")).length, c.c1.docs.length, c.c2.docs[0].id], [1, 1, 1, c.c1.docs[0].id]);
});
for (const hashes of [true, false]) T(`an upload cut at any step, before or after, ends as one file${hashes ? "" : " (OneDrive gives no fingerprints)"}`, async () => {
  const b = pic("cut me"), clean = async () => { await clear(); for (const [id, t] of Object.entries(TXNS)) await put("ledgerTxns", id, t); await put("taxCases", "c1", kase()); };
  await clean(); const steps = (await sendTill(fakeOneDrive({ hashes }), await job("ev1", b), b)).w.calls();
  assert.ok(steps > 6);
  for (let at = 0; at < steps; at++) for (const after of [false, true]) {
    await clean(); const od = fakeOneDrive({ hashes });
    await sendTill(od, await job("ev1", b), b, [{ at, after }, { at: at + 1, after }]);
    const c = (await all("taxCases")).c1, e = await all("taxEvidence"), where = `step ${at} ${after ? "after" : "before"}`;
    assert.deepEqual([od.files().length, Object.keys(e).length, c.docs.length], [1, 1, 1], where);
    assert.equal(c.docs[0].id, e.ev1.itemId, where); assert.equal(od.text(od.files()[0]), "cut me", where);
  }
});
T("a stranger's file with the same name is never written over", async () => {
  await put("taxCases", "c1", kase()); const od = fakeOneDrive(), b = pic("mine");
  const { evidence } = await sendTill(fakeOneDrive({ driveId: "D1" }), await job("ev0", b), b); await clear(); for (const [id, t] of Object.entries(TXNS)) await put("ledgerTxns", id, t); await put("taxCases", "c1", kase());
  od.seed(`${evidence.folder}/${evidence.name}`, "not mine, same name");
  await sendTill(od, await job("ev1", b), b);
  assert.deepEqual(od.files().map((f) => od.text(f)).sort(), ["mine", "not mine, same name"]);
});
T("wrong OneDrive, expired sign-in, no signal, someone else's phone: nothing goes up, nothing is lost", async () => {
  await put("taxCases", "c1", kase()); const od = fakeOneDrive(), b = pic("one"), b2 = pic("two");
  await sendTill(od, await job("ev1", b), b);
  const other = fakeOneDrive({ driveId: "D2" }), w = await app(other), j = await job("ev2", b2);
  await assert.rejects(w.engine.send(j, b2), (e) => e.wrongDrive); assert.equal(other.files().length, 0);
  await assert.rejects(w.engine.settle().then(() => w.engine.audit()), (e) => e.wrongDrive);
  od.fail(/PUT/, { status: 401, connect: true }); await assert.rejects((await app(od)).engine.send(j, b2), (e) => e.connect);
  od.fail(/PUT/, { offline: true }); await assert.rejects((await app(od)).engine.send(j, b2), (e) => e.offline);
  await assert.rejects((await app(od, { me: "p2" })).engine.send(j, b2), (e) => e.otherPerson);
  await sendTill(od, j, b2); assert.equal(od.files().length, 2);
  await w.engine.useThisDrive(); await sendTill(other, await job("ev3", pic("three")), pic("three")); assert.equal(other.files().length, 1); assert.equal(od.files().length, 2, "the earlier OneDrive isn't touched");
});
T("the first connection isn't trusted when earlier tax files aren't there", async () => {
  await put("taxCases", "c1", kase({ docs: [{ id: "elsewhere", name: "old.jpg", folder: "x" }] })); const b = pic("n"), w = await app(fakeOneDrive());
  await assert.rejects(w.engine.send(await job("ev1", b), b), (e) => e.wrongDrive);
});
T("its record gone: waits a week, then the paper is kept in Pending Review or Unassigned", async () => {
  const od = fakeOneDrive(), b = pic("orphan"), j = await job("ev1", b), w = await app(od);
  await assert.rejects(w.engine.send(j, b), (e) => e.early);
  w.clock = T0 + 8 * 864e5; await w.engine.send(j, b);
  const b2 = pic("orphan 2"); await w.engine.send(await job("ev2", b2, { year: "" }), b2);
  assert.match(od.files()[0], /^Ledger\/LHDN\/Unassigned\/Amir\/Undated_UnknownIssuer_AmountUnknown_Receipt_/); assert.match(od.files()[1], /^Ledger\/LHDN\/YA2026\/Amir\/99 - Pending Review\//);
});

async function filed(od, o = {}) { await put("taxCases", "c1", kase(o)); const b = pic("paper"); return (await sendTill(od, await job("ev1", b), b)).evidence; }
T("corrections move the same file: category, year, shop, date, amount, type; review and spending stay", async () => {
  const od = fakeOneDrive(), e = await filed(od, { category: "Not sure yet" }), puts = od.log.filter((l) => l.startsWith("PUT")).length;
  assert.match(od.files()[0], /99 - Pending Review/);
  for (const [patch, want] of [[{ category: "Medical expenses" }, `${F}/03 - Medical/2026-03-15_Machines`], [{ year: "2025" }, "Ledger/LHDN/YA2025/Amir/03 - Medical/"], [{ merchant: "Klinik Sentosa" }, "_KlinikSentosa_"], [{ date: "2026-04-01" }, "/2026-04-01_"], [{ paidSen: 28000 }, "_RM280.00_"]]) {
    await edit("taxCases", "c1", patch); const w = await app(od); assert.deepEqual(await w.engine.settle(), { moved: 1, failed: 0, missing: 0 });
    assert.deepEqual(await w.engine.settle(), { moved: 0, failed: 0, missing: 0 }, "nothing left to do"); assert.equal(od.files().length, 1); assert.ok(od.files()[0].includes(want), od.files()[0]);
  }
  const w = await app(od); await w.engine.setDocType("ev1", "Invoice"); await w.engine.settle(); assert.match(od.files()[0], /_Invoice_/);
  const r = (await all("taxEvidence")).ev1, c = (await all("taxCases")).c1;
  assert.deepEqual([r.itemId, r.ref, c.docs[0].id, `${c.docs[0].folder}/${c.docs[0].name}`], [e.itemId, e.ref, e.itemId, od.files()[0]]);
  assert.deepEqual([c.rev, c.reviewed, od.log.filter((l) => l.startsWith("PUT")).length], [3, true, puts], "moved, never sent again");
  assert.ok(r.history.some((h) => h.from?.includes("99 - Pending Review") && h.to.includes("03 - Medical")));
});
T("a move cut at any step is finished, once", async () => {
  const setup = async () => { await clear(); for (const [id, t] of Object.entries(TXNS)) await put("ledgerTxns", id, t); const od = fakeOneDrive(); await filed(od); await edit("taxCases", "c1", { category: "Sports", merchant: "Kedai Sukan" }); return od; };
  let od = await setup(); const w = await app(od); await w.engine.settle(); const steps = w.calls(); assert.ok(steps > 5);
  for (let at = 0; at < steps; at++) for (const after of [false, true]) {
    od = await setup(); const a = await app(od, { bomb: { at, after } }); await a.engine.settle().catch(() => {}); a.store.stop();
    await (await app(od)).engine.settle(); const r = (await all("taxEvidence")).ev1, where = `step ${at} ${after}`;
    assert.equal(od.files().length, 1, where); assert.match(od.files()[0], /06 - Sports\/2026-03-15_KedaiSukan_/, where); assert.doesNotMatch(od.files()[0], /_2\./, where);
    assert.deepEqual([r.op, `${r.folder}/${r.name}`, (await all("taxCases")).c1.docs[0].name], [null, od.files()[0], r.name], where);
  }
});
T("two phones moving the same paper agree", async () => {
  const od = fakeOneDrive(); await filed(od); await edit("taxCases", "c1", { category: "Education" });
  const [a, b] = [await app(od), await app(od)]; await Promise.all([a.engine.settle(), b.engine.settle()]); await (await app(od)).engine.settle();
  assert.equal(od.files().length, 1); assert.match(od.files()[0], /05 - Education\/[^/]*_[0-9A-F]{6}\.jpg$/); assert.equal((await all("taxEvidence")).ev1.name, od.files()[0].split("/").pop());
});
T("moving where a name is taken takes the next one", async () => {
  const od = fakeOneDrive(), e = await filed(od); od.seed(`${F}/03 - Medical/${e.name}`, "already here");
  await edit("taxCases", "c1", { category: "Medical expenses" }); await (await app(od)).engine.settle();
  assert.equal(od.text(`${F}/03 - Medical/${e.name}`), "already here"); assert.equal(od.text(`${F}/03 - Medical/${e.name.replace(".jpg", "_2.jpg")}`), "paper");
});
T("a paper two claims share is one file with both links kept right", async () => {
  const od = fakeOneDrive(); await filed(od, { group: "c1" }); const docs = (await all("taxCases")).c1.docs;
  await put("taxCases", "c2", kase({ group: "c1", category: "Education", docs, created: 2 })); await edit("taxCases", "c1", { category: "Sports" });
  await (await app(od)).engine.settle(); const c = await all("taxCases"), r = (await all("taxEvidence")).ev1;
  assert.match(od.files()[0], /06 - Sports/); assert.equal(od.files().length, 1); assert.equal(c.c1.docs[0].folder, c.c2.docs[0].folder); assert.deepEqual(r.keys.sort(), ["taxCases/c1", "taxCases/c2"]);
});
T("moved or renamed by hand in OneDrive: noted and left there until the claim changes", async () => {
  const od = fakeOneDrive(), e = await filed(od); od.move(e.itemId, "Ledger/LHDN/YA2026/Amir/My own folder/holiday.jpg");
  const w = await app(od); assert.equal((await w.engine.audit()).moved, 1); await w.engine.settle();
  assert.deepEqual(od.files(), [`${F}/My own folder/holiday.jpg`]); assert.equal((await all("taxCases")).c1.docs[0].name, "holiday.jpg");
  await edit("taxCases", "c1", { category: "Sports" }); await (await app(od)).engine.settle(); assert.match(od.files()[0], /06 - Sports\/2026-03-15_Machines/);
});
T("gone or changed in OneDrive: said so, nothing else removed; back again is noticed", async () => {
  const od = fakeOneDrive(), e = await filed(od), keep = od.byPath(od.files()[0]); od.drop(e.itemId);
  let w = await app(od); assert.equal((await w.engine.audit()).missing, 1); assert.equal((await all("taxEvidence")).ev1.check, "missing"); assert.equal((await all("taxCases")).c1.docs.length, 1);
  const od2 = fakeOneDrive(); await clear(); for (const [id, t] of Object.entries(TXNS)) await put("ledgerTxns", id, t); const e2 = await filed(od2); od2.write(e2.itemId, "edited!"); void keep;
  w = await app(od2); assert.equal((await w.engine.audit()).changed, 1); assert.equal((await all("taxEvidence")).ev1.check, "changed");
  od2.write(e2.itemId, "paper"); await w.engine.audit(); assert.equal((await all("taxEvidence")).ev1.check, "verified");
});
T("a file in the folders with no record, and one whose record never heard back, are taken in; others are listed", async () => {
  const od = fakeOneDrive(), e = await filed(od); await M.fs.deleteDoc(M.fs.doc({}, "taxEvidence", "ev1")); await edit("taxCases", "c1", { docs: [] });
  od.seed(`${F}/02 - Lifestyle/random.pdf`, "?"); const w = await app(od), r = await w.engine.audit();
  assert.deepEqual([r.recovered, r.loose], [1, [`${F}/02 - Lifestyle/random.pdf`]]); assert.equal((await all("taxCases")).c1.docs[0].id, e.itemId);
  await w.engine.audit(); assert.equal(Object.keys(await all("taxEvidence")).length, 1, "and only once"); assert.equal(od.files().length, 2);
});
T("the payment's own receipt is pointed at, never copied, moved or renamed", async () => {
  await put("taxCases", "c1", kase()); const od = fakeOneDrive(), till = od.seed("Ledger/2026/2026-03/Receipts/till.jpg", "till");
  const w = await app(od); await w.engine.reference("taxCases/c1", { id: till.id }); await w.engine.reference("taxCases/c1", { id: till.id });
  await edit("taxCases", "c1", { category: "Sports" }); await (await app(od)).engine.settle();
  assert.deepEqual(od.files(), ["Ledger/2026/2026-03/Receipts/till.jpg"]); assert.equal((await all("taxCases")).c1.docs.length, 1);
});

const inputs = (w) => (year) => ({ year, person: "Amir", ea: [], records: w.store.records(), claims: w.claims().map((c) => ({ ...c, proposedSen: 250000, status: "Reviewed", reviewed: true, missing: "", payment: null, paymentNote: "" })) });
const FILING = "Ledger/LHDN/YA2026/Filing/Amir";
T("indexes: made once, left alone when nothing changed, brought up to date after a correction", async () => {
  const od = fakeOneDrive(); await filed(od); const w = await app(od);
  assert.deepEqual(await w.engine.refreshIndexes(inputs(w)), { 2026: "written" }); for (const n of INDEX_FILES) assert.ok(od.byPath(`${FILING}/${n}`), n);
  const puts = od.log.length; assert.deepEqual(await w.engine.refreshIndexes(inputs(w)), { 2026: "same" }); assert.equal(od.log.length, puts);
  await edit("taxCases", "c1", { category: "Sports", updated: Date.now() + 60000 }); const x = await app(od); await x.engine.settle(); await x.engine.refreshIndexes(inputs(x));
  const row = csvRows(od.text(`${FILING}/Evidence-Index.csv`))[1]; assert.equal(row[8], "Sports"); assert.ok(od.byPath(`${row[12]}/${row[11]}`), "the index leads to the file"); assert.equal(od.files().length, 5);
});
T("an index someone edited is set aside, not lost; an old phone never writes over newer facts; one writer at a time", async () => {
  const od = fakeOneDrive(); await filed(od); const w = await app(od); await w.engine.refreshIndexes(inputs(w)); const id = od.byPath(`${FILING}/Relief-Summary.csv`).id; od.write(id, "my own notes");
  const stale = await app(od), old = structuredClone(buildIndexes(inputs(stale)("2026"))); void old; const oldInputs = inputs(stale)("2026");
  await edit("taxCases", "c1", { category: "Sports", paidSen: 100, updated: T0 + 70000 }); const x = await app(od, { at: T0 + 71000 }); await x.engine.settle(); await x.engine.refreshIndexes(inputs(x));
  assert.ok(od.files().some((f) => f.includes("Relief-Summary (changed by hand, kept") && od.text(f) === "my own notes")); assert.match(od.text(`${FILING}/Relief-Summary.csv`), /Sports/);
  assert.deepEqual(await stale.engine.refreshIndexes(() => oldInputs), { 2026: "behind" }); assert.match(od.text(`${FILING}/Relief-Summary.csv`), /Sports/);
  await edit("taxCases", "c1", { merchant: "Lagi", updated: T0 + 90000 }); const [a, b] = [await app(od, { at: T0 + 95000 }), await app(od, { at: T0 + 95000 })];
  await Promise.all([a.engine.refreshIndexes(inputs(a)), b.engine.refreshIndexes(inputs(b))]); assert.match(od.text(`${FILING}/Evidence-Index.csv`), /Lagi/); assert.equal(od.files().filter((f) => f.includes("changed by hand")).length, 1, "two phones don't mistake each other for a hand edit");
  await M.fs.deleteDoc(M.fs.doc({}, "taxCases", "c1")); const y = await app(od, { at: T0 + 3600000 }); await y.engine.refreshIndexes(inputs(y)); assert.match(od.text(`${FILING}/Evidence-Index.csv`), /Not on any claim/, "a deleted claim leaves the index too");
});
T("writing the indexes cut at any step ends with four right files", async () => {
  const setup = async () => { await clear(); for (const [id, t] of Object.entries(TXNS)) await put("ledgerTxns", id, t); const od = fakeOneDrive(); await filed(od); return od; };
  let od = await setup(), w = await app(od); await w.engine.refreshIndexes(inputs(w)); const steps = w.calls();
  for (let at = 0; at < steps; at++) for (const after of [false, true]) {
    od = await setup(); w = await app(od, { bomb: { at, after } }); await w.engine.refreshIndexes(inputs(w)).catch(() => {}); w.store.stop();
    const x = await app(od, { at: T0 + 10 * 60000 }); await x.engine.refreshIndexes(inputs(x)); const want = buildIndexes(inputs(x)("2026")).files;
    for (const n of INDEX_FILES) assert.equal(od.text(`${FILING}/${n}`), new TextDecoder().decode(new TextEncoder().encode(want[n])), `${n} step ${at} ${after}`); assert.equal(od.files().length, 5, `step ${at} ${after}`);
  }
});

const OLD = "Ledger/Income Tax/Amir/2026/Relief evidence";
async function older() {
  const od = fakeOneDrive(), a = od.seed(`${OLD}/2026 - Machines.jpg`, "A"), b = od.seed(`${OLD}/2026 - Klinik.pdf`, "B"), n = od.seed("Ledger/2026/2026-03/Receipts/normal.jpg", "N");
  const d = (i, name) => ({ id: i.id, name, folder: OLD, path: `${OLD}/${name}`, type: "image", size: 1, url: "u" });
  await put("taxCases", "c1", kase({ docs: [d(a, "2026 - Machines.jpg")] })); await put("ledgerIncome", "r1", { person: "p1", year: "2026", taxType: "relief", name: "Klinik", category: "Medical expenses", amounts: { amount: 28000 }, docs: [d(b, "2026 - Klinik.pdf")] });
  return { od, a, b, n };
}
T("older files: the preview changes nothing, and moving needs a yes", async () => {
  const { od } = await older(), before = od.files(), w = await app(od), rows = await w.engine.previewMigration();
  assert.deepEqual(rows.map((r) => r.state), ["move", "move"]); assert.deepEqual(od.files(), before); assert.deepEqual(await all("taxEvidence"), {}); assert.deepEqual(await all("taxStore"), {});
  assert.ok(od.log.every((l) => l.startsWith("GET"))); await assert.rejects(w.engine.migrate(rows), (e) => e.approval); assert.deepEqual(od.files(), before);
});
T("older files moved, then put back: same files, links right both ways, ordinary receipts untouched", async () => {
  const { od, a, b } = await older(), before = od.files(); let w = await app(od); const rows = await w.engine.previewMigration();
  assert.deepEqual(await w.engine.migrate(rows, { approved: true }), { done: 2, failed: 0, skipped: 0 });
  assert.deepEqual(od.files().filter((f) => f.startsWith(F)).length, 2); assert.ok(od.files().includes("Ledger/2026/2026-03/Receipts/normal.jpg"));
  assert.deepEqual(rows.map((r) => `${r.to.folder}/${r.to.name}`).sort(), od.files().filter((f) => f.startsWith(F)), "as the preview said");
  assert.deepEqual([(await all("taxCases")).c1.docs[0].id, (await all("ledgerIncome")).r1.docs[0].id], [a.id, b.id]);
  w = await app(od); assert.equal(w.store.migrated(), 2); const seen = []; assert.deepEqual(await w.engine.rollback({ onStep: (o) => seen.push(o.back) }), { back: 2, failed: 0 }); assert.deepEqual([seen, w.store.migrated()], [[1, 2], 0]); assert.deepEqual(od.files(), before); assert.equal((await all("taxCases")).c1.docs[0].folder, OLD);
  w = await app(od); await w.engine.settle(); assert.deepEqual(od.files(), before, "and they stay back");
  const again = await w.engine.previewMigration(); assert.deepEqual(await w.engine.migrate(again, { approved: true }), { done: 2, failed: 0, skipped: 0 }); await w.engine.rollback(); assert.deepEqual(od.files(), before, "moved again and put back again");
});
T("moving older files cut at any step carries on, and can still be put back", async () => {
  const fresh = async () => { await clear(); for (const [id, t] of Object.entries(TXNS)) await put("ledgerTxns", id, t); return (await older()).od; };
  let od = await fresh(), w = await app(od); const before = od.files(), rows = await w.engine.previewMigration(), from = w.calls(); await w.engine.migrate(rows, { approved: true }); const steps = w.calls();
  for (let at = from; at < steps; at++) for (const after of [false, true]) {
    od = await fresh(); w = await app(od, { bomb: { at, after } }); const r = await w.engine.previewMigration(); await w.engine.migrate(r, { approved: true }).catch(() => {}); w.store.stop();
    w = await app(od); await w.engine.settle().catch(() => {}); await w.engine.migrate(r, { approved: true }); const where = `step ${at} ${after}`;
    assert.equal(od.files().filter((f) => f.startsWith(F)).length, 2, where); assert.equal(od.files().length, 3, where); assert.ok(Object.values((await all("taxStore")).p1_migration.done).every((d) => d.state === "done"), where);
    w = await app(od); await w.engine.rollback(); assert.deepEqual(od.files(), before, where);
  }
});
T("nothing in any of this ever deletes a file", async () => {
  const src = await Promise.all(["engine", "graphdrive", "papers", "store"].map((f) => import("node:fs/promises").then((x) => x.readFile(new URL(`../public/features/ledger/evidence/${f}.js`, import.meta.url), "utf8"))));
  for (const s of src) assert.doesNotMatch(s, /method: "DELETE"|deleteDoc|ledgerTxns/);
});
