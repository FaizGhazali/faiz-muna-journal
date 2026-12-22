// Ledger → This month (#ledger, section #ledgerMonth): can we spend this? What's left and per day, the payday forecast,
// Add spending, the next unpaid bills and what the cards are giving back. The household's numbers only (decided by Faiz
// 22 Dec 2026: no spending per person here; that's the Spending tab). The last few items under it are #ledgerList.
// Sums: planView() through plan.js, and logic/ledgertabs.js.
import { $, esc } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { rm, shortDate, cycleView } from "../../logic/ledger.js";
import { payForecast, rebateHistory, FORECAST_MIN_DAYS } from "../../logic/ledgertabs.js";
import { monthView, realIncome, billRow, planClick, paydayFacts } from "./plan.js";

const BILLS = 3;     // unpaid bills shown before "All bills"
const HOLD_DAYS = 3; // "hold big payments" shows this close to the statement date
let ctx, forecastOpen = false;

export function initMonth(c) {
  ctx = c;
  const host = $("ledgerMonth");
  host.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.lp) planClick(b);
  });
  host.addEventListener("toggle", (ev) => { if (ev.target.id === "lmForecast") forecastOpen = ev.target.open; }, true);
}

export function renderMonth() {
  const host = $("ledgerMonth"); if (!host || !ctx.people().length) return;
  const v = monthView(), add = ctx.accounts().length ? `<button type="button" class="primary lm-add" data-lgadd aria-haspopup="dialog">${ico("plus")} Add spending</button>` : "";
  host.innerHTML = `<div class="lm-lead">${v ? hero(v) : noPlan()}${add}</div>${v ? bills(v) : ""}${rebates()}`;
}

function hero(v) {
  const over = v.freeSen < 0, days = `${v.daysLeft} ${v.daysLeft === 1 ? "day" : "days"} left`;
  return `<section class="lhero" aria-labelledby="lmTitle">
    <p class="lh-top"><span>${esc(v.label)}</span><span>${days}</span></p>
    <h2 id="lmTitle">${over ? "Over your income by" : "Can still spend"}</h2>
    <p class="lh-big${over ? " over" : ""}">${rm(Math.abs(v.freeSen))}</p>
    <p class="lh-sub">${over ? "" : `<b>${rm(v.perDaySen)}</b> a day. `}${v.bills.length ? "This month's bills are already taken out." : `<a href="#ledger/plan">Add your bills</a> so they're taken out too.`}</p>
    ${forecast(v)}
  </section>`;
}
function forecast(v) {
  const f = payForecast(v, ctx.today());
  if (!f) return `<p class="lh-sub lh-fc">The payday forecast starts ${FORECAST_MIN_DAYS} days into the month.</p>`;
  const short = f.leftSen < 0;
  return `<details class="lh-fc" id="lmForecast"${forecastOpen ? " open" : ""}>
    <summary><span>Payday forecast<small>${short ? "Short by" : "Left on"} ${shortDate(v.to)}</small></span><b class="${short ? "over" : ""}">${rm(Math.abs(f.leftSen), { whole: true })}</b></summary>
    <dl><div><dt>Can still spend now</dt><dd>${rm(v.freeSen, { whole: true })}</dd></div>
      <div><dt>${f.ahead} more ${f.ahead === 1 ? "day" : "days"} at ${rm(f.paceSen, { whole: true })} a day</dt><dd>−${rm(f.paceSen * f.ahead, { whole: true })}</dd></div></dl>
    <p>An estimate from what you've logged in the ${f.days} days so far. Card rebates aren't counted${realIncome().salaries.some((s) => s.expected) ? ", and a salary not logged yet uses last month's" : ""}.</p>
  </details>`;
}
function noPlan() {
  const state = paydayFacts().state;
  if (state === "pending") return `<section class="lhero" aria-busy="true"><h2 id="lmTitle">This month</h2><p class="lh-sub">Loading your plan…</p></section>`;
  if (state === "failed") return `<section class="lhero"><h2 id="lmTitle">This month</h2><p class="lh-sub">Your plan couldn't be loaded. Check your connection and open Ledger again.</p></section>`;
  return `<section class="lhero"><h2 id="lmTitle">What can we still spend?</h2><p class="lh-sub">Tell Ledger your income and bills once, and it works out what's left each month.</p><div class="actions"><a class="btn" href="#ledger/plan">Set up your plan</a></div></section>`;
}

function bills(v) {
  if (!v.bills.length) return "";
  const due = v.bills.filter((r) => !r.paid);
  return `<section class="panel lm-card" id="lmBills" aria-labelledby="lmbTitle" data-title="Next bills">
    <div class="lhead"><h2 id="lmbTitle">Next bills</h2><span class="note">${due.length ? `${rm(v.toPaySen)} still to pay` : ""}</span></div>
    ${due.length ? `<div class="lpbl">${due.slice(0, BILLS).map((r) => billRow(r)).join("")}</div>` : `<p class="note">Every bill this month is paid.</p>`}
    <a class="lgo" href="#ledger/plan">${due.length > BILLS ? `${due.length - BILLS} more to pay` : "All bills"} →</a>
  </section>`;
}

// What each rebate card is giving: this statement's estimate, and what came in for the last one.
function rebates() {
  const day = ctx.today(), rows = [];
  for (const a of ctx.accounts().filter((x) => x.type === "credit_card")) {
    const v = cycleView(a, { programs: ctx.programs(), cycles: ctx.cycles(), txns: ctx.txns(), day });
    if (!v.program) continue;
    const last = rebateHistory(a, { cycles: ctx.cycles(), rebates: ctx.rebates(), txns: ctx.txns() })[0];
    const hold = v.rebate.tier > 0 && v.daysLeft >= 0 && v.daysLeft <= HOLD_DAYS && v.balanceSen + v.owedSen > v.safeSen;
    rows.push(`<div class="lm-reb"><span class="lpbn"><b>${esc(a.name)}</b><small>Estimated · statement ${shortDate(v.cycle.statement)}</small></span><b class="lpba">${rm(v.rebate.totalSen, { whole: true })}</b></div>
      ${last && last.status !== "none" ? `<div class="lm-reb"><span class="lpbn"><b>${shortDate(last.statement)} statement</b><small class="${last.status === "credited" || last.status === "more" ? "ok" : last.status === "waiting" ? "" : "over"}">${rebateWord(last)}</small></span><b class="lpba">${rm(last.creditedSen || last.expectedSen || 0, { whole: true })}</b></div>` : ""}
      ${hold ? `<p class="lwarn">Paying more than <b class="in">${rm(v.safeSen)}</b> before ${shortDate(v.cycle.statement)} lowers your rebate tier. Pay the rest after it, by ${shortDate(v.cycle.due)}.</p>` : ""}`);
  }
  return rows.length ? `<section class="panel lm-card" aria-labelledby="lmrTitle" data-title="Card rebates">
    <div class="lhead"><h2 id="lmrTitle">Card rebates</h2></div>${rows.join("")}<a class="lgo" href="#ledger/cards">Cards and rebate history →</a></section>` : "";
}
/** "Credited 23 Nov", "RM6 short · 23 Sep"… for one row of rebateHistory(). */
export function rebateWord(r) {
  if (r.status === "credited") return `Credited ${shortDate(r.at)}`;
  if (r.status === "more") return `Credited ${shortDate(r.at)} · ${rm(r.diffSen)} more than expected`;
  if (r.status === "short") return `${rm(-r.diffSen)} short · ${shortDate(r.at)}`;
  if (r.status === "missing") return "Not on the next statement";
  return r.status === "waiting" ? "Expected on the next statement" : "No rebate due";
}
