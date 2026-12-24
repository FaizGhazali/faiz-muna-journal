// Income Tax receipts: the data side (logic/taxcase.js holds the rules). One listener for the signed-in person's own
// taxCases and one for their taxSnapshots (owner == selfId(): the rules let nobody else read them, so the query has to
// say so). Every change is a transaction that checks the case is still the revision on screen, so two phones never
// overwrite each other silently: a stale save comes back as { stale, saved } with the typing kept.
//
// Money: linking a payment writes only the case. Create expense writes one Ledger purchase with the fixed id
// tax_<case id> in the same transaction as the case, so a double tap, a retry after a timeout or a second tab finds
// the purchase already there and only links it: never a second expense.
import { collection, doc, query, where, onSnapshot, runTransaction, setDoc, updateDoc } from "../../core/fs.js";
import { selfId } from "../../core/owner.js";
import { TAXCASE_VERSION, isMaterial, withHistory, changeText, overlayOf, overlayId, snapshotId } from "../../logic/taxcase.js";
import { cycleForTxn } from "../../logic/ledger.js";

let db = null, unsubs = [], owner = null, changed = () => {};
let cases = [], snaps = [];
const state = { cases: "loading", snaps: "loading" };

export const taxCases = () => cases;
export const taxSnaps = () => snaps;
export const taxState = () => (state.cases === "failed" || state.snaps === "failed" ? "failed" : state.cases === "loading" || state.snaps === "loading" ? "loading"
  : state.cases === "cache" || state.snaps === "cache" ? "cache" : "ready");
export const expenseId = (caseId) => `tax_${caseId}`;

export function startTaxCases(database, onChange) {
  db = database; changed = onChange;
  const me = selfId();
  if (!me) { if (owner) stopTaxCases(); return; } // nobody known yet (the demo learns who's playing a moment later)
  if (owner === me && unsubs.length) return;
  stopTaxCases();
  owner = me;
  const listen = (name, key, take) => unsubs.push(onSnapshot(query(collection(db, name), where("owner", "==", me)), { includeMetadataChanges: true }, (s) => {
    take(s.docs.map((d) => ({ id: d.id, ...d.data() })));
    state[key] = s.metadata?.fromCache ? "cache" : "ready";
    changed();
  }, (e) => { console.error(`Income Tax couldn't read ${name}`, e); state[key] = "failed"; changed(); }));
  listen("taxCases", "cases", (x) => { cases = x; });
  listen("taxSnapshots", "snaps", (x) => { snaps = x; });
}
export function stopTaxCases() {
  unsubs.forEach((u) => u()); unsubs = [];
  cases = []; snaps = []; owner = null; state.cases = state.snaps = "loading";
}
/** Try again after a failed read. */
export function retryTaxCases() { const d = db, c = changed; owner = null; stopTaxCases(); startTaxCases(d, c); }

const stamp = () => ({ updated: Date.now(), touched: Date.now() });

/** A new case. body from readCase() plus anything the caller adds (payment, docs). Returns its id. */
/** A new case. → { id, saved } at once (the id is known before anything is sent, so the page can open it while the
 *  save is on its way; `saved` settles when the journal answers). A body with an id (a case made from a payment:
 *  p_<payment id>) is written only if it isn't there yet, so a double tap makes one case. */
export function createCase(body, what = "Saved") {
  const me = selfId(); if (!me) throw new Error("signed-out");
  const ref = body.id ? doc(db, "taxCases", body.id) : doc(collection(db, "taxCases"));
  const { id: _id, ...rest } = body;
  const at = Date.now();
  const data = { schemaVersion: TAXCASE_VERSION, need: "", refundSen: 0, disposition: "pending", payment: null, paymentSen: null, reason: "", note: "", nextReviewAt: "",
    reviewed: false, reviewedRev: 0, rev: 1, docs: [], legacyRef: null, group: null, ...rest, owner: me, history: withHistory([], what, at, me), created: at, updated: at, touched: at };
  const saved = body.id ? runTransaction(db, async (tx) => { if (!(await tx.get(ref)).exists()) tx.set(ref, data); }) : setDoc(ref, data);
  return { id: ref.id, saved };
}
export const caseIdFor = (txnId) => `p_${txnId}`;

/** Changes a case if it's still at `rev`. patch: the fields to change. → { ok } | { stale, saved } | { gone }.
 *  A material change moves the revision on (so an earlier review no longer counts); a note doesn't. */
export async function changeCase(id, rev, patch, what) {
  const me = selfId(); if (!me) throw new Error("signed-out");
  const ref = doc(db, "taxCases", id);
  return runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists()) return { gone: true };
    const c = s.data();
    if (c.owner !== me) return { gone: true };
    if ((c.rev ?? 0) !== rev) return { stale: true, saved: { id, ...c } };
    const material = isMaterial(c, patch);
    const line = what || changeText(c, patch) || "Updated";
    tx.update(ref, { ...patch, ...(material ? { rev: rev + 1 } : {}), history: withHistory(c.history, line, Date.now(), me), ...stamp() });
    return { ok: true, material };
  });
}

