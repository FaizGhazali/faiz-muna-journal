// Ledger → Cards drawn one card at a time (cards-revamp handoff, 23 Dec 2026): the wallet (picker, the all-cards menu
// with subtotals and dates) and the picked card's detail (hero over the skyline, its four actions, cashback or the next
// statement). Builds HTML only: ledgerui.js gathers the data, draws it into #ledgerCardsSide / #ledgerCards and wires
// the buttons (data-lsel picks, data-limport / data-lcheck / data-lrules / data-lreview act on the picked card).
// The rules for what's picked and what the hero says are pure in logic/cardview.js.
import { esc } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { rm, shortDate, computeRebate, tierLabel, countsForRebate, catName } from "../../logic/ledger.js";
import { monthName } from "../../logic/moneyplan.js";
import { tierMarks } from "../../logic/cardview.js";
import { statementLines, lastImportDate, ESTIMATE_NOTE } from "./accounts.js";
import { cashbackProgress, cashbackDetails } from "./cashback.js";

// Three card pictures (decoration only, nothing about the bank), picked by the card's id so a card keeps its own.
const ART = 3;
const artOf = (id) => [...String(id)].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % ART;
const art = (id) => `<span class="lcv-art" data-art="${artOf(id)}" aria-hidden="true"></span>`;
const money = (sen) => esc(rm(sen));

// The few words each card says in the picker and the menu: amount and when.
function short(s, mainName) {
  if (s.kind === "due") return { amt: rm(s.sen), when: `Due ${shortDate(s.due)}` };
  if (s.kind === "overdue") return { amt: rm(s.sen), when: `Overdue since ${shortDate(s.due)}`, over: true };
  if (s.kind === "credit") return { amt: `${rm(s.sen)} CR`, when: "In credit" };
  if (s.kind === "paid") return { amt: "Paid", when: `${shortDate(s.statement)} statement` };
  if (s.kind === "shared") return { amt: "", when: mainName ? `Shares ${mainName}` : "Shares a main card" };
  return { amt: "–", when: "No statement" };
}

/** The wallet: c = { list: [{ a, state, mainName, sub }], sel, day, sum (walletSummary), futureSen, cache, dates, menuOpen,
 *  adding (the add-card form is open, so its button steps aside) } */
export function walletHtml(c) {
  const n = c.list.length, label = `${n} ${n === 1 ? "card" : "cards"}`;
  const pick = c.list.map(({ a, state, mainName, sub }) => {
    const w = short(state, mainName), on = a.id === c.sel;
    return `<button type="button" class="lcv-pick" data-lsel="${esc(a.id)}" aria-pressed="${on}"${on ? ' aria-current="true"' : ""}>
      ${art(a.id)}<span class="lcv-pname"><b>${esc(a.name)}</b><small>${esc(sub)}</small></span>
      <span class="lcv-pamt"><b>${esc(w.amt)}</b><small class="${w.over ? "over" : ""}">${esc(w.when)}</small></span></button>`;
  }).join("");
  const menuList = c.list.map(({ a, state, mainName }) => {
    const w = short(state, mainName);
    return `<li><button type="button" data-lsel="${esc(a.id)}" aria-pressed="${a.id === c.sel}"><span><b>${esc(a.name)}</b><small class="${w.over ? "over" : ""}">${esc(w.when)}</small></span><b>${esc(w.amt)}</b></button></li>`;
  }).join("");
  return `<aside class="lcv-wallet" aria-labelledby="lcvWalletTitle" data-title="My cards">
    <div class="lcv-top"><h2 id="lcvWalletTitle">My cards</h2><small class="note">${label}</small>
      <button type="button" class="lcv-allbtn" id="lcvAll" aria-expanded="${!!c.menuOpen}" aria-controls="lcvMenu">Cards (${n}) ${ico("down")}</button>
      ${c.adding ? "" : `<button type="button" class="lcv-add" data-laddcard>${ico("plus")} Add card</button>`}</div>
    <div class="lcv-picker" role="group" aria-label="Pick a card">${pick}</div>
    <div class="lcv-menu${c.menuOpen ? " open" : ""}" id="lcvMenu">
      <ul class="lcv-mlist" aria-label="All cards">${menuList}</ul>
      ${summaryHtml(c)}
      ${datesHtml(c.dates)}
    </div>
  </aside>`;
}

