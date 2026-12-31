// LHDN evidence: what the Income Tax pages use. Every file for a tax receipt, an old relief record or an EA form (a scan
// from Next Move, a photo, a picked PDF) is kept on this phone first (IndexedDB, shell/onedrive.js hold), one job per
// file, then goes up as it is, never shrunk, through engine.js: to Apps › Our Journal › Ledger › LHDN › YA… › <person> ›
// <category>, with its record in taxEvidence and its link on the claim. What needs OneDrive waits for it.
// After that, sync(): papers follow their claim's corrections, and each year's CSV indexes are brought up to date. It
// runs while Income Tax is open and after an upload, only once everything it judges by has really loaded.
import { available, connected, connect, hold, heldJobs, onResume, resumeUploads } from "../../../shell/onedrive.js";
import { toast } from "../../../core/toast.js";
import { confirmDelete } from "../../../core/confirm.js";
import { taxOverview } from "../../../logic/tax.js";
import { evidenceExt, guessDocType } from "../../../logic/lhdn/names.js";
import { claimOfCase, claimOfRecord } from "../../../logic/lhdn/evidence.js";
import { personFolders, LHDN } from "../../../logic/lhdn/folders.js";
import { migrationRows, inventory } from "../../../logic/lhdn/migration.js";
import { createEngine, sha256 } from "./engine.js";
import { createStore } from "./store.js";
import { createDrive } from "./graphdrive.js";

const KIND = "taxscan"; // the queue's name since the first scans: files already waiting on a phone still go
const SOON_MS = 4000, AGAIN_MS = [30000, 60000, 300000];
let ctx, store, engine, held = [], problem = null, working = "", timer = 0, tries = 0, resends = 0, resendTimer = 0, due = false, last = null, wasReady = false;

/** c: { db(), me(), people(), cases() (own, old rows included), statusFn(), taxRecords(), incomes(), txn(id), settled() (all of it
 *  read from the database), loadHistory(), open() (Income Tax on screen), changed() } */
export function initPapers(c) {
  ctx = c;
  store = createStore({ db: c.db, me: c.me, claims, claimOf: (col, id, data) => (col === "taxCases" ? claimOfCase({ id, ...data }, c.txn(data.payment)) : claimOfRecord({ id, ...data })), changed: () => {
    ctx.changed(); syncSoon();
    if (store.ready() !== wasReady) { wasReady = store.ready(); if (wasReady && held.length) sendWaiting(); }
  } });
  engine = createEngine({ drive: createDrive(), store, me: c.me, folders: () => personFolders(c.people()) });
  // Nothing goes up before the papers already saved are known: that's what keeps a retry from sending a second copy.
  onResume(KIND, sendJob, () => connected() && !!c.me() && store.ready());
  addEventListener("online", () => { tries = resends = 0; sendWaiting(); syncSoon(); });
  addEventListener("hashchange", () => { if (ctx.open()) syncSoon(); });
  countHeld();
}
export const startPapers = () => { if (available()) store?.start(); };
export const stopPapers = () => { store?.stop(); wasReady = false; clearTimeout(timer); clearTimeout(resendTimer); problem = null; last = null; tries = 0; due = false; };
export const papersOn = () => available();

// Every claim of the signed-in person's that papers can be on. Old rows and EA forms come from ledgerIncome as they are.
function claims() {
  const me = ctx.me(), rows = ctx.taxRecords().filter((r) => r.person === me), byRef = new Map(rows.map((r) => [`ledgerIncome/${r.id}`, r]));
  return [...ctx.cases().map((c) => (c.legacy ? claimOfRecord(byRef.get(c.legacyRef) ?? {}) : claimOfCase(c, ctx.txn(c.payment)))).filter((c) => c.owner === me), ...rows.filter((r) => r.taxType === "ea").map(claimOfRecord)];
}
export const keyOf = (c) => (c.legacy ? c.legacyRef : `taxCases/${c.id}`);

// ---------- files waiting on this phone ----------
async function countHeld() {
  const jobs = (await heldJobs(KIND)).map(({ data: d }) => ({ key: d.key ?? `taxCases/${d.caseId}`, name: d.name || "Scan", error: d.error || "", owner: d.owner }));
  const differs = JSON.stringify(jobs) !== JSON.stringify(held);
  held = jobs;
  if (differs) ctx?.changed?.();
}
/** This person's files for a claim still waiting on this phone: [{ name, error }]. */
export const waitingFor = (key) => held.filter((j) => j.key === key && j.owner === ctx.me());

