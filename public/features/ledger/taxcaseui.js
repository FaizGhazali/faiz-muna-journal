// Income Tax receipts: the screens (taxui.js routes to them; rules in logic/taxcase.js, writes in taxcases.js).
// Overview hero, Resume (every unfinished receipt across years, most urgent first), Receipts, Reliefs, Filing, and one
// receipt's own views: details with the one next step, edit, choose the payment, create the missing expense, split,
// and Check old spending (purchases with no tax record yet). Everything here is the signed-in person's own.
import { editCollections } from "./spend.js";
import { $, esc } from "../../core/util.js";
import { selfId } from "../../core/owner.js";
import { confirmDelete } from "../../core/confirm.js";
import { toast } from "../../core/toast.js";
import { ico } from "../../core/icons.js";
import { rm, shortDate, SYSTEM_CATEGORIES, categorise } from "../../logic/ledger.js";
import { RELIEFS, inputAmount } from "../../logic/tax.js";
import {
  proposedSen, NEEDS, GUIDE, FILTERS, CAT_RELIEF, readCase, readSen, senText, netSen, statusContext, openCases, filterOpen, lastTouched, legacyCases, matchCandidates,
  backfill, caseTotals, snapshotOf, snapshotDiff, nextVersion, splitCase,
} from "../../logic/taxcase.js";
import { taxCases, taxSnaps, taxState, retryTaxCases, createCase, changeCase, overlayLegacy, linkPayment, createExpense, saveSplit, saveSnapshot, markFiled, caseIdFor, expenseId } from "./taxcases.js";
import { docsOn, openDocs } from "./docsui.js";
import { addPapers, waitingFor, sendWaiting, papersOn, papersView, keyOf, evidenceOf, useExisting, checkPapers, prepareFiling, previewOldFiles, moveOldFiles, putBackOldFiles, useThisOneDrive } from "./evidence/papers.js";
import { UNSURE } from "../../logic/lhdn/categories.js";
import { migrationCounts } from "../../logic/lhdn/migration.js";
import { csvText } from "../../core/csv.js";
import { connected, connect } from "../../shell/onedrive.js";
import { scanButton, scannerOnPhone } from "../../shell/scanin.js";

let ctx;
// sub: null | case | form | match | create | split | backfill. back: the tab (and scroll) to return to.
export const ui = { sub: null, id: null, filter: "all", fyear: "", search: "", all: false, byear: "", back: null, scroll: 0, msg: "", draft: null, inline: "", stale: null };
export function initTaxCases(c) { ctx = c; }

// ---------- data for this person ----------
const me = () => selfId();
const txnsAll = () => ctx.allTxns().filter((t) => !t.spentBy || t.spentBy === me());
const known = (c) => ctx.historyLoaded() || (c.date || `${c.year}-01-01`) >= ctx.loadedFrom();
export function myCases() {
  const own = taxCases().filter((c) => c.owner === me());
  return [...own, ...legacyCases(ctx.taxRecords().filter((r) => r.person === me()), own)];
}
export const statusFn = (cases = myCases()) => statusContext(cases, txnsAll(), known, ctx.today());
const caseById = (id) => myCases().find((c) => c.id === id) ?? null;
const record = (c) => ctx.taxRecords().find((r) => `ledgerIncome/${r.id}` === c.legacyRef);
const btn = (a, label, attrs = "", cls = "mini") => `<button type="button" class="${cls}" data-tc="${a}" ${attrs}>${label}</button>`;
const when = (c) => (c.date ? shortDate(c.date) : `Year only · ${esc(c.year)}`);
const cat = (id) => SYSTEM_CATEGORIES.find((x) => x.id === id)?.name ?? "Other";
const name = (pid) => ctx.people().find((p) => p.id === pid)?.name ?? "";

export function loadingNote() {
  const s = taxState();
  if (s === "failed") return `<p class="note tx-warn" role="alert">Your tax receipts couldn't be loaded. ${btn("retry", "Try again")}</p>`;
  if (s === "loading") return `<p class="note">Loading your tax receipts…</p>`;
  if (s === "cache") return `<p class="note">Showing this phone's copy. Totals may be missing what another phone saved.</p>`;
  return "";
}
const guideHtml = (open = false) => `<details class="tx-guide"${open ? " open" : ""}><summary>Forgot how this works? Start here</summary>
  <ol>${GUIDE.map((g) => `<li>${esc(g)}</li>`).join("")}</ol></details>`;

function row(c, s, showYear = false) {
  return `<button type="button" class="tx-row" data-tc="open" data-id="${esc(c.id)}">
    <span class="tx-main"><b>${esc(c.merchant)}</b><small>${when(c)}${showYear ? ` · YA ${esc(c.year)}` : ""} · ${esc(c.category)}${c.note ? ` · “${esc(c.note.slice(0, 60))}${c.note.length > 60 ? "…" : ""}”` : ""}</small></span>
    <span class="tx-amt">${rm(proposedSen(c) ?? 0)}<small class="${s.open ? "tx-warn" : "tx-ok"}">${s.open ? "" : "✓ "}${esc(s.waiting ? `Waiting until ${shortDate(s.waiting)}` : s.label)}</small></span>
  </button>`;
}

// ---------- Overview (top part; taxui adds the payroll figures) ----------
export function overviewHtml(year) {
  const all = myCases(), st = statusFn(all), mine = all.filter((c) => c.year === year), t = caseTotals(mine, st);
  const open = openCases(all, st), here = open.filter((x) => x.c.year === year), last = lastTouched(all, st);
  const done = t.count - t.open, pct = t.count ? Math.round((100 * done) / t.count) : 0;
  return `${loadingNote()}
    <section class="tx-hero" aria-label="Receipts for YA ${esc(year)}">
      <div><span class="c-eyebrow">Reviewed receipts · YA ${esc(year)}</span>
        <strong>${taxState() === "ready" || taxState() === "cache" ? rm(t.reviewed) : "–"}</strong>
        <small>${rm(t.proposed - t.reviewed)} still to check · before relief limits</small></div>
      <div class="tx-ring" style="--done:${pct}%" role="img" aria-label="${done} of ${t.count} reviewed"><span>${done}/${t.count}<small>reviewed</small></span></div>
    </section>
    <div class="actions">${btn("new", "+ Add receipt", "", "primary")}${scannerOnPhone() ? scanButton("tax", "Scan a receipt") : ""}${btn("backfill", "Check old spending")}${btn("tab", "Resume all years →", 'data-tab="resume"')}</div>
    <section class="taxgroup tx-pick"><div class="mhead"><h3>Pick up where you left off</h3><span class="note">${here.length} open in ${esc(year)} · ${open.length} in all years</span></div>
      ${last ? row(last, st(last), last.year !== year) : `<p class="note">${open.length ? "Start with the oldest item below." : "Nothing unfinished. Add a receipt when you have one."}</p>`}
      ${guideHtml()}</section>
    ${here.length ? `<section class="taxgroup"><h3>Next for YA ${esc(year)}</h3>${here.slice(0, 3).map(({ c, s }) => row(c, s)).join("")}</section>` : ""}`;
}

