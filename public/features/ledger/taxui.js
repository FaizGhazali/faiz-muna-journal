import { collection, doc, setDoc, updateDoc, deleteDoc } from "../../core/fs.js";
import { $, esc } from "../../core/util.js";
import { canEdit } from "../../core/owner.js";
import { confirmDelete } from "../../core/confirm.js";
import { rm, shortDate } from "../../logic/ledger.js";
import { EA_FIELDS, RELIEFS, employerKey, inputAmount, readAmounts, taxCsv, taxOverview } from "../../logic/tax.js";
import { docsOn, openDocs } from "./docsui.js";
import { selfId } from "../../core/owner.js";
import { caseRows } from "../../logic/taxcase.js";
import { taxState } from "./taxcases.js";
import { ui, initTaxCases, overviewHtml, resumeHtml, receiptsHtml, searchResults, reliefsHtml, filingHtml, subHtml, caseAction, caseSubmit, myCases, statusFn, openForTxn, scanToTax, scanCases } from "./taxcaseui.js";
import { initPapers, prepareFiling } from "./evidence/papers.js";
import { csvText } from "../../core/csv.js";
import { findScanner } from "../../shell/scanin.js";
export { scanToTax, scanCases }; // a scan from Next Move (shell/scanin.js, through ledgerui and app.js)

export const TAX = "#ledger/tax";
// Tabs (decided with the tax handoff, 24 Dec 2026): receipts first, then the old EA and payroll comparison.
const TABS = [["overview", "Overview"], ["resume", "Resume"], ["receipts", "Receipts"], ["reliefs", "Reliefs"], ["ea", "EA & Payroll"], ["filing", "Filing"]];
const PRIVATE = ["resume", "receipts", "reliefs", "filing"]; // the signed-in person's own receipts only

const RELIEF_FIELDS = [["amount", "Recorded amount"]];
let ctx, owner, person, year, tab = "overview", draft, busy = false, qTimer;
const page = () => $("ledgerTax");
const report = () => taxOverview(ctx.incomes(), ctx.taxRecords(), person, year);
const cash = (item) => item?.count ? rm(item.amount) : "Not entered";

export function initTax(context) {
  ctx = context;
  initTaxCases({ ...context, render: () => renderTax(true), tab: () => tab, year: () => year, years: yearList, eaDone,
    taxDocEntry, me: context.me, show: showTax });
  const txnOf = (id) => (id ? ctx.allTxns().find((t) => t.id === id) ?? null : null);
  initPapers({ db: context.db, me: context.me, people: context.people, cases: myCases, statusFn, taxRecords: context.taxRecords, incomes: context.incomes, txn: txnOf, settled: () => ctx.people().length > 0 && taxState() === "ready" && ctx.recordsReady(),
    loadHistory: context.loadTxns, historyLoaded: context.historyLoaded, txnDocs: () => [...ctx.allTxns(), ...ctx.incomes()].flatMap((t) => t.docs ?? []), open: () => location.hash === TAX,
    changed: () => { ctx.docsChanged(); if (location.hash === TAX && !ui.draft && !ui.inline && !draft && !busy) renderTax(true); } });
  findScanner().then((on) => { if (on && location.hash === TAX) refreshTax(); });
  page().addEventListener("click", (event) => {
    const tc = event.target.closest("button[data-tc]");
    if (tc && !busy) { if (tc.dataset.tc === "tab") { tab = tc.dataset.tab; ui.sub = null; renderTax(true); scrollTo({ top: 0 }); } else caseAction(tc); return; }
    const button = event.target.closest("button[data-tax]");
    if (button && !busy) act(button);
  });
  page().addEventListener("change", (event) => {
    const t = event.target;
    if (t.id === "taxPerson") person = t.value;
    else if (t.id === "taxYear") year = t.value;
    else if (t.dataset.tcsel === "fyear") ui.fyear = t.value;
    else if (t.dataset.tcsel === "byear") ui.byear = t.value;
    else if (t.dataset.tcsel === "all") ui.all = t.checked;
    else if (t.name === "year" && t.form?.id === "tcForm") { t.form.dataset.yearByHand = ""; ui.draft.yearByHand = true; return; }
    // The year follows the date until someone picks a year themselves.
    else if (t.name === "date" && t.form?.id === "tcForm") { const y = t.form.elements.year; if (!("yearByHand" in t.form.dataset) && [...y.options].some((o) => o.value === t.value.slice(0, 4))) y.value = t.value.slice(0, 4); return; }
    else if (t.name === "yearOnly" && t.form?.id === "tcForm") { t.form.elements.date.disabled = t.checked; return; }
    else return;
    renderTax(true);
  });
  page().addEventListener("input", (event) => {
    if (event.target.id === "tcSearch") { ui.search = event.target.value; $("tcResults").innerHTML = searchResults(year); }
    if (event.target.id === "tcMatchQ") { ui.search = event.target.value; clearTimeout(qTimer); qTimer = setTimeout(() => { renderTax(true); const q = $("tcMatchQ"); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 250); }
  });
  page().addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    if (event.target.id === "taxForm") { if (draft) save(new FormData(event.target), event.target); }
    else caseSubmit(event.target);
  });
  addEventListener("hashchange", () => {
    const entering = location.hash === TAX;
    if (!entering && !busy) draft = null;
    refreshTax();
    if (entering) {
      scrollTo({ top: 0 });
      $("ledgerTaxTitle")?.focus({ preventScroll: true });
    }
  });
}

