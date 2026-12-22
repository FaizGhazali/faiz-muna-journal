// Ledger → Savings goals (#ledger/goals, #ledgerGoals; Dec 2026, Ledger-Complete): Household, Faiz and Muna pools, each
// with its own goals, targets, progress, funding account and history. Both of you see every goal and its history; either
// of you records money in or out of a shared goal with no approval; a personal goal only its owner. A goal is an earmark
// on money in an account: putting in or taking out moves no money by itself. A withdrawal can pay for a purchase (new or
// already logged), in full or in part; then Spending shows the one purchase and the month's budget only the rest.
// Sums: logic/savings.js; writes: money.js.
import { $, esc } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { toast } from "../../core/toast.js";
import { rm, toSen, shortDate, manualTxn, SYSTEM_CATEGORIES, categorise } from "../../logic/ledger.js";
import { REASONS, goalBalance, goalHistory, byPerson, progress, goalsIn, canRecord, canUndo, pools, checkGoal, checkMove, fundedByTxn, checkFunding, purchasesFor } from "../../logic/savings.js";
import { canPayWith } from "../../logic/accounts.js";
import { isKnown, readState, waitingHtml } from "./reads.js";
import { openSheet, closeSheet, sheetHead, sheetBody, sheetOwner } from "./sheet.js";
import * as M from "./money.js";

let ctx, pool = "both", form = null;
const CATS = SYSTEM_CATEGORIES.filter((c) => !c.hidden);
const scopeName = (s) => (s === "both" ? "Household" : M.personName(s));

export function initGoals(c) {
  ctx = c;
  $("ledgerGoals").addEventListener("click", click);
  $("lxSheet").addEventListener("click", sheetClick);
  $("lxSheet").addEventListener("input", sheetInput);
  $("lxSheet").addEventListener("change", sheetInput);
}
const ready = () => isKnown("goals", "moves");
const banks = () => ctx.accounts().filter((a) => a.active !== false && ["bank", "ewallet", "cash", "investment"].includes(a.type));

