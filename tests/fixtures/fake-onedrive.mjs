// A pretend OneDrive that answers Microsoft Graph's own addresses (what features/ledger/evidence/graphdrive.js sends), so
// the real address building is tested too. fail(when, error) breaks the next matching call; after: true = OneDrive did
// the work, but the answer was lost.
import { createHash } from "node:crypto";
const err = (status, message = `status ${status}`) => Object.assign(new Error(message), { status });
export function fakeOneDrive({ driveId = "D1", hashes = true } = {}) {
  let n = 0; const items = new Map(), faults = [], log = [];
  const add = (o) => { const it = { id: `${driveId}-${++n}`, etag: `"${n}"`, ...o }; items.set(it.id, it); return it; };
  const root = add({ name: "Our Journal", parent: null, folder: true });
  const kids = (id) => [...items.values()].filter((x) => x.parent === id);
  const named = (id, name) => kids(id).find((x) => x.name.toLowerCase() === name.toLowerCase());
  const find = (path) => path.split("/").filter(Boolean).reduce((at, p) => at && named(at.id, p), root);
  const pathOf = (it) => (it.parent ? `${pathOf(items.get(it.parent))}/${it.name}` : "");
  const sha = (b) => createHash("sha256").update(b).digest("hex");
  const json = (it) => ({ id: it.id, name: it.name, eTag: it.etag, size: it.folder ? 0 : it.bytes.length, webUrl: `https://example.test/${it.id}`,
    ...(it.folder ? { folder: {} } : { file: { hashes: hashes ? { sha256Hash: sha(it.bytes).toUpperCase() } : {} } }),
    parentReference: { driveId, id: it.parent, path: it.parent ? `/drives/${driveId}/root:/Apps/Our%20Journal${pathOf(items.get(it.parent)).split("/").map(encodeURIComponent).join("/")}` : `/drives/${driveId}/root:/Apps` } });
  const touch = (it, o) => { Object.assign(it, o, { etag: `"${++n}"` }); return json(it); };
  const mk = (path) => path.split("/").reduce((at, p) => named(at.id, p) ?? add({ name: p, parent: at.id, folder: true }), root);
  const bytesOf = async (b) => new Uint8Array(await new Blob([b]).arrayBuffer());

  async function answer(path, init) {
    const m = init.method ?? "GET", u = new URL(path, "https://graph.microsoft.com"), p = decodeURIComponent(u.pathname), body = typeof init.body === "string" ? JSON.parse(init.body) : null;
    let x;
    if (p === "/me/drive/special/approot") return json(root);
    if ((x = p.match(/^\/me\/drive\/special\/approot:\/(.+?):(?:\/(\w+))?$/))) {
      if (x[2] === "createUploadSession") return { uploadUrl: `https://upload.test/${encodeURIComponent(x[1])}` };
      const it = find(x[1]);
      if (x[2] === "content" && m === "PUT") {
        if (it) throw err(409);
        if (u.searchParams.get("@microsoft.graph.conflictBehavior") !== "fail") throw new Error("a new file must never replace one");
        const parts = x[1].split("/"), name = parts.pop();
        return json(add({ name, parent: mk(parts.join("/")).id, bytes: await bytesOf(init.body) }));
      }
      if (!it) throw err(404);
      return x[2] === "children" ? { value: kids(it.id).map(json) } : json(it);
    }
    if ((x = p.match(/^\/me\/drive\/items\/([^/]+)(?:\/(\w+))?$/))) {
      const it = items.get(x[1]); if (!it) throw err(404);
      if (m !== "GET" && init.headers?.["If-Match"] && init.headers["If-Match"] !== it.etag) throw err(412);
      if (m === "PATCH") {
        const parent = body.parentReference?.id ?? it.parent, clash = named(parent, body.name);
        if (clash && clash.id !== it.id) throw err(409);
        return touch(it, { name: body.name, parent });
      }
      if (x[2] === "children" && m === "POST") { if (named(it.id, body.name)) throw err(409); return json(add({ name: body.name, parent: it.id, folder: true })); }
      if (x[2] === "content") return m === "PUT" ? touch(it, { bytes: await bytesOf(init.body) }) : new Response(it.bytes);
      if (m === "DELETE") throw new Error("nothing here may delete a file");
      return json(it);
    }
    throw new Error(`unexpected call ${m} ${p}`);
  }
  const sessions = new Map();
  async function call(path, init = {}) {
    const what = `${init.method ?? "GET"} ${decodeURIComponent(path)}`; log.push(what);
    const i = faults.findIndex((f) => f.when.test(what)), f = i >= 0 ? faults.splice(i, 1)[0] : null;
    if (f && !f.after) throw f.error;
    let r;
    if (path.startsWith("https://upload.test/")) {
      const key = path.slice(20), [, b, total] = init.headers["Content-Range"].match(/-(\d+)\/(\d+)/).map(Number);
      const have = Buffer.concat([sessions.get(key) ?? Buffer.alloc(0), Buffer.from(await bytesOf(init.body))]); sessions.set(key, have);
      if (b + 1 < total) return {};
      const parts = decodeURIComponent(key).split("/"), name = parts.pop(), at = mk(parts.join("/"));
      if (named(at.id, name)) throw err(409);
      r = json(add({ name, parent: at.id, bytes: new Uint8Array(have) }));
    } else r = await answer(path, init);
    if (f) throw f.error;
    return r;
  }
  return { call, log, driveId,
    fail: (when, { status = 0, after = false, ...more } = {}) => faults.push({ when, after, error: Object.assign(new Error("broken on purpose"), { status, ...more }) }),
    files: () => [...items.values()].filter((x) => !x.folder).map((x) => pathOf(x).slice(1)).sort(),
    folders: () => [...items.values()].filter((x) => x.folder && x.parent).map((x) => pathOf(x).slice(1)).sort(),
    text: (path) => new TextDecoder().decode(find(path)?.bytes), byPath: find,
    seed: (path, text) => { const parts = path.split("/"), name = parts.pop(); return add({ name, parent: mk(parts.join("/")).id, bytes: new TextEncoder().encode(text) }); },
    move: (id, path) => { const parts = path.split("/"), name = parts.pop(); touch(items.get(id), { name, parent: mk(parts.join("/")).id }); },
    write: (id, text) => touch(items.get(id), { bytes: new TextEncoder().encode(text) }), drop: (id) => items.delete(id) };
}
