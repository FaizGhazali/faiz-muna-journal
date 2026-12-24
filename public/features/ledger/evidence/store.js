// LHDN evidence: what the journal remembers, for engine.js. Two collections, both only their owner's (firestore.rules):
//   taxEvidence/{evidenceId}      one record per original paper (logic/lhdn/evidence.js)
//   taxStore/{person}             { owner, kind: "drive", driveId, history: [{ driveId, at }], updated }   whose OneDrive
//   taxStore/{person}_{YA}        { owner, kind: "index", year, mark, driveId, folder, files: { <name>: { id, etag, sha256, size } }, lease: { token, until } | null, at, updated }
//   taxStore/{person}_migration   { owner, kind: "migration", done: { <item id>: { state: started | done | back, from, to?, size, sha256, at } }, updated }
// Every write is a transaction, so a retry or the other phone never undoes something newer. Ledger spending is never
// touched: only the claims' own `docs` links are (taxCases, and the old relief / EA rows in ledgerIncome).
import { collection, doc, query, where, onSnapshot, getDoc, runTransaction } from "../../../core/fs.js";
import { DOCS_MAX } from "../../../logic/docs.js";

const LINKED = ["taxCases", "ledgerIncome"];

/** deps: { db(), me(), claims() (live list), claimOf(col, id, data) → claim, changed() } */
export function createStore({ db, me, claims, claimOf, changed = () => {} }) {
  let records = [], kept = {}, state = { records: "loading", kept: "loading" }, unsubs = [], owner = null;
  const recRef = (id) => doc(db(), "taxEvidence", id), keepRef = (id) => doc(db(), "taxStore", id);
  const keyRef = (key) => { const [col, id] = key.split("/"); if (!LINKED.includes(col)) throw new Error("not a tax claim"); return doc(db(), col, id); };
  // What was just written counts at once, before the listener says so (the next step may need it).
  const seen = (rec) => { records = [...records.filter((r) => r.id !== rec.id), rec]; return rec; };
  const seenKept = (id, data) => { kept = { ...kept, [id]: data }; return data; };

  function start() {
    const pid = me();
    if (!pid) return stop();
    if (owner === pid && unsubs.length) return;
    stop(); owner = pid;
    const listen = (name, key, take) => unsubs.push(onSnapshot(query(collection(db(), name), where("owner", "==", pid)), { includeMetadataChanges: true }, (s) => {
      take(s.docs.map((d) => ({ id: d.id, ...d.data() })));
      state[key] = s.metadata?.fromCache ? "cache" : "ready"; changed();
    }, (e) => { console.error(`LHDN papers couldn't read ${name}`, e); state[key] = "failed"; changed(); }));
    listen("taxEvidence", "records", (x) => { records = x; });
    listen("taxStore", "kept", (x) => { kept = Object.fromEntries(x.map((d) => [d.id, d])); });
  }
  function stop() { unsubs.forEach((u) => u()); unsubs = []; records = []; kept = {}; owner = null; state = { records: "loading", kept: "loading" }; }

  const tx = (fn) => runTransaction(db(), fn);
  const keep = (id, fn) => tx(async (t) => {
    const ref = keepRef(id), s = await t.get(ref), cur = s.exists() ? s.data() : null, next = fn(cur);
    if (!next) return { cur };
    const data = { ...cur, ...next, owner: me(), updated: Date.now() };
    t.set(ref, data); return { cur, data };
  }).then((r) => { if (r.data) seenKept(id, { id, ...r.data }); return r; });

  return {
    start, stop, changed,
    ready: () => state.records === "ready" && state.kept === "ready",
    failed: () => state.records === "failed" || state.kept === "failed",
    records: () => records, claims,
    async record(id) { const s = await getDoc(recRef(id)); return s.exists() ? seen({ id, ...s.data() }) : null; },
    /** Written only if that id isn't there yet; returns whichever is saved. */
    create: (rec) => tx(async (t) => {
      const { id, ...data } = rec, s = await t.get(recRef(id));
      if (s.exists()) return { id, ...s.data() };
      t.set(recRef(id), data); return rec;
    }).then(seen),
    patch: (id, fn) => tx(async (t) => {
      const s = await t.get(recRef(id)); if (!s.exists()) throw new Error("no such paper");
      const cur = { id, ...s.data() }, p = fn(cur);
      if (Object.keys(p).length) t.update(recRef(id), p);
      return { ...cur, ...p };
    }).then(seen),

    async claim(key) { const s = await getDoc(keyRef(key)); const [col, id] = key.split("/"); return s.exists() ? claimOf(col, id, s.data()) : null; },
    /** Puts a paper's link on a claim, once per file. */
    link: (key, link) => tx(async (t) => {
      const ref = keyRef(key), s = await t.get(ref); if (!s.exists()) return { gone: true };
      const docs = s.data().docs ?? [];
      if (docs.some((d) => d.id === link.id)) return { ok: true };
      if (docs.length >= DOCS_MAX) return { full: true };
      t.update(ref, { docs: [...docs, link], updated: Date.now() }); return { ok: true };
    }),
    /** The same links after a move or rename. The claim's revision and review stay: the paper is the same one. */
    async relink(keys, itemId, patch) {
      for (const key of keys) await tx(async (t) => {
        const ref = keyRef(key), s = await t.get(ref); if (!s.exists()) return;
        const docs = s.data().docs ?? [];
        const next = docs.map((d) => (d.id === itemId ? { ...d, ...patch } : d));
        if (JSON.stringify(next) !== JSON.stringify(docs)) t.update(ref, { docs: next });
      });
    },

    async settings() { const id = me(), s = await getDoc(keepRef(id)); return s.exists() ? s.data() : null; },
    claimDrive: (driveId) => keep(me(), (cur) => (cur?.driveId ? null : { kind: "drive", driveId, history: [{ driveId, at: Date.now() }] })).then((r) => r.data ?? r.cur),
    setDrive: (driveId) => keep(me(), (cur) => ({ kind: "drive", driveId, history: [...(cur?.history ?? []), { driveId, at: Date.now() }].slice(-20) })).then((r) => r.data),

    async index(year) { const s = await getDoc(keepRef(`${me()}_${year}`)); return s.exists() ? s.data() : null; },
    indexYears: () => Object.values(kept).filter((k) => k.kind === "index").map((k) => k.year),
    indexState: (year) => kept[`${me()}_${year}`] ?? null,
    /** One writer at a time, and only over the version it compared itself with (seen = that version's mark). */
    leaseIndex: (year, token, at, ms, seen) => keep(`${me()}_${year}`, (cur) => ((cur?.lease && cur.lease.token !== token && cur.lease.until > at) || (cur?.mark ?? 0) !== seen ? null
      : { kind: "index", year, mark: cur?.mark ?? 0, files: cur?.files ?? {}, lease: { token, until: at + ms } })).then((r) => !!r.data),
    saveIndexFile: (year, token, name, file, more) => keep(`${me()}_${year}`, (cur) => (cur?.lease?.token !== token ? null : { ...more, files: { ...cur.files, [name]: file } })).then((r) => !!r.data),
    releaseIndex: (year, token) => keep(`${me()}_${year}`, (cur) => (cur?.lease?.token !== token ? null : { lease: null })),

    /** How many older files are in their new place now (moved, and not put back since). */
    migrated: () => Object.values(kept[`${me()}_migration`]?.done ?? {}).filter((x) => x.state !== "back").length,
    async migration() { const s = await getDoc(keepRef(`${me()}_migration`)); return s.exists() ? s.data() : null; },
    migrationStep: (itemId, step) => keep(`${me()}_migration`, (cur) => ({ kind: "migration", done: { ...(cur?.done ?? {}), [itemId]: step } })).then((r) => r.data),
  };
}