export function renderGoals() {
  const host = $("ledgerGoals"); if (!host || !ctx?.people().length) return;
  if (!ready()) { host.innerHTML = `<section class="lhero"><h2>Savings goals</h2>${waitingHtml(readState("goals", "moves"), "Your savings goals")}</section>`; return; }
  const v = ctx.monthView(), ps = pools(M.goals, M.moves, { people: ctx.people(), from: v?.from, to: v?.to });
  const p = ps.find((x) => x.id === pool) ?? ps[0];
  const unlinked = M.moves.filter((m) => !m.undone && m.kind === "out" && !m.txn && !m.noPurchase);
  host.innerHTML = `<section class="panel lgo-head" aria-labelledby="lgoTitle">
      <div class="lhead"><h2 id="lgoTitle">Savings goals</h2><a class="mini btn" href="#ledger/plan">Plan</a></div>
      <p class="note">Shared and personal savings are kept apart. Both of you can see every goal and its history. A goal is money set aside inside an account: it isn't a second pile of cash.</p>
      <div class="lgo-pools" role="group" aria-label="Pools">${ps.map((x) => `<button type="button" class="lgo-pool" data-pool="${x.id}" aria-pressed="${x.id === p.id}"><small>${esc(x.name)}</small><b>${rm(x.balanceSen)}</b><small>${x.goals.length} ${x.goals.length === 1 ? "goal" : "goals"}${x.sinceSen ? ` · +${rm(x.sinceSen)} this month` : ""}</small></button>`).join("")}</div>
      <div class="actions"><button type="button" class="primary" data-gnew>${ico("plus")} New goal</button><a class="btn" href="#ledger/monthreview">Monthly review</a></div>
      ${unlinked.length ? `<p class="lwarn calm">${unlinked.length} ${unlinked.length === 1 ? "withdrawal isn't" : "withdrawals aren't"} linked to a purchase yet. They wait in <a href="#ledger/inbox">Review transactions</a>; nothing is counted as spending until you link them.</p>` : ""}
    </section>
    ${p.goals.length ? p.goals.map(goalCard).join("") : `<section class="panel"><p class="note">No ${esc(scopeName(p.id).toLowerCase() === "household" ? "shared" : `${scopeName(p.id)}'s`)} goals yet.</p></section>`}`;
}
function goalCard(g) {
  const bal = goalBalance(g, M.moves), pr = progress(g, bal), who = byPerson(g, M.moves), acct = ctx.accounts().find((a) => a.id === g.account), mine = canRecord(g, M.me());
  return `<section class="panel lgo-goal" data-goal="${esc(g.id)}" aria-labelledby="lgo-${esc(g.id)}">
    <div class="lhead"><h2 id="lgo-${esc(g.id)}">${esc(g.name)}</h2><span class="note">${esc(scopeName(g.scope ?? "both"))}</span></div>
    <p class="lgo-bal"><b>${rm(bal)}</b>${g.targetSen ? ` of ${rm(g.targetSen, { whole: true })}` : ""}</p>
    ${pr != null ? `<div class="lbarbg" role="img" aria-label="${Math.round(pr * 100)}% of the target"><i style="width:${Math.round(pr * 100)}%;--c:var(--good)"></i></div>` : ""}
    <p class="note">${acct ? `Kept in ${esc(acct.name)}` : "No account picked"}${g.monthlySen ? ` · ${rm(g.monthlySen)} a month planned` : ""}${Object.keys(who).length ? ` · ${Object.entries(who).map(([p, x]) => `${esc(M.personName(p))} +${rm(x.inSen)}${x.outSen ? ` −${rm(x.outSen)}` : ""}`).join(", ")}` : ""}</p>
    <div class="actions">${mine ? `<button type="button" data-gin="${esc(g.id)}">Add money</button><button type="button" data-gout="${esc(g.id)}">Take money out</button>` : `<span class="note">${esc(M.personName(g.scope))}'s goal: only ${esc(M.personName(g.scope))} records money in or out.</span>`}<button type="button" data-ghist="${esc(g.id)}">History</button>${mine ? `<button type="button" class="mini" data-gedit="${esc(g.id)}">Edit</button>` : ""}</div>
  </section>`;
}
function click(ev) {
  const b = ev.target.closest("button"); if (!b) return;
  if (b.dataset.pool) { pool = b.dataset.pool; renderGoals(); return; }
  if (b.dataset.gnew !== undefined) return openGoal();
  if (b.dataset.gedit) return openGoal(b.dataset.gedit);
  if (b.dataset.gin) return openMove(b.dataset.gin, "in");
  if (b.dataset.gout) return openMove(b.dataset.gout, "out");
  if (b.dataset.ghist) return openHistory(b.dataset.ghist);
}

// ---------- a goal ----------
function openGoal(id = null) {
  const g = id ? M.goals.find((x) => x.id === id) : null;
  form = { kind: "goal", id: id ?? M.draftId("ledgerGoals") };
  const scopes = [["both", "Household (shared)"], ...ctx.people().map((p) => [p.id, `${p.name} (personal)`])];
  openSheet("goals", `${sheetHead(g ? `Edit ${esc(g.name)}` : "New goal")}
    <label>Name<input type="text" id="lgoName" maxlength="40" autocomplete="off" value="${esc(g?.name ?? "")}" placeholder="e.g. Emergency fund"></label>
    <div class="two"><label>Whose<select id="lgoScope"${g ? " disabled" : ""}>${scopes.map(([v, n]) => `<option value="${v}"${(g?.scope ?? pool) === v ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
      <label>Target, RM <small>optional</small><input type="text" id="lgoTarget" inputmode="decimal" value="${g?.targetSen ? (g.targetSen / 100).toFixed(2) : ""}"></label></div>
    <div class="two"><label>Already saved, RM<input type="text" id="lgoStart" inputmode="decimal" value="${g ? ((g.startSen ?? 0) / 100).toFixed(2) : "0.00"}"${g ? " disabled" : ""}></label>
      <label>Each month, RM <small>optional</small><input type="text" id="lgoMonthly" inputmode="decimal" value="${g?.monthlySen ? (g.monthlySen / 100).toFixed(2) : ""}"></label></div>
    <label>Kept in <small>the account the money really sits in</small><select id="lgoAcct"><option value="">Not picked</option>${banks().map((a) => `<option value="${a.id}"${g?.account === a.id ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>
    <p class="note">Ledger then shows this money as set aside in that account, so it isn't counted as cash you can spend.</p>
    <p class="msg" id="lgoMsg" aria-live="polite"></p>
    <div class="actions"><button type="button" class="primary" id="lgoSaveGoal">${g ? "Save" : "Add goal"}</button>${g ? `<button type="button" id="lgoArchive">${g.active === false ? "Bring back" : "Archive"}</button>` : ""}</div>`, { focus: "#lgoName", close: () => { form = null; } });
}
async function saveGoalForm() {
  const v = (id) => $(id).value.trim(), sen = (id) => (v(id) ? toSen(v(id)) : null), was = M.goals.find((x) => x.id === form.id);
  const r = checkGoal({ name: v("lgoName"), scope: was?.scope ?? v("lgoScope"), targetSen: sen("lgoTarget"), startSen: was ? was.startSen ?? 0 : sen("lgoStart") ?? 0, monthlySen: sen("lgoMonthly"), account: v("lgoAcct") || null, startDate: was?.startDate ?? ctx.today() });
  if (!r.ok) { $("lgoMsg").textContent = r.error; return; }
  if (!was && !canRecord(r.goal, M.me())) { $("lgoMsg").textContent = "A personal goal is made by its owner."; return; }
  const body = was ? { name: r.goal.name, targetSen: r.goal.targetSen, monthlySen: r.goal.monthlySen ?? null, account: r.goal.account ?? null } : r.goal;
  try { await M.saveGoal(form.id, body, was ? "Goal saved." : `Added ${r.goal.name}.`); } catch (_) { return; }
  pool = was?.scope ?? r.goal.scope; closeSheet(); ctx.refresh();
}

// ---------- money in or out ----------
/** Add money, or Take money out (with a reason; it can pay for a purchase now or later). */
export function openMove(goalId, kind, { txn = null } = {}) {
  const g = M.goals.find((x) => x.id === goalId); if (!g) return;
  form = { kind: "move", id: M.draftId("ledgerGoalMoves"), goal: goalId, dir: kind, txn };
  const bal = goalBalance(g, M.moves), people = ctx.people().filter((p) => (g.scope ?? "both") === "both" || p.id === g.scope);
  const v = ctx.monthView(), allocs = v ? M.allocations.filter((a) => !a.removed && a.parts?.some((p) => p.dest === `goal:${g.id}`) && a.from <= v.month && (!a.until || a.until >= v.month)) : [];
  openSheet("goals", `${sheetHead(kind === "in" ? `Add money to ${esc(g.name)}` : `Take money out of ${esc(g.name)}`)}
    <p class="note">In the goal now: <b>${rm(bal)}</b>. ${kind === "out" ? "No approval needed. Each withdrawal is kept with its reason, who and when." : ""}</p>
    <div class="two"><label>Amount, RM<input type="text" id="lmAmt" inputmode="decimal" autocomplete="off" placeholder="0.00"></label><label>Day<input type="date" id="lmDate" value="${ctx.today()}" max="${ctx.today()}"></label></div>
    <label>${kind === "in" ? "Put in by" : "Taken out by"}<select id="lmWho">${people.map((p) => `<option value="${p.id}"${p.id === M.me() ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
    ${kind === "out" ? `<div class="chips" role="group" aria-label="Reason">${REASONS.map((r) => `<button type="button" class="chip" data-reason="${esc(r)}" aria-pressed="false">${esc(r)}</button>`).join("")}</div>
      <fieldset><legend>What did it pay for?</legend>
        <label class="check"><input type="radio" name="lmFor" value="later" checked> Decide later <small>(it waits in Review; not counted as spending)</small></label>
        <label class="check"><input type="radio" name="lmFor" value="new"> A new purchase</label>
        <div id="lmNew" hidden><div class="two"><label>Where<input type="text" id="lmWhere" autocomplete="off" placeholder="e.g. Bengkel Ah Seng"></label><label>Category<select id="lmCat">${CATS.map((c) => `<option value="${c.id}"${c.id === "other" ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label></div>
          <div class="two"><label>Paid with<select id="lmPay">${ctx.accounts().filter(canPayWith).map((a) => `<option value="${a.id}"${a.id === g.account ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label><label>Whole purchase, RM <small>if more than this</small><input type="text" id="lmTotal" inputmode="decimal" autocomplete="off"></label></div></div>
        <label class="check"><input type="radio" name="lmFor" value="old"> A purchase already logged</label>
        <div id="lmOld" hidden></div>
      </fieldset>` : allocs.length ? `<label>Counts towards <small>this month's plan</small><select id="lmAlloc"><option value="">Nothing in particular</option>${allocs.map((a) => `<option value="${a.id}">${rm(a.parts.find((p) => p.dest === `goal:${g.id}`).sen)} planned (${esc(a.kind === "once" ? "this month" : "every month")})</option>`).join("")}</select></label>` : ""}
    <label>Note <small>optional</small><input type="text" id="lmNote" maxlength="200" autocomplete="off"></label>
    <dl class="lgafter" id="lmPrev" hidden></dl>
    <p class="msg" id="lmMsg" aria-live="polite"></p>
    <div class="actions"><button type="button" class="primary" id="lmSave">${kind === "in" ? "Add money" : "Take it out"}</button></div>`, { focus: "#lmAmt", close: () => { if (form?.kind === "move") form = null; } });
  if (txn) { sheetBody().querySelector('[name="lmFor"][value="old"]').checked = true; paintFor(); }
}
function paintFor() {
  const pick = sheetBody().querySelector('[name="lmFor"]:checked')?.value;
  $("lmNew").hidden = pick !== "new"; $("lmOld").hidden = pick !== "old";
  if (pick === "old") {
    const amt = toSen($("lmAmt").value), move = { amountSen: Number.isInteger(amt) ? amt : 0, date: $("lmDate").value || ctx.today() }, funded = fundedByTxn(M.moves);
    const list = purchasesFor(move, M.allTxns(), { funded, days: 30 }).slice(0, 8);
    $("lmOld").innerHTML = list.length ? list.map((t) => `<label class="lm-reb check"><input type="radio" name="lmTxn" value="${esc(t.id)}"${t.id === form.txn ? " checked" : ""}><span class="lpbn"><b>${esc(t.merchant || t.raw)}</b><small>${shortDate(t.date)} · ${esc(M.personName(t.spentBy))}${funded[t.id] ? ` · ${rm(funded[t.id])} already from savings` : ""}</small></span><b class="lpba">${rm(t.amountSen)}</b></label>`).join("") : `<p class="note">No purchase within a month of that day. Pick A new purchase, or Decide later.</p>`;
  }
  paintMove();
}
function paintMove() {
  const g = M.goals.find((x) => x.id === form.goal), el = $("lmPrev"); if (!g || !el) return;
  const amt = toSen($("lmAmt").value), bal = goalBalance(g, M.moves);
  if (!(amt > 0)) { el.hidden = true; return; }
  const after = bal + (form.dir === "in" ? amt : -amt), acct = ctx.accounts().find((a) => a.id === g.account);
  const pick = form.dir === "out" ? sheetBody().querySelector('[name="lmFor"]:checked')?.value : "";
  const total = pick === "new" && $("lmTotal").value.trim() ? toSen($("lmTotal").value) : amt;
  el.hidden = false;
  el.innerHTML = `<div><dt>${esc(g.name)}</dt><dd>${rm(bal)} → <b class="${after < 0 ? "over" : ""}">${rm(after)}</b></dd></div>
    ${acct ? `<div><dt>Set aside in ${esc(acct.name)}</dt><dd>${form.dir === "in" ? "+" : "−"}${rm(amt)}</dd></div>` : ""}
    ${pick === "new" && total > 0 ? `<div><dt>Spending</dt><dd>one purchase of ${rm(total)}</dd></div><div><dt>This month's budget</dt><dd>${total > amt ? `−${rm(total - amt)} (the rest)` : "unchanged"}</dd></div>` : ""}
    ${form.dir === "out" && pick !== "new" ? `<div><dt>Bank balance</dt><dd>unchanged until the money is spent</dd></div>` : ""}`;
}
async function saveMoveForm() {
  const g = M.goals.find((x) => x.id === form.goal), body = sheetBody();
  const f = { kind: form.dir, amountSen: toSen($("lmAmt").value), date: $("lmDate").value, person: $("lmWho").value, reason: body.querySelector('[data-reason][aria-pressed="true"]')?.dataset.reason ?? "", note: $("lmNote").value.trim(), alloc: $("lmAlloc")?.value || null };
  const r = checkMove(f, g, M.moves, { me: M.me(), day: ctx.today() }), msg = (t) => { $("lmMsg").textContent = t; };
  if (!r.ok) return msg(r.error);
  const m = r.move; let newTxn = null, account = null;
  const pick = form.dir === "out" ? body.querySelector('[name="lmFor"]:checked')?.value : "";
  if (pick === "new") {
    const where = $("lmWhere").value.trim(), total = $("lmTotal").value.trim() ? toSen($("lmTotal").value) : m.amountSen;
    account = ctx.accounts().find((a) => a.id === $("lmPay").value);
    if (!where) return msg("Type where it was bought.");
    if (!account) return msg("Pick what it was paid with.");
    if (!Number.isInteger(total) || total < m.amountSen) return msg("The whole purchase can't be less than what savings paid.");
    const rr = categorise(where, []);
    m.txn = `${form.id}_buy`; m.fundSen = m.amountSen;
    newTxn = manualTxn(account, { spentBy: M.me(), date: m.date, amount: (total / 100).toFixed(2), type: "purchase", raw: where, cat: $("lmCat").value, merchant: rr.merchant || where }, Date.now());
  }
  if (pick === "old") {
    const tid = body.querySelector('[name="lmTxn"]:checked')?.value, t = tid && M.allTxns().find((x) => x.id === tid);
    if (!t) return msg("Pick the purchase it paid for, or Decide later.");
    const ok = checkFunding(t, m.amountSen, { funded: fundedByTxn(M.moves) });
    if (!ok.ok) return msg(ok.error);
    m.txn = t.id; m.fundSen = m.amountSen;
  }
  $("lmSave").disabled = true;
  try { await M.saveMove(form.id, m, { newTxn, account }); } catch (_) { $("lmSave").disabled = false; return; }
  const id = form.id; ctx.refresh();
  openSheet("goals", `${sheetHead(form.dir === "in" ? "Added" : "Taken out")}
    <p role="status">${rm(m.amountSen)} ${form.dir === "in" ? "into" : "out of"} <b>${esc(g.name)}</b>: ${rm(m.beforeSen)} → ${rm(m.afterSen)}.${m.txn ? " Linked to its purchase: Spending shows it once." : form.dir === "out" ? " Not linked to a purchase yet: it waits in Review." : ""}</p>
    <div class="actions"><button type="button" class="primary" data-lxclose>Done</button><button type="button" data-gundo="${esc(id)}">Undo</button><button type="button" data-ghist="${esc(g.id)}">History</button></div>`);
  form = { kind: "moved", id };
}

// ---------- history ----------
export function openHistory(goalId, { person = "", kind = "" } = {}) {
  const g = M.goals.find((x) => x.id === goalId); if (!g) return;
  form = { kind: "history", goal: goalId, person, dir: kind };
  const rows = goalHistory(g, M.moves, { person, kind }), people = ctx.people();
  const txnOf = (id) => M.allTxns().find((t) => t.id === id);
  openSheet("goals", `${sheetHead(`${esc(g.name)}: history`)}
    <p class="note">${esc(scopeName(g.scope ?? "both"))} · in it now <b>${rm(goalBalance(g, M.moves))}</b>. Undone entries stay, marked undone.</p>
    <div class="two"><label>Who<select id="lhPerson"><option value="">Both of you</option>${people.map((p) => `<option value="${p.id}"${p.id === person ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
      <label>Show<select id="lhKind"><option value="">Everything</option><option value="in"${kind === "in" ? " selected" : ""}>Contributions</option><option value="out"${kind === "out" ? " selected" : ""}>Withdrawals</option></select></label></div>
    <div class="lpbl">${rows.length ? rows.map((m) => { const t = m.txn && txnOf(m.txn); return `<div class="lm-reb lgo-move${m.undone ? " undone" : ""}"><span class="lpbn"><b>${m.kind === "in" ? "Contribution" : `Withdrawal${m.reason ? `: ${esc(m.reason)}` : ""}`}${m.undone ? " (undone)" : ""}</b>
      <small>${shortDate(m.date)} · ${esc(M.personName(m.person))}${m.by && m.by !== m.person ? `, recorded by ${esc(M.personName(m.by))}` : ""} · ${rm(m.beforeSen)} → ${rm(m.afterSen)}${t ? ` · paid for ${esc(t.merchant || t.raw)} (${rm(t.amountSen)})` : m.kind === "out" && !m.noPurchase ? " · not linked yet" : ""}${m.note ? ` · ${esc(m.note)}` : ""}</small></span>
      <b class="lpba">${m.kind === "in" ? "+" : "−"}${rm(m.amountSen)}</b>
      ${canUndo(m, M.me()) ? `<button type="button" class="mini" data-gundo="${esc(m.id)}">Undo</button>` : ""}${!m.undone && m.kind === "out" && !m.txn && canRecord(g, M.me()) ? `<button type="button" class="mini" data-glink="${esc(m.id)}">Link</button>` : ""}${!m.undone && m.txn && canRecord(g, M.me()) ? `<button type="button" class="mini" data-gunlink="${esc(m.id)}">Unlink</button>` : ""}</div>`; }).join("") : `<p class="note">Nothing here${person || kind ? " with these filters" : " yet"}.</p>`}</div>`, { close: () => { if (form?.kind === "history") form = null; } });
}

// ---------- linking a withdrawal to spending ----------
export function openLink(moveId) {
  const m = M.moves.find((x) => x.id === moveId); if (!m) { toast("That withdrawal isn't there any more."); return; }
  const g = M.goals.find((x) => x.id === m.goal), funded = fundedByTxn(M.moves);
  form = { kind: "link", move: moveId, id: `${moveId}_buy` };
  const list = purchasesFor(m, M.allTxns(), { funded, days: 30 }).slice(0, 8);
  openSheet("goals", `${sheetHead("Link to spending")}
    <p>${rm(m.amountSen)} taken out of <b>${esc(g?.name ?? "a goal")}</b> on ${shortDate(m.date)}${m.reason ? ` for ${esc(m.reason.toLowerCase())}` : ""}.</p>
    <p class="note">Linking never adds a second expense. The purchase stays one item in Spending; savings pay their part and the month's budget the rest.</p>
    <fieldset><legend>Which purchase?</legend>
      ${list.map((t) => `<label class="lm-reb check"><input type="radio" name="llPick" value="${esc(t.id)}"><span class="lpbn"><b>${esc(t.merchant || t.raw)}</b><small>${shortDate(t.date)} · ${esc(M.personName(t.spentBy))}${t.amountSen === m.amountSen ? " · same amount" : ""}</small></span><b class="lpba">${rm(t.amountSen)}</b></label>`).join("")}
      <label class="check"><input type="radio" name="llPick" value="new"> Add a new purchase</label>
      <div id="llNew" hidden><div class="two"><label>Where<input type="text" id="llWhere" autocomplete="off"></label><label>Category<select id="llCat">${CATS.map((c) => `<option value="${c.id}"${c.id === "other" ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label></div>
        <div class="two"><label>Paid with<select id="llPay">${ctx.accounts().filter(canPayWith).map((a) => `<option value="${a.id}"${a.id === g?.account ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label><label>Whole purchase, RM<input type="text" id="llTotal" inputmode="decimal" value="${(m.amountSen / 100).toFixed(2)}"></label></div></div>
      <label class="check"><input type="radio" name="llPick" value="none"> It wasn't for a purchase <small>(e.g. moved to another account: use Transfer for that)</small></label>
    </fieldset>
    <label>Savings paid, RM<input type="text" id="llFund" inputmode="decimal" value="${(m.amountSen / 100).toFixed(2)}"></label>
    <p class="msg" id="llMsg" aria-live="polite"></p>
    <div class="actions"><button type="button" class="primary" id="llSave">Link</button><button type="button" data-lxclose>Decide later</button></div>`, { close: () => { if (form?.kind === "link") form = null; } });
}
async function saveLink() {
  const m = M.moves.find((x) => x.id === form.move), body = sheetBody(), msg = (t) => { $("llMsg").textContent = t; };
  const pick = body.querySelector('[name="llPick"]:checked')?.value, fund = toSen($("llFund").value);
  if (!pick) return msg("Pick a purchase, Add a new purchase, or It wasn't for a purchase.");
  if (pick === "none") { await M.linkMove(m, { noPurchase: true }).catch(() => {}); closeSheet(); ctx.refresh(); return; }
  if (!Number.isInteger(fund) || fund <= 0 || fund > m.amountSen) return msg(`Savings paid between RM0.01 and ${rm(m.amountSen)}.`);
  let txn = pick, newTxn = null;
  if (pick === "new") {
    const where = $("llWhere").value.trim(), total = toSen($("llTotal").value), a = ctx.accounts().find((x) => x.id === $("llPay").value);
    if (!where) return msg("Type where it was bought.");
    if (!a) return msg("Pick what it was paid with.");
    if (!Number.isInteger(total) || total < fund) return msg("The whole purchase can't be less than what savings paid.");
    const r = categorise(where, []);
    txn = form.id; newTxn = manualTxn(a, { spentBy: M.me(), date: m.date, amount: (total / 100).toFixed(2), type: "purchase", raw: where, cat: $("llCat").value, merchant: r.merchant || where }, Date.now());
  } else {
    const ok = checkFunding(M.allTxns().find((t) => t.id === pick), fund, { funded: fundedByTxn(M.moves), moveSen: m.amountSen });
    if (!ok.ok) return msg(ok.error);
  }
  try { await M.linkMove(m, { txn, fundSen: fund, newTxn }); } catch (_) { return; }
  closeSheet(); ctx.refresh();
}

async function sheetClick(ev) {
  if (sheetOwner() !== "goals" || !form) return;
  const b = ev.target.closest("button"); if (!b) return;
  if (b.id === "lgoSaveGoal") return saveGoalForm();
  if (b.id === "lgoArchive") { const g = M.goals.find((x) => x.id === form.id); await M.saveGoal(g.id, { active: g.active === false }, g.active === false ? "Goal is back." : "Goal archived. Its history stays.").catch(() => {}); closeSheet(); ctx.refresh(); return; }
  if (b.dataset.reason) { sheetBody().querySelectorAll("[data-reason]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); return; }
  if (b.id === "lmSave") return saveMoveForm();
  if (b.id === "llSave") return saveLink();
  if (b.dataset.ghist) return openHistory(b.dataset.ghist);
  if (b.dataset.glink) return openLink(b.dataset.glink);
  if (b.dataset.gunlink) { const m = M.moves.find((x) => x.id === b.dataset.gunlink); if (m) { await M.unlinkMove(m).catch(() => {}); ctx.refresh(); openHistory(m.goal, form.kind === "history" ? { person: form.person, kind: form.dir } : {}); } return; }
  if (b.dataset.gundo) {
    const m = M.moves.find((x) => x.id === b.dataset.gundo); if (!m) return;
    b.disabled = true;
    try { await M.undoMove(m, { deleteTxn: m.newTxn ? m.txn : null }); } catch (_) { b.disabled = false; return; }
    ctx.refresh(); openHistory(m.goal);
  }
}
function sheetInput(ev) {
  if (sheetOwner() !== "goals" || !form) return;
  if (form.kind === "move") { if (ev.target.name === "lmFor" || (ev.target.id === "lmDate" && ev.type === "change")) paintFor(); else paintMove(); }
  if (form.kind === "history" && (ev.target.id === "lhPerson" || ev.target.id === "lhKind")) openHistory(form.goal, { person: $("lhPerson").value, kind: $("lhKind").value });
  if (form.kind === "link" && ev.target.name === "llPick") { $("llNew").hidden = ev.target.value !== "new"; const t = M.allTxns().find((x) => x.id === ev.target.value), m = M.moves.find((x) => x.id === form.move); if (t && m) $("llFund").value = (Math.min(m.amountSen, t.amountSen) / 100).toFixed(2); }
}
export function goalsChanged() { if (sheetOwner() === "goals" && form?.kind === "history") openHistory(form.goal, { person: form.person, kind: form.dir }); }
/** For Add spending's "Pay part from savings": goals this person may take from, with what's in each. */
export const fundingGoals = () => M.goals.filter((g) => g.active !== false && canRecord(g, M.me())).map((g) => ({ id: g.id, name: g.name, scope: g.scope ?? "both", balanceSen: goalBalance(g, M.moves) })).filter((g) => g.balanceSen > 0);
