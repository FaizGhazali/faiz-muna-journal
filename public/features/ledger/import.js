// Ledger: import a card statement (PDF read on this device, or pasted lines), check it against what was
// logged, accept in one go, then close the cycle with the real balance and save its rebate.
// The parsing and matching are pure (ledgerimport.js); this file is the #ledgerImport panel.
import { collection, doc, writeBatch } from "../../core/fs.js";
import { $, esc } from "../../core/util.js";
import { confirmDelete } from "../../core/confirm.js";
import { canEdit, viewOnly } from "../../core/owner.js";
import { toast } from "../../core/toast.js";
import { SYSTEM_CATEGORIES, rm, shortDate, cycleOf, cycleForTxn, lastStatement, toSen, computeRebate, rebateSnapshot, programFor } from "../../logic/ledger.js";
import { pageLines, parseStatement, parsePasted, checkTotals, reconcile, tally, candidates, suggestPattern, parseSheet, sheetDupes, txnOrigin, copyOf } from "../../logic/ledgerimport.js";
import { parseCimbCsv, csvCandidates, csvMissing } from "../../logic/cimbcsv.js";
import { ico } from "../../core/icons.js";

import { openLocalPdf } from "./pdf.js";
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
// The selected source owns its readers. Different sources can accept the same extension.
const sources = {
  cimb: {
    name: "CIMB PETRONAS", icon: "card", keywords: "clicks spreadsheet paste",
    files: [
      { format: "PDF", icon: "file", label: "Statement PDF", hint: "Check the monthly statement and close the cycle with its rebate.",
        accept: "application/pdf,.pdf", matches: (f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf", read: () => openPdf("") },
      { format: "CSV", icon: "note", label: "Clicks history CSV", hint: "Update payments and purchases without closing the cycle.",
        accept: ".csv,text/csv", matches: (f) => /\.csv$/i.test(f.name) || /csv/i.test(f.type), read: openCsv },
    ],
  },
  setel: {
    name: "Setel", icon: "fuel", keywords: "petrol",
    files: [
      { format: "ZIP", icon: "folder", label: "Setel ZIP", hint: "Choose the original ZIP from your Setel email.",
        accept: "application/zip,.zip", matches: isZip, read: () => openZip("") },
    ],
  },
};

function filterSources() {
  const query = $("liSearch").value.trim().toLowerCase();
  let count = 0;
  for (const row of $("ledgerImport").querySelectorAll("[data-source]")) {
    const source = sources[row.dataset.source];
    row.hidden = ![source.name, source.keywords, ...source.files.map(f => f.format)].join(" ").toLowerCase().includes(query);
    if (!row.hidden) count++;
  }
  $("liEmpty").hidden = count > 0;
}

function directory() {
  return `<h3>Choose a source</h3>
    <input id="liSearch" type="search" placeholder="Find a source" aria-label="Find a source" autocomplete="off">
    ${Object.entries(sources).map(([id, source]) => `
      <button type="button" class="li-source" data-source="${id}">
        <span class="li-symbol">${ico(source.icon)}</span>
        <span>${source.name}<small>${source.files.map(f => f.format).join(" · ")}</small></span>
        ${ico("next")}
      </button>`).join("")}
    <p id="liEmpty" role="status" hidden>No matching source. Try another name or file type.</p>
    <p class="note">Next, choose a file type.</p>`;
}

function fileOptions(source) {
  return `<div class="lhead"><button type="button" class="mini" id="liBack">‹ Sources</button>
    <h3>${source.name}</h3></div>
    ${source.files.map((file, i) => `
      <label class="lway lfile"><b>${ico(file.icon)} ${file.label}</b><span>${file.hint}</span>
        <input type="file" class="lipick" data-reader="${i}" accept="${file.accept}">
      </label>`).join("")}`;
}

let ctx, imp = null;
// imp: { account, step: "pick" | "password" | "reading" | "review" | "sheet" | "zippw" | "setel" | "done", file, msg, parsed, res,
//        pick: [{ on, cat }], spentBy, cycle, done, setel (setelimport.js state), pwEdit (the saved-password form is open) }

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
}
export const importing = () => !!imp;
export function startImport(accountId, source) {
  imp = { account: accountId, source, step: "pick", msg: "" };
  render();
  $("ledgerImport").scrollIntoView({ behavior: "smooth", block: "start" });
}
const account = () => ctx.accounts().find((a) => a.id === imp?.account);

export function renderImport() {
  const host = $("ledgerImport");
  if (!imp || !account()) { host.hidden = true; host.innerHTML = ""; imp = null; return; }
  host.hidden = false;
  if (imp.step === "review" && $("liList")) return paintSummary(); // keep ticks and choices while data updates
  if (imp.step === "sheet" && $("lsList")) return;
  if (imp.step === "setel" && $("lseList")) return; // keep ticks and picked cards while data updates
  render();
}

function render() {
  const host = $("ledgerImport"), a = account();
  host.hidden = false;
  const top = `<div class="lhead"><h2 id="liTitle">Import a statement</h2><span class="note">${esc(a.name)}${a.last4 ? ` ··${esc(a.last4)}` : ""}</span></div>`;
  if (imp.step === "reading") {
    host.innerHTML = `${top}<p role="status">Reading the statement…</p>`;
    return;
  }
  if (imp.step === "pick") {
    const source = sources[imp.source];
    host.innerHTML = `<div class="li-picker">
      <div class="lhead"><h2 id="liTitle" tabindex="-1">Import statement</h2>
        <button type="button" class="mini" id="liCancel">Cancel</button></div>
      <div class="li-progress">Step ${source ? 2 : 1} of 2<progress max="2" value="${source ? 2 : 1}" aria-label="Import setup"></progress></div>
      ${source ? fileOptions(source) : directory()}
      <p class="msg" id="liMsg" aria-live="polite">${esc(imp.msg)}</p>
      ${imp.source === "setel" && selfId() ? `<div class="lsetelpw">${passHtml(selfId(), { editing: imp.pwEdit })}</div>` : ""}
      ${imp.source === "cimb" ? `<p class="note">Import into ${esc(a.name)}${a.last4 ? ` ··${esc(a.last4)}` : ""}</p>
      <details class="lpaste"${imp.paste ? " open" : ""}><summary>No PDF, or it won't read? Paste the lines</summary>
        <p class="note">One item per line: posted date, date, shop, amount. For example <code>21/10/2026, 18/10/2026, ECONSAVE SETIA ALAM, 111.20</code>. Write credits as <code>34.50 CR</code>.</p>
        <div class="two">
          <label>Statement date<input type="date" id="liStmt" value="${esc(imp.pStmt ?? lastStatement(a, ctx.today()))}" max="${ctx.today()}"></label>
          <label>Statement balance, RM<input type="text" id="liBal" inputmode="decimal" autocomplete="off" value="${esc(imp.pBal ?? "")}"></label>
        </div>
        <label>Previous balance, RM <small>optional, to check the total</small><input type="text" id="liPrev" inputmode="decimal" autocomplete="off" value="${esc(imp.pPrev ?? "")}"></label>
        <label>Lines<textarea id="liPaste" rows="6" spellcheck="false">${esc(imp.pText ?? "")}</textarea></label>
        <div class="actions"><button type="button" id="liPasteGo">Check these lines</button></div>
      </details>
      <details class="lpaste"${imp.sheet ? " open" : ""}><summary>Bring in history from a spreadsheet (one-time)</summary>
        <p class="note">In Google Sheets, open your tracker tab, select everything (Ctrl + A, or ⌘ + A), copy it and paste it here. Ledger finds the table with Date, Merchant and Amount (Posted date, Category and Notes are used if they're there), skips anything it already has, and adds the rest to this card.</p>
        <div class="lbl mwho"><span>Spent by</span><div class="seg">${ctx.people().map((q) => `<input type="radio" name="liSheetWho" id="lsw-${q.id}" value="${q.id}"${q.id === (imp.sheetWho ?? ctx.me()) ? " checked" : ""}><label for="lsw-${q.id}">${esc(q.name)}</label>`).join("")}</div></div>
        <label>Copied rows<textarea id="liSheet" rows="6" spellcheck="false">${esc(imp.sheetText ?? "")}</textarea></label>
        <div class="actions"><button type="button" id="liSheetGo">Check these rows</button></div>
      </details>` : ""}
      <p class="note">${ico("lock")} Files are read on this device.</p>
    </div>`;
    return;
  }
  if (imp.step === "sheet") return renderSheet(top);
  if (imp.step === "zippw") { host.innerHTML = zipPwHtml(top, imp.msg); $("lzPw").focus(); return; }
  if (imp.step === "setel") { host.innerHTML = setelHtml(imp.setel, ctx, top); return; }
  if (imp.step === "password") {
    host.innerHTML = `${top}
      <form id="liPwForm" class="lpw">
        <p class="note">This PDF is locked. Type the password your bank gave you for statements (often from your IC or birth date). It's used only to open the file here and isn't saved.</p>
        <label>PDF password<input type="password" id="liPw" autocomplete="off"></label>
        <div class="actions"><button type="submit" class="primary">Open</button><button type="button" id="liCancel">Cancel</button></div>
        <p class="msg" id="liMsg" aria-live="polite">${esc(imp.msg)}</p>
      </form>`;
    $("liPw").focus();
    return;
  }
  if (imp.step === "done") {
    host.innerHTML = `${top}<p class="ok">✓ ${esc(imp.done)}</p><div class="actions"><button type="button" id="liClose">Done</button></div>`;
    return;
  }
  renderReview(top);
}

// ---------- reading ----------
async function openPdf(password) {
  const file = imp?.file; if (!file) return;
  const back = imp.step;
  imp.step = "reading"; imp.msg = ""; render();
  let lines = [];
  try {
    const pdf = await openLocalPdf(file, password);
    try {
      for (let p = 1; p <= pdf.numPages; p++) lines.push(...pageLines((await (await pdf.getPage(p)).getTextContent()).items));
    } finally {
      await pdf.destroy();
    }
  } catch (e) {
    if (e?.name === "PasswordException") { imp.step = "password"; imp.msg = password ? "That password didn't open it. Try again." : ""; return render(); }
    imp.step = back === "password" ? "password" : "pick";
    imp.msg = navigator.onLine === false ? "Connect to the internet and try again." : "This file couldn't be read. Is it the statement PDF? You can also paste the lines below.";
    return render();
  }
  const parsed = parseStatement(lines, ctx.aliases());
  if (parsed.error || !parsed.rows.length) {
    imp.step = "pick"; imp.paste = true;
    imp.msg = lines.join("").trim().length < 50
      ? "This PDF has no text in it (it may be a scanned picture). Paste the lines below instead."
      : "No statement lines were found in this PDF. Paste the lines below instead.";
    return render();
  }
  review(parsed);
}
function readPasted() {
  const a = account(), stmt = $("liStmt").value, bal = $("liBal").value.trim(), prev = $("liPrev").value.trim();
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

// ---------- CIMB Clicks CSV (logic/cimbcsv.js) ----------
async function openCsv() {
  const file = imp?.file; if (!file) return;
  imp.step = "reading"; imp.msg = ""; render();
  let parsed;
  try { parsed = parseCimbCsv(await file.text(), ctx.aliases()); } catch (_) { parsed = { found: false, rows: [] }; }
  if (!imp) return;
  if (!parsed.rows.length) {
    imp.step = "pick";
    imp.msg = parsed.found ? "This CSV has no lines in it." : "This isn't a CIMB Clicks history CSV. In Clicks, open the card's transactions and download them as CSV.";
    return render();
  }
  const a = account();
  const logged = csvCandidates(ctx.txns(), a.id, parsed);
  const res = csvMissing(reconcile(parsed.rows, logged, { rules: ctx.aliases(), start: parsed.from }), parsed);
  const pick = res.map((x) => ({ on: x.kind !== "missing", cat: x.kind === "category" ? (x.txn.cat === "other" ? x.suggest : x.txn.cat) : x.cat ?? x.txn?.cat ?? "other" }));
  const owner = ctx.people().some((p) => p.id === a.owner) ? a.owner : ctx.me();
  Object.assign(imp, { step: "review", parsed: { ...parsed, csv: true }, res, pick, cycle: null, spentBy: owner, again: false, msg: "" });
  render();
}

// ---------- review ----------
function review(parsed) {
  const a = account();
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
  Object.assign(imp, { step: "review", parsed, res, pick, cycle: cyc, spentBy: owner, again: again.length > 0, msg: "" });
  render();
}

function renderReview(top) {
  const { parsed: p, res, cycle } = imp, a = account();
  if (p.csv) return renderCsvReview(top);
  const wrongCard = p.last4 && a.last4 && p.last4 !== a.last4;
  const odd = cycleOf(a, p.statement).statement !== p.statement;
  const t = tally(res);
  const groups = ORDER.filter((k) => t[k]).map((k) => {
    const items = res.map((x, i) => ({ x, i })).filter(({ x }) => x.kind === k);
    const body = items.map(({ x, i }) => rowHtml(x, i)).join("");
    return k === "matched"
      ? `<details class="lgrp"><summary>${MARK[k]} ${HEAD[k]} <b>${items.length}</b></summary>${body}</details>`
      : `<div class="lgrp"><h3>${MARK[k]} ${HEAD[k]} <b>${items.length}</b></h3>${k === "missing" ? `<p class="note">Tick one to remove it from your log. Left alone, it stays and is checked again next statement.</p>` : ""}${body}</div>`;
  }).join("");
  $("ledgerImport").innerHTML = `${top}
    <p class="lcycle">Statement ${shortDate(p.statement)} · ${shortDate(cycle.start)} – ${shortDate(p.statement)} · due ${shortDate(cycle.due)}</p>
    ${wrongCard ? `<p class="lwarn">This statement is for card ··${esc(p.last4)}, not ··${esc(a.last4)}. Check you picked the right card before saving.</p>` : ""}
    ${odd ? `<p class="lwarn calm">This statement's date doesn't match the card's statement day (${a.statementDay}). It's saved under ${shortDate(p.statement)} anyway.</p>` : ""}
    ${imp.again ? `<p class="lwarn calm">This statement was imported before. Items already saved match again, so nothing is added twice.</p>` : ""}
    <dl class="dy-stats lsum">
      <div><dt>Statement balance</dt><dd>${p.balanceSen == null ? "–" : rm(p.balanceSen)}</dd></div>
      <div><dt>Minimum payment</dt><dd>${p.minPaySen == null ? "–" : rm(p.minPaySen)}</dd></div>
      <div><dt>Lines</dt><dd>${p.rows.length}</dd></div>
    </dl>
    <p class="note" id="liCheck">${p.check == null ? "" : p.check.ok ? "✓ The lines add up to the statement balance." : `${ico("alert")} The lines add up to ${rm(p.check.sumSen)}, but the statement says ${rm(p.balanceSen)}. A line may be missing.`}${p.bad?.length ? ` Lines ${p.bad.join(", ")} couldn't be read.` : ""}</p>
    <div class="lbl mwho"><span>New items spent by</span><div class="seg">${ctx.people().map((q) => `<input type="radio" name="liWho" id="liw-${q.id}" value="${q.id}"${q.id === imp.spentBy ? " checked" : ""}><label for="liw-${q.id}">${esc(q.name)}</label>`).join("")}</div></div>
    <div id="liOffer"></div>
    <div class="lrev" id="liList">${groups}</div>
    <p class="note" id="liTotal"></p>
    <div class="actions"><button type="button" class="primary" id="liSave">Save and close this statement</button><button type="button" id="liCancel">Cancel</button></div>
    <p class="msg" id="liMsg" aria-live="polite">${esc(imp.msg)}</p>`;
  ctx.paintOffer("liOffer");
  paintSummary();
}
// "typed by Amir", "from the Setel import" … for a logged item that isn't on the statement / list.
function originText(t) {
  const who = ctx.people().find((p) => p.id === t.spentBy)?.name;
  return {
    typed: who ? `typed by ${who}` : "typed", setel: "from the Setel import", clicks: "from a Clicks CSV",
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
  const tick = x.kind === "matched" ? "" : theirs ? `${ico("eye", { label: "Theirs" })}` : `<input type="checkbox" class="lion" data-i="${i}"${pk.on ? " checked" : ""} aria-label="${x.kind === "missing" ? "Remove from log" : "Accept"}: ${esc(name)}">`;
  return `<div class="lrrow k-${x.kind}">
    ${tick || `<span aria-hidden="true">✓</span>`}
    <div class="lmain"><b>${esc(name)}</b><small>${line}</small>${extra}${choose}${theirs ? viewOnly(t.spentBy, "spending") : ""}</div>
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
function renderCsvReview(top) {
  const { parsed: p } = imp;
  const spent = p.rows.reduce((s, r) => s + (r.amountSen > 0 ? r.amountSen : 0), 0), paid = p.rows.reduce((s, r) => s + (r.amountSen < 0 ? -r.amountSen : 0), 0);
  const fresh = imp.res.some((x) => x.kind !== "matched");
  $("ledgerImport").innerHTML = `${top}
    <p class="lcycle">Clicks history · ${shortDate(p.from)} – ${shortDate(p.to)}</p>
    <dl class="dy-stats lsum">
      <div><dt>Spent</dt><dd>${rm(spent)}</dd></div>
      <div><dt>Paid in</dt><dd>${rm(paid)}</dd></div>
      <div><dt>Lines</dt><dd>${p.rows.length}</dd></div>
    </dl>
    <p class="note">This only fills in spending. The statement PDF still closes the month and works out the rebate, and it matches these instead of adding them twice.${p.bad?.length ? ` Lines ${p.bad.join(", ")} couldn't be read.` : ""}</p>
    ${fresh ? `<div class="lbl mwho"><span>New items spent by</span><div class="seg">${ctx.people().map((q) => `<input type="radio" name="liWho" id="liw-${q.id}" value="${q.id}"${q.id === imp.spentBy ? " checked" : ""}><label for="liw-${q.id}">${esc(q.name)}</label>`).join("")}</div></div>` : `<p class="ok">Everything on this list is already in Ledger.</p>`}
    <div id="liOffer"></div>
    <div class="lrev" id="liList">${groupsHtml(CSV_HEAD, "Tick one to remove it from your log. Left alone, it stays and is checked again by the statement.")}</div>
    <p class="note" id="liTotal"></p>
    <div class="actions">${fresh ? `<button type="button" class="primary" id="liSave">Save</button>` : ""}<button type="button" id="liCancel">${fresh ? "Cancel" : "Close"}</button></div>
    <p class="msg" id="liMsg" aria-live="polite">${esc(imp.msg)}</p>`;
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
async function save() {
  if (imp.parsed.csv) return saveCsv();
  const { parsed: p, res, pick, cycle } = imp, a = account(), at = Date.now(), batchId = `imp-${at}`;
  if (!(await askRemove("this statement"))) return;
  const btn = $("liSave"); btn.disabled = true;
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
      ops.push([doc(col), { account: a.id, spentBy: imp.spentBy, date: r.date, ...base, merchant: x.merchant || suggestPattern(r.raw), cat: r.type === "payment" ? "payment" : pk.cat, amountSen: r.amountSen, type: r.type, source: "statement_import", at }, false]);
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
  try { await writeAll(ops); } catch (_) { btn.disabled = false; imp.msg = "That didn't save. Check your connection and try again."; $("liMsg").textContent = imp.msg; return; }
  imp.step = "done";
  toast(`Statement ${shortDate(p.statement)} saved.`);
  imp.done = `Statement ${shortDate(p.statement)} saved: ${added} added, ${fixed} fixed${removed ? `, ${removed} removed` : ""}.${o ? ` Rebate ${rm(o.result.totalSen)} (${o.result.tierLabel} tier).` : ""}`;
  render();
  ctx.refresh();
}

// The CSV fills in spending without closing anything: new lines are saved unreconciled (so the statement PDF
// matches them later), logged ones get the bank's posting date and text, and amount / category fixes as ticked.
// New lines are saved as a statement import (source) so they may be added for the card's owner (firestore.rules),
// with via: "clicks_csv" saying where they came from.
async function saveCsv() {
  const { res, pick } = imp, a = account(), at = Date.now(), batchId = `csv-${at}`;
  if (!(await askRemove("this list"))) return;
  const btn = $("liSave"); btn.disabled = true;
  const ops = [], col = collection(ctx.db(), "ledgerTxns");
  let added = 0, fixed = 0, removed = 0;
  res.forEach((x, i) => {
    const pk = pick[i];
    if (x.kind === "missing") { if (pk.on && (!x.txn.spentBy || canEdit(x.txn.spentBy))) { ops.push([doc(col, x.txn.id), null]); removed++; } return; }
    const r = x.row, cyc = cycleForTxn(a, { ...r }).id;
    if (x.kind === "new") {
      if (!pk.on) return;
      ops.push([doc(col), { account: a.id, spentBy: imp.spentBy, date: r.date, posted: r.posted, postedGuess: false, raw: r.raw, cycle: cyc, batch: batchId,
        merchant: x.merchant || suggestPattern(r.raw), cat: r.type === "payment" ? "payment" : pk.cat, amountSen: r.amountSen, type: r.type, source: "statement_import", via: "clicks_csv", at }, false]);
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
  try { await writeAll(ops); } catch (_) { btn.disabled = false; imp.msg = "That didn't save. Check your connection and try again."; $("liMsg").textContent = imp.msg; return; }
  imp.step = "done";
  toast(`Clicks history saved.`);
  imp.done = `Clicks history ${shortDate(imp.parsed.from)} – ${shortDate(imp.parsed.to)} saved: ${added} added, ${fixed} fixed${removed ? `, ${removed} removed` : ""}.`;
  render();
  ctx.refresh();
}

// ---------- Setel zip (setelimport.js) ----------
async function openZip(typed, keep) {
  const file = imp?.file; if (!file) return;
  imp.step = "reading"; imp.msg = ""; render();
  const r = await readSetelZip(file, typed);
  if (!imp) return; // closed while reading
  if (r.need) { imp.step = "zippw"; imp.msg = r.msg; return render(); }
  if (r.error) { imp.step = "pick"; imp.msg = r.error; return render(); }
  rememberTyped(typed, keep);
  Object.assign(imp, { step: "setel", setel: setelState(r.parsed, ctx), msg: "" });
  render();
}
async function saveSetelRows() {
  const btn = $("lseSave"), say = (t) => { imp.setel.msg = t; $("liMsg").textContent = t; };
  btn.disabled = true;
  let r;
  try { r = await saveSetel(imp.setel, ctx); }
  catch (_) { btn.disabled = false; return say("That didn't save. Check your connection and try again."); }
  if (r.error) { btn.disabled = false; return say(r.error); }
  imp.step = "done";
  const items = (n) => `${n} ${n === 1 ? "item" : "items"}`;
  const said = [r.added && `added ${items(r.added)} (${rm(r.sen)})`, r.fixed && `fixed ${items(r.fixed)} you typed`, r.filled && `filled in ${items(r.filled)} for Fuel`].filter(Boolean).join(" and ");
  toast(`Setel: ${said}.`);
  imp.done = `Setel: ${said}. Importing the same zip again adds nothing twice, and the card statement will find them already logged.`;
  render();
  ctx.refresh();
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
  const a = account(), mine = ctx.txns().filter((t) => t.account === a.id);
  const { fresh, dupes } = sheetDupes(parsed.rows, mine);
  Object.assign(imp, { step: "sheet", sheetRows: fresh.map((row) => ({ row, on: true, cat: row.cat })), sheetDupes: dupes, sheetBad: parsed.bad, msg: "" });
  render();
}
function renderSheet(top) {
  const { sheetRows: rows, sheetDupes: dupes, sheetBad: bad } = imp;
  const first = rows.map((x) => x.row.date).sort()[0], last = rows.map((x) => x.row.date).sort().at(-1);
  $("ledgerImport").innerHTML = `${top}
    <p class="lcycle">From a spreadsheet${rows.length ? ` · ${shortDate(first)} – ${shortDate(last)}` : ""} · spent by ${esc(ctx.people().find((p) => p.id === imp.sheetWho)?.name ?? "")}</p>
    <p class="note">${rows.length} new ${rows.length === 1 ? "item" : "items"} to add. ${dupes.length ? `${dupes.length} already in Ledger (same amount within 3 days), so ${dupes.length === 1 ? "it's" : "they're"} skipped.` : ""}${bad.length ? ` ${bad.length === 1 ? "Row" : "Rows"} ${bad.slice(0, 8).join(", ")}${bad.length > 8 ? "…" : ""} couldn't be read.` : ""}</p>
    <div id="liOffer"></div>
    <div class="lrev" id="lsList">${rows.length ? `<div class="lgrp"><h3>${ico("plus")} To add <b>${rows.length}</b></h3>${rows.map((x, i) => {
      const r = x.row;
      return `<div class="lrrow k-new"><input type="checkbox" class="lson" data-i="${i}"${x.on ? " checked" : ""} aria-label="Add ${esc(r.merchant)}">
        <div class="lmain"><b>${esc(r.merchant)}</b><small>${shortDate(r.date)}${r.postedGuess ? "" : ` · posted ${shortDate(r.posted)}`}${r.notes ? ` · ${esc(r.notes)}` : ""}</small>
        ${r.type === "payment" ? "" : `<select class="lscat" data-i="${i}" aria-label="Category for ${esc(r.merchant)}">${CATS.map((c) => `<option value="${c.id}"${c.id === x.cat ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select>`}</div>
        <span class="lamt${r.amountSen < 0 ? " cr" : ""}">${rm(Math.abs(r.amountSen))}${r.amountSen < 0 ? " CR" : ""}</span></div>`;
    }).join("")}</div>` : ""}
    ${dupes.length ? `<details class="lgrp"><summary>${ico("ok")} Already in Ledger <b>${dupes.length}</b></summary>${dupes.map((d) => `<div class="lrrow k-matched"><span aria-hidden="true">✓</span><div class="lmain"><b>${esc(d.row.merchant)}</b><small>${shortDate(d.row.date)} · matches ${esc(d.txn.merchant || d.txn.raw || "")} on ${shortDate(d.txn.date)}</small></div><span class="lamt">${rm(Math.abs(d.row.amountSen))}</span></div>`).join("")}</details>` : ""}
    </div>
    <div class="actions">${rows.length ? `<button type="button" class="primary" id="lsSave">Add ticked items</button>` : ""}<button type="button" id="liCancel">${rows.length ? "Cancel" : "Close"}</button></div>
    <p class="msg" id="liMsg" aria-live="polite">${esc(imp.msg)}</p>`;
  ctx.paintOffer("liOffer");
}
async function saveSheet() {
  const a = account(), at = Date.now(), batchId = `sheet-${at}`, col = collection(ctx.db(), "ledgerTxns");
  const pick = imp.sheetRows.filter((x) => x.on);
  $("lsSave").disabled = true;
  try {
    for (let s = 0; s < pick.length; s += BATCH) {
      const b = writeBatch(ctx.db());
      for (const { row: r, cat: c } of pick.slice(s, s + BATCH)) {
        const t = { account: a.id, spentBy: imp.sheetWho, date: r.date, posted: r.posted, postedGuess: r.postedGuess, merchant: r.merchant, raw: r.raw,
          cat: r.type === "payment" ? "payment" : c, amountSen: r.amountSen, type: r.type, source: "sheet_import", batch: batchId, reconciled: false, at };
        if (r.notes) t.notes = r.notes;
        t.cycle = cycleForTxn(a, t).id;
        b.set(doc(col), t);
      }
      await ctx.commit(() => b.commit());
    }
  } catch (_) { $("lsSave").disabled = false; imp.msg = "That didn't save. Check your connection and try again."; $("liMsg").textContent = imp.msg; return; }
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
    const reader = sources[imp.source].files[el.dataset.reader];
    if (!reader.matches(el.files[0])) {
      $("liMsg").textContent = `Choose a ${reader.format} file for this option.`;
      el.value = "";
      return;
    }
    imp.file = el.files[0];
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
  if (b.dataset.source || b.id === "liBack") {
    imp = { account: imp.account, step: "pick", source: b.dataset.source, msg: "" };
    render();
    $("liTitle").focus();
    return;
  }
  if (b.dataset.sp) { passAction(ev); return; }
  if (b.id === "lseSave") { saveSetelRows(); return; }
  if (b.id === "liCancel" || b.id === "liClose") { imp = null; renderImport(); return; }
  if (b.id === "liPasteGo") readPasted();
  if (b.id === "liSheetGo") readSheet();
  if (b.id === "lsSave") saveSheet();
  if (b.id === "liSave") save();
}
