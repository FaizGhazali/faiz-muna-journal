// Ledger: the Income card (#ledgerIncome, data-card "income"): salaries, part-time pay and side money (flipping,
// a bonus) as they come in, each with a paperclip for its payslip or proof (docsui.js). What the money plan counts as the
// month's income is worked out in logic/income.js (real salaries; last month's stands in until this month's is
// logged; extras on top). Each person adds and changes only their own; the other's show read-only.
// On the Plan tab: who's in, extras, every entry this month and last, edit / delete in place.
import { collection, doc, deleteDoc, writeBatch } from "../../core/fs.js";
import { $, esc, today } from "../../core/util.js";
import { confirmDelete } from "../../core/confirm.js";
import { canEdit } from "../../core/owner.js";
import { rm, toSen, shortDate } from "../../logic/ledger.js";
import { monthOf, addMonths, payOf, payLabel } from "../../logic/moneyplan.js";
import { INCOME_KINDS, incomeKind, checkIncome, monthIncome, lastIncome, sources, FROM_MAX, NOTE_MAX } from "../../logic/income.js";
import { openDocs, docsOn, syncOf, syncLabel, onHeld, retrySync, heldFor } from "./docsui.js";
import { missingPayslips } from "../../logic/docsync.js";
import { pageLines } from "../../logic/ledgerimport.js";
import { payslipFields, scannedPayslipFields } from "../../logic/payslip.js";
import { openLocalPdf } from "./pdf.js";
import { PAYROLL, inputAmount, payslipPayroll, periodValid, readAmounts, scannedPayroll } from "../../logic/tax.js";
import { readerReady, readPayslipPdf } from "../stocky/receiptread.js";
import { planState } from "./plan.js";
import { readState, isKnown, waitingHtml } from "./reads.js";
import { ico } from "../../core/icons.js";
import { sameSalary } from "../../logic/salarybank.js";
import { intoStart, intoHtml, intoInput, intoAnswer, intoPlan, paintInto, paintIntoNote } from "./salarybank.js";

const PDF_FIELDS = { amount: "lnAmt", date: "lnDate", from: "lnFrom" };
const PAY_FIELDS = Object.fromEntries([...PAYROLL, ["period", ""]].map(([key]) => [key, `lnPay-${key}`]));
const FORM_FIELDS = { ...PDF_FIELDS, ...PAY_FIELDS };
const FIELD_NAMES = { amount: "net pay", date: "payment date", from: "employer" };
let ctx, form = null, msg = "", flash = null; // form: { id|null, kind, amount, date, from, note, err }

export function initIncome(c) {
  ctx = c;
  onHeld(() => renderIncome()); // a payslip kept on this phone went up, or failed: the rows say so
  const host = $("ledgerIncome");
  host.addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (b) click(b); });
  host.addEventListener("toggle", (ev) => {
    if (form && ev.target.matches(".lnpayroll")) form.payrollOpen = ev.target.open;
  }, true);
  host.addEventListener("change", (ev) => {
    if (ev.target.id === "lnPdf" && ev.target.files[0]) readPayslip(ev.target.files[0]);
  });
  host.addEventListener("input", (ev) => {
    if (!form || form.saving) return;
    const t = ev.target;
    if (t.id === "lnKeep") { form.keep = t.checked; return; }
    if (intoInput(form, t)) { host.querySelector("[data-form]")?.setAttribute("data-dirty", "1"); return; }
    const field = Object.keys(FORM_FIELDS).find((key) => FORM_FIELDS[key] === t.id);
    if (!field && t.id !== "lnNote") return;
    host.querySelector("[data-form]")?.setAttribute("data-dirty", "1");
    if (field) {
      form[field] = t.value;
      form.edited.add(field);
      form.suggested.delete(field);
      t.removeAttribute("data-suggested");
      if (field === "amount" || field === "date") paintIntoNote(form);
    } else form.note = t.value;
  });
}

