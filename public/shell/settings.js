// Settings: one pop-up (<dialog id="setSheet">) for everything about the app itself rather than a journal: the look,
// OneDrive, the Setel zip password, where holidays and the Dearly writer are set, install / widget / tips, Backup
// and signing out. Opened by any [data-settings] button (the header, the wheel's ⋯ menu), over whatever page is
// showing, so nobody leaves where they are. The backup block is static HTML inside the sheet (shell/backup.js wires
// it by id); the rest is drawn here each time it opens. Pieces owned by a journal come in as hooks from app.js.
import { $, esc } from "../core/util.js";
import { ico } from "../core/icons.js";
import { toast } from "../core/toast.js";
import { amountsButton } from "../core/privacy.js";
import { chooseButton } from "./amounts.js";
import { confirmDelete } from "../core/confirm.js";
import { selfId } from "../core/owner.js";
import { themeChoice, setTheme } from "./theme.js";
import { available, connection, connect, disconnect } from "./onedrive.js";
import * as drive from "./drive.js";
import { canWidget, offerWidget } from "./widget.js";
import { DEMO, exitDemo } from "./demo.js";
import { regionName, DEFAULT_REGION } from "../logic/holidays.js";
import { cleanName, cleanInterest, readCm, NAME_MAX } from "../logic/onboarding.js";
import { STARTS } from "./setup.js";
import { ownPrefs, profileDocs, onPrefs } from "./prefs.js";
import { IDS } from "../logic/onboarding.js";
import { LINKS, MODES, MODE_TEXT, cleanLinked, cleanMode, modeWhy } from "../logic/linked.js";
import { cleanToday, OPENING_NAMES, SHORTCUT_NAMES, FAVOURITE_NAMES } from "../logic/today.js";

const REOPEN = "journal-settings-reopen"; // reopen Settings after Microsoft's sign-in brings us back (this tab only)
const LOOKS = [["auto", "Like my phone"], ["light", "Day"], ["dark", "Night"]];
let h = { name: () => "", setel: null, salary: null, profile: null, today: null }, pwEdit = false;
// My profile: your own name and where you like to start. `prof` = the draft while it's open (null = not editing).
let prof = null, profBusy = false, profMsg = "";
// Linked actions (decision 07): what one journal may change in another without asking, per person (prefs/{person}.linked).
const LINKED = ownPrefs("linked");

