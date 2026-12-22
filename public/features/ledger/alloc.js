// Ledger → Plan's instalments and allocations (#ledgerAlloc on the Plan tab) and the monthly review (#ledger/monthreview,
// #ledgerMonthReview), Dec 2026, Ledger-Complete. Instalments: paid, billed now and still to come, with final dates and
// what each frees; a 12-month timeline; where freed money goes (a preset's percentages or fixed amounts across
// destinations), from the right pay month; presets, each owner's favourite, this-month-only and ongoing overrides; the
// history of those decisions; planned deposits against deposits really made. A plan never moves money: deposits are real
// only when recorded in a goal. Sums: logic/allocation.js; writes: money.js.
import { $, esc } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { rm, toSen, shortDate } from "../../logic/ledger.js";
import { addMonths, monthName, payOf } from "../../logic/moneyplan.js";
import {
  instalment, timeline, freedUp, presetsAll, checkPreset, presetSplit, favouriteOf, canSetFavourite, checkAllocation, inForce,
  monthAllocations, allocationHistory, plannedVsActual, monthReview, checkCarry, carryAllocations, BUILT_IN,
} from "../../logic/allocation.js";
import { goalBalance } from "../../logic/savings.js";
import { isKnown, readState, waitingHtml } from "./reads.js";
import { openSheet, closeSheet, sheetHead, sheetBody, sheetOwner } from "./sheet.js";
import * as M from "./money.js";

let ctx, form = null, reviewMonth = null, carryTyped = null;
export function initAlloc(c) {
  ctx = c;
  $("ledgerAlloc").addEventListener("click", click);
  $("ledgerMonthReview").addEventListener("click", click);
  $("ledgerMonthReview").addEventListener("input", (ev) => { if (ev.target.dataset.carry) carryTyped = readCarry(); paintCarry(); });
  $("lxSheet").addEventListener("click", sheetClick);
  $("lxSheet").addEventListener("input", sheetInput);
  $("lxSheet").addEventListener("change", sheetInput);
}
const owners = () => [{ id: "both", name: "Household" }, ...ctx.people().map((p) => ({ id: p.id, name: p.name }))];
const ownerName = (o) => owners().find((x) => x.id === o)?.name ?? "Household";
const destName = (d) => {
  if (d === "spend") return "Spending";
  if (d.startsWith("goal:")) return M.goals.find((g) => g.id === d.slice(5))?.name ?? "A goal";
  if (d.startsWith("debt:")) return `Extra on ${ctx.accounts().find((a) => a.id === d.slice(5))?.name ?? "a debt"}`;
  return d;
};
const dests = () => [...M.goals.filter((g) => g.active !== false).map((g) => ({ id: `goal:${g.id}`, name: `${g.name} (${(g.scope ?? "both") === "both" ? "Household" : M.personName(g.scope)})`, kind: "savings" })),
  ...ctx.accounts().filter((a) => a.active !== false && ["credit_card", "loan", "bnpl", "debt"].includes(a.type) && !a.supplementaryOf).map((a) => ({ id: `debt:${a.id}`, name: `Extra on ${a.name}`, kind: "debt" })), { id: "spend", name: "Spending", kind: "spend" }];

