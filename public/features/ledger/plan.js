// Ledger: the money plan at the top of #ledger (#ledgerPlan): where this month's income goes, what's
// left to spend (and per day), the plan's buckets and this month's bills to tick off (the next 12 months
// moved to the Analytics page, analytics.js). Each is a card on the Ledger board (shell/board.js) with a small, medium and
// large version (sizeOf); a form always shows large (data-force). Bills are ticked by hand
// ("Typed"); a statement import can later mark them checked. All maths is in logic/moneyplan.js.
import { collection, doc, setDoc, deleteDoc, onSnapshot, writeBatch } from "../../core/fs.js";
import { $, esc, lastUsed, today as todayIso } from "../../core/util.js";
import { billCandidates } from "../../logic/today.js";
import { confirmDelete } from "../../core/confirm.js";
import { toast } from "../../core/toast.js";
import { backAction } from "../../core/returnto.js";
import { unfold } from "../../core/collapse.js";
import { openDocs, docsOn } from "./docsui.js";
import { monthIncome } from "../../logic/income.js";
import { rm, toSen, shortDate } from "../../logic/ledger.js";
import { ico } from "../../core/icons.js";
import {
  DEFAULT_BUCKETS, DEFAULT_PAY_DAY, PAY_DAY_MAX, bucketsOf, checkPlan, planView, checkCommitment, paidRecord, paidKey,
  monthOf, monthName, liveIn, payOf, billTasks, billsBetween,
} from "../../logic/moneyplan.js";

// Each default bucket keeps one colour slot from the chart palette (--s1…--s8); added buckets take the free ones.
const SLOT = { essentials: 1, fun: 4, debt: 8, savings: 3, invest: 7 };
const SPARE = [2, 5, 6];

let ctx, plan = null, commitments = [], paid = {};
// What Today needs to know before it may say "nothing needs you" (decision 02): each listener's state, pending (not
// heard), cache (only this phone's copy so far), ready (the server's answer) or failed.
let reads = { plan: "pending", bills: "pending", paid: "pending" };
const paying = new Set(); // Paid tapped and not yet answered by the database: one tap, one write
let review = null; // Today's "Review in Ledger": { bill, month, at } until the row has been shown
// What's open: "plan" (editing the plan), "bill:<id>" / "bill:new" (a bill form), manage (all bills listed).
let editing = null, manage = false, sumMsg = "", billMsg = "";
// The bill row just saved glows (great-ux: stay put and show the change); kept so a live redraw carries it on.
const GLOW_MS = 1800;
let glow = null; // { id, at }

const colourOf = (buckets) => {
  const out = {}; let spare = 0;
  for (const b of buckets) out[b.id] = `var(--s${SLOT[b.id] ?? SPARE[spare++ % SPARE.length]})`;
  return out;
};

// For the bucket spending page (spend.js): the live plan, bills and ticks, and each bucket's colour.
export const planState = () => ({ plan, commitments, paid });
export const bucketColours = () => colourOf(bucketsOf(plan));

// For "Your next move" (activities.js, through app.js): debt bills due soon, and ticking one from there.
export const billsDue = (day = ctx?.today()) => (ctx ? billTasks(commitments, paid, day, payOf(plan)) : []);
// For the Calendar (through app.js): every bill due in [from, to] on its real due date, keeping its pay-month key.
export const billsRange = (from, to) => (ctx ? billsBetween(commitments, paid, from, to, payOf(plan)) : []);
export async function payBill(id, month, ok) {
  const c = commitments.find((x) => x.id === id); if (!c) return;
  await ctx.commit(() => setDoc(doc(ctx.db(), "ledgerPaid", paidKey(id, month)), paidRecord(c, { month, date: ctx.today(), by: ctx.me(), at: Date.now() })), ok);
}
// Only Undo right after "Paid" on the card uses this, so it doesn't ask again.
export const undoPayBill = (id, month) => ctx.commit(() => deleteDoc(doc(ctx.db(), "ledgerPaid", paidKey(id, month))));

