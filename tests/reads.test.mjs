// How sure Ledger's live reads are (public/logic/reads.js), and what's left to spend through the real plan.js, with
// made-up listeners answering in every order.
import test from "node:test";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { createReads, worst } from "../public/logic/reads.js";

test("the least sure input decides", () => {
  assert.equal(worst(["ready", "cache", "pending"]), "pending");
  assert.equal(worst(["ready", "failed", "pending"]), "failed");
  assert.equal(worst(["ready", "cache"]), "cache");
  assert.equal(worst(["ready", "ready"]), "ready");
});

test("the same documents from the server still settle an estimate; an older round is ignored", () => {
  const reads = createReads(["a", "b"]), one = reads.begin();
  assert.deepEqual(reads.got(one, "a", { fromCache: true, empty: true, sig: "[]" }), { data: true, state: true });
  assert.deepEqual(reads.unsure("a", "b"), ["a"]);
  assert.deepEqual(reads.got(one, "a", { empty: true, sig: "[]" }), { data: false, state: true });
  assert.deepEqual(reads.unsure("a"), []); // confirmed empty isn't the same as nothing saved here
  assert.deepEqual(reads.got(one, "a", { empty: true, sig: "[]" }), { data: false, state: false });
  const two = reads.begin();
  assert.equal(reads.state("a"), "pending");
  assert.equal(reads.got(one, "a", { sig: "old" }), null);
  assert.equal(reads.failed(one, "a"), null);
  assert.equal(reads.state("a"), "pending");
  reads.failed(two, "a");
  assert.equal(reads.state(), "failed");
});

// ---------- the real plan.js ----------
const hooks = typeof nodeModule.registerHooks === "function";
const listeners = {};
let mod = null;
async function ledger() {
  if (!mod) {
    const el = () => new Proxy({ style: {}, dataset: {} }, { get: (o, k) => (k in o ? o[k] : () => null) }); // the modules add an icon sheet and dialogs when loaded
    globalThis.document ??= { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, documentElement: el(), head: el(), body: el(), createElement: el, createElementNS: el };
    globalThis.addEventListener ??= () => {};
    globalThis.location ??= { hash: "", hostname: "test", search: "" };
    globalThis.__listen = (target, _meta, next, fail) => { listeners[target] = { next, fail }; return () => {}; };
    const stub = "data:text/javascript," + encodeURIComponent(`export const onSnapshot = (...a) => globalThis.__listen(...a);
      export const collection = (_d, n) => n, doc = (_d, n) => n; ${["setDoc", "updateDoc", "deleteDoc", "getDoc", "getDocs", "writeBatch", "query", "where", "arrayUnion", "arrayRemove", "increment", "runTransaction"].map((n) => `export const ${n} = () => {};`).join("")}`);
    nodeModule.registerHooks({ resolve: (s, c, next) => (s.startsWith("https://www.gstatic.com/") ? { url: stub, shortCircuit: true } : next(s, c)) });
    mod = { plan: await import("../public/features/ledger/plan.js"), reads: await import("../public/features/ledger/reads.js") };
  }
  return mod;
}
const PLAN = { incomeSen: 100000, payDay: 1 }, DAY = "2026-04-10";
const BILL = [{ id: "rent", name: "Rent", bucket: "essentials", amountSen: 30000, dueDay: 5, startMonth: "2026-01" }];
const BUY = [{ id: "t", type: "purchase", cat: "dining", date: "2026-04-02", merchant: "Kopi", amountSen: 10000 }];
const snap = (rows, cached = false, waiting = []) => ({ metadata: { fromCache: cached }, docs: rows.map((r) => ({ id: r.id, data: () => r, metadata: { hasPendingWrites: waiting.includes(r.id) } })) });
const planSnap = (p, cached = false) => ({ metadata: { fromCache: cached }, exists: () => !!p, data: () => p });

