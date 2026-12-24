// LHDN evidence: older tax files (Ledger/Income Tax/…, from before the LHDN folders) → where they'd go. Pure: this only
// plans and describes; engine.js migrate() does it, and only when told to. Tests: tests/lhdn.test.mjs.
import { claimsWith, primaryClaim, placeFor, factsOf, isClassified, refOf } from "./evidence.js";
import { guessDocType, evidenceExt } from "./names.js";
import { samePath } from "./folders.js";

const TYPES = { pdf: "application/pdf" };
/** The files on tax claims that no evidence record looks after yet, once each however many claims share one. */
export function inventory(claims, records) {
  // One put back by a rollback (managed false, id old_…) may be moved again; a referenced payment receipt never is.
  const known = new Set(records.filter((r) => r.itemId && (r.managed || !r.id.startsWith("old_"))).map((r) => r.itemId)), seen = new Map();
  for (const c of claims) for (const d of c.docs) {
    if (!d.id || known.has(d.id)) continue;
    if (!seen.has(d.id)) seen.set(d.id, { doc: d, claims: claimsWith(d.id, claims) });
  }
  return [...seen.values()].sort((a, b) => a.doc.id.localeCompare(b.doc.id));
}

/** The dry run. metas: Map item id → what OneDrive says ({ name, folder, size, sha256, driveId }) | null (not found);
 *  an id not in the map wasn't looked up. elsewhere: item ids also on something that isn't tax (a payment's own
 *  receipt), which stay where they are. → rows, in a fixed order, so running it twice says the same. */
export function planMigration({ items, records, folders, metas = new Map(), elsewhere = new Set(), byYear }) {
  const used = new Set(records.filter((r) => r.itemId).map((r) => `${r.folder}/${r.name}`.toLowerCase())), bySum = new Map();
  return items.map(({ doc: d, claims }) => {
    const c = primaryClaim(claims), meta = metas.get(d.id), looked = metas.has(d.id);
    const from = { folder: meta?.folder ?? d.folder ?? String(d.path ?? "").split("/").slice(0, -1).join("/"), name: meta?.name ?? d.name };
    const docType = guessDocType({ name: from.name, need: c.need, kind: c.kind });
    const row = { itemId: d.id, keys: claims.map((x) => x.key), owner: c.owner, from, to: null, docType, note: "", state: "move", size: meta?.size ?? d.size ?? 0, sha256: meta?.sha256 ?? "", ref: refOf(c, records), ext: evidenceExt(from.name, TYPES[d.type] ?? "") };
    if (elsewhere.has(d.id)) return { ...row, state: "keep", note: "Also a Ledger receipt: stays where it is" };
    if (looked && !meta) return { ...row, state: "missing", note: "Not found in this OneDrive" };
    if (c.excluded) return { ...row, state: "keep", note: "Marked not for tax" };
    const place = placeFor({ ...factsOf(c, docType), owner: c.owner, ref: row.ref, ext: row.ext }, folders, isClassified(c), byYear);
    let n = 1; while (used.has(`${place.folder}/${place.name(n)}`.toLowerCase())) n++;
    row.to = { folder: place.folder, name: place.name(n), want: place.want };
    used.add(`${row.to.folder}/${row.to.name}`.toLowerCase());
    if (samePath(`${from.folder}/${from.name}`, `${row.to.folder}/${row.to.name}`)) { row.state = "adopt"; row.note = "Already in the right place"; }
    if (!isClassified(c)) row.unsorted = true, row.note = "Category or year not known: goes to Pending Review";
    // The same content twice is two files with one job. Both are kept; the second is only pointed out.
    if (row.sha256) { const twin = bySum.get(row.sha256); if (twin) { row.duplicateOf = twin; row.note = `Same content as ${twin}`; } else bySum.set(row.sha256, from.name); }
    return row;
  });
}
export const migrationCounts = (rows) => rows.reduce((n, r) => ({ ...n, [r.state]: (n[r.state] ?? 0) + 1, duplicates: (n.duplicates ?? 0) + !!r.duplicateOf }), { move: 0, adopt: 0, keep: 0, missing: 0, duplicates: 0 });
export const migrationRows = (rows) => [["Action", "Reference number", "Current folder", "Current filename", "New folder", "New filename", "Claims it supports", "Note", "OneDrive item ID"],
  ...rows.map((r) => [{ move: "Move", adopt: "Keep in place", keep: "Leave alone", missing: "Not found" }[r.state], r.ref, r.from.folder, r.from.name, r.to?.folder ?? "", r.to?.name ?? "", r.keys.length, r.note, r.itemId])];
