// Ledger → Accounts → Check balances (redesigned 23 Dec 2026 from docs/implementation-handoffs/08-ledger/check-balances/).
// Two views of the one sheet (#lxSheet): the list (Credit cards / Other accounts, each card's amount left, due date and
// estimate in one scan, Breakdown, Upload, Compare with bank) and one account's comparison (balance date, Ledger's figure
// for that day right above the bank's box, the result with Fix the difference / Decide later). Everything typed, the open
// breakdowns, dates, scroll and results are kept per account while the sheet is open; live data updates only the figures.
// Sums: cardDebt() / balanceOnDay() in logic/accounts.js and compareBalance() in logic/recovery.js; writes: money.js.
import { $, esc } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { amountsButton } from "../../core/privacy.js";
import { rm, toSen, shortDate } from "../../logic/ledger.js";
import { isDebt, accountBalance, cardDebt, balanceOnDay, newStartingPoint } from "../../logic/accounts.js";
import { compareBalance } from "../../logic/recovery.js";
import { openSheet, sheetBody, sheetOwner } from "./sheet.js";
import { isKnown } from "./reads.js";
import * as M from "./money.js";

let h = null; // hooks from accounts.js: { ctx, byId, live, ownerName, openFix, statementLines, lastImportDate, ESTIMATE_NOTE, done }
let st = null; // this visit's state (null while the sheet shows something else)

const day = () => h.ctx.today();
const isCard = (a) => a?.type === "credit_card";
const cardReady = () => isKnown("txns", "cycles", "transfers", "adjustments") && M.olderReady();
const sel = (attr, id) => `[${attr}="${CSS.escape(id)}"]`;
const longDate = (s) => {
  const [y, m, d] = String(s ?? "").split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
};
/** RM with a smaller currency mark; the minus stays in front. */
const amt = (sen) => { const s = rm(sen); return `${s.startsWith("−") ? "−" : ""}<small>RM</small>${s.replace(/^−?RM/, "")}`; };
const money = (sen) => (sen == null ? "Not known" : rm(sen));

export function initCheck(hooks) {
  h = hooks;
  const d = $("lxSheet");
  d.addEventListener("submit", (ev) => {
    if (!active()) return;
    ev.preventDefault();
    const id = ev.target.closest("[data-check]")?.dataset.check;
    if (id) runCompare(id);
  });
  d.addEventListener("toggle", (ev) => {
    if (!active() || !ev.target.matches?.("details[data-row]") || !ev.target.isConnected) return;
    if (ev.target.open) st.open.add(ev.target.dataset.row); else st.open.delete(ev.target.dataset.row);
  }, true);
  // Escape on a comparison goes back to the list (the list's Escape still closes the sheet).
  d.addEventListener("cancel", (ev) => { if (active() && st.page === "compare" && !st.only) { ev.preventDefault(); showList(); } });
}
const active = () => !!st && sheetOwner() === "accounts" && !!sheetBody()?.querySelector(".lcb");

// ---------- who's in it ----------
function eligible(only) {
  const data = M.moneyData();
  return h.live().filter((a) => M.mayChange(a.owner) && accountBalance(a, data).basis !== "pointer" && (!only || a.id === only))
    .sort((a, b) => Number(isCard(b)) - Number(isCard(a)));
}
const groupIds = (g) => st.ids.filter((id) => isCard(h.byId(id)) === (g === "cards"));

/** Opens Check balances: every account this person may check, or just `only` (straight to its comparison). */
export function openCheck(only = "") {
  const ids = eligible(only).map((a) => a.id);
  st = { only, ids, group: ids.some((id) => isCard(h.byId(id))) ? "cards" : "other", page: "list", sel: "", back: "",
    scroll: { cards: 0, other: 0 }, open: new Set(), otherDay: day(), drafts: {}, results: {}, out: {}, busy: new Set() };
  if (only && ids.length) return showCompare(only);
  showList();
}
const close = () => { st = null; h.done(); };
const draft = (id) => (st.drafts[id] ??= { day: day(), app: "", basis: "posted", hold: "", cid: null });
const dayOf = (a) => (isCard(a) ? draft(a.id).day : st.otherDay);