export function initPlan(c) {
  ctx = c;
  const host = $("ledgerPlan");
  host.addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (b) click(b); });
  host.addEventListener("input", (ev) => { if (ev.target.closest("[data-form]")) ev.target.closest("[data-form]").dataset.dirty = "1"; if (ev.target.dataset.pct != null) paintSum(); });
}
// Live data: returns the unsubscribe functions for ledgerui's list.
// With metadata changes, so Today can tell this phone's copy from the server's answer, and a paid tick still on its way
// (pending) from a confirmed one. A change in metadata only tells Today; the Ledger page redraws for real changes.
export function planSubs(db) {
  reads = { plan: "pending", bills: "pending", paid: "pending" };
  const meta = { includeMetadataChanges: true };
  const stateOf = (s) => (s.metadata?.fromCache ? "cache" : "ready");
  let sig = { plan: "", bills: "", paid: "" };
  const take = (k, s, data) => {
    const was = reads[k], next = stateOf(s), key = JSON.stringify(data);
    reads[k] = next;
    if (key !== sig[k] || was === "pending" || was === "failed") { sig[k] = key; renderPlan(); ctx.planChanged?.(); ctx.billsChanged?.(); showReview(); }
    else if (was !== next) ctx.readsChanged?.();
  };
  const fail = (k) => () => { reads[k] = "failed"; ctx.readsChanged?.(); };
  return [
    onSnapshot(doc(db, "ledgerPlan", "main"), meta, (s) => { plan = s.exists() ? s.data() : null; take("plan", s, plan); }, fail("plan")),
    onSnapshot(collection(db, "ledgerCommitments"), meta, (s) => { commitments = s.docs.map((d) => ({ id: d.id, ...d.data() })); take("bills", s, commitments); }, fail("bills")),
    onSnapshot(collection(db, "ledgerPaid"), meta, (s) => {
      // pending = written on this phone and not yet confirmed by the database (never saved; only for showing)
      paid = Object.fromEntries(s.docs.map((d) => [d.id, { id: d.id, ...d.data(), ...(d.metadata?.hasPendingWrites ? { pending: true } : {}) }]));
      take("paid", s, paid);
    }, fail("paid")),
  ];
}
export const stopPlanReads = () => { reads = { plan: "pending", bills: "pending", paid: "pending" }; paying.clear(); review = null; };

// For Today (through app.js): this pay month's unpaid bills that are overdue or due today, every bucket, plus how sure
// that is. A tick still on its way keeps its bill (marked pending), so nothing says "paid" before the database does.
export function todayBills(day = todayIso()) {
  const states = Object.values(reads);
  const state = states.includes("failed") ? "failed" : states.includes("pending") ? "pending" : states.includes("cache") ? "cache" : "ready";
  if (!ctx || state === "pending" || state === "failed") return { state, candidates: [], plan: !!plan };
  if (!plan) return { state, candidates: [], plan: false }; // no plan after the reads: no bills
  const confirmed = Object.fromEntries(Object.entries(paid).filter(([, p]) => !p.pending));
  const candidates = billCandidates(commitments, confirmed, day, payOf(plan)).map((c) => ({ ...c, pending: !!paid[c.key.slice(5)]?.pending }));
  return { state, candidates, plan: true };
}
// For Today's household line: the shared bills and their ticks (no amounts are copied anywhere).
export const billFacts = () => ({ paid: Object.fromEntries(Object.entries(paid).filter(([, p]) => !p.pending)), commitments });
// For Insights' Before payday (through app.js): the plan, bills and confirmed ticks, and how sure all three reads are.
export function paydayFacts() {
  const v = Object.values(reads);
  const state = v.includes("failed") ? "failed" : v.includes("pending") ? "pending" : v.includes("cache") ? "cache" : "ready";
  return { state, plan, commitments, paid: Object.fromEntries(Object.entries(paid).filter(([, p]) => !p.pending)) };
}

