// Settings: one pop-up (<dialog id="setSheet">) for everything about the app itself rather than a journal: the look,
// OneDrive, the Setel zip password, where holidays and the Dearly writer are set, install / widget / tips, Backup
// and signing out. Opened by any [data-settings] button (the header, the wheel's ⋯ menu), over whatever page is
// showing, so nobody leaves where they are. The backup block is static HTML inside the sheet (shell/backup.js wires
// it by id); the rest is drawn here each time it opens. Pieces owned by a journal come in as hooks from app.js.
import { $, esc } from "../core/util.js";
import { ico } from "../core/icons.js";
import { toast } from "../core/toast.js";
import { confirmDelete } from "../core/confirm.js";
import { selfId } from "../core/owner.js";
import { themeChoice, setTheme } from "./theme.js";
import { available, connection, connect, disconnect } from "./onedrive.js";
import { canWidget, offerWidget } from "./widget.js";
import { DEMO, exitDemo } from "./demo.js";
import { regionName, DEFAULT_REGION } from "../logic/holidays.js";

const REOPEN = "journal-settings-reopen"; // reopen Settings after Microsoft's sign-in brings us back (this tab only)
const LOOKS = [["auto", "Like my phone"], ["light", "Day"], ["dark", "Night"]];
let h = { name: () => "", setel: null }, pwEdit = false;

export function initSettings(hooks) {
  h = { ...h, ...hooks };
  const sheet = $("setSheet");
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest?.("[data-settings]");
    if (b) { ev.preventDefault(); openSettings(); }
  });
  sheet.addEventListener("click", onClick);
  sheet.addEventListener("submit", onClick);
  addEventListener("hashchange", () => { if (sheet.open) sheet.close(); });
  // Back from connecting OneDrive: open Settings again once the app is showing.
  let back = false; try { back = sessionStorage.getItem(REOPEN) === "1"; sessionStorage.removeItem(REOPEN); } catch (_) {}
  if (back) {
    const t0 = Date.now(), wait = setInterval(() => {
      if (!$("app").hidden) { clearInterval(wait); setTimeout(openSettings, 400); }
      else if (Date.now() - t0 > 20000) clearInterval(wait);
    }, 250);
  }
}

export function openSettings() {
  pwEdit = false;
  paint();
  const s = $("setSheet"); if (!s.open) s.showModal();
}

async function onClick(ev) {
  const sheet = $("setSheet");
  if (ev.type === "click" && ev.target === sheet) { sheet.close(); return; } // the dim area outside
  if (h.setel && ev.target.closest("[data-sp], [data-sp-form]")) {
    const did = await h.setel.click(ev, selfId());
    if (did === "edit") { pwEdit = true; paint(); $("spPw")?.focus(); }
    if (did === "close") { pwEdit = false; paint(); }
    if (did === "saved") { pwEdit = false; paint(); toast("Setel password saved on this phone."); }
    if (did === "removed") { pwEdit = false; paint(); toast("Setel password removed from this phone."); }
    return;
  }
  const b = ev.target.closest("button[data-st]"); if (!b) return;
  const a = b.dataset.st;
  if (a === "close") sheet.close();
  if (a === "look") { setTheme(b.dataset.k); paint(); }
  if (a === "connect") { try { sessionStorage.setItem(REOPEN, "1"); } catch (_) {} connect(location.hash); }
  if (a === "disconnect") {
    const ok = await confirmDelete({ title: "Disconnect OneDrive on this phone?", yes: "Disconnect", note: "You can connect again any time.",
      body: "<p>Everything already in OneDrive stays there. New receipts and payslips will ask you to connect first.</p>" });
    if (ok) { disconnect(); paint(); toast("OneDrive disconnected on this phone."); }
  }
  if (a === "go") { sheet.close(); location.hash = b.dataset.to; }
  if (a === "install") { sheet.close(); $("install").click(); }
  if (a === "widget") { sheet.close(); offerWidget(); }
  if (a === "tips") { try { localStorage.setItem("journal-tip-more", "0"); localStorage.removeItem("journal-foldhint"); } catch (_) {} toast("The tips will show again."); }
  if (a === "signout") { sheet.close(); $("signOut").click(); }
  if (a === "exitdemo") exitDemo();
}