/** Keeps files for a claim and sends them as soon as it can. claim: { key, owner, year, need?, kind? }. after = a promise to
 *  wait for before sending (a receipt just made: its own save must reach the journal first).
 *  → { kept, refused: [words] } : what's now safely on this phone, and what wasn't taken. */
export async function addPapers(claim, files, { after = null } = {}) {
  const out = { kept: 0, refused: [] };
  if (!available()) return out;
  for (const file of files) {
    if (!file.size) { out.refused.push(`${file.name || "That file"} is empty.`); continue; }
    const id = `ev_${crypto.randomUUID()}`, name = file.name || "";
    const ok = await hold(KIND, id, { id, key: claim.key, owner: claim.owner, year: claim.year, name, type: file.type || "", ext: evidenceExt(name, file.type), size: file.size, sha256: await sha256(file),
      docType: guessDocType({ name, need: claim.need, kind: claim.kind }), heldAt: Date.now() }, [file]);
    if (ok) out.kept++; else out.refused.push(`${name || "The file"} couldn't be kept on this phone.`);
  }
  await countHeld();
  if (!out.kept) return out;
  if (connected()) { toast(out.kept === 1 ? "Saving the file to your OneDrive…" : `Saving ${out.kept} files to your OneDrive…`); Promise.resolve(after).catch(() => {}).then(sendWaiting); }
  else toast(`${out.kept === 1 ? "The file is" : "The files are"} kept on this phone until OneDrive is connected.`, { action: { label: "Connect", run: () => connect(location.hash) } });
  return out;
}
/** Sends whatever is waiting now (after connecting, or Try again). */
export function sendWaiting() { const r = resumeUploads(); return (r || Promise.resolve()).then(countHeld); }

async function sendJob(data, files, queueKey) {
  const file = files[0];
  // A scan kept by an earlier version said less: the rest is worked out the same way each time, so a retry matches.
  let job = data.sha256 ? { ...data } : { id: `scan_${data.caseId}_${data.heldAt}`, key: `taxCases/${data.caseId}`, owner: data.owner, year: data.year, name: "", type: data.type || file.type, ext: evidenceExt("", data.type || file.type),
    size: file.size, sha256: await sha256(file), docType: "Receipt", heldAt: data.heldAt, caseId: data.caseId };
  // An old checklist row that became a receipt while its file waited: the file belongs on the receipt.
  const now = ctx.cases().find((c) => !c.legacy && c.legacyRef === job.key); if (now) job.key = `taxCases/${now.id}`;
  const save = (p) => { job = { ...job, ...p }; return hold(KIND, queueKey, job, files); };
  try {
    const { evidence, reused } = await engine.send(job, file, save);
    toast(reused ? `That file was already saved, so the same one is used: ${evidence.name}` : `Saved to OneDrive: ${evidence.name}`);
    if (problem?.wrongDrive) problem = null;
  } catch (e) {
    if (e.wrongDrive) problem = { text: e.message, wrongDrive: true };
    const error = e.early || e.otherPerson ? "" : e.message || "It didn't go up.";
    if (error !== (job.error || "")) await save({ error });
    setTimeout(countHeld, 0);
    // No signal, or OneDrive had a bad moment: another go by itself, a few times. Connecting or choosing is theirs to do.
    if (!e.connect && !e.wrongDrive && !e.early && !e.otherPerson && resends < 6) { clearTimeout(resendTimer); resendTimer = setTimeout(sendWaiting, AGAIN_MS[Math.min(resends++, AGAIN_MS.length - 1)]); }
    throw e;
  }
  resends = 0; setTimeout(countHeld, 0);
  syncSoon();
}

// ---------- keeping OneDrive in step ----------
/** Called for every change to a claim or a paper. A change made on Income Tax is still followed when they've left the page. */
export function syncSoon(ms = SOON_MS) { if (!ctx) return; due ||= ctx.open(); clearTimeout(timer); timer = setTimeout(() => sync(), ms); }
const canSync = () => available() && !!ctx.me() && connected() && navigator.onLine && store.ready() && ctx.settled();