// ---------- Resume ----------
export function resumeHtml(years) {
  const all = myCases(), st = statusFn(all), rows = openCases(all, st), shown = filterOpen(rows, ui.filter, ui.fyear);
  const count = (f) => filterOpen(rows, f, ui.fyear).length, last = lastTouched(all, st);
  return `${loadingNote()}
    <section class="taxgroup tx-band"><div class="mhead"><h3>Forgotten purchases?</h3>${btn("backfill", "Check old spending →", "", "primary")}</div>
      <p class="note">Find payments in Ledger that never got a tax record, even from years ago.</p></section>
    <section class="taxgroup"><div class="mhead"><h3>Continue · ${esc(name(me()))}</h3><span class="note">${rows.length} unfinished in all years</span></div>
      ${guideHtml(!all.length)}
      ${last ? `<p class="note">Last worked on:</p>${row(last, st(last), true)}` : ""}
      <div class="tx-filters"><label>Year<select data-tcsel="fyear"><option value="">All years</option>${years.map((y) => `<option${y === ui.fyear ? " selected" : ""}>${esc(y)}</option>`).join("")}</select></label></div>
      <div class="chips" role="group" aria-label="Show">${FILTERS.map(([k, l]) => btn("filter", `${esc(l)} (${count(k)})`, `data-f="${k}" aria-pressed="${ui.filter === k}"`, "chip")).join("")}</div>
      ${shown.map(({ c, s }) => row(c, s, true)).join("") || `<p class="note tx-ok">${rows.length ? "Nothing here with this filter." : "Nothing unfinished. Well done."}</p>`}
    </section>`;
}

// ---------- Receipts (every case of the year, with search) ----------
export function receiptsHtml(year) {
  const all = myCases(), st = statusFn(all), q = ui.search.trim().toLowerCase();
  const list = all.filter((c) => c.year === year && (!q || [c.merchant, c.date, c.note, c.category, senText(c.paidSen)].join(" ").toLowerCase().includes(q)))
    .sort((a, b) => (b.date || `${b.year}-01-01`).localeCompare(a.date || `${a.year}-01-01`));
  return `${loadingNote()}<div class="actions">${btn("new", "+ Add receipt", "", "primary")}${btn("backfill", "From old spending")}</div>
    <section class="taxgroup"><h3>Receipts · YA ${esc(year)}</h3>
      <label>Find a receipt<input type="search" id="tcSearch" value="${esc(ui.search)}" placeholder="Shop, date, note or amount" autocomplete="off"></label>
      <div id="tcResults">${list.map((c) => row(c, st(c))).join("") || `<p class="note">${q ? "Nothing matches." : "No receipts for this year yet."}</p>`}</div></section>`;
}
export function searchResults(year) { const h = receiptsHtml(year); const m = h.match(/<div id="tcResults">([\s\S]*)<\/div><\/section>$/); return m ? m[1] : ""; }

// ---------- Reliefs ----------
export function reliefsHtml(year, payroll) {
  const all = myCases(), st = statusFn(all), mine = all.filter((c) => c.year === year), t = caseTotals(mine, st);
  return `${loadingNote()}<p class="note">Relief limits for YA ${esc(year)} aren't checked by the app yet. These are the amounts you recorded, not tax saved. Check LHDN's relief list for the year before filing.</p>
    <dl class="taxlines">
      <div><dt>Employee EPF in payroll</dt><dd>${payroll.epf}</dd></div>
      <div><dt>Employee SOCSO + EIS in payroll</dt><dd>${payroll.social}</dd></div>
    </dl>
    ${[...RELIEFS, UNSURE].map((r) => { const g = t.byCat[r]; if (!g) return ""; const list = mine.filter((c) => c.category === r && st(c).key !== "excluded");
      return `<details class="taxgroup tx-cat"><summary><b>${esc(r)}</b><span>${rm(g.reviewed)} reviewed of ${rm(g.proposed)}${g.open ? ` · ${g.open} to check` : ""}</span></summary>${list.map((c) => row(c, st(c))).join("")}</details>`; }).join("")
      || `<p class="note">No receipts for YA ${esc(year)} yet.</p>`}
    ${t.excluded ? `<p class="note">${rm(t.excluded)} marked not for tax (kept in Ledger).</p>` : ""}
    <div class="actions">${btn("new", "+ Add receipt", "", "primary")}</div>`;
}

