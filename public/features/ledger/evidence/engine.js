// LHDN evidence: the work itself, one safe step at a time. It talks to OneDrive only through `drive` (graphdrive.js) and
// to the journal only through `store` (store.js), so tests/lhdnengine.test.mjs can break it at every step.
//
// The rules it keeps:
//  · A file's record is written before the file goes up, under an id made when it was picked. A retry finds that record,
//    looks in OneDrive for what the last try left, and carries on; it never sends a second copy.
//  · Nothing is ever put over another file: OneDrive is asked to refuse a taken name, and the next number is used.
//  · A file is known by its drive id + item id. Moving and renaming keep both; what comes back is checked.
//  · A move is written down first (op), so one cut short is finished, not repeated.
//  · No original is ever deleted, and Ledger spending is never written here.
import { newEvidence, wanted, claimsWith, linkOf, noted, compareItem, primaryClaim, factsOf, refOf } from "../../../logic/lhdn/evidence.js";
import { LHDN, FILING, filingFolder, samePath } from "../../../logic/lhdn/folders.js";
import { parseName } from "../../../logic/lhdn/names.js";
import { buildIndexes, indexYears, INDEX_FILES } from "../../../logic/lhdn/indexes.js";
import { inventory, planMigration } from "../../../logic/lhdn/migration.js";
import { fileType, DOCS_MAX } from "../../../logic/docs.js";

export const GONE_AFTER = 7 * 864e5; // a claim missing this long after its file was picked was deleted: the paper is still kept
const TRIES = 50; // names tried when one is taken
const LEASE_MS = 2 * 60000; // one phone writes a year's indexes at a time
// Files just written from something newer than this phone has are left alone, for this long: by then a phone whose reads the
// database has confirmed is up to date, and older facts only mean something was deleted (or a phone's clock is off).
export const FRESH_MS = 2 * 60000;