export function initSettings(hooks) {
  h = { ...h, ...hooks };
  const sheet = $("setSheet");
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest?.("[data-settings]");
    if (b) { ev.preventDefault(); openSettings(); }
  });
  sheet.addEventListener("click", onClick);
  sheet.addEventListener("submit", onClick);
  sheet.addEventListener("change", (ev) => { if (ev.target.id === "stSalary") h.salary.pick(ev.target.value).then(paintKept, paintKept); });
  onPrefs(() => { if (sheet.open && !prof && !pwEdit) (document.activeElement?.id === "stSalary" ? paintKept : paint)(); }); // the other person's choice, or ours arriving
  sheet.addEventListener("input", (ev) => { if (!prof) return; const k = { stName: "name", stCm: "cm", stAge: "age" }[ev.target.id]; if (k) prof[k] = ev.target.value; });
  sheet.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && prof && !profBusy) { ev.preventDefault(); prof = null; profMsg = ""; paint(); sheet.querySelector("[data-st=profile]")?.focus(); } });
  addEventListener("hashchange", () => { if (sheet.open) sheet.close(); });
  drive.onDrive(() => { if (sheet.open && !prof && !pwEdit) paint(); });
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
  pwEdit = false; prof = null; profMsg = "";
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
  if (ev.type === "submit" && ev.target.id === "stProfile") { ev.preventDefault(); saveProf(); return; }
  const b = ev.target.closest("button[data-st]"); if (!b) return;
  const a = b.dataset.st;
  if (a === "close") sheet.close();
  if (a === "profile") { const p = h.profile.get(); prof = { name: p.name || "", interest: p.interest ?? null, cm: p.cm == null ? "" : String(p.cm), age: p.age == null ? "" : String(p.age), sex: p.sex ?? null }; profMsg = ""; paint(); $("stName")?.focus(); }
  if (a === "psex" && prof && !profBusy) { prof.sex = prof.sex === b.dataset.k ? null : b.dataset.k; paint(); sheet.querySelector(`[data-st=psex][data-k="${b.dataset.k}"]`)?.focus(); }
  if (a === "pcancel" && !profBusy) { prof = null; profMsg = ""; paint(); sheet.querySelector("[data-st=profile]")?.focus(); }
  if (a === "pint" && prof && !profBusy) { prof.interest = prof.interest === b.dataset.k ? null : b.dataset.k; paint(); sheet.querySelector(`[data-st=pint][data-k="${b.dataset.k}"]`)?.focus(); }
  if (a === "look") { setTheme(b.dataset.k); paint(); }
  if (a === "mytoday" && h.today) { sheet.close(); h.today.open(); }
  if (a === "link") {
    const cur = cleanLinked(LINKED.get()), kind = b.dataset.kind, mode = b.dataset.k;
    if (cleanMode(cur[kind]) === mode) return;
    LINKED.save({ ...cur, [kind]: mode }, `Saved: ${MODE_TEXT[mode]}.`).then(paint, paint);
  }
  if (a === "connect") { try { sessionStorage.setItem(REOPEN, "1"); } catch (_) {} connect(location.hash); }
  if (a === "disconnect") {
    const ok = await confirmDelete({ title: "Disconnect OneDrive on this phone?", yes: "Disconnect", note: "You can connect again any time.",
      body: "<p>Everything already in OneDrive stays there. New receipts and payslips will ask you to connect first.</p>" });
    if (ok) { disconnect(); paint(); toast("OneDrive disconnected on this phone."); }
  }
  if (a === "fconnect") { b.disabled = true; (() => { try { sessionStorage.setItem(REOPEN, "1"); } catch (_) {} return drive.connect(location.hash || "#"); })().catch((e) => { b.disabled = false; toast(e.message, { kind: "error" }); }); }
  if (a === "fdisconnect") {
    const ok = await confirmDelete({ title: "Disconnect the family OneDrive?", yes: "Disconnect", note: "Either of you can connect it again any time.",
      body: "<p>The photos already in OneDrive stay there. Until it's connected again, photos you've both already seen still show; new ones wait on the phone they were added on.</p>" });
    if (ok) drive.disconnect().then(() => toast("The family OneDrive is disconnected."), (e) => toast(e.message, { kind: "error" }));
  }
  if (a === "go") { sheet.close(); location.hash = b.dataset.to; }
  if (a === "install") { sheet.close(); $("install").click(); }
  if (a === "widget") { sheet.close(); offerWidget(); }
  if (a === "tips") { try { localStorage.setItem("journal-tip-more", "0"); localStorage.removeItem("journal-foldhint"); localStorage.setItem("journal-foldhint-days", JSON.stringify(["asked", "asked"])); } catch (_) {} toast("The tips will show again."); }
  if (a === "signout") { sheet.close(); $("signOut").click(); }
  if (a === "exitdemo") exitDemo();
}

