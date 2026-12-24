// LHDN evidence: folders, names, references, indexes and the dry run (logic/lhdn). Made-up people and shops only.
import test from "node:test";
import assert from "node:assert/strict";
import { categoriesFor, categoryFolder, categoryId, RELIEF_OPTIONS, UNSURE } from "../public/logic/lhdn/categories.js";
import { evidenceFolder, filingFolder, personFolders } from "../public/logic/lhdn/folders.js";
import { evidenceName, parseName, namePart, guessDocType, caseRef, DOC_TYPES } from "../public/logic/lhdn/names.js";
import { claimOfCase, claimOfRecord, isClassified, newEvidence, primaryClaim, wanted, compareItem } from "../public/logic/lhdn/evidence.js";
import { buildIndexes, indexYears, INDEX_FILES } from "../public/logic/lhdn/indexes.js";
import { inventory, planMigration, migrationCounts } from "../public/logic/lhdn/migration.js";
import { csvRows, csvText } from "../public/core/csv.js";
import { RELIEFS } from "../public/logic/tax.js";
import { readCase, caseStatus, legacyCases } from "../public/logic/taxcase.js";

const people = [{ id: "p1", name: "Amir" }, { id: "p2", name: "Lina" }], dirs = personFolders(people);
const kase = (o = {}) => ({ id: "c1", owner: "p1", year: "2026", merchant: "Machines", date: "2026-03-15", paidSen: 399900, claimSen: 250000, category: "Lifestyle", disposition: "pending", docs: [], created: 1, updated: 5, ...o });
const F = "Ledger/LHDN/YA2026/Amir";

test("each category has the brief's folder, and every form label has one", () => {
  const want = { employment: "01 - Employment", lifestyle: "02 - Lifestyle", medical: "03 - Medical", insurance: "04 - Insurance", education: "05 - Education", sports: "06 - Sports", epf_sspn: "07 - EPF & SSPN", zakat: "08 - Zakat", others: "09 - Others" };
  for (const [id, f] of Object.entries(want)) assert.equal(evidenceFolder({ year: "2026", person: "Amir", category: id }), `${F}/${f}`);
  assert.equal(filingFolder("2026", "Amir"), "Ledger/LHDN/YA2026/Filing/Amir");
  for (const [l] of RELIEF_OPTIONS) assert.ok(categoriesFor("2026")[categoryId(l)], l);
  assert.deepEqual(RELIEFS, RELIEF_OPTIONS.map((x) => x[0]));
  assert.equal(categoryId(UNSURE), null);
});
test("a year can rename or add folders without changing ids or earlier years", () => {
  const by = { 2028: { sports: { folder: "Sports & Fitness" }, childcare: { no: "10", folder: "Childcare" } } };
  assert.equal(categoryFolder("sports", "2027", by), "06 - Sports");
  assert.equal(categoryFolder("sports", "2029", by), "06 - Sports & Fitness");
  assert.equal(categoryFolder("childcare", "2028", by), "10 - Childcare");
  assert.equal(categoryFolder("childcare", "2027", by), "99 - Pending Review");
});
test("unclassified goes to Pending Review, an unknown year to Unassigned", () => {
  assert.equal(evidenceFolder({ year: "2026", person: "Amir", category: null }), `${F}/99 - Pending Review`);
  assert.equal(evidenceFolder({ year: "2026", person: "Amir", category: "medical", complete: false }), `${F}/99 - Pending Review`);
  assert.equal(evidenceFolder({ year: "", person: "Amir", category: "medical" }), "Ledger/LHDN/Unassigned/Amir");
});
test("people's folders come from their profiles and never collide", () => {
  assert.deepEqual(personFolders([{ id: "a", name: "Sam" }, { id: "b", name: "sam" }, { id: "c", name: "" }, { id: "d", name: "Filing" }]), { a: "Sam", b: "sam 2", c: "Person 3", d: "Filing 4" });
  assert.equal(personFolders([{ id: "a", name: "A/B: C" }]).a, "A B C");
});

