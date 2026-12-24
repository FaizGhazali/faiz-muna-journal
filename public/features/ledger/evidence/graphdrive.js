// LHDN evidence: OneDrive (Microsoft Graph) as engine.js sees it. Sign-in and tokens are shell/onedrive.js's; paths are
// inside the app's own folder (Apps/Our Journal), the only place its permission reaches.
// A file comes back as { id, driveId, name, folder, parentId, size, sha256, url, etag, isFolder }.
import { graph } from "../../../shell/onedrive.js";
import { SIMPLE_MAX } from "../../../logic/docs.js";

const enc = (path) => path.split("/").map(encodeURIComponent).join("/");
const at = (path) => `/me/drive/special/approot:/${enc(path)}:`;
const SELECT = "$select=id,name,size,eTag,webUrl,file,folder,parentReference";
const CHUNK = 10 * 320 * 1024;
const decode = (s) => { try { return decodeURIComponent(s); } catch (_) { return s; } };
const orNull = (p) => p.catch((e) => { if (e.status === 404) return null; throw e; });
const json = { "Content-Type": "application/json" };

/** call = graph(path, init, { raw }) → parsed JSON (or the Response with raw); injectable for tests. */
export function createDrive(call = graph) {
  let root = null, rootFor = "";
  // The app folder's own place, to turn OneDrive's full paths into ours. Asked again for each piece of work (identity),
  // since the connected account can change.
  async function home() {
    const j = await call("/me/drive/special/approot?$select=id,name,parentReference");
    root = { id: j.id, driveId: j.parentReference?.driveId ?? "", path: `${decode(j.parentReference?.path ?? "").replace(/^.*?root:/, "")}/${j.name}` };
    if (!root.driveId) root.driveId = (await call("/me/drive?$select=id")).id;
    rootFor = root.driveId;
    return root;
  }
  const meta = (j) => {
    const full = decode(j.parentReference?.path ?? "").replace(/^.*?root:/, "");
    const inside = root && full.toLowerCase().startsWith(root.path.toLowerCase());
    return { id: j.id, driveId: j.parentReference?.driveId ?? rootFor, name: j.name, folder: inside ? full.slice(root.path.length).replace(/^\//, "") : full, parentId: j.parentReference?.id ?? null,
      size: j.size ?? 0, sha256: (j.file?.hashes?.sha256Hash ?? "").toLowerCase(), url: j.webUrl ?? "", etag: j.eTag ?? "", isFolder: !!j.folder };
  };
  const need = async () => root ?? home();
  const get = async (path) => { await need(); const j = await orNull(call(`${path}?${SELECT}`)); return j && meta(j); };

  const drive = {
    async identity() { const r = await home(); return { driveId: r.driveId }; },
    // 403 = it's in this OneDrive but outside the app's own folder, so out of reach: the same as not found.
    item: (id) => get(`/me/drive/items/${encodeURIComponent(id)}`).catch((e) => { if (e.status === 403) return null; throw e; }),
    at: (path) => get(at(path)),
    async content(id) { return (await call(`/me/drive/items/${encodeURIComponent(id)}/content`, {}, { raw: true })).blob(); },
    async children(path) {
      await need();
      let next = `${at(path)}/children?${SELECT}&$top=200`; const out = [];
      while (next) { const j = await orNull(call(next)); if (!j) return out.length ? out : null; out.push(...j.value.map(meta)); next = j["@odata.nextLink"] ?? null; }
      return out;
    },
    /** The folder, making only the parts that aren't there. Safe to repeat, and for two phones at once. */
    async ensureFolder(path) {
      const have = await drive.at(path); if (have) return have;
      const parts = path.split("/"), name = parts.pop(), parent = parts.length ? await drive.ensureFolder(parts.join("/")) : await need();
      try { return meta(await call(`/me/drive/items/${encodeURIComponent(parent.id)}/children`, { method: "POST", headers: json, body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }) })); }
      catch (e) { if (e.status !== 409) throw e; const made = await drive.at(path); if (!made) throw e; return made; }
    },
    /** A new file. Never over another one: a taken name answers 409. */
    async put(path, blob) {
      await need();
      const type = blob.type || "application/octet-stream";
      if (blob.size <= SIMPLE_MAX) return meta(await call(`${at(path)}/content?@microsoft.graph.conflictBehavior=fail`, { method: "PUT", headers: { "Content-Type": type }, body: blob }));
      const { uploadUrl } = await call(`${at(path)}/createUploadSession`, { method: "POST", headers: json, body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "fail" } }) });
      for (let a = 0; ; a += CHUNK) {
        const b = Math.min(a + CHUNK, blob.size);
        const r = await call(uploadUrl, { method: "PUT", headers: { "Content-Range": `bytes ${a}-${b - 1}/${blob.size}` }, body: blob.slice(a, b) }, { bare: true });
        if (b === blob.size) return (await drive.item(r.id)) ?? meta(r);
      }
    },
    /** New content for one of our own files, only while it's still the version we wrote (else 412). */
    async replace(id, blob, etag) {
      await need();
      return meta(await call(`/me/drive/items/${encodeURIComponent(id)}/content`, { method: "PUT", headers: { "Content-Type": blob.type || "text/csv", ...(etag ? { "If-Match": etag } : {}) }, body: blob }));
    },
    /** Moves and / or renames, keeping the file's id. A taken name answers 409, a changed file 412. */
    async move(id, { parentId, name, etag }) {
      await need();
      return meta(await call(`/me/drive/items/${encodeURIComponent(id)}?@microsoft.graph.conflictBehavior=fail`, { method: "PATCH", headers: { ...json, ...(etag ? { "If-Match": etag } : {}) },
        body: JSON.stringify({ name, ...(parentId ? { parentReference: { id: parentId } } : {}) }) }));
    },
  };
  return drive;
}
