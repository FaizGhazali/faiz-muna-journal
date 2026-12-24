// LHDN evidence: one record per original paper, and where it should be. Pure. Tests: tests/lhdn.test.mjs.
//
// taxEvidence/{evidenceId} (its owner's only) →
// { schemaVersion, owner, claimant, payer (who paid, from the Ledger payment; null = not known), ref ("A81F92"), refKey,
//   keys: ["taxCases/<id>" | "ledgerIncome/<id>"] (claims it supports), txn, year, category (id) | null, docType,
//   merchant, date, amountSen | null, originalName, name, ext, mime, size, sha256, driveId, itemId | null, folder, url,
//   want (the place last decided on, see wanted()), managed (false = a file that lives elsewhere, like a payment's own
//   receipt: referenced, never moved or renamed), upload: uploading | saved, check: verified | size | missing | changed,
//   checkedAt, op: { kind, from, to, at } | null (a move under way), history: [{ at, by, what, from?, to? }], rev, created, updated }
// The OneDrive drive id + item id say which file it is. Name, folder and link are only the last seen ones.
//
// A claim here is one tax case or one old relief / EA row in the same shape (claimOfCase / claimOfRecord):
// { key, id, group, owner, claimant, payer, year, merchant, date, amountSen, category, need, kind, txn, excluded, docs, created, … }
import { evidenceFolder, isYear } from "./folders.js";
import { evidenceName, guessDocType, caseRef, caseKey, isDocType } from "./names.js";
import { categoryId } from "./categories.js";

export const EVIDENCE_VERSION = 1;
export const EV_HISTORY_MAX = 60;

/** A tax case (logic/taxcase.js) as a claim. txn = its linked Ledger payment, when loaded. */
export function claimOfCase(c, txn = null) {
  return { key: c.legacy ? c.legacyRef : `taxCases/${c.id}`, id: c.id, group: c.group || null, owner: c.owner, claimant: c.owner, payer: txn?.spentBy ?? null,
    year: c.year, merchant: c.merchant, date: c.date || "", amountSen: c.paidSen > 0 ? c.paidSen : null, category: categoryId(c.category), need: c.need || "", kind: "relief",
    txn: c.payment || null, excluded: c.disposition === "excluded", docs: c.docs ?? [], created: c.created ?? 0, updated: c.updated ?? 0 };
}
/** An old relief row or an EA form in ledgerIncome as a claim. */
export function claimOfRecord(r) {
  const ea = r.taxType === "ea";
  return { key: `ledgerIncome/${r.id}`, id: r.id, group: null, owner: r.person, claimant: r.person, payer: null, year: r.year, merchant: r.name || "", date: "",
    amountSen: !ea && r.amounts?.amount > 0 ? r.amounts.amount : null, category: ea ? "employment" : categoryId(r.category), need: "", kind: ea ? "ea" : "relief",
    txn: null, excluded: false, docs: r.docs ?? [], created: r.created ?? 0, updated: r.updated ?? 0 };
}

/** Everything needed to file it is known. */
export const isClassified = (c) => isYear(c.year) && !!c.category && !!String(c.merchant ?? "").trim();

/** The claims a file is on, by its OneDrive item. */
export const claimsWith = (itemId, claims) => (itemId ? claims.filter((c) => c.docs.some((d) => d.id === itemId)) : []);
/** The claim that decides where a shared paper lives: a split receipt's first one, else the oldest still counted. */
export function primaryClaim(claims) {
  const order = [...claims].sort((a, b) => a.excluded - b.excluded || (b.id === b.group) - (a.id === a.group) || a.created - b.created || a.key.localeCompare(b.key));
  return order[0] ?? null;
}

/** Where a paper belongs: { folder, name(n), want } , { blocked } or null (leave it be: no claim, or not for tax). */
export function wanted(ev, claims, folders, byYear) {
  if (!ev.managed) return null;
  const c = primaryClaim(claims);
  if (!c || c.excluded) return null;
  // Someone else's claim: their papers are theirs. Never moved across without both saying so (not built).
  if (c.claimant !== ev.owner || c.owner !== ev.owner) return { blocked: "claimant" };
  return placeFor({ ...ev, ...factsOf(c, ev.docType) }, folders, isClassified(c), byYear);
}
export function placeFor(f, folders, complete, byYear) {
  const folder = evidenceFolder({ year: f.year, person: folders[f.claimant] ?? folders[f.owner] ?? "Unknown", category: f.category, complete }, byYear);
  const name = (n = 1) => evidenceName(f, n);
  return { folder, name, want: `${folder}/${name()}` };
}
/** What a record copies from its claim, so the record alone still says what the paper is. */
export const factsOf = (c, docType) => ({ claimant: c.claimant, payer: c.payer ?? null, txn: c.txn ?? null, year: isYear(c.year) ? c.year : "", category: c.category ?? null,
  merchant: c.merchant ?? "", date: c.date ?? "", amountSen: c.amountSen ?? null, docType });

/** Reference → claim key in use, from saved records (names.js caseRef). */
export const takenRefs = (records) => new Map(records.map((r) => [r.ref, r.refKey]));
export const refOf = (c, records) => caseRef(c.id, c.group, takenRefs(records));

/** A new record for a file about to go up. claim null = its claim is gone: the paper is still kept (Unassigned / Pending). */
export function newEvidence({ id, owner, claim, file, sha256, docType, records, at, year = "" }) {
  const c = claim ?? { id, group: null, claimant: owner, year, merchant: "", date: "", amountSen: null, category: null, kind: "relief", need: "" };
  const type = isDocType(docType) ? docType : guessDocType({ name: file.name, need: c.need, kind: c.kind });
  return { id, schemaVersion: EVIDENCE_VERSION, owner, ref: refOf(c, records), refKey: caseKey(c.id, c.group), keys: claim ? [claim.key] : [], ...factsOf(c, type),
    originalName: String(file.name ?? "").slice(0, 200), name: "", ext: file.ext ?? "", mime: file.type || "", size: file.size, sha256, driveId: "", itemId: null, folder: "", url: "",
    want: "", managed: true, upload: "uploading", check: "", checkedAt: 0, op: null, history: [], rev: 1, created: at, updated: at };
}

/** A line in a record's history, newest first. */
export const noted = (ev, at, by, what, move = {}) => ({ history: [{ at, by, what, ...move }, ...(ev.history ?? [])].slice(0, EV_HISTORY_MAX), updated: at, rev: (ev.rev ?? 0) + 1 });

/** The link a claim keeps in `docs`: the same shape every Ledger 📎 uses, plus the evidence it belongs to. */
export const linkOf = (ev, type) => ({ id: ev.itemId, name: ev.name, path: `${ev.folder}/${ev.name}`, folder: ev.folder, type, size: ev.size, url: ev.url, at: ev.created, by: ev.owner,
  ev: ev.id, docType: ev.docType });

/** What OneDrive says about a file, against its record. meta = null when it can't be found. */
export function compareItem(ev, meta) {
  if (!meta) return { state: "missing" };
  if ((ev.size && meta.size !== ev.size) || (ev.sha256 && meta.sha256 && meta.sha256 !== ev.sha256)) return { state: "changed", folder: meta.folder, name: meta.name };
  const moved = meta.folder !== ev.folder, renamed = meta.name !== ev.name;
  return { state: moved ? "moved" : renamed ? "renamed" : "ok", folder: meta.folder, name: meta.name, sure: !!(ev.sha256 && meta.sha256) };
}
