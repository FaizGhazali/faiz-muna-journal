// Income Tax: a scanned picture on its way to a tax receipt (24 Dec 2026). The scan intake sheet (shell/scanin.js) or
// a new receipt made from a scan hands the picture here. It's kept on this phone first (IndexedDB, shell/onedrive.js
// hold), one job per file, so nothing is lost when OneDrive isn't connected or the connection drops; each job then goes
// up on its own (resumeUploads): the file to Apps › Our Journal › Ledger › Income Tax › <you> › <year> › Relief
// evidence (logic/docs.js docPlan), then its link onto the receipt (`docs`, the same shape as the 📎 sheet's). A job
// whose receipt was deleted meanwhile is dropped. Only your own receipts: they're private to you.
import { doc, getDoc, updateDoc, arrayUnion } from "../../core/fs.js";
import { docPlan, DOCS_MAX } from "../../logic/docs.js";
import { available, connected, connect, hold, heldJobs, onResume, resumeUploads, shrink, upload } from "../../shell/onedrive.js";
import { toast } from "../../core/toast.js";

const KIND = "taxscan";
const GONE_AFTER = 7 * 86400000; // a receipt missing this long after its scan was kept was deleted
let ctx, waitingFor = {}; // case id → files still on this phone

/** c: { db(), me(), name(pid), changed() } */
export function initTaxScan(c) {
  ctx = c;
  onResume(KIND, sendJob);
  countHeld();
}

/** How many scanned files for this receipt are still waiting on this phone. */
export const heldFor = (caseId) => waitingFor[caseId] || 0;
export const scansSaveOnline = () => available();

async function countHeld() {
  const jobs = await heldJobs(KIND), n = {};
  for (const j of jobs) n[j.data?.caseId] = (n[j.data?.caseId] || 0) + 1;
  const changed = JSON.stringify(n) !== JSON.stringify(waitingFor);
  waitingFor = n;
  if (changed) ctx?.changed?.();
}

/** Keeps `blob` for the receipt `c` and sends it as soon as it can. true once it's safely on this phone. */
// after: a promise to wait for before sending (a receipt just made: its own save must reach the journal first).
export async function attachScan(c, blob, after = null) {
  if (!available()) return false; // the demo, or OneDrive not set up: nothing to keep it in
  const key = `${c.id}_${Date.now().toString(36)}`;
  const kept = await hold(KIND, key, { caseId: c.id, heldAt: Date.now(), owner: c.owner, year: c.year, date: c.date || `${c.year}-01-01`, what: c.merchant, type: blob.type || "image/jpeg" }, [blob]);
  if (!kept) return false;
  await countHeld();
  if (connected()) { toast("Saving the scan to your OneDrive…"); Promise.resolve(after).catch(() => {}).then(sendWaiting); }
  else toast("The scan is kept on this phone until OneDrive is connected.", { action: { label: "Connect", run: () => connect(location.hash) } });
  return true;
}
/** Sends whatever is waiting now (after connecting, or Try again). */
export function sendWaiting() { const r = resumeUploads(); (r || Promise.resolve()).then(countHeld); }

// One waiting job: upload, then link. Throws (keeps the job) on any failure but a deleted receipt.
async function sendJob(data, files) {
  const ref = doc(ctx.db(), "taxCases", data.caseId), snap = await getDoc(ref);
  // A receipt not there (yet): dropped only once it's clearly been deleted, never while its own save may still be on its way.
  if (!snap.exists()) throw Object.assign(new Error("not there"), { gone: Date.now() - (data.heldAt || 0) > GONE_AFTER });
  if (snap.data().owner !== ctx.me()) throw Object.assign(new Error("not yours"), { gone: true });
  const c = snap.data();
  if ((c.docs?.length || 0) >= DOCS_MAX) throw new Error("full"); // kept: never drop a picture; it waits until a file is removed
  const file = files[0], name = `scan.${/pdf/.test(data.type) ? "pdf" : "jpg"}`;
  const spec = { file: { name, type: data.type }, date: data.date, kind: "relief", what: data.what, person: ctx.name(data.owner) };
  let plan = docPlan(spec), blob = file;
  if (plan.shrink) { blob = await shrink(file); if (blob === file) plan = docPlan({ ...spec, asIs: true }); }
  const item = await upload(blob, plan.path);
  await updateDoc(ref, { docs: arrayUnion({ ...item, folder: plan.folder, type: plan.type, at: Date.now(), by: ctx.me(), from: "scan" }), updated: Date.now() });
  toast(`Saved to OneDrive: ${item.name}`);
  setTimeout(countHeld, 0);
}