/** Papers to their places, then the CSV files. force = also when Income Tax isn't on screen. → true when all of it is in step. */
export async function sync({ force = false } = {}) {
  if (!canSync() || (!force && !due && !ctx.open())) return false;
  if (working) { syncSoon(); return false; }
  const run = async () => {
    const was = JSON.stringify([problem, last?.ok]);
    working = "sync"; due = false;
    try {
      // With nothing to move there'd be no other look at whose OneDrive this is, and a warning would clear itself.
      if (problem || (!last && await store.settings())) await engine.rightDrive();
      // Payments from before the loaded spending are needed to word the report the same on every phone.
      if (ctx.cases().some((c) => c.payment && !ctx.txn(c.payment))) await ctx.loadHistory();
      const s = await engine.settle(), i = await engine.refreshIndexes(inputs);
      const waiting = s.failed || Object.values(i).some((x) => x === "busy" || x === "behind");
      problem = null; last = { ok: !waiting, at: Date.now() };
    } catch (e) {
      console.warn("LHDN papers aren't in step yet", e);
      problem = { text: e.message || "OneDrive didn't answer.", wrongDrive: !!e.wrongDrive, connect: !!e.connect }; last = { ok: false, at: Date.now() };
    } finally { working = ""; }
    if (last.ok) tries = 0; else if (!problem?.wrongDrive && !problem?.connect && tries < 6) syncSoon(AGAIN_MS[Math.min(tries++, AGAIN_MS.length - 1)]);
    if (JSON.stringify([problem, last.ok]) !== was) ctx.changed();
    return last.ok;
  };
  // One tab at a time on this phone; between phones the engine's own checks decide.
  return navigator.locks ? navigator.locks.request("journal-lhdn", { ifAvailable: true }, (l) => (l ? run() : false)) : run();
}

// What the year's CSV files say (logic/lhdn/indexes.js), from the same status the pages show.
function inputs(year) {
  const st = ctx.statusFn(), byKey = new Map(ctx.cases().map((c) => [keyOf(c), c])), rows = new Map(ctx.taxRecords().map((r) => [`ledgerIncome/${r.id}`, r])), me = ctx.me();
  const list = claims().map((k) => {
    const c = byKey.get(k.key);
    if (!c) return { ...k, proposedSen: null, status: rows.has(k.key) ? "EA form" : "", reviewed: false, missing: k.docs.length ? "" : "EA form file not attached", payment: null, paymentNote: "" };
    const s = st(c), t = ctx.txn(c.payment), bad = s.reasons.find((r) => r.severity === 1), gap = s.reasons.filter((r) => r.key === "noFile" || r.key === "needs").map((r) => r.label);
    return { ...k, proposedSen: Number.isInteger(c.claimSen) ? c.claimSen : null, status: s.label, reviewed: s.key === "reviewed", missing: [...gap, ...(c.paper && !c.docs?.length ? ["Kept on paper, no copy in OneDrive"] : [])].join("; "),
      payment: t ? { date: t.date, amountSen: Math.abs(t.amountSen) } : c.payment && Number.isInteger(c.paymentSen) ? { date: "", amountSen: c.paymentSen } : null,
      paymentNote: bad ? bad.label : c.disposition === "evidenceOnly" ? `No single payment${c.reason ? `: ${c.reason}` : ""}` : c.payment ? "Matches a Ledger payment" : "No payment chosen" };
  });
  const report = taxOverview(ctx.incomes(), ctx.taxRecords(), me, year);
  const ea = report.employers.flatMap((g) => g.comparison.map((r) => ({ employer: g.name, item: r.label, eaSen: r.declared ?? null, payslipSen: r.logged?.count && r.logged.count === g.payslips.length ? r.logged.amount : null })));
  return { year, person: personFolders(ctx.people())[me] ?? "", claims: list, records: store.records(), ea };
}