// ---------- pieces ----------
function head(title, { back = false, tabs = false } = {}) {
  const n = { cards: groupIds("cards").length, other: groupIds("other").length };
  const tab = (g, label) => `<button type="button" data-lcb-group="${g}" aria-pressed="${st.group === g}">${label} <span class="lcb-count">${n[g]}</span></button>`;
  return `<div class="lcb-head"><div class="lcb-top">
      ${back ? `<button type="button" class="lcb-ico" data-lcb-back aria-label="Back to balances">${ico("back")}</button>` : ""}
      <h2 id="lxTitle" tabindex="-1">${title}</h2>
      ${amountsButton({ cls: "lcb-ico" })}<button type="button" class="lcb-ico lcb-x" data-lxclose aria-label="Close">${ico("close")}</button></div>
    ${tabs && n.cards && n.other ? `<div class="lcb-tabs" role="group" aria-label="Kind of account">${tab("cards", "Credit cards")}${tab("other", "Other accounts")}</div>` : ""}</div>`;
}
// A small decorative card picture so similar names are told apart. It means nothing: no bank, network or number.
const PAINT = [["#123f49", "#228882", "#abe8cf"], ["#312f61", "#6569aa", "#d3ceff"], ["#733c30", "#bd7553", "#ffdda2"], ["#4a2c4f", "#8d5a8f", "#f1cdea"], ["#3d4524", "#7c8a46", "#e6eab0"]];
function cardArt(id) {
  let n = 0; for (const c of String(id)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const [base, field, thread] = PAINT[n % PAINT.length];
  const waves = Array.from({ length: 12 }, (_, i) => `<path d="M ${-37 + i * 6} 77 Q ${48 + i * 3} ${50 - i * 4} 119 ${-22 + i * 6}"/>`).join("");
  return `<svg class="lcb-plastic" viewBox="0 0 100 66" aria-hidden="true"><rect width="100" height="66" fill="${base}"/><path d="M0 56Q42 53 68 0H100V66H0Z" fill="${field}"/>
    <g fill="none" stroke="${thread}" opacity=".6" stroke-width="1">${waves}</g><rect x="12" y="18" width="19" height="14" rx="3" fill="#f3d99d"/>
    <path d="M13 46h13m6 0h8" stroke="#fff" opacity=".85" stroke-width="3" stroke-linecap="round"/></svg>`;
}
const KIND_ICON = { bank: "bank", debit: "card", ewallet: "wallet", cash: "wallet", loan: "receipt", paylater: "receipt" };
function identity(a, upload = false) {
  const art = isCard(a) ? cardArt(a.id) : `<span class="lcb-kind">${ico(KIND_ICON[a.type] ?? "bank")}</span>`;
  return `<div class="lcb-id">${art}<div><h3>${esc(a.name)}</h3><p class="lcb-owner">${esc(h.ownerName(a.owner))}</p></div>
    ${upload ? `<button type="button" class="lcb-up" data-upload-card="${esc(a.id)}" aria-label="Upload a PDF or CSV statement for ${esc(a.name)}">${ico("upload")} Upload</button>` : ""}</div>`;
}
const goBtn = (a, label) => `<button type="button" class="lcb-go" data-open-compare="${esc(a.id)}" aria-label="${label} for ${esc(a.name)}">${label} ${ico("next")}</button>`;
function dateField(attr, value) {
  return `<label class="lcb-field">Balance date<span class="lcb-date"><input type="date" ${attr} value="${esc(value)}" max="${day()}" required>
    <span aria-hidden="true">${longDate(value)}</span></span></label>`;
}

// ---------- the list ----------
function cardBody(a, data) {
  if (!cardReady()) return `${identity(a, true)}<p class="lcb-empty">Waiting for card transactions and statements…</p><div class="lcb-acts">${goBtn(a, "Compare with bank")}</div>`;
  const c = cardDebt(a, data);
  if (!c.last) {
    return `${identity(a)}<p class="lcb-empty">Upload a statement to see what’s due.${c.known && c.totalSen != null ? ` Ledger works out <b>${rm(c.totalSen)}</b> outstanding.` : ""}</p>
      <div class="lcb-missing"><button type="button" class="lcb-import" data-upload-card="${esc(a.id)}" aria-label="Upload a PDF or CSV statement for ${esc(a.name)}">${ico("upload")} Upload PDF or CSV</button>${goBtn(a, "Compare with bank")}</div>`;
  }
  const left = c.stmtLeftSen > 0;
  const badge = c.estimate || c.last.rebateSen ? '<span class="lcb-badge">Estimated</span>' : "";
  const figure = left ? `<p class="lcb-amt" data-money>${amt(c.stmtLeftSen)}</p>`
    : `<p class="lcb-settled">${c.estimate || c.last.rebateSen ? "No payment estimated" : `${ico("ok")} Statement settled`}</p>`;
  const lines = h.statementLines(c).map((r) => `<div${r.sum ? ' class="lcb-sum"' : ""}><dt>${r.label}</dt><dd>${rm(r.sen)}</dd></div>`).join("");
  return `${identity(a, true)}
    <div class="lcb-summary"><div><p class="lcb-cap">Left to pay ${badge}</p>${figure}</div>
      ${left ? `<div class="lcb-due"><p class="lcb-cap">Due date</p><p class="lcb-dueday">${ico("calendar")}${shortDate(c.due)}</p></div>` : ""}</div>
    <p class="lcb-hint">Confirm the amount with your bank before paying. This estimate accounts for posted cashback.</p>
    <div class="lcb-acts"><details data-row="${esc(a.id)}"${st.open.has(a.id) ? " open" : ""}><summary>Breakdown ${ico("down")}</summary>
      <div class="lcb-lines"><dl>${lines}</dl>${c.estimate ? `<p class="lcb-hint">${h.ESTIMATE_NOTE}</p>` : ""}${c.lastImport ? `<p class="lcb-hint">Last import ${h.lastImportDate(c)}</p>` : ""}</div></details>
      ${goBtn(a, "Compare with bank")}</div>`;
}
function ledgerOn(a, date) {
  if (isCard(a) && !cardReady()) return undefined;
  return balanceOnDay(a, M.moneyData({ day: date }), M.balances()[a.id], date);
}
function otherRow(a) {
  const v = ledgerOn(a, st.otherDay);
  return `<article class="lcb-card" data-card-item="${esc(a.id)}">${identity(a)}
    <div class="lcb-line"><div><p class="lcb-cap">${isDebt(a) ? "Ledger · still owed" : "Ledger balance"}</p><strong data-ledger="${esc(a.id)}">${money(v)}</strong></div>${goBtn(a, "Compare")}</div></article>`;
}
function listHtml() {
  if (!st.ids.length) return `${head("Check balances")}<div class="lcb-body"><div class="lcb-stack"><p class="lcb-empty">No account here you can check. A personal account can only be checked by its owner.</p>
    <button type="button" class="primary" data-lxclose>Done</button></div></div>`;
  const data = M.moneyData(), ids = groupIds(st.group);
  const inner = st.group === "cards"
    ? ids.map((id) => `<article class="lcb-card" data-card-item="${esc(id)}">${cardBody(h.byId(id), data)}</article>`).join("")
    : `${dateField('id="lcDay"', st.otherDay)}<p class="lcb-hint">The date applies to these accounts.</p>${ids.map((id) => otherRow(h.byId(id))).join("")}`;
  return `${head("Check balances", { tabs: true })}<div class="lcb-body"><div class="lcb-stack${st.group === "other" ? " lcb-other" : ""}">${inner}</div></div>`;
}
function showList(focus = st.back) {
  st.page = "list"; st.sel = "";
  render(listHtml(), focus || null);
  const body = sheetBody()?.querySelector(".lcb-body"); if (body) body.scrollTop = st.scroll[st.group];
}
function render(html, focus) {
  openSheet("accounts", `<div class="lcb">${html}</div>`, { focus, close });
}

// ---------- one account's comparison ----------
function reference(a, date) {
  if (isCard(a) && !cardReady()) return `<div class="lcb-ref is-wait"><p>Waiting for card transactions and statements… You can compare once they’ve loaded.</p></div>`;
  const sen = ledgerOn(a, date);
  if (sen == null) return `<div class="lcb-ref is-wait"><p>Ledger doesn’t know this balance yet. Comparing sets what you type as its starting balance on ${longDate(date)}.</p></div>`;
  const today = isCard(a) ? cardDebt(a, M.moneyData()) : null, est = today?.estimate ? " (estimated)" : "";
  const label = isCard(a) ? "Total outstanding" : isDebt(a) ? "Still owed" : "Balance";
  // Today's split only when it adds up to the same figure the comparison uses.
  const split = today && date === day() && today.known && today.last && today.totalSen === sen
    ? `<dl><div><dt>${today.stmtLeftSen ? `Due by ${shortDate(today.due)}` : "Left of the statement"}</dt><dd>${rm(today.stmtLeftSen)}</dd></div>
       <div><dt>${today.unbilledSen < 0 ? "Credit balance" : "Unbilled"}</dt><dd>${rm(today.unbilledSen)}</dd></div></dl>`
    : `<p>${isCard(a) ? "Use the full outstanding balance the bank shows for this date." : "Use the same date and kind of balance as your bank or wallet app."}</p>`;
  return `<div class="lcb-ref"><p class="lcb-cap">Ledger · ${label}${est}</p><p class="lcb-amt" data-money>${amt(sen)}</p>${split}</div>`;
}
const runLabel = (a, date) => (ledgerOn(a, date) === null ? "Set starting balance" : "Compare balances");
function compareHtml(a) {
  const d = draft(a.id), date = dayOf(a), debt = isDebt(a), wait = isCard(a) && !cardReady(), done = !!st.out[a.id];
  const appLabel = isCard(a) ? "Bank’s total outstanding" : debt ? "What the lender says is still owed" : "Balance in your app";
  const field = (attr, label, value, extra = "") => `<label class="lcb-field" ${extra}>${label}<span class="lcb-money"><span aria-hidden="true">RM</span>
    <input type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" ${attr} value="${esc(value)}" aria-label="${label}, in RM"></span></label>`;
  return `${head(isCard(a) ? "Compare with bank" : "Compare balance", { back: !st.only })}
    <div class="lcb-body"><form class="lcb-stack lcb-detail" data-check="${esc(a.id)}" novalidate>
      ${identity(a)}
      ${dateField(isCard(a) ? "data-check-day" : 'id="lcDay"', date)}
      <div data-ref>${reference(a, date)}</div>
      ${debt ? "" : `<label class="lcb-field">Kind of balance<select data-basis="${esc(a.id)}"><option value="posted"${d.basis === "posted" ? " selected" : ""}>Current / posted</option><option value="available"${d.basis === "available" ? " selected" : ""}>Available</option></select></label>`}
      ${field(`data-app="${esc(a.id)}"`, appLabel, d.app)}
      ${debt ? "" : field(`data-hold="${esc(a.id)}"`, "On hold, not posted yet", d.hold, `data-holdbox="${esc(a.id)}"${d.basis === "available" ? "" : " hidden"}`)}
      <p class="lcb-note" data-note role="alert"></p>
      <button type="submit" class="primary lcb-run" data-compare="${esc(a.id)}"${wait ? " disabled" : ""}${done ? " hidden" : ""}>${wait ? "Compare balances" : runLabel(a, date)}</button>
      <div class="lcb-out" data-result="${esc(a.id)}" role="status">${st.out[a.id] ?? ""}</div>
    </form></div>`;
}
function showCompare(id, back = "") {
  const a = h.byId(id); if (!a) return showList();
  st.page = "compare"; st.sel = id; if (back) st.back = back;
  render(compareHtml(a), null);
}
function resultHtml(a, r, c) {
  const back = st.only ? `<button type="button" class="primary" data-lxclose>Done</button>` : `<button type="button" class="primary" data-lcb-back>Back to balances</button>`;
  if (r.status === "unknown") return box(true, "Starting balance set", `${rm(c.appSen)} on ${longDate(c.date)} is now where ${esc(a.name)} counts from.`, back);
  if (r.status === "match") return box(true, "Matches Ledger", r.explain === "Matches Ledger." ? `Both show ${rm(c.ledgerSen)} on ${longDate(c.date)}.` : esc(r.explain), back);
  const n = rm(Math.abs(c.diffSen)), debt = isDebt(a);
  const title = debt ? `${n} ${c.diffSen > 0 ? "more" : "less"} owed` : `${n} ${c.diffSen < 0 ? "less" : "more"} in the app`;
  const hold = c.basis === "available" && c.holdSen ? ` plus ${rm(c.holdSen)} on hold` : "";
  return box(false, title, `${isCard(a) ? "The bank shows" : debt ? "The lender says" : "Your app shows"} ${rm(c.appSen)}${hold}. Ledger shows ${rm(c.ledgerSen)}.`,
    `<button type="button" class="primary" data-fix-now="${esc(a.id)}">Fix the difference</button><button type="button" class="lcb-later" data-fix-later="${esc(a.id)}">Decide later</button>`);
}
const box = (ok, title, text, acts) => `<div class="lcb-result${ok ? " is-match" : ""}">${ico(ok ? "ok" : "alert")}<div><strong>${title}</strong>${text}</div></div><div class="lcb-after">${acts}</div>`;

async function runCompare(id) {
  const a = h.byId(id), f = sheetBody()?.querySelector(sel("data-check", id)); if (!a || !f || st.busy.has(id)) return;
  const note = f.querySelector("[data-note]"), run = f.querySelector("[data-compare]"), dateEl = isCard(a) ? f.querySelector("[data-check-day]") : $("lcDay");
  const say = (msg, el) => { note.textContent = msg; el?.focus(); };
  if (isCard(a) && !cardReady()) return say("Wait for the card history to load before comparing.");
  const date = dateEl.value;
  if (!date || date > day()) return say("Pick a day up to today.", dateEl);
  const d = draft(id), appSen = toSen(d.app), basis = isDebt(a) ? "posted" : d.basis;
  const holdSen = basis === "available" && d.hold.trim() ? toSen(d.hold) : 0;
  if (!Number.isInteger(holdSen)) return say("Type what's on hold like 10.00, or leave it empty.", f.querySelector("[data-hold]"));
  const ledgerSen = ledgerOn(a, date);
  const r = compareBalance({ ledgerSen, appSen, basis, holdSen, debt: isDebt(a) });
  if (!r.ok) return say(r.error, f.querySelector("[data-app]"));
  d.cid ??= M.draftId("ledgerChecks"); // kept through a retry, so a double tap or Try again saves one check
  const c = { account: id, date, basis, appSen, ledgerSen, diffSen: r.diffSen, holdSen, status: r.status };
  const setStart = r.status === "unknown" ? newStartingPoint(a, { sen: appSen, date, at: Date.now(), by: M.me() }) : null;
  st.busy.add(id); run.disabled = true; run.textContent = "Saving…"; note.textContent = "";
  try { await M.saveCheck(d.cid, c, { setStart }); }
  catch (_) {
    st.busy.delete(id);
    if (run.isConnected) { run.disabled = false; run.textContent = "Try again"; note.textContent = "Not saved yet. Try again: it won't be saved twice."; }
    return;
  }
  st.busy.delete(id);
  st.results[id] = { id: d.cid, ...c }; d.cid = null;
  st.out[id] = resultHtml(a, r, c);
  const live = sheetBody()?.querySelector(sel("data-check", id));
  if (live) { live.querySelector("[data-compare]").hidden = true; live.querySelector("[data-result]").innerHTML = st.out[id]; live.querySelector("[data-result] button")?.focus({ preventScroll: true }); live.querySelector("[data-result]").scrollIntoView({ block: "nearest" }); }
  h.ctx.refresh();
}
/** What was typed changed: the old answer no longer applies. */
function clearFeedback(f, a) {
  delete st.out[a.id];
  f.querySelector("[data-note]").textContent = "";
  f.querySelector("[data-result]").innerHTML = "";
  const run = f.querySelector("[data-compare]");
  if (!st.busy.has(a.id)) { run.hidden = false; run.disabled = isCard(a) && !cardReady(); run.textContent = run.disabled ? "Compare balances" : runLabel(a, dayOf(a)); }
}

// ---------- events (accounts.js hands them over while Check balances is open) ----------
/** A click in the sheet. true = handled here. */
export function checkClick(b) {
  if (!active()) return false;
  const body = sheetBody().querySelector(".lcb-body");
  if (st.page === "list" && body) st.scroll[st.group] = body.scrollTop;
  if (b.dataset.lcbGroup) { st.group = b.dataset.lcbGroup; st.back = ""; showList(sel("data-lcb-group", st.group)); return true; }
  if (b.dataset.openCompare) {
    if (st.group === "other" && !$("lcDay")?.reportValidity()) return true;
    showCompare(b.dataset.openCompare, sel("data-open-compare", b.dataset.openCompare)); return true;
  }
  if (b.dataset.lcbBack !== undefined) { showList(); return true; }
  if (b.dataset.compare) return true; // the form's submit does the comparing
  if (b.dataset.fixNow) { const c = st.results[b.dataset.fixNow]; if (c) h.openFix(c); return true; }
  if (b.dataset.fixLater) { fixLater(b); return true; }
  return false;
}
async function fixLater(b) {
  const id = b.dataset.fixLater, c = st.results[id]; if (!c) return;
  b.disabled = true;
  try { await M.answerCheck(c, "later"); } catch (_) { b.disabled = false; return; }
  const back = st.only ? `<button type="button" class="primary" data-lxclose>Done</button>` : `<button type="button" class="primary" data-lcb-back>Back to balances</button>`;
  st.out[id] = `${st.out[id].replace(/<div class="lcb-after">[\s\S]*$/, "")}<p class="lcb-hint">It's waiting in Review transactions.</p><div class="lcb-after">${back}</div>`;
  const out = sheetBody()?.querySelector(sel("data-result", id)); if (out) { out.innerHTML = st.out[id]; out.querySelector("button")?.focus({ preventScroll: true }); }
  h.ctx.refresh();
}
/** Typing, a picked date or kind of balance. true = handled here. */
export function checkInput(t) {
  if (!active()) return false;
  const dateBox = t.closest(".lcb-date");
  if (dateBox) dateBox.querySelector("span").textContent = t.validity.valid ? longDate(t.value) : "";
  if (st.page === "list") {
    if (t.id === "lcDay" && t.validity.valid && t.value <= day()) {
      st.otherDay = t.value;
      for (const el of sheetBody().querySelectorAll("[data-ledger]")) { const a = h.byId(el.dataset.ledger); if (a) el.textContent = money(ledgerOn(a, st.otherDay)); }
    }
    return true;
  }
  const f = t.closest("[data-check]"), a = h.byId(f?.dataset.check); if (!a) return true;
  const d = draft(a.id);
  // input and change both arrive (change again on blur): only a real change clears the answer.
  if (t.matches("[data-app]")) { if (d.app === t.value) return true; d.app = t.value; }
  else if (t.matches("[data-hold]")) { if (d.hold === t.value) return true; d.hold = t.value; }
  else if (t.matches("[data-basis]")) { if (d.basis === t.value) return true; d.basis = t.value; f.querySelector("[data-holdbox]").hidden = t.value !== "available"; }
  else if (t.matches("[data-check-day], #lcDay")) {
    if (!t.validity.valid || t.value > day()) { f.querySelector("[data-ref]").innerHTML = ""; clearFeedback(f, a); return true; }
    if (t.value === dayOf(a)) return true;
    if (isCard(a)) d.day = t.value; else st.otherDay = t.value;
    f.querySelector("[data-ref]").innerHTML = reference(a, t.value);
  }
  else return true;
  clearFeedback(f, a);
  return true;
}
/** Data changed under the sheet: refresh only the figures, keeping what's typed, open and focused. */
export function checkChanged() {
  if (!active()) return;
  const body = sheetBody();
  if (st.page === "compare") {
    const a = h.byId(st.sel); if (!a) return showList();
    const f = body.querySelector(sel("data-check", a.id)), ref = f?.querySelector("[data-ref]"), date = dayOf(a);
    if (ref && date && date <= day()) ref.innerHTML = reference(a, date);
    const run = f?.querySelector("[data-compare]");
    if (run && !run.hidden && !st.busy.has(a.id)) { run.disabled = isCard(a) && !cardReady(); run.textContent = run.disabled ? "Compare balances" : runLabel(a, date); }
    return;
  }
  if (st.group === "other") {
    for (const el of body.querySelectorAll("[data-ledger]")) { const a = h.byId(el.dataset.ledger); if (a) el.textContent = money(ledgerOn(a, st.otherDay)); }
    return;
  }
  const data = M.moneyData(), focused = document.activeElement;
  const key = focused && ["openCompare", "uploadCard"].find((k) => focused.dataset?.[k]);
  const focusSel = key ? sel(key === "openCompare" ? "data-open-compare" : "data-upload-card", focused.dataset[key]) : focused?.tagName === "SUMMARY" ? `${sel("data-row", focused.parentElement.dataset.row)} > summary` : "";
  for (const el of body.querySelectorAll("[data-card-item]")) { const a = h.byId(el.dataset.cardItem); if (a) el.innerHTML = cardBody(a, data); }
  if (focusSel && !focused.isConnected) body.querySelector(focusSel)?.focus({ preventScroll: true });
}