const people = () => Object.fromEntries(ctx.people().map((p) => [p.id, p.name]));
const view = () => {
  const plan = planState().plan, pay = payOf(plan), m = monthOf(ctx.today(), pay);
  return { plan, pay, m, inc: monthIncome(ctx.incomes(), plan?.incomeSen ?? 0, m, pay) };
};

export function renderIncome() {
  const host = $("ledgerIncome"); if (!host || !ctx.people().length) return;
  if (host.querySelector("[data-form][data-dirty]")) { if (form) paintInto(form); return; } // never wipe typing
  const { pay, m, inc } = view(), names = people();
  const head = `<div class="lhead"><h2 id="lnTitle">Income</h2><span class="note">${esc(payLabel(m, pay))}</span>
    <span class="lbtnrow">${form ? "" : `<a class="btn mini" href="${ctx.taxRoute}">Income Tax</a><button type="button" class="mini" data-ln="new">＋ Add income</button>`}</span></div>`;
  const total = `<div class="lpleft"><div><small>came in${inc.fromPlan ? " (your plan, until a salary is logged)" : ""}</small><b>${rm(inc.totalSen, { whole: true })}</b></div>
    ${inc.extrasSen ? `<div><small>extra this month</small><b class="sm">+${rm(inc.extrasSen, { whole: true })}</b></div>` : ""}</div>`;
  if (!isKnown("plan", "income")) { host.innerHTML = `${head}${form ? incomeForm() : ""}${waitingHtml(readState("plan", "income"), "Your income")}`; return; }
  const last = monthIncome(ctx.incomes(), 0, addMonths(m, -1), pay).items;
  host.innerHTML = `${head}
    ${form ? incomeForm() : ""}
    ${total}
    ${inc.salaries.length ? `<p class="note">Salaries: ${inc.salaries.map((s) => `${esc(names[s.person] ?? "")} ${rm(s.amountSen, { whole: true })}${s.expected ? " (last month's, until this month's is in)" : ""}`).join(" · ")}</p>` : ""}
    ${inc.items.length ? `<div class="lpbl">${inc.items.map((x) => row(x, names, true)).join("")}</div>` : `<p class="note">Nothing logged this month yet. Add a salary when it lands, and part-time pay or side money (selling, flipping) whenever it comes.</p>`}
    ${last.length ? `<h3 class="lph">${esc(payLabel(addMonths(m, -1), pay))}</h3><div class="lpbl">${last.map((x) => row(x, names, true)).join("")}</div>` : ""}
    ${missingHtml(names)}
    <p class="msg" aria-live="polite">${esc(msg)}</p>`;
  if (flash && Date.now() - flash.at < 1800) host.querySelector(`[data-inc="${flash.id}"]`)?.classList.add("lflash");
}

// Your salaries this year and last (last year's payslips are needed for filing) with no payslip in OneDrive and none
// waiting on this phone: each with its paperclip, so it can be added. A payslip is never made up for one.
function missingHtml(names) {
  if (!docsOn()) return "";
  const y = Number(ctx.today().slice(0, 4)), jobs = heldJobsNow();
  const gone = [y - 1, y].flatMap((year) => missingPayslips(ctx.incomes(), jobs, { person: ctx.me(), year }));
  if (!gone.length) return "";
  return `<h3 class="lph">Salaries with no payslip</h3><p class="note">Tap the paperclip to add each one. It's kept on this phone until OneDrive has it.</p>
    <div class="lpbl">${gone.map((x) => row(x, names, true)).join("")}</div>`;
}
const heldJobsNow = () => ctx.incomes().flatMap((x) => heldFor("ledgerIncome", x.id));

