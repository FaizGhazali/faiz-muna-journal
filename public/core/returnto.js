// The way back (decided 16 Dec 2026: "the page that sent me is responsible; after I finish I get the option to go back
// or just carry on, never forced"). A page that sends someone to another page to do something (Baseline's check-in →
// the meal card, Grow's Quick log → the weight form, the Calendar → Dearly) calls handOff(): from then on a small
// "← Back to Baseline" pill (✕ to drop it) shows on every other page, and each save's toast offers the same button
// (backAction(), used by commit() in app.js and by confirmDelete() after a delete). Nothing ever jumps by itself.
// Tapping it, the ✕, reaching that page any other way, or TTL_MS ends it. Kept for this tab only (sessionStorage).
// Automatic for every feature, old and new (decided 16 Dec 2026: "every feature, already made or in future"): a tap
// inside a page that lands in another journal (area(), e.g. Grow → Meals, Ledger → Stocky) hands off by itself.
// Menus where people pick where to go (MENUS: the wheel, the primary links and the phone's date shortcut, Grow's tabs) and `data-no-handoff` don't.
// `data-back-here` forces it for a move inside one journal; handOff(back) is for code that knows a better way back.
import { esc } from "./util.js";

const KEY = "journal-return", TTL_MS = 60 * 60 * 1000;
const TAP_MS = 1500; // a hash change this soon after a tap counts as that tap's doing
const MENUS = "#nav, #calShort, #growNav, #wheelBtn, #wheel, #wheelMenu, #topBar, .backpill, .toasts, [data-no-handoff]";
let nameOf = (hash) => "where you were", areaOf = (hash) => hash, home = () => "#", pill = null, tap = null;

const read = () => {
  try { const r = JSON.parse(sessionStorage.getItem(KEY) || "null"); return r && Date.now() - r.at < TTL_MS ? r : null; } catch (_) { return null; }
};
const clear = () => { try { sessionStorage.removeItem(KEY); } catch (_) {} paint(); };
// The dashboard ("" or "#") is whichever journal is picked: home() gives its own address, so both compare alike.
const norm = (h) => (h && h !== "#" ? h : home());
const here = () => norm(location.hash);

/** Called once by app.js: name(hash) = the page's short name ("Baseline"), area(hash) = its journal ("grow"),
 *  home() = the picked journal's own address, for the dashboard. */
export function initReturn({ name, area, home: h } = {}) {
  if (name) nameOf = name;
  if (area) areaOf = area;
  if (h) home = h;
  document.addEventListener("click", (ev) => {
    const t = ev.target.closest ? ev.target : null; if (!t) return;
    if (t.closest("[data-back-here]")) { handOff(); return; }
    tap = t.closest(MENUS) ? null : { at: Date.now() }; // a menu tap is choosing where to go, not leaving a task
  }, true);
  addEventListener("hashchange", (ev) => {
    const from = norm(ev.oldURL ? new URL(ev.oldURL).hash : location.hash), to = here(); // a hand-made event (the wheel) may have no oldURL
    const byTap = tap && Date.now() - tap.at < TAP_MS; tap = null;
    const r = read();
    if (r && norm(r.hash) === to) { clear(); return; }
    if (byTap && !r && areaOf(from) !== areaOf(to)) handOff(from); // the first page keeps it: Baseline → Meals → Stocky still offers Baseline
    paint();
  });
  paint();
}
/** Remember `back` (default: this page) as the way back. A later hand-off replaces an earlier one. */
export function handOff(back = here(), label = "") {
  back = norm(back);
  try { sessionStorage.setItem(KEY, JSON.stringify({ hash: back, label: label || nameOf(back), at: Date.now(), saved: false })); } catch (_) {}
  paint();
}
/** The waiting way back as a toast button ({ label, run }), or null. Marks the pill "Done" (after a save or a delete). */
export function backAction() {
  const r = read();
  if (!r || norm(r.hash) === here()) return null;
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...r, saved: true })); } catch (_) {}
  paint();
  return { label: `Back to ${r.label}`, run: goBack };
}
/** Is a way back already waiting? (A new hand-off would replace it: search and guides keep the earlier one.) */
export const hasReturn = () => !!read();
export function goBack() { const r = read(); clear(); if (r) location.hash = r.hash; }

function paint() {
  const r = read(), show = r && norm(r.hash) !== here();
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