// Today's "Review in Ledger": open Bills this month on that bill's row, without writing anything. The person then taps
// the row's own Paid button (a tick only: no money moves, no expense is added). Shown once the page and data are there.
export function reviewBill(bill, month) { review = { bill, month, at: Date.now() }; setTimeout(showReview, 60); }
function showReview() {
  if (!review || !ctx || $("ledger")?.hidden || location.hash !== "#ledger") return;
  if (Date.now() - review.at > 60000) { review = null; return; }
  if (todayBills().state === "pending") return; // the plan and bills arrive: this runs again then
  const { bill, month } = review; review = null;
  const c = commitments.find((x) => x.id === bill), host = $("ledgerPlan");
  // Someone is typing in the plan or a bill form: their typing wins; say where the bill is instead of redrawing.
  if (host?.querySelector("[data-form][data-dirty]")) { toast(`Finish or cancel what you're typing first. ${c ? `${c.name} is in Bills this month.` : ""}`); return; }
  const m = monthOf(ctx.today(), payOf(plan));
  if (!c) billMsg = "That bill isn't in Ledger any more.";
  else if (m !== month) billMsg = `It's a new pay month now. Check ${c.name} for ${monthName(m)} below.`;
  else if (paid[paidKey(bill, m)] && !paid[paidKey(bill, m)].pending) billMsg = `${c.name} is already marked paid for ${monthName(m)}.`;
  else billMsg = `${c.name}: ${rm(c.amountSen)}. Tap Paid once it's paid. This only ticks the bill; it doesn't move money or add an expense.`;
  editing = null; manage = false;
  const card = host?.querySelector('[data-card="bills"]');
  if (card) unfold(card);
  ctx.board.open?.("bills"); // a small or medium card opens large, so every row shows
  renderPlan();
  requestAnimationFrame(() => {
    const row = c && document.querySelector(`#ledgerPlan [data-row="${CSS.escape(c.id)}"]`), el = row || document.querySelector('#ledgerPlan [data-card="bills"]');
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    if (row) { row.classList.add("lflash"); (row.querySelector('[data-lp="pay"]') || row).focus({ preventScroll: true }); }
  });
}

export function renderPlan() {
  const host = $("ledgerPlan"); if (!host || !ctx.people().length) return;
  // A form someone has started typing in isn't redrawn by the other phone's changes.
  if (host.querySelector("[data-form][data-dirty]")) return;
  const day = ctx.today(), v = planView({ plan, commitments, paid, txns: ctx.txns(), day, incomeSen: realIncome(day).totalSen });
  const size = (id) => ctx.board.sizeOf(id);
  const sumForm = !plan || editing === "plan", billOpen = editing?.startsWith("bill:") || manage;
  host.innerHTML = `
    <section class="panel lpsum" data-card="sum" data-title="Money plan" aria-labelledby="lpTitle"${sumForm ? ` data-force="l"` : ""}>${sumForm ? planForm() : summary(v, size("sum"))}</section>
    ${plan ? `<section class="panel lpbills" data-card="bills" data-title="Bills this month" aria-labelledby="lpbTitle"${billOpen ? ` data-force="l"` : ""}>${bills(v, billOpen ? "l" : size("bills"))}</section>` : ""}`;
}

// What's left to spend this pay month and per day (the money plan's own numbers), for the Add spending card. Null
// until there's a plan.
export function spendLeft(day = ctx?.today()) {
  if (!ctx || !plan) return null;
  const v = planView({ plan, commitments, paid, txns: ctx.txns(), day, incomeSen: realIncome(day).totalSen });
  return { freeSen: v.freeSen, perDaySen: v.perDaySen, to: v.to };
}

// The month's real income (logged salaries and extras; the plan's until a salary is logged), logic/income.js.
export function realIncome(day = ctx.today()) {
  const pay = payOf(plan);
  return monthIncome(ctx.incomes(), plan?.incomeSen ?? 0, monthOf(day, pay), pay);
}

