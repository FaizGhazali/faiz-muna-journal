// LHDN evidence: which folder a claim's papers belong in. Pure. Tests: tests/lhdn.test.mjs.
//
// The id is what records keep and never changes; the folder's words can. A tax case still stores its category as the
// label picked in the form, so RELIEF_OPTIONS maps every label (old ones too) to its id: to reword a label, add the
// new one and keep the old in ALIASES. When LHDN moves things about in a year, add that year to BY_YEAR:
//   BY_YEAR = { 2028: { sports: { no: "06", folder: "Sports & Fitness" }, childcare: { no: "10", folder: "Childcare" } } }
// A year without its own entry uses the newest one before it, so 2029 follows 2028 until something is said.
export const UNSURE = "Not sure yet"; // picked in the form when the category isn't known: the papers wait in Pending Review

const BASE = {
  employment: { no: "01", folder: "Employment" },
  lifestyle: { no: "02", folder: "Lifestyle" },
  medical: { no: "03", folder: "Medical" },
  insurance: { no: "04", folder: "Insurance" },
  education: { no: "05", folder: "Education" },
  sports: { no: "06", folder: "Sports" },
  epf_sspn: { no: "07", folder: "EPF & SSPN" },
  zakat: { no: "08", folder: "Zakat", kind: "rebate" }, // taken off the tax itself, not a relief
  others: { no: "09", folder: "Others" },
};
export const PENDING = { no: "99", folder: "Pending Review" };
export const BY_YEAR = {};

// What the form offers, in order. label → id.
export const RELIEF_OPTIONS = [
  ["Life insurance / takaful", "insurance"], ["Medical and education insurance", "insurance"], ["Medical expenses", "medical"],
  ["Lifestyle", "lifestyle"], ["Education", "education"], ["Sports", "sports"], ["EPF & SSPN", "epf_sspn"], ["Zakat", "zakat"], ["Other", "others"],
];
const ALIASES = {}; // labels no longer offered → id

/** The year's categories by id, with later changes applied. */
export function categoriesFor(year, byYear = BY_YEAR) {
  let out = { ...BASE };
  for (const y of Object.keys(byYear).sort()) if (y <= String(year)) for (const [id, c] of Object.entries(byYear[y])) out = { ...out, [id]: { ...out[id], ...c } };
  return out;
}
/** A form label → its stable id, or null when it isn't one (Not sure yet, blank, something unknown). */
export const categoryId = (label) => RELIEF_OPTIONS.find(([l]) => l === label)?.[1] ?? ALIASES[label] ?? null;
/** "03 - Medical"; the Pending Review folder when the id isn't one of the year's. */
export function categoryFolder(id, year, byYear) {
  const c = (id && categoriesFor(year, byYear)[id]) || PENDING;
  return `${c.no} - ${c.folder}`;
}
export const categoryName = (id, year) => (id && categoriesFor(year)[id]?.folder) || PENDING.folder;
export const isRebate = (id, year) => categoriesFor(year)[id]?.kind === "rebate";