test("names match the brief's examples", () => {
  const f = { date: "2026-03-15", merchant: "Machines", amountSen: 399900, docType: "Receipt", ref: "A81F92", ext: "pdf" };
  assert.equal(evidenceName(f), "2026-03-15_Machines_RM3999.00_Receipt_A81F92.pdf");
  assert.equal(evidenceName({ ...f, docType: "Invoice" }), "2026-03-15_Machines_RM3999.00_Invoice_A81F92.pdf");
  assert.equal(evidenceName({ date: "2026-05-20", merchant: "Klinik Sentosa", amountSen: 28000, docType: "Receipt", ref: "B92D45", ext: "jpg" }), "2026-05-20_KlinikSentosa_RM280.00_Receipt_B92D45.jpg");
  assert.equal(evidenceName(f, 2), "2026-03-15_Machines_RM3999.00_Receipt_A81F92_2.pdf");
});
test("what isn't known is said, never made up", () => {
  assert.equal(evidenceName({ date: "", merchant: "", amountSen: null, docType: "Receipt", ref: "A81F92", ext: "" }), "Undated_UnknownIssuer_AmountUnknown_Receipt_A81F92");
  assert.equal(evidenceName({ date: "", merchant: "Maju Insurans", amountSen: null, docType: "Statement", ref: "A81F92", ext: "pdf" }), "Undated_MajuInsurans_NoAmount_Statement_A81F92.pdf");
  assert.equal(evidenceName({ date: "2026-13-45", merchant: "x", amountSen: -5, docType: "nope", ref: "A81F92", ext: "pdf" }), "Undated_X_NoAmount_Other_A81F92.pdf");
});
test("odd characters never reach a file name, other languages do", () => {
  for (const m of ['A/B\\C:D*E?F"G<H>I|J#K%L', "..\\..\\evil", "Kedai_Buku", "O'Brien & Co.", "CON", "  ", "🧾 Resit", "a".repeat(300), "كلينيك", "\u0000x"]) {
    const n = evidenceName({ date: "2026-01-02", merchant: m, amountSen: 100, docType: "Receipt", ref: "A81F92", ext: "pdf" });
    assert.ok(!/[\\/:*?"<>|#%\u0000-\u001f]/.test(n) && !n.includes("..") && n.length < 120, n);
    assert.ok(parseName(n), n);
  }
  assert.equal(namePart("O'Brien & Co."), "OBrienCo");
});
test("a name reads back to its parts", () => {
  for (const [t] of DOC_TYPES) for (const amountSen of [null, 1, 123456]) for (const n of [1, 3]) {
    const p = parseName(evidenceName({ date: "2026-05-20", merchant: "Klinik", amountSen, docType: t, ref: "0A1B2C", ext: "jpeg" }, n));
    assert.deepEqual(p, { date: "2026-05-20", merchant: "Klinik", amountSen, docType: t, ref: "0A1B2C", n, ext: "jpeg" });
  }
  assert.equal(parseName("holiday photo.jpg"), null);
});
test("what a paper is comes from its own name, then what's missing", () => {
  assert.equal(guessDocType({ name: "Invois_123.pdf" }), "Invoice");
  assert.equal(guessDocType({ name: "IMG_1.jpg", need: "Medical letter" }), "MedicalLetter");
  assert.equal(guessDocType({ name: "Penyata tahunan.pdf" }), "Statement");
  assert.equal(guessDocType({ name: "scan.pdf", kind: "ea" }), "EAForm");
  assert.equal(guessDocType({ name: "search.pdf" }), "Receipt");
});
test("references: the same claim always the same, split parts share one, clashes part ways", () => {
  assert.match(caseRef("abc"), /^[0-9A-F]{6}$/);
  assert.equal(caseRef("abc"), caseRef("abc"));
  assert.equal(caseRef("part", "abc"), caseRef("abc"));
  assert.equal(caseRef("legacy:old1"), caseRef("legacy_old1"));
  assert.equal(caseRef("legacy:old1"), caseRef("old1"));
  const first = caseRef("abc"), other = caseRef("abc", null, new Map([[first, "someone-else"]]));
  assert.notEqual(other, first);
  assert.equal(caseRef("abc", null, new Map([[first, "someone-else"], [other, "abc"]])), other);
  assert.ok(new Set(Array.from({ length: 2000 }, (_, i) => caseRef(`case${i}`))).size > 1990);
});

const ev = (claim, o = {}) => ({ ...newEvidence({ id: "e1", owner: "p1", claim, file: { name: "IMG_1.jpg", type: "image/jpeg", size: 9, ext: "jpg" }, sha256: "aa", docType: "Receipt", records: [], at: 1 }), itemId: "i1", ...o });
test("a paper follows its claim: category, year, shop, date, amount, type", () => {
  const at = (o, e = {}) => { const c = claimOfCase(kase({ docs: [{ id: "i1" }], ...o })); return wanted(ev(c, e), [c], dirs); };
  assert.ok(at().want.startsWith(`${F}/02 - Lifestyle/2026-03-15_Machines_RM3999.00_Receipt_`));
  assert.ok(at({ category: "Medical expenses" }).want.startsWith(`${F}/03 - Medical/`));
  assert.ok(at({ year: "2025" }).want.startsWith("Ledger/LHDN/YA2025/Amir/02 - Lifestyle/"));
  assert.ok(at({ merchant: "Kedai Buku" }).want.includes("_KedaiBuku_"));
  assert.ok(at({ date: "" }).want.includes("/Undated_"));
  assert.ok(at({}, { docType: "Invoice" }).want.includes("_Invoice_"));
  assert.ok(at({ category: UNSURE }).want.startsWith(`${F}/99 - Pending Review/`));
  assert.equal(at({ disposition: "excluded" }), null);
  assert.equal(at({}, { managed: false }), null);
});
test("claimant and payer are separate, and another person's claim never pulls a paper across", () => {
  const c = claimOfCase(kase({ payment: "t1", docs: [{ id: "i1" }] }), { id: "t1", spentBy: "p2" });
  assert.deepEqual([c.claimant, c.payer], ["p1", "p2"]);
  assert.ok(wanted(ev(c), [c], dirs).want.startsWith(F));
  assert.deepEqual(wanted(ev(c), [{ ...c, claimant: "p2" }], dirs), { blocked: "claimant" });
});
test("a paper on two claims lives with the split's first one", () => {
  const a = claimOfCase(kase({ id: "b9", group: "b9", created: 9 })), b = claimOfCase(kase({ id: "a1", group: "b9", created: 1 }));
  assert.equal(primaryClaim([b, a]).id, "b9");
  assert.equal(primaryClaim([{ ...a, excluded: true }, b]).id, "a1");
});
test("EA forms go to Employment without an invented date", () => {
  const c = claimOfRecord({ id: "ea-1", person: "p1", year: "2026", taxType: "ea", name: "Syarikat Maju", docs: [] });
  assert.ok(isClassified(c));
  assert.match(wanted({ ...ev(c), docType: "EAForm" }, [c], dirs).want, /YA2026\/Amir\/01 - Employment\/Undated_SyarikatMaju_NoAmount_EAForm_[0-9A-F]{6}\.jpg$/);
});
test("OneDrive's answer against the record", () => {
  const r = { size: 9, sha256: "aa", folder: "F", name: "n" };
  assert.equal(compareItem(r, null).state, "missing");
  assert.equal(compareItem(r, { size: 9, sha256: "bb", folder: "F", name: "n" }).state, "changed");
  assert.equal(compareItem(r, { size: 9, sha256: "aa", folder: "G", name: "n" }).state, "moved");
  assert.equal(compareItem(r, { size: 9, sha256: "", folder: "F", name: "m" }).state, "renamed");
});

test("form: another year needs a tick, an unknown category is allowed but blocks the review", () => {
  const v = { merchant: "M", year: "2026", date: "2025-12-30", paid: "10", category: UNSURE };
  assert.equal(readCase(v).field, "otherYear");
  assert.equal(readCase({ ...v, otherYear: true }).body.year, "2026");
  const s = caseStatus({ ...kase({ category: UNSURE, docs: [{ id: "x" }], disposition: "evidenceOnly", reviewed: true, reviewedRev: 1, rev: 1 }) });
  assert.equal(s.key, "noCategory"); assert.ok(s.open);
  assert.equal(legacyCases([{ id: "r", person: "p1", taxType: "relief", year: "2026", category: "Something old" }], [])[0].category, UNSURE);
});

const inputs = () => {
  const docs = [{ id: "i1", name: "a.pdf", folder: `${F}/02 - Lifestyle` }];
  const a = claimOfCase(kase({ docs })), b = claimOfCase(kase({ id: "c2", group: "c1", category: "Education", claimSen: 100000, docs, updated: 7 })), c = claimOfCase(kase({ id: "c3", merchant: "=HYPERLINK(1)", category: UNSURE, paidSen: 5000, updated: 3 }));
  const more = (x, claimSen, reviewed, missing = "") => ({ ...x, proposedSen: claimSen, status: reviewed ? "Reviewed" : "Not reviewed yet", reviewed, missing, payment: null, paymentNote: "No payment chosen" });
  return { year: "2026", person: "Amir", claims: [more(a, 250000, true), more(b, 100000, false), more(c, 5000, false, "No receipt attached")], records: [ev(a, { name: "a.pdf", folder: `${F}/02 - Lifestyle`, check: "verified", year: "2026", updated: 6 })], ea: [] };
};
test("indexes: four files, every asked-for column, one line per claim with the shared file named on both", () => {
  const { files, mark } = buildIndexes(inputs());
  assert.deepEqual(Object.keys(files), INDEX_FILES);
  assert.equal(mark, 7);
  const rows = csvRows(files["Evidence-Index.csv"]), head = rows[0], col = (n) => head.indexOf(n);
  for (const h of ["Reference number", "Transaction date", "Merchant or issuer", "Original amount RM", "Proposed relief amount RM", "Reviewed relief amount RM", "Relief category", "Document type", "Filename", "Relative folder path", "Review status", "Missing evidence", "Last updated date"]) assert.ok(col(h) >= 0, h);
  assert.equal(rows.filter((r) => r[col("Filename")] === "a.pdf").length, 2);
  assert.equal(rows[1][0], rows[2][0], "split parts share the reference");
  assert.match(rows.find((r) => r[col("Relief category")] === "Lifestyle")[col("Also supports")], /Education \(YA 2026\)/);
  const odd = rows.find((r) => r[4].includes("HYPERLINK")); assert.equal(odd[4][0], "'"); assert.equal(odd[col("Missing evidence")], "No receipt attached");
  const total = csvRows(files["Relief-Summary.csv"]).find((r) => r[0] === "Total");
  assert.deepEqual([total[4], total[5], total[7]], ["3550.00", "2500.00", "1"], "the shared file counts once");
  assert.equal(csvRows(files["Missing-Documents.csv"]).length, 2);
  assert.ok(files["Reconciliation-Report.csv"].includes("In OneDrive, content checked"));
});
test("indexes are the same text whatever order things load in, and say when a file is lost", () => {
  const x = inputs(), y = inputs(); y.claims.reverse(); y.records.reverse();
  assert.deepEqual(buildIndexes(x).files, buildIndexes(y).files);
  y.records[0].check = "missing";
  assert.match(buildIndexes(y).files["Missing-Documents.csv"], /no longer in OneDrive/);
  assert.deepEqual(indexYears([{ year: "2026" }, { year: "" }], [{ year: "2024", managed: true, itemId: "x" }], ["2025"]), ["2024", "2025", "2026"]);
});
test("csvText keeps numbers as numbers and formulas as text", () => {
  assert.equal(csvText([["-5.00", "=1+1", 'a"b', null]]), `"-5.00","'=1+1","a""b",""`);
});

test("dry run: destinations, shared files once, duplicates, missing, left alone", () => {
  const d = (id, name = `${id}.pdf`) => ({ id, name, folder: "Ledger/Income Tax/Amir/2026/Relief evidence", type: "pdf" });
  const cl = [kase({ docs: [d("i1"), d("i2")] }), kase({ id: "c2", group: "c1", category: "Education", created: 2, docs: [d("i1")] }), kase({ id: "c3", merchant: "Buku", category: UNSURE, docs: [d("i3")] }), kase({ id: "c4", disposition: "excluded", docs: [d("i4")] }), kase({ id: "c5", docs: [d("i5"), d("i6")] })].map((c) => claimOfCase(c));
  const items = inventory(cl, []);
  assert.deepEqual(items.map((i) => i.doc.id), ["i1", "i2", "i3", "i4", "i5", "i6"]);
  const meta = (id, sha256) => [id, { id, name: `${id}.pdf`, folder: d(id).folder, size: 5, sha256, driveId: "D" }];
  const args = { items, records: [], folders: dirs, metas: new Map([meta("i1", "s1"), meta("i2", "s1"), meta("i3", "s3"), meta("i4", "s4"), ["i5", null], meta("i6", "s6")]), elsewhere: new Set(["i6"]) };
  const rows = planMigration(args), by = Object.fromEntries(rows.map((r) => [r.itemId, r]));
  assert.deepEqual(rows, planMigration(args), "running it twice says the same");
  assert.equal(by.i1.keys.length, 2);
  assert.equal(by.i1.to.folder, `${F}/02 - Lifestyle`);
  assert.match(by.i2.to.name, /_2\.pdf$/); assert.equal(by.i2.duplicateOf, "i1.pdf");
  assert.equal(by.i3.to.folder, `${F}/99 - Pending Review`);
  assert.deepEqual([by.i1.unsorted, by.i3.unsorted], [undefined, true]);
  assert.deepEqual([by.i4.state, by.i5.state, by.i6.state], ["keep", "missing", "keep"]);
  assert.deepEqual(migrationCounts(rows), { move: 3, adopt: 0, keep: 2, missing: 1, duplicates: 1 });
});