// ---------- the Plan card ----------
export function renderAlloc() {
  const host = $("ledgerAlloc"); if (!host || !ctx?.people().length) return;
  const v = ctx.monthView(), st = ctx.planState();
  if (!st.plan) { host.innerHTML = ""; host.hidden = true; return; }
  host.hidden = false;
  if (!v || !isKnown("allocations", "goals", "moves", "presets", "favourites")) { host.innerHTML = `<h2 id="lalTitle">Instalments and allocations</h2>${waitingHtml(v ? readState("allocations", "goals", "moves", "presets", "favourites") : "pending", "Your instalments and allocations")}`; return; }
  const m = v.month, pay = payOf(st.plan), plans = st.commitments.filter((c) => c.endMonth && c.startMonth).map((c) => instalment(c, m, pay, st.paid)).filter((x) => x && !x.done);
  const tl = timeline(st.commitments, m, 12), freed = freedUp(st.commitments, m), ma = monthAllocations(M.allocations, m);
  const pva = plannedVsActual({ allocs: M.allocations, moves: M.moves, m, pay, goals: M.goals });
  const hist = allocationHistory(M.allocations, m, 6);
  host.innerHTML = `<div class="lhead"><h2 id="lalTitle">Instalments and allocations</h2></div>
    <p class="note">A plan only decides where money should go. Nothing here pays, deposits or moves money.</p>
    ${plans.length ? `<h3>Instalments</h3><div class="lpbl">${plans.map((p) => `<div class="lm-reb"><span class="lpbn"><b>${esc(p.name)}</b><small>${p.paidCount} of ${p.total} paid · ${p.billed ? `${rm(p.billedSen)} billed this month · ` : ""}${p.upcoming} still to come (${rm(p.futureSen)}) · final ${monthName(p.finalMonth)}, frees ${rm(p.amountSen)} from ${monthName(p.freeFrom)}</small></span><b class="lpba">${rm(p.leftSen)} left</b></div>`).join("")}</div>` : `<p class="note">No instalment plans. A bill with a final month in Plan shows here.</p>`}
    <details class="lgmore"><summary><span>Next 12 months</span><span class="note">${tl.filter((x) => x.freedSen).length ? `${tl.filter((x) => x.freedSen).length} ${tl.filter((x) => x.freedSen).length === 1 ? "month" : "months"} with money freed` : ""}</span></summary>
      <div class="lal-tl">${tl.map((x) => `<div class="lal-m"><b>${monthName(x.month, { short: true })}</b><span>${rm(x.dueSen, { whole: true })}</span>${x.plans.filter((p) => p.last).map((p) => `<small>last ${esc(p.name)}</small>`).join("")}${x.freed.map((f) => `<small class="ok">+${rm(f.sen, { whole: true })} free</small>`).join("")}</div>`).join("")}</div></details>
    ${freed.length ? `<h3>Money freed up</h3>${freed.map((f) => { const a = inForce(M.allocations, f.source, "both", f.from > m ? f.from : m); return `<div class="lm-reb"><span class="lpbn"><b>${esc(f.name)}: ${rm(f.amountSen)} a month</b><small>Final payment ${monthName(f.final)} · free from ${monthName(f.from)}${a ? ` · going to ${a.parts.map((p) => `${esc(destName(p.dest))} ${rm(p.sen)}`).join(", ")}` : " · not decided yet"}</small></span><button type="button" class="mini" data-alnew="${esc(f.source)}" data-sen="${f.amountSen}" data-from="${f.from}">${a ? "Change" : "Redirect"}</button></div>`; }).join("")}` : ""}
    <h3>This month's allocations</h3>
    ${ma.list.length ? `<div class="lpbl">${ma.list.map((a) => `<div class="lm-reb"><span class="lpbn"><b>${esc(a.source.startsWith("carry:") ? `Carried from ${monthName(a.source.slice(6))}` : a.source === "custom" ? "Monthly split" : ctx.planState().commitments.find((c) => c.id === a.source)?.name ?? "Allocation")} · ${esc(ownerName(a.owner))}</b><small>${a.parts.map((p) => `${esc(destName(p.dest))} ${rm(p.sen)}`).join(" · ")} · ${a.kind === "once" ? "this month only" : `every month from ${monthName(a.from)}`}</small></span><b class="lpba">${rm(a.amountSen)}</b><button type="button" class="mini" data-alover="${esc(a.id)}">Change</button></div>`).join("")}</div>` : `<p class="note">Nothing allocated this month.</p>`}
    <div class="actions"><button type="button" data-alnew="custom">${ico("plus")} Split an amount</button><button type="button" data-alpresets>Presets and favourites</button></div>
    <h3>Planned deposits against real ones</h3>
    ${pva.rows.length ? `<div class="lpbl">${pva.rows.map((r) => `<div class="lm-reb"><span class="lpbn"><b>${esc(r.name)}</b><small>planned ${rm(r.targetSen)} · deposited ${rm(r.actualSen)}${r.remainingSen ? ` · ${rm(r.remainingSen)} to go` : " ✓"}</small></span></div>`).join("")}<div class="lm-reb"><span class="lpbn"><b>Deposit target</b><small>spending parts aren't deposits, so they're left out</small></span><b class="lpba">${rm(pva.actualSen)} of ${rm(pva.targetSen)}</b></div></div>` : `<p class="note">No deposits planned this month.</p>`}
    ${pva.unlinked.length && pva.rows.length ? `<p class="note">Deposits this month not counted towards a target:</p><div class="lpbl">${pva.unlinked.map((d) => `<div class="lm-reb"><span class="lpbn"><b>${rm(d.amountSen)} into ${esc(M.goals.find((g) => g.id === d.goal)?.name ?? "a goal")}</b><small>${esc(M.personName(d.person))} · ${shortDate(d.date)}</small></span>${allocFor(d, ma.list) ? `<button type="button" class="mini" data-altag="${esc(d.id)}" data-alloc="${esc(allocFor(d, ma.list).id)}">Count it</button>` : ""}</div>`).join("")}</div>` : ""}
    <details class="lgmore"><summary><span>Allocation history</span><span class="note">last 6 months</span></summary><div class="lpbl">${hist.map((h) => `<div class="lm-reb"><span class="lpbn"><b>${monthName(h.month)}</b><small>${h.list.length ? `savings ${rm(h.savingsSen)} · debt ${rm(h.debtSen)} · spending ${rm(h.spendSen)}` : "nothing allocated"}</small></span></div>`).join("")}</div></details>
    <nav class="llinks"><a href="#ledger/goals"><span><b>Savings goals</b><small>${esc(owners().map((o) => o.name).join(", "))}, with every deposit and withdrawal</small></span><span aria-hidden="true">›</span></a><a href="#ledger/monthreview"><span><b>Monthly review</b><small>${M.reviews[m]?.status === "complete" ? "Done for this month" : "Close the month, carry forward"}</small></span><span aria-hidden="true">›</span></a></nav>`;
}
// The allocation this month that plans money for that deposit's goal.
const allocFor = (d, list) => list.find((a) => a.parts.some((p) => p.dest === `goal:${d.goal}`));

