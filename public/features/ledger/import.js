// Ledger: import a card statement (PDF read on this device, or pasted lines), check it against what was
// logged, accept in one go, then close the cycle with the real balance and save its rebate.
// The parsing and matching are pure (ledgerimport.js); this file is the #ledgerImport panel.
import { collection, doc, writeBatch } from "../../core/fs.js";
import { $, esc, addDays } from "../../core/util.js";
import { confirmDelete } from "../../core/confirm.js";
import { canEdit, viewOnly } from "../../core/owner.js";
import { toast } from "../../core/toast.js";
import { SYSTEM_CATEGORIES, rm, shortDate, cycleOf, cycleForTxn, lastStatement, toSen, computeRebate, rebateSnapshot, programFor } from "../../logic/ledger.js";
import { pageLines, scanLines, parseStatement, parsePasted, checkTotals, reconcile, tally, candidates, suggestPattern, parseSheet, sheetDupes, txnOrigin, copyOf } from "../../logic/ledgerimport.js";
import { parseCimbCsv, csvCandidates, csvMissing } from "../../logic/cimbcsv.js";
import { parsePbbCsv } from "../../logic/pbbcsv.js";
import { importAccounts, importTypes, importTarget, statementProblem } from "../../logic/importtargets.js";
import { ico } from "../../core/icons.js";
import { amountsButton } from "../../core/privacy.js";

import { openLocalPdf } from "./pdf.js";
import { readPdfPages } from "../../core/ocr.js";
import { selfId } from "../../core/owner.js";
import { isZip, readSetelZip, rememberTyped, setelState, zipPwHtml, setelHtml, setelChange, totalText, saveSetel } from "./setelimport.js";
import { passHtml, onPassClick } from "./setelpass.js";

const BATCH = 400;

