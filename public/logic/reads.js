// How sure a live read is, for money shown from several listeners at once (Ledger, 22 Dec 2026: the plan could arrive
// before the bills and spending and show the whole income as "can still spend"). Pure: no Firebase, no DOM.
// Tests: tests/reads.test.mjs.
//
// Each input is one of: pending (nothing heard) | cache (only this phone's copy) | ready (the database answered, and an
// empty answer is then really empty) | failed (the listener stopped).
const WORST = ["failed", "pending", "cache", "ready"];
/** The least sure of several states: one failed or unheard input makes the whole sum unknown. */
export const worst = (states) => WORST.find((w) => states.includes(w)) ?? "ready";
/** Known well enough to show a figure (an estimate while it's "cache"). */
export const known = (state) => state === "ready" || state === "cache";

/** Follows the inputs named in `keys`. begin() starts a new round (sign-in, retry): everything is pending again and
 *  answers still on their way from the round before are ignored, so stop / start never mixes two rounds. */
export function createReads(keys) {
  let round = 0, at = {};
  const reset = () => { at = Object.fromEntries(keys.map((k) => [k, { state: "pending", empty: true, sig: null }])); };
  reset();
  return {
    begin() { round++; reset(); return round; },
    /** A snapshot came in. → null when it's from an older round, else { data: the documents changed, state: only or also
     *  how sure it is changed }. The same documents arriving again (cache, then the server) still move the state. */
    got(r, key, { fromCache = false, empty = false, sig = "" } = {}) {
      if (r !== round) return null;
      const was = at[key], state = fromCache ? "cache" : "ready";
      at[key] = { state, empty, sig };
      return { data: was.sig !== sig || was.state === "pending" || was.state === "failed", state: was.state !== state };
    },
    failed(r, key) {
      if (r !== round) return null;
      const was = at[key].state; at[key] = { ...at[key], state: "failed" };
      return { data: false, state: was !== "failed" };
    },
    state: (...ks) => worst((ks.length ? ks : keys).map((k) => at[k].state)),
    /** Which of these this phone has nothing of yet and the database hasn't confirmed as empty. */
    unsure: (...ks) => ks.filter((k) => at[k].state === "cache" && at[k].empty),
  };
}