// ---------- an allocation (redirect, split across destinations, override) ----------
function openAllocation({ source = "custom", amountSen = null, from = null, replaces = null } = {}) {
  const v = ctx.monthView(), was = replaces ? M.allocations.find((a) => a.id === replaces) : null;
  const owner = was?.owner ?? "both", fav = favouriteOf(owner, M.favourites ? Object.fromEntries(Object.entries(M.favourites).map(([k, p]) => [k, { preset: p }])) : {}, M.presets);
  form = { kind: "alloc", id: M.draftId("ledgerAllocations"), source: was?.source ?? source, replaces };
  const amt = was?.amountSen ?? amountSen;
  const startMonth = was ? v.month : (from && from > v.month ? from : v.month);
  openSheet("alloc", `${sheetHead(replaces ? "Change an allocation" : source === "custom" ? "Split an amount" : "Redirect freed money")}
    <p class="note">Decides where money should go from a month on. It doesn't move any money: deposits are made in Savings goals, payments with Transfer.</p>
    <div class="two"><label>Monthly amount, RM<input type="text" id="lalAmt" inputmode="decimal" value="${amt ? (amt / 100).toFixed(2) : ""}"></label>
      <label>Whose<select id="lalOwn">${owners().filter((o) => o.id === "both" || o.id === M.me() || o.id === owner).map((o) => `<option value="${o.id}"${o.id === owner ? " selected" : ""}>${esc(o.name)}</option>`).join("")}</select></label></div>
    <div class="two"><label>From<select id="lalFrom">${[0, 1, 2, 3, 4, 5].map((i) => addMonths(v.month, i)).map((mm) => `<option value="${mm}"${mm === startMonth ? " selected" : ""}>${monthName(mm)}</option>`).join("")}</select></label>
      <label>For<select id="lalKind"><option value="ongoing">Every month from then</option><option value="once"${replaces ? " selected" : ""}>That month only</option></select></label></div>
    <div class="chips" role="group" aria-label="Preset">${presetsAll(M.presets).map((p) => `<button type="button" class="chip" data-preset="${esc(p.id)}" aria-pressed="false">${esc(p.name)}${p.id === fav.id ? " ★" : ""}</button>`).join("")}</div>
    <div id="lalParts">${partsHtml(was?.parts ?? null)}</div>
    <button type="button" class="mini" data-alpart>${ico("plus")} Another destination</button>
    <dl class="lgafter" id="lalPrev" hidden></dl>
    <p class="msg" id="lalMsg" aria-live="polite"></p>
    <div class="actions"><button type="button" class="primary" id="lalSaveAl">Save allocation</button></div>`, { focus: "#lalAmt", close: () => { if (form?.kind === "alloc") form = null; } });
  if (!was) applyPreset(fav.id);
  paintAlloc();
}
function partsHtml(parts) {
  const ds = dests(), rows = parts ?? [{ dest: ds.find((d) => d.kind === "savings")?.id ?? "spend", sen: 0 }];
  return rows.map((p, i) => `<div class="two lal-part" data-part="${i}"><label>Destination<select data-pdest>${ds.map((d) => `<option value="${esc(d.id)}"${d.id === p.dest ? " selected" : ""}>${esc(d.name)}</option>`).join("")}</select></label><label>RM<input type="text" inputmode="decimal" data-psen value="${p.sen ? (p.sen / 100).toFixed(2) : ""}"></label></div>`).join("");
}
function readParts() { return [...sheetBody().querySelectorAll("[data-part]")].map((r) => ({ dest: r.querySelector("[data-pdest]").value, sen: toSen(r.querySelector("[data-psen]").value || "0") })); }
function applyPreset(id) {
  const p = presetsAll(M.presets).find((x) => x.id === id), amt = toSen($("lalAmt").value); if (!p) return;
  sheetBody().querySelectorAll("[data-preset]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.preset === id)));
  form.preset = id;
  if (!(amt > 0)) return;
  const s = presetSplit(p, amt), ds = dests(), save = ds.find((d) => d.kind === "savings"), debt = ds.find((d) => d.kind === "debt");
  const parts = [save && s.savingsSen ? { dest: save.id, sen: s.savingsSen } : null, debt && s.debtSen ? { dest: debt.id, sen: s.debtSen } : null].filter(Boolean);
  const rest = amt - parts.reduce((n, x) => n + x.sen, 0);
  if (rest) parts.push({ dest: "spend", sen: rest });
  $("lalParts").innerHTML = partsHtml(parts);
}
function allocForm() {
  return { source: form.source, owner: $("lalOwn").value, amountSen: toSen($("lalAmt").value), from: $("lalFrom").value, kind: $("lalKind").value, parts: readParts(), preset: form.preset ?? null, replaces: form.replaces };
}
function paintAlloc() {
  const f = allocForm(), r = checkAllocation(f), el = $("lalPrev"); if (!el) return;
  el.hidden = !(f.amountSen > 0);
  el.innerHTML = `${f.parts.filter((p) => p.sen > 0).map((p) => `<div><dt>${esc(destName(p.dest))}</dt><dd>${rm(p.sen)}</dd></div>`).join("")}<div><dt>${r.ok ? "Adds up" : "Check"}</dt><dd class="${r.ok ? "" : "over"}">${r.ok ? `${rm(f.amountSen)} from ${monthName(f.from)}${f.kind === "once" ? " only" : ""}` : esc(r.error)}</dd></div>`;
}
async function saveAllocForm() {
  const r = checkAllocation(allocForm());
  if (!r.ok) { $("lalMsg").textContent = r.error; return; }
  try { await M.saveAllocation(form.id, r.allocation, r.allocation.kind === "once" ? `Allocated for ${monthName(r.allocation.from)} only. The usual one comes back after.` : `Allocated from ${monthName(r.allocation.from)}.`); } catch (_) { return; }
  closeSheet(); ctx.refresh();
}

// ---------- presets and favourites ----------
function openPresets() {
  form = { kind: "presets", id: M.draftId("ledgerPresets") };
  const favs = Object.fromEntries(Object.entries(M.favourites).map(([k, p]) => [k, { preset: p }]));
  openSheet("alloc", `${sheetHead("Presets and favourites")}
    <p class="note">A preset splits any amount by percentage; the sen always add up. Each of you has your own favourite, suggested first; the household has one too.</p>
    <div class="lpbl">${presetsAll(M.presets).map((p) => `<div class="lm-reb"><span class="lpbn"><b>${esc(p.name)}</b><small>savings ${p.savingsPct}% · debt ${p.debtPct}% · spending ${100 - p.savingsPct - p.debtPct}%${BUILT_IN.some((b) => b.id === p.id) ? " · built in" : ` · by ${esc(M.personName(p.by))}`}</small></span></div>`).join("")}</div>
    <h3>Try it on an amount</h3>
    <div class="two"><label>Amount, RM<input type="text" id="lpTry" inputmode="decimal" value="150.00"></label><label>Preset<select id="lpTryP">${presetsAll(M.presets).map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label></div>
    <p class="note" id="lpTryOut" aria-live="polite"></p>
    <h3>Favourites</h3>
    ${owners().map((o) => { const f = favouriteOf(o.id, favs, M.presets), may = canSetFavourite(o.id, M.me()); return `<label>${esc(o.name)}<select data-fav="${o.id}"${may ? "" : " disabled"}>${presetsAll(M.presets).map((p) => `<option value="${esc(p.id)}"${p.id === f.id ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select>${may ? "" : `<small>Only ${esc(o.name)} picks this one.</small>`}</label>`; }).join("")}
    <h3>Save a new preset</h3>
    <div class="two"><label>Name<input type="text" id="lpName" maxlength="30" autocomplete="off"></label><label>Whose<select id="lpOwn">${owners().filter((o) => o.id === "both" || o.id === M.me()).map((o) => `<option value="${o.id}">${esc(o.name)}</option>`).join("")}</select></label></div>
    <div class="two"><label>Savings %<input type="number" id="lpSave" min="0" max="100" step="1" inputmode="numeric" value="50"></label><label>Debt %<input type="number" id="lpDebt" min="0" max="100" step="1" inputmode="numeric" value="30"></label></div>
    <p class="msg" id="lpMsg" aria-live="polite"></p>
    <div class="actions"><button type="button" class="primary" id="lpSaveP">Save preset</button></div>`, { close: () => { if (form?.kind === "presets") form = null; } });
  paintTry();
}
function paintTry() {
  const p = presetsAll(M.presets).find((x) => x.id === $("lpTryP").value), amt = toSen($("lpTry").value);
  if (!p || !(amt > 0)) { $("lpTryOut").textContent = ""; return; }
  const s = presetSplit(p, amt);
  $("lpTryOut").textContent = `${rm(amt)} → savings ${rm(s.savingsSen)}, debt ${rm(s.debtSen)}, spending ${rm(s.spendSen)}.`;
}

// ---------- the monthly review ----------
export function renderMonthReview() {
  const host = $("ledgerMonthReview"); if (!host || !ctx?.people().length) return;
  const v0 = ctx.monthView();
  if (!v0 || !isKnown("reviews", "allocations", "goals", "moves")) { host.innerHTML = `<section class="lhero"><h2>Monthly review</h2>${waitingHtml(v0 ? readState("reviews", "allocations", "goals", "moves") : "pending", "Your month")}</section>`; return; }
  const months = [v0.month, addMonths(v0.month, -1)];
  if (!months.includes(reviewMonth)) reviewMonth = v0.month;
  const v = reviewMonth === v0.month ? v0 : ctx.monthView(addDaysIso(v0.from, -1)), st = ctx.planState(), pay = payOf(st.plan);
  const pva = plannedVsActual({ allocs: M.allocations, moves: M.moves, m: v.month, pay, goals: M.goals });
  const inMonth = (d) => d >= v.from && d <= v.to;
  const depositsSen = M.moves.filter((x) => !x.undone && x.kind === "in" && inMonth(x.date)).reduce((s, x) => s + x.amountSen, 0);
  const extraRepaidSen = M.transfers.filter((x) => !x.undone && ["card_payment", "loan_payment"].includes(x.kind) && inMonth(x.date)).reduce((s, x) => s + x.amountSen, 0);
  const r = monthReview({ v, inbox: M.inbox(), pva, depositsSen, extraRepaidSen: 0 }), saved = M.reviews[v.month];
  const done = saved?.status === "complete";
  const carry = carryTyped ?? (saved?.carry ?? r.gaps.map((g) => ({ dest: g.dest, sen: 0 })));
  host.innerHTML = `<section class="panel lmr" aria-labelledby="lmrvTitle">
    <div class="lhead"><h2 id="lmrvTitle">Monthly review</h2><a class="mini btn" href="#ledger/plan">Plan</a></div>
    <div class="seg" role="group" aria-label="Month">${months.map((mm) => `<button type="button" data-rmonth="${mm}" aria-pressed="${mm === v.month}">${monthName(mm)}</button>`).join("")}</div>
    <p class="note">${esc(v.label)} · ${done ? `completed by ${esc(M.personName(saved.completedBy))}` : saved ? "reopened" : "not reviewed yet"}. Nothing here moves money.</p>
    <h3>1. Anything unresolved</h3>
    <p>${r.unresolved ? `<b>${r.unresolved}</b> ${r.unresolved === 1 ? "item" : "items"} still to review (Later included). <a href="#ledger/review">Quick review</a>` : "Nothing left to review ✓"}</p>
    <h3>2. The month in numbers</h3>
    <dl class="lmr-lines">${r.lines.map((l) => `<div><dt>${esc(l.label)}</dt><dd>${l.sen < 0 ? `−${rm(-l.sen)}` : rm(l.sen)}</dd></div>`).join("")}<div class="tot"><dt>Left over</dt><dd class="${r.leftSen < 0 ? "over" : ""}">${rm(r.leftSen)}</dd></div></dl>
    ${extraRepaidSen ? `<p class="note">Card and loan repayments this month: ${rm(extraRepaidSen)}. They move money from cash to debt, so they aren't spending and aren't taken off again here.</p>` : ""}
    <h3>3. Planned against actual</h3>
    ${pva.rows.length ? `<dl class="lmr-lines">${pva.rows.map((x) => `<div><dt>${esc(x.name)}</dt><dd>${rm(x.actualSen)} of ${rm(x.targetSen)}</dd></div>`).join("")}<div class="tot"><dt>Deposits</dt><dd>${rm(pva.actualSen)} of ${rm(pva.targetSen)}</dd></div></dl>` : `<p class="note">No deposits were planned.</p>`}
    ${pva.unlinked.length ? `<p class="note">${pva.unlinked.length} deposit${pva.unlinked.length === 1 ? "" : "s"} not counted towards a target. Count ${pva.unlinked.length === 1 ? "it" : "them"} on <a href="#ledger/plan">Plan</a>: no new deposit is made.</p>` : ""}
    <h3>4. Carry forward <small>optional</small></h3>
    ${r.gaps.length || carry.length ? `<p class="note">Plan some of what's left over for ${monthName(addMonths(v.month, 1))}. It's a plan for next month, not a payment.</p>
      ${carry.map((c) => `<label>${esc(destName(c.dest))}, RM<input type="text" inputmode="decimal" data-carry="${esc(c.dest)}" value="${c.sen ? (c.sen / 100).toFixed(2) : ""}"${done ? " disabled" : ""}></label>`).join("")}` : `<p class="note">No savings gaps to carry forward to.</p>`}
    <p class="note" id="lmrCarry" aria-live="polite"></p>
    <p class="msg" id="lmrMsg" aria-live="polite"></p>
    <div class="actions">${done ? `<button type="button" data-rreopen>Reopen</button>` : `<button type="button" class="primary" data-rdone>Complete review</button>`}</div>
    ${saved?.log?.length ? `<details class="lgmore"><summary><span>What happened</span></summary><div class="lpbl">${saved.log.slice().reverse().map((x) => `<div class="lm-reb"><span class="lpbn"><b>${x.what === "complete" ? "Completed" : "Reopened"}</b><small>${esc(M.personName(x.by))} · ${new Date(x.at).toLocaleString("en-MY", { dateStyle: "medium", timeStyle: "short" })}</small></span></div>`).join("")}</div></details>` : ""}
  </section>`;
  host.dataset.left = String(r.leftSen); host.dataset.month = v.month;
  paintCarry();
}
const addDaysIso = (d, n) => { const t = new Date(`${d}T00:00:00`); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
function readCarry() { return [...$("ledgerMonthReview").querySelectorAll("[data-carry]")].map((i) => ({ dest: i.dataset.carry, sen: i.value.trim() ? toSen(i.value) : 0 })); }
function paintCarry() {
  const el = $("lmrCarry"); if (!el) return;
  const r = checkCarry(readCarry(), Number($("ledgerMonthReview").dataset.left));
  el.textContent = r.ok ? (r.sumSen ? `${rm(r.sumSen)} planned for next month.` : "") : r.error;
}
async function complete() {
  const host = $("ledgerMonthReview"), month = host.dataset.month, carry = readCarry(), r = checkCarry(carry, Number(host.dataset.left));
  if (!r.ok) { $("lmrMsg").textContent = r.error; return; }
  const list = carryAllocations(month, carry, { by: M.me(), at: Date.now() });
  try { await M.completeReview(month, { month, carry: carry.filter((c) => c.sen > 0), leftSen: Number(host.dataset.left) }, list); } catch (_) { return; }
  carryTyped = null; ctx.refresh();
}

async function click(ev) {
  const b = ev.target.closest("button"); if (!b) return;
  if (b.dataset.alnew) return openAllocation({ source: b.dataset.alnew, amountSen: b.dataset.sen ? Number(b.dataset.sen) : null, from: b.dataset.from || null });
  if (b.dataset.alover) return openAllocation({ replaces: b.dataset.alover });
  if (b.dataset.alpresets !== undefined) return openPresets();
  if (b.dataset.altag) { const d = M.moves.find((x) => x.id === b.dataset.altag); if (d) { await M.tagDeposit(d, b.dataset.alloc).catch(() => {}); ctx.refresh(); } return; }
  if (b.dataset.rmonth) { reviewMonth = b.dataset.rmonth; carryTyped = null; renderMonthReview(); return; }
  if (b.dataset.rdone !== undefined) return complete();
  if (b.dataset.rreopen !== undefined) { await M.reopenReview($("ledgerMonthReview").dataset.month).catch(() => {}); ctx.refresh(); }
}
async function sheetClick(ev) {
  if (sheetOwner() !== "alloc" || !form) return;
  const b = ev.target.closest("button"); if (!b) return;
  if (b.dataset.preset) { applyPreset(b.dataset.preset); paintAlloc(); return; }
  if (b.dataset.alpart !== undefined) { const parts = readParts(); parts.push({ dest: "spend", sen: 0 }); $("lalParts").innerHTML = partsHtml(parts); paintAlloc(); return; }
  if (b.id === "lalSaveAl") return saveAllocForm();
  if (b.id === "lpSaveP") {
    const r = checkPreset({ name: $("lpName").value, savingsPct: Number($("lpSave").value), debtPct: Number($("lpDebt").value), owner: $("lpOwn").value });
    if (!r.ok) { $("lpMsg").textContent = r.error; return; }
    try { await M.savePreset(form.id, r.preset, `Saved ${r.preset.name}.`); } catch (_) { return; }
    openPresets();
  }
}
function sheetInput(ev) {
  if (sheetOwner() !== "alloc" || !form) return;
  const t = ev.target;
  if (form.kind === "alloc") { if (t.id === "lalAmt" && form.preset && ev.type === "change") applyPreset(form.preset); paintAlloc(); }
  if (form.kind === "presets") {
    if (t.id === "lpTry" || t.id === "lpTryP") paintTry();
    if (t.dataset.fav && ev.type === "change") M.setFavourite(t.dataset.fav, t.value).catch(() => {});
  }
}
