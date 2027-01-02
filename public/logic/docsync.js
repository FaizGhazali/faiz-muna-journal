// Where each Ledger file is (2 Jan 2027, "it shouldn't just drop the file when OneDrive isn't linked yet"): a file chosen
// for an entry is kept on this phone first (shell/onedrive.js hold(), kind LEDGER_KIND) and goes to OneDrive from there,
// so a lapsed Microsoft sign-in never loses it. Pure: no DOM, no network. Tests: tests/docsync.test.mjs.
//
// An entry's files are Synced (linked on the entry, `docs`), Pending (kept on this phone, waiting for OneDrive) or
// Failed (kept on this phone, the last try was refused: the reason is saved on the job as `error`).

export const LEDGER_KIND = "ledger-docs";
export const SYNC_LABEL = { synced: "Synced", pending: "Pending", failed: "Failed", none: "No file" };

/** The waiting job's key: which entry it belongs to, then the file's own id. */
export const jobKey = (coll, id, fileId) => `${coll}/${id}/${fileId}`;

/** The jobs waiting for one entry. jobs: [{ id, data: { coll, id, … } }] as heldJobs() gives them. */
export const jobsFor = (jobs = [], coll, id) => jobs.filter((j) => j.data?.coll === coll && j.data?.id === id);

/** An entry's state: failed if any waiting file was refused, pending if any waits, synced if it has links, else none. */
export function syncState(docs = [], jobs = []) {
  if (jobs.some((j) => j.data?.error)) return "failed";
  if (jobs.length) return "pending";
  return docs?.length ? "synced" : "none";
}

/** What to do with the file already at the planned place: "linked" (this entry links it: nothing to do), "reuse" (the
 *  same file went up before and its link didn't save: link it, no second copy) or "upload" (nothing there, or another
 *  file that only shares the name: OneDrive puts this one beside it). */
export function uploadStep(existing, size, docs = []) {
  if (!existing) return "upload";
  if (docs.some((d) => d.id === existing.id)) return "linked";
  return existing.size === size ? "reuse" : "upload";
}

/** Salary entries of `year` (by Date received) for `person` with no payslip linked and none waiting on this phone,
 *  oldest first: the ones to ask for. */
export function missingPayslips(incomes = [], jobs = [], { person, year }) {
  return incomes
    .filter((x) => x.kind === "salary" && x.person === person && String(x.date).startsWith(`${year}-`))
    .filter((x) => !(x.docs?.length) && !jobsFor(jobs, "ledgerIncome", x.id).length)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}
