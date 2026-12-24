// LHDN evidence: the four CSV files kept beside the papers (Ledger/LHDN/YA2026/Filing/Faiz), so the year still makes
// sense with only OneDrive open. Pure. Tests: tests/lhdn.test.mjs.
// They're worked out whole from the claims and records each time and hold no "made at" time, so the same facts always
// give the same files (that's how engine.js knows nothing needs writing). `mark` = the newest change they include.
import { csvText } from "../../core/csv.js";
import { categoriesFor, categoryName, isRebate } from "./categories.js";
import { docTypeLabel } from "./names.js";
import { claimsWith, refOf } from "./evidence.js";

export const INDEX_FILES = ["Evidence-Index.csv", "Relief-Summary.csv", "Missing-Documents.csv", "Reconciliation-Report.csv"];
const rm = (sen) => (Number.isSafeInteger(sen) ? (sen / 100).toFixed(2) : "");
const day = (ms) => { if (!ms) return ""; const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** claims: the year's claims, each with { …claimOf*, proposedSen, status (words), reviewed, missing (words, "" = none),
 *  payment: { date, what, amountSen } | null, paymentNote }. records: every evidence record of the owner's.
 *  ea: [{ employer, item, payslipSen, eaSen }]. → { files: { name: csv text }, mark, count } */