export function refreshTax() {
  const active = location.hash === TAX;
  $("ledger").classList.toggle("taxpage", active);
  if (!active || !ctx.people().length || draft || busy) return;
  const signedIn = ctx.me() || ctx.people()[0].id;
  if (!person || signedIn !== owner) {
    owner = person = signedIn;
    year = ctx.today().slice(0, 4);
    tab = "overview";
    Object.assign(ui, { sub: null, id: null, draft: null, filter: "all", fyear: "", search: "", inline: "", msg: "" });
  }
  // A receipt form or an open note / reason box keeps what's typed: live updates wait until it's saved or cancelled.
  if (ui.sub === "form" || ui.sub === "create" || (ui.inline && document.querySelector("#ledgerTax .tx-inline"))) return;
  renderTax();
}
/** From a Ledger purchase (Spending's list): its tax receipt, or a new one prefilled from it. */
export function openTaxFor(t) { showTax(() => openForTxn(t)); }
/** Opens Income Tax on the signed-in person's own receipts, then runs `fn` (a receipt, or the new receipt form). */
function showTax(fn) {
  if (location.hash !== TAX) location.hash = TAX;
  requestAnimationFrame(() => { person = ctx.me(); refreshTax(); fn(); });
}
function yearList() {
  const current = Number(ctx.today().slice(0, 4));
  return [...new Set([year, ...Array.from({ length: 8 }, (_, i) => String(current - i)),
    ...ctx.incomes().map((item) => item.date.slice(0, 4)), ...ctx.taxRecords().map((item) => item.year), ...myCases().map((c) => c.year)].filter(Boolean))].sort().reverse();
}
function eaDone() { return ctx.taxRecords().some((r) => r.taxType === "ea" && r.person === selfId() && r.year === year); }

function button(action, label, attrs = "") {
  return `<button type="button" class="mini" data-tax="${action}" ${attrs}>${esc(label)}</button>`;
}
const metric = (label, item) => `<div><span class="note">${label}</span><strong>${cash(item)}</strong></div>`;
const select = (id, label, items, value) => `<label>${label}<select id="${id}">${items.map(([key, name]) =>
  `<option value="${esc(key)}"${key === value ? " selected" : ""}>${esc(name)}</option>`).join("")}</select></label>`;

