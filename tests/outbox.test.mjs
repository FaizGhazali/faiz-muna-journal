// Saving spending and taking it back (public/core/outcome.js, public/logic/outbox.js) with writes that answer late, never
// or with a refusal, and the real demo database.
import test from "node:test";
import assert from "node:assert/strict";
import { settle, failText, FAILED, REFUSED } from "../public/core/outcome.js";
import { createOutbox } from "../public/logic/outbox.js";
import * as mem from "../public/core/memdb.js";

const DB = { memory: true }, WAIT = 15, tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const later = () => { let yes, no; const p = new Promise((a, b) => { yes = a; no = b; }); return { p, yes, no }; };
const KOPI = { id: "k1", form: { amount: "12.50", raw: "Kopi" }, what: "RM12.50 at Kopi" };
function box(kept = []) {
  const said = [], disk = { list: kept };
  const b = createOutbox({ load: () => disk.list, store: (l) => { disk.list = JSON.parse(JSON.stringify(l)); }, changed: (x, word) => said.push([x.id, word]), wait: WAIT });
  b.open();
  return { b, said, disk };
}

test("slow, answered and refused are told apart", async () => {
  assert.deepEqual(await settle(() => Promise.resolve(), WAIT).first, { state: "saved" });
  assert.equal((await settle(() => { throw new Error("undefined field"); }, WAIT).first).state, "failed");
  const w = later(), s = settle(() => w.p, WAIT);
  assert.deepEqual(await s.first, { state: "pending" });
  w.no(Object.assign(new Error("no"), { code: "permission-denied" }));
  const end = await s.final; assert.equal(end.state, "failed"); assert.equal(failText(end.error), REFUSED);
  assert.equal(failText(new Error("x")), FAILED);
});

test("saved at once: nothing left waiting, nothing said late", async () => {
  const { b, said, disk } = box();
  assert.equal(await b.send(KOPI, () => Promise.resolve()), "saved");
  assert.equal(b.get("k1").state, "saved"); assert.deepEqual(disk.list, []); assert.deepEqual(said, []);
});

test("no answer in time is waiting, never saved; the answer comes later", async () => {
  const { b, said, disk } = box(), w = later();
  assert.equal(await b.send(KOPI, () => w.p), "waiting");
  assert.equal(disk.list[0].form.raw, "Kopi"); // on this phone, in case the app is closed
  assert.deepEqual(said, []);
  w.yes(); await tick();
  assert.deepEqual(said, [["k1", "saved"]]); assert.deepEqual(disk.list, []);
});

test("a late refusal keeps what was typed, and sending it again saves one", async () => {
  mem.openMemory(() => ({ ledgerTxns: {}, x: { y: {} } }));
  const { b, said, disk } = box(), w = later(), ref = mem.doc(DB, "ledgerTxns", "k1");
  assert.equal(await b.send(KOPI, () => w.p), "waiting");
  w.no(new Error("no")); await tick();
  assert.deepEqual(said, [["k1", "refused"]]);
  assert.deepEqual(disk.list.map((x) => [x.id, x.state, x.form.amount]), [["k1", "refused", "12.50"]]);
  assert.equal(await b.send(KOPI, () => mem.setDoc(ref, { amountSen: 1250 })), "saved");
  const all = await mem.getDocs(mem.collection(DB, "ledgerTxns")); assert.equal(all.size, 1);
  assert.equal(await b.undo("k1", () => mem.deleteDoc(ref)), "undone");
  assert.equal((await mem.getDocs(mem.collection(DB, "ledgerTxns"))).size, 0);
});

test("refused at once: the form still has it, so it isn't kept twice", async () => {
  const { b, said, disk } = box();
  assert.equal(await b.send(KOPI, () => Promise.reject(new Error("no"))), "failed");
  assert.deepEqual(said, [["k1", "failed"]]); assert.deepEqual(disk.list, []); assert.equal(b.get("k1"), null);
});