// ---------- where the money goes ----------
function summary(v, size = "l") {
  const col = colourOf(v.buckets), used = v.buckets.filter((b) => b.usedSen > 0);
  const over = v.freeSen < 0, end = shortDate(v.to);
  const left = `${rm(Math.abs(v.freeSen), { whole: true })}`, label = over ? "Over your income by" : "Can still spend";
  if (size === "s") return ctx.board.tile("sum", `<small id="lpTitle">${label}</small><b class="bdbig${over ? " over" : ""}">${left}</b><small>${over ? `in ${esc(v.label)}` : `${rm(v.perDaySen, { whole: true })} a day`}</small>`, label);
  // Medium (the family's favourite, 24 Nov 2026): the ring and where each ringgit went; Large adds the rest.
  const top = `<div class="lhead"><h2 id="lpTitle">Where ${rm(v.incomeSen, { whole: true })} goes</h2><span class="note">${esc(v.label)}</span>
      <span class="lbtnrow"><button type="button" class="mini" data-lp="edit-plan">Edit plan</button>${ctx.board.less("sum")}</span></div>
    <div class="lpring">
      ${ring(v, used, col, over)}
      <ul class="lpleg">${used.map((b) => `<li><a href="#ledger/spend/${b.id}"><span class="dot" style="--c:${col[b.id]}"></span><span>${esc(b.name)}</span><b>${rm(b.usedSen, { whole: true })}</b></a></li>`).join("")}${over ? "" : `<li><span class="dot free"></span><span>Free</span><b>${rm(v.freeSen, { whole: true })}</b></li>`}</ul>
    </div>`;
  if (size === "m") return `${top}<p class="note">${over ? "" : `${rm(v.perDaySen, { whole: true })} a day to ${end}. `}${ctx.board.more("sum", "See your plan")}</p>`;
  return `${top}
    <div class="lpleft">
      <div><small>${over ? "Over your income by" : "Can still spend"}</small><b class="${over ? "over" : ""}">${rm(Math.abs(v.freeSen), { whole: true })}</b></div>
      ${over ? "" : `<div><small>a day, to ${end}</small><b class="sm">${rm(v.perDaySen, { whole: true })}</b></div>`}
    </div>
    <p class="note">${realIncome().fromPlan ? `Income from your plan until a salary is logged in Income.` : `Income is what you logged this month${realIncome().salaries.some((s) => s.expected) ? " (last month's salary until this month's is in)" : ""}.`} Bills ${rm(v.committedSen, { whole: true })} (${v.sharePct}% of income) · spent day to day ${rm(v.spentSen, { whole: true })}</p>
    <h3 class="lph">Your plan <span class="note">tap one to see what it went on</span></h3>
    <div class="lprows">${v.buckets.map((b) => `<a class="lprow" href="#ledger/spend/${b.id}" aria-label="${esc(b.name)}: see what it went on">
      <span class="dot" style="--c:${col[b.id]}"></span>
      <span class="lpname">${esc(b.name)} <small>${b.pct}%</small>${b.overSen ? ` <span class="lpover">+${rm(b.overSen, { whole: true })} over</span>` : ""}</span>
      <span class="lpamt${b.overSen ? " over" : ""}">${rm(b.usedSen, { whole: true })} <small>/ ${rm(b.planSen, { whole: true })}</small></span>
      <span class="lbarbg thin"><i style="width:${b.planSen ? Math.min(100, Math.round((b.usedSen / b.planSen) * 100)) : b.usedSen ? 100 : 0}%;--c:${b.overSen ? "var(--obese)" : col[b.id]}"></i></span>
    </a>`).join("")}<a class="lpall" href="#ledger/spend/all">Search all spending →</a></div>
    <p class="note">Day-to-day spending from Ledger counts too: dining and shopping as ${esc(v.buckets.find((b) => b.id === "fun")?.name ?? "Fun")}, the rest as ${esc(v.buckets.find((b) => b.id === "essentials")?.name ?? v.buckets[0].name)}. PayLater on a card is left out, since it's a bill here.</p>`;
}

// The income ring: one arc per bucket's use this month, starting at the top and going clockwise; the
// grey track left over is what's free. Over the income, the arcs share the whole ring.
// The circle's radius makes its length 100, so each arc's dash is simply its percentage.
const R = 15.915, GAP = 0.8;
function ring(v, used, col, over) {
  const total = Math.max(v.incomeSen, v.committedSen + v.spentSen, 1);
  let at = 0;
  const arcs = used.map((b) => {
    const len = (b.usedSen / total) * 100, dash = Math.max(len - (used.length > 1 || !over ? GAP : 0), 0.3);
    const arc = `<circle cx="21" cy="21" r="${R}" class="arc" style="--c:${col[b.id]}" stroke-dasharray="${dash.toFixed(2)} ${(100 - dash).toFixed(2)}" stroke-dashoffset="${(25 - at).toFixed(2)}"></circle>`;
    at += len;
    return arc;
  }).join("");
  return `<svg class="lpdonut" viewBox="0 0 42 42" role="img" aria-label="${used.map((b) => `${esc(b.name)} ${rm(b.usedSen, { whole: true })}`).join(", ")}${over ? `, ${rm(-v.freeSen, { whole: true })} over income` : `, free ${rm(v.freeSen, { whole: true })}`}">
    <circle cx="21" cy="21" r="${R}" class="track"></circle>${arcs}
    <text x="21" y="20.5" class="big${over ? " over" : ""}">${rm(Math.abs(v.freeSen), { whole: true })}</text>
    <text x="21" y="26" class="small">${over ? "over" : "left"}</text>
  </svg>`;
}

