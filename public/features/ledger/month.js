// Ledger → This month (#ledger, section #ledgerMonth): can we spend this? What's left and per day, the payday forecast,
// Add spending, the next unpaid bills and what the cards are giving back. The household's numbers only (decided by Faiz
// 22 Dec 2026: no spending per person here; that's the Spending tab). The last few items under it are #ledgerList.
// Sums: planView() through plan.js, and logic/ledgertabs.js.
import { cashbackDetails, cashbackProgress } from "./cashback.js";
import { $, esc } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { rm, shortDate, cycleView } from "../../logic/ledger.js";
import { payForecast, rebateHistory, FORECAST_MIN_DAYS } from "../../logic/ledgertabs.js";
import { monthView, billsView, noPlanYet, realIncome, billRow, planClick, planState } from "./plan.js";
import { moneyState, readState, isKnown, waitingHtml } from "./reads.js";

const BILLS = 3;     // unpaid bills shown before "All bills"
const HOLD_DAYS = 3; // "hold big payments" shows this close to the statement date
let ctx, forecastOpen = false;

// Two mounts (the desktop frame's stacks): #ledgerMonth = what needs you (unsent items, the guide, what's left, Add
// spending, the next bills; the recent items follow as #ledgerList), #ledgerMonthSide = the plan against cash, the
// payday forecast, rebates and review. Under 960 px the side simply follows the main one.
export function initMonth(c) {
  ctx = c;
  for (const host of [$("ledgerMonth"), $("ledgerMonthSide")]) {
    host.addEventListener("click", (ev) => {
      const b = ev.target.closest("button"); if (!b) return;
      if (b.dataset.lp) planClick(b);
      else ctx.guideClick?.(b);
    });
    host.addEventListener("toggle", (ev) => { if (ev.target.id === "lmForecast") forecastOpen = ev.target.open; }, true);
  }
}

export function renderMonth() {
  const host = $("ledgerMonth"), side = $("ledgerMonthSide"); if (!host || !ctx.people().length) return;
  const v = monthView(), add = ctx.accounts().length ? `<button type="button" class="primary lm-add" data-lgadd aria-haspopup="dialog">${ico("plus")} Add spending</button>` : "";
  host.innerHTML = `${ctx.outbox()}${ctx.guideCard?.() ?? ""}<div class="lm-lead">${v ? hero(v) : noPlan()}${add}</div>${bills(billsView())}`;
  side.innerHTML = `${cash(v)}${v ? forecast(v) : ""}${rebates()}${review()}`;
}

// Quick review: what's left to answer (Later counted too); hidden only when both are 0 (Ledger-Complete, inbox.js).
function review() {
  const n = ctx.reviewCounts?.();
  if (!n || (!n.open && !n.later)) return "";
  return `<a class="lm-review" href="#ledger/${n.open ? "review" : "inbox"}"><span><b>${n.open ? `${n.open} to review` : "Nothing open"}</b><small>${n.later ? `${n.later} put off for later` : "Quick review: one at a time, pause any time"}</small></span><span aria-hidden="true">›</span></a>`;
}
// The plan's "can still spend" is not cash: the household's real money sits on Accounts. Both side by side, each labelled,
// with how sure the cash figure is. Never a safe-to-spend claim when a balance is unknown.
function cash(v) {
  const c = ctx.cash?.();
  if (!c || !c.any) return "";
  return `<section class="panel lm-card lm-cash" aria-labelledby="lmcTitle" data-title="Cash and plan">
    <div class="lhead"><h2 id="lmcTitle">Plan and cash</h2><a class="note" href="#ledger/accounts">Accounts →</a></div>
    <dl class="lm-cashdl">
      ${v ? `<div data-amt="left"><dt>Plan: can still spend</dt><dd>${rm(v.freeSen)}</dd></div>` : ""}
      <div><dt>Known cash${c.complete ? "" : ` <small>(${c.unknown} not known)</small>`}</dt><dd>${rm(c.cashSen)}</dd></div>
      <div><dt>Set aside and pending</dt><dd>−${rm(c.reservedSen)}</dd></div>
      <div><dt>Due before payday</dt><dd>−${rm(c.dueSen)}</dd></div>
      <div class="tot"><dt>Cash through payday${c.complete ? "" : ", incomplete"}</dt><dd class="${c.afterSen < 0 ? "over" : ""}">${rm(c.afterSen)}</dd></div>
    </dl>
    <p class="note">${c.complete ? "From every account's balance, each bill and card payment once." : "Some balances aren't known yet, so this isn't the full picture."} A credit limit, salary not yet in, a pending rebate and investments are never counted as cash.</p>
  </section>`;
}
function hero(v) {
  const over = v.freeSen < 0, days = `${v.daysLeft} ${v.daysLeft === 1 ? "day" : "days"}`;
  return `<section class="lhero lart" data-art="month" aria-labelledby="lmTitle">
    <h2 id="lmTitle">${ico("wallet")} ${over ? "Over your income by" : "Can still spend"}${v.estimate ? ", estimate" : ""} · ${esc(v.label)}</h2>
    <p class="lh-big${over ? " over" : ""}">${rm(Math.abs(v.freeSen))}</p>
    <dl class="lh-stats">${over ? "" : `<div><dt>Per day</dt><dd>${rm(v.perDaySen)}</dd></div>`}<div><dt>Until payday</dt><dd>${days}</dd></div></dl>
    <p class="lh-sub">${v.estimate ? esc(v.estimate) : v.bills.length ? "This month's bills are already taken out." : `<a href="#ledger/plan">Add your bills</a> so they're taken out too.`}</p>
  </section>`;
}
// Its own card now (beside what's left on a computer, under it on a phone); the sums are unchanged.
function forecast(v) {
  const f = payForecast(v, ctx.today());
  const open = `<section class="panel lm-card lm-fc" id="lmForecastCard" aria-labelledby="lmfTitle" data-title="Payday forecast"><h2 id="lmfTitle">Payday forecast</h2>`;
  if (!f) return `${open}<p class="note">The payday forecast starts ${FORECAST_MIN_DAYS} days into the month.</p></section>`;
  const short = f.leftSen < 0;
  return `${open}
    <p class="lm-fcbig"><small>${short ? "Short by" : "Left on"} ${shortDate(v.to)}</small><b class="${short ? "over" : ""}">${rm(Math.abs(f.leftSen))}</b></p>
    <p class="note">Bills are already included in the plan.</p>
    <details class="lh-fc" id="lmForecast"${forecastOpen ? " open" : ""}>
      <summary><span>How it's calculated</span></summary>
      <dl><div><dt>Can still spend now</dt><dd>${rm(v.freeSen, { whole: true })}</dd></div>
        <div><dt>${f.ahead} more ${f.ahead === 1 ? "day" : "days"} at ${rm(f.paceSen, { whole: true })} a day</dt><dd>−${rm(f.paceSen * f.ahead, { whole: true })}</dd></div></dl>
      <p>An estimate from what you've logged in the ${f.days} days so far. Card rebates aren't counted${realIncome().salaries.some((s) => s.expected) ? ", and a salary not logged yet uses last month's" : ""}.</p>
    </details>
  </section>`;
}
function noPlan() {
  if (!noPlanYet()) { // the plan is only "not there" once the database says so
    const state = planState().plan ? moneyState() : readState("plan");
    return `<section class="lhero"${state === "failed" ? "" : ` aria-busy="true"`}><h2 id="lmTitle">Can still spend</h2>${waitingHtml(state, "Your plan, bills and spending")}</section>`;
  }
  return `<section class="lhero"><h2 id="lmTitle">What can we still spend?</h2><p class="lh-sub">Tell Ledger your income and bills once, and it works out what's left each month.</p><div class="actions"><a class="btn" href="#ledger/plan">Set up your plan</a></div></section>`;
}

