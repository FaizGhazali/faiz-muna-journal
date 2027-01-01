// Checks the real firestore.rules (the production candidate, pinned UIDs unchanged) for Calendar plans and Baseline's
// check-in days (healthDays) on the
// Firestore emulator, over REST with unsigned test tokens. Never touches the family database.
//   npm run rules:test     (starts the emulator with firebase.rulestest.json, runs this, stops it)
const HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8086";
const PROJECT = "demo-rules";
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
// The UIDs pinned in firestore.rules: test identities in the emulator only.
const UID = { p1: "anhTfDbP4NS3efUYf1VnBTuXVTy2", p2: "EeSDAXmlrtYRKL2uN3ANhXp9W6s1", family: "wYR0YCfeWmVz6CvPeoqTViI8NRc2", stranger: "someone-else" };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = (who) => (who === "owner" ? "owner" : `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: UID[who], user_id: UID[who], iss: "x", aud: PROJECT, iat: 0, exp: 9e9, firebase: { sign_in_provider: "password" } })}.`);
const val = (v) => (v === null ? { nullValue: null } : v instanceof Uint8Array ? { bytesValue: Buffer.from(v).toString("base64") } : typeof v === "string" ? { stringValue: v } : Number.isInteger(v) ? { integerValue: String(v) }
  : typeof v === "number" ? { doubleValue: v } : typeof v === "boolean" ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, val(x)])) } });
const body = (o) => JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)])) });