async function start() {
  const { plan, reads } = await ledger();
  let txns = [], incomes = []; const heard = { redraws: 0 };
  plan.stopPlanReads(); reads.beginReads();
  // initPlan() wires a page; here only what the sums need.
  const host = { addEventListener() {} }, was = document.getElementById;
  document.getElementById = (id) => (["lpSumHost", "lpBillsHost"].includes(id) ? host : null); // plan.js's two mounts
  plan.initPlan({ db: () => null, txns: () => txns, incomes: () => incomes, today: () => DAY, people: () => [], planChanged: () => heard.redraws++, readsChanged() {}, billsChanged() {} });
  document.getElementById = was;
  plan.planSubs(null);
  reads.follow("ledgerTxns", "txns", (x) => { txns = x; }, () => heard.redraws++);
  reads.follow("ledgerIncome", "income", (x) => { incomes = x; }, () => heard.redraws++);
  const say = { plan: (c) => listeners.ledgerPlan.next(planSnap(PLAN, c)), bills: (c) => listeners.ledgerCommitments.next(snap(BILL, c)), paid: (c) => listeners.ledgerPaid.next(snap([], c)), txns: (c) => listeners.ledgerTxns.next(snap(BUY, c)), income: (c) => listeners.ledgerIncome.next(snap([], c)) };
  return { plan, reads, say, heard, left: () => plan.monthView(DAY)?.freeSen ?? null };
}
const orders = (xs) => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));

test("RM1,000 less RM300 bills and RM100 spent is only ever RM600, whatever arrives first", { skip: !hooks }, async () => {
  for (const order of orders(["plan", "bills", "txns", "income"])) {
    const l = await start();
    for (const k of order) { assert.equal(l.left(), null, `${k} still to come in ${order}`); assert.equal(l.plan.spendLeft(DAY), null); l.say[k](); }
    assert.equal(l.left(), 60000, order.join());
    assert.equal(l.plan.monthView(DAY).estimate, "");
  }
});

test("ticking the bill paid leaves RM600: it was already taken out", { skip: !hooks }, async () => {
  const l = await start(); for (const k of ["plan", "bills", "txns", "income"]) l.say[k]();
  assert.equal(l.left(), 60000);
  assert.equal(l.plan.billsView(DAY), null); // which bills are paid isn't known yet, so no Paid buttons
  l.say.paid(); assert.equal(l.plan.billsView(DAY).toPaySen, 30000);
  const tick = { id: "rent_2026-04", commitment: "rent", month: "2026-04", date: DAY, amountSen: 30000 };
  for (const waiting of [["rent_2026-04"], []]) {
    listeners.ledgerPaid.next(snap([tick], false, waiting));
    assert.equal(l.left(), 60000); assert.equal(l.plan.billsView(DAY).toPaySen, 0);
  }
});

test("this phone's copy is an estimate, and the same documents from the server settle it with a redraw", { skip: !hooks }, async () => {
  const l = await start(); for (const k of ["plan", "bills", "txns", "income", "paid"]) l.say[k](true);
  assert.equal(l.left(), 60000);
  assert.match(l.plan.monthView(DAY).estimate, /no income saved/);
  assert.equal(l.plan.spendLeft(DAY).estimate, true);
  for (const k of ["plan", "bills", "txns"]) l.say[k]();
  const n = l.heard.redraws; l.say.income();
  assert.equal(l.heard.redraws, n + 1);
  assert.equal(l.plan.monthView(DAY).estimate, "");
});

test("a failed read hides the amount, and trying again brings it back", { skip: !hooks }, async () => {
  for (const [key, col] of [["bills", "ledgerCommitments"], ["txns", "ledgerTxns"], ["income", "ledgerIncome"], ["plan", "ledgerPlan"]]) {
    const l = await start(), old = { ...listeners };
    for (const k of ["plan", "bills", "txns", "income"]) l.say[k]();
    const err = console.error; console.error = () => {}; listeners[col].fail(new Error("offline")); console.error = err;
    assert.equal(l.left(), null, key); assert.equal(l.reads.moneyState(), "failed");
    const again = await start(); assert.equal(again.left(), null);
    old.ledgerPlan.next(planSnap({ incomeSen: 999900, payDay: 1 })); // an answer from before the retry
    assert.equal(again.reads.readState("plan"), "pending");
    for (const k of ["plan", "bills", "txns", "income"]) again.say[k]();
    assert.equal(again.left(), 60000);
  }
});

test("Set up your plan only when the database says there's none", { skip: !hooks }, async () => {
  const l = await start(); assert.equal(l.plan.noPlanYet(), false);
  listeners.ledgerPlan.next(planSnap(null, true)); assert.equal(l.plan.noPlanYet(), false);
  listeners.ledgerPlan.next(planSnap(null)); assert.equal(l.plan.noPlanYet(), true);
});

test("really no bills and nothing spent is the whole income", { skip: !hooks }, async () => {
  const l = await start(); l.say.plan(); l.say.income();
  listeners.ledgerCommitments.next(snap([])); assert.equal(l.left(), null);
  listeners.ledgerTxns.next(snap([])); assert.equal(l.left(), 100000);
});