function bills(v) {
  if (!v && planState().plan && readState("bills", "paid") === "failed") return `<section class="panel lm-card" id="lmBills" aria-labelledby="lmbTitle" data-title="Next bills"><h2 id="lmbTitle">Next bills</h2>${waitingHtml("failed", "Your bills")}</section>`;
  if (!v?.bills.length) return "";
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
  if (!isKnown("txns", "cycles")) return ""; // the estimate needs the statement's own spending; what's left says why it waits
  for (const a of ctx.accounts().filter((x) => x.type === "credit_card")) {
    const v = cycleView(a, { programs: ctx.programs(), cycles: ctx.cycles(), txns: ctx.txns(), day });
    if (!v.program) continue;
    const last = rebateHistory(a, ctx.rebateFacts())[0];
    const hold = v.rebate.tier > 0 && v.daysLeft >= 0 && v.daysLeft <= HOLD_DAYS && v.balanceSen + v.owedSen > v.safeSen;
    rows.push(`<div class="lm-reb"><span class="lpbn"><b>${esc(a.name)}</b><small>Estimated${readState("txns", "cycles") === "cache" ? " from this phone's copy" : ""} · statement ${shortDate(v.cycle.statement)}</small><small>${esc(cashbackProgress(v))}</small></span><b class="lpba">${rm(v.rebate.totalSen)}</b></div>
      ${last && last.status !== "none" ? cashbackDetails(last.credits, `<span class="lpbn"><b>${shortDate(last.statement)} statement</b><small class="${last.status === "credited" || last.status === "more" ? "ok" : ["waiting", "unknown"].includes(last.status) ? "" : "over"}">${rebateWord(last)}</small></span><b class="lpba">${rebateSen(last)}</b>`, true) : ""}
      ${hold ? `<p class="lwarn">Paying more than <b class="in">${rm(v.safeSen)}</b> before ${shortDate(v.cycle.statement)} lowers your rebate tier. Always meet the bank’s statement due date.</p>` : ""}`);
  }
  return rows.length ? `<section class="panel lm-card" aria-labelledby="lmrTitle" data-title="Cashback progress">
    <div class="lhead"><h2 id="lmrTitle">Cashback progress</h2></div>${rows.join("")}<a class="lgo" href="#ledger/cards">View caps and cashback history →</a></section>` : "";
}
/** The amount beside it: what really came in, or what's expected, said so. */
export const rebateSen = (r, opts) => (r.creditedSen || !r.expectedSen ? rm(r.creditedSen, opts) : `<small class="note">expected</small> ${rm(r.expectedSen, opts)}`);
/** "Credited 23 Nov", "RM6 short · 23 Sep"… for one row of rebateHistory(). */
export function rebateWord(r) {
  if (r.status === "credited") return `Credited ${shortDate(r.at)}`;
  if (r.status === "more") return `Credited ${shortDate(r.at)} · ${rm(r.diffSen)} more than expected`;
  if (r.status === "short") return `${rm(-r.diffSen)} short · ${shortDate(r.at)}`;
  if (r.status === "missing") return "Not on the next statement";
  const sofar = r.creditedSen ? `${rm(r.creditedSen)} came in so far` : "";
  if (r.status === "unknown") return `${sofar ? `${sofar} · ` : ""}${readState("credits") === "pending" ? "Checking what the bank credited" : "Can't check yet: not every credit is loaded"}`;
  return r.status === "waiting" ? sofar || "Expected on the next statement" : "No rebate due";
}