test("Undo: refused at once or late, it's still in Ledger and can be tried again", async () => {
  const { b, said } = box(); await b.send(KOPI, () => Promise.resolve());
  assert.equal(await b.undo("k1", () => Promise.reject(new Error("no"))), "kept");
  assert.equal(b.get("k1").state, "saved");
  const w = later();
  assert.equal(await b.undo("k1", () => w.p), "undoing");
  assert.equal(await b.undo("k1", () => { throw new Error("must not send twice"); }), "undoing");
  w.no(new Error("no")); await tick();
  assert.deepEqual(said, [["k1", "kept"]]); assert.equal(b.get("k1").state, "saved");
  assert.equal(await b.undo("k1", () => Promise.resolve()), "undone"); assert.equal(b.get("k1"), null);
});

test("Undo while the save itself is still waiting follows the order the database answers in", async () => {
  const both = async (saveOk, undoOk) => {
    const { b, said } = box(), s = later(), u = later();
    await b.send(KOPI, () => s.p); assert.equal(await b.undo("k1", () => u.p), "undoing");
    saveOk ? s.yes() : s.no(new Error("no")); await tick();
    undoOk ? u.yes() : u.no(new Error("no")); await tick();
    return [said, b.get("k1")?.state ?? null];
  };
  assert.deepEqual(await both(true, true), [[["k1", "undone"]], null]);
  assert.deepEqual(await both(true, false), [[["k1", "kept"]], "saved"]);
  assert.deepEqual(await both(false, false), [[["k1", "undone"]], null]); // never got in, so nothing was left to take out
});

test("a newer purchase and someone else's sign-in aren't touched by an old answer", async () => {
  const { b, said, disk } = box(), w = later(), two = { ...KOPI, id: "k2" };
  await b.send(KOPI, () => w.p); await b.send(two, () => Promise.resolve());
  disk.list = []; b.open();
  w.no(new Error("no")); await tick();
  assert.deepEqual(said, []); assert.deepEqual(b.list("refused"), []);
});

test("after a reload: found is done, missing is refused, can't tell stays waiting", async () => {
  const old = (id, state) => ({ ...KOPI, id, state, live: true });
  const { b, said, disk } = box([old("in", "waiting"), old("gone", "sending"), old("later", "waiting"), old("back", "undoing"), old("no", "refused")]);
  const has = async (id) => ({ in: true, gone: false, later: null, back: false })[id];
  await Promise.all([b.settleOld(has), b.settleOld(has)]); // two looks at once say it once
  assert.deepEqual(said, [["gone", "refused"], ["back", "undone"]]);
  assert.deepEqual(disk.list.map((x) => [x.id, x.state]), [["gone", "refused"], ["later", "waiting"], ["no", "refused"]]);
  const w = later(); await b.send({ ...KOPI, id: "now" }, () => w.p);
  await b.settleOld(async () => false); // this page still hears that one's own answer
  assert.equal(b.get("now").state, "waiting");
});

test("an item and its card's cycle go in together, keeping a closed statement's own fields", async () => {
  mem.openMemory(() => ({ x: { y: {} } }));
  await mem.setDoc(mem.doc(DB, "ledgerCycles", "c"), { status: "closed", balanceSen: 13242, start: "old" });
  const send = (extra) => { const w = mem.writeBatch(); w.set(mem.doc(DB, "ledgerTxns", "t"), { amountSen: 1 }); w.set(mem.doc(DB, "ledgerCycles", "c"), { start: "2026-11-21" }, { merge: true }); extra?.(w); return w.commit(); };
  await assert.rejects(send((w) => w.update(mem.doc(DB, "ledgerCycles", "nope"), { a: 1 })));
  assert.equal((await mem.getDoc(mem.doc(DB, "ledgerTxns", "t"))).exists(), false);
  await send();
  assert.equal((await mem.getDoc(mem.doc(DB, "ledgerTxns", "t"))).exists(), true);
  assert.deepEqual((await mem.getDoc(mem.doc(DB, "ledgerCycles", "c"))).data(), { status: "closed", balanceSen: 13242, start: "2026-11-21" });
});
