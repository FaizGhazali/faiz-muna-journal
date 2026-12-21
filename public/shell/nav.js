// Primary navigation (decided 21 Dec 2026, CLAUDE-NAVIGATION.md): Today · Meals · Grow · Dearly · Stocky · Ledger,
// then the Calendar, as real hash links in #nav. The table is NAV in logic/nav.js; this file only draws and wires it.
// A plain tap on a journal is a deliberate pick, so it goes through pickJournal() (core/journal.js), the same contract
// as the wheel: the bare dashboard is pinned for Back, the pick is saved (journal-type), its root opens, and a tap on
// the root you're already on goes back to the top without a new history entry. Ctrl / ⌘ / Shift / middle clicks are
// left to the browser (new tab or window). Which link is current comes from the page on screen (navOf), never from the
// saved pick alone; on phones the Calendar link hides and the date shortcut (#calShort) shows the Calendar instead.
import { $, esc } from "../core/util.js";
import { viewNow, pickJournal } from "../core/journal.js";
import { NAV, navOf } from "../logic/nav.js";

const CAL_ICON = `<svg class="ico" aria-hidden="true"><use href="#i-calendar"/></svg>`;

export function initNav() {
  const nav = $("nav");
  nav.innerHTML = NAV.map((n) => `<a href="${n.href}" data-nav="${n.id}"${n.id === "calendar" ? ` class="pn-cal"` : ""}>${n.id === "calendar" ? `${CAL_ICON} ` : ""}${esc(n.label)}</a>`).join("");
  $("app").addEventListener("click", (ev) => {
    const a = ev.target.closest("#nav a[data-nav], #calShort");
    if (!a || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return; // native: new tab / window
    ev.preventDefault(); // one dispatch: pickJournal sets the address itself (no anchor jump to the view's id)
    pickJournal(a.id === "calShort" ? "calendar" : a.dataset.nav);
  });
  addEventListener("hashchange", paintNav);
  requestAnimationFrame(paintNav); // again once the phone bar has made its date shortcut (shell/topbar.js)
  paintNav();
}

/** Mark the current destination (aria-current + underline), from the address on every hashchange. */
export function paintNav() {
  const cur = navOf(viewNow());
  document.querySelectorAll("#nav a[data-nav]").forEach((a) => (a.dataset.nav === cur ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  const cal = $("calShort"); // the phone's Calendar link
  if (cal) cur === "calendar" ? cal.setAttribute("aria-current", "page") : cal.removeAttribute("aria-current");
}