// ---------- for the pages ----------
/** How the year's papers stand, for Filing. */
export function papersView(year) {
  const recs = store.records(), ix = store.indexState(year), mine = recs.filter((r) => r.year === year && r.itemId);
  return { on: available(), connected: connected(), problem: problem ?? (store.failed() ? { text: "Your saved papers couldn't be loaded, so nothing is sent or moved for now." } : null), working: !!working, folder: `${LHDN}/YA${year}/${personFolders(ctx.people())[ctx.me()] ?? ""}`, indexAt: ix?.at ?? 0, inStep: !!last?.ok,
    files: mine.length, missing: recs.filter((r) => r.itemId && r.check === "missing"), changed: recs.filter((r) => r.check === "changed"), waiting: held.filter((j) => j.owner === ctx.me()).length,
    elsewhere: recs.filter((r) => !r.itemId).length, old: store.ready() ? older().length : 0, moved: store.migrated() };
}
// Older files that could move. Ones on a payment too, or on a claim marked not for tax, are fine where they are.
function older() {
  const shared = new Set(ctx.txnDocs().map((d) => d.id));
  return inventory(claims(), store.records()).filter((x) => !shared.has(x.doc.id) && x.claims.some((c) => !c.excluded));
}
/** Has this very file (by its fingerprint) reached OneDrive as one of this person's tax papers? */
export const paperSaved = (sha) => !!store?.records().some((r) => r.sha256 === sha && r.itemId && r.owner === ctx.me());
export const evidenceOf = (itemId) => store?.records().find((r) => r.itemId === itemId && r.owner === ctx.me()) ?? null;
/** What a paper is, corrected on its row; its file is renamed right after. */
export async function setPaperType(id, docType) { await engine.setDocType(id, docType); await sync({ force: true }); }
/** The payment's own receipt, used for the claim too: the same file, not another copy. */
export async function useExisting(key, link) { const r = await engine.reference(key, link); syncSoon(); return r; }

/** Before a snapshot or an export: every paper looked up, everything in step. Filing never waits on OneDrive, so this
 *  only says when it couldn't. → { ok, why } */
export async function prepareFiling() {
  if (!available() || (!store.records().length && !claims().length)) return { ok: true, why: "" };
  try {
    await checkPapers(); clearTimeout(timer);
    if (await sync({ force: true })) return { ok: true, why: "" };
  } catch (e) { console.warn("Index files not refreshed", e); }
  return { ok: false, why: "The index files in OneDrive couldn't be brought up to date just now. They'll follow." };
}
/** Checks every paper with OneDrive, takes back stray ones, then brings everything in step. */
export async function checkPapers() {
  if (!canSync()) throw Object.assign(new Error(connected() ? "Your records are still loading. Try again in a moment." : "Connect OneDrive first."), { connect: !connected() });
  if (working) throw new Error("OneDrive is being brought up to date. Try again in a moment.");
  working = "check";
  try { return await engine.audit(); }
  catch (e) { if (e.wrongDrive) problem = { text: e.message, wrongDrive: true }; throw e; }
  finally { working = ""; ctx.changed(); syncSoon(0); }
}
export async function useThisOneDrive() {
  if (!await confirmDelete({ title: "Use this OneDrive for your tax papers?", body: "<p>New papers go to the OneDrive this phone is connected to now. Papers already saved stay in the earlier one, and only open while that one is connected.</p>", yes: "Use this one", note: "You can switch back by connecting the earlier OneDrive." })) return;
  await engine.useThisDrive(); problem = null; sendWaiting(); syncSoon(0); ctx.changed();
}

/** The dry run for files from before the LHDN folders: what would go where, nothing changed. */
export async function previewOldFiles() {
  if (!canSync()) throw new Error(connected() ? "Your records are still loading. Try again in a moment." : "Connect OneDrive first.");
  await ctx.loadHistory();
  // Without every older payment, a receipt it shares with a claim could be taken for a tax-only file and moved.
  if (!ctx.historyLoaded()) throw new Error("Your older spending couldn't be loaded. Check your connection and try again.");
  const elsewhere = new Set(ctx.txnDocs().map((d) => d.id));
  const rows = await engine.previewMigration(elsewhere);
  return { rows, table: migrationRows(rows) };
}

// One long job at a time, and never beside a sync (another tab's included).
async function alone(what, fn) {
  const run = async () => {
    working = what;
    try { await engine.rightDrive(); return await fn(); }
    catch (e) { if (e.wrongDrive) problem = { text: e.message, wrongDrive: true }; throw e; }
    finally { working = ""; ctx.changed(); syncSoon(0); }
  };
  const busy = () => { throw new Error("OneDrive is being brought up to date. Try again in a moment."); };
  if (!canSync()) throw new Error(connected() ? "Your records are still loading. Try again in a moment." : "Connect OneDrive first.");
  if (working) busy();
  return navigator.locks ? navigator.locks.request("journal-lhdn", { ifAvailable: true }, (l) => (l ? run() : busy())) : run();
}
/** Moves the rows of a preview the person has just said yes to. → { done, failed, skipped } */
export const moveOldFiles = (rows, onStep) => alone("move", () => engine.migrate(rows, { approved: true, onStep }));
/** Every moved older file back to its old folder and name. → { back, failed } */
export const putBackOldFiles = (onStep) => alone("back", () => engine.rollback({ onStep }));
