// LHDN evidence: folder paths, inside the app's own OneDrive folder (Apps/Our Journal). Pure. Tests: tests/lhdn.test.mjs.
//   Ledger/LHDN/YA2026/Faiz/03 - Medical          a claim's papers
//   Ledger/LHDN/YA2026/Faiz/99 - Pending Review   what isn't classified yet
//   Ledger/LHDN/YA2026/Filing/Faiz                the CSV indexes (indexes.js)
//   Ledger/LHDN/Unassigned/Faiz                   the year itself isn't known
// Nothing is made ahead of time: a folder exists only once a file goes into it.
import { cleanName } from "../docs.js";
import { categoryFolder } from "./categories.js";

export const LHDN = "Ledger/LHDN";
export const FILING = "Filing";
export const isYear = (y) => /^\d{4}$/.test(String(y ?? ""));

/** Each person's folder name from the household's people: { id: "Faiz" }. Two people whose names come out the same
 *  (or clash with Filing) get their place in the household added, so nobody's papers mix. */
export function personFolders(people) {
  const out = {}, seen = new Set([FILING.toLowerCase()]);
  people.forEach((p, i) => {
    const base = cleanName(p.name, 30) || `Person ${i + 1}`;
    let n = base, k = i + 1;
    while (seen.has(n.toLowerCase())) n = `${base} ${k++}`;
    seen.add(n.toLowerCase()); out[p.id] = n;
  });
  return out;
}

/** Where a claim's papers go. person = the claimant's folder name; complete = everything needed to file it is known. */
export function evidenceFolder({ year, person, category, complete = true }, byYear) {
  if (!isYear(year)) return [LHDN, "Unassigned", person].join("/");
  return [LHDN, `YA${year}`, person, categoryFolder(complete ? category : null, year, byYear)].join("/");
}
export const filingFolder = (year, person) => [LHDN, `YA${year}`, FILING, person].join("/");
/** OneDrive treats names as the same whatever their case. */
export const samePath = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
