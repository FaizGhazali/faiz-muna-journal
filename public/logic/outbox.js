// Spending on its way to the database: what Add spending sent, until the database has said yes or no. It keeps what was
// typed, so a refusal that comes late (after the form is closed, or after a reload) can still be opened and saved again
// under the same document id, never as a second purchase. No Firebase, no DOM: the write and the storage are passed in.
// Tests: tests/outbox.test.mjs.
//
// An item: { id (the ledgerTxns doc id), form (what was typed), what ("RM12.50 at Kopi"), state, op? }
//   sending  just sent, still inside the wait            waiting  on this phone, the database hasn't answered
//   refused  not saved; kept until it's sent again       saved    in the journal (kept only while its sheet is open)
//   undoing  Undo sent, not answered yet
import { settle } from "../core/outcome.js";

export function createOutbox({ load = () => [], store = () => {}, changed = () => {}, wait } = {}) {
  let items = new Map(), round = 0;
  const keep = () => store([...items.values()].filter((x) => x.state !== "saved"));
  const set = (x, state) => { x.state = state; keep(); };
  const mine = (x, r) => r === round && items.get(x.id) === x;

  return {
    /** Another person signed in, or the app opened: what this phone still had waiting for them. */
    open() { round++; items = new Map(load().map((x) => [x.id, { ...x, live: false }])); },
    get: (id) => items.get(id) ?? null,
    list: (...states) => [...items.values()].filter((x) => states.includes(x.state)),
    drop(id) { items.delete(id); keep(); },

    /** Sends one purchase. → "saved" | "waiting" | "failed" (at once: the form still has it, so it isn't kept here).
     *  A later answer goes to changed(item, "saved" | "refused", error). */
    async send({ id, form, what }, write) {
      const x = { id, form, what, state: "sending", live: true }, r = round; // live: this page hears the answer itself
      items.set(id, x); keep();
      const out = settle(write, wait), first = await out.first;
      if (!mine(x, r)) return first.state === "pending" ? "waiting" : first.state;
      if (first.state === "failed") { items.delete(id); keep(); changed(x, "failed", first.error); return "failed"; }
      if (first.state === "saved") { set(x, "saved"); return "saved"; }
      set(x, "waiting");
      out.final.then((res) => {
        if (!mine(x, r)) return;
        const ok = res.state === "saved";
        x.refused = !ok;
        if (x.state === "undoing") { keep(); return; } // the Undo's own answer decides what's said
        set(x, ok ? "saved" : "refused"); changed(x, ok ? "saved" : "refused", res.error);
      });
      return "waiting";
    },

    /** Takes that one purchase back out. → "undone" | "undoing" | "kept" (it's still in the journal).
     *  A later answer goes to changed(item, "undone" | "kept", error). */
    async undo(id, write) {
      const x = items.get(id), r = round; if (!x || x.state === "undoing") return x ? "undoing" : "kept";
      const before = x.state; x.live = true;
      set(x, "undoing");
      const out = settle(write, wait);
      const end = (res, late) => {
        if (!mine(x, r)) return "kept";
        // A refused purchase was never there: whatever the delete was told, there's nothing left to take out.
        const gone = res.state === "saved" || x.refused === true, word = gone ? "undone" : "kept";
        if (gone) { items.delete(id); keep(); } else set(x, x.refused === false ? "saved" : before);
        if (late) changed(x, word, res.error);
        return word;
      };
      const first = await out.first;
      if (first.state !== "pending") return end(first, false);
      out.final.then((res) => end(res, true));
      return "undoing";
    },

    /** The app was closed while something waited: Firestore still sends it, but its answer went with the page. Once the
     *  database's own list is in, has(id) (async, true / false / null = can't tell) says how it went. */
    async settleOld(has) {
      const r = round;
      for (const x of [...items.values()].filter((y) => ["sending", "waiting", "undoing"].includes(y.state) && !y.live)) {
        const was = x.state, there = await has(x.id);
        if (!mine(x, r) || there == null || x.state !== was) continue; // answered meanwhile, or by another look
        if (x.state === "undoing") { items.delete(x.id); keep(); changed(x, there ? "kept" : "undone"); }
        else if (there) { items.delete(x.id); keep(); }
        else { set(x, "refused"); changed(x, "refused"); }
      }
    },
  };
}