function row(x, names, actions) {
  const k = incomeKind(x.kind), mine = canEdit(x.person), n = x.docs?.length ?? 0;
  const paper = x.kind === "salary" || x.kind === "parttime", st = docsOn() && actions ? syncOf({ coll: "ledgerIncome", id: x.id, docs: x.docs }) : null;
  const stHtml = !st || (st === "none" && !(paper && mine)) ? "" : `<small class="lnsync" data-sync="${st}">${st === "none" ? "No payslip yet" : syncLabel(st)}</small>`;
  const retry = st === "failed" || (st === "pending" && mine) ? `<button type="button" class="mini" data-ln="retry" data-id="${x.id}">Retry</button>` : "";
  return `<div class="lpb lnrow" data-inc="${x.id}">
    <span class="lpdue">${shortDate(x.date)}</span>
    <span class="lpbn"><b>${ico(k.icon)} ${esc(x.from || k.name)}</b><small>${esc(k.name)} · ${esc(names[x.person] ?? "")}${x.note ? ` · ${esc(x.note)}` : ""}${!actions && n ? ` · ${ico("clip")}${n > 1 ? ` ${n}` : ""}` : ""}</small></span>
    <b class="lpba ok">+${rm(x.amountSen)}</b>
    ${actions ? `<span class="lbtnrow">${stHtml}${retry}${docsOn() && (mine || n) ? `<button type="button" class="mini" data-ln="docs" data-id="${x.id}" aria-label="Payslip or proof">${ico("clip")}${n ? ` ${n}` : ""}</button>` : ""}${mine ? `<button type="button" class="mini" data-ln="edit" data-id="${x.id}">Edit</button>` : ""}</span>` : ""}
  </div>`;
}

function incomeForm() {
  const f = form, mine = sources(ctx.incomes(), ctx.me());
  return `<div class="lpbform lnform" data-form="income">
    <fieldset id="lnFields"${f.saving ? " disabled" : ""}>
      <h3>${f.id ? "Edit income" : "Add income"}</h3>
      <div class="lnimport" id="lnImport">${documentPanel(f)}</div>
      <div class="chips" role="group" aria-label="Income type">${INCOME_KINDS.map((k) => `<button type="button" class="chip" data-lnkind="${k.id}" aria-pressed="${k.id === f.kind}">${ico(k.icon)} ${esc(k.name)}</button>`).join("")}</div>
      ${incomeKind(f.kind).hint ? `<p class="note">${esc(incomeKind(f.kind).hint)}</p>` : ""}
      <div class="two">
        <label>Amount received (RM)<input type="text" id="lnAmt"${f.suggested.has("amount") ? " data-suggested" : ""} inputmode="decimal" autocomplete="off" placeholder="2500.00" value="${esc(f.amount)}"></label>
        <label>Date received<input type="date" id="lnDate"${f.suggested.has("date") ? " data-suggested" : ""} value="${esc(f.date)}"></label>
      </div>
      <label>From<input type="text" id="lnFrom"${f.suggested.has("from") ? " data-suggested" : ""} list="lnFromList" maxlength="${FROM_MAX}" autocomplete="off" placeholder="${f.kind === "side" ? "Buyer or platform" : "Employer or payer"}" value="${esc(f.from)}"></label>
      <div class="lninto" id="lnIntoBox">${intoHtml(f)}</div>
      <datalist id="lnFromList">${mine.map((s) => `<option value="${esc(s)}"></option>`).join("")}</datalist>
      <details class="lnpayroll"${f.payrollOpen ? " open" : ""}>
        <summary>Payroll details <span class="note">Optional</span></summary>
        <div class="lnpayfields">
          <label>Pay period<input type="month" id="lnPay-period" value="${esc(f.period)}"${f.suggested.has("period") ? " data-suggested" : ""}></label>
          ${PAYROLL.map(([key, label]) => `<label>${label} (RM)<input type="text" inputmode="decimal" autocomplete="off" id="${PAY_FIELDS[key]}" value="${esc(f[key] ?? "")}"${f.suggested.has(key) ? " data-suggested" : ""}></label>`).join("")}
        </div>
      </details>
      <details class="lnnote"${f.note ? " open" : ""}>
        <summary>${f.note ? "Note" : "Add note"}</summary>
        <label class="sr" for="lnNote">Note</label><input type="text" id="lnNote" maxlength="${NOTE_MAX}" autocomplete="off" value="${esc(f.note)}">
      </details>
      <div class="actions"><button type="button" class="primary" data-ln="save">Save income</button><button type="button" data-ln="cancel">Cancel</button>${f.id ? `<button type="button" class="mini" data-ln="del" data-id="${f.id}">Delete</button>` : ""}</div>
    </fieldset>
    <p class="msg" id="lnMsg" aria-live="polite">${esc(f.err ?? "")}</p>
  </div>`;
}

