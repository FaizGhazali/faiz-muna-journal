// Settings that follow a person to any phone, and the family's starting choices (today: card layouts).
// - Each person's own: prefs/{person id} → { person, boards: { <journal>: [{ id, size }] }, crochet?, created, updated }.
//   Only that person writes it (firestore.rules). Their phone keeps a copy too (shell/board.js), so it opens
//   instantly and offline; a newer copy from the account replaces it when it arrives.
// - The family's starting layout: config/boards → { boards: { <journal>: [{ id, size }] }, by, created, updated },
//   set by either person with "Make this the starting layout". A layout nobody has arranged starts from it,
//   and so does "Start over". The demo never reaches Firestore, so its starting layout is the one in code.
// - Their profile (onboarding, handoff 01): prefs/{person}.profile → { name, cm?, born?, … } and .interest. Both people's
//   are read (family reads, as before) so the roster can include someone named only here (logic/onboarding.js).
import { doc, setDoc, getDoc, onSnapshot, runTransaction } from "../core/fs.js";
import { IDS, profilePatch, alreadySaved } from "../logic/onboarding.js";
import { cleanToday } from "../logic/today.js";
import { insightsPatch, sameShare } from "../logic/insights.js";
import { cleanRetention, retentionPatch } from "../logic/retention.js";

let db, commit, demo = false, pid = null, unsubs = [];
let mine, family; // undefined = not loaded yet, then the doc's data ({} when there's none)
// Each person's prefs doc for the roster: undefined = not heard yet, null = none, else its data; `sure` = the server said so
// (not only this phone's cache, and no write of ours still on its way).
let docs = {}, sure = {}, failed = false;
const subs = new Set();
const tell = () => subs.forEach((fn) => fn());

export function initPrefs(o) { ({ db, commit, demo = false } = o); }
// Called once the signed-in person is known (the demo plays the first person).
export function startPrefs(person) {
  if (!person || (person === pid && unsubs.length)) return;
  stopPrefs();
  pid = person;
  unsubs = [
    ...IDS.map((id) => onSnapshot(doc(db, "prefs", id), { includeMetadataChanges: true }, (s) => {
      const data = s.exists() ? s.data() : null, ok = !s.metadata?.fromCache && !s.metadata?.hasPendingWrites;
      const same = docs[id] !== undefined && sure[id] === ok && JSON.stringify(docs[id]) === JSON.stringify(data);
      docs[id] = data; sure[id] = ok;
      if (id === pid) { mine = data || {}; failed = false; }
      if (!same) tell(); // only a metadata change (cache → server with the same data) that changes nothing: stay quiet
    }, () => { if (id === pid) { docs[id] = undefined; sure[id] = false; failed = true; tell(); } })),
    onSnapshot(doc(db, "config", "boards"), (s) => { family = s.exists() ? s.data() : {}; tell(); }, () => {}),
  ];
  tell(); // a different person on this phone: the board switches to their phone copy straight away
}
export function stopPrefs() { unsubs.forEach((u) => u()); unsubs = []; pid = null; holding.clear(); mine = family = undefined; docs = {}; sure = {}; failed = false; }

// For the roster (app.js): both people's prefs docs, and whether the signed-in person's own is confirmed.
export const profileDocs = () => ({ ...docs });
export const selfPrefs = () => ({ doc: pid ? docs[pid] ?? null : null, confirmed: !!pid && docs[pid] !== undefined && !!sure[pid], failed });
export const onPrefs = (fn) => subs.add(fn);