export async function sha256(blob) {
  const h = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const stop = (message, more) => Object.assign(new Error(message), more);

/** deps: { drive, store, me(), folders() → { person: folder }, now(), newId() } */
export function createEngine({ drive, store, me, folders, now = Date.now, newId = () => crypto.randomUUID(), byYear }) {
  // ---------- whose OneDrive ----------
  // The first OneDrive this person's tax papers go to is written down; any other one is refused until they say so.
  // → its drive id. With earlier tax files on record but none of them here, the first one isn't taken on trust either.
  async function rightDrive() {
    const { driveId } = await drive.identity(), saved = await store.settings();
    if (saved?.driveId) {
      if (saved.driveId !== driveId) throw stop("This phone is connected to a different OneDrive from your tax papers.", { wrongDrive: true });
      return driveId;
    }
    const old = inventory(store.claims(), store.records()).slice(0, 3);
    if (old.length) {
      const found = [];
      for (const o of old) found.push(await drive.item(o.doc.id));
      if (!found.some(Boolean)) throw stop("Your earlier tax papers aren't in this OneDrive.", { wrongDrive: true });
    }
    const claimed = await store.claimDrive(driveId);
    if (claimed.driveId !== driveId) throw stop("This phone is connected to a different OneDrive from your tax papers.", { wrongDrive: true });
    return driveId;
  }
  /** The person said to use the OneDrive that's connected now. What's in the earlier one stays there. */
  async function useThisDrive() { const { driveId } = await drive.identity(); await store.setDrive(driveId); return driveId; }

  // ---------- putting a file up ----------
  const same = async (meta, job) => {
    if (!meta || meta.isFolder || meta.size !== job.size) return false;
    if (meta.sha256) return meta.sha256 === job.sha256;
    return (await sha256(await drive.content(meta.id))) === job.sha256; // OneDrive gave no fingerprint: compare the bytes
  };
  const ownerOf = (itemId, except) => store.records().find((r) => r.itemId === itemId && r.id !== except);

  /** One waiting file. job: { id, key ("taxCases/x"), owner, name, type, size, sha256, docType?, year, heldAt, item? }.
   *  saveJob(patch) keeps progress on this phone. → { evidence, reused } . Throws to be tried again later. */
  async function send(job, blob, saveJob = async () => {}) {
    const self = me();
    if (!self || job.owner !== self) throw stop("These papers belong to someone else on this phone.", { otherPerson: true });
    const claim = await store.claim(job.key);
    if (claim && claim.owner !== self) throw stop("That record isn't yours.", { otherPerson: true });
    if (!claim && now() - (job.heldAt || 0) < GONE_AFTER) throw stop("Its record hasn't been saved yet.", { early: true });
    const driveId = await rightDrive();
    let rec = await store.record(job.id);
    const linked = (itemId) => claim?.docs.some((d) => d.id === itemId);
    if (claim && claim.docs.length >= DOCS_MAX && !(rec?.itemId && linked(rec.itemId))) throw stop(`This record already has ${DOCS_MAX} files.`, { full: true });

    if (!rec) {
      // The same paper is already looked after: use that one, not another copy.
      const twin = store.records().find((r) => r.sha256 === job.sha256 && r.size === job.size && r.itemId && r.driveId === driveId);
      if (twin && await drive.item(twin.itemId)) {
        if (claim) await store.link(job.key, linkOf(twin, fileType(twin.name, twin.mime)), twin.id);
        return { evidence: twin, reused: true };
      }
      rec = newEvidence({ id: job.id, owner: self, claim, file: { name: job.name, type: job.type, size: job.size, ext: job.ext }, sha256: job.sha256, docType: job.docType, records: store.records(), at: now(), year: job.year });
      rec = await store.create(rec); // someone else's try with this id wins
    }
    if (!rec.itemId) {
      const item = await place(rec, claim, job, blob, driveId);
      await saveJob({ item: { id: item.id } });
      rec = await store.patch(rec.id, (r) => ({ itemId: item.id, driveId: item.driveId || driveId, name: item.name, folder: item.folder, url: item.url, want: r.want, upload: "saved",
        check: item.sha256 === job.sha256 ? "verified" : "size", checkedAt: now(), ...noted(r, now(), self, "Added", { to: `${item.folder}/${item.name}` }) }));
    }
    if (claim && !linked(rec.itemId)) {
      const r = await store.link(job.key, linkOf(rec, fileType(rec.name, rec.mime)), rec.id);
      if (r?.full) throw stop(`This record already has ${DOCS_MAX} files.`, { full: true });
    }
    return { evidence: rec, reused: false };
  }

  // Finds the earlier try's file, or uploads. Always ends with an item whose size (and content, when told) is right.
  async function place(rec, claim, job, blob, driveId) {
    if (job.item) { const m = await drive.item(job.item.id); if (await same(m, job)) return m; }
    const spot = wanted({ ...rec, managed: true }, claim ? [claim] : [], folders(), byYear) ?? wantedLoose(rec);
    if (spot.blocked) throw stop("These papers belong to someone else.", { otherPerson: true });
    if (rec.folder) {
      // Tried before: the answer may have been lost after OneDrive had saved it.
      const left = await drive.children(rec.folder) ?? [];
      for (const m of left) if (m.size === job.size && m.name.includes(`_${rec.ref}`) && !ownerOf(m.id, rec.id) && await same(m, job)) return m;
    }
    for (let n = 1; n <= TRIES; n++) {
      const name = spot.name(n), path = `${spot.folder}/${name}`;
      if (store.records().some((r) => r.id !== rec.id && r.itemId && samePath(`${r.folder}/${r.name}`, path))) continue;
      await store.patch(rec.id, () => ({ folder: spot.folder, name, want: spot.want, driveId, updated: now() }));
      let m;
      try { m = await drive.put(path, blob); }
      catch (e) {
        if (e.status !== 409) throw e;
        m = await drive.at(path);
        if (!m || ownerOf(m.id, rec.id) || !(await same(m, job))) continue; // another file has the name
      }
      if (m.size !== job.size || (m.sha256 && m.sha256 !== job.sha256)) throw stop("OneDrive's copy doesn't match the original. It'll be tried again.", {});
      return m;
    }
    throw stop("Too many files share that name.", {});
  }
  const wantedLoose = (rec) => wanted({ ...rec, managed: true }, [{ ...rec, key: "", group: null, excluded: false, docs: [], created: 0, category: null }], folders(), byYear);

  /** A file that's already in this OneDrive for something else (the payment's own receipt): pointed at, never copied or moved. */
  async function reference(key, link) {
    const driveId = await rightDrive(), claim = await store.claim(key), known = store.records().find((r) => r.itemId === link.id);
    if (!claim || claim.owner !== me()) throw stop("That record isn't there.", {});
    if (claim.docs.length >= DOCS_MAX) throw stop(`This record already has ${DOCS_MAX} files.`, { full: true });
    const m = await drive.item(link.id);
    if (!m) throw stop("That file isn't in this OneDrive any more.", { missing: true });
    const rec = known ?? await store.create({ ...newEvidence({ id: `ref_${link.id.replace(/[^A-Za-z0-9]/g, "_")}`, owner: me(), claim, file: { name: m.name, type: "", size: m.size, ext: "" }, sha256: m.sha256 || "", records: store.records(), at: now() }),
      managed: false, itemId: m.id, driveId: m.driveId || driveId, name: m.name, folder: m.folder, url: m.url || link.url || "", upload: "saved", check: m.sha256 ? "verified" : "size", checkedAt: now() });
    await store.link(key, linkOf(rec, fileType(rec.name)), rec.id);
    return rec;
  }

  // ---------- keeping every paper in its place ----------
  /** Papers whose claim now says somewhere else, or whose move was cut short. */
  function misplaced() {
    const claims = store.claims(), dirs = folders();
    return store.records().filter((r) => r.owner === me() && r.itemId && r.managed && r.check !== "missing").map((r) => {
      const w = wanted(r, claimsWith(r.itemId, claims), dirs, byYear);
      return { rec: r, place: w && !w.blocked ? w : null };
    }).filter(({ rec, place }) => rec.op || (place && place.want !== rec.want));
  }
  /** Moves what misplaced() finds. A failure keeps that one for next time and goes on with the rest. */
  async function settle() {
    const jobs = misplaced(), out = { moved: 0, failed: 0, missing: 0 };
    // What a record says about its claim (payer, payment, claims it's on) follows even when the file stays put.
    const claims = store.claims(), moving = new Set(jobs.map((j) => j.rec.id));
    for (const r of store.records()) {
      const on = claimsWith(r.itemId, claims), main = primaryClaim(on);
      if (r.owner !== me() || !main || main.owner !== me() || moving.has(r.id)) continue;
      const facts = { ...factsOf(main, r.docType), keys: on.map((c) => c.key) };
      // A move cut short after its record was saved: the claims' links still say the old place.
      if (on.some((c) => c.docs.some((d) => d.id === r.itemId && (d.name !== r.name || d.folder !== r.folder)))) await store.relink(facts.keys, r.itemId, { name: r.name, folder: r.folder, path: `${r.folder}/${r.name}`, docType: r.docType });
      if (Object.entries(facts).some(([k, v]) => JSON.stringify(v ?? null) !== JSON.stringify(r[k] ?? null))) await store.patch(r.id, () => ({ ...facts, updated: now() }));
    }
    if (!jobs.length) return out;
    const driveId = await rightDrive();
    for (const { rec, place } of jobs) {
      if (rec.driveId && rec.driveId !== driveId) continue; // it's in the OneDrive used before
      try { out[await relocate(rec, place) ? "moved" : "missing"]++; }
      catch (e) { if (e.connect || e.wrongDrive || e.offline) throw e; console.warn("LHDN paper not moved yet", e); out.failed++; }
    }
    return out;
  }
  // → true once it's there, false when OneDrive no longer has it (its record says so; nothing else changes).
  async function relocate(rec, place, op = null, what = "Moved to match its record") {
    const m = await drive.item(rec.itemId);
    if (!m) { await markMissing(rec); return false; }
    if (!place) { await landed(rec, m, null, rec.op ? "Move finished" : what); return true; }
    const from = `${m.folder}/${m.name}`;
    // Cut short after OneDrive had moved it: only the record is behind.
    if (rec.op && samePath(from, rec.op.to) && rec.op.want === place.want) { await landed(rec, m, place, what); return true; }
    let parent = null;
    for (let n = 1; n <= TRIES; n++) {
      const name = place.name(n), path = `${place.folder}/${name}`;
      if (samePath(path, from)) { await landed(rec, m, place, what); return true; }
      if (store.records().some((r) => r.id !== rec.id && r.itemId && samePath(`${r.folder}/${r.name}`, path))) continue;
      await store.patch(rec.id, () => ({ op: { kind: "move", id: op ?? newId(), from, to: path, want: place.want, at: now() }, updated: now() }));
      parent ??= await drive.ensureFolder(place.folder);
      let got;
      try { got = await drive.move(m.id, { parentId: parent.id, name, etag: m.etag }); }
      catch (e) {
        if (e.status === 409) continue;
        if (e.status !== 412) throw e;
        got = await drive.item(m.id); // changed meanwhile, perhaps by the other phone doing the same
        if (!got || !samePath(`${got.folder}/${got.name}`, path)) throw stop("The file changed while it was being moved. It'll be tried again.", {});
      }
      const check = await drive.item(m.id);
      if (!check || got.id !== m.id || check.size !== m.size || !samePath(`${check.folder}/${check.name}`, path)) throw stop("OneDrive hasn't confirmed the move yet.", {});
      await landed(rec, check, place, what, from);
      return true;
    }
    throw stop("Too many files share that name.", {});
  }
  // The record and every claim's link catch up with where the file is.
  async function landed(rec, m, place, what, from = `${rec.folder}/${rec.name}`) {
    const claims = claimsWith(rec.itemId, store.claims()), main = primaryClaim(claims), to = `${m.folder}/${m.name}`;
    const next = await store.patch(rec.id, (r) => ({ folder: m.folder, name: m.name, url: m.url || r.url, op: null, ...(place ? { want: place.want } : {}), ...(main ? { ...factsOf(main, r.docType), keys: claims.map((c) => c.key) } : {}),
      ...(samePath(from, to) ? { updated: now(), rev: (r.rev ?? 0) + 1 } : noted(r, now(), me(), what, { from, to })) }));
    await store.relink(claims.map((c) => c.key), rec.itemId, { name: m.name, folder: m.folder, path: to, ...(m.url ? { url: m.url } : {}), docType: next.docType });
  }
  const markMissing = (rec) => store.patch(rec.id, (r) => ({ check: "missing", checkedAt: now(), op: null, ...(r.check === "missing" ? {} : noted(r, now(), me(), "Not found in OneDrive")) }));

  /** The person corrected what a paper is. Its name follows with the next settle(). */
  const setDocType = (id, docType) => store.patch(id, (r) => (r.docType === docType ? {} : { docType, ...noted(r, now(), me(), `Now ${docType}`) }));

  // ---------- checking against OneDrive ----------
  /** Looks every paper up by its id, takes in moves and renames made in OneDrive itself (they stay as the person left
   *  them until the claim's own details change), says what's missing or changed, and takes back files that are in the
   *  LHDN folders with one of our names but no record. → { ok, moved, missing, changed, recovered, loose: [path] } */
  async function audit() {
    const driveId = await rightDrive(), out = { ok: 0, moved: 0, missing: 0, changed: 0, recovered: 0, loose: [] };
    for (const r of store.records()) {
      if (!r.itemId || r.owner !== me() || (r.driveId && r.driveId !== driveId)) continue;
      const m = await drive.item(r.itemId), c = compareItem(r, m);
      if (c.state === "missing") { await markMissing(r); out.missing++; continue; }
      const check = c.state === "changed" ? "changed" : c.sure ? "verified" : r.check === "verified" ? "verified" : "size";
      if (c.state === "changed") out.changed++; else out[c.state === "ok" ? "ok" : "moved"]++;
      if (samePath(`${c.folder}/${c.name}`, `${r.folder}/${r.name}`) || r.op) { await store.patch(r.id, () => ({ check, checkedAt: now() })); continue; }
      await store.patch(r.id, () => ({ check, checkedAt: now() }));
      await landed({ ...r, op: null }, m, null, c.state === "renamed" ? "Renamed in OneDrive" : "Moved in OneDrive");
    }
    await recover(out, driveId);
    return out;
  }
  async function recover(out, driveId) {
    const mine = folders()[me()], claims = store.claims().filter((c) => c.owner === me()), refs = new Map(claims.map((c) => [refOf(c, store.records()), c]));
    const spots = [];
    for (const y of await drive.children(LHDN) ?? []) {
      if (!y.isFolder) continue;
      const base = `${LHDN}/${y.name}/${mine}`;
      if (y.name === "Unassigned") { spots.push(base); continue; }
      if (/^YA\d{4}$/.test(y.name) && mine !== FILING) for (const k of await drive.children(base) ?? []) if (k.isFolder) spots.push(`${base}/${k.name}`);
    }
    for (const s of spots) for (const m of await drive.children(s) ?? []) {
      if (m.isFolder || store.records().some((r) => r.itemId === m.id)) continue;
      const p = parseName(m.name), wait = store.records().find((r) => !r.itemId && p && r.ref === p.ref && r.size === m.size && (!m.sha256 || r.sha256 === m.sha256));
      const claim = p && refs.get(p.ref);
      if (!claim || (claim.docs.length >= DOCS_MAX)) { out.loose.push(`${m.folder}/${m.name}`); continue; }
      const seen = { itemId: m.id, driveId: m.driveId || driveId, name: m.name, folder: m.folder, url: m.url, upload: "saved", check: m.sha256 ? "verified" : "size", checkedAt: now() };
      let rec;
      if (wait) rec = await store.patch(wait.id, (r) => ({ ...seen, ...noted(r, now(), me(), "Found in OneDrive after an interrupted upload", { to: `${m.folder}/${m.name}` }) }));
      else {
        const base = newEvidence({ id: `found_${m.id.replace(/[^A-Za-z0-9]/g, "_")}`, owner: me(), claim, file: { name: m.name, type: "", size: m.size, ext: p.ext }, sha256: m.sha256 || "", docType: p.docType, records: store.records(), at: now() });
        const w = wanted({ ...base, managed: true }, [claim], folders(), byYear);
        rec = await store.create({ ...base, ...seen, want: w?.want ?? "", ...noted(base, now(), me(), "Found in OneDrive without a record", { to: `${m.folder}/${m.name}` }) });
      }
      await store.link(claim.key, linkOf(rec, fileType(rec.name)), rec.id);
      out.recovered++;
    }
  }

  // ---------- the CSV indexes ----------
  /** Brings one year's CSV files up to date. inputs(year) → buildIndexes()'s arguments. → same | written | behind | busy */
  async function writeIndexes(year, inputs) {
    const built = buildIndexes(inputs), saved = await store.index(year);
    const sums = {};
    for (const n of INDEX_FILES) sums[n] = await sha256(new Blob([built.files[n]]));
    const stale = INDEX_FILES.filter((n) => saved?.files?.[n]?.sha256 !== sums[n]);
    if (!stale.length || (!saved && !built.count)) return "same";
    if ((saved?.mark ?? 0) > built.mark && Math.abs(now() - saved.at) < FRESH_MS) return "behind"; // written from something this phone hasn't seen yet
    const driveId = await rightDrive(), token = newId();
    if (!await store.leaseIndex(year, token, now(), LEASE_MS, saved?.mark ?? 0)) return "busy";
    const folder = filingFolder(year, folders()[me()]);
    try {
      for (const n of stale) {
        const blob = new Blob([built.files[n]], { type: "text/csv" }), was = saved?.driveId === driveId ? saved.files?.[n] : null;
        const m = await writeOne(folder, n, blob, was, sums[n]);
        if (!await store.saveIndexFile(year, token, n, { id: m.id, etag: m.etag, sha256: sums[n], size: blob.size }, { mark: built.mark, driveId, folder, at: now() })) return "busy";
      }
      return "written";
    } finally { await store.releaseIndex(year, token); }
  }
  // Over our own last version only. One that someone changed since (Excel, another phone) is set aside, not lost.
  async function writeOne(folder, name, blob, was, sum) {
    const path = `${folder}/${name}`;
    for (let i = 0; i < 4; i++) {
      try { if (was) return await drive.replace(was.id, blob, was.etag); return await drive.put(path, blob); }
      catch (e) {
        if (was && e.status === 404) { was = null; continue; }
        if (![409, 412].includes(e.status)) throw e;
        const m = was ? await drive.item(was.id) : await drive.at(path);
        if (!m) { was = null; continue; }
        const now1 = m.sha256 || await sha256(await drive.content(m.id));
        if (now1 === sum) return m; // our own write, whose answer was lost
        if (was && now1 === was.sha256) { was = { ...was, etag: m.etag }; continue; } // only opened or moved: still our text
        const d = new Date(now()), stamp = d.toISOString().slice(0, 19).replace(/[T:]/g, "-");
        await drive.move(m.id, { parentId: m.parentId, name: name.replace(/\.csv$/, ` (changed by hand, kept ${stamp}).csv`), etag: m.etag });
        was = null;
      }
    }
    throw stop("The index files couldn't be written. They'll be tried again.", {});
  }
  /** Every year that needs it. inputs(year) as above. → { [year]: result } */
  async function refreshIndexes(inputs, only = null) {
    const out = {};
    for (const y of only ?? indexYears(store.claims(), store.records(), store.indexYears())) out[y] = await writeIndexes(y, inputs(y));
    return out;
  }

  // ---------- older tax files ----------
  /** The dry run: looks, changes nothing. elsewhere: item ids that belong to something else too. */
  async function previewMigration(elsewhere = new Set(), { look = true } = {}) {
    const items = inventory(store.claims(), store.records()), metas = new Map();
    if (look) { await drive.identity(); for (const i of items) metas.set(i.doc.id, await drive.item(i.doc.id)); }
    return planMigration({ items, records: store.records(), folders: folders(), metas, elsewhere, byYear });
  }
  /** Does the plan, one file at a time: each is given a record, moved, checked and ticked off before the next, so it can
   *  stop anywhere and carry on. approved must be true: only the person's own yes (papers.js moveOldFiles) says so. */
  async function migrate(rows, { approved = false, onStep = () => {} } = {}) {
    if (approved !== true) throw stop("Moving older files needs your yes first.", { approval: true });
    const driveId = await rightDrive(), out = { done: 0, failed: 0, skipped: 0 };
    let run = await store.migration();
    for (const row of rows) {
      if (!["move", "adopt"].includes(row.state) || row.owner !== me() || run?.done?.[row.itemId]?.state === "done") { out.skipped++; continue; }
      try {
        const m = await drive.item(row.itemId), claims = claimsWith(row.itemId, store.claims()), c = primaryClaim(claims);
        if (!m || !c) { out.skipped++; continue; }
        // The way back is written down before anything moves; a second go never overwrites where it first was.
        const before = run?.done?.[row.itemId]?.from ?? { folder: m.folder, name: m.name, url: m.url };
        run = await store.migrationStep(row.itemId, { state: "started", from: before, size: m.size, sha256: m.sha256 || "", at: now() });
        const id = `old_${row.itemId.replace(/[^A-Za-z0-9]/g, "_")}`;
        const seen = { itemId: m.id, driveId: m.driveId || driveId, name: m.name, folder: m.folder, url: m.url, managed: true, upload: "saved", check: m.sha256 ? "verified" : "size", checkedAt: now() };
        const base = newEvidence({ id, owner: me(), claim: c, file: { name: before.name, type: "", size: m.size, ext: row.ext }, sha256: m.sha256 || "", docType: row.docType, records: store.records(), at: now() });
        let rec = await store.create({ ...base, ...seen });
        if (!rec.managed) rec = await store.patch(id, () => seen); // put back earlier, and now moved again
        const place = wanted(rec, claims, folders(), byYear);
        if (!place || place.blocked) { out.skipped++; continue; }
        await relocate(rec, place, `migrate_${row.itemId}`, "Moved from the older tax folder");
        const after = await drive.item(row.itemId);
        if (!after || after.size !== m.size || (m.sha256 && after.sha256 !== m.sha256)) throw stop("The file didn't come through the move unchanged.", {});
        run = await store.migrationStep(row.itemId, { state: "done", from: before, to: { folder: after.folder, name: after.name }, size: m.size, sha256: m.sha256 || "", at: now() });
        out.done++; onStep(out);
      } catch (e) { if (e.connect || e.wrongDrive || e.offline) throw e; console.warn("Older tax file not moved", e); out.failed++; }
    }
    return out;
  }
  /** Puts every migrated file back where it was, from the saved map, and lets go of its record. */
  async function rollback({ onStep = () => {} } = {}) {
    await rightDrive();
    const run = await store.migration(), out = { back: 0, failed: 0 };
    for (const [itemId, step] of Object.entries(run?.done ?? {})) {
      if (step.state === "back") continue;
      try {
        const m = await drive.item(itemId), rec = store.records().find((r) => r.itemId === itemId);
        if (!m) { out.failed++; continue; }
        let at = m;
        if (!samePath(`${m.folder}/${m.name}`, `${step.from.folder}/${step.from.name}`)) {
          const parent = await drive.ensureFolder(step.from.folder);
          at = await drive.move(itemId, { parentId: parent.id, name: step.from.name, etag: m.etag });
        }
        await store.relink(claimsWith(itemId, store.claims()).map((c) => c.key), itemId, { name: at.name, folder: at.folder, path: `${at.folder}/${at.name}`, ...(at.url ? { url: at.url } : {}) });
        if (rec) await store.patch(rec.id, (r) => ({ managed: false, folder: at.folder, name: at.name, want: "", op: null, ...noted(r, now(), me(), "Put back where it was") }));
        await store.migrationStep(itemId, { ...step, state: "back", at: now() });
        out.back++; onStep(out);
      } catch (e) { if (e.connect || e.wrongDrive || e.offline) throw e; console.warn("Older tax file not put back", e); out.failed++; }
    }
    return out;
  }

  return { rightDrive, useThisDrive, send, reference, misplaced, settle, setDocType, audit, refreshIndexes, previewMigration, migrate, rollback };
}