/** The first edit of an old relief row: its case (id legacy_<row id>, so it's written once) with the change applied. */
export async function overlayLegacy(row, patch, what) {
  const me = selfId(); if (!me || row.owner !== me) throw new Error("not-yours");
  const id = overlayId(row), ref = doc(db, "taxCases", id);
  return runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    if (s.exists()) return { stale: true, saved: { id, ...s.data() } };
    const at = Date.now(), base = overlayOf(row, me);
    tx.set(ref, { schemaVersion: TAXCASE_VERSION, ...base, ...patch, rev: 1, reviewedRev: patch.reviewed ? 1 : 0, reviewed: !!patch.reviewed,
      history: withHistory([{ at, by: me, what: `Moved from the old relief checklist${row.legacyChecked ? " (it was ticked there)" : ""}` }], what || changeText(base, patch) || "Updated", at, me),
      created: at, updated: at, touched: at });
    return { ok: true, id };
  });
}

/** Link a payment (one of your own purchases). Spending isn't touched. */
export const linkPayment = (c, t) => changeCase(c.id, c.rev, { disposition: "linked", payment: t.id, paymentSen: Math.abs(t.amountSen) },
  `Linked to the Ledger payment of RM${(Math.abs(t.amountSen) / 100).toFixed(2)} on ${t.date} · spending unchanged`);

/** Create the missing expense and link it, once. build(account) → the Ledger purchase body (ledgerui's taxLedger).
 *  → { ok, created } | { stale, saved } | { gone } | { already } (the case already has a payment). */
export async function createExpense(c, account, txnBody) {
  const me = selfId(); if (!me) throw new Error("signed-out");
  const ref = doc(db, "taxCases", c.id), tref = doc(db, "ledgerTxns", expenseId(c.id));
  return runTransaction(db, async (tx) => {
    const s = await tx.get(ref), t = await tx.get(tref);
    if (!s.exists() || s.data().owner !== me) return { gone: true };
    const cur = s.data();
    if (cur.payment === tref.id) return { ok: true, created: false };
    if (cur.payment) return { already: true, saved: { id: c.id, ...cur } };
    if ((cur.rev ?? 0) !== c.rev) return { stale: true, saved: { id: c.id, ...cur } };
    const body = t.exists() ? t.data() : txnBody;
    if (!t.exists()) {
      tx.set(tref, txnBody);
      if (account.type === "credit_card") {
        const cy = cycleForTxn(account, txnBody);
        tx.set(doc(db, "ledgerCycles", cy.id), { account: cy.account, start: cy.start, statement: cy.statement, due: cy.due, updated: Date.now() }, { merge: true });
      }
    }
    tx.update(ref, { disposition: "linked", payment: tref.id, paymentSen: Math.abs(body.amountSen), rev: c.rev + 1,
      history: withHistory(cur.history, t.exists() ? "Linked to the expense made earlier from this receipt" : `Created one Ledger expense of RM${(Math.abs(body.amountSen) / 100).toFixed(2)}`, Date.now(), me), ...stamp() });
    return { ok: true, created: !t.exists() };
  });
}

/** A part of a mixed receipt moved into its own case (logic/taxcase.js splitCase). Both written together. */
export async function saveSplit(c, keep, part, what) {
  const me = selfId(); if (!me) throw new Error("signed-out");
  const ref = doc(db, "taxCases", c.id), pref = doc(collection(db, "taxCases"));
  return runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists() || s.data().owner !== me) return { gone: true };
    const cur = s.data();
    if ((cur.rev ?? 0) !== c.rev) return { stale: true, saved: { id: c.id, ...cur } };
    const at = Date.now();
    tx.update(ref, { ...keep, rev: c.rev + 1, history: withHistory(cur.history, what, at, me), ...stamp() });
    tx.set(pref, { schemaVersion: TAXCASE_VERSION, ...part, owner: me, history: withHistory([], `Split from ${c.merchant}`, at, me), created: at, updated: at, touched: at });
    return { ok: true, id: pref.id };
  });
}

/** Saves a filing snapshot (never changed afterwards, except Mark filed). */
export async function saveSnapshot(snap) {
  const ref = doc(db, "taxSnapshots", snapshotId(snap.owner, snap.year, snap.version));
  return runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    if (s.exists()) return { taken: true };
    tx.set(ref, snap);
    return { ok: true };
  });
}
export const markFiled = (snap, filed) => updateDoc(doc(db, "taxSnapshots", snap.id), { filed });