function renderTax(keep = false) {
  const years = yearList();
  const data = report();
  if (location.hash !== TAX) return;
  const mine = person === selfId();
  const sub = !draft && mine ? subHtml() : "";
  const y = keep ? scrollY : null;
  page().innerHTML = `<div class="taxsheet">
    <div class="lhead taxheading">
      <a class="btn mini" href="#ledger/plan">← Plan</a>
    </div>
    <h2 id="ledgerTaxTitle" tabindex="-1">Income Tax</h2>
    ${draft ? editForm(data) : sub ? sub : `
      <div class="taxfilters">
        ${select("taxPerson", "Person", ctx.people().map((p) => [p.id, p.name]), person)}
        ${select("taxYear", "Year of Assessment", years.map((y) => [y, y]), year)}
      </div>
      <nav class="tx-tabs" aria-label="Income tax sections">
        ${TABS.map(([key, label]) => `<button type="button" data-tax="${key}" aria-pressed="${tab === key}">${label}</button>`).join("")}
      </nav>
      ${!mine && PRIVATE.includes(tab) ? `<p class="note">${esc(ctx.people().find((p) => p.id === person)?.name || "")}'s receipts are private to them. Their EA and payroll comparison is under EA &amp; Payroll.</p>`
        : tab === "ea" ? compare(data) + payrollHistory(data) : tab === "payroll" ? payrollHistory(data) : tab === "resume" ? resumeHtml(years) : tab === "receipts" ? receiptsHtml(year)
        : tab === "reliefs" ? reliefsHtml(year, { epf: cash(data.totals.epf), social: cash(data.totals.social) }) : tab === "filing" ? filingHtml(year, eaDone()) : overview(data)}
      <div class="actions">${button("export", "Export CSV")}</div>
    `}
    <p id="taxMsg" class="msg" role="status"></p>
  </div>`;
  if (y != null && !sub) scrollTo({ top: y });
}

function overview(data) {
  const { totals, payroll, employers, otherIncome } = data;
  const flags = employers.flatMap((group) =>
    group.comparison.filter((row) => row.difference).map((row) => [group.name, row]));
  const missing = employers.filter((group) => group.payslips.length && !group.ea);
  const partial = payroll.length && EA_FIELDS.some(([key]) => totals[key].count < payroll.length);
  return `${person === selfId() ? overviewHtml(year) : ""}<h3 class="tx-sub">Pay and EA · YA ${esc(year)}</h3><div class="taxmetrics">${metric("Gross pay logged", totals.gross)}${metric("PCB withheld", totals.pcb)}</div>
    <p class="note">${payroll.length} payroll ${payroll.length === 1 ? "entry" : "entries"} by calendar year of Date received.</p>
    ${payroll.length ? `<div class="actions">${button("payroll", "Review payroll entries")}</div>` : ""}
    <section class="taxgroup"><h3>Needs review</h3>
      ${flags.length || missing.length || partial ? `<ul class="taxreview">
        ${flags.map(([name, row]) => `<li><b>${esc(row.label)} differs by ${rm(Math.abs(row.difference))}</b><span>${esc(name)} · EA ${rm(row.declared)} · Payslips ${cash(row.logged)}</span></li>`).join("")}
        ${missing.map((group) => `<li><b>EA form pending</b><span>${esc(group.name)}</span></li>`).join("")}
        ${partial ? "<li><b>Some payroll fields are missing</b><span>Open Income to complete the payroll details on existing entries.</span></li>" : ""}
      </ul>` : `<p class="note">${payroll.length ? "No differences flagged in the available comparisons." : "Add employment income and payroll details to start this year."}</p>`}
    </section>
    <section class="taxgroup"><h3>Payroll contributions</h3>
      <dl class="taxlines">${[["epf", "Employee EPF"], ["socso", "Employee SOCSO"], ["eis", "Employee EIS"]].map(([key,label]) =>
        `<div><dt>${label}</dt><dd>${cash(totals[key])}</dd></div>`).join("")}</dl>
    </section>
    ${otherIncome.length ? `<p class="note">${otherIncome.length} other income ${otherIncome.length === 1 ? "entry" : "entries"} included in the export for review.</p>` : ""}`;
}

function payrollHistory(data) {
  return `<section class="taxgroup"><h3>Payroll entries</h3><dl class="taxlines">
    ${[...data.payroll].sort((a,b) => b.date.localeCompare(a.date)).map((item) => `<div>
      <dt>${esc(item.from || "Employer not entered")} <small>${esc(shortDate(item.date))}${item.payroll?.period ? ` · Pay period ${esc(item.payroll.period)}` : ""}</small></dt>
      <dd>${rm(item.amountSen)} ${canEdit(person) ? button("edit-income", "Edit", `data-id="${esc(item.id)}"`) : ""}
      ${docsOn() && item.docs?.length ? button("income-docs", "Payslip", `data-id="${esc(item.id)}"`) : ""}</dd>
    </div>`).join("")}
  </dl></section>`;
}