// ---------- Filing ----------
export function filingHtml(year, eaDone) {
  const all = myCases(), st = statusFn(all), mine = all.filter((c) => c.year === year), t = caseTotals(mine, st);
  const reasons = {};
  for (const c of mine) { const s = st(c); if (s.open) reasons[s.label] = (reasons[s.label] ?? 0) + 1; }
  const snaps = taxSnaps().filter((s) => s.year === year).sort((a, b) => b.version - a.version);
  const legacy = mine.some((c) => c.legacy);
  return `${loadingNote()}<section class="taxgroup"><h3>Filing review · YA ${esc(year)}</h3>
      <dl class="taxlines"><div><dt>Reviewed claims</dt><dd>${rm(t.reviewed)}</dd></div><div><dt>Still to check</dt><dd>${rm(t.proposed - t.reviewed)} · ${t.open} ${t.open === 1 ? "receipt" : "receipts"}</dd></div>
        <div><dt>Not for tax</dt><dd>${rm(t.excluded)}</dd></div><div><dt>EA form</dt><dd>${eaDone ? "Entered" : "Not entered yet"}</dd></div></dl>
      ${Object.keys(reasons).length ? `<ul class="taxreview">${Object.entries(reasons).map(([l, n]) => `<li><b>${esc(l)}</b><span>${n} ${n === 1 ? "receipt" : "receipts"}</span></li>`).join("")}</ul>` : ""}
      ${legacy ? `<p class="note">Old relief records still need checking: open each once from Resume.</p>` : ""}
      <p class="note">${t.open || !eaDone ? "A snapshot now is a draft: it's marked incomplete." : "Everything known is checked. A snapshot keeps today's figures even if you change things later."} The app never files with LHDN.</p>
      <div class="actions">${btn("snapshot", t.open || !eaDone ? "Save draft snapshot" : "Save snapshot", "", t.open || !eaDone ? "mini" : "primary")}${t.open ? btn("tab", "Resolve open items", 'data-tab="resume"') : ""}</div>
    </section>
    ${papersHtml(year)}
    <section class="taxgroup"><h3>Saved versions</h3>
      ${snaps.map((s) => { const d = snapshotDiff(s, mine, st);
        const diff = d.added.length + d.removed.length + d.changed.length;
        return `<details class="tx-snap"><summary><b>v${s.version} · ${rm(s.totals.reviewed)}</b><span>${new Date(s.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}${s.complete ? "" : " · draft"}${s.filed ? ` · filed ${esc(shortDate(s.filed.date))}` : ""}${diff ? ` · ${diff} changed since` : ""}</span></summary>
          ${diff ? `<p class="note">Since this version: ${d.difference ? `${d.difference > 0 ? "+" : "−"}${rm(Math.abs(d.difference))} reviewed` : "same reviewed total"}.</p><ul class="taxreview">
            ${d.added.map((r) => `<li><b>Added</b><span>${esc(r.merchant)} · ${rm(r.claimSen)}</span></li>`).join("")}
            ${d.removed.map((r) => `<li><b>Removed</b><span>${esc(r.merchant)} · ${rm(r.claimSen)}</span></li>`).join("")}
            ${d.changed.map((r) => `<li><b>Changed</b><span>${esc(r.merchant)} · ${rm(r.before.claimSen)} → ${rm(r.claimSen)}${r.category !== r.before.category ? ` · ${esc(r.before.category)} → ${esc(r.category)}` : ""}</span></li>`).join("")}
          </ul>${s.filed ? `<p class="note">This version was filed. Check whether LHDN needs an amendment for these changes.</p>` : ""}` : `<p class="note">Nothing changed since this version.</p>`}
          <ul class="tx-snaprows">${s.rows.filter((r) => !r.excluded).map((r) => `<li>${esc(r.merchant)} · ${esc(r.category)} · ${rm(r.claimSen)}${r.reviewed ? "" : " · not reviewed"}</li>`).join("")}</ul>
          ${s.filed ? "" : ui.inline === `filed:${s.id}` ? `<form class="tx-inline" data-tcform="filed" data-id="${esc(s.id)}">
              <label>Date you filed<input type="date" name="date" required max="${ctx.today()}" value="${ctx.today()}"></label>
              <label>Acknowledgement number (optional)<input type="text" name="ref" maxlength="60" autocomplete="off"></label>
              <div class="actions"><button type="submit" class="primary">Mark filed</button>${btn("inline", "Cancel")}</div></form>`
            : `<div class="actions">${btn("inline", "Mark as filed…", `data-v="filed:${esc(s.id)}"`)}</div>`}
        </details>`; }).join("") || `<p class="note">No snapshots yet.</p>`}
    </section>`;
}

// Where the year's papers are, and whether they and the index files are in step (features/ledger/evidence/papers.js).
let paperBusy = "";
function papersHtml(year) {
  const v = papersView(year); if (!v.on) return "";
  const path = `Apps › Our Journal › ${v.folder.split("/").join(" › ")}`, n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const lines = [["Papers", n(v.files, "file", "files")], ["Index files", v.indexAt ? `Updated ${new Date(v.indexAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "Not made yet"]];
  if (v.waiting) lines.push(["Waiting on this phone", n(v.waiting, "file", "files")]);
  const off = paperBusy ? "disabled" : "";
  const act = v.problem?.wrongDrive ? btn("switchod", "Connect the other OneDrive", "", "primary") + btn("thisod", "Use this one…")
    : !v.connected ? btn("connectod", "Connect OneDrive", "", "primary") : btn("checkpapers", "Check files", off) + (v.old ? btn("oldpreview", "Preview older files", off) + btn("oldmove", "Move older files…", off) : "") + (v.moved ? btn("oldback", "Put them back…", off) : "");
  return `<section class="taxgroup"><h3>Papers in OneDrive</h3><p class="note">${esc(path)}</p>
      <dl class="taxlines">${lines.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>
      ${v.missing.length || v.changed.length ? `<ul class="taxreview">${v.missing.map((e) => `<li><b>Not found in OneDrive</b><span>${esc(e.name)}</span></li>`).join("")}${v.changed.map((e) => `<li><b>Changed since it was added</b><span>${esc(e.name)}</span></li>`).join("")}</ul>` : ""}
      ${v.problem ? `<p class="note tx-warn" role="alert">${esc(v.problem.text)}</p>` : ""}
      ${v.old ? `<p class="note">${n(v.old, "older file is", "older files are")} still in the folder used before. They work as they are. The preview shows where each would go and moves nothing.</p>` : ""}
      ${v.moved ? `<p class="note">${n(v.moved, "older file was", "older files were")} moved here. "Put them back" returns each to its old folder and name.</p>` : ""}
      ${paperBusy ? `<p class="note" role="status" id="tcPaperBusy">${esc(paperBusy)}</p>` : ""}
      <div class="actions">${act}</div></section>`;
}
async function paperWork(words, fn) {
  if (paperBusy) return;
  paperBusy = words; ctx.render();
  try { const done = await fn(); if (done) toast(done); } catch (e) { toast(e.message || "OneDrive didn't answer. Try again."); } finally { paperBusy = ""; ctx.render(); }
}
const checkFiles = () => paperWork("Checking each file in OneDrive…", async () => {
  const r = await checkPapers(), bits = [r.missing && `${r.missing} not found`, r.changed && `${r.changed} changed`, r.moved && `${r.moved} moved or renamed by hand, noted`, r.recovered && `${r.recovered} put back on ${r.recovered === 1 ? "its receipt" : "their receipts"}`,
    r.loose.length && `${r.loose.length} in the folder without a receipt`].filter(Boolean);
  return bits.length ? `Checked: ${bits.join(", ")}.` : "Every file is where it should be.";
});
const oldFiles = () => paperWork("Looking at the older files…", async () => {
  const { rows, table } = await previewOldFiles();
  saveText(`Older-tax-files-preview-${ctx.today()}.csv`, "\ufeff" + csvText(table));
  return `Preview saved: ${rows.length} ${rows.length === 1 ? "file" : "files"}. Nothing was moved.`;
});
const filesN = (k) => `${k} ${k === 1 ? "file" : "files"}`;
// Progress in place: drawing the whole page for every file would jump it about.
const paperStep = (words) => { paperBusy = words; const p = $("tcPaperBusy"); if (p) p.textContent = words; };
async function moveOld() {
  let rows;
  await paperWork("Looking at the older files…", async () => { ({ rows } = await previewOldFiles()); return ""; });
  if (!rows) return;
  const n = migrationCounts(rows), go = rows.filter((r) => r.state === "move" || r.state === "adopt"), unsorted = go.filter((r) => r.unsorted).length;
  const also = [unsorted && `${filesN(unsorted)} with no category or year yet ${unsorted === 1 ? "goes" : "go"} to a folder to sort later, and ${unsorted === 1 ? "moves" : "move"} on once you fill that in.`,
    n.keep && `${filesN(n.keep)} ${n.keep === 1 ? "stays" : "stay"} put: also on a Ledger payment, or not for tax.`, n.missing && `${filesN(n.missing)} can't be found in this OneDrive.`, n.duplicates && `${filesN(n.duplicates)} ${n.duplicates === 1 ? "is a copy" : "are copies"} of another. All are kept.`].filter(Boolean);
  if (!go.length) return toast(["Nothing to move.", ...also].join(" "));
  if (!await confirmDelete({ title: `Move ${filesN(go.length)} in OneDrive?`, body: `<p>${go.length === 1 ? "It goes" : "They go"} to Ledger › LHDN with ${go.length === 1 ? "a new name" : "new names"}. Nothing is copied or deleted, and your receipts keep their links.</p>${also.map((x) => `<p>${esc(x)}</p>`).join("")}`, yes: "Move them", note: "The Put them back button undoes it, any time." })) return;
  return paperWork(`Moving 0 of ${go.length}…`, async () => {
    const r = await moveOldFiles(go, (o) => paperStep(`Moving ${o.done} of ${go.length}…`)), left = go.length - r.done;
    return left ? `${r.done} moved. ${filesN(left)} didn't move yet. The app tries again by itself; if ${left === 1 ? "it's" : "they're"} still listed here later, tap Move older files again.` : `${filesN(r.done)} moved to Ledger › LHDN.`;
  });
}
async function putBackOld() {
  const n = papersView(ctx.year()).moved;
  if (!await confirmDelete({ title: `Put ${filesN(n)} back?`, body: "<p>Each returns to the folder and name it had before. Files added since stay in Ledger › LHDN.</p>", yes: "Put back", note: "You can move them again later." })) return;
  return paperWork(`Putting back 0 of ${n}…`, async () => {
    const r = await putBackOldFiles((o) => paperStep(`Putting back ${o.back} of ${n}…`));
    return r.failed ? `${r.back} put back. ${filesN(r.failed)} couldn't be: not found, or the old name is taken.` : `${filesN(r.back)} put back.`;
  });
}
function saveText(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" })), a = document.createElement("a");
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- one receipt ----------
function nextStep(c, s, t) {
  if (!s.open) return s.key === "excluded"
    ? { text: `Marked not for tax${c.reason ? `: ${c.reason}` : ""}. The payment stays in Ledger.`, act: btn("restore", "Restore for review", "", "primary") }
    : { text: "Marked claimable. You can change this decision at any time.", act: btn("reopen", "Review again") };
  const k = s.reasons[0].key;
  if (["paymentGone", "paymentChanged", "unmatched", "linkedTwice", "overPayment"].includes(k)) {
    const text = k === "unmatched" ? "Which Ledger payment was this? Link it if it's already there; only create spending if it's really missing."
      : k === "paymentChanged" ? "The linked payment's amount changed in Ledger. Check it's still the right one, or link another."
        : k === "paymentGone" ? "The linked payment is no longer in Ledger (deleted or replaced by a statement). Link the right one."
          : k === "overPayment" ? "Split parts of this receipt claim more than the payment. Lower one of them."
            : "Another receipt is linked to the same payment. Open Receipts to check which one is the duplicate.";
    return { text, act: k === "overPayment" ? btn("edit", "Change the claim", "", "primary") : btn("match", k === "unmatched" ? "Choose the payment" : "Link another payment", "", "primary") };
  }
  if (k === "noFile" && waitingFor(keyOf(c)).length) return { text: waitingFor(keyOf(c)).find((w) => w.error)?.error || "The file is kept on this phone and goes to OneDrive once it's connected.", act: connected() ? btn("sendscans", "Try again", "", "primary") : btn("connectod", "Connect OneDrive", "", "primary") };
  if (k === "noFile" && papersOn() && t?.docs?.length) return { text: "The payment in Ledger already has its receipt. Use the same file here; it isn't copied or moved.", act: (connected() ? btn("usepaid", "Use the payment's receipt", "", "primary") : btn("connectod", "Connect OneDrive", "", "primary")) + btn("files", "Attach another file") };
  if (k === "noFile" || k === "needs") return { text: `${s.reasons[0].label}. Add it now, or note that you keep the paper copy.`, act: (c.legacy ? (docsOn() ? btn("files", "Attach file", "", "primary") : "") : (docsOn() ? btn("files", "Attach file", "", "primary") : "")) + (c.legacy ? "" : btn("paper", c.need ? `I have the ${esc(c.need.toLowerCase())} on paper` : "I keep the paper copy")) };
  if (k === "noCategory") return { text: "Which relief is this for? Until you pick one, its files wait in Pending Review.", act: btn("edit", "Pick the category", "", "primary") };
  if (k === "noClaim" || k === "overClaim") return { text: s.reasons[0].label + ".", act: btn("edit", "Change the claim", "", "primary") };
  return { text: c.legacy ? "This came from the old relief checklist. Check the amount and category, then confirm." : "Check the amount, category and proof, then confirm.", act: btn("review", "Confirm claimable", "", "primary") };
}

// A file OneDrive no longer has, or that isn't what was added: said on the receipt it belongs to.
function lostNote(c) {
  const bad = (c.docs ?? []).map((d) => evidenceOf(d.id)).filter((e) => e?.check === "missing" || e?.check === "changed");
  return bad.map((e) => `<span class="tx-held tx-warn" role="status">${esc(e.name)} ${e.check === "missing" ? "isn't in OneDrive any more. Look in its Recycle bin, or attach it again." : "was changed in OneDrive since you added it. Open it and check."}</span>`).join("");
}

function caseHtml(c) {
  const st = statusFn(), s = st(c), t = c.payment ? txnsAll().find((x) => x.id === c.payment) : null, n = nextStep(c, s, t);
  const acct = t ? ctx.accounts().find((a) => a.id === t.account)?.name : "";
  return `<div class="tx-back">${btn("back", `← ${esc(ui.backLabel || "Back")}`, "", "mini")}<span class="c-status">${esc(s.waiting ? `Waiting until ${shortDate(s.waiting)}` : s.label)}</span></div>
    <section class="taxgroup tx-case"><h3 id="tcTitle" tabindex="-1">${esc(c.merchant)}</h3>
      <p class="note">${when(c)} · YA ${esc(c.year)} · ${esc(c.category)}</p>
      <strong class="tx-big">${rm(proposedSen(c) ?? 0)}</strong>
      <p class="note">to claim, from ${rm(c.paidSen ?? 0)} paid${c.refundSen ? `, ${rm(c.refundSen)} refunded` : ""}</p>
      <div class="tx-next" role="status"><b>Next step</b><p>${esc(n.text)}</p><div class="actions">${n.act}
        ${s.key !== "excluded" ? btn("inline", "Not claimable", 'data-v="exclude"') : ""}
        ${t ? btn("collections", "Edit collections") : ""}</div></div>
      ${s.reasons.length > 1 ? `<p class="note">Also: ${s.reasons.slice(1).map((r) => esc(r.label)).join(" · ")}</p>` : ""}
      ${c.note ? `<p class="tx-note"><b>Your note:</b> ${esc(c.note)}</p>` : ""}
      ${ui.msg ? `<p class="msg" role="alert">${esc(ui.msg)}</p>` : ""}
      ${inlineHtml(c)}
      <div class="actions tx-more">${btn("edit", "Edit details")}${s.key !== "excluded" ? btn("match", c.payment ? "Change payment" : "Link payment") : ""}
        ${!c.legacy && s.key !== "excluded" ? btn("inline", "Split part off", 'data-v="split"') : ""}
        ${s.key !== "excluded" && c.disposition !== "evidenceOnly" ? btn("inline", "Evidence only", 'data-v="evidence"') : ""}
        ${s.open ? btn("inline", c.nextReviewAt ? "Change reminder" : "Remind me later", 'data-v="snooze"') : ""}
        ${btn("inline", c.note ? "Change note" : "Add note", 'data-v="note"')}</div>
    </section>
    <section class="taxgroup"><h3>What's already saved</h3><dl class="taxlines">
      <div><dt>Ledger payment</dt><dd>${c.disposition === "evidenceOnly" ? `Evidence only${c.reason ? ` · ${esc(c.reason)}` : ""}` : t ? `${esc(t.merchant || t.raw || "")} · ${shortDate(t.date)} · ${rm(Math.abs(t.amountSen))}${acct ? ` · ${esc(acct)}` : ""}` : c.payment ? (known(c) ? "Not found in Ledger" : "Loading…") : "Not chosen"}</dd></div>
      <div><dt>Files</dt><dd>${c.docs?.length ? `${c.docs.length} in OneDrive` : c.paper ? "Paper copy at home" : waitingFor(keyOf(c)).length ? "" : "None yet"} ${docsOn() ? btn("files", c.docs?.length ? "Open files" : "Attach file") : ""}${!c.legacy && scannerOnPhone() ? scanButton("tax", "Scan with Next Move", { caseId: c.id }) : ""}
        ${waitingFor(keyOf(c)).length ? `<span class="tx-held" role="status">${waitingFor(keyOf(c)).length === 1 ? "1 file" : `${waitingFor(keyOf(c)).length} files`} kept on this phone, waiting for OneDrive. ${esc(waitingFor(keyOf(c)).find((w) => w.error)?.error ?? "")} ${connected() ? btn("sendscans", "Try again") : btn("connectod", "Connect OneDrive")}</span>` : ""}${lostNote(c)}</dd></div>
      ${c.need ? `<div><dt>Still needed</dt><dd>${esc(c.need)}</dd></div>` : ""}
      ${c.legacyChecked ? `<div><dt>Old checklist</dt><dd>It was ticked as reviewed there</dd></div>` : ""}
      ${c.payment ? `<div><dt>Effect on spending</dt><dd>None: the payment is counted once, in Ledger</dd></div>` : ""}
    </dl></section>
    ${c.history?.length ? `<details class="taxgroup"><summary><b>Change history</b> (${c.history.length})</summary><ul class="tx-hist">${c.history.map((h) => `<li>${esc(h.what)}<small>${new Date(h.at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</small></li>`).join("")}</ul></details>` : ""}`;
}

function inlineHtml(c) {
  const v = ui.inline;
  if (!v) return "";
  const cancel = btn("inline", "Cancel");
  if (v === "evidence" || v === "exclude") return `<form class="tx-inline" data-tcform="${v}"><label>${v === "evidence" ? "Why is there no single payment? (for example: annual statement)" : "Why is this not claimable?"}<input type="text" name="reason" required maxlength="140" value="${esc(v === "exclude" ? "Not eligible for relief" : "Annual statement")}"></label>
    <p class="note">${v === "evidence" ? "The receipt stays as proof only. Spending isn't changed." : "This receipt will contribute RM0 to claims. The payment, files and collections stay saved. You can restore the claim later."}</p>
    <div class="actions"><button type="submit" class="primary">${v === "evidence" ? "Keep as evidence only" : "Confirm not claimable"}</button>${cancel}</div></form>`;
  if (v === "snooze") return `<form class="tx-inline" data-tcform="snooze"><label>Remind me from<input type="date" name="date" min="${ctx.today()}" value="${esc(c.nextReviewAt || "")}"></label>
    <p class="note">It stays in Resume under Waiting. No notification is sent.</p><div class="actions"><button type="submit" class="primary">Save</button>${c.nextReviewAt ? btn("unsnooze", "Remove reminder") : ""}${cancel}</div></form>`;
  if (v === "note") return `<form class="tx-inline" data-tcform="note"><label>Note to yourself<textarea name="note" maxlength="500" rows="3">${esc(c.note || "")}</textarea></label>
    <div class="actions"><button type="submit" class="primary">Save note</button>${cancel}</div></form>`;
  if (v === "split") return `<form class="tx-inline" data-tcform="split"><p class="note">Move part of the claim into another category (for example a book and a pair of shoes on one receipt). The payment still counts once.</p>
    <label>Part to move (RM)<input type="text" name="part" inputmode="decimal" autocomplete="off" required></label>
    <label>Its category<select name="category">${RELIEFS.filter((r) => r !== c.category).map((r) => `<option>${esc(r)}</option>`).join("")}</select></label>
    <div class="actions"><button type="submit" class="primary">Split</button>${cancel}</div></form>`;
  return "";
}

function formHtml() {
  const d = ui.draft, years = ctx.years();
  return `<div class="tx-back">${btn("back", "← Cancel", "", "mini")}</div>
    <form id="tcForm" class="taxgroup" data-dirty-watch${d.yearByHand || d.otherYear ? " data-year-by-hand" : ""}>
      <h3 id="tcTitle" tabindex="-1">${d.id ? "Edit receipt" : "Add receipt"}</h3>
      ${d.scan ? `<p class="note tx-scan">${ico("camera")} The scanned picture is added to this receipt when you save${papersOn() ? ", and saved to your OneDrive" : ""}. Cancel and it waits on this phone for later.</p>` : ""}
      ${d.fromTxn ? `<p class="note">From the Ledger payment of ${rm(d.fromTxn.amountSen)} on ${shortDate(d.fromTxn.date)}. Spending won't change.</p>` : ""}
      <label>Shop or issuer<input type="text" name="merchant" required maxlength="100" value="${esc(d.merchant || "")}" autocomplete="off"></label>
      <div class="tx-two"><label>Year of assessment<select name="year">${years.map((y) => `<option${y === d.year ? " selected" : ""}>${esc(y)}</option>`).join("")}</select></label>
        <label>Purchase date<input type="date" name="date" value="${esc(d.date || "")}"${d.yearOnly ? " disabled" : ""}></label></div>
      ${d.date && !d.yearOnly && d.date.slice(0, 4) !== d.year ? `<label class="taxcheck"><input type="checkbox" name="otherYear"${d.otherYear ? " checked" : ""}> Bought in ${esc(d.date.slice(0, 4))}, but it belongs to YA ${esc(d.year)}</label>` : ""}
      <label class="taxcheck"><input type="checkbox" name="yearOnly"${d.yearOnly ? " checked" : ""}> Only the year is known</label>
      <div class="tx-two"><label>Paid (RM)<input type="text" name="paid" inputmode="decimal" autocomplete="off" required value="${esc(d.paid ?? "")}"${d.fromTxn ? " readonly" : ""}></label>
        <label>To claim (RM)<input type="text" name="claim" inputmode="decimal" autocomplete="off" value="${esc(d.claim ?? "")}" placeholder="Same as paid"></label></div>
      <details${d.refund ? " open" : ""}><summary>Refund</summary><label>Refunded (RM)<input type="text" name="refund" inputmode="decimal" autocomplete="off" value="${esc(d.refund ?? "")}"></label></details>
      <div class="tx-two"><label>Relief category<select name="category">${[UNSURE, ...RELIEFS].map((r) => `<option${r === d.category ? " selected" : ""}>${esc(r)}</option>`).join("")}</select></label>
        <label>Still needed<select name="need">${NEEDS.map((x) => `<option value="${esc(x)}"${x === (d.need || "") ? " selected" : ""}>${x ? esc(x) : "Nothing"}</option>`).join("")}</select></label></div>
      <label>Note to yourself<textarea name="note" maxlength="500" rows="2">${esc(d.note || "")}</textarea></label>
      <p class="note">${d.id ? "Changing an amount, the category or the year means checking it again. The Ledger payment is never changed here." : d.fromTxn ? "Saving links this payment. Spending stays the same." : "Saving adds no spending. Link or create the payment next."}</p>
      ${ui.stale ? `<p class="msg" role="alert">This receipt was changed on another phone. Your typing is kept. ${btn("reload", "Start again from the saved one")}</p>` : ""}
      <p class="msg" id="tcMsg" role="alert">${esc(ui.msg)}</p>
      <div class="actions"><button type="submit" class="primary">Save</button>${btn("back", "Cancel")}</div>
    </form>`;
}

function matchHtml(c) {
  const cands = matchCandidates(c, txnsAll(), myCases(), { search: ui.search });
  const loaded = ctx.historyLoaded();
  return `<div class="tx-back">${btn("case", "← Back to the receipt", "", "mini")}</div>
    <section class="taxgroup"><h3 id="tcTitle" tabindex="-1">Choose the payment</h3>
      <p class="note">${esc(c.merchant)} · ${when(c)} · ${rm(c.paidSen ?? 0)} paid. Linking never changes spending.</p>
      <label>Search older payments<input type="search" id="tcMatchQ" value="${esc(ui.search)}" placeholder="Shop name or amount, like 95.00" autocomplete="off"></label>
      ${loaded ? "" : `<p class="note">Only the last year or so of spending is loaded. ${btn("loadall", "Load older spending")}</p>`}
      ${cands.map(({ txn: t, why }) => `<button type="button" class="tx-row" data-tc="link" data-txn="${esc(t.id)}">
        <span class="tx-main"><b>${esc(t.merchant || t.raw || "")}</b><small>${shortDate(t.date)} · ${esc(cat(t.cat))} · ${esc(ctx.accounts().find((a) => a.id === t.account)?.name ?? "")}${why.length ? ` · ${why.map(esc).join(", ")}` : ""}</small></span>
        <span class="tx-amt">${rm(t.amountSen)}<small>Link · +RM0.00</small></span></button>`).join("") || `<p class="note">No likely payments. Search by name or amount, or create it if it's really missing.</p>`}
      <div class="actions">${c.payment ? "" : btn("create", "It's not in Ledger: create the expense…")}${btn("inline", "Evidence only (no single payment)", 'data-v="evidence"')}</div>
      ${ui.inline === "evidence" ? inlineHtml(c) : ""}
    </section>`;
}

function createHtml(c) {
  const accts = ctx.payable(), d = ui.draft ?? {};
  const near = txnsAll().filter((t) => t.type === "purchase" && t.amountSen === c.paidSen && c.date && Math.abs(Date.parse(t.date) - Date.parse(c.date)) <= 3 * 864e5
    && !myCases().some((x) => x.payment === t.id));
  const r = categorise(c.merchant, ctx.aliases());
  const lcat = d.cat || (r.rule && r.cat !== "payment" ? r.cat : Object.entries(CAT_RELIEF).find(([, v]) => v === c.category)?.[0] || "other");
  return `<div class="tx-back">${btn("match", "← Back", "", "mini")}</div>
    <form id="tcCreate" class="taxgroup"><h3 id="tcTitle" tabindex="-1">Create one expense?</h3>
      <p>${esc(c.merchant)} · ${rm(c.paidSen ?? 0)}</p>
      ${near.length ? `<div class="tx-warnbox" role="alert"><b>Is it one of these?</b> ${near.map((t) => `${esc(t.merchant || t.raw)} · ${shortDate(t.date)} · ${rm(t.amountSen)} ${btn("link", "Link this one", `data-txn="${esc(t.id)}"`)}`).join("<br>")}
        <label class="taxcheck"><input type="checkbox" name="different" required> It's a different purchase</label></div>` : ""}
      ${accts.length ? `<label>Paid with<select name="account">${accts.map((a) => `<option value="${esc(a.id)}"${a.id === d.account ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>` : `<p class="note tx-warn">Add a card or wallet in Ledger first.</p>`}
      <label>Date paid<input type="date" name="date" required max="${ctx.today()}" value="${esc(d.date || c.date || "")}"></label>
      <label>Ledger category<select name="cat">${SYSTEM_CATEGORIES.filter((x) => x.id !== "payment").map((x) => `<option value="${x.id}"${x.id === lcat ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
      <p class="note">Ledger gets one purchase of ${rm(c.paidSen ?? 0)}, spent by you. Tapping twice still saves one.</p>
      <p class="msg" id="tcMsg" role="alert">${esc(ui.msg)}</p>
      <div class="actions"><button type="submit" class="primary"${accts.length ? "" : " disabled"}>Confirm expense</button>${btn("match", "Cancel")}</div>
    </form>`;
}

function backfillHtml() {
  const years = ctx.years(), year = ui.byear || ctx.year();
  const all = myCases(), r = backfill(txnsAll(), all, { owner: me(), year, all: ui.all });
  const loaded = ctx.historyLoaded() || `${year}-01-01` >= ctx.loadedFrom();
  return `<div class="tx-back">${btn("back", `← ${esc(ui.backLabel || "Back")}`, "", "mini")}</div>
    <section class="taxgroup"><h3 id="tcTitle" tabindex="-1">Check old spending</h3>
      <p class="note">Your Ledger purchases with no tax record yet${ui.all ? "" : ", in medical, insurance, shopping and internet categories"}. Adding one links it: spending stays the same. Cash you never logged can't be found here; add it with Add receipt.</p>
      <div class="tx-filters"><label>Year<select data-tcsel="byear">${years.map((y) => `<option${y === year ? " selected" : ""}>${esc(y)}</option>`).join("")}</select></label>
        <label class="taxcheck"><input type="checkbox" data-tcsel="all"${ui.all ? " checked" : ""}> Show all spending</label></div>
      ${loaded ? `<ol class="tx-months" aria-label="Months of ${esc(year)}">${r.months.map((m) => `<li title="${m.month}"><span>${new Date(`${m.month}-01`).toLocaleDateString("en-GB", { month: "short" })}</span><b>${m.spend ? (m.open ? m.open : "✓") : "–"}</b></li>`).join("")}</ol>
        <p class="note">Each month: purchases still to look at, ✓ all looked at, – none in those categories.</p>`
        : `<p class="note">${year} isn't loaded yet. ${btn("loadall", "Load older spending", "", "primary")}</p>`}
      ${loaded ? r.items.map(({ txn: t, excluded }) => `<div class="tx-row tx-bf">
        <span class="tx-main"><b>${esc(t.merchant || t.raw || "")}</b><small>${shortDate(t.date)} · ${esc(cat(t.cat))} · ${rm(t.amountSen)}${excluded ? " · not for tax" : ""}</small></span>
        <span class="actions">${excluded ? btn("restorebf", "Count it again", `data-id="${esc(excluded.id)}"`) : `${btn("addbf", "Add to tax", `data-txn="${esc(t.id)}"`, "primary")}${btn("skipbf", "Not for tax", `data-txn="${esc(t.id)}"`)}`}</span></div>`).join("")
        || `<p class="note tx-ok">Nothing left to look at in ${esc(year)}.</p>` : ""}
    </section>`;
}

/** The current sub-view's HTML, or "" when none (taxui draws its tab). */
export function subHtml() {
  if (!ui.sub) return "";
  if (ui.sub === "form") return formHtml();
  if (ui.sub === "backfill") return backfillHtml();
  const c = caseById(ui.id);
  if (!c && ui.waitId === ui.id) return `<div class="tx-back">${btn("back", "← Back", "", "mini")}</div><p class="note" role="status">Saving the receipt…</p>`;
  if (!c) { ui.sub = null; return ""; }
  if (ui.sub === "match") return matchHtml(c);
  if (ui.sub === "create") return createHtml(c);
  return caseHtml(c);
}

// ---------- actions ----------
function go(sub, id = ui.id) {
  if (!ui.sub && !ui.back) { ui.back = ctx.tab(); ui.scroll = scrollY; ui.backLabel = { overview: "Overview", resume: "Resume", receipts: "Receipts", reliefs: "Reliefs", filing: "Filing" }[ctx.tab()] || "Back"; }
  ui.sub = sub; ui.id = id; ui.msg = ""; ui.inline = ""; ui.stale = null;
  if (sub !== "match") ui.search = sub === "form" ? ui.search : ui.search;
  ctx.render(); top();
}
// The page's own top (under the journal header), with focus on the new view's title for screen readers.
function top() { $("ledgerTax")?.scrollIntoView({ block: "start" }); $("tcTitle")?.focus({ preventScroll: true }); }
function leave() {
  const y = ui.scroll;
  ui.sub = null; ui.id = null; ui.draft = null; ui.msg = ""; ui.inline = ""; ui.stale = null; ui.back = null;
  ctx.render(); requestAnimationFrame(() => scrollTo({ top: y }));
}
const say = (m) => { ui.msg = m; ctx.render(); };

export function openNew(pre = {}) {
  ui.draft = { year: ctx.year(), category: UNSURE, need: "", date: "", ...pre };
  go("form", null);
}
/** From a Ledger purchase (the Spending list): its case if there is one, else a new receipt prefilled from it. */
export function openForTxn(t) {
  const c = myCases().find((x) => x.payment === t.id);
  if (c) return go("case", c.id);
  openNew({ fromTxn: t, merchant: t.merchant || t.raw || "", date: t.date, year: t.date.slice(0, 4), paid: (t.amountSen / 100).toFixed(2), category: CAT_RELIEF[t.cat] || UNSURE });
}

export async function caseAction(b) {
  const a = b.dataset.tc, c = ui.id ? caseById(ui.id) : null;
  if (a === "retry") return retryTaxCases();
  if (a === "open") return go("case", b.dataset.id);
  if (a === "new") return openNew();
  if (a === "backfill") { ui.byear = ctx.year(); return go("backfill", null); }
  if (a === "back") return leave();
  if (a === "case") return go("case");
  if (a === "filter") { ui.filter = b.dataset.f; return ctx.render(); }
  if (a === "inline") { ui.inline = b.dataset.v || ""; ui.msg = ""; ctx.render(); $("tcTitle") && document.querySelector(".tx-inline input, .tx-inline textarea")?.focus(); return; }
  if (a === "loadall") { b.disabled = true; b.textContent = "Loading…"; await ctx.loadTxns(); return ctx.render(); }
  if (a === "snapshot") { b.disabled = true; return snapshot(); }
  if (a === "checkpapers") return checkFiles();
  if (a === "oldpreview") return oldFiles();
  if (a === "oldmove") return moveOld();
  if (a === "oldback") return putBackOld();
  if (a === "switchod") return connect(location.hash, { choose: true });
  if (a === "thisod") return useThisOneDrive().catch((e) => toast(e.message || "Couldn't save that. Try again."));
  if (a === "reload") { const s = ui.stale; ui.stale = null; if (s) ui.draft = draftOf(s); return ctx.render(); }
  if (a === "addbf" || a === "skipbf") return fromPayment(b.dataset.txn, a === "skipbf", b);
  if (a === "restorebf") { const x = caseById(b.dataset.id); if (x) await apply(x, { disposition: "linked", reason: "" }, "Counted for tax again", "Counted for tax again."); return; }
  if (a === "sendscans") return sendWaiting();
  if (a === "connectod") return connect(location.hash);
  if (!c) return;
  if (a === "collections") return editCollections(c.payment);
  if (a === "usepaid") return usePaid(c, b);
  if (a === "edit") { ui.draft = draftOf(c); return go("form"); }
  if (a === "match") { ui.search = ""; return go("match"); }
  if (a === "create") { ui.draft = null; return go("create"); }
  if (a === "files") return c.legacy ? openDocs(ctx.taxDocEntry(record(c))) : openDocs(docEntry(c));
  if (a === "link") { const t = txnsAll().find((x) => x.id === b.dataset.txn); if (t) await doLink(c, t); return; }
  if (a === "paper") return apply(c, { paper: true }, "Proof kept on paper", "Noted: you keep the paper copy.");
  if (a === "review") return apply(c, { reviewed: true, reviewedRev: c.rev ?? 0 }, "Review confirmed", `Reviewed · ${c.merchant}`, true);
  if (a === "reopen") return apply(c, { reviewed: false }, "Review reopened", "Reopened for checking.");
  if (a === "restore") return apply(c, { disposition: c.payment ? "linked" : "pending", reason: "" }, "Counted for tax again", "Counted for tax again.");
  if (a === "unsnooze") return apply(c, { nextReviewAt: "" }, "Reminder removed", "Reminder removed.");
}

export async function caseSubmit(form) {
  const c = ui.id ? caseById(ui.id) : null;
  if (form.id === "tcForm") return saveForm(form);
  if (form.id === "tcCreate") return doCreate(form, c);
  const kind = form.dataset.tcform, v = new FormData(form);
  if (kind === "filed") {
    const s = taxSnaps().find((x) => x.id === form.dataset.id); if (!s) return;
    try { await ctx.commit(() => markFiled(s, { date: String(v.get("date")), ref: String(v.get("ref") || "").trim(), at: Date.now() }), `Marked v${s.version} as filed.`); ui.inline = ""; ctx.render(); }
    catch (_) { toast("Couldn't save that. Try again."); }
    return;
  }
  if (!c) return;
  if (kind === "evidence") return apply(c, { disposition: "evidenceOnly", payment: null, paymentSen: null, reason: String(v.get("reason")).trim() }, null, "Kept as evidence only. Spending unchanged.");
  if (kind === "exclude") return apply(c, { disposition: "excluded", reason: String(v.get("reason")).trim() }, null, "Marked not for tax. Ledger is unchanged.");
  if (kind === "snooze") return apply(c, { nextReviewAt: String(v.get("date") || "") }, v.get("date") ? `Remind from ${v.get("date")}` : "Reminder removed", v.get("date") ? "It'll wait in Resume until then." : "Reminder removed.");
  if (kind === "note") return apply(c, { note: String(v.get("note")).trim().slice(0, 500) }, null, "Note saved.");
  if (kind === "split") {
    const part = readSen(v.get("part"));
    const s = splitCase(c, Number.isNaN(part) ? -1 : part ?? -1, String(v.get("category")));
    if (s.error) return say(s.error);
    try { const r = await saveSplit(c, s.keep, s.part, `Split RM${senText(part)} into ${s.part.category}`); if (r.stale || r.gone) return say("It changed on another phone. Look again and retry."); ui.inline = ""; toast(`Split: RM${senText(part)} is now its own receipt in ${s.part.category}.`); ctx.render(); }
    catch (_) { say("Couldn't save the split. Check your connection and try again."); }
  }
}

const draftOf = (c) => ({ id: c.id, legacy: c.legacy, merchant: c.merchant, year: c.year, date: c.date, yearOnly: !c.date, otherYear: !!c.date && c.date.slice(0, 4) !== c.year, paid: senText(c.paidSen), refund: c.refundSen ? senText(c.refundSen) : "",
  claim: senText(c.claimSen), category: c.category, need: c.need || "", note: c.note || "", rev: c.rev ?? 0, fromTxn: null });
async function usePaid(c, b) {
  const t = txnsAll().find((x) => x.id === c.payment); if (!t?.docs?.length) return;
  b.disabled = true;
  try { for (const d of t.docs) await useExisting(keyOf(c), d); toast("The payment's receipt is on this record too. Nothing was copied."); ctx.render(); }
  catch (e) { b.disabled = false; say(e.message || "Couldn't do that. Try again."); }
}
function docEntry(c) {
  return { coll: "taxCases", id: c.id, kind: "relief", claim: { key: `taxCases/${c.id}`, owner: c.owner, year: c.year, need: c.need }, date: c.date || `${c.year}-01-01`, what: c.merchant, person: name(c.owner), docs: c.docs,
    title: `YA ${c.year} · ${c.merchant}`, canEdit: c.owner === me() };
}
// ---------- scans from Next Move (shell/scanin.js, through app.js) ----------
/** The receipts a scan may be added to: your own, not the old checklist's, newest touched first. */
export function scanCases() {
  return myCases().filter((c) => !c.legacy && c.disposition !== "excluded").sort((a, b) => (b.touched || b.updated || 0) - (a.touched || a.updated || 0))
    .slice(0, 40).map((c) => ({ id: c.id, label: `${c.merchant} · ${c.date ? shortDate(c.date) : c.year} · ${rm(c.claimSen ?? 0)}` }));
}
/** A scan for a tax receipt. caseId: add it to that receipt (true once it's kept on this phone). No caseId: the new
 *  receipt form opens with it ("form"); settle() is called once that receipt is saved, so a cancelled form leaves the
 *  scan in the inbox for later. */
export async function scanToTax(blob, { caseId = null, settle = async () => {} } = {}) {
  if (caseId) {
    const c = caseById(caseId); if (!c || c.legacy) return false;
    const ok = await keepScan(c, blob);
    if (ok) ctx.show(() => go("case", c.id));
    return ok;
  }
  ctx.show(() => { openNew({ scan: blob, settle }); });
  return "form";
}
// after: the new receipt's own save, when it was only just made (its upload waits for it).
async function keepScan(c, blob, after = null) {
  if (!papersOn()) { toast("In the demo the scanned picture isn't kept anywhere."); return true; }
  const ok = (await addPapers({ key: `taxCases/${c.id}`, owner: c.owner, year: c.year, need: c.need }, [blob], { after })).kept > 0;
  if (!ok) { toast("The scan couldn't be kept on this phone. It's still in the scan list; try again.", { kind: "error" }); return false; }
  return true;
}

export function findCaseEntry(id) { const c = taxCases().find((x) => x.id === id); return c ? docEntry(c) : null; }

// A new case's save: the page moves on at once; if the journal refuses it later, say so (the case then disappears).
// Offline it waits on this phone and syncs, as every journal does.
function settled(saved, ok) {
  saved.catch((e) => { console.error("Income Tax save failed", e); toast("That receipt couldn't be saved. Check your connection and add it again.", { kind: "error" }); });
  toast(navigator.onLine ? ok : `${ok} It'll sync when you're back online.`);
  return Promise.resolve();
}

// One change to a case through its revision check, with a toast; a legacy row becomes a case on its first change.
async function apply(c, patch, what, ok, back = false) {
  try {
    const r = c.legacy ? await overlayLegacy(c, patch, what) : await changeCase(c.id, c.rev ?? 0, patch, what);
    if (r.gone) { toast("That receipt is no longer there."); return leave(); }
    if (r.stale) return say("It was just changed on another phone. Here's the latest; try again.");
    if (c.legacy && r.id) ui.id = r.id;
    ui.inline = ""; ui.msg = "";
    toast(ok);
    if (back) return leave();
    ctx.render();
  } catch (e) { say(e?.code === "unavailable" || !navigator.onLine ? "You're offline. Nothing was changed; try again when you're back online." : "Couldn't save that. Try again."); }
}

async function saveForm(form) {
  const v = Object.fromEntries(new FormData(form)); v.yearOnly = form.elements.yearOnly.checked; v.otherYear = !!form.elements.otherYear?.checked;
  ui.draft = { ...ui.draft, ...v, yearOnly: v.yearOnly };
  const { body, error, field } = readCase(v);
  if (error) { ui.msg = error; ctx.render(); $("tcForm")?.elements[field]?.focus(); return; }
  const btnSave = form.querySelector('button[type="submit"]'); btnSave.disabled = true;
  try {
    const d = ui.draft;
    if (!d.id) {
      const extra = d.fromTxn ? { id: caseIdFor(d.fromTxn.id), disposition: "linked", payment: d.fromTxn.id, paymentSen: d.fromTxn.amountSen } : {};
      const { id, saved } = createCase({ ...body, ...extra }, d.fromTxn ? "Added from a Ledger payment · spending unchanged" : d.scan ? "Added from a scan" : "Added");
      await settled(saved, `Saved ${body.merchant}. Link or create its payment next.`);
      if (d.scan) keepScan({ id, owner: me(), year: body.year, date: body.date, merchant: body.merchant }, d.scan, saved).then((ok) => ok && d.settle?.());
      ui.draft = null; ui.sub = "case"; ui.id = id; ui.waitId = id; ui.msg = ""; ctx.render(); top();
      return;
    }
    const c = caseById(d.id); if (!c) { ui.msg = "That receipt is no longer there."; return ctx.render(); }
    const r = c.legacy ? await overlayLegacy(c, body) : await changeCase(c.id, d.rev, body);
    if (r.gone) { ui.msg = "That receipt was deleted on another phone."; return ctx.render(); }
    if (r.stale) { ui.stale = r.saved; ui.draft = { ...ui.draft, rev: r.saved.rev ?? 0 }; return ctx.render(); }
    toast(r.material === false ? "Saved." : "Saved. Check it again when you're ready.");
    if (c.legacy && r.id) ui.id = r.id;
    ui.draft = null; ui.sub = "case"; ui.msg = ""; ctx.render(); $("tcTitle")?.focus();
  } catch (_) { ui.msg = navigator.onLine ? "Couldn't save. Your typing is kept; try again." : "You're offline. Your typing is kept; save again when you're back online."; ctx.render(); }
}

async function doLink(c, t) {
  if (c.legacy) {
    const r = await overlayLegacy(c, { disposition: "linked", payment: t.id, paymentSen: t.amountSen }, "Linked to a Ledger payment · spending unchanged");
    if (r.id) ui.id = r.id;
  } else {
    const r = await linkPayment(c, t);
    if (r.stale) return say("It changed on another phone. Look again and retry.");
    if (r.gone) return leave();
  }
  toast(`Linked to ${rm(t.amountSen)} on ${shortDate(t.date)}. Spending unchanged.`);
  ui.sub = "case"; ui.inline = ""; ctx.render(); $("tcTitle")?.focus();
}

let creating = false;
async function doCreate(form, c) {
  if (!c || creating) return;
  if (c.legacy) return say("Open Edit details and save once first, then create the expense.");
  const v = new FormData(form), a = ctx.payable().find((x) => x.id === v.get("account"));
  const date = String(v.get("date") || "");
  ui.draft = { account: v.get("account"), date, cat: v.get("cat") };
  if (!a) return say("Pick what it was paid with.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return say("Enter the date it was paid.");
  creating = true; form.querySelector('button[type="submit"]').disabled = true;
  try {
    const t = ctx.buildTxn({ account: a, date, amountSen: c.paidSen, merchant: c.merchant, cat: String(v.get("cat")), caseId: c.id });
    const r = await createExpense(c, a, t);
    if (r.stale || r.already) { ui.msg = r.already ? "This receipt already has a payment. Nothing was added." : "It changed on another phone. Look again; nothing was added."; ui.sub = "case"; return ctx.render(); }
    if (r.gone) return leave();
    toast(r.created ? `Added one expense of ${rm(c.paidSen)} to Ledger and linked it.` : "It was already in Ledger, so it's linked. Nothing was added twice.");
    ui.draft = null; ui.sub = "case"; ui.msg = ""; ctx.render(); $("tcTitle")?.focus();
  } catch (_) {
    ui.msg = "We couldn't confirm the save. Don't add it again: open this receipt in a moment, and if it's still not linked, tap Confirm once more (it can only ever add one).";
    ctx.render();
  } finally { creating = false; }
}

async function fromPayment(txnId, skip, b) {
  const t = txnsAll().find((x) => x.id === txnId); if (!t) return;
  b.disabled = true;
  const body = { merchant: t.merchant || t.raw || "Purchase", year: t.date.slice(0, 4), date: t.date, datePrecision: "day", paidSen: t.amountSen, refundSen: 0, claimSen: t.amountSen,
    category: CAT_RELIEF[t.cat] || UNSURE, need: "", note: "", id: caseIdFor(t.id), payment: t.id, paymentSen: t.amountSen,
    disposition: skip ? "excluded" : "linked", reason: skip ? "Personal purchase" : "" };
  try {
    const { id, saved } = createCase(body, skip ? "Marked not for tax from Check old spending" : "Added from Check old spending · spending unchanged");
    await settled(saved, skip ? `${body.merchant} marked not for tax.` : `Added ${body.merchant}. Spending unchanged.`);
    if (!skip) { ui.waitId = id; ui.back = null; ui.sub = null; go("case", id); }
    else ctx.render();
  } catch (_) { b.disabled = false; }
}

async function snapshot() {
  const files = await prepareFiling(); // the index files first, so they match what's being kept
  const year = ctx.year(), all = myCases(), st = statusFn(all);
  const snap = snapshotOf(all, st, { owner: me(), year, version: nextVersion(taxSnaps(), me(), year), at: Date.now(), ea: ctx.eaDone() });
  if (!snap.complete && !await confirmDelete({ title: "Save a draft snapshot?", body: `<p>${snap.totals.open} ${snap.totals.open === 1 ? "receipt is" : "receipts are"} not checked${snap.ea ? "" : " and the EA form isn't entered"}. The snapshot will be marked incomplete.</p>`, yes: "Save draft", note: "You can save a full one later." })) return ctx.render();
  try {
    const r = await saveSnapshot(snap);
    toast(r?.taken ? "A snapshot with that number was just saved on another phone. Try again." : `Saved snapshot v${snap.version}. Later changes won't alter it.${files.ok ? "" : ` ${files.why}`}`);
    ctx.render();
  } catch (_) { toast("Couldn't save the snapshot. Try again."); }
}
export { expenseId, inputAmount };