// The plan form: first run (defaults from the family's sheet) or "Edit plan".
function planForm() {
  const bs = bucketsOf(plan), first = !plan;
  return `<div data-form="plan">
    <h2 id="lpTitle">${first ? "Plan your month" : "Edit your plan"}</h2>
    ${first ? `<p class="note">Split your monthly income into buckets, then add your bills. Ledger shows what's left to spend each month and when each instalment ends.</p>` : ""}
    <div class="two">
      <label>Usual monthly income, RM<input type="text" id="lpIncome" inputmode="decimal" autocomplete="off" placeholder="4000" value="${plan ? (plan.incomeSen / 100).toFixed(2).replace(/\.00$/, "") : ""}"></label>
      <label>Payday <small>your month starts here</small><input type="number" id="lpPayDay" min="1" max="${PAY_DAY_MAX}" step="1" inputmode="numeric" value="${payOf(plan)}"></label>
    </div>
    <p class="note">Your money month runs from payday to the day before the next one (use 1 for calendar months). Once you log salaries in Income, the real amounts are used instead of this one.</p>
    <div class="lpform">${bs.map((b, i) => `<div class="lpfrow">
      <input type="text" data-name="${i}" value="${esc(b.name)}" aria-label="Bucket name" maxlength="30">
      <label class="lppct"><input type="number" data-pct="${i}" min="0" max="100" step="1" inputmode="numeric" value="${b.pct}" aria-label="${esc(b.name)} percent">%</label>
    </div>`).join("")}</div>
    <p class="note" id="lpSum"></p>
    <div class="actions"><button type="button" class="primary" data-lp="save-plan">Save plan</button>${first ? "" : `<button type="button" data-lp="cancel">Cancel</button>`}${first ? "" : `<button type="button" class="mini" data-lp="reset-plan">Use 55 · 5 · 10 · 15 · 15</button>`}</div>
    <p class="msg" aria-live="polite">${esc(sumMsg)}</p>
  </div>`;
}
const pctInputs = () => [...document.querySelectorAll("#ledgerPlan [data-pct]")];
function paintSum() {
  const el = $("lpSum"); if (!el) return;
  const sum = pctInputs().reduce((s, i) => s + (Number(i.value) || 0), 0);
  el.textContent = sum === 100 ? "Adds up to 100%." : `Adds up to ${sum}%: make it 100%.`;
  el.classList.toggle("over", sum !== 100);
}
async function savePlan() {
  const bs = bucketsOf(plan);
  const buckets = bs.map((b, i) => ({ id: b.id, name: document.querySelector(`#ledgerPlan [data-name="${i}"]`).value, pct: Number(document.querySelector(`#ledgerPlan [data-pct="${i}"]`).value), ...(b.about ? { about: b.about } : {}) }));
  const r = checkPlan({ incomeSen: toSen($("lpIncome").value), payDay: Number($("lpPayDay").value || DEFAULT_PAY_DAY), buckets });
  if (!r.ok) { sumMsg = r.error; document.querySelector("#ledgerPlan .lpsum .msg").textContent = r.error; return; }
  const now = Date.now();
  editing = null; sumMsg = ""; clearDirty();
  // merge: the plan doc also holds shopBuckets (shops moved by hand on the spending page); a plain set wiped them.
  await ctx.commit(() => setDoc(doc(ctx.db(), "ledgerPlan", "main"), { ...r.plan, created: plan?.created ?? now, updated: now }, { merge: true }), "Plan saved.");
  renderPlan();
}