function documentPanel(f) {
  return `<div class="lnimporthead">
    ${f.file ? `<b class="lnfilename">${ico("file")} ${esc(f.file.name)}</b>
      <div class="lbtnrow">${f.preview ? `<a class="btn mini" href="${esc(f.preview)}" target="_blank" rel="noopener">Preview</a>` : ""}
        <button type="button" class="mini" data-ln="remove-pdf">Remove</button></div>`
    : `<button type="button" class="mini" data-ln="pick-pdf">${ico("file")} ${f.id ? "Read payslip" : "Fill from document"}</button><span class="note">Optional &middot; Payslip PDF</span>
        <input type="file" id="lnPdf" accept="application/pdf,.pdf" hidden>`}
  </div>
  ${f.file && docsOn() ? `<label class="lnkeep"><input type="checkbox" id="lnKeep"${f.keep ? " checked" : ""}> Keep a copy in OneDrive</label>` : ""}
  ${f.canScan ? `<div class="lnscan">
    <button type="button" class="mini" data-ln="scan-pdf" aria-disabled="${Boolean(f.scan)}">Scan with Gemini</button>
    <span class="note">Sends this PDF to Google Gemini for text extraction.</span>
  </div>` : ""}
  <p class="note lnimportmsg" role="status">${esc(f.pdfStatus ?? "")}</p>`;
}

function renderDocument(f, focus) {
  const panel = $("lnImport");
  if (!panel) return;
  panel.innerHTML = documentPanel(f);
  if (focus) panel.querySelector(focus)?.focus({ preventScroll: true });
}

function setPdfValue(f, field, value) {
  if (f.edited.has(field)) return false;
  f[field] = value;
  const input = $(FORM_FIELDS[field]);
  input.value = value;
  if (value) f.suggested.add(field);
  else f.suggested.delete(field);
  input.toggleAttribute("data-suggested", Boolean(value));
  return Boolean(value);
}

function clearDocument(f) {
  f.scan?.abort();
  f.scan = null;
  f.canScan = f.estimatedDate = false;
  if (f.preview) URL.revokeObjectURL(f.preview);
  f.file = f.preview = f.pdfStatus = null;
  f.keep = false;
}

async function readPayslip(file) {
  const f = form;
  if (!f || f.saving || f.file) return;
  const header = await file.slice(0, 1024).text().catch(() => "");
  if (form !== f || f.file || f.saving) return;
  if (!header.includes("%PDF-")) {
    f.pdfStatus = "Choose a payslip PDF.";
    renderDocument(f, '[data-ln="pick-pdf"]');
    return;
  }
  $("ledgerIncome").querySelector("[data-form]")?.setAttribute("data-dirty", "1");
  f.file = file;
  f.keep = docsOn(); // a payslip goes to OneDrive unless they untick it (2 Jan 2027: December's never did)
  f.preview = URL.createObjectURL(new Blob([file], { type: "application/pdf" }));
  f.beforePdf = Object.fromEntries(Object.keys(FORM_FIELDS).map((key) => [key, f[key] ?? ""]));
  f.pdfStatus = "Reading payslip on this device…";
  renderDocument(f, '[data-ln="remove-pdf"]');
  try {
    const pdf = await openLocalPdf(file);
    const lines = [];
    try {
      for (let page = 1; page <= pdf.numPages && f.file === file && form === f; page++) {
        lines.push(...pageLines((await (await pdf.getPage(page)).getTextContent()).items));
      }
    } finally {
      await pdf.destroy();
    }
    if (form !== f || f.file !== file || f.saving) return;
    const parsed = payslipFields(lines);
    const payroll = payslipPayroll(lines);
    const needsDate = !parsed.date && !f.edited.has("date");
    f.canScan = Boolean(ctx.token && readerReady() && (!parsed.amount || !parsed.from || needsDate || PAYROLL.some(([key]) => !payroll[key])));
    applyPayslipFields(f, parsed, payroll);
    if (!lines.length) f.pdfStatus = f.canScan
      ? "This PDF has no selectable text. Scan it or enter the details below."
      : "This PDF has no selectable text. Enter the details below.";
  } catch (error) {
    if (form !== f || f.file !== file || f.saving) return;
    f.pdfStatus = error?.name === "PasswordException"
      ? "This PDF is password-protected. Enter the payment details below."
      : "Couldn't read this PDF. Enter the payment details below.";
  }
  renderDocument(f);
}