function compare(data) {
  return `<p class="note">Enter each employer's EA totals as printed. Payroll totals may differ from EA remuneration. Check benefits, adjustments, and missing payslips before filing.</p>
    ${canEdit(person) ? `<div class="actions">${button("new-ea", "Add EA form")}</div>` : ""}
    ${data.employers.map((group) => `<section class="taxgroup">
      <div class="mhead"><h3>${esc(group.name)}</h3><span class="note">${group.payslips.length} payroll ${group.payslips.length === 1 ? "entry" : "entries"}</span></div>
      <div class="taxtable"><table><thead><tr><th scope="col">Item</th><th scope="col">Payslips</th><th scope="col">EA</th><th scope="col">Review</th></tr></thead>
        <tbody>${group.comparison.map((row) => `<tr>
          <th scope="row">${row.label}</th><td>${cash(row.logged)}${row.logged?.count < group.payslips.length ? `<small>${row.logged.count}/${group.payslips.length} entered</small>` : ""}</td>
          <td>${row.declared == null ? "—" : rm(row.declared)}</td>
          <td>${row.difference == null ? "Incomplete" : row.difference ? `<b class="taxdiff">${row.difference > 0 ? "+" : "−"}${rm(Math.abs(row.difference))}</b>` : "Match"}</td>
        </tr>`).join("")}</tbody></table></div>
      <div class="actions">${canEdit(person) ? button(group.ea ? "edit" : "new-ea", group.ea ? "Edit EA totals" : "Enter EA totals",
        group.ea ? `data-id="${esc(group.ea.id)}"` : `data-name="${esc(group.name === "Employer not entered" ? "" : group.name)}"`) : ""}
        ${group.ea ? docButton(group.ea) : ""}</div>
    </section>`).join("") || '<p class="note">No employers recorded for this year.</p>'}`;
}

function docButton(item) {
  const n = item.docs?.length || 0;
  return docsOn() && (canEdit(item.person) || n) ? button("docs", n ? `Attachments (${n})` : "Attach document", `data-id="${esc(item.id)}"`) : "";
}

function editForm(data) {
  const ea = draft.taxType === "ea";
  const names = ea ? `<datalist id="taxEmployers">${data.employers.filter((item) => item.name !== "Employer not entered").map((item) =>
    `<option value="${esc(item.name)}"></option>`).join("")}</datalist>` : "";
  return `<form id="taxForm">
    <h3>${ea ? "EA form totals" : "Relief evidence"}</h3>
    <label>${ea ? "Employer" : "Description"}<input type="text" name="name" required maxlength="100" value="${esc(draft.name || "")}"${ea ? ' list="taxEmployers"' : ""}></label>
    ${names}
    ${ea ? "" : `<label>Category<select name="category">${RELIEFS.map((label) =>
      `<option${draft.category === label ? " selected" : ""}>${esc(label)}</option>`).join("")}</select></label>`}
    <div class="lnpayfields">${(ea ? EA_FIELDS : RELIEF_FIELDS).map(([key, label]) =>
      `<label>${label} (RM)<input type="text" name="${key}" inputmode="decimal" autocomplete="off" value="${inputAmount(draft.amounts?.[key])}"></label>`).join("")}</div>
    ${ea ? "" : `<label class="taxcheck"><input type="checkbox" name="checked"${draft.checked ? " checked" : ""}> Reviewed for filing</label>`}
    <div class="actions"><button class="primary" type="submit">Save</button>${button("back", "Cancel")}${draft.id ? button("delete", "Delete") : ""}</div>
  </form>`;
}

export function taxDocEntry(item) {
  const name = ctx.people().find((p) => p.id === item.person)?.name || "";
  return { coll: "ledgerIncome", id: item.id, kind: item.taxType === "ea" ? "ea" : "relief", claim: { key: `ledgerIncome/${item.id}`, owner: item.person, year: item.year, kind: item.taxType === "ea" ? "ea" : "relief" },
    date: `${item.year}-01-01`, what: item.name, person: name, docs: item.docs,
    title: `YA ${item.year} · ${item.name}`, canEdit: canEdit(item.person) };
}