// Save only what changed in your own profile, waiting for the real answer; a refusal keeps the draft.
async function saveProf() {
  if (!prof || profBusy) return;
  const name = cleanName(prof.name), was = h.profile.get();
  if (!name) { profMsg = "Type the name you'd like the journal to use."; paint(); $("stName")?.focus(); return; }
  const fields = {}, profile = {};
  if (name !== was.name) profile.name = name;
  // Optional numbers for BMI and calorie estimates (never saved as 0). Emptying a box, or tapping the picked sex again,
  // clears it (null = cleared, so an older value can't come back; 22 Dec 2026).
  const cmText = String(prof.cm ?? "").trim(), ageText = String(prof.age ?? "").trim();
  if (cmText) { const c = readCm(cmText); if (c.error) { profMsg = c.error; paint(); $("stCm")?.focus(); return; } if (c.cm !== was.cm) profile.cm = c.cm; }
  else if (was.cm != null) profile.cm = null;
  if (ageText) { const n = Number(ageText); if (!Number.isInteger(n) || n < 1 || n > 120) { profMsg = "Age is a whole number of years, 1 to 120."; paint(); $("stAge")?.focus(); return; } if (n !== was.age) profile.age = n; }
  else if (was.age != null) profile.age = null;
  if ((prof.sex ?? null) !== (was.sex ?? null)) profile.sex = prof.sex ?? null;
  if (Object.keys(profile).length) fields.profile = profile;
  if (cleanInterest(prof.interest) !== (was.interest ?? null)) fields.interest = prof.interest;
  if (!Object.keys(fields).length) { prof = null; paint(); toast("Nothing changed."); return; }
  profBusy = true; profMsg = ""; paint();
  try { await h.profile.save(fields); prof = null; profBusy = false; paint(); toast("Your profile is saved."); $("setSheet").querySelector("[data-st=profile]")?.focus(); }
  catch (_) { profBusy = false; profMsg = "That didn't save. What you typed is still here: try again."; paint(); }
}
function profileHtml() {
  if (!h.profile || !selfId()) return "";
  const p = h.profile.get(), start = STARTS.find((s) => s.id === p.interest);
  if (!prof) return `<div class="st-row"><div><b>${esc(p.name || "No name yet")}</b><small>${start ? `Favourite journal: ${esc(start.name)}` : "No favourite journal"} · only you can change this</small></div>
    <button type="button" class="mini" data-st="profile">Change</button></div>`;
  const busy = profBusy ? " disabled" : "";
  return `<form id="stProfile" class="st-prof" novalidate>
    <label for="stName">Your name<input id="stName" type="text" maxlength="${NAME_MAX}" autocomplete="given-name" value="${esc(prof.name)}"></label>
    <p class="note">Your favourite journal (optional). Where the app opens is under My Today.</p>
    <div class="st-picks" role="group" aria-label="Your favourite journal">${STARTS.map((s) => `<button type="button" class="chip" data-st="pint" data-k="${s.id}" aria-pressed="${prof.interest === s.id}"${busy}>${esc(s.name)}</button>`).join("")}</div>
    <p class="note">For BMI and calorie estimates, only if you want them; empty a box to clear it. ${esc(h.profile.other?.() || "The other person")} can see these too.</p>
    <div class="two"><label for="stCm">Height, cm<input id="stCm" type="number" inputmode="numeric" min="100" max="250" step="1" value="${esc(prof.cm)}"></label>
      <label for="stAge">Age<input id="stAge" type="number" inputmode="numeric" min="1" max="120" step="1" value="${esc(prof.age)}"></label></div>
    <div class="st-picks" role="group" aria-label="Sex, for calorie estimates">${["Female", "Male"].map((k) => `<button type="button" class="chip" data-st="psex" data-k="${k}" aria-pressed="${prof.sex === k}"${busy}>${k}</button>`).join("")}</div>
    <p class="note err" role="alert">${esc(profMsg)}</p>
    <div class="actions"><button type="submit" class="mini primary"${busy}>${profBusy ? "Saving…" : "Save"}</button><button type="button" class="mini" data-st="pcancel"${busy}>Cancel</button></div>
  </form>`;
}

// My Today (decision 02): where the app opens and what Today shows, your own only; arranged on the Today page itself.
function myTodayHtml(row) {
  const t = cleanToday(h.today.get());
  const cards = t.favourites.length ? t.favourites.map((k) => FAVOURITE_NAMES[k]).join(", ") : "no cards";
  return row(`Opens on ${esc(OPENING_NAMES[t.opening])}`, `${esc(t.shortcuts.map((k) => SHORTCUT_NAMES[k]).join(" and "))} · ${esc(cards)}`,
    `<button type="button" class="mini" data-st="mytoday">Arrange</button>`);
}

// "about 5 hours left", "less than an hour left"
function leftText(until) {
  const hrs = Math.floor((until - Date.now()) / 3600000);
  return hrs >= 1 ? `about ${hrs} hour${hrs === 1 ? "" : "s"} left` : "less than an hour left";
}

