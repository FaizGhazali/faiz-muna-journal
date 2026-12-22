// What really happened to a save. Firestore keeps a write on this phone at once and answers only when the database has
// taken or refused it, which on a slow or dropped connection can be much later. settle() keeps those apart, so nothing
// says "Saved" before it is (Ledger, 22 Dec 2026). No Firebase, no DOM. Tests: tests/outcome.test.mjs.
export const WAIT_MS = 2500;        // how long a form waits before it says "waiting to sync"
export const WAIT_OFFLINE_MS = 250; // this phone knows it's offline: don't hold the form
const waitFor = () => (globalThis.navigator?.onLine === false ? WAIT_OFFLINE_MS : WAIT_MS);

export const FAILED = "That didn't save. Check your connection and try again.";
// Refused by the rules (not a connection problem): usually a change that isn't yours to make, or an app that needs reloading.
export const REFUSED = "That wasn't allowed, so it didn't save. Reload the app and try again.";
// An error a write throws on purpose (a two-phone conflict, a record that went) carries its own words in userText.
export const failText = (e) => (e?.code === "permission-denied" ? REFUSED : e?.userText ? String(e.userText) : FAILED);

/** Runs `write` once. first = "saved" | "pending" | "failed" (within the wait); final = "saved" | "failed", whenever the
 *  database answers. Neither ever rejects; the reason is on `error`. → { first, final }, promises of { state, error? } */
export function settle(write, wait = waitFor()) {
  let done;
  try { done = Promise.resolve(write()); } catch (e) { done = Promise.reject(e); } // a bad field throws at once
  const final = done.then(() => ({ state: "saved" }), (error) => ({ state: "failed", error }));
  let timer;
  const slow = new Promise((res) => { timer = setTimeout(() => res({ state: "pending" }), wait); });
  return { first: Promise.race([final, slow]).then((r) => { clearTimeout(timer); return r; }), final };
}