async function call(who, method, id, data, col = "calendarEvents") {
  const headers = { "Content-Type": "application/json" };
  if (who) headers.Authorization = `Bearer ${token(who)}`;
  const url = method === "POST" ? `${BASE}/${col}?documentId=${id}` : `${BASE}/${col}/${id}`;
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
const read = async (who, col = "calendarEvents", id = "a1") => (await fetch(`${BASE}/${col}/${id}`, { headers: who ? { Authorization: `Bearer ${token(who)}` } : {} })).status;
for (const [who, allowed] of [["p1", true], ["p2", true], ["family", true], ["stranger", false]]) await expect(`${who} reads`, allowed, () => read(who));
// Other collections are unchanged: the shared catch-all still lets a person write Stocky, not the widget login.
const other = async (who) => (await fetch(`${BASE}/kinds?documentId=k-${who}`, { method: "POST", headers: { Authorization: `Bearer ${token(who)}`, "Content-Type": "application/json" }, body: body({ name: "x", created: 1 }) })).status;
await expect("p1 writes a shared Stocky kind (unchanged)", true, () => other("p1"));
await expect("old widget login writes Stocky (unchanged)", false, () => other("family"));

// ---------- Baseline: healthDays/{person}_{YYYY-MM-DD}, owner only, exact id, typed ranges ----------
await expect("second person rates own sleep", true, () => call("p2", "PATCH", "p2_2026-12-17", { person: "p2", date: "2026-12-17", updated: 1, sleepQuality: 2 }, "healthDays"));
UID.sensor = "test-sensor";
await call("owner", "PATCH", "bedroom", {uid: UID.sensor}, "config");
const room = {date: "2026-12-16", samples: {s180: [55, 24]}};
await expect("sensor writes room", true, () => call("sensor", "PATCH", room.date, room, "roomNights"));
// Match the device's partial PATCH exactly. A second slot must preserve the first.
const sensorUrl = `${BASE}/roomNights/${room.date}`;
await expect("sensor appends a five-minute interval", true, async () => (await fetch(
  sensorUrl + "?updateMask.fieldPaths=date&updateMask.fieldPaths=samples.s181&mask.fieldPaths=date",
  { method: "PATCH", headers: { Authorization: `Bearer ${token("sensor")}`, "Content-Type": "application/json" },
    body: body({date:room.date, samples:{s181:[56.5, 24.1]}}) })).status);
const stored = await (await fetch(sensorUrl, { headers: { Authorization: `Bearer ${token("p1")}` } })).json();
const intervals = stored.fields.samples.mapValue.fields;
if (!intervals.s180 || !intervals.s181) throw new Error("sensor replaced an earlier interval");
await expect("family sees room", true, () => call("p2", "GET", room.date, null, "roomNights"));
await expect("unpaired device denied", false, () => call("stranger", "PATCH", room.date, room, "roomNights"));
await expect("sensor cannot read ratings", false, () => call("sensor", "GET", "p2_2026-12-17", null, "healthDays"));
await expect("sensor cannot write ratings", false, () => call("sensor", "PATCH", "p2_2026-12-17", { sleepQuality: 4 }, "healthDays"));
const H = "healthDays", D = "2026-12-16";
const hd = (o = {}) => ({ person: "p1", date: D, updated: 1, ...o });
const hcall = (who, method, id, data) => call(who, method, id, data, H);
await expect("p1 creates their own check-in day", true, () => hcall("p1", "POST", `p1_${D}`, hd({ sleepMin: 420, sleepQuality: 5, energy: 4, waterMl: 0, waistCm: 88.5 })));
await expect("p2 creates a day as p1 (owner)", false, () => hcall("p2", "POST", `p1_2026-12-15`, hd({ date: "2026-12-15" })));
await expect("p2 creates their own day under p1's id (id trick)", false, () => hcall("p2", "POST", `p1_2026-12-14`, hd({ person: "p2", date: "2026-12-14" })));
await expect("id date differs from the date field", false, () => hcall("p1", "POST", "p1_2026-12-13", hd()));
await expect("id with a suffix", false, () => hcall("p1", "POST", `p1_${D}_x`, hd()));
await expect("impossible month", false, () => hcall("p1", "POST", "p1_2026-13-01", hd({ date: "2026-13-01" })));
await expect("missing updated", false, () => { const b = hd({ date: "2026-12-12" }); delete b.updated; return hcall("p1", "POST", "p1_2026-12-12", b); });
await expect("extra field", false, () => hcall("p1", "POST", "p1_2026-12-11", hd({ date: "2026-12-11", mood: 3 })));
for (const [what, f] of [["quality 0", { sleepQuality: 0 }], ["quality 6", { sleepQuality: 6 }], ["quality fraction", { sleepQuality: 2.5 }], ["hunger 0", { hunger: 0 }], ["energy 6", { energy: 6 }], ["energy 2.5", { energy: 2.5 }], ["sleep 1441", { sleepMin: 1441 }], ["negative steps", { steps: -1 }],
  ["steps as text", { steps: "7000" }], ["waist 0", { waistCm: 0 }], ["resting pulse 0", { restingBpm: 0 }], ["water 250.5", { waterMl: 250.5 }], ["restDay false", { restDay: false }],
  ["foodCheck over 1000", { foodCheck: "x".repeat(1001) }], ["created as text", { created: "now" }]])
  await expect(`refuses ${what}`, false, () => hcall("p1", "POST", "p1_2026-12-10", hd({ date: "2026-12-10", ...f })));
await expect("explicit nulls (unknown) and a rest day are fine", true, () => hcall("p1", "POST", "p1_2026-12-09", hd({ date: "2026-12-09", energy: null, restDay: true, foodCheck: "m1:5" })));
await expect("p1 merges another field into their day", true, () => hcall("p1", "PATCH", `p1_${D}`, hd({ sleepMin: 400, energy: 4, waterMl: 250, waistCm: 88.5, updated: 2 })));
await expect("p1 moves the day (date change)", false, () => hcall("p1", "PATCH", `p1_${D}`, hd({ date: "2026-12-15", updated: 3 })));
await expect("p1 gives the day to p2", false, () => hcall("p1", "PATCH", `p1_${D}`, hd({ person: "p2", updated: 3 })));
await expect("p2 edits p1's day", false, () => hcall("p2", "PATCH", `p1_${D}`, hd({ person: "p1", sleepMin: 1, updated: 3 })));
await expect("old widget login writes a day", false, () => hcall("family", "PATCH", `p1_${D}`, hd({ updated: 3 })));
await expect("a stranger writes a day", false, () => hcall("stranger", "POST", "p1_2026-12-08", hd({ date: "2026-12-08" })));
await expect("nobody signed in writes a day", false, () => hcall(null, "POST", "p1_2026-12-07", hd({ date: "2026-12-07" })));
const hread = async (who) => (await fetch(`${BASE}/${H}/p1_${D}`, { headers: who ? { Authorization: `Bearer ${token(who)}` } : {} })).status;
for (const [who, allowed] of [["p1", true], ["p2", true], ["family", true], ["stranger", false], [null, false]]) await expect(`${who || "nobody"} reads a check-in day`, allowed, () => hread(who));
await expect("p2 deletes p1's day", false, () => hcall("p2", "DELETE", `p1_${D}`));
await expect("old widget login deletes a day", false, () => hcall("family", "DELETE", `p1_${D}`));
await expect("p1 deletes their own day", true, () => hcall("p1", "DELETE", `p1_${D}`));
await expect("p2 creates their own day", true, () => hcall("p2", "POST", "p2_2026-12-16", hd({ person: "p2", hunger: 2 })));

// ---------- Onboarding (handoff 01): the old two-person setup batch vs own-only profile saves ----------
// The old first-run setup wrote config/people plus BOTH people's starting weights in one batch. Neither person can own
// both entries, so the whole batch must be refused and nothing of it saved. The new setup writes only prefs/{me}.
const NAME = `projects/${PROJECT}/databases/(default)/documents`;
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]));
async function commitAs(who, writes) {
  const res = await fetch(`${BASE.replace(/\/documents$/, "")}/documents:commit`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token(who)}` },
    body: JSON.stringify({ writes: writes.map(([path, data]) => ({ update: { name: `${NAME}/${path}`, fields: fields(data) } })) }) });
  return res.status;
}
const SD = "2026-12-17";
const oldBatch = [
  ["config/people", { people: [{ id: "p1", name: "Sam", age: 34, sex: "Male", cm: 170 }, { id: "p2", name: "Aya", age: 31, sex: "Female", cm: 160 }], created: 1, updated: 1 }],
  [`entries/p1_${SD}`, { person: "p1", date: SD, weight: 70, note: "Starting weight.", created: 1, updated: 1 }],
  [`entries/p2_${SD}`, { person: "p2", date: SD, weight: 55, note: "Starting weight.", created: 1, updated: 1 }],
];
const exists = async (path) => (await fetch(`${BASE}/${path}`, { headers: { Authorization: "Bearer owner" } })).status === 200;
for (const who of ["p1", "p2"]) {
  await expect(`old setup batch as ${who} is refused`, false, () => commitAs(who, oldBatch));
  for (const [path] of oldBatch) await expect(`  …and saved nothing: ${path}`, true, async () => ((await exists(path)) ? 409 : 200));
}
const prof = (person, o = {}) => ({ person, profile: { name: person === "p1" ? "Sam" : "Aya" }, interest: "ledger", updated: 2, created: 1, ...o });
await expect("p1 saves their own name and interest (prefs/p1)", true, () => call("p1", "PATCH", "p1", prof("p1"), "prefs"));
await expect("p2 saves their own name alone, no partner (prefs/p2)", true, () => call("p2", "PATCH", "p2", prof("p2", { interest: null }), "prefs"));
await expect("p2 adds their height later (prefs/p2)", true, () => call("p2", "PATCH", "p2", prof("p2", { profile: { name: "Aya", cm: 160 }, updated: 3 }), "prefs"));
await expect("p1 writes p2's prefs", false, () => call("p1", "PATCH", "p2", prof("p2"), "prefs"));
await expect("p1 writes their prefs claiming person p2", false, () => call("p1", "PATCH", "p1", prof("p2"), "prefs"));
await expect("old widget login writes prefs", false, () => call("family", "PATCH", "p1", prof("p1"), "prefs"));
await expect("a stranger writes prefs", false, () => call("stranger", "PATCH", "p1", prof("p1"), "prefs"));
await expect("nobody signed in writes prefs", false, () => call(null, "PATCH", "p1", prof("p1"), "prefs"));
await expect("p1 writes an entry under p2's day id", false, () => call("p1", "PATCH", `p2_${SD}`, { person: "p1", date: SD, weight: 70 }, "entries"));
await expect("p1 writes p2's entry", false, () => call("p1", "PATCH", `p2_${SD}`, { person: "p2", date: SD, weight: 55 }, "entries"));
await expect("p1 writes their own first weight", true, () => call("p1", "PATCH", `p1_${SD}`, { person: "p1", date: SD, weight: 60, created: 1, updated: 1 }, "entries"));
for (const who of ["p1", "p2", "family"]) await expect(`${who} reads the other's prefs (family reads unchanged)`, true, async () => (await fetch(`${BASE}/prefs/${who === "p1" ? "p2" : "p1"}`, { headers: { Authorization: `Bearer ${token(who)}` } })).status);
await expect("a stranger reads prefs", false, async () => (await fetch(`${BASE}/prefs/p1`, { headers: { Authorization: `Bearer ${token("stranger")}` } })).status);

// ---------- Insights (decision 05): one optional share in your own prefs; nobody writes another person's ----------
const ins = (person, share) => ({ person, insights: { muted: ["money"], share }, updated: 4 });
const SHARE = { recipient: "p2", sunday: "2026-12-20", meals: { count: 6, loggedDays: 5 }, at: 1 };
await expect("p1 shares meal totals with p2 (prefs/p1.insights)", true, () => call("p1", "PATCH", "p1", ins("p1", SHARE), "prefs"));
await expect("p1 stops sharing (share null)", true, () => call("p1", "PATCH", "p1", ins("p1", null), "prefs"));
await expect("p2 writes a share into p1's prefs", false, () => call("p2", "PATCH", "p1", ins("p1", { ...SHARE, recipient: "p2" }), "prefs"));
await expect("p2 shares from their own prefs claiming p1", false, () => call("p2", "PATCH", "p2", ins("p1", SHARE), "prefs"));
await expect("old widget login writes a share", false, () => call("family", "PATCH", "p1", ins("p1", SHARE), "prefs"));
await expect("a stranger writes a share", false, () => call("stranger", "PATCH", "p1", ins("p1", SHARE), "prefs"));

// ---------- Retention (decision 06): identity, hidden memories and reminders live in your own prefs only ----------
const ret = (person, hiddenIds) => ({ person, retention: { identity: { label: "Someone who walks", habitId: "h1" }, hiddenIds, reminders: false }, updated: 5 });
await expect("p1 hides a memory and sets an identity (prefs/p1.retention)", true, () => call("p1", "PATCH", "p1", ret("p1", ["d1"]), "prefs"));
await expect("p1 shows it again (hiddenIds emptied)", true, () => call("p1", "PATCH", "p1", ret("p1", []), "prefs"));
await expect("p2 hides one of p1's memories in p1's prefs", false, () => call("p2", "PATCH", "p1", ret("p1", ["d1"]), "prefs"));
await expect("p2 writes retention in their own prefs claiming p1", false, () => call("p2", "PATCH", "p2", ret("p1", ["d1"]), "prefs"));
await expect("old widget login writes retention", false, () => call("family", "PATCH", "p1", ret("p1", ["d1"]), "prefs"));
await expect("a stranger writes retention", false, () => call("stranger", "PATCH", "p1", ret("p1", ["d1"]), "prefs"));

// ---------- Income Tax receipts (24 Dec 2026): private to their owner, reads included ----------
const tcase = (owner, o = {}) => ({ schemaVersion: 1, owner, year: "2026", merchant: "Klinik", date: "2026-03-10", datePrecision: "day", category: "Medical expenses",
  paidSen: 28000, refundSen: 0, claimSen: 28000, need: "", disposition: "pending", payment: null, paymentSen: null, reason: "", note: "", nextReviewAt: "",
  reviewed: false, reviewedRev: 0, rev: 1, docs: [], legacyRef: null, group: null, history: [], created: 1, updated: 1, touched: 1, ...o });
await expect("p1 adds their own tax receipt", true, () => call("p1", "PATCH", "tc1", tcase("p1"), "taxCases"));
await expect("p1 reads their own tax receipt", true, () => read("p1", "taxCases", "tc1"));
await expect("p2 reads p1's tax receipt", false, () => read("p2", "taxCases", "tc1"));
await expect("old widget login reads a tax receipt", false, () => read("family", "taxCases", "tc1"));
await expect("a stranger reads a tax receipt", false, () => read("stranger", "taxCases", "tc1"));
await expect("nobody signed in reads a tax receipt", false, () => read(null, "taxCases", "tc1"));
await expect("p1 checks a tax receipt id is free (missing doc)", true, async () => { const s = await read("p1", "taxCases", "nothere"); return s === 404 ? 200 : s; });
await expect("p2 adds a tax receipt owned by p1", false, () => call("p2", "PATCH", "tc2", tcase("p1"), "taxCases"));
await expect("p2 changes p1's tax receipt", false, () => call("p2", "PATCH", "tc1", tcase("p2", { rev: 2 }), "taxCases"));
await expect("p1 gives their tax receipt to p2", false, () => call("p1", "PATCH", "tc1", tcase("p2", { rev: 2 }), "taxCases"));
await expect("p1 moves the revision backwards", false, () => call("p1", "PATCH", "tc1", tcase("p1", { rev: 0 }), "taxCases"));
await expect("p1 saves a claim in ringgit decimals", false, () => call("p1", "PATCH", "tc1", tcase("p1", { claimSen: 280.5, rev: 2 }), "taxCases"));
await expect("p1 adds an unknown field", false, () => call("p1", "PATCH", "tc1", tcase("p1", { rev: 2, secret: "x" }), "taxCases"));
await expect("p1 corrects their receipt (rev 2)", true, () => call("p1", "PATCH", "tc1", tcase("p1", { rev: 2, claimSen: 20000 }), "taxCases"));
await expect("old widget login writes a tax receipt", false, () => call("family", "PATCH", "tc3", tcase("p1"), "taxCases"));
await expect("p2 deletes p1's tax receipt", false, () => call("p2", "DELETE", "tc1", null, "taxCases"));
const snap = (owner, o = {}) => ({ owner, year: "2026", version: 1, at: 1, complete: false, ea: false, totals: { reviewed: 0 }, rows: [], filed: null, ...o });
await expect("p1 saves a filing snapshot", true, () => call("p1", "POST", "p1_2026_v1", snap("p1"), "taxSnapshots"));
await expect("p2 reads p1's snapshot", false, () => read("p2", "taxSnapshots", "p1_2026_v1"));
await expect("p1 saves a snapshot under p2's id", false, () => call("p1", "POST", "p2_2026_v1", snap("p1"), "taxSnapshots"));
await expect("p1 rewrites a saved snapshot's rows", false, () => call("p1", "PATCH", "p1_2026_v1?updateMask.fieldPaths=rows", { rows: [{ a: 1 }] }, "taxSnapshots"));
await expect("p1 marks the snapshot filed", true, () => call("p1", "PATCH", "p1_2026_v1?updateMask.fieldPaths=filed", { filed: { date: "2027-04-30", ref: "", at: 2 } }, "taxSnapshots"));
await expect("p1 changes the filed date afterwards", false, () => call("p1", "PATCH", "p1_2026_v1?updateMask.fieldPaths=filed", { filed: { date: "2027-05-01", ref: "", at: 3 } }, "taxSnapshots"));
await expect("p1 deletes a snapshot", false, () => call("p1", "DELETE", "p1_2026_v1", null, "taxSnapshots"));

// ---------- Fitness recap (1 Jan 2027): private to its owner, reads included ----------
const rec = (owner, o = {}) => ({ owner, kind: "week", key: "2026-12-28", km: "12", hours: null, rest: { 2: true }, ph: { 0: { at: 1, z: 1, x: 0.5, y: 0.4 } }, created: 1, updated: 1, ...o });
const shot = (owner, o = {}) => ({ owner, recap: `${owner}_2026-12-28`, slot: "0", data: new Uint8Array([255, 216]), w: 1600, h: 1200, at: 1, ...o });
const R = "recaps", P = "recapPhotos", W = "p1_2026-12-28", PH = `${W}_0`;
const asked = async (who, col, owner) => (await fetch(`${BASE}:runQuery`, { method: "POST", headers: { "Content-Type": "application/json", ...(who ? { Authorization: `Bearer ${token(who)}` } : {}) },
  body: JSON.stringify({ structuredQuery: { from: [{ collectionId: col }], ...(owner ? { where: { fieldFilter: { field: { fieldPath: "owner" }, op: "EQUAL", value: { stringValue: owner } } } } : {}) } }) })).status;
await expect("p1 saves their week", true, () => call("p1", "PATCH", W, rec("p1"), R));
await expect("p1 saves their month", true, () => call("p1", "PATCH", "p1_2027-01", rec("p1", { kind: "month", key: "2027-01", rest: {}, days: { 1: true }, win: "LONGEST RUN: 8 KM" }), R));
await expect("p1 saves a photo", true, () => call("p1", "PATCH", PH, shot("p1"), P));
await expect("p1 replaces it", true, () => call("p1", "PATCH", PH, shot("p1", { at: 2 }), P));
for (const [col, id] of [[R, W], [P, PH]]) {
  await expect(`p1 reads their own (${col})`, true, () => read("p1", col, id));
  for (const who of ["p2", "family", "stranger", null]) await expect(`${who || "nobody"} reads p1's (${col})`, false, () => read(who, col, id));
  await expect(`p1 lists their own (${col})`, true, () => asked("p1", col, "p1"));
  for (const who of ["p2", "family", "stranger", null]) await expect(`${who || "nobody"} lists p1's (${col})`, false, () => asked(who, col, "p1"));
  await expect(`p2 lists everyone's (${col})`, false, () => asked("p2", col));
  for (const who of ["p2", "family", "stranger", null]) await expect(`${who || "nobody"} deletes p1's (${col})`, false, () => call(who, "DELETE", id, null, col));
}
await expect("p2 changes p1's week", false, () => call("p2", "PATCH", W, rec("p1", { km: "99" }), R));
await expect("p2 takes p1's week over", false, () => call("p2", "PATCH", W, rec("p2"), R));
await expect("p2 plants a recap under p1's id", false, () => call("p2", "PATCH", "p1_2026-12-21", rec("p2", { key: "2026-12-21" }), R));
await expect("p2 swaps p1's photo", false, () => call("p2", "PATCH", PH, shot("p2", { recap: W }), P));
await expect("p2 plants a photo in p1's recap", false, () => call("p2", "PATCH", `${W}_1`, shot("p2", { recap: W, slot: "1" }), P));
await expect("p1 gives their week to p2", false, () => call("p1", "PATCH", W, rec("p2"), R));
await expect("a stranger saves a recap", false, () => call("stranger", "PATCH", "x_2026-12-28", rec("x"), R));
await expect("a stranger saves a photo", false, () => call("stranger", "PATCH", "x_2026-12-28_0", shot("x"), P));
await expect("an unknown field on a recap", false, () => call("p1", "PATCH", W, rec("p1", { shared: true }), R));
await expect("text far too long", false, () => call("p1", "PATCH", W, rec("p1", { km: "9".repeat(81) }), R));
await expect("a photo over the size limit", false, () => call("p1", "PATCH", PH, shot("p1", { data: new Uint8Array(900001) }), P));
await expect("text where the photo should be", false, () => call("p1", "PATCH", PH, shot("p1", { data: "x" }), P));
await expect("p1 deletes their photo", true, () => call("p1", "DELETE", PH, null, P));
await expect("p1 deletes their week", true, () => call("p1", "DELETE", W, null, R));

// ---------- LHDN papers (logic/lhdn/evidence.js): the record exactly as the app makes it, private to its owner, never deleted ----------
const { newEvidence, claimOfCase } = await import("../public/logic/lhdn/evidence.js");
const { id: _ev, ...made } = newEvidence({ id: "e", owner: "p1", claim: claimOfCase({ id: "tc1", ...tcase("p1") }), file: { name: "a.jpg", type: "image/jpeg", size: 9, ext: "jpg" }, sha256: "aa", docType: "Receipt", records: [], at: 1 });
const paper = (o = {}) => ({ ...made, ...o }), E = "taxEvidence", S = "taxStore";
await expect("p1 records a paper about to go up", true, () => call("p1", "PATCH", "e1", paper(), E));
await expect("p1 records where it went", true, () => call("p1", "PATCH", "e1", paper({ itemId: "i1", driveId: "d", upload: "saved", check: "verified", rev: 2 }), E));
await expect("p1 reads it", true, () => read("p1", E, "e1"));
await expect("p2 reads p1's paper", false, () => read("p2", E, "e1"));
await expect("old widget login reads a paper", false, () => read("family", E, "e1"));
await expect("nobody signed in reads a paper", false, () => read(null, E, "e1"));
await expect("p1 checks a paper id is free (missing doc)", true, async () => { const s = await read("p1", E, "nothere"); return s === 404 ? 200 : s; });
await expect("p2 records a paper for p1", false, () => call("p2", "PATCH", "e2", paper(), E));
await expect("p2 changes p1's paper", false, () => call("p2", "PATCH", "e1", paper({ owner: "p2", claimant: "p2", rev: 3 }), E));
await expect("p1 files a paper under p2's claim", false, () => call("p1", "PATCH", "e3", paper({ claimant: "p2" }), E));
await expect("p1 points the record at another file", false, () => call("p1", "PATCH", "e1", paper({ itemId: "other", rev: 3 }), E));
await expect("p1 swaps the fingerprint", false, () => call("p1", "PATCH", "e1", paper({ itemId: "i1", sha256: "bb", rev: 3 }), E));
await expect("p1 moves the record's revision backwards", false, () => call("p1", "PATCH", "e1", paper({ itemId: "i1", rev: 1 }), E));
await expect("p1 adds an unknown field to a paper", false, () => call("p1", "PATCH", "e4", paper({ secret: 1 }), E));
await expect("p1 deletes a paper's record", false, () => call("p1", "DELETE", "e1", null, E));
const drive = (o = {}) => ({ owner: "p1", kind: "drive", driveId: "d", history: [], updated: 1, ...o });
await expect("p1 saves whose OneDrive it is", true, () => call("p1", "PATCH", "p1", drive(), S));
await expect("p1 saves a year's index facts", true, () => call("p1", "PATCH", "p1_2026", drive({ kind: "index", year: "2026", mark: 1, files: {}, lease: null }), S));
await expect("p1 saves the older files' way back", true, () => call("p1", "PATCH", "p1_migration", drive({ kind: "migration", done: {} }), S));
await expect("p2 reads p1's OneDrive setting", false, () => read("p2", S, "p1"));
await expect("p1 writes under p2's id", false, () => call("p1", "PATCH", "p2", drive(), S));
await expect("p1 writes under a made-up id", false, () => call("p1", "PATCH", "p1_x", drive(), S));
await expect("p2 takes over p1's setting", false, () => call("p2", "PATCH", "p1", drive({ owner: "p2" }), S));
await expect("p1 deletes the way back", false, () => call("p1", "DELETE", "p1_migration", null, S));

console.log(`\n${n - fails}/${n} rule checks passed.`);
process.exit(fails ? 1 : 0);
