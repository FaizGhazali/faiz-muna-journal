// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { jobKey, jobsFor, syncState, uploadStep, missingPayslips, SYNC_LABEL } from "../public/logic/docsync.js";
import { docPlan } from "../public/logic/docs.js";

const job = (coll, id, extra = {}) => ({ id: `ledger-docs:${jobKey(coll, id, "f1")}`, data: { coll, id, name: "p.pdf", ...extra } });

test("an entry is Synced, Pending, Failed or has no file", () => {
  assert.equal(syncState([], []), "none");
  assert.equal(syncState([{ id: "A" }], []), "synced");
  assert.equal(syncState([], [job("ledgerIncome", "i1")]), "pending");
  assert.equal(syncState([{ id: "A" }], [job("ledgerIncome", "i1")]), "pending"); // a second file still waiting
  assert.equal(syncState([], [job("ledgerIncome", "i1"), job("ledgerIncome", "i1", { error: "Your OneDrive is full." })]), "failed");
  assert.deepEqual(Object.keys(SYNC_LABEL), ["synced", "pending", "failed", "none"]);
});

test("waiting files belong to their own entry only", () => {
  const jobs = [job("ledgerIncome", "i1"), job("ledgerIncome", "i2"), job("ledgerTxns", "i1")];
  assert.equal(jobsFor(jobs, "ledgerIncome", "i1").length, 1);
  assert.equal(jobsFor(jobs, "ledgerTxns", "i1").length, 1);
  assert.equal(jobsFor(jobs, "ledgerIncome", "i3").length, 0);
  assert.equal(jobKey("ledgerIncome", "i1", "abc"), "ledgerIncome/i1/abc");
});

test("a retry never sends a second copy", () => {
  assert.equal(uploadStep(null, 100, []), "upload"); // nothing there yet
  assert.equal(uploadStep({ id: "X", size: 100 }, 100, [{ id: "X" }]), "linked"); // already on the entry
  assert.equal(uploadStep({ id: "X", size: 100 }, 100, []), "reuse"); // went up, the link didn't save
  assert.equal(uploadStep({ id: "X", size: 90 }, 100, []), "upload"); // another file with the name: OneDrive puts this beside it
});

test("salaries with no payslip: linked or waiting ones are not asked for, other people's and other years left out", () => {
  const incomes = [
    { id: "nov", person: "p1", kind: "salary", date: "2026-11-25", docs: [{ id: "A" }] },
    { id: "dec25", person: "p1", kind: "salary", date: "2026-12-25", docs: [] },
    { id: "dec31", person: "p1", kind: "salary", date: "2026-12-31" },
    { id: "side", person: "p1", kind: "side", date: "2026-12-20" },
    { id: "hers", person: "p2", kind: "salary", date: "2026-12-25" },
    { id: "jan", person: "p1", kind: "salary", date: "2027-01-25" },
  ];
  assert.deepEqual(missingPayslips(incomes, [], { person: "p1", year: 2026 }).map((x) => x.id), ["dec25", "dec31"]);
  assert.deepEqual(missingPayslips(incomes, [job("ledgerIncome", "dec31")], { person: "p1", year: 2026 }).map((x) => x.id), ["dec25"]);
  assert.deepEqual(missingPayslips(incomes, [], { person: "p1", year: 2027 }).map((x) => x.id), ["jan"]);
});

test("a payslip is named YYYY-MM-DD - employer - Payslip.pdf in the person's Payslips folder", () => {
  const plan = docPlan({ income: true, file: { name: "Dec.pdf", type: "application/pdf" }, date: "2026-12-25", kind: "salary",
    what: "SWIFT SOLUTIONS MSC SDN BHD", amountSen: 123400, person: "Faiz" });
  assert.equal(plan.name, "2026-12-25 - SWIFT SOLUTIONS MSC SDN BHD - Payslip.pdf");
  assert.equal(plan.folder, "Ledger/Income/Faiz/2026/Payslips");
  assert.equal(plan.shrink, false); // a PDF goes up exactly as it is
});