// What's left to pay on every statement together; a partial subtotal names the cards it leaves out.
function summaryHtml({ sum, futureSen, cache }) {
  const left = sum.leftSen;
  return `<section class="lcv-sum" aria-label="All cards together">
    <small>${sum.overdue ? "Left to pay, some overdue" : "Left to pay on statements"}${sum.estimate && left ? " · Estimated" : ""}</small>
    <p class="lcv-sumamt">${left == null ? "–" : money(left)}</p>
    <small>${sum.statements} ${sum.statements === 1 ? "statement" : "statements"}${sum.firstDue ? ` · first due ${shortDate(sum.firstDue)}` : ""}</small>
    ${sum.missing.length ? `<p class="note">Leaves out ${esc(sum.missing.join(", "))}: no statement or balance yet.</p>` : ""}
    <dl class="lcv-sumrows">
      <div data-amt="total"><dt>Total card balance</dt><dd>${sum.totalSen == null ? "–" : `${money(Math.abs(sum.totalSen))}${sum.totalSen < 0 ? " CR" : ""}`}</dd></div>
      <div data-amt="total"><dt>Net unbilled</dt><dd>${sum.unbilledSen == null ? "–" : money(sum.unbilledSen)}</dd></div>
      ${futureSen ? `<div data-amt="future"><dt>Future instalments &amp; PayLater <small>not in the total</small></dt><dd>${money(futureSen)}</dd></div>` : ""}
    </dl>
    ${cache ? `<p class="note" role="status">Estimated from saved data.</p>` : ""}
    <button type="button" class="lcv-import" data-limport="">${ico("upload")} Import a statement</button>
  </section>`;
}

function datesHtml(rows) {
  if (!rows) return "";
  const event = (r) => r.kind === "due" ? `${rm(r.sen)} ${r.overdue ? "overdue" : "due"}` : r.kind === "statement" ? "Statement closes" : "Next payment due";
  return `<section class="lcv-dates" aria-labelledby="lcvDatesTitle"><h3 id="lcvDatesTitle">Upcoming dates</h3>
    ${rows.length ? `<ul class="lc-dlist">${rows.map((r) => {
      const d = new Date(`${r.date}T00:00:00`);
      return `<li class="${r.overdue ? "over" : ""}"><time class="lc-day" datetime="${r.date}"><b>${d.getDate()}</b> <small>${d.toLocaleDateString("en-GB", { month: "short" })}</small></time>
        <span><b>${esc(event(r))}</b>${r.who ? `<small>${esc(r.who)}</small>` : ""}</span></li>`;
    }).join("")}</ul>` : `<p class="note">No dates coming up.</p>`}</section>`;
}

/** The picked card. c = { a, sub, debt, state, mainName, v (cycleView), lastLine, history, topUp, eligible, groupName, shopName (a txn's shop as safe HTML, by the name shown first), open } */
export function detailHtml(c) {
  const { a, v } = c;
  return `<article class="lcv-detail" aria-labelledby="lcvName" data-card="card:${esc(a.id)}">
    ${heroHtml(c)}
    <div class="lcv-acts" role="group" aria-label="${esc(a.name)}">
      <button type="button" class="primary" data-limport="${esc(a.id)}">${ico("upload")} Import statement</button>
      <button type="button" data-lcheck="${esc(a.id)}">${ico("check")} Check balance</button>
      <button type="button" data-lrules="${esc(a.id)}">${ico("sliders")} Rules</button>
      <button type="button" data-lreview="${esc(a.id)}" aria-label="Transactions and cashback eligibility">${ico("receipt")} Transactions</button>
    </div>
    ${v.program ? rewardsHtml(c) : nextHtml(c)}
  </article>`;
}

