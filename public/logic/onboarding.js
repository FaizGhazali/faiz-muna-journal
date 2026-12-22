// Onboarding (handoff 01): who is in the journal, worked out from the old shared roster (config/people) plus each
// person's own profile in prefs/{p1|p2}.profile, and where a new person lands after choosing a name.
// Pure: no DOM, no Firestore. Tests in tests/onboarding.test.mjs.
//
// prefs/{pid} → { person, profile?: { name, cm?, born?, age?, sex? }, interest?: <journal id> | null, … }
// The profile only ever holds what that person typed themself. Nothing here invents a partner, a measurement or a
// setup entry, and config/people is never written back.

export const IDS = ["p1", "p2"];
export const NAME_MAX = 40;
// The five wheel journals a new person may start in (the ids journal-type uses), and where each opens.
export const INTERESTS = ["ledger", "weight", "meals", "diary", "stocky"];
const HOME = { ledger: "#ledger", weight: "#grow", meals: "#meals", diary: "#diary", stocky: "#stocky" };
export const CM_MIN = 100, CM_MAX = 250;

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const realDay = (s) => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);

// A name as typed: trimmed, inner spaces joined, at most NAME_MAX characters. "" when there's nothing.
export function cleanName(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX).trim();
}
export const cleanInterest = (v) => (INTERESTS.includes(v) ? v : null);
// Height typed in cm: a whole number CM_MIN..CM_MAX, else { error }.
export function readCm(text) {
  const s = String(text ?? "").trim(), v = Number(s);
  if (!s || !Number.isFinite(v) || Math.round(v) !== v || v < CM_MIN || v > CM_MAX) return { error: `Enter your height in whole cm, ${CM_MIN} to ${CM_MAX}.` };
  return { cm: v };
}

// The fields a profile may set on a person, each checked. `null` on born / cm / age / sex is an explicit "cleared"
// (Settings → My profile, 22 Dec 2026), so an old value in config/people can't come back; anything else invalid is
// simply left out (never a fake 0).
function overlay(doc, id) {
  if (!isObj(doc) || doc.person !== id || !isObj(doc.profile)) return {};
  const p = doc.profile, out = {};
  const name = typeof p.name === "string" ? cleanName(p.name) : "";
  if (name) out.name = name;
  if (p.cm === null) out.cm = null;
  else if (Number.isInteger(p.cm) && p.cm >= CM_MIN && p.cm <= CM_MAX) out.cm = p.cm;
  if (p.born === null) out.born = null;
  else if (realDay(p.born)) out.born = p.born;
  if (p.age === null) out.age = null;
  else if (Number.isInteger(p.age) && p.age >= 1 && p.age <= 120) out.age = p.age;
  if (p.sex === null) out.sex = null;
  else if (p.sex === "Male" || p.sex === "Female") out.sex = p.sex;
  return out;
}

// The people the journal shows: config/people rows (in their order) with each person's own profile laid over them
// field by field, then anyone named only in their profile. One person alone is a valid roster.
//   legacy: config/people.people, or null / undefined when there's no shared roster.
//   prefsById: { p1: prefs doc | null, p2: … }.
// → { people, error } — error ("malformed") when config/people can't be read safely; it is then never rewritten.
export function resolvePeople(legacy, prefsById = {}) {
  let rows = [];
  if (legacy != null) {
    if (!Array.isArray(legacy)) return { people: [], error: "malformed" };
    const seen = new Set();
    for (const r of legacy) {
      if (!isObj(r) || !IDS.includes(r.id) || seen.has(r.id) || typeof r.name !== "string" || !cleanName(r.name)) return { people: [], error: "malformed" };
      seen.add(r.id);
      rows.push(r);
    }
  }
  const people = rows.map((r) => merge(r, overlay(prefsById[r.id], r.id)));
  for (const id of IDS) {
    if (people.some((p) => p.id === id)) continue;
    const o = overlay(prefsById[id], id);
    if (o.name) people.push(merge({ id }, o));
  }
  return { people, error: null };
}
function merge(row, o) {
  const out = { ...row };
  for (const [k, v] of Object.entries(o)) { if (v === null) delete out[k]; else out[k] = v; }
  return out;
}

// Does this person still need to choose a name? "unknown" while anything they depend on hasn't been confirmed by the
// server (a cached absence, a slow listener, a pending local write), so setup is never shown by mistake.
//   legacy: undefined = not known yet, null = confirmed absent, array = rows.
//   self: { doc, confirmed } — their own prefs doc (null when absent) and whether the server confirmed it.
export function selfState(pid, legacy, self, people) {
  if (!IDS.includes(pid)) return "unknown";
  if (people.some((p) => p.id === pid && p.name)) return "named";
  if (legacy === undefined || !self?.confirmed) return "unknown";
  return "needs-name";
}

// Where to go once the name is saved: a real link they opened wins (it was asked for); else their interest's journal;
// else null = open the journal picker over the usual dashboard.
export function initialDestination(interest, requestedHash = "") {
  const h = String(requestedHash || "");
  if (h && h !== "#" && h !== "#idea") return h;
  return HOME[cleanInterest(interest)] || null;
}

// The prefs patch the name step writes (merged into prefs/{pid}); keeps any profile fields already there.
export function profilePatch(pid, existing, fields, now) {
  const profile = { ...(isObj(existing?.profile) ? existing.profile : {}) };
  for (const [k, v] of Object.entries(fields.profile || {})) profile[k] = v;
  const out = { person: pid, profile, updated: now };
  if ("interest" in fields) out.interest = cleanInterest(fields.interest);
  if (!existing?.created) out.created = now;
  return out;
}
// Loading a backup into prefs/{pid}: an older file (from before profiles, or one missing some of its fields) never
// erases the profile or start choice this account has now. Fields in the file win; ones it doesn't have are kept.
export function keepProfile(body, existing) {
  if (!isObj(body) || !isObj(existing)) return body;
  const out = { ...body };
  if (isObj(existing.profile)) out.profile = { ...existing.profile, ...(isObj(body.profile) ? body.profile : {}) };
  if (body.interest === undefined && existing.interest !== undefined) out.interest = existing.interest;
  return out;
}
// The saved copy already says what's being saved (a Retry after a lost answer): nothing to write again.
export function alreadySaved(existing, fields) {
  if (!isObj(existing)) return false;
  for (const [k, v] of Object.entries(fields.profile || {})) if (existing.profile?.[k] !== v) return false;
  if ("interest" in fields && (existing.interest ?? null) !== cleanInterest(fields.interest)) return false;
  return true;
}