function applyPayslipFields(f, parsed, payroll) {
  const filled = Object.keys(PDF_FIELDS).filter((field) =>
    parsed[field] && (!f.suggested.has(field) || (field === "date" && f.estimatedDate)) &&
    setPdfValue(f, field, field === "from" ? parsed.from.slice(0, FROM_MAX) : parsed[field]));
  if (filled.includes("date")) f.estimatedDate = false;
  if (!f.suggested.has("date") && parsed.periodEnd) {
    f.estimatedDate = setPdfValue(f, "date", parsed.periodEnd);
  }
  paintIntoNote(f);
  const period = parsed.periodEnd?.slice(0, 7);
  let addedPayroll = false;
  for (const [key, value] of Object.entries({ ...payroll, period })) {
    if (value && !f.suggested.has(key) && setPdfValue(f, key, value)) addedPayroll = true;
  }
  if (addedPayroll) {
    f.payrollOpen = true;
    $("lnPay-period").closest("details").open = true;
  }
  const review = filled.length
    ? `Check suggested ${filled.map((field) => FIELD_NAMES[field]).join(", ")} before saving.`
    : "No new fields filled. Enter any missing details below.";
  f.pdfStatus = addedPayroll ? `${review} Review the payroll details below.` : review;
  if (f.estimatedDate && !f.edited.has("date")) {
    f.pdfStatus += ` The document gives a pay period. ${shortDate(f.date)} is the period end. Confirm the date you were actually paid.`;
  } else if (!f.date) f.pdfStatus += " Enter the date you received the payment.";
  else if (!f.edited.has("date") && !f.suggested.has("date")) {
    f.pdfStatus += " No payment date found. The form kept its default date. Change it if needed.";
  }
}

async function scanPayslip(f) {
  if (!f.canScan || f.scan) return;
  if (f.file.size > 4_000_000) {
    f.pdfStatus = "Gemini scanning supports PDFs up to 4 MB. You can still enter the details below.";
    renderDocument(f, '[data-ln="scan-pdf"]');
    return;
  }
  const file = f.file;
  const controller = new AbortController();
  const { signal } = controller;
  f.scan = controller;
  f.pdfStatus = "Scanning payslip with Gemini...";
  renderDocument(f, '[data-ln="scan-pdf"]');
  try {
    const token = await ctx.token();
    if (signal.aborted || form !== f || f.saving) return;
    if (!token) throw Object.assign(new Error(), { status: 401 });
    const result = await readPayslipPdf(file, token, signal);
    if (signal.aborted || form !== f || f.saving) return;
    applyPayslipFields(f, scannedPayslipFields(result), scannedPayroll(result));
    f.canScan = false;
  } catch (error) {
    if (signal.aborted || form !== f || f.saving) return;
    f.pdfStatus = ({
      401: "Sign in again to scan this PDF.",
      403: "Your account cannot scan payslips.",
      404: "The payslip reader is awaiting deployment. Enter the details below.",
      413: "This PDF is too large to scan. Enter the details below.",
      429: "The reader has reached its limit. Try again later.",
    })[error.status] ?? "Couldn't scan this PDF. Try again or enter the details below.";
  } finally {
    if (f.scan === controller) f.scan = null;
    if (form === f && !signal.aborted) {
      const focused = document.activeElement?.dataset.ln === "scan-pdf";
      renderDocument(f, focused ? (f.canScan ? '[data-ln="scan-pdf"]' : '[data-ln="remove-pdf"]') : undefined);
    }
  }
}

