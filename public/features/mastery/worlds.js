// The Mastery universes the family makes in the app (decided 20 Dec 2026: "I want to dive into Dune next, without code").
// masteryWorlds/{auto id}, shared by both people (shape and checks in logic/mastery.js; the shared catch-all in
// firestore.rules covers it). One listener while someone is signed in; every write stamps `by` with the signed-in person
// and goes through commit() so it confirms itself. The guide's own universes (universes.js) stay in code and are never
// written here.
import { collection, doc, setDoc, deleteDoc, onSnapshot } from "../../core/fs.js";
import { worldOf } from "../../logic/mastery.js";

let db, commit, me = () => null, onChange = () => {};
let col = null, unsub = null, list = [], state = "idle"; // idle | loading | ready | failed

export function initWorlds(o) { ({ db, commit, me = () => null, onChange = () => {} } = o); }

/** Starts the one listener (once). */
export function startWorlds() {
  if (unsub || !db) return;
  col = collection(db, "masteryWorlds");
  state = "loading";
  unsub = onSnapshot(col, (snap) => {
    list = snap.docs.map((d) => worldOf(d.id, d.data())).sort((a, b) => b.created - a.created);
    state = "ready";
    onChange();
  }, () => { state = "failed"; onChange(); });
}
export function stopWorlds() { unsub?.(); unsub = null; list = []; state = "idle"; }

export const worlds = () => list;
export const worldsState = () => state;

// What's saved for a world: only its own fields (worldOf adds `made` and the like for the pages).
const body = (w) => ({ name: w.name, tagline: w.tagline || "", blurb: w.blurb || "", tint: w.tint, ranks: w.ranks || [], tracks: w.tracks });

/** Makes a new world and resolves with its id once commit() has it (the form stays as typed if it's refused). */
export async function createWorld(w, ok) {
  const ref = doc(col), now = Date.now();
  const saved = { ...body(w), by: me(), created: now, updated: now };
  await commit(() => setDoc(ref, saved), ok);
  if (!list.some((x) => x.id === ref.id)) list = [worldOf(ref.id, saved), ...list]; // shown straight away, before the echo
  return ref.id;
}

/** Saves a change to a world: `patch` holds whole fields (tracks is replaced as a whole). Shown at once on this phone. */
export function saveWorld(id, patch, ok) {
  const now = Date.now(), full = { ...patch, by: me(), updated: now };
  list = list.map((w) => (w.id === id ? worldOf(id, { ...w, ...full }) : w));
  return commit(() => setDoc(doc(col, id), full, { merge: true }), ok);
}

export function removeWorld(id, ok) {
  list = list.filter((w) => w.id !== id);
  return commit(() => deleteDoc(doc(col, id)), ok);
}
