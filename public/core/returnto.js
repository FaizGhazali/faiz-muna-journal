// "Come back here after saving": a page sends someone to a form elsewhere (Grow's Quick log → the weight form, a
// workout, an idea) and wants them back once it's saved. setReturn(hash, scope) remembers where to go back to while
// the address stays inside `scope` (a regex source, e.g. "^#train"); wandering off anywhere else forgets it, so a
// later save never jumps somewhere unexpected. Kept for this tab only (sessionStorage), and only for a while.
const KEY = "journal-return", TTL_MS = 30 * 60 * 1000;

const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (_) { return null; } };
const clear = () => { try { sessionStorage.removeItem(KEY); } catch (_) {} };

export function setReturn(hash, scope) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ hash, scope, at: Date.now() })); } catch (_) {}
}
// Where to go back to (and forgets it), or "" when nothing is waiting.
export function takeReturn() {
  const r = read();
  clear();
  return r && Date.now() - r.at < TTL_MS && new RegExp(r.scope).test(location.hash) ? r.hash : "";
}
// Forget it as soon as the address leaves the form's pages.
addEventListener("hashchange", () => { const r = read(); if (r && !new RegExp(r.scope).test(location.hash)) clear(); });