// The family server's one connection (shell/drive.js): Dearly's photos, for both of you.
function familyHtml() {
  if (!drive.available()) return "";
  const st = drive.driveState(), on = st?.connected === true, unknown = !st;
  if (unknown) drive.refresh().catch(() => {});
  const by = st?.by ? (st.by === selfId() ? "you" : h.profile?.other?.() || "the other person") : "";
  const since = st?.since ? new Date(st.since * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
  return `<h3 class="st-h">Family OneDrive: Dearly photos</h3>
    <p class="st-status"><span class="st-dot${on ? " is-on" : ""}" aria-hidden="true"></span>
      ${unknown ? "Checking…" : on ? `Connected${by ? ` by ${esc(by)}` : ""}${since ? ` on ${esc(since)}` : ""}` : "Not connected"}</p>
    <p class="note">One connection for both of you that stays on: you each see every Dearly photo without signing in to Microsoft. Photos go to Apps › Our Journal › Dearly in that OneDrive, and whoever owns it can see them there.</p>
    <div class="actions">
      <button type="button" class="mini${on ? "" : " primary"}" data-st="fconnect">${on ? "Connect again" : "Connect the family OneDrive"}</button>
      ${on ? `<button type="button" class="mini danger" data-st="fdisconnect">Disconnect</button>` : ""}
    </div>${available() ? `<h3 class="st-h">This phone: Ledger receipts</h3>` : ""}`;
}

function oneDriveHtml() {
  if (!available()) return DEMO ? `<p class="note">OneDrive isn't used in the demo.</p>` : familyHtml();
  const c = connection();
  return `${familyHtml()}<p class="st-status"><span class="st-dot${c.on ? " is-on" : ""}" aria-hidden="true"></span>
      ${c.on ? `Connected${c.until ? ` · ${leftText(c.until)}` : ""}` : "Not connected"}</p>
    <p class="note">Ledger's receipts and payslips go to OneDrive › Apps › Our Journal. Microsoft keeps the connection for a day, then asks again. A file you add while it isn't connected is kept on this phone and goes up by itself once you connect.</p>
    <div class="actions">
      <button type="button" class="mini${c.on ? "" : " primary"}" data-st="connect">${c.on ? "Connect again" : "Connect OneDrive"}</button>
      ${c.on ? `<button type="button" class="mini danger" data-st="disconnect">Disconnect</button>` : ""}
    </div>`;
}

// Each linked change with Ask me / Automatically / Never. Shared things say what the other person chose, since
// automatic needs both of you (logic/linked.js linkedMode).
function linkedHtml() {
  if (!selfId()) return "";
  const otherId = IDS.find((id) => id !== selfId()), other = h.profile?.other?.() || "";
  const mine = cleanLinked(LINKED.get()), theirs = other ? cleanLinked(profileDocs()[otherId]?.linked) : null;
  return Object.entries(LINKS).map(([kind, l]) => `<div class="st-link"><b>${esc(l.label)}</b>
    <div class="seg st-seg" role="group" aria-label="${esc(l.label)}">${MODES.map((k) =>
      `<button type="button" class="chip" data-st="link" data-kind="${kind}" data-k="${k}" aria-pressed="${cleanMode(mine[kind]) === k}">${MODE_TEXT[k]}</button>`).join("")}</div>
    <small>${theirs ? `${esc(other)}: ${MODE_TEXT[cleanMode(theirs[kind])]}. ` : ""}${esc(modeWhy(mine, theirs, kind, other || undefined))}</small></div>`).join("")
    + `<p class="note">Used when a receipt is saved in Stocky. Money is never added to Ledger without you checking it, and a possible duplicate always asks.</p>`;
}

// After picking the salary bank: never over a profile or password being typed, and the focus stays on the box.
function paintKept() { if (prof || pwEdit) return; paint(); $("stSalary")?.focus({ preventScroll: true }); }
function paint() {
  const look = themeChoice();
  let region = DEFAULT_REGION; try { region = localStorage.getItem("journal-cal-region") || DEFAULT_REGION; } catch (_) {}
  const installable = !$("install").hidden, widget = canWidget(), name = h.name();
  const sec = (title, body) => body ? `<section class="st-sec"><h4>${title}</h4>${body}</section>` : "";
  const row = (label, sub, btn) => `<div class="st-row"><div><b>${label}</b>${sub ? `<small>${sub}</small>` : ""}</div>${btn}</div>`;
  $("setBody").innerHTML = `
    <div class="mhead"><h3 id="setTitle">${ico("sliders")} Settings</h3><button type="button" class="mini lsx" data-st="close" aria-label="Close">✕</button></div>
    ${name ? `<p class="note">Signed in as ${esc(name)}${DEMO ? " (demo)" : ""}</p>` : ""}
    ${sec("My profile", profileHtml())}
    ${h.today && selfId() ? sec("My Today", myTodayHtml(row)) : ""}
    ${sec("Look", `<div class="seg st-seg" role="group" aria-label="Look">${LOOKS.map(([k, l]) =>
      `<button type="button" class="chip" data-st="look" data-k="${k}" aria-pressed="${look === k}">${l}</button>`).join("")}</div>`)}
    ${sec("Privacy", row("Hide amounts", "Covers money in Ledger, Today and the Calendar on this phone, for when someone's beside you", `<span class="am-pair">${amountsButton({ cls: "am-icon" })}${chooseButton()}</span>`))}
    ${sec("Linked actions", linkedHtml())}
    ${sec("OneDrive", oneDriveHtml())}
    ${h.salary ? sec("Salary bank", h.salary.html()) : ""}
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