function heroHtml({ a, sub, debt, state: s, mainName, lastLine, open }) {
  const when = {
    due: `${ico("calendar")} Left to pay by ${shortDate(s.due || "")}`,
    overdue: `${ico("alert")} Overdue since ${shortDate(s.due || "")}`,
    credit: `${ico("ok")} In credit`,
    paid: `${ico("ok")} Nothing left to pay on the ${shortDate(s.statement || "")} statement`,
    shared: `${ico("card")} Shares a balance with ${esc(mainName || "its main card")}`,
    missing: `${ico("file")} Statement missing`,
  }[s.kind];
  const amount = s.kind === "missing" ? `<p class="lcv-amt lcv-none" aria-label="Not known">–</p>`
    : s.kind === "shared" ? ""
    : `<p class="lcv-amt" data-money><span>RM</span>${esc(rm(s.sen).replace(/^RM/, ""))}${s.kind === "credit" ? " <span>CR</span>" : ""}</p>`;
  const lines = statementLines(debt);
  const bdOpen = open.has(`bd:${a.id}`);
  const breakdown = lines.length ? `<details class="lcv-bd" data-lkeep="bd:${esc(a.id)}"${bdOpen ? " open" : ""}><summary>View breakdown ${ico("down")}</summary>
      <div class="lcv-bdbody">
        ${lines.map((r) => `<div class="lcv-line${r.sum ? " sum" : ""}"${r.balance ? ' data-amt="total"' : ""}><span>${esc(r.label)}</span><b>${money(r.sen)}</b></div>`).join("")}
        ${debt.last?.rebateSen ? cashbackDetails(debt.last.credits, `${rm(debt.last.rebateSen)} cashback applied`) : ""}
        ${debt.last?.rebateSen ? `<p class="note">Ledger applies cashback to the unpaid statement first. Confirm the amount with your bank before paying.</p>` : ""}
        ${debt.estimate ? `<p class="note">${ESTIMATE_NOTE}</p>` : ""}
        ${lastLine}
        <p class="note">${debt.basis === "snapshot" ? "From the balance you checked on Accounts" : "From your statements and what's logged since"}${debt.lastImport ? ` · imported ${esc(lastImportDate(debt))}` : ""}</p>
      </div></details>` : "";
  return `<div class="lcv-hero" data-state="${s.kind}">
    <div class="lcv-scene" aria-hidden="true"></div>
    <div class="lcv-copy">
      <h2 id="lcvName">${esc(a.name)}</h2>
      <small class="lcv-sub">${esc(sub)}</small>
      <p class="lcv-when">${when}</p>
      ${amount}
      ${s.kind === "missing" ? `<p class="lcv-hint">Import a statement to see what's left to pay.</p>`
        : s.kind === "shared" ? `<p class="lcv-hint">Its spending is in the main card's balance, so it isn't added twice.</p>`
        : s.estimate ? `<p class="lcv-hint">Estimated · Check with your bank</p>` : ""}
      ${breakdown}
    </div>
  </div>`;
}

const cycleLine = (v, past = false) => `${shortDate(v.cycle.start)} – ${shortDate(v.cycle.statement)}${past ? "" : ` · Due ${shortDate(v.cycle.due)}`}`;

function nextHtml({ a, v, history }) {
  return `<section class="panel lcv-panel" aria-labelledby="lcvNext">
    <h2 id="lcvNext">Next statement · ${shortDate(v.cycle.statement)}</h2>
    <p class="note">${cycleLine(v)}</p>
    <div class="lcv-metrics"><div data-amt="total"><small>${v.balanceSen < 0 ? "In credit" : "Cycle balance"}</small><b>${money(Math.abs(v.balanceSen))}</b></div></div>
    <p class="note">Assumes the previous statement is settled after credits. Add this card's rates and caps to track cashback.</p>
    <div class="actions"><button type="button" data-lrules="${esc(a.id)}">${ico("sliders")} Set up cashback</button></div>
    ${history}
  </section>`;
}

function rewardsHtml({ a, reward: v, statements, status, history, topUp, eligible, groupName, shopName, open }) {
  const past = v.cycle.statement !== statements[0];
  const picker = `<div class="lcv-cycle"><select id="lcvCycle" aria-label="Cashback statement month">
    ${statements.map((d, i) => `<option value="${i ? esc(d) : ""}"${d === v.cycle.statement ? " selected" : ""}>${i ? "" : "Now · "}${monthName(d.slice(0, 7))}</option>`).join("")}
    </select><span class="note">${cycleLine(v, past)}</span></div>`;
  if (past && (!v.program || !v.txns.length)) return `<section class="panel lcv-panel" aria-labelledby="lcvReward">
    <h2 id="lcvReward">Cashback progress</h2>${picker}
    <p class="note">${v.program ? "No transactions recorded for this cycle." : "No cashback rules for this cycle."}</p>
    ${status ? `<p class="lcv-gap">${esc(status)}</p>` : ""}${history}</section>`;
  const p = v.program, r = v.rebate, basis = p.qualifier === "statement_balance" ? "Statement balance" : "Cycle spending";
  const marks = tierMarks(p, r.qualifierSen);
  // At a tier that pays nothing, each group shows what the first paying tier would give, labelled so: never as earned.
  const belowTier = !p.tiers[r.tier].rates.length && v.next && p.qualifier === "statement_balance";
  const preview = !past && belowTier;
  const gs = eligible(belowTier ? computeRebate(p, { txns: v.txns, balanceSen: p.tiers[v.next.tier].minSen }) : r);
  // Keep the category breakdown for closed zero-tier months without showing hypothetical rewards.
  if (past && belowTier) gs.groups = gs.groups.map(g => ({ ...g, cappedSen: 0, finalSen: 0, capUse: 0 }));
  const howOpen = open.has(`how:${a.id}`);
  const track = marks ? `<div class="lcv-track" role="img" aria-label="${basis} ${rm(r.qualifierSen)}. Tiers start at ${marks.marks.map((m) => `${rm(m.minSen, { whole: true })} (${m.label})`).join(" and ")}.">
      <div class="lcv-rail"><i style="width:${marks.fill}%"></i>${marks.marks.map((m) => `<em class="${m.reached ? "on" : ""}" style="left:${m.at}%"></em>`).join("")}</div>
      <div class="lcv-scale" aria-hidden="true"><b style="left:0">RM0</b>${marks.marks.map((m) => `<b style="left:${m.at}%">${rm(m.minSen, { whole: true })}<small>${esc(m.label)}</small></b>`).join("")}</div>
    </div>` : "";
  return `<section class="panel lcv-panel" aria-labelledby="lcvReward">
    <div class="lcv-ptop"><h2 id="lcvReward">Cashback progress</h2><span class="lcv-chip">${esc(r.tierLabel)} tier</span></div>
    ${picker}
    <div class="lcv-metrics">
      <div data-amt="total"><small>${v.balanceSen < 0 ? "In credit" : "Cycle balance"}</small><b>${money(Math.abs(v.balanceSen))}</b></div>
      <div><small>${past && !v.estimated ? "Calculated cashback" : "Est. cashback"}</small><b>${money(r.totalSen)}</b></div>
    </div>
    ${track}
    ${past ? `<p class="lcv-gap">${v.estimated ? "Estimated from recorded transactions" : "Calculated from statement activity"}${status ? " · " + esc(status) : ""}</p>` : `
    <p class="lcv-gap"><b>${esc(cashbackProgress(v))}</b>${preview && v.txns.some((t) => t.type === "payment" && t.date <= v.cycle.statement) ? ` Paying before ${shortDate(v.cycle.statement)} lowers the statement balance.` : ""}</p>
    `}
    <ul class="lcv-groups">${gs.groups.map((g) => {
      const full = g.capSen != null && g.cappedSen >= g.capSen;
      const items = v.txns.filter(t => g.cats.includes(t.cat) && countsForRebate(p, t))
        .sort((x, y) => y.date.localeCompare(x.date));
      const net = items.reduce((sum, t) => sum + t.amountSen, 0);
      return `<li class="lcv-group">
        <button type="button" class="lcv-spend-open" aria-haspopup="dialog">
        <span class="lcv-gic${g.id === "petronas" ? "" : " alt"}" aria-hidden="true">${ico(g.id === "petronas" ? "fuel" : "bag")}</span>
        <span class="lcv-gname"><b>${esc(groupName(g))} ${ico("down")}</b><small>${money(g.eligible)} spent</small></span>
        <span class="lcv-gamt"><b>${preview ? `<small>at ${esc(v.next.label)}:</small> ` : ""}${money(g.finalSen)}</b><small>${g.capSen != null ? `${full ? "Cap reached · " : ""}${rm(g.cappedSen)} of ${rm(g.capSen, { whole: true })} cap` : "No cap"}</small></span>
        ${g.capSen != null ? `<span class="lcv-cap" aria-hidden="true"><i style="width:${Math.round(Math.min(1, g.capUse ?? 0) * 100)}%"></i></span>` : ""}
        </button>
        <dialog class="gsheet lcv-popup" aria-label="${esc(groupName(g))} transactions">
          <div class="gsin">
            <div class="lcv-popup-head">
              <div><h2>${esc(groupName(g))}</h2><small>${money(g.eligible)} spent · ${shortDate(v.cycle.start)} – ${shortDate(v.cycle.statement)}</small></div>
              <form method="dialog"><button class="mini" type="submit" autofocus>Close</button></form>
            </div>
            <div class="lcv-popup-body">
        ${items.length ? `<ul class="lcv-spend">${items.map(t => `<li>
          <span>${shopName(t)}<small>${shortDate(t.date)} · ${esc(catName(t.cat))}${t.type === "refund" ? " · Refund" : ""}</small></span>
          <b>${money(t.amountSen)}</b></li>`).join("")}</ul>
          ${net < g.eligible ? '<p class="note">Refunds can only reduce spending to zero within each category.</p>' : ""}`
          : '<p class="note">No eligible transactions this cycle.</p>'}
            </div>
          </div>
        </dialog>
        ${!past && g.id === "petronas" ? topUp(v) : ""}
      </li>`;
    }).join("")}</ul>
    ${!past && p.qualifier === "statement_balance" && r.tier > 0 && v.daysLeft >= 0 ? `<p class="note" data-amt="total">Payment limit to keep this tier before ${shortDate(v.cycle.statement)}: <b>${money(v.safeSen)}</b>. Always meet the bank's statement due date.</p>` : ""}
    ${!past && v.risky.length ? `<p class="note">${ico("alert")} ${v.risky.length} ${v.risky.length === 1 ? "swipe" : "swipes"} near the cut-off may post in the next cycle.</p>` : ""}
    <details class="lcv-more" data-lkeep="how:${esc(a.id)}"${howOpen ? " open" : ""}><summary>How cashback works ${ico("down")}</summary>
      <p class="note">${basis === "Statement balance" ? "The rate depends on the statement balance." : "The rate depends on what you spend in the cycle."}${past ? "" : ` This cycle assumes the previous statement is settled after credits. Next payment due ${shortDate(v.cycle.due)}.`}</p>
      <ul class="lcv-tiers">${p.tiers.map((t, i) => `<li><span>${t.minSen ? `From ${rm(t.minSen, { whole: true })}` : p.tiers[i + 1] ? `Below ${rm(p.tiers[i + 1].minSen, { whole: true })}` : "Any amount"}</span><b>${esc(tierLabel(t))}</b></li>`).join("")}</ul>
      ${gs.groups.length ? `<p class="note">${gs.groups.map((g) => `${esc(groupName(g))}${g.capSen != null ? `: ${rm(g.capSen, { whole: true })} cap` : ""}`).join(" · ")}.</p>` : ""}
      ${p.needsMinPay ? `<p class="note">The bank pays the cashback on the next statement, if at least the minimum is paid on time.</p>` : ""}
    </details>
    ${history}
  </section>`;
}