function act(control) {
  const action = control.dataset.tax;
  if (action === "export") { control.disabled = true; return exportCsv().finally(() => { control.disabled = false; }); }
  if (["overview", "resume", "receipts", "reliefs", "ea", "filing", "payroll"].includes(action)) { tab = action; ui.sub = null; }
  if (action === "edit-income" || action === "income-docs") {
    const item = report().payroll.find((row) => row.id === control.dataset.id);
    if (!item) return;
    if (action === "income-docs") return openDocs(ctx.incomeEntry(item));
    if (canEdit(person)) {
      location.hash = "#ledger/plan";
      requestAnimationFrame(() => ctx.openIncome(item.id));
    }
    return;
  }
  if (action === "new-ea" && canEdit(person)) draft = { taxType: "ea", name: control.dataset.name };

  if (action === "back") draft = null;
  if (action === "delete") return remove();
  if (["edit", "docs"].includes(action)) {
    const item = ctx.taxRecords().find((row) => row.id === control.dataset.id && row.person === person && row.year === year);
    if (!item) return;
    if (action === "docs") return openDocs(taxDocEntry(item));
    if (canEdit(person)) draft = item;
  }
  renderTax();
  if (draft) $("taxForm").elements.name.focus();
}

async function save(values, form) {
  if (!canEdit(person)) return;
  const ea = draft.taxType === "ea", name = String(values.get("name")).trim();
  if (!name) { $("taxMsg").textContent = "Enter a name."; return; }
  const { amounts, error } = readAmounts(ea ? EA_FIELDS : RELIEF_FIELDS, Object.fromEntries(values));
  if (error) { $("taxMsg").textContent = error; return; }
  if (ea && ctx.taxRecords().some((item) => item.taxType === "ea" && item.year === year && item.person === person &&
    item.id !== draft.id && employerKey(item.name) === employerKey(name))) {
    $("taxMsg").textContent = "An EA record already exists for this employer. Open it to edit.";
    return;
  }
  const data = { person, year, taxType: draft.taxType, name, amounts, updated: Date.now(),
    ...(ea ? {} : { category: String(values.get("category")), checked: values.has("checked") }) };
  const id = draft.id || (ea ? `ea-${person}-${year}-${encodeURIComponent(employerKey(name))}` : null);
  const ref = id ? doc(ctx.db(), "ledgerIncome", id) : doc(collection(ctx.db(), "ledgerIncome"));
  busy = true;
  form.querySelector('button[type="submit"]').disabled = true;
  try {
    await ctx.commit(() => draft.id ? updateDoc(ref, data) : setDoc(ref, data, { merge: true }), "Saved.");
    draft = null;
    renderTax();
  } catch (_) {
    $("taxMsg").textContent = "Couldn't save. Try again.";
    form.querySelector('button[type="submit"]').disabled = false;
  } finally { busy = false; }
}

async function remove() {
  if (!draft?.id || !canEdit(person)) return;
  const item = draft;
  if (!await confirmDelete({ title: `Delete ${item.name}?`, body: "<p>Files already uploaded stay in OneDrive.</p>" }) || draft !== item) return;
  busy = true;
  try {
    await ctx.commit(() => deleteDoc(doc(ctx.db(), "ledgerIncome", item.id)), "Deleted.");
    draft = null;
    renderTax();
  } catch (_) { $("taxMsg").textContent = "Couldn't delete this record."; }
  finally { busy = false; }
}

async function exportCsv() {
  const files = person === selfId() ? await prepareFiling() : { ok: true };
  const name = ctx.people().find((p) => p.id === person)?.name || "";
  let csv = taxCsv(person === selfId() ? { ...report(), reliefs: [] } : report(), year, name);
  if (person === selfId()) {
    const cases = myCases().filter((c) => c.year === year), st = statusFn();
    csv += "\r\n\r\n" + csvText(caseRows(cases, st));
  }
  const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `Ledger-Income-Tax-${year}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  if (!files.ok) $("taxMsg").textContent = files.why;
}
