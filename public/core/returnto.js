// The way back (decided 16 Dec 2026: "the page that sent me is responsible; after I finish I get the option to go back
// or just carry on, never forced"). A page that sends someone to another page to do something (Baseline's check-in →
// the meal card, Grow's Quick log → the weight form, the Calendar → Dearly) calls handOff(): from then on a small
// "← Back to Baseline" pill (✕ to drop it) shows on every other page, and each save's toast offers the same button
// (backAction(), used by commit() in app.js and by confirmDelete() after a delete). Nothing ever jumps by itself. Tapping it, the ✕, reaching that page any
// other way, or TTL_MS ends it. Kept for this tab only (sessionStorage).
// Declarative too: a link or button with `data-back-here` hands off from the page it's on when tapped.
import { esc } from "./util.js";

const KEY = "journal-return", TTL_MS = 60 * 60 * 1000;
let nameOf = (hash) => "where you were", pill = null;

const read = () => {
  try { const r = JSON.parse(sessionStorage.getItem(KEY) || "null"); return r && Date.now() - r.at < TTL_MS ? r : null; } catch (_) { return null; }
};
const clear = () => { try { sessionStorage.removeItem(KEY); } catch (_) {} paint(); };
const here = () => location.hash || "#";

/** Called once by app.js: name(hash) = the page's short name ("Baseline", "Today"). */
export function initReturn({ name } = {}) {
  if (name) nameOf = name;
  addEventListener("hashchange", () => { const r = read(); if (r && r.hash === here()) clear(); else paint(); });
  document.addEventListener("click", (ev) => { if (ev.target.closest?.("[data-back-here]")) handOff(); }, true);
  paint();
}
/** Remember `back` (default: this page) as the way back. A later hand-off replaces an earlier one. */
export function handOff(back = here(), label = "") {
  if (!back || back === "#") back = here();
  try { sessionStorage.setItem(KEY, JSON.stringify({ hash: back, label: label || nameOf(back), at: Date.now(), saved: false })); } catch (_) {}
  paint();
}
/** The waiting way back as a toast button ({ label, run }), or null. Marks the pill "Done" (after a save or a delete). */
export function backAction() {
  const r = read();
  if (!r || r.hash === here()) return null;
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...r, saved: true })); } catch (_) {}
  paint();
  return { label: `Back to ${r.label}`, run: goBack };
}
export function goBack() { const r = read(); clear(); if (r) location.hash = r.hash; }

function paint() {
  const r = read(), show = r && r.hash !== here();
  if (!show) { pill?.remove(); pill = null; return; }
  if (!pill) {
    pill = document.createElement("div");
    pill.className = "backpill";
    pill.setAttribute("role", "navigation");
    pill.setAttribute("aria-label", "Way back");
    pill.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-back-x]")) clear();
      else if (ev.target.closest("[data-back-go]")) goBack();
    });
    document.body.append(pill);
  }
  const text = `${r.saved ? "Done · " : ""}Back to ${r.label}`;
  if (pill.dataset.text === text) return;
  pill.dataset.text = text;
  pill.classList.toggle("is-saved", !!r.saved);
  pill.innerHTML = `<button type="button" data-back-go><span aria-hidden="true">←</span> ${esc(text)}</button><button type="button" data-back-x aria-label="Stay here, drop the way back">✕</button>`;
}