const CATS = SYSTEM_CATEGORIES.filter((c) => !c.hidden);
const cat = (id) => SYSTEM_CATEGORIES.find((c) => c.id === id) ?? SYSTEM_CATEGORIES.find((c) => c.id === "other");
const MARK = { matched: ico("ok"), category: ico("tag"), amount: ico("alert"), new: ico("plus"), missing: ico("miss") };
const ORDER = ["amount", "category", "new", "missing", "matched"];
const HEAD = {
  amount: "Different amount", category: "Different category", new: "On the statement, not logged", missing: "Logged, not on this statement", matched: "Matched",
};
const CSV_HEAD = { ...HEAD, new: "New", missing: "Logged, not on this list", matched: "Already in Ledger" };
// Merchant = the statement provider. Each owns its readers, keyed by the type importTypes() allows for the account
// (paste and sheet are the typed fallbacks below the files). Different providers can accept the same extension.
const sources = {
  cimb: {
    name: "CIMB", icon: "card", about: "Statement PDF · Clicks CSV · pasted lines", keywords: "cimb petronas bank credit card clicks spreadsheet paste pdf csv statement",
    readers: {
      pdf: { format: "PDF", icon: "file", label: "Statement PDF", hint: "Check the monthly statement and close this card's cycle with its rebate.",
        accept: "application/pdf,.pdf", matches: (f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf", read: () => openPdf("") },
      csv: { format: "CSV", icon: "note", label: "Clicks history CSV", hint: "Fill in payments and purchases so far. Nothing is closed.",
        accept: ".csv,text/csv", matches: (f) => /\.csv$/i.test(f.name) || /csv/i.test(f.type), read: () => openCsv(CSV_KINDS.clicks) },
    },
  },
  pbb: {
    name: "Public Bank", icon: "card", about: "Transaction CSV from PBe", keywords: "public bank pbb pbe mastercard visa credit card csv statement",
    readers: {
      csv: { format: "CSV", icon: "note", label: "Transaction CSV", hint: "Fill in payments and purchases from PBe's Statement.csv. Nothing is closed.",
        accept: ".csv,text/csv", matches: (f) => /\.csv$/i.test(f.name) || /csv/i.test(f.type), read: () => openCsv(CSV_KINDS.pbb) },
    },
  },
  setel: {
    name: "Setel", icon: "fuel", about: "Setel ZIP from your email", keywords: "setel petrol fuel petronas zip wallet",
    readers: {
      zip: { format: "ZIP", icon: "folder", label: "Setel ZIP", hint: "The original ZIP from your Setel email. Only this card's charges are reviewed.",
        accept: "application/zip,.zip", matches: isZip, read: () => openZip("") },
    },
  },
};
// The CSVs that fill in spending without closing a statement: how each is read and named.
const CSV_KINDS = {
  clicks: { parse: parseCimbCsv, label: "Clicks history", via: "clicks_csv",
    notIt: "This isn't a CIMB Clicks history CSV. In Clicks, open the card's transactions and download them as CSV.",
    about: "Clicks CSVs don't name the card",
    note: "This only fills in spending. The statement PDF still closes the month and works out the rebate, and it matches these instead of adding them twice." },
  pbb: { parse: parsePbbCsv, label: "Public Bank CSV", via: "pbb_csv",
    notIt: "This isn't a Public Bank transaction CSV. In PBe, open the card's transactions and download them as CSV.",
    about: "Checked against the card's last four digits",
    note: "This only fills in spending: no statement is closed and no rebate is worked out. Importing the same file again matches these instead of adding them twice." },
};
const STEPS = ["Merchant", "Account", "File type"];
const KIND = { credit_card: "Credit card", debit: "Debit card" };

function filterSources() {
  const query = $("liSearch").value.trim().toLowerCase();
  let count = 0;
  for (const row of $("ledgerImport").querySelectorAll("[data-source]")) {
    const source = sources[row.dataset.source];
    row.hidden = ![source.name, source.keywords, source.about].join(" ").toLowerCase().includes(query);
    if (!row.hidden) count++;
  }
  $("liEmpty").hidden = count > 0;
}

function stepsHtml(n) {
  return `<ol class="li-steps" aria-label="Import setup">${STEPS.map((t, i) => `<li${i < n ? ' class="done"' : ""}${i === n ? ' aria-current="step"' : ""}>${t}</li>`).join("")}</ol>`;
}

function directory() {
  return `<h3>Who is the statement from?</h3>
    <input id="liSearch" type="search" placeholder="Find a provider or file type" aria-label="Find a provider or file type" autocomplete="off">
    ${Object.entries(sources).map(([id, source]) => `
      <button type="button" class="li-source" data-source="${id}">
        <span class="li-symbol">${ico(source.icon)}</span>
        <span>${source.name}<small>${source.about}</small></span>
        ${ico("next")}
      </button>`).join("")}
    <p id="liEmpty" role="status" hidden>No matching provider. Try CIMB, Public Bank, Setel, PDF, CSV or ZIP.</p>`;
}

const ownerName = (a) => ctx.people().find((p) => p.id === a.owner)?.name ?? "Household";
const kindOf = (a) => (a.supplementaryOf ? "Supplementary card" : KIND[a.type] ?? "Card");
const cardLabel = (a) => `${a.name}${a.last4 ? ` ··${a.last4}` : ""}`;
// What a selection depends on: if any of it changes while importing, the import asks for the account again.
const sig = (a) => (a ? [a.type, a.last4 ?? "", a.supplementaryOf ?? "", a.issuer ?? "", a.statementDay ?? "", a.program ?? "", a.active !== false].join("|") : "");

function accountList(source) {
  const st = ctx.accountsState?.() ?? "ready";
  if (st === "pending" && !ctx.accounts().length) return `<div class="li-empty" role="status"><p>Loading your cards…</p></div>`;
  if (st === "failed" && !ctx.accounts().length) return `<div class="li-empty" role="status"><p>Your cards couldn't be loaded.</p><div class="actions"><button type="button" data-lretry>Try again</button></div></div>`;
  const rows = importAccounts(imp.source, ctx.accounts(), ctx.programs(), imp.hint);
  const bank = sources[imp.source]?.name ?? "";
  if (!rows.length) {
    const need = imp.source === "setel" ? "Setel needs the card you paid with, with its last four digits saved." : `${bank} needs an active credit card issued by ${bank}.`;
    return `<div class="li-empty" role="status"><p>No card fits this import. ${need}</p><p><a href="#ledger/accounts">Add or fix a card on Accounts</a></p></div>`;
  }
  const seen = new Map();
  for (const { account: a } of rows) seen.set(cardLabel(a), (seen.get(cardLabel(a)) ?? 0) + 1);
  const row = ({ account: a }) => `<button type="button" class="li-source li-acct" data-account="${esc(a.id)}">
      <span class="li-symbol">${ico(a.type === "debit" ? "bank" : "card")}</span>
      <span>${esc(a.name)}<small>${[a.last4 ? `··${esc(a.last4)}` : "", esc(ownerName(a)), kindOf(a), seen.get(cardLabel(a)) > 1 && a.statementDay ? `statement day ${esc(a.statementDay)}` : ""].filter(Boolean).join(" · ")}</small></span>
      ${ico("next")}</button>`;
  const sure = rows.filter((x) => !x.unverified), other = rows.filter((x) => x.unverified);
  return `<h3>Which account is it for?</h3>
    ${sure.map(row).join("")}
    ${other.length ? `<h4 class="li-group">Other cards · choose only if issued by ${esc(bank)}</h4>${other.map(row).join("")}` : ""}
    ${[...seen.values()].some((n) => n > 1) ? `<p class="note">Two cards have the same name. Give them different nicknames on Accounts to tell them apart.</p>` : ""}`;
}

function fileOptions(a) {
  const types = importTypes(imp.source, a, ctx.programs()), files = Object.entries(sources[imp.source].readers).filter(([k]) => types.includes(k));
  return `<h3>Which file?</h3>
    <div class="li-files">${files.map(([key, file]) => `
      <label class="lway lfile"><b>${ico(file.icon)} ${file.label}</b><span>${file.hint}</span>
        <input type="file" class="lipick" data-reader="${key}" accept="${file.accept}">
      </label>`).join("")}</div>`;
}

// ---------- the dialog: one header (Back, title, close, where it goes), one scrolling body, one footer ----------
// The importer is a native modal (#liDialog around #ledgerImport), so nothing on Cards moves while it's open.
const TITLE = { review: "Review import", sheet: "Review import", setel: "Review import" };
// meta: HTML already escaped by the caller (format · dates); stats: the summary strip, or "".
function headHtml({ back = false, meta = "", stats = "" } = {}) {
  const a = account();
  return `<div class="li-head">
    <div class="li-bar">${back ? `<button type="button" class="li-icon" id="liBack" aria-label="Back">${ico("back")}</button>` : ""}
      <h2 id="liTitle" tabindex="-1">${TITLE[imp.step] ?? "Import statement"}</h2>
      ${amountsButton({ cls: "li-icon" })}<button type="button" class="li-icon li-x" id="liX" aria-label="Close import">${ico("close")}</button></div>
    ${a ? `<p class="li-target" aria-label="Importing into"><span class="li-acc">${ico(a.type === "debit" ? "bank" : "card")}<b>${esc(cardLabel(a))}</b><span aria-hidden="true">·</span><b>${esc(ownerName(a))}</b></span>
      <span class="li-meta">${esc(sources[imp.source]?.name ?? "")}${meta ? ` · ${meta}` : ""}</span></p>` : ""}
    ${stats}</div>`;
}
const statsHtml = (items) => `<dl class="li-stats">${items.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
// The footer: the live summary and the save message on one side, the step's own buttons on the other.
const footHtml = (buttons, sum = "", msg = imp.msg) => `<div class="li-fsum">${sum}<p class="msg" id="liMsg" aria-live="polite">${esc(msg ?? "")}</p></div><div class="li-acts">${buttons}</div>`;
// Repaints the dialog. The same step keeps the body's scroll; a new step starts at the top, fades in and takes the focus.
let shown = "", pageY = 0, closing = false, openerSel = "";
function paint(head, body, foot = "") {
  const host = $("ledgerImport"), key = `${imp.step}|${imp.source}|${imp.account}`, same = key === shown;
  const keep = same ? $("liBody")?.scrollTop ?? 0 : 0, focused = same && host.contains(document.activeElement) ? document.activeElement.id : "";
  host.hidden = false;
  host.innerHTML = `${head}<div class="li-body" id="liBody">${body}</div>${foot ? `<div class="li-foot">${foot}</div>` : ""}`;
  openDialog();
  if (same) { $("liBody").scrollTop = keep; if (focused) $(focused)?.focus({ preventScroll: true }); return; }
  shown = key;
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches && host.animate) host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
  $("liTitle")?.focus({ preventScroll: true });
}
function openDialog() {
  const dlg = $("liDialog");
  dlg.classList.toggle("li-wide", WIDE.includes(imp.step));
  dlg.toggleAttribute("data-busy", !!imp.saving);
  if (dlg.open) return;
  pageY = scrollY;
  document.documentElement.classList.add("li-lock");
  dlg.showModal();
}
// Close, Cancel, Done and Escape: one teardown. Not while a save is being written.
function closeImport() {
  if (imp?.saving) return;
  imp = null;
  shut(true);
}
// back: return focus (and the page's scroll) to where the import was opened from. Leaving the page or signing out doesn't.
function shut(back = false) {
  const host = $("ledgerImport"), dlg = $("liDialog");
  if (host) { host.hidden = true; host.innerHTML = ""; }
  shown = "";
  if (dlg?.open) { closing = true; dlg.close(); closing = false; }
  dlg?.removeAttribute("data-busy");
  const root = document.documentElement;
  if (!root.classList.contains("li-lock")) return;
  root.classList.remove("li-lock");
  if (!back) return;
  const visible = (el) => el?.isConnected && el.getClientRects().length > 0;
  const to = visible(opener) ? opener : [...document.querySelectorAll(openerSel || '[data-limport=""]')].find(visible) ?? [...document.querySelectorAll('[data-limport=""]')].find(visible);
  to?.focus({ preventScroll: true });
  if (Math.abs(scrollY - pageY) > 1) scrollTo(0, pageY);
}
// Save locks the close buttons too (styles.css), so a write can't be dismissed halfway.
function setBusy(run, on) {
  run.saving = on;
  if (imp === run) $("liDialog")?.toggleAttribute("data-busy", on);
}
// Which launcher stands in for the opener if a redraw replaced it.
function selectorOf(el) {
  if (!el?.closest) return "";
  const b = el.closest("[data-limport], [data-upload-card], [data-lcheck]"); if (!b) return "";
  const [k, v] = b.hasAttribute("data-limport") ? ["data-limport", b.dataset.limport] : b.hasAttribute("data-upload-card") ? ["data-upload-card", b.dataset.uploadCard] : ["data-lcheck", b.dataset.lcheck];
  return `[${k}="${CSS.escape(v ?? "")}"]`;
}

let ctx, imp = null;
// imp: { step: "pick" | "password" | "reading" | "blocked" | "review" | "sheet" | "zippw" | "setel" | "done", hint (the card it was opened
//        from: only sorts the list), source, account, reader, sig, file, msg, parsed, res, pick: [{ on, cat }], ids (one id per new row,
//        kept through retries), spentBy, cycle, done, setel (setelimport.js state), pwEdit, saving }
// Every async step captures `const run = imp` and drops its answer when imp has been replaced (Back, Cancel, another import, sign-out).

export function initImport(c) {
  ctx = c;
  const host = $("ledgerImport");
  host.addEventListener("input", ev => { if (ev.target.id === "liSearch") filterSources(); });
  host.addEventListener("change", onChange);
  host.addEventListener("click", onClick);
  host.addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (ev.target.id === "liPwForm") openPdf($("liPw").value);
    if (ev.target.id === "lzPwForm") openZip($("lzPw").value, $("lzKeep").checked);
    if (ev.target.matches("[data-sp-form]")) passAction(ev);
  });
  const dlg = $("liDialog");
  // Escape: the same as Close (a confirmation on top gets its own Escape first). Taps on the backdrop do nothing.
  // A file picker shut without a file sends its own "cancel", which bubbles up to here: the import stays open.
  dlg.addEventListener("cancel", (ev) => { if (ev.target !== dlg) return; ev.preventDefault(); closeImport(); });
  // Closed some other way (a browser that won't let Escape be held off): a save in progress keeps its dialog.
  dlg.addEventListener("close", () => {
    if (closing || !imp || dlg.open) return; // the event comes late: the import may have been opened again since
    if (imp.saving) { dlg.showModal(); return; }
    imp = null; shut(true);
  });
}
export const importing = () => !!imp;
// From Cards (no card), a card's Import statement, account details or Check balances. Always starts at Merchant.
export function startImport(hintId = "") {
  if ($("liDialog")?.open) return;
  opener = document.activeElement; openerSel = selectorOf(opener);
  imp = { step: "pick", hint: hintId || "", source: "", account: "", reader: "", msg: "" };
  render();
}
// Leaving Cards or signing out: closes and unlocks without moving the page.
export function stopImport() { imp = null; shut(false); }
let opener = null;
// A fresh setup state: changing the merchant clears the account and everything after it; changing the account clears the file,
// password, rows, picks and totals.
function setup(fields, msg = "") {
  const a = fields.account ? ctx.accounts().find((x) => x.id === fields.account) : null;
  imp = { step: "pick", hint: imp?.hint ?? "", source: "", account: "", reader: "", msg, ...fields, ...(a ? { sig: sig(a) } : {}) };
  shown = ""; // always a new step: the focus goes to the title
  render();
}
const picked = () => ctx.accounts().find((a) => a.id === imp?.account) ?? null;
// The destination, checked again: still active, still fits the provider and reader, and unchanged since it was picked.
// Never another card.
function account() {
  if (!imp?.account) return null;
  const a = imp.reader ? importTarget(imp, ctx.accounts(), ctx.programs()) : picked();
  return a && importTypes(imp.source, a, ctx.programs()).length && sig(a) === imp.sig ? a : null;
}
function lost() {
  setup({ source: imp.source }, "That card changed or was archived, so nothing was saved. Choose the account again.");
}

export function renderImport() {
  if (!imp) { shut(false); return; }
  if (imp.account && imp.step !== "done" && !imp.saving && !account()) return lost();
  if (imp.step === "review" && $("liList")) return paintSummary(); // keep ticks and choices while data updates
  if (imp.step === "sheet" && $("lsList")) return;
  if (imp.step === "setel" && $("lseList")) return; // keep ticks while data updates
  if (imp.step === "pick" && $("liSearch")?.value) return; // keep a search being typed
  // File type: the phone's file picker may be open over it. Redrawing would replace the input it answers to, and the picked
  // file would go nowhere. Nothing here depends on live data beyond the account, checked above.
  if (imp.step === "pick" && $("ledgerImport").querySelector(".lipick")) return;
  // Keep a password or pasted lines being typed (and an open paste section) while data updates.
  if (imp.step === "password" && $("liPw")) return;
  if (imp.step === "zippw" && $("lzPw")) return;
  if (imp.step === "pick" && [...$("ledgerImport").querySelectorAll("textarea, input:not([type=search]):not([type=file]):not([type=radio]):not([type=checkbox])")].some((el) => el.value !== el.defaultValue)) return;
  render();
}

// Reviewing rows needs the room: the dialog widens for these steps (styles.css).
const WIDE = ["review", "sheet", "setel", "blocked"];
function render() {
  const a = account();
  const close = (label = "Cancel") => `<button type="button" id="liCancel">${label}</button>`;
  if (imp.step === "reading") {
    paint(headHtml(), `<p role="status">${esc(imp.prog || "Reading the statement…")}</p>${imp.prog ? `<p class="note">This PDF is made of pictures, so it takes a little longer.</p>` : ""}<p class="note li-privacy">${ico("lock")} Files are read on this device.</p>`, footHtml(close()));
    return;
  }
  if (imp.step === "pick") {
    const n = !imp.source ? 0 : !a ? 1 : 2;
    paint(headHtml({ back: n > 0 }), `<div class="li-picker">
      ${stepsHtml(n)}
      ${n === 0 ? directory() : n === 1 ? accountList() : fileOptions(a)}
      <p class="msg" id="liMsg" aria-live="polite">${esc(imp.msg)}</p>
      ${n === 2 && imp.source === "setel" && selfId() ? `<div class="lsetelpw">${passHtml(selfId(), { editing: imp.pwEdit })}</div>` : ""}
      ${n === 2 && importTypes(imp.source, a, ctx.programs()).includes("paste") ? `
      <details class="lpaste"${imp.paste ? " open" : ""}><summary>No PDF, or it won't read? Paste the lines</summary>
        <p class="note">One item per line: posted date, date, shop, amount. For example <code>21/10/2026, 18/10/2026, ECONSAVE SETIA ALAM, 111.20</code>. Write credits as <code>34.50 CR</code>.</p>
        <div class="two">
          <label>Statement date<input type="date" id="liStmt" value="${esc(imp.pStmt ?? lastStatement(a, ctx.today()))}" max="${ctx.today()}"></label>
          <label>Statement balance, RM<input type="text" id="liBal" inputmode="decimal" autocomplete="off" value="${esc(imp.pBal ?? "")}"></label>
        </div>
        <label>Previous balance, RM <small>optional, to check the total</small><input type="text" id="liPrev" inputmode="decimal" autocomplete="off" value="${esc(imp.pPrev ?? "")}"></label>
        <label>Lines<textarea id="liPaste" rows="6" spellcheck="false">${esc(imp.pText ?? "")}</textarea></label>
        <div class="actions"><button type="button" id="liPasteGo">Check these lines</button></div>
      </details>` : ""}
      ${n === 2 && importTypes(imp.source, a, ctx.programs()).includes("sheet") ? `
      <details class="lpaste"${imp.sheet ? " open" : ""}><summary>Bring in history from a spreadsheet (one-time)</summary>
        <p class="note">In Google Sheets, open your tracker tab, select everything (Ctrl + A, or ⌘ + A), copy it and paste it here. Ledger finds the table with Date, Merchant and Amount (Posted date, Category and Notes are used if they're there), skips anything it already has, and adds the rest to ${esc(cardLabel(a))}.</p>
        <div class="lbl mwho"><span>Spent by</span><div class="seg">${ctx.people().map((q) => `<input type="radio" name="liSheetWho" id="lsw-${q.id}" value="${q.id}"${q.id === (imp.sheetWho ?? ctx.me()) ? " checked" : ""}><label for="lsw-${q.id}">${esc(q.name)}</label>`).join("")}</div></div>
        <label>Copied rows<textarea id="liSheet" rows="6" spellcheck="false">${esc(imp.sheetText ?? "")}</textarea></label>
        <div class="actions"><button type="button" id="liSheetGo">Check these rows</button></div>
      </details>` : ""}
      <p class="note li-privacy">${ico("lock")} Files are read on this device.</p>
    </div>`);
    return;
  }
  if (imp.step === "blocked") {
    const p = imp.parsed, ends = [...new Set([p.last4, ...p.rows.map((r) => r.card)].filter(Boolean))];
    paint(headHtml({ back: true }), `<div class="lwarn li-blocked" role="alert">
      <p>${imp.problem === "mixed"
        ? `This statement has lines for more than one card (${ends.map((x) => `··${esc(x)}`).join(", ")}). One closing balance can't be split between cards, so nothing from it is saved.`
        : `${p.csv ? "This file" : "This statement"} is for card ··${esc(ends[0] ?? "")}, not ${esc(cardLabel(a))}. Nothing was saved.`}</p></div>`,
      footHtml(`${close("Close")}<button type="button" class="primary" id="liChoose">Choose another account</button>`));
    return;
  }
  if (imp.step === "sheet") return renderSheet();
  if (imp.step === "zippw") { paint(headHtml({ back: true }), zipPwHtml(imp.msg)); $("lzPw").focus(); return; }
  if (imp.step === "setel") {
    const s = setelHtml(imp.setel, ctx);
    paint(headHtml({ back: true, meta: s.meta }), s.body, s.foot);
    return;
  }
  if (imp.step === "password") {
    paint(headHtml({ back: true }), `
      <form id="liPwForm" class="lpw">
        <p class="note">This PDF is locked. Type the password your bank gave you for statements (often from your IC or birth date). It's used only to open the file here and isn't saved.</p>
        <label>PDF password<input type="password" id="liPw" autocomplete="off"></label>
        <div class="actions"><button type="submit" class="primary">Open</button><button type="button" id="liCancel">Cancel</button></div>
        <p class="msg" id="liMsg" aria-live="polite">${esc(imp.msg)}</p>
      </form>`);
    $("liPw").focus();
    return;
  }
  if (imp.step === "done") {
    paint(headHtml(), `<p class="ok li-done" role="status">✓ ${esc(imp.done)}</p>`, `<div class="li-fsum"></div><div class="li-acts"><button type="button" class="primary" id="liClose">Done</button></div>`);
    return;
  }
  renderReview();
}

// ---------- reading ----------
async function openPdf(password) {
  const run = imp, file = run?.file; if (!file) return;
  if (!account()) return lost();
  const back = imp.step;
  imp.step = "reading"; imp.msg = ""; imp.prog = ""; render();
  let lines = [], parsed;
  try {
    const pdf = await openLocalPdf(file, password);
    try {
      for (let p = 1; p <= pdf.numPages; p++) lines.push(...pageLines((await (await pdf.getPage(p)).getTextContent()).items));
      parsed = parseStatement(lines, ctx.aliases());
      if (unread(parsed) && imp === run) parsed = await readScan(pdf, run);
    } finally {
      await pdf.destroy();
    }
  } catch (e) {
    if (imp !== run) return; // closed or replaced while reading
    if (e?.name === "PasswordException") { imp.step = "password"; imp.msg = password ? "That password didn't open it. Try again." : ""; return render(); }
    imp.step = back === "password" ? "password" : "pick";
    imp.msg = navigator.onLine === false ? "Connect to the internet and try again." : "This file couldn't be read. Is it the statement PDF? You can also paste the lines below.";
    return render();
  }
  if (imp !== run) return;
  if (unread(parsed)) {
    imp.step = "pick"; imp.paste = true;
    imp.msg = "No statement lines were found in this PDF. Download the bank's own PDF from the email (not a printout) and try again, or paste the lines below.";
    return render();
  }
  review(parsed);
}
const unread = (p) => !p || p.error || !p.rows.length;
// A PDF whose pages are pictures (a scan, or an email preview printed to PDF, whose only text is the browser's header):
// each page is read on this device. The first width reads best; the second is tried when the lines don't add up.
const SCAN_WIDTHS = [2900, 2400];
async function readScan(pdf, run) {
  let best = null;
  for (const width of SCAN_WIDTHS) {
    const text = await readPdfPages(pdf, {
      width, alive: () => imp === run,
      onPage: (p, n) => { run.prog = `${best ? "Checking" : "Reading"} page ${p} of ${n}…`; if (imp === run) render(); },
      done: (t) => /IMPORTANT INFORMATION|MAKLUMAT PENTING/.test(t), // only terms after this
    });
    if (text == null) return null;
    const p = { ...parseStatement(scanLines(text), ctx.aliases()), scan: true };
    if (p.check?.ok) return p;
    if (unread(p)) { if (!best) return null; continue; }
    if (!best || (p.check && Math.abs(p.check.diffSen) < Math.abs(best.check?.diffSen ?? Infinity))) best = p;
  }
  return best;
}
function readPasted() {
  imp.reader = "paste";
  const a = account(); if (!a) return lost();
  const stmt = $("liStmt").value, bal = $("liBal").value.trim(), prev = $("liPrev").value.trim();
  Object.assign(imp, { pStmt: stmt, pBal: bal, pPrev: prev, pText: $("liPaste").value, paste: true });
  const say = (t) => { imp.msg = t; $("liMsg").textContent = t; };
  if (!stmt) return say("Pick the statement date.");
  if (Number.isNaN(toSen(bal))) return say("Type the statement balance, like 132.42.");
  if (prev && Number.isNaN(toSen(prev))) return say("Type the previous balance like 34.50, or leave it empty.");
  const { rows, bad } = parsePasted(imp.pText, stmt, ctx.aliases());
  if (!rows.length) return say("No lines could be read. Use: posted date, date, shop, amount.");
  const cyc = cycleOf(a, stmt);
  const parsed = { statement: stmt, due: cyc.due, last4: null, prevSen: prev ? toSen(prev) : null, balanceSen: toSen(bal), minPaySen: null, rows, bad };
  parsed.check = checkTotals(parsed);
  review(parsed);
}

// ---------- CSVs that fill in spending: CIMB Clicks (logic/cimbcsv.js), Public Bank (logic/pbbcsv.js) ----------
async function openCsv(kind) {
  const run = imp, file = run?.file; if (!file) return;
  if (!account()) return lost();
  imp.step = "reading"; imp.msg = ""; render();
  let parsed;
  try { parsed = kind.parse(await file.text(), ctx.aliases()); } catch (_) { parsed = { found: false, rows: [] }; }
  if (imp !== run) return;
  if (!parsed.rows.length) {
    imp.step = "pick";
    imp.msg = parsed.found ? "This CSV has no lines in it." : kind.notIt;
    return render();
  }
  const a = account(); if (!a) return lost();
  // A CSV that names its card (Public Bank) is refused whole when it's another card's.
  const problem = statementProblem(a, parsed);
  if (problem) { Object.assign(imp, { step: "blocked", problem, parsed: { ...parsed, csv: kind }, msg: "" }); return render(); }
  const logged = csvCandidates(ctx.txns(), a.id, parsed);
  const res = csvMissing(reconcile(parsed.rows, logged, { rules: ctx.aliases(), start: parsed.from }), parsed);
  const pick = res.map((x) => ({ on: x.kind !== "missing", cat: x.kind === "category" ? (x.txn.cat === "other" ? x.suggest : x.txn.cat) : x.cat ?? x.txn?.cat ?? "other" }));
  const owner = ctx.people().some((p) => p.id === a.owner) ? a.owner : ctx.me();
  Object.assign(imp, { step: "review", parsed: { ...parsed, csv: kind }, res, pick, ids: [], cycle: null, spentBy: owner, again: false, msg: "" });
  render();
}

// ---------- review ----------
function review(parsed) {
  const a = account(); if (!a) return lost();
  // A statement for another card, or for several, is refused as a whole: never reconciled against this card.
  const problem = statementProblem(a, parsed);
  if (problem) { Object.assign(imp, { step: "blocked", problem, parsed, msg: "" }); return render(); }
  const cyc = { ...cycleOf(a, parsed.statement), id: `${a.id}_${parsed.statement}`, statement: parsed.statement, due: parsed.due ?? cycleOf(a, parsed.statement).due };
  // Items saved by an earlier import of this same statement match again (so nothing is added twice).
  const again = ctx.txns().filter((t) => t.stmt === cyc.id);
  const logged = [...candidates(ctx.txns(), a.id, cyc), ...again.filter((t) => t.reconciled)];
  const res = reconcile(parsed.rows, logged, { rules: ctx.aliases(), statement: parsed.statement, start: cyc.start });
  const pick = res.map((x) => ({
    on: x.kind !== "missing",
    cat: x.kind === "category" ? (x.txn.cat === "other" ? x.suggest : x.txn.cat) : x.cat ?? x.txn?.cat ?? "other",
  }));
  const owner = ctx.people().some((p) => p.id === a.owner) ? a.owner : ctx.me();
  Object.assign(imp, { step: "review", parsed, res, pick, ids: [], cycle: cyc, spentBy: owner, again: again.length > 0, msg: "" });
  render();
}

// "New items spent by": the editable spender, kept apart from the card's owner in the header.
const whoHtml = () => `<div class="lbl mwho li-who"><span>New items spent by</span><div class="seg">${ctx.people().map((q) => `<input type="radio" name="liWho" id="liw-${q.id}" value="${q.id}"${q.id === imp.spentBy ? " checked" : ""}><label for="liw-${q.id}">${esc(q.name)}</label>`).join("")}</div></div>`;
function renderReview() {
  const { parsed: p, cycle } = imp, a = account();
  if (p.csv) return renderCsvReview();
  const odd = cycleOf(a, p.statement).statement !== p.statement;
  const ok = p.check?.ok;
  paint(headHtml({
    back: true,
    meta: `Statement ${shortDate(p.statement)} · ${shortDate(cycle.start)} – ${shortDate(p.statement)} · due ${shortDate(cycle.due)}`,
    stats: statsHtml([["Statement balance", p.balanceSen == null ? "–" : rm(p.balanceSen)], ["Minimum payment", p.minPaySen == null ? "–" : rm(p.minPaySen)], ["Lines", p.rows.length]]),
  }), `
    ${odd ? `<p class="lwarn calm">This statement's date doesn't match the card's statement day (${a.statementDay}). It's saved under ${shortDate(p.statement)} anyway.</p>` : ""}
    ${imp.again ? `<p class="lwarn calm">This statement was imported before. Items already saved match again, so nothing is added twice.</p>` : ""}
    <p class="note li-check${ok ? " is-ok" : p.check ? " is-warn" : ""}" id="liCheck">${p.check == null ? "" : ok ? `${ico("ok")} The lines add up to the statement balance.` : `${ico("alert")} The lines add up to ${rm(p.check.sumSen)}, but the statement says ${rm(p.balanceSen)}. A line may be missing.`}${p.bad?.length ? ` Lines ${p.bad.join(", ")} couldn't be read.` : ""}</p>
    ${p.scan ? `<p class="note">Read from pictures, so a shop name may have a wrong letter.${ok ? "" : " Check the amounts against your statement before saving."}</p>` : ""}
    ${whoHtml()}
    <div id="liOffer"></div>
    <div class="lrev" id="liList">${groupsHtml(HEAD, "Tick one to remove it from your log. Left alone, it stays and is checked again next statement.")}</div>`,
  footHtml(`<button type="button" id="liCancel">Cancel</button><button type="button" class="primary" id="liSave">Save and close this statement</button>`, `<p class="note" id="liTotal"></p>`));
  ctx.paintOffer("liOffer");
  paintSummary();
}
// "typed by Amir", "from the Setel import" … for a logged item that isn't on the statement / list.
function originText(t) {
  const who = ctx.people().find((p) => p.id === t.spentBy)?.name;
  return {
    typed: who ? `typed by ${who}` : "typed", setel: "from the Setel import", clicks: "from a Clicks CSV", pbb: "from a Public Bank CSV",
    statement: "from a statement", sheet: "from a spreadsheet",
  }[txnOrigin(t)];
}
function rowHtml(x, i) {
  const r = x.row, t = x.txn, pk = imp.pick[i], amt = (r ?? t).amountSen;
  const name = r ? r.raw : t.merchant || t.raw;
  const line = r ? `${shortDate(r.date)}${r.posted !== r.date ? ` · posted ${shortDate(r.posted)}` : ""}` : `${shortDate(t.date)} · ${esc(originText(t))}${x.late ? (imp.parsed.csv ? " · may not have posted yet" : " · may post next statement") : ""}`;
  const extra = x.kind === "amount" ? `<small class="lnote">You logged ${rm(Math.abs(t.amountSen))}. Tick to use the statement's amount.</small>`
    : x.kind === "category" ? `<small class="lnote">You logged it as ${esc(cat(t.cat).name)}; the shop rules say ${esc(cat(x.suggest).name)}.</small>`
    : x.kind === "missing" ? copyNote(t)
    : "";
  const choose = (x.kind === "new" || x.kind === "category") && r?.type !== "payment"
    ? `<select class="licat" data-i="${i}" aria-label="Category for ${esc(name)}">${CATS.map((c) => `<option value="${c.id}"${c.id === pk.cat ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select>` : "";
  // Only its owner can remove a logged item (firestore.rules), so the other person's missing ones just show.
  const theirs = x.kind === "missing" && t.spentBy && !canEdit(t.spentBy);
  const tick = x.kind === "matched" ? `<span class="li-tick" aria-hidden="true">✓</span>` : theirs ? `<span class="li-tick">${ico("eye", { label: "Theirs" })}</span>`
    : `<label class="li-tick"><input type="checkbox" class="lion" data-i="${i}"${pk.on ? " checked" : ""} aria-label="${x.kind === "missing" ? "Remove from log" : "Accept"}: ${esc(name)}"></label>`;
  return `<div class="lrrow k-${x.kind}">
    ${tick}
    <div class="lmain"><b>${esc(name)}</b><small>${line}</small>${extra}${theirs ? viewOnly(t.spentBy, "spending") : ""}</div>
    ${choose ? `<div class="li-cat">${choose}</div>` : ""}
    <span class="lamt${amt < 0 ? " cr" : ""}">${rm(Math.abs(amt))}${amt < 0 ? " CR" : ""}</span>
  </div>`;
}
function groupsHtml(heads, missingNote) {
  const { res } = imp, t = tally(res);
  return ORDER.filter((k) => t[k]).map((k) => {
    const items = res.map((x, i) => ({ x, i })).filter(({ x }) => x.kind === k);
    const body = items.map(({ x, i }) => rowHtml(x, i)).join("");
    return k === "matched"
      ? `<details class="lgrp"><summary>${MARK[k]} ${heads[k]} <b>${items.length}</b></summary>${body}</details>`
      : `<div class="lgrp"><h3>${MARK[k]} ${heads[k]} <b>${items.length}</b></h3>${k === "missing" ? `<p class="note">${missingNote}</p>` : ""}${body}</div>`;
  }).join("");
}
function renderCsvReview() {
  const { parsed: p } = imp, a = account();
  const spent = p.rows.reduce((s, r) => s + (r.amountSen > 0 ? r.amountSen : 0), 0), paid = p.rows.reduce((s, r) => s + (r.amountSen < 0 ? -r.amountSen : 0), 0);
  const fresh = imp.res.some((x) => x.kind !== "matched");
  // Says the card was checked only when the file itself named it and it matched (Public Bank); Clicks never names it.
  const checked = p.last4 && a.last4 && p.last4 === a.last4;
  const lead = checked ? `Card ··${esc(p.last4)} matches this file` : p.csv.via === "pbb_csv" ? "This file doesn't show the card's last four digits" : esc(p.csv.about);
  paint(headHtml({
    back: true,
    meta: `${esc(p.csv.label)} · ${shortDate(p.from)} – ${shortDate(p.to)}`,
    stats: statsHtml([["Spent", rm(spent)], ["Paid in", rm(paid)], ["Lines", p.rows.length]]),
  }), `
    <details class="li-info${checked ? " is-ok" : ""}"><summary>${ico(checked ? "ok" : "card")}<span>${lead} · Spending only</span>${ico("down")}</summary>
      <p>Everything here goes to ${esc(cardLabel(a))}. ${esc(p.csv.note)}</p></details>
    ${p.bad?.length ? `<p class="note li-check is-warn">${ico("alert")} Lines ${p.bad.join(", ")} couldn't be read.</p>` : ""}
    ${fresh ? whoHtml() : `<p class="ok">Everything on this list is already in Ledger.</p>`}
    <div id="liOffer"></div>
    <div class="lrev" id="liList">${groupsHtml(CSV_HEAD, "Tick one to remove it from your log. Left alone, it stays and is checked again by the statement.")}</div>`,
  footHtml(`<button type="button" id="liCancel">${fresh ? "Cancel" : "Close"}</button>${fresh ? `<button type="button" class="primary" id="liSave">Save</button>` : ""}`, `<p class="note" id="liTotal"></p>`));
  ctx.paintOffer("liOffer");
  paintSummary();
}
// A missing item with the same amount as a line that already matched may be logged twice.
function copyNote(t) {
  const m = copyOf(t, imp.res); if (!m) return "";
  const where = imp.parsed.csv ? "this list" : "the statement";
  return `<small class="lnote">Same amount as the ${shortDate(m.row.date)} line on ${where}, which matched ${esc(m.txn.merchant || m.txn.raw || "an item")} (${shortDate(m.txn.date)}, ${esc(originText(m.txn))}). If it's the same payment, this one is a copy: tick to remove it.</small>`;
}
// The rebate this statement will give with the choices as they stand (real balance, so it's not a projection).
function outcome() {
  const { parsed: p, res, pick, cycle } = imp, a = account();
  if (p.csv) return null;
  const prog = ctx.programs().find((x) => x.id === a.program) ?? programFor(ctx.programs(), a.id, p.statement);
  if (!prog || p.balanceSen == null) return null;
  const rows = res.map((x, i) => (x.row ? { ...x.row, cat: x.row.type === "payment" ? "payment" : pick[i].cat } : null)).filter(Boolean);
  return { prog, result: computeRebate(prog, { txns: rows, balanceSen: p.balanceSen }), cycle };
}
function paintSummary() {
  const el = $("liTotal"); if (!el) return;
  const o = outcome();
  const n = imp.res.reduce((s, x, i) => s + (x.kind !== "matched" && imp.pick[i].on ? 1 : 0), 0);
  el.innerHTML = `${n} ${n === 1 ? "change" : "changes"} ticked.${o ? ` Rebate for this statement: <b>${rm(o.result.totalSen)}</b> (${esc(o.result.tierLabel)} tier), paid on the next statement.` : ""}`;
  // A CSV that only adds (no fixes, removals or posted dates to fill in) says how many; anything else stays "Save".
  // Only the label: what Save writes is decided in saveCsv().
  const btn = $("liSave");
  if (btn && imp.parsed.csv) {
    const adds = imp.res.every((x) => x.kind === "new" || (x.kind === "matched" && x.txn.reconciled));
    const label = adds && n > 0 ? `${ico("check")} Import ${n} ${n === 1 ? "item" : "items"}` : "Save";
    if (btn.dataset.label !== label) { btn.dataset.label = label; btn.innerHTML = label; }
  }
}

// ---------- saving ----------
// Asks before removing the logged items ticked as missing; false = keep them and don't save.
async function askRemove(where) {
  const { res, pick } = imp;
  const gone = res.filter((x, i) => x.kind === "missing" && pick[i].on && (!x.txn.spentBy || canEdit(x.txn.spentBy)));
  if (!gone.length) return true;
  return confirmDelete({
    title: `Remove ${gone.length} ${gone.length === 1 ? "item" : "items"} from your log?`,
    body: `<p>Not on ${where}: ${gone.slice(0, 5).map((x) => `${esc(x.txn.merchant || x.txn.raw || "")} ${rm(Math.abs(x.txn.amountSen))}`).join(", ")}${gone.length > 5 ? "…" : ""}. The rest is saved either way.</p>`,
    yes: "Remove them",
  });
}
// ops: [ref, data, merge] or [ref, null] for delete. Rejects when a batch fails.
async function writeAll(ops) {
  for (let s = 0; s < ops.length; s += BATCH) {
    const b = writeBatch(ctx.db());
    for (const [ref, data, merge] of ops.slice(s, s + BATCH)) data ? b.set(ref, data, merge ? { merge: true } : undefined) : b.delete(ref);
    await ctx.commit(() => b.commit());
  }
}
// One id per new row, made once per review, so a retry after a half-saved import rewrites the same docs instead of adding copies.
const rowId = (col, i) => (imp.ids[i] ??= doc(col).id);
// Locks Save while asking and writing; false when it's already busy, the import moved on, or the card changed.
async function begin(where) {
  if (imp.saving) return null;
  const run = imp; setBusy(run, true);
  const btn = $("liSave"); if (btn) btn.disabled = true;
  const ok = await askRemove(where);
  if (imp !== run) return null;
  if (!ok) { setBusy(run, false); if (btn) btn.disabled = false; return null; }
  const a = account();
  if (!a) { lost(); return null; }
  return { run, a, btn };
}
function failed(run, btn) {
  setBusy(run, false);
  if (imp !== run) return;
  if (btn) btn.disabled = false;
  imp.msg = "That didn't save. Check your connection and try again."; const m = $("liMsg"); if (m) m.textContent = imp.msg;
}
async function save() {
  if (imp.parsed.csv) return saveCsv();
  const go = await begin("this statement"); if (!go) return;
  const { run, a, btn } = go;
  const { parsed: p, res, pick, cycle } = imp, at = Date.now(), batchId = `imp-${at}`;
  const ops = []; // [ref, data, merge] or [ref, null] for delete
  const col = collection(ctx.db(), "ledgerTxns");
  let added = 0, fixed = 0, removed = 0;
  res.forEach((x, i) => {
    const pk = pick[i];
    if (x.kind === "missing") { if (pk.on && (!x.txn.spentBy || canEdit(x.txn.spentBy))) { ops.push([doc(col, x.txn.id), null]); removed++; } return; }
    const r = x.row, base = { posted: r.posted, postedGuess: false, raw: r.raw, reconciled: true, stmt: cycle.id, batch: batchId };
    base.cycle = cycleForTxn(a, { ...r }).id;
    if (x.kind === "new") {
      if (!pk.on) return;
      ops.push([doc(col, rowId(col, i)), { account: a.id, spentBy: imp.spentBy, date: r.date, ...base, merchant: x.merchant || suggestPattern(r.raw), cat: r.type === "payment" ? "payment" : pk.cat, amountSen: r.amountSen, type: r.type, source: "statement_import", at }, false]);
      added++;
      return;
    }
    if ((x.kind === "amount" || x.kind === "category") && !pk.on) return; // left for later
    const patch = { ...base };
    if (x.kind === "amount") patch.amountSen = r.amountSen;
    if (x.kind === "category") patch.cat = pk.cat;
    if (x.kind !== "matched") fixed++;
    ops.push([doc(col, x.txn.id), patch, true]);
  });
  const o = outcome();
  ops.push([doc(ctx.db(), "ledgerCycles", cycle.id), {
    account: a.id, start: cycle.start, statement: p.statement, due: cycle.due, status: "closed", importedAt: at, updated: at, batch: batchId,
    ...(p.balanceSen != null ? { balanceSen: p.balanceSen } : {}), ...(p.minPaySen != null ? { minPaySen: p.minPaySen } : {}),
    ...(p.prevSen != null ? { prevSen: p.prevSen } : {}),
  }, true]);
  if (o) ops.push([doc(ctx.db(), "ledgerRebates", cycle.id), rebateSnapshot(cycle, o.prog, o.result, { at }), false]);
  try { await writeAll(ops); } catch (_) { return failed(run, btn); }
  setBusy(run, false);
  if (imp !== run) return;
  imp.step = "done";
  toast(`Statement ${shortDate(p.statement)} saved.`);
  imp.done = `Statement ${shortDate(p.statement)} saved: ${added} added, ${fixed} fixed${removed ? `, ${removed} removed` : ""}.${o ? ` Rebate ${rm(o.result.totalSen)} (${o.result.tierLabel} tier).` : ""}`;
  render();
  ctx.refresh();
}

// The CSV fills in spending without closing anything: new lines are saved unreconciled (so the statement PDF
// matches them later), logged ones get the bank's posting date and text, and amount / category fixes as ticked.
// New lines are saved as a statement import (source) so they may be added for the card's owner (firestore.rules),
// with via ("clicks_csv" / "pbb_csv") saying where they came from.
async function saveCsv() {
  const go = await begin("this list"); if (!go) return;
  const { run, a, btn } = go;
  const { res, pick } = imp, at = Date.now(), batchId = `csv-${at}`;
  const ops = [], col = collection(ctx.db(), "ledgerTxns");
  let added = 0, fixed = 0, removed = 0;
  res.forEach((x, i) => {
    const pk = pick[i];
    if (x.kind === "missing") { if (pk.on && (!x.txn.spentBy || canEdit(x.txn.spentBy))) { ops.push([doc(col, x.txn.id), null]); removed++; } return; }
    const r = x.row, cyc = cycleForTxn(a, { ...r }).id;
    if (x.kind === "new") {
      if (!pk.on) return;
      ops.push([doc(col, rowId(col, i)), { account: a.id, spentBy: imp.spentBy, date: r.date, posted: r.posted, postedGuess: false, raw: r.raw, cycle: cyc, batch: batchId,
        merchant: x.merchant || suggestPattern(r.raw), cat: r.type === "payment" ? "payment" : pk.cat, amountSen: r.amountSen, type: r.type, source: "statement_import", via: imp.parsed.csv.via, at }, false]);
      added++;
      return;
    }
    if (x.txn.reconciled && x.kind === "matched") return; // a statement already checked it
    if ((x.kind === "amount" || x.kind === "category") && !pk.on) return; // left for later
    const patch = { posted: r.posted, postedGuess: false, raw: r.raw, cycle: cyc, batch: batchId };
    if (x.kind === "amount") patch.amountSen = r.amountSen;
    if (x.kind === "category") patch.cat = pk.cat;
    if (x.kind !== "matched") fixed++;
    ops.push([doc(col, x.txn.id), patch, true]);
  });
  try { await writeAll(ops); } catch (_) { return failed(run, btn); }
  setBusy(run, false);
  if (imp !== run) return;
  imp.step = "done";
  toast(`${imp.parsed.csv.label} saved.`);
  imp.done = `${imp.parsed.csv.label} ${shortDate(imp.parsed.from)} – ${shortDate(imp.parsed.to)} saved: ${added} added, ${fixed} fixed${removed ? `, ${removed} removed` : ""}.`;
  render();
  ctx.refresh();
}

// ---------- Setel zip (setelimport.js) ----------
const SETEL_MARGIN = 7; // days before the statement's first row that older spending is fetched for, as matching looks back
async function openZip(typed, keep) {
  const run = imp, file = run?.file; if (!file) return;
  if (!account()) return lost();
  imp.step = "reading"; imp.msg = ""; render();
  const r = await readSetelZip(file, typed);
  if (imp !== run) return; // closed or replaced while reading
  if (r.need) { imp.step = "zippw"; imp.msg = r.msg; return render(); }
  if (r.error) { imp.step = "pick"; imp.reader = ""; imp.msg = r.error; return render(); }
  rememberTyped(typed, keep);
  const a = account(); if (!a) return lost();
  // The live list covers LOAD_DAYS; an older statement also needs what was saved before it, to find copies.
  const first = r.parsed.period?.from ?? r.parsed.rows.map((x) => x.date).sort()[0];
  let txns = ctx.txns();
  try {
    const older = first && ctx.history ? await ctx.history(addDays(first, -SETEL_MARGIN)) : [];
    if (imp !== run) return;
    const seen = new Set(txns.map((t) => t.id));
    txns = [...txns, ...older.filter((t) => !seen.has(t.id))];
  } catch (_) {
    if (imp !== run) return;
    imp.step = "pick"; imp.reader = ""; imp.msg = "Older spending couldn't be loaded to check for copies. Connect and try again.";
    return render();
  }
  try { Object.assign(imp, { step: "setel", setel: setelState(r.parsed, ctx, a.id, txns), parsedZip: r.parsed, olderTxns: txns, msg: "" }); }
  catch (e) { return setup({ source: imp.source }, e?.message ?? "Choose the card again."); }
  render();
}
async function saveSetelRows() {
  if (imp.saving) return;
  const run = imp, btn = $("lseSave"), say = (t) => { if (imp !== run) return; imp.setel.msg = t; const m = $("liMsg"); if (m) m.textContent = t; };
  setBusy(run, true); btn.disabled = true;
  let r;
  try { r = await saveSetel(run.setel, ctx); }
  catch (_) { setBusy(run, false); if (imp === run) btn.disabled = false; return say("That didn't save. Check your connection and try again."); }
  setBusy(run, false);
  if (imp !== run) return;
  if (r.stale) return setup({ source: imp.source }, r.error);
  if (r.conflict) {
    // Something changed meanwhile: draw the review again from what's there now.
    try { imp.setel = setelState(run.setel.parsed, ctx, run.setel.accountId, mergeTxns(run.olderTxns)); } catch (e) { return setup({ source: imp.source }, e?.message ?? r.error); }
    imp.setel.msg = r.error; return render();
  }
  if (r.error) { btn.disabled = false; return say(r.error); }
  imp.step = "done";
  const items = (n) => `${n} ${n === 1 ? "item" : "items"}`;
  const said = [r.added && `added ${items(r.added)} (${rm(r.sen)})`, r.fixed && `fixed ${items(r.fixed)} you typed`, r.filled && `filled in ${items(r.filled)} for Fuel`].filter(Boolean).join(" and ");
  toast(`Setel: ${said}.`);
  imp.done = `Setel: ${said}. Importing the same zip again adds nothing twice, and the card statement will find them already logged. The same ZIP can be imported again for another card.`;
  render();
  ctx.refresh();
}
// The live list plus older items fetched for this import (the live copy wins).
function mergeTxns(older = []) {
  const live = ctx.txns(), seen = new Set(live.map((t) => t.id));
  return [...live, ...older.filter((t) => !seen.has(t.id))];
}
// The saved-password block: Change / Save / Remove, and the show-password eye in either form.
async function passAction(ev) {
  const did = await onPassClick(ev, selfId());
  if (!did || !imp) return;
  imp.pwEdit = did === "edit";
  if (did === "saved") toast("Setel zip password saved on this phone.");
  if (did === "removed") toast("Saved Setel password removed from this phone.");
  render();
}

// ---------- history from a spreadsheet (one-time) ----------
function readSheet() {
  imp.sheetText = $("liSheet").value; imp.sheet = true;
  imp.sheetWho = document.querySelector('input[name="liSheetWho"]:checked')?.value ?? ctx.me();
  const say = (t) => { imp.msg = t; $("liMsg").textContent = t; };
  const parsed = parseSheet(imp.sheetText, ctx.aliases());
  if (!parsed.found) return say("No table with Date, Merchant and Amount columns was found. Copy the whole tab and paste it again.");
  if (!parsed.rows.length) return say("The table was found, but no rows could be read.");
  imp.reader = "sheet";
  const a = account(); if (!a) return lost();
  const mine = ctx.txns().filter((t) => t.account === a.id);
  const { fresh, dupes } = sheetDupes(parsed.rows, mine);
  Object.assign(imp, { step: "sheet", ids: [], sheetRows: fresh.map((row) => ({ row, on: true, cat: row.cat })), sheetDupes: dupes, sheetBad: parsed.bad, msg: "" });
  render();
}
function renderSheet() {
  const { sheetRows: rows, sheetDupes: dupes, sheetBad: bad } = imp;
  const first = rows.map((x) => x.row.date).sort()[0], last = rows.map((x) => x.row.date).sort().at(-1);
  paint(headHtml({ back: true, meta: `From a spreadsheet${rows.length ? ` · ${shortDate(first)} – ${shortDate(last)}` : ""} · spent by ${esc(ctx.people().find((p) => p.id === imp.sheetWho)?.name ?? "")}` }), `
    <p class="note">${rows.length} new ${rows.length === 1 ? "item" : "items"} to add. ${dupes.length ? `${dupes.length} already in Ledger (same amount within 3 days), so ${dupes.length === 1 ? "it's" : "they're"} skipped.` : ""}${bad.length ? ` ${bad.length === 1 ? "Row" : "Rows"} ${bad.slice(0, 8).join(", ")}${bad.length > 8 ? "…" : ""} couldn't be read.` : ""}</p>
    <div id="liOffer"></div>
    <div class="lrev" id="lsList">${rows.length ? `<div class="lgrp"><h3>${ico("plus")} To add <b>${rows.length}</b></h3>${rows.map((x, i) => {
      const r = x.row;
      return `<div class="lrrow k-new"><label class="li-tick"><input type="checkbox" class="lson" data-i="${i}"${x.on ? " checked" : ""} aria-label="Add ${esc(r.merchant)}"></label>
        <div class="lmain"><b>${esc(r.merchant)}</b><small>${shortDate(r.date)}${r.postedGuess ? "" : ` · posted ${shortDate(r.posted)}`}${r.notes ? ` · ${esc(r.notes)}` : ""}</small></div>
        ${r.type === "payment" ? "" : `<div class="li-cat"><select class="lscat" data-i="${i}" aria-label="Category for ${esc(r.merchant)}">${CATS.map((c) => `<option value="${c.id}"${c.id === x.cat ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>`}
        <span class="lamt${r.amountSen < 0 ? " cr" : ""}">${rm(Math.abs(r.amountSen))}${r.amountSen < 0 ? " CR" : ""}</span></div>`;
    }).join("")}</div>` : ""}
    ${dupes.length ? `<details class="lgrp"><summary>${ico("ok")} Already in Ledger <b>${dupes.length}</b></summary>${dupes.map((d) => `<div class="lrrow k-matched"><span class="li-tick" aria-hidden="true">✓</span><div class="lmain"><b>${esc(d.row.merchant)}</b><small>${shortDate(d.row.date)} · matches ${esc(d.txn.merchant || d.txn.raw || "")} on ${shortDate(d.txn.date)}</small></div><span class="lamt">${rm(Math.abs(d.row.amountSen))}</span></div>`).join("")}</details>` : ""}
    </div>`,
  footHtml(`<button type="button" id="liCancel">${rows.length ? "Cancel" : "Close"}</button>${rows.length ? `<button type="button" class="primary" id="lsSave">Add ticked items</button>` : ""}`));
  ctx.paintOffer("liOffer");
}
async function saveSheet() {
  if (imp.saving) return;
  const a = account(); if (!a) return lost();
  const run = imp, at = Date.now(), batchId = `sheet-${at}`, col = collection(ctx.db(), "ledgerTxns");
  const pick = imp.sheetRows.map((x, i) => ({ ...x, i })).filter((x) => x.on);
  setBusy(run, true); $("lsSave").disabled = true;
  try {
    for (let s = 0; s < pick.length; s += BATCH) {
      const b = writeBatch(ctx.db());
      for (const { row: r, cat: c, i } of pick.slice(s, s + BATCH)) {
        const t = { account: a.id, spentBy: imp.sheetWho, date: r.date, posted: r.posted, postedGuess: r.postedGuess, merchant: r.merchant, raw: r.raw,
          cat: r.type === "payment" ? "payment" : c, amountSen: r.amountSen, type: r.type, source: "sheet_import", batch: batchId, reconciled: false, at };
        if (r.notes) t.notes = r.notes;
        t.cycle = cycleForTxn(a, t).id;
        b.set(doc(col, rowId(col, i)), t);
      }
      await ctx.commit(() => b.commit());
    }
  } catch (_) { setBusy(run, false); if (imp !== run) return; $("lsSave").disabled = false; imp.msg = "That didn't save. Check your connection and try again."; $("liMsg").textContent = imp.msg; return; }
  setBusy(run, false);
  if (imp !== run) return;
  imp.step = "done";
  toast(`Added ${pick.length} ${pick.length === 1 ? "item" : "items"} from the spreadsheet.`);
  imp.done = `Added ${pick.length} ${pick.length === 1 ? "item" : "items"} from the spreadsheet${imp.sheetDupes.length ? `; ${imp.sheetDupes.length} ${imp.sheetDupes.length === 1 ? "was" : "were"} already here` : ""}. When the statement comes, import it: these are checked against it.`;
  render();
  ctx.refresh();
}

// ---------- events ----------
function onChange(ev) {
  const el = ev.target;
  if (el.classList.contains("lipick") && el.files[0]) {
    const key = el.dataset.reader, reader = sources[imp.source]?.readers[key];
    if (!reader || !importTypes(imp.source, account(), ctx.programs()).includes(key)) return lost();
    if (!reader.matches(el.files[0])) {
      $("liMsg").textContent = `Choose a ${reader.format} file for this option.`;
      el.value = "";
      return;
    }
    imp.reader = key; imp.file = el.files[0];
    if (!account()) return lost();
    reader.read();
    return;
  }
  if (imp?.setel && setelChange(el, imp.setel)) { const tot = $("lseTotal"); if (tot) tot.textContent = totalText(imp.setel); return; }
  if (el.classList.contains("lson")) imp.sheetRows[Number(el.dataset.i)].on = el.checked;
  if (el.classList.contains("lscat")) {
    const x = imp.sheetRows[Number(el.dataset.i)];
    x.cat = el.value; x.on = true;
    const box = el.closest(".lrrow")?.querySelector(".lson"); if (box) box.checked = true;
    ctx.offer(x.row.raw, el.value, "liOffer");
  }
  if (el.name === "liWho") imp.spentBy = el.value;
  if (el.classList.contains("lion")) { imp.pick[Number(el.dataset.i)].on = el.checked; paintSummary(); }
  if (el.classList.contains("licat")) {
    const i = Number(el.dataset.i), x = imp.res[i];
    imp.pick[i].cat = el.value; imp.pick[i].on = true;
    const box = el.closest(".lrrow")?.querySelector(".lion"); if (box) box.checked = true;
    ctx.offer(x.row.raw, el.value, "liOffer");
    paintSummary();
  }
}
function onClick(ev) {
  const b = ev.target.closest("button"); if (!b) return;
  if (imp?.saving && ["liBack", "liX", "liCancel", "liClose", "liChoose"].includes(b.id)) return; // a save is being written
  if (b.dataset.source) return setup({ source: b.dataset.source });
  if (b.dataset.account) return setup({ source: imp.source, account: b.dataset.account });
  if (b.id === "liChoose") return setup({ source: imp.source });
  if (b.id === "liBack") {
    // One step back: from a file (or its review) to the file types, from the file types to the accounts, then to Merchant.
    if (imp.step !== "pick" && imp.account) return setup({ source: imp.source, account: imp.account });
    return setup(imp.account ? { source: imp.source } : {});
  }
  if (b.dataset.lretry != null) return; // ledgerui re-subscribes; the list redraws when accounts arrive
  if (b.dataset.sp) { passAction(ev); return; }
  if (b.id === "lseSave") { saveSetelRows(); return; }
  if (b.id === "liCancel" || b.id === "liClose" || b.id === "liX") return closeImport();
  if (b.id === "liPasteGo") readPasted();
  if (b.id === "liSheetGo") readSheet();
  if (b.id === "lsSave") saveSheet();
  if (b.id === "liSave") save();
}
