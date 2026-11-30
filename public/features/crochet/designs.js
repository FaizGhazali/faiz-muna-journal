// The family's crochet designs, live from the private database: crochetDesigns/{design id} → the whole tutorial as data
// (its rounds, words and drawings, see logic/crochetfile.js) plus by, created, updated. Only the family can read them
// (firestore.rules), so nothing of a tutorial is in the site's files: visitors and the demo only have peeks.js.
// A design comes in, or is replaced, by loading a pattern file (made by tools/patterns.js). Shared by both people.
import { collection, doc, setDoc, onSnapshot } from "../../core/fs.js";
import { designProblems, readPatternFile } from "../../logic/crochetfile.js";

let db, commit, me;
let list = null, unsub = null; // null = not loaded yet
const subs = new Set();

export function initDesigns(o) { ({ db, commit, me } = o); }
export function startDesigns() {
  stopDesigns();
  unsub = onSnapshot(collection(db, "crochetDesigns"), (snap) => {
    if (snap.metadata.fromCache && !snap.docs.length) return; // offline before they were ever fetched: not known yet
    const all = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
    // What's shown goes into the page, so a design that isn't whole and safe is left out (it can be loaded again).
    list = all.filter((d) => { const wrong = designProblems(d); if (wrong.length) console.warn("Crochet design left out", wrong); return !wrong.length; })
      .sort((a, b) => (b.created || 0) - (a.created || 0) || a.name.localeCompare(b.name));
    subs.forEach((fn) => fn());
  }, () => {});
}
export function stopDesigns() { unsub?.(); unsub = null; list = null; }

export const designs = () => list;
export const designsChanged = (fn) => subs.add(fn);

/** Takes in a pattern file: { names, problems }. Nothing is saved unless the whole file is right. */
export async function addDesigns(file) {
  let raw = "";
  try { raw = await file.text(); } catch (_) { /* unreadable: said below */ }
  const { designs: found, problems } = readPatternFile(raw);
  if (problems.length) return { names: [], problems };
  const now = Date.now();
  for (const [i, d] of found.entries()) {
    const was = list?.find((x) => x.id === d.id), { id, ...body } = d;
    await commit(() => setDoc(doc(db, "crochetDesigns", id), { ...body, by: me(), created: was?.created || now - i, updated: now })); // the file's first design lists first
  }
  return { names: found.map((d) => d.name), problems: [] };
}
