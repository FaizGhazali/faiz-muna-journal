// The demo ("Try the demo"): made-up data in this tab only (memdb.js + sample.js). app.js never starts Firebase
// sign-in or the real database while it's on. This file is the switch: the buttons and the "Start over" / "Exit demo" bar.
import { $ } from "../core/util.js";

// Ledger's practice journal (features/ledger/guide.js) opens /?practice=ledger in a new tab: the demo, with sample money,
// marked as practice so the bar says how to get back. The real journal in the other tab is never touched.
(() => { try { if (new URLSearchParams(location.search).get("practice") === "ledger") { sessionStorage.setItem("journal-demo", "1"); sessionStorage.setItem("journal-practice", "1"); history.replaceState(null, "", location.pathname + location.hash); } } catch (_) {} })();
export const DEMO = (() => { try { return sessionStorage.getItem("journal-demo") === "1"; } catch (_) { return false; } })();
export const PRACTICE = DEMO && (() => { try { return sessionStorage.getItem("journal-practice") === "1"; } catch (_) { return false; } })();

// Clears the demo's own keys in this tab. journal-theme stays so the day/night choice carries on.
function clearDemo(keepOn) {
  try {
    Object.keys(sessionStorage).filter((k) => k.startsWith("journal-") && k !== "journal-theme" && !(keepOn && (k === "journal-demo" || k === "journal-practice"))).forEach((k) => sessionStorage.removeItem(k));
  } catch (_) {}
}
const restart = () => { scrollTo(0, 0); location.replace(location.pathname); }; // start at the dashboard, not a #page

/** Leaves the demo for the sign-in form. `page` (a #hash) stays in the address, so it's what opens after signing in. */
export function exitDemo(page = "") {
  clearDemo(false);
  if (!page) return restart();
  scrollTo(0, 0);
  history.replaceState(null, "", location.pathname + page);
  location.reload();
}

export function initDemo() {
  document.querySelectorAll("[data-demo]").forEach((b) => b.addEventListener("click", () => {
    try { sessionStorage.setItem("journal-demo", "1"); } catch (_) { $("loginMsg").textContent = "The demo needs this browser to allow site storage."; return; }
    restart();
  }));
  $("demoReset").addEventListener("click", () => { clearDemo(true); restart(); });
  // Practice: back to the real journal (this tab closes when the journal opened it, else it signs back in there).
  $("demoExit").addEventListener("click", () => { if (!PRACTICE) return exitDemo(); clearDemo(false); if (window.opener && !window.opener.closed) window.close(); exitDemo("#ledger/guide"); });
  if (DEMO) { $("demoBar").hidden = false; $("signOut").hidden = true; }
  if (PRACTICE) {
    $("demoBar").querySelector("p").innerHTML = "<b>Practice with sample money.</b> Nothing here touches your journal, and it's gone when you close this tab.";
    $("demoExit").textContent = "Back to my journal";
  }
}