// "about 5 hours left", "less than an hour left"
function leftText(until) {
  const hrs = Math.floor((until - Date.now()) / 3600000);
  return hrs >= 1 ? `about ${hrs} hour${hrs === 1 ? "" : "s"} left` : "less than an hour left";
}

function oneDriveHtml() {
  if (!available()) return DEMO ? `<p class="note">OneDrive isn't used in the demo.</p>` : "";
  const c = connection();
  return `<p class="st-status"><span class="st-dot${c.on ? " is-on" : ""}" aria-hidden="true"></span>
      ${c.on ? `Connected${c.until ? ` · ${leftText(c.until)}` : ""}` : "Not connected"}</p>
    <p class="note">Ledger's receipts and payslips go to OneDrive › Apps › Our Journal. Microsoft keeps the connection for a day, then asks again.</p>
    <div class="actions">
      <button type="button" class="mini${c.on ? "" : " primary"}" data-st="connect">${c.on ? "Connect again" : "Connect OneDrive"}</button>
      ${c.on ? `<button type="button" class="mini danger" data-st="disconnect">Disconnect</button>` : ""}
    </div>`;
}

function paint() {
  const look = themeChoice();
  let region = DEFAULT_REGION; try { region = localStorage.getItem("journal-cal-region") || DEFAULT_REGION; } catch (_) {}
  const installable = !$("install").hidden, widget = canWidget(), name = h.name();
  const sec = (title, body) => body ? `<section class="st-sec"><h4>${title}</h4>${body}</section>` : "";
  const row = (label, sub, btn) => `<div class="st-row"><div><b>${label}</b>${sub ? `<small>${sub}</small>` : ""}</div>${btn}</div>`;
  $("setBody").innerHTML = `
    <div class="mhead"><h3 id="setTitle">${ico("sliders")} Settings</h3><button type="button" class="mini lsx" data-st="close" aria-label="Close">✕</button></div>
    ${name ? `<p class="note">Signed in as ${esc(name)}${DEMO ? " (demo)" : ""}</p>` : ""}
    ${sec("Look", `<div class="seg st-seg" role="group" aria-label="Look">${LOOKS.map(([k, l]) =>
      `<button type="button" class="chip" data-st="look" data-k="${k}" aria-pressed="${look === k}">${l}</button>`).join("")}</div>`)}
    ${sec("OneDrive", oneDriveHtml())}
    ${h.setel && selfId() ? sec("Setel statement", `<div class="lsetelpw">${h.setel.html(selfId(), { editing: pwEdit })}</div>`) : ""}
    ${sec("Set in their own place", [
      row("Public holidays", esc(regionName(region)), `<button type="button" class="mini" data-st="go" data-to="#calendar">Change</button>`),
      row("Dearly writer", "This phone or cloud, About you, privacy", `<button type="button" class="mini" data-st="go" data-to="#diary/ai">Open</button>`),
    ].join(""))}
    ${sec("This phone", [
      installable ? row("Install the app", "Opens like an app from your home screen", `<button type="button" class="mini" data-st="install">Install</button>`) : "",
      widget ? row("Home-screen widget", "Your next move on the home screen", `<button type="button" class="mini" data-st="widget">Get it</button>`) : "",
      row("Tips", "Show the little how-to bubbles again", `<button type="button" class="mini" data-st="tips">Show again</button>`),
    ].join(""))}`;
  $("setFoot").innerHTML = DEMO
    ? `<button type="button" data-st="exitdemo">Exit demo</button>`
    : selfId() ? `<button type="button" data-st="signout">Sign out</button>` : "";
}