// ---------- bills this month ----------
const BILLS_M = 3; // unpaid bills on the medium card
function bills(v, size = "l") {
  const people = Object.fromEntries(ctx.people().map((p) => [p.id, p.name]));
  const list = v.bills, due = list.filter((r) => !r.paid);
  if (size === "s") return ctx.board.tile("bills", `<small id="lpbTitle">Bills this month</small><b class="bdbig">${list.length ? (due.length ? `${due.length} to pay` : "All paid ✓") : "None yet"}</b><small>${due.length ? `${rm(v.toPaySen, { whole: true })} · next ${shortDate(due[0].due)}` : list.length ? `${list.length} paid` : "Tap to add one"}</small>`, "Bills this month");
  if (size === "m") return `<div class="lhead"><h2 id="lpbTitle">Bills this month</h2><span class="note">${list.length ? (v.toPaySen ? `${rm(v.toPaySen)} still to pay` : "All paid ✓") : ""}</span></div>
    ${due.length ? `<div class="lpbl">${due.slice(0, BILLS_M).map((r) => billRow(r, people)).join("")}</div>` : `<p class="note">${list.length ? "Every bill this month is paid." : "No bills yet."}</p>`}
    <p class="note">${due.length > BILLS_M ? `And ${due.length - BILLS_M} more to pay. ` : ""}${ctx.board.more("bills", list.length - due.length ? `All bills, ${list.length - due.length} paid` : "All bills")}</p>
    <p class="msg" aria-live="polite">${esc(billMsg)}</p>`;
  const form = editing === "bill:new" ? billForm("new") : ""; // editing a bill opens in its own row (manageList)
  return `<div class="lhead"><h2 id="lpbTitle">Bills this month</h2><span class="note">${list.length ? (v.toPaySen ? `${rm(v.toPaySen)} still to pay` : "All paid ✓") : ""}</span>
      <span class="lbtnrow">${commitments.length ? `<button type="button" class="mini" data-lp="manage" aria-pressed="${manage}">All bills</button>` : ""}<button type="button" class="mini" data-lp="new-bill">＋ Add a bill</button>${ctx.board.less("bills")}</span></div>
    ${form}
    ${manage ? manageList() : list.length ? `<div class="lpbl">${list.map((r) => billRow(r, people)).join("")}</div>`
      : `<p class="note">${commitments.length ? "No bills this month." : "Add what you pay every month: house, car, loans, PayLater. For an instalment, add its final payment month so Ledger counts down."}</p>`}
    <p class="msg" aria-live="polite">${esc(billMsg)}</p>`;
}
function billRow(r, people) {
  const c = r.c, p = r.paid;
  const left = r.left == null ? "" : r.left === 0 ? "last one done" : `${r.left} left`;
  if (!p) return `<div class="lpb" data-row="${esc(c.id)}">
    <span class="lpdue">${shortDate(r.due)}</span>
    <span class="lpbn"><b>${esc(c.name)}</b><small>${left || "every month"}</small></span>
    <b class="lpba">${rm(r.amountSen)}</b>
    <button type="button" class="mini go" data-lp="pay" data-id="${c.id}"${paying.has(c.id) ? ` disabled aria-busy="true"` : ""} aria-label="${esc(c.name)} is paid">${paying.has(c.id) ? "Saving…" : "Paid"}</button>
  </div>`;
  return `<div class="lpb paid" data-row="${esc(c.id)}">
    <span class="lpdue ok">${p.pending ? "…" : "✓"} ${shortDate(p.date)}</span>
    <span class="lpbn"><b>${esc(c.name)}</b><small>${p.pending ? `<span class="lptag">Saving…</span>` : p.source === "statement" ? `<span class="lptag ok">On statement</span>` : `<span class="lptag">Typed</span>`}${people[p.by] ? ` by ${esc(people[p.by])}` : ""}${left ? ` · ${left}` : ""}</small></span>
    <span class="lpba">${rm(r.amountSen)}</span>
    ${docsOn() ? `<button type="button" class="mini" data-lp="docs" data-id="${c.id}" aria-label="Receipts for ${esc(c.name)}">${ico("clip")}${p.docs?.length ? ` ${p.docs.length}` : ""}</button>` : ""}
    <button type="button" class="mini" data-lp="unpay" data-id="${c.id}" aria-label="Untick ${esc(c.name)}">Undo</button>
  </div>`;
}
// Every bill, including ones not live this month (finished, or starting later), to edit.
function manageList() {
  const pay = payOf(plan), m = monthOf(ctx.today(), pay), cal = ctx.today().slice(0, 7), bs = Object.fromEntries(bucketsOf(plan).map((b) => [b.id, b.name]));
  const sorted = [...commitments].sort((a, b) => Number(liveIn(b, m, pay)) - Number(liveIn(a, m, pay)) || a.name.localeCompare(b.name));
  const lit = (id) => glow?.id === id && Date.now() - glow.at < GLOW_MS;
  return `<div class="lpbl">${sorted.map((c) => editing === `bill:${c.id}` ? billForm(c.id) : `<div class="lpb${lit(c.id) ? " lflash" : ""}" data-bill="${c.id}"${lit(c.id) ? ` style="animation-delay:-${Date.now() - glow.at}ms"` : ""}>
    <span class="lpbn"><b>${esc(c.name)}</b><small>${esc(bs[c.bucket] ?? "")} · due ${c.dueDay}${c.endMonth ? ` · final ${esc(monthName(c.endMonth))}` : ""}${!liveIn(c, m, pay) ? (c.endMonth && c.endMonth < cal ? " · finished" : ` · starts ${esc(monthName(c.startMonth))}`) : ""}</small></span>
    <span class="lpba">${rm(c.amountSen)}</span>
    <button type="button" class="mini" data-lp="edit-bill" data-id="${c.id}">Edit</button>
  </div>`).join("")}</div>`;
}
function billForm(id) {
  const c = commitments.find((x) => x.id === id) ?? null, m = ctx.today().slice(0, 7); // start / final are calendar months
  // A new bill starts in the last bill's bucket (great-ux: start from the last choice); none yet = pick one.
  const last = lastUsed(commitments, "bucket"), bucketSel = c?.bucket ?? (bucketsOf(plan).some((b) => b.id === last) ? last : "");
  return `<div class="lpbform" data-form="bill">
    <h3>${c ? `Edit ${esc(c.name)}` : "Add a bill"}</h3>
    <div class="two">
      <label>Name<input type="text" id="lpbName" maxlength="40" autocomplete="off" placeholder="Car" value="${esc(c?.name ?? "")}"></label>
      <label>Monthly, RM<input type="text" id="lpbAmt" inputmode="decimal" autocomplete="off" placeholder="490" value="${c ? (c.amountSen / 100).toFixed(2) : ""}"></label>
    </div>
    <div class="two">
      <label>Bucket<select id="lpbBucket">${bucketSel ? "" : `<option value="" selected disabled>Pick one</option>`}${bucketsOf(plan).map((b) => `<option value="${b.id}"${b.id === bucketSel ? " selected" : ""}>${esc(b.name)}</option>`).join("")}</select></label>
      <label>Due day<input type="number" id="lpbDue" min="1" max="31" inputmode="numeric" value="${c?.dueDay ?? 1}"></label>
    </div>
    <div class="two">
      <label>Final payment <small>for instalments</small><input type="month" id="lpbEnd" min="${esc(c?.startMonth ?? m)}" value="${esc(c?.endMonth ?? "")}"></label>
      <label>Starts<input type="month" id="lpbStart" value="${esc(c?.startMonth ?? m)}"></label>
    </div>
    <div class="actions"><button type="button" class="primary" data-lp="save-bill" data-id="${c?.id ?? ""}">Save</button><button type="button" data-lp="cancel">Cancel</button>${c ? `<button type="button" class="mini" data-lp="del-bill" data-id="${c.id}">Delete</button>` : ""}</div>
    <p class="msg" id="lpbMsg" aria-live="polite"></p>
  </div>`;
}
async function saveBill(id) {
  const m = ctx.today().slice(0, 7);
  if (!$("lpbBucket").value) { $("lpbMsg").textContent = "Pick which bucket it comes out of."; return; }
  const r = checkCommitment({ name: $("lpbName").value, amountSen: toSen($("lpbAmt").value), bucket: $("lpbBucket").value, dueDay: $("lpbDue").value, endMonth: $("lpbEnd").value, startMonth: $("lpbStart").value }, plan, m);
  if (!r.ok) { $("lpbMsg").textContent = r.error; return; }
  const old = commitments.find((x) => x.id === id), now = Date.now(), db = ctx.db();
  const ref = old ? doc(db, "ledgerCommitments", id) : doc(collection(db, "ledgerCommitments"));
  editing = null; clearDirty(); billMsg = `${old ? "Saved" : "Added"} ${r.c.name}.`;
  if (old) glow = { id, at: now };
  await ctx.commit(() => setDoc(ref, { ...r.c, created: old?.created ?? now, updated: now }), billMsg);
  renderPlan();
}
// Paid: one tap, one tick, and "ticked" only once the database says so (decision 02: a pending local copy, or the 2.5 s
// race in commit(), isn't proof). Already paid (the other person, just now) writes nothing. A refusal puts the row back.
async function pay(id) {
  const c = commitments.find((x) => x.id === id); if (!c || paying.has(id)) return;
  const day = ctx.today(), month = monthOf(day, payOf(plan)), key = paidKey(id, month);
  if (paid[key]) { billMsg = `${c.name} is already marked paid${paid[key].pending ? " on this phone, waiting to sync" : ""}.`; renderPlan(); return; }
  paying.add(id); billMsg = `Saving ${c.name}…`; renderPlan();
  try {
    await setDoc(doc(ctx.db(), "ledgerPaid", key), paidRecord(c, { month, date: day, by: ctx.me(), at: Date.now() }));
    billMsg = `${c.name} ticked as paid.`;
    const back = backAction();
    toast(`${c.name} ticked as paid.`, back ? { action: back } : undefined);
  } catch (e) {
    console.error("Paid tick failed", e);
    billMsg = e?.code === "permission-denied" ? `That wasn't allowed, so ${c.name} is still not paid. Reload the app and try again.` : `That didn't save, so ${c.name} is still not paid. Check your connection and tap Paid again.`;
    toast(billMsg, { kind: "error" });
  } finally { paying.delete(id); renderPlan(); ctx.billsChanged?.(); }
}
// Unticking deletes the paid record, so it asks first (safe-delete).
async function unpay(id) {
  const c = commitments.find((x) => x.id === id), month = monthOf(ctx.today(), payOf(plan)); if (!c) return;
  const ok = await confirmDelete({ title: `Untick ${c.name}?`, body: `<p>It goes back to not paid for this month.</p>`, yes: "Untick" });
  if (!ok) return;
  billMsg = "";
  await ctx.commit(() => deleteDoc(doc(ctx.db(), "ledgerPaid", paidKey(id, month))));
}
async function removeBill(id) {
  const c = commitments.find((x) => x.id === id); if (!c) return;
  const ticks = Object.values(paid).filter((p) => p.commitment === id);
  const ok = await confirmDelete({
    title: `Delete ${c.name}?`,
    body: `<p>${rm(c.amountSen)} a month${ticks.length ? `, and its ${ticks.length} paid ${ticks.length === 1 ? "tick" : "ticks"}` : ""}. To stop a bill that's finished, set its final payment month instead, which keeps its history.</p>`,
    yes: "Delete it",
  });
  if (!ok) return;
  const b = writeBatch(ctx.db());
  b.delete(doc(ctx.db(), "ledgerCommitments", id));
  ticks.forEach((p) => b.delete(doc(ctx.db(), "ledgerPaid", p.id)));
  editing = null; clearDirty(); billMsg = `Deleted ${c.name}.`;
  await ctx.commit(() => b.commit());
  renderPlan();
}