// Save part of the signed-in person's own profile (and interest). Waits for the database's real answer (not the 2.5 s
// toast race in commit): the caller moves on only once it's saved, and keeps what was typed when it isn't.
// { profile: { name? cm? born? }, interest? }. Reads the saved copy first: when it already says this (a Retry after a
// lost answer) nothing is written again; with `guardName`, a different name already saved comes back as { conflict }.
export async function saveProfile(fields, { guardName = false } = {}) {
  if (!pid) throw new Error("not-signed-in");
  const who = pid;
  let cur = docs[who];
  try { const s = await getDoc(doc(db, "prefs", who)); cur = s.exists() ? s.data() : null; } catch (_) { /* offline: the live copy */ }
  if (who !== pid) throw new Error("signed-out");
  if (alreadySaved(cur, fields)) return { saved: true, already: true };
  const name = fields.profile?.name;
  if (guardName && name && cur?.profile?.name && cur.profile.name !== name) return { conflict: cur.profile.name };
  await setDoc(doc(db, "prefs", who), profilePatch(who, cur, fields, Date.now()), { merge: true });
  return { saved: true };
}

// My Today (decision 02): prefs/{person}.today → { opening, shortcuts, favourites }, the signed-in person's own only.
// raw = undefined while loading, null when they never saved one.
export const todayPrefs = () => ({ raw: mine === undefined ? undefined : mine.today ?? null, ready: mine !== undefined });
/** Save My Today like saveProfile: reads the saved copy first and waits for the database's real answer (not the timed
 *  toast race in commit). `base` = the saved value when the editor opened (null = none): if another phone changed it
 *  since, nothing is written and { conflict } comes back. Writes only person, today, updated (and created the first
 *  time), merged, so everything else in the doc (profile, boards, crochet…) stays. */
export async function saveToday(value, { base = null } = {}) {
  if (!pid) throw new Error("not-signed-in");
  const who = pid;
  let cur = docs[who];
  try { const s = await getDoc(doc(db, "prefs", who)); cur = s.exists() ? s.data() : null; } catch (_) { /* offline: the live copy */ }
  if (who !== pid) throw new Error("signed-out");
  const key = (t) => (t == null ? "none" : JSON.stringify(cleanToday(t)));
  if (key(cur?.today) === key(value)) return { saved: true, already: true };
  if (key(cur?.today) !== key(base)) return { conflict: cur?.today == null ? null : cleanToday(cur.today) };
  const now = Date.now();
  await setDoc(doc(db, "prefs", who), { person: who, today: value, updated: now, ...(cur?.created ? {} : { created: now }) }, { merge: true });
  return { saved: true };
}

// Insights (decision 05): prefs/{person}.insights → { muted: [categories], share: null | one snapshot }. Missing = every
// category on and nothing shared. raw = undefined while loading, null when never saved.
export const insightsPrefs = () => ({ raw: mine === undefined ? undefined : mine.insights ?? null, ready: mine !== undefined && !!sure[pid], who: pid });
/** Changes muted categories or the share, online only, in one transaction that reads the saved copy first and replaces
 *  the whole insights field (so a metric taken off a share is really gone; Firestore's merge would keep it). `base` =
 *  the share the person previewed against: if the saved one differs now, nothing is written and { conflict } comes back.
 *  Resolves only on the database's real answer (never the timed toast race). Other fields of the doc are untouched. */
export async function saveInsights(change, { base } = {}) {
  if (!pid) throw new Error("not-signed-in");
  if (!demo && typeof navigator !== "undefined" && navigator.onLine === false) throw new Error("offline"); // a transaction needs the server
  const who = pid, ref = doc(db, "prefs", who);
  return runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    if (who !== pid) throw new Error("signed-out");
    const cur = s.exists() ? s.data() : null;
    if (base !== undefined && !sameShare(cur?.insights?.share ?? null, base ?? null)) return { conflict: cur?.insights?.share ?? null };
    const now = Date.now(), insights = insightsPatch(cur?.insights, change);
    if (cur) tx.update(ref, { insights, updated: now });
    else tx.set(ref, { person: who, insights, created: now, updated: now });
    return { saved: true };
  });
}

// Retention (decision 06): prefs/{person}.retention → { identity: { label, habitId } | null, hiddenIds, reminders }.
// raw = undefined while loading, null when never saved; `sure` = the server's answer (not only this phone's copy).
export const retentionPrefs = () => ({ raw: mine === undefined ? undefined : mine.retention ?? null, ready: mine !== undefined, sure: !!pid && !!sure[pid], who: pid });
// Memories hidden on this phone whose save hasn't been confirmed (refused, offline): they stay out of lookbacks for this
// session, whatever the saved copy says, until a save goes through.
const holding = new Set();
/** Whose memories may come back: the person's prefs doc (undefined = not known yet: hold them back), plus, for the
 *  signed-in person, the hides still on their way. */
