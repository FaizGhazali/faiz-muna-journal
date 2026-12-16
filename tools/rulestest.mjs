// Checks the real firestore.rules (the production candidate, pinned UIDs unchanged) for Calendar plans on the
// Firestore emulator, over REST with unsigned test tokens. Never touches the family database.
//   npm run rules:test     (starts the emulator with firebase.rulestest.json, runs this, stops it)
const HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8086";
const PROJECT = "demo-rules";
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
// The UIDs pinned in firestore.rules: test identities in the emulator only.
const UID = { p1: "anhTfDbP4NS3efUYf1VnBTuXVTy2", p2: "EeSDAXmlrtYRKL2uN3ANhXp9W6s1", family: "wYR0YCfeWmVz6CvPeoqTViI8NRc2", stranger: "someone-else" };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = (who) => (who === "owner" ? "owner" : `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: UID[who], user_id: UID[who], iss: "x", aud: PROJECT, iat: 0, exp: 9e9, firebase: { sign_in_provider: "password" } })}.`);
const val = (v) => (v === null ? { nullValue: null } : typeof v === "string" ? { stringValue: v } : Number.isInteger(v) ? { integerValue: String(v) }
  : typeof v === "number" ? { doubleValue: v } : typeof v === "boolean" ? { booleanValue: v } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, val(x)])) } });
const body = (o) => JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)])) });

async function call(who, method, id, data) {
  const headers = { "Content-Type": "application/json" };
  if (who) headers.Authorization = `Bearer ${token(who)}`;
  const url = method === "POST" ? `${BASE}/calendarEvents?documentId=${id}` : `${BASE}/calendarEvents/${id}`;
  const res = await fetch(url, { method, headers, body: data ? body(data) : undefined });
  return res.status;
}
const plan = (o = {}) => ({ title: "Dinner", date: "2026-12-16", endDate: "2026-12-16", start: "19:30", end: "21:00", zone: "Asia/Kuala_Lumpur",
  repeat: "none", owner: "both", createdBy: "p1", by: "p1", place: "", note: "", link: null, created: 1, updated: 1, ...o });

let fails = 0, n = 0;
async function expect(name, allowed, run) {
  const status = await run(); n++;
  const ok = allowed ? status === 200 : status === 403;
  if (!ok) fails++;
  console.log(`${ok ? "ok  " : "FAIL"} ${allowed ? "allow" : "deny "} ${name} (${status})`);
}
const seed = (id, data) => call("owner", "PATCH", id, data);

await expect("p1 adds a shared plan", true, () => call("p1", "POST", "a1", plan()));
await expect("p2 adds their own plan", true, () => call("p2", "POST", "a2", plan({ owner: "p2", createdBy: "p2", by: "p2" })));
await expect("p1 adds a plan as p2 (owner)", false, () => call("p1", "POST", "a3", plan({ owner: "p2" })));
await expect("p1 adds a plan claiming p2 made it", false, () => call("p1", "POST", "a4", plan({ createdBy: "p2" })));
await expect("forged actor: by = p2 while p1 saves", false, () => call("p1", "POST", "a5", plan({ by: "p2" })));
await expect("nobody signed in", false, () => call(null, "POST", "a6", plan()));
await expect("old shared widget login writes", false, () => call("family", "POST", "a7", plan({ by: "p1" })));
await expect("a stranger writes", false, () => call("stranger", "POST", "a8", plan()));
await expect("missing field", false, () => { const p = plan(); delete p.note; return call("p1", "POST", "a9", p); });
await expect("extra field", false, () => call("p1", "POST", "a10", plan({ secret: "x" })));
await expect("blank title", false, () => call("p1", "POST", "a11", plan({ title: "" })));
await expect("title over 100", false, () => call("p1", "POST", "a12", plan({ title: "x".repeat(101) })));
await expect("note over 1000", false, () => call("p1", "POST", "a13", plan({ note: "x".repeat(1001) })));
await expect("start after end", false, () => call("p1", "POST", "a14", plan({ start: "21:00", end: "19:00" })));
await expect("bad time", false, () => call("p1", "POST", "a15", plan({ start: "25:00" })));
await expect("reversed range", false, () => call("p1", "POST", "a16", plan({ endDate: "2026-12-10", start: "", end: "" })));
await expect("bad repeat", false, () => call("p1", "POST", "a17", plan({ repeat: "daily" })));
await expect("repeating multi-day", false, () => call("p1", "POST", "a18", plan({ repeat: "weekly", endDate: "2026-12-18", start: "", end: "" })));
await expect("unknown link target", false, () => call("p1", "POST", "a19", plan({ link: { journal: "evil" } })));
await expect("all-day multi-day with a Stocky link", true, () => call("p1", "POST", "a20", plan({ start: "", end: "", endDate: "2026-12-18", link: { journal: "stocky" } })));
await expect("timestamp as text", false, () => call("p1", "POST", "a21", plan({ created: "now" })));

await seed("s1", plan());
await expect("p2 edits a shared plan, stamping themselves", true, () => call("p2", "PATCH", "s1", plan({ by: "p2", title: "Dinner out", updated: 2 })));
await expect("p2 edits it but stamps p1", false, () => call("p2", "PATCH", "s1", plan({ by: "p1", updated: 3 })));
await expect("ownership transfer (both → p2)", false, () => call("p2", "PATCH", "s1", plan({ by: "p2", owner: "p2", updated: 3 })));
await expect("creator changed", false, () => call("p2", "PATCH", "s1", plan({ by: "p2", createdBy: "p2", updated: 3 })));
await expect("created changed", false, () => call("p2", "PATCH", "s1", plan({ by: "p2", created: 9, updated: 3 })));
await seed("s2", plan({ owner: "p1" }));
await expect("p2 edits p1's own plan", false, () => call("p2", "PATCH", "s2", plan({ owner: "p1", by: "p2", updated: 3 })));
await expect("p2 deletes p1's own plan", false, () => call("p2", "DELETE", "s2"));
await expect("p1 edits their own plan", true, () => call("p1", "PATCH", "s2", plan({ owner: "p1", title: "Run", updated: 3 })));
await expect("old widget login deletes", false, () => call("family", "DELETE", "s1"));
await expect("p2 deletes a shared plan", true, () => call("p2", "DELETE", "s1"));
await expect("p1 deletes their own plan", true, () => call("p1", "DELETE", "s2"));
// Reads keep the family model: both people and the widget login read; strangers don't.
const read = async (who) => (await fetch(`${BASE}/calendarEvents/a1`, { headers: { Authorization: `Bearer ${token(who)}` } })).status;
for (const [who, allowed] of [["p1", true], ["p2", true], ["family", true], ["stranger", false]]) await expect(`${who} reads`, allowed, () => read(who));
// Other collections are unchanged: the shared catch-all still lets a person write Stocky, not the widget login.
const other = async (who) => (await fetch(`${BASE}/kinds?documentId=k-${who}`, { method: "POST", headers: { Authorization: `Bearer ${token(who)}`, "Content-Type": "application/json" }, body: body({ name: "x", created: 1 }) })).status;
await expect("p1 writes a shared Stocky kind (unchanged)", true, () => other("p1"));
await expect("old widget login writes Stocky (unchanged)", false, () => other("family"));

console.log(`\n${n - fails}/${n} rule checks passed.`);
process.exit(fails ? 1 : 0);