// The paperclip sheet's entry for a paid bill (docsui.js). Bills are shared, so either of you can add the receipt.
export function billEntry(p, c) {
  const by = ctx.people().find((x) => x.id === p.by)?.name ?? "";
  return { coll: "ledgerPaid", id: p.id, kind: "bill", date: p.date, what: c.name, amountSen: p.amountSen, person: by,
    docs: p.docs, canEdit: true, title: `${c.name} · ${rm(p.amountSen)} · paid ${shortDate(p.date)}` };
}

// ---------- events ----------
function click(b) {
  const a = b.dataset.lp, id = b.dataset.id;
  if (!a) return;
  if (a === "edit-plan") { editing = "plan"; sumMsg = ""; renderPlan(); paintSum(); }
  if (a === "reset-plan") pctInputs().forEach((i, n) => { i.value = DEFAULT_BUCKETS[n]?.pct ?? 0; paintSum(); });
  if (a === "save-plan") savePlan();
  if (a === "cancel") {
    const was = editing?.startsWith("bill:") && editing.slice(5);
    editing = null; clearDirty(); renderPlan();
    if (was) document.querySelector(`#ledgerPlan [data-bill="${was}"]`)?.scrollIntoView({ block: "nearest" }); // back where it was
  }
  if (a === "new-bill") { editing = "bill:new"; manage = false; billMsg = ""; clearDirty(); renderPlan(); $("lpbName")?.focus(); }
  if (a === "edit-bill") {
    editing = `bill:${id}`; billMsg = ""; clearDirty(); renderPlan();
    const f = document.querySelector('#ledgerPlan [data-form="bill"]');
    f?.scrollIntoView({ block: "nearest", behavior: "smooth" }); $("lpbName")?.focus({ preventScroll: true });
  }
  if (a === "manage") { manage = !manage; editing = null; clearDirty(); renderPlan(); }
  if (a === "save-bill") saveBill(id);
  if (a === "del-bill") removeBill(id);
  if (a === "pay") pay(id);
  if (a === "unpay") unpay(id);
  if (a === "docs") { const p = paid[paidKey(id, monthOf(ctx.today(), payOf(plan)))], c = commitments.find((x) => x.id === id); if (p && c) openDocs(billEntry(p, c)); }
}
const clearDirty = () => document.querySelectorAll("#ledgerPlan [data-form]").forEach((f) => delete f.dataset.dirty);