function removePayslip(f) {
  for (const field of Object.keys(FORM_FIELDS)) {
    if (!f.edited.has(field)) {
      f[field] = f.beforePdf[field];
      $(FORM_FIELDS[field]).value = f[field];
    }
    $(FORM_FIELDS[field]).removeAttribute("data-suggested");
  }
  f.suggested.clear();
  paintIntoNote(f);
  clearDocument(f);
  renderDocument(f, '[data-ln="pick-pdf"]');
}

export function openIncome(id = null) {
  const x = id ? ctx.incomes().find((y) => y.id === id) : null;
  if (id && (!x || !canEdit(x.person))) { msg = ""; return; }
  const last = lastIncome(ctx.incomes(), ctx.me());
  form = x ? { id, kind: x.kind, amount: (x.amountSen / 100).toFixed(2), date: x.date, from: x.from ?? "", note: x.note ?? "" }
    : { id: null, kind: last?.kind ?? "salary", amount: "", date: today(), from: last?.from ?? "", note: "" };
  Object.assign(form, intoStart(x, { newId: doc(collection(ctx.db(), "ledgerIncome")).id, bankId: doc(collection(ctx.db(), "ledgerAccounts")).id }));
  for (const [key] of PAYROLL) form[key] = inputAmount(x?.payroll?.[key]);
  form.period = x?.payroll?.period ?? "";
  form.payrollOpen = Boolean(x?.payroll);
  // An import into a saved entry fills gaps without replacing amounts or dates already recorded.
  form.edited = new Set(x ? Object.keys(FORM_FIELDS).filter((key) => form[key]) : []);
  form.suggested = new Set();
  msg = ""; renderIncome();
  $("ledgerIncome").scrollIntoView({ block: "nearest" });
  $("lnAmt")?.focus({ preventScroll: true });
}
const clearDirty = () => { const d = $("ledgerIncome").querySelector("[data-form]"); if (d) delete d.dataset.dirty; };
function closeForm() { if (form) clearDocument(form); form = null; clearDirty(); renderIncome(); }

async function save() {
  const f = form; if (!f || f.saving) return;
  const old = f.id ? ctx.incomes().find((y) => y.id === f.id) : null;
  const r = checkIncome({ person: old?.person ?? ctx.me(), date: f.date, kind: f.kind, from: f.from, note: f.note, amountSen: toSen(f.amount) });
  if (!r.ok) { f.err = r.error; $("lnMsg").textContent = r.error; return; }
  const { amounts, error } = readAmounts(PAYROLL, f);
  if (error || (f.period && !periodValid(f.period))) {
    $("lnPay-period").closest("details").open = true;
    $("lnMsg").textContent = error || "Enter a valid pay period.";
    return;
  }
  const payroll = Object.keys(amounts).length || f.period ? { ...amounts, ...(f.period ? { period: f.period } : {}) } : null;
  // The same payslip read twice would put the money in the bank twice: asked once, saved on the second tap.
  const twin = old ? null : sameSalary(ctx.incomes(), { ...r.income, id: f.newId, period: f.period });
  if (twin && f.twinOk !== twin.id) {
    f.twinOk = twin.id;
    $("lnMsg").textContent = `${rm(twin.amountSen)} on ${shortDate(twin.date)} is already saved, and this looks like the same salary. Tap Save income again if it's a different one.`;
    return;
  }
  const now = Date.now(), into = intoPlan(f, r.income, now);
  if (!into.ok) { $("lnMsg").textContent = into.error; $("lnIntoBox").querySelector(into.focus)?.focus(); return; }
  const ref = doc(ctx.db(), "ledgerIncome", old?.id ?? f.newId);
  const body = { ...r.income, ...(payroll ? { payroll } : {}), ...(into.account ? { account: into.account } : {}), docs: old?.docs ?? [], at: old?.at ?? now, created: old?.created ?? now, updated: now };
  const what = `${incomeKind(r.income.kind).name} ${rm(r.income.amountSen)}`;
  f.saving = true;
  $("lnFields").disabled = true;
  $("ledgerIncome").querySelector("[data-form]")?.setAttribute("data-dirty", "1");
  const file = f.keep && docsOn() ? f.file : null;
  try {
    // One batch: the income, a bank added with it, and the salary bank, all or nothing.
    await ctx.commit(() => {
      const b = writeBatch(ctx.db());
      into.stage(b);
      if (old) b.update(ref, { ...r.income, payroll, note: r.income.note ?? "", account: into.account, updated: now });
      else b.set(ref, body);
      return b.commit();
    }, `${what} ${old ? "saved" : into.name ? `added to ${into.name}` : "added"}.`);
    clearDocument(f); form = null; clearDirty(); flash = { id: ref.id, at: Date.now() };
    msg = file || old || !docsOn() ? "" : `Saved. Tap the paperclip on it to add the ${r.income.kind === "salary" || r.income.kind === "parttime" ? "payslip" : "proof"} now or later.`;
    if (into.laterOn) msg = `It'll be added to ${into.name} on ${shortDate(into.laterOn)}. ${msg}`.trim();
    if (into.nowSen != null) msg = `${into.name} is now ${rm(into.nowSen)}. ${msg}`.trim();
    renderIncome();
    if (file) openDocs(incomeEntry({ ...body, id: ref.id }), file);
  } catch (_) {
    if (form === f) {
      f.saving = false;
      $("lnFields").disabled = false;
    }
  }
}

