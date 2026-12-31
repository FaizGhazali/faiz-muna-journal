// Documents: the work behind the pop-up (documentsui.js), one safe step at a time. A file is kept on this phone first
// (the upload queue, shell/onedrive.js), goes up to "To sort", and sorting moves that same file: never a second copy.
// Everything comes in as arguments, so the tests run it on a pretend OneDrive (tests/documents.test.mjs).
import { TO_SORT, FILE_MAX, baseFolder, fileName, readName, retitled, numbered } from "../../logic/documents.js";

const early = (m) => Object.assign(new Error(m), { early: true });
const TRIES = 9;

/** d: { drive (evidence/graphdrive.js), queue { hold(key, data, files), job(key) → { data, files } | null (throws when the
 *  phone can't say), jobs() → [{ key, data }], drop(key) }, prefs { get(), save(v) }, me(), person() → folder name, now(), newId() } */
export function createDocStore({ drive, queue, prefs, me, person, now = Date.now, newId = () => crypto.randomUUID() }) {
  // Whose OneDrive and which folder, written down the first time, so a new profile name or another Microsoft account
  // never makes the documents look gone.
  async function base() {
    const saved = prefs.get();
    if (saved === undefined || !me() || !person()) throw early("Your settings are still loading. Try again in a moment.");
    const { driveId } = await drive.identity();
    if (saved?.driveId && saved.driveId !== driveId) throw Object.assign(new Error("This phone is connected to a different OneDrive from the one your documents are in."), { wrongDrive: true });
    if (saved?.driveId) return baseFolder(saved.folder);
    await prefs.save({ folder: person(), driveId, at: now() });
    return baseFolder(person());
  }
  const phoneDoc = (key, data) => ({ where: "phone", id: key, file: data.file, folder: data.folder || TO_SORT, size: data.size, type: data.type, error: data.error || "", at: data.at, ...readName(data.file) });
  const driveDoc = (m, folder) => ({ where: "onedrive", id: m.id, file: m.name, folder, size: m.size, url: m.url, ...readName(m.name) });

  /** Moves a file already in OneDrive; a name someone else's file has gets a number. Safe to repeat. */
  async function moveItem(id, folder, file) {
    const root = await base(), it = await drive.item(id);
    if (!it) throw Object.assign(new Error("That file isn't in your OneDrive any more."), { gone: true });
    const to = await drive.ensureFolder(`${root}/${folder}`);
    if (it.parentId === to.id && it.name === file) return driveDoc(it, folder);
    for (let n = 1; n <= TRIES; n++) {
      try { return driveDoc(await drive.move(id, { parentId: to.id, name: numbered(file, n), etag: it.etag }), folder); }
      catch (e) { if (e.status !== 409) throw e; }
    }
    throw new Error("That folder already has files with this name. Give this one another name.");
  }

  // The document as it is now: one that was on this phone when the page was drawn may have gone up since.
  async function fresh(doc) {
    if (doc.where === "onedrive") return doc;
    const j = await queue.job(doc.id);
    if (j) return { ...phoneDoc(doc.id, j.data), job: j };
    const up = (await drive.children(`${await base()}/${doc.folder}`) ?? []).find((m) => readName(m.name).ref === doc.ref && m.size === doc.size);
    if (!up) throw Object.assign(new Error("That file isn't here any more."), { gone: true });
    return driveDoc(up, doc.folder);
  }

  return {
    base, fresh,
    /** Keeps files on this phone, to go up when they can. ids: a scan's own id, so keeping it twice is one document.
     *  → { kept, refused: [words] } */
    async keep(files, { ids = [], ats = [] } = {}) {
      const out = { kept: 0, refused: [] };
      for (const [i, f] of files.entries()) {
        const name = f.name || "";
        if (!f.size) { out.refused.push(`${name || "That file"} is empty.`); continue; }
        if (f.size > FILE_MAX) { out.refused.push(`${name || "That file"} is over 100 MB, too big to keep here.`); continue; }
        const id = ids[i] ?? newId(), at = ats[i] || now();
        const ok = await queue.hold(id, { owner: me(), at, size: f.size, type: f.type || "", file: fileName({ id, at, name, type: f.type }), folder: "" }, [f]);
        if (ok) out.kept++; else out.refused.push(`${name || "The file"} couldn't be kept: this phone's storage may be full.`);
      }
      return out;
    },
    /** This person's documents still on this phone. */
    async onPhone() { return (await queue.jobs()).filter((j) => j.data.owner === me()).map((j) => phoneDoc(j.key, j.data)); },
    /** What a folder in OneDrive holds, newest first. */
    async inFolder(folder) {
      const all = await drive.children(`${await base()}/${folder}`) ?? [];
      return all.filter((m) => !m.isFolder).map((m) => driveDoc(m, folder)).sort((a, b) => (a.file < b.file ? 1 : -1));
    },
    async folders() { return (await drive.children(await base()) ?? []).filter((m) => m.isFolder && m.name.toLowerCase() !== TO_SORT.toLowerCase()).map((m) => m.name); },

    /** One waiting document up to OneDrive (the queue calls it; it throws to be tried again). */
    async send(key) {
      const j = await queue.job(key);
      if (!j) throw Object.assign(new Error("deleted meanwhile"), { gone: true });
      if (j.data.owner !== me()) throw early("someone else's");
      try {
        const root = await base(), folder = j.data.folder || TO_SORT, file = j.data.file;
        let up = null;
        for (let n = 1; n <= TRIES && !up; n++) {
          const path = `${root}/${folder}/${numbered(file, n)}`;
          try { up = await drive.put(path, j.files[0]); }
          catch (e) {
            if (e.status !== 409) throw e;
            const there = await drive.at(path); // ours, from a try whose answer was lost?
            if (there && there.size === j.data.size && readName(there.name).ref === readName(file).ref) up = there;
          }
        }
        if (!up) throw new Error("OneDrive already has files with this name.");
        // Sorted or deleted here while it was going up: OneDrive follows.
        const after = await queue.job(key);
        if (!after) await drive.remove(up.id);
        else if ((after.data.folder || TO_SORT) !== folder || after.data.file !== file) await moveItem(up.id, after.data.folder || TO_SORT, after.data.file);
      } catch (e) {
        const now = e.early ? null : await queue.job(key);
        if (now && now.data.error !== e.message) await queue.hold(key, { ...now.data, error: e.message }, now.files);
        throw e;
      }
    },

    /** Puts a document in a folder, with a title. → the document as it is now */
    async sort(doc, { folder, title }) {
      const d = await fresh(doc), file = retitled(d.file, title);
      if (d.where === "onedrive") return moveItem(d.id, folder, file);
      const data = { ...d.job.data, folder: folder === TO_SORT ? "" : folder, file };
      if (!await queue.hold(d.id, data, d.job.files)) throw new Error("That couldn't be saved on this phone.");
      return phoneDoc(d.id, data);
    },
    /** The file itself, named, to hand to another journal. */
    async blob(doc) {
      const d = await fresh(doc), b = d.where === "phone" ? d.job.files[0] : await drive.content(d.id);
      const type = d.type || { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", pdf: "application/pdf" }[d.ext] || b.type;
      return new File([b], d.file, { type });
    },
    /** Deletes it: off this phone for good, or into OneDrive's recycle bin. */
    async remove(doc) {
      const d = await fresh(doc);
      if (d.where === "phone") return queue.drop(d.id);
      await base(); return drive.remove(d.id);
    },
    async useThisDrive() { const saved = prefs.get(), { driveId } = await drive.identity(); await prefs.save({ folder: saved?.folder || person(), driveId, at: now() }); },
  };
}