export function buildIndexes({ year, person, claims, records, ea = [] }) {
  const byItem = new Map(records.filter((r) => r.itemId).map((r) => [r.itemId, r]));
  const rows = [...claims].filter((c) => c.year === year)
    .sort((a, b) => (a.date || `${a.year}-00`).localeCompare(b.date || `${b.year}-00`) || a.key.localeCompare(b.key));
  const loose = records.filter((r) => r.itemId && r.managed && r.year === year && !claimsWith(r.itemId, claims).length);
  const cat = (c) => (c.category ? `${categoryName(c.category, year)}` : "Not sure yet");
  const papers = (c) => c.docs.map((d) => ({ d, r: byItem.get(d.id) }));
  const lost = (c) => papers(c).filter((p) => p.r?.check === "missing").length;
  const gaps = (c) => [c.missing, lost(c) ? `${lost(c)} ${lost(c) === 1 ? "file is" : "files are"} no longer in OneDrive` : ""].filter(Boolean).join("; ");

  const index = [["Reference number", "Person", "Year of assessment", "Transaction date", "Merchant or issuer", "Original amount RM", "Proposed relief amount RM", "Reviewed relief amount RM", "Relief category",
    "Document", "Document type", "Filename", "Relative folder path", "Review status", "Missing evidence", "Also supports", "Original filename", "Last updated date", "Evidence ID"]];
  for (const c of rows) {
    const p = papers(c), n = Math.max(1, p.length), ref = refOf(c, records);
    for (let i = 0; i < n; i++) {
      const { d, r } = p[i] ?? {}, first = i === 0;
      const also = d ? claimsWith(d.id, claims).filter((x) => x.key !== c.key).map((x) => `${x.category ? categoryName(x.category, x.year) : "Not sure yet"} (YA ${x.year})`).join("; ") : "";
      // Amounts only on a claim's first line, so adding a column up counts each claim once.
      index.push([ref, person, year, c.date || (c.kind === "ea" ? "Whole year" : "Not known"), c.merchant, first ? rm(c.amountSen) : "", first && !c.excluded && c.kind !== "ea" ? rm(c.proposedSen) : "", first && c.reviewed && !c.excluded ? rm(c.proposedSen) : "", cat(c),
        d ? `${i + 1} of ${p.length}` : "None", d ? docTypeLabel(r?.docType ?? d.docType ?? (c.kind === "ea" ? "EAForm" : "Receipt")) : "", d?.name ?? "", d ? (r?.folder || d.folder || String(d.path ?? "").split("/").slice(0, -1).join("/")) : "",
        c.status, first ? gaps(c) : "", also, r?.originalName ?? "", day(Math.max(c.updated || 0, r?.updated || 0)), r?.id ?? d?.ev ?? ""]);
    }
  }
  for (const r of loose) index.push([r.ref, person, year, r.date || "Not known", r.merchant, "", "", "", r.category ? categoryName(r.category, year) : "Not sure yet", "1 of 1", docTypeLabel(r.docType), r.name, r.folder,
    "Not on any claim", "", "", r.originalName, day(r.updated), r.id]);

  const money = rows.filter((c) => c.kind !== "ea"), counted = money.filter((c) => !c.excluded);
  const sum = (list, f) => list.reduce((n, c) => n + (Number.isSafeInteger(f(c)) ? f(c) : 0), 0);
  const line = (name, kind, list) => [name, kind, list.length, rm(sum(list, (c) => c.amountSen)), rm(sum(list, (c) => c.proposedSen)), rm(sum(list.filter((c) => c.reviewed), (c) => c.proposedSen)),
    list.filter((c) => !c.reviewed).length, new Set(list.flatMap((c) => c.docs.map((d) => d.id))).size, list.filter((c) => gaps(c)).length];
  const summary = [["Relief category", "Kind", "Claims", "Original amount RM", "Proposed RM", "Reviewed RM", "Claims still to review", "Documents", "Claims with something missing"]];
  for (const [id, x] of Object.entries(categoriesFor(year)).sort((a, b) => a[1].no.localeCompare(b[1].no))) {
    const list = counted.filter((c) => c.category === id); if (list.length) summary.push(line(x.folder, isRebate(id, year) ? "Rebate" : "Relief", list));
  }
  const unsure = counted.filter((c) => !categoriesFor(year)[c.category]); if (unsure.length) summary.push(line("Not sure yet", "", unsure));
  summary.push(line("Total", "", counted));
  const out = money.filter((c) => c.excluded); if (out.length) summary.push(["Marked not for tax (not in the total)", "", out.length, rm(sum(out, (c) => c.amountSen)), "", "", "", new Set(out.flatMap((c) => c.docs.map((d) => d.id))).size, ""]);
  summary.push(["Relief limits are not applied. Check LHDN's list for the year before filing."]);

  const missing = [["Reference number", "Transaction date", "Merchant or issuer", "Original amount RM", "Relief category", "What is missing", "Review status", "Last updated date"]];
  for (const c of rows) if (!c.excluded && gaps(c)) missing.push([refOf(c, records), c.date || "Not known", c.merchant, rm(c.amountSen), cat(c), gaps(c), c.status, day(c.updated)]);

  const recon = [["Check", "Reference number", "Item", "Date", "Document or EA amount RM", "Ledger amount RM", "Difference RM", "Result"]];
  for (const c of money) if (!c.excluded) recon.push(["Payment", refOf(c, records), c.merchant, c.payment?.date || c.date || "Not known", rm(c.amountSen), rm(c.payment?.amountSen),
    c.payment && Number.isSafeInteger(c.amountSen) ? rm(c.amountSen - c.payment.amountSen) : "", c.paymentNote]);
  for (const r of ea) recon.push(["EA form", "", `${r.employer}: ${r.item}`, "Whole year", rm(r.eaSen), rm(r.payslipSen), r.eaSen != null && r.payslipSen != null ? rm(r.eaSen - r.payslipSen) : "",
    r.eaSen == null ? "EA form not entered" : r.payslipSen == null ? "Payslips not complete" : r.eaSen === r.payslipSen ? "Matches" : "Different"]);
  const RESULT = { verified: "In OneDrive, content checked", size: "In OneDrive, size checked", missing: "Not found in OneDrive", changed: "Content changed since it was added", "": "Not checked yet" };
  for (const r of records.filter((x) => x.itemId && (x.year === year || rows.some((c) => c.docs.some((d) => d.id === x.itemId)))).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)))
    recon.push(["Document", r.ref, r.name, day(r.checkedAt), "", "", "", RESULT[r.check] ?? RESULT[""]]);

  const text = [index, summary, missing, recon].map((r) => "\ufeff" + csvText(r) + "\r\n");
  const mark = Math.max(0, ...rows.map((c) => c.updated || 0), ...records.filter((r) => r.year === year).map((r) => r.updated || 0));
  return { files: Object.fromEntries(INDEX_FILES.map((n, i) => [n, text[i]])), mark, count: rows.length + loose.length };
}
/** The years that need indexes: any with a claim or a paper, or one that already has its files. */
export const indexYears = (claims, records, written) => [...new Set([...claims.map((c) => c.year), ...records.filter((r) => r.managed && r.itemId).map((r) => r.year), ...written])].filter((y) => /^\d{4}$/.test(y ?? "")).sort();