export function memoryDoc(person) {
  const d = docs[person];
  if (person !== pid || !holding.size || d === undefined) return d;
  const r = d?.retention && typeof d.retention === "object" && !Array.isArray(d.retention) ? d.retention : {};
  if (r.hiddenIds !== undefined && !Array.isArray(r.hiddenIds)) return d; // malformed stays malformed (held back anyway)
  return { ...(d || {}), retention: { ...r, hiddenIds: [...new Set([...(r.hiddenIds || []), ...holding])] } };
}
export const holdingHides = () => [...holding];
/** One change to your own retention field ({ identity } / { hide } / { unhide } / { reminders }), in a transaction that
 *  reads the saved copy first and replaces only that field (so a hide from another phone in between is kept). With
 *  `base` (the identity when the editor opened) a different saved identity comes back as { conflict } and nothing is
 *  written. Resolves only on the database's real answer. A hide is held on this phone straight away and stays held if
 *  the save fails; an unhide only shows the memory again once it's saved. */
export async function saveRetention(change, { base } = {}) {
  if (!pid) throw new Error("not-signed-in");
  const who = pid, ref = doc(db, "prefs", who);
  if (change.hide) { holding.add(change.hide); tell(); }
  if (!demo && typeof navigator !== "undefined" && navigator.onLine === false) throw new Error("offline");
  const out = await runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    if (who !== pid) throw new Error("signed-out");
    const cur = s.exists() ? s.data() : null, saved = cleanRetention(cur?.retention);
    if (base !== undefined && JSON.stringify(saved.identity) !== JSON.stringify(base ?? null)) return { conflict: saved.identity };
    const now = Date.now(), retention = retentionPatch(cur?.retention, change);
    if (cur) tx.update(ref, { retention, updated: now });
    else tx.set(ref, { person: who, retention, created: now, updated: now });
    return { saved: true };
  });
  if (out.saved && change.hide) holding.delete(change.hide);
  if (out.saved && change.unhide) holding.delete(change.unhide);
  tell();
  return out;
}

// One more field of a person's own settings (e.g. "crochet": how far they've got with each design).
export function ownPrefs(field) {
  return {
    // undefined while loading, null when there's nothing saved yet.
    get: () => (mine === undefined ? undefined : mine[field] ?? null),
    save: (value, ok) => (pid ? commit(() => setDoc(doc(db, "prefs", pid),
      { person: pid, [field]: value, updated: Date.now(), ...(mine?.created ? {} : { created: Date.now() }) }, { merge: true }), ok) : Promise.resolve()),
    changed: (fn) => subs.add(fn),
  };
}

// What one board (key = the journal, e.g. "ledger") needs.
export function boardPrefs(key) {
  const now = () => Date.now();
  return {
    who: () => pid,
    // The person's saved layout: undefined while loading, null when they never saved one.
    mine: () => (mine === undefined ? undefined : mine.boards?.[key] ?? null),
    // The family's starting layout, or null for the one in code.
    family: () => family?.boards?.[key] ?? null,
    save: (layout, ok) => (pid ? commit(() => setDoc(doc(db, "prefs", pid),
      { person: pid, boards: { [key]: layout }, updated: now(), ...(mine?.created ? {} : { created: now() }) }, { merge: true }), ok) : Promise.resolve()),
    // Only signed-in people set the family's starting layout (the demo's lives in code).
    canShare: () => !!pid && !demo,
    share: (layout, ok) => commit(() => setDoc(doc(db, "config", "boards"),
      { boards: { [key]: layout }, by: pid, updated: now(), ...(family?.created ? {} : { created: now() }) }, { merge: true }), ok),
    changed: (fn) => subs.add(fn),
  };
}