async function remove(id) {
  const x = ctx.incomes().find((y) => y.id === id); if (!x || !canEdit(x.person)) return;
  const n = x.docs?.length ?? 0;
  const ok = await confirmDelete({ title: `Delete ${incomeKind(x.kind).name.toLowerCase()} ${rm(x.amountSen)}?`,
    body: `<p>${esc(x.from || incomeKind(x.kind).name)}, ${esc(shortDate(x.date))}.${n ? ` Its ${n === 1 ? "file stays" : `${n} files stay`} in your OneDrive.` : ""}${x.account ? " The balance of the account it was paid into is corrected too." : ""}</p>` });
  if (!ok) return;
  form = null; msg = ""; clearDirty();
  await ctx.commit(() => deleteDoc(doc(ctx.db(), "ledgerIncome", id)), "Deleted.");
  renderIncome();
}

// The paperclip sheet's entry for an income (docsui.js): salary and part-time go to Payslips, the rest to Income.
export function incomeEntry(x) {
  const k = incomeKind(x.kind), names = people();
  return { coll: "ledgerIncome", id: x.id, kind: k.folder, date: x.date, what: x.from || "", amountSen: x.amountSen,
    person: names[x.person] ?? "", docs: x.docs, canEdit: canEdit(x.person), title: `${k.name}${x.from ? ` · ${x.from}` : ""} · ${rm(x.amountSen)} · ${shortDate(x.date)}` };
}

function click(b) {
  if (form?.saving) return;
  if (b.dataset.lnin && form) { intoAnswer(form, b); $("ledgerIncome").querySelector("[data-form]")?.setAttribute("data-dirty", "1"); return; }
  if (b.dataset.lnkind && form) { form.kind = b.dataset.lnkind; const dirty = $("ledgerIncome").querySelector("[data-form]")?.dataset.dirty; clearDirty(); renderIncome(); if (dirty) $("ledgerIncome").querySelector("[data-form]")?.setAttribute("data-dirty", "1"); return; }
  const a = b.dataset.ln, id = b.dataset.id; if (!a) return;
  if (a === "new") openIncome();
  if (a === "pick-pdf") $("lnPdf")?.click();
  if (a === "scan-pdf" && form?.file) scanPayslip(form);
  if (a === "remove-pdf" && form?.file) removePayslip(form);
  if (a === "edit") openIncome(id);
  if (a === "cancel") closeForm();
  if (a === "save") save();
  if (a === "del") remove(id);
  if (a === "docs") { const x = ctx.incomes().find((y) => y.id === id); if (x) openDocs(incomeEntry(x)); }
  if (a === "retry") { const x = ctx.incomes().find((y) => y.id === id); if (x) retrySync(incomeEntry(x)); }
}
