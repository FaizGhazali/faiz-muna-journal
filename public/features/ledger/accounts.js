// Ledger → Accounts (#ledger/accounts, section #ledgerAccounts; Dec 2026, Ledger-Complete): what you hold and owe, from one
// dated starting balance per account plus every movement after it. Household, Faiz or Muna; Add account, Transfer, Check
// balances and Review transactions; an account's own page (in the sheet) with its history, transfers, checks, corrections,
// earlier starting points, edit and archive. All sums: logic/accounts.js and logic/recovery.js; writes: money.js.
import { $, esc } from "../../core/util.js";
import { cashbackDetails } from "./cashback.js";
import { cardReviewHtml, selectedTotal } from "./cardreview.js";
import { collection, getDocs, query, where } from "../../core/fs.js";
import { ico } from "../../core/icons.js";
import { toast } from "../../core/toast.js";
import { confirmDelete } from "../../core/confirm.js";
import { rm, toSen, shortDate, PRESETS, lastStatement } from "../../logic/ledger.js";
import {
  KINDS, GROUPS, BANK_USES, WALLETS, DENOMINATIONS, countCash, roleOf, groupOf, isDebt, isLiquid, accountBalance, cardDebt, loanState,
  checkAccount, checkCardEdit, cardOpeningDate, newStartingPoint, TRANSFER_KINDS, transferEnds, checkTransfer, sameTransfer, transferPreview, movements,
} from "../../logic/accounts.js";
import { ANSWERS, openSen } from "../../logic/recovery.js";
import { inboxCounts } from "../../logic/recovery.js";
import { openSheet, closeSheet, sheetHead, sheetBody, sheetOwner } from "./sheet.js";
import { isKnown, readState, waitingHtml } from "./reads.js";
import * as M from "./money.js";
import { isSalaryBank, canBeSalaryBank, setSalaryBank } from "./salarybank.js";
import { initCheck, openCheck as showCheck, checkClick, checkInput, checkChanged } from "./checkbal.js";

const SCOPE_KEY = "journal-ledger-scope";
const store = { get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} } };
let ctx, scope = store.get(SCOPE_KEY, "household");
// Forms in the sheet: the id made when it opened (kept through a retry, so a double tap writes once) and what it's about.
let form = null; // { kind: "account" | "cardEdit" | "transfer" | "check" | "fix" | "detail" | "start", id, ... }

const day = () => ctx.today();
const accts = () => ctx.accounts();
const live = () => accts().filter((a) => a.active !== false);
const byId = (id) => accts().find((a) => a.id === id);
const ownerName = (o) => (!o || o === "both" ? "Shared" : M.personName(o));
const money = (sen) => (sen == null ? "Not known" : rm(sen));
const scopes = () => [{ id: "household", name: "Household" }, ...ctx.people().map((p) => ({ id: p.id, name: p.name }))];

export function initAccounts(c) {
  ctx = c;
  const host = $("ledgerAccounts");
  host.addEventListener("click", (ev) => {
    const b = ev.target.closest("button,[data-acct]"); if (!b) return;
    if (b.dataset.scope) { scope = b.dataset.scope; store.set(SCOPE_KEY, scope); renderAccounts(); return; }
    if (b.dataset.lx === "add") return openAddAccount();
    if (b.dataset.lx === "transfer") return openTransfer();
    if (b.dataset.lx === "check") return openCheck();
    if (b.dataset.editCard) return openCardEdit(b.dataset.editCard);
    if (b.dataset.acct) return openAccount(b.dataset.acct);
    if (b.dataset.lx === "later") { toast("Fine. Your accounts stay as they are: carry on whenever you like."); return; }
  });
  initCheck({ ctx, byId, live, ownerName, openFix, statementLines, lastImportDate, ESTIMATE_NOTE, done: () => { if (form?.kind === "check") form = null; } });
  $("lxSheet").addEventListener("click", sheetClick);
  $("lxSheet").addEventListener("input", sheetInput);
  $("lxSheet").addEventListener("change", sheetInput);
}

// ---------- the Accounts home ----------
export function renderAccounts() {
  const host = $("ledgerAccounts"); if (!host || !ctx?.people().length) return;
  if (!scopes().some((s) => s.id === scope)) scope = "household";
  if (!isKnown("accounts")) { host.innerHTML = `<section class="lhero" aria-labelledby="laccTitle"><h2 id="laccTitle">Accounts</h2>${waitingHtml(readState("accounts"), "Your accounts")}</section>`; return; }
  const filter = `<div class="seg lac-scope" role="group" aria-label="Whose accounts">${scopes().map((s) => `<button type="button" data-scope="${s.id}" aria-pressed="${s.id === scope}">${esc(s.name)}</button>`).join("")}</div>`;
  const actions = `<section class="panel lac-actcard" aria-labelledby="lacaTitle" data-title="Account actions"><h2 id="lacaTitle">Account actions</h2><div class="lac-acts">
    <button type="button" class="primary lac-add" data-lx="add">${ico("plus")} Add account</button>
    <button type="button" data-lx="transfer"${live().filter((a) => isLiquid(a)).length ? "" : " disabled"}>${ico("repeat")} Transfer</button>
    <button type="button" data-lx="check"${live().length ? "" : " disabled"}>${ico("check")} Check balances</button>
    <a class="btn" href="#ledger/inbox">${ico("receipt")} Review transactions${reviewBadge()}</a></div></section>`;
  const help = `<nav class="llinks" aria-label="Ledger help"><a href="#ledger/guide"><span><b>Start using Ledger</b><small>The step-by-step guide, any time</small></span><span aria-hidden="true">›</span></a></nav>`;
  // The desktop frame's two stacks (#ledgerAccounts is the grid, so its delegated clicks still reach everything).
  if (!live().length) { host.innerHTML = `<div class="lcol-main">${starting()}</div><div class="lcol-side">${actions}${help}</div>`; return; }
  const p = M.positionFor(scope), waiting = !isKnown("txns", "cycles", "transfers", "adjustments") || !M.olderReady();
  host.innerHTML = `<div class="lcol-main">${summary(p, waiting)}<section class="panel lac-list" aria-labelledby="lacTitle" data-title="Accounts"><div class="lhead"><h2 id="lacTitle">Accounts</h2>${filter}</div>${groups(p)}</section></div>
    <div class="lcol-side">${actions}${cashCard(p)}${otherCard(p)}${help}</div>`;
}
function reviewBadge() {
  if (!isKnown("adjustments", "inbox", "checks")) return "";
  const n = inboxCounts(M.inbox());
  return n.open || n.later ? ` <span class="lbadge">${n.open}${n.later ? ` · ${n.later} later` : ""}</span>` : "";
}
// First visit: start with one balance; everything else can wait (Financial starting point).
function starting() {
  return `<section class="lhero lac-start" aria-labelledby="laccTitle">
    <h2 id="laccTitle">Your financial starting point</h2>
    <p class="lh-sub">Start with <b>one</b> account and what it shows today. Ledger counts from that day on: no old history needed. Leave any balance as "I'll check later" and come back to it.</p>
    <ol class="lac-steps"><li>Add one bank account, wallet or cash, with today's balance.</li><li>Add your cards and loans when you're ready: what's owed today is enough.</li><li>Check balances now and then; Ledger shows what doesn't match.</li></ol>
    <p class="lh-sub">Income and bills are set in <a href="#ledger/plan">Plan</a>. <button type="button" class="linkbtn" data-lx="later">Continue later</button></p>
  </section>`;
}
function summary(p, waiting) {
  const unknown = p.liquidUnknown.length + p.debtUnknown.length, sc = scopes().find((s) => s.id === scope)?.name ?? "";
  const cover = p.rows.filter((r) => r.role !== "pointer").length;
  return `<section class="lhero lart lac-sum" data-art="accounts" aria-labelledby="laccTitle">
    <h2 id="laccTitle">${ico("bank")} ${p.complete ? "Cash after what's due before payday" : "Cash after what's due, from known accounts only"}${waiting ? ", loading" : ""} · ${esc(sc)}</h2>
    <p class="lh-big${p.cashAfterSen < 0 ? " over" : ""}">${rm(p.cashAfterSen)}</p>
    <dl class="lh-stats"><div><dt>Known cash</dt><dd>${rm(p.liquidSen)}</dd></div><div><dt>Set aside and pending</dt><dd>${rm(p.reservedSen + p.holdsSen)}</dd></div></dl>
    <p class="lh-sub">${unknown ? `<b>${unknown}</b> ${unknown === 1 ? "balance isn't" : "balances aren't"} known yet, so this is incomplete. ` : ""}Checked ${p.checked} of ${cover} ${cover === 1 ? "account" : "accounts"}${p.stale.length ? `; ${p.stale.length} not checked in the last 5 weeks` : ""}${p.lastChecked ? `, last on ${shortDate(p.lastChecked)}` : ""}.${p.unsure ? ` ${p.unsure} same-day ${p.unsure === 1 ? "item needs" : "items need"} a look in Review.` : ""}</p>
    ${scope !== "household" && p.shared.length ? `<p class="lh-sub">Shared accounts are listed apart and never added to one person's total.</p>` : ""}
  </section>`;
}
// The side stack: how the cash figure is worked out (every line once), then debts and investments kept apart from it.
function cashCard(p) {
  const line = (l) => `<div><dt>${esc(l.label)}${l.date ? ` <small>(by ${shortDate(l.date)})</small>` : ""}${l.id === "liquid" ? `<small>${l.known} known${l.unknown ? `, ${l.unknown} not known yet and left out` : ""}</small>` : ""}${l.id === "cards" && l.ofSen ? `<small data-amt="total">of ${rm(l.ofSen)} owed on cards in all</small>` : ""}</dt><dd>${l.sen < 0 ? `−${rm(-l.sen)}` : rm(l.sen)}</dd></div>`;
  return `<section class="panel lac-cash" id="lacMath" aria-labelledby="lacmTitle" data-title="Cash through payday"><h2 id="lacmTitle">Cash through payday</h2>
    <dl class="lm-cashdl">${p.lines.map(line).join("")}<div class="tot"><dt>Cash after what's due</dt><dd class="${p.cashAfterSen < 0 ? "over" : ""}">${rm(p.cashAfterSen)}</dd></div></dl>
    <p class="note">Each figure once, from saved records. A credit limit, a future salary, a rebate not yet credited and investments are never counted as cash. What's left of a card's last statement is part of what the card owes, so it's taken off once. Your monthly plan's "can still spend" is a separate measure: it's on This month.</p>
  </section>`;
}
function otherCard(p) {
  return `<section class="panel lac-other" aria-labelledby="lacoTitle" data-title="Other balances"><h2 id="lacoTitle">Other balances</h2>
    <dl class="lac-tiles">
      <div><dt>Card debt</dt><dd>${rm(p.cardDebtSen)}</dd><small>${p.cardDueSen ? `${rm(p.cardDueSen)} due before payday` : "Nothing due before payday"}</small></div>
      <div data-amt="future"><dt>Loans and money owed</dt><dd>${rm(p.otherDebtSen)}</dd><small>${p.loanDueSen ? `${rm(p.loanDueSen)} instalments due` : "Total still owed"}</small></div>
      <div><dt>Set aside</dt><dd>${rm(p.reservedSen)}</dd><small>Savings goals and reserved money</small></div>
      <div><dt>Investments</dt><dd>${rm(p.investSen)}</dd><small>${p.investUnknown.length ? `${p.investUnknown.length} value not known` : "Tracked, not cash"}</small></div>
    </dl>
  </section>`;
}
function groups(p) {
  const by = (g) => p.rows.filter((r) => r.group === g);
  const out = GROUPS.map((g) => { const rows = by(g.id); return rows.length ? `<section class="lac-group" aria-labelledby="lacg-${g.id}"><h3 id="lacg-${g.id}">${esc(g.name)}</h3><div class="lac-rows">${rows.map(row).join("")}</div></section>` : ""; }).join("");
  const shared = p.shared.length ? `<section class="lac-group" aria-labelledby="lacg-shared"><h3 id="lacg-shared">Shared, not in this total</h3><div class="lac-rows">${p.shared.map(row).join("")}</div></section>` : "";
  return out + shared;
}
function row(r) {
  const a = r.a, bits = [ownerName(a.owner)];
  let figure = r.known ? money(r.sen) : "Not known";
  if (r.role === "pointer") figure = `Uses ${esc(byId(a.linkedTo ?? a.supplementaryOf)?.name ?? "another account")}`;
  if (r.bal?.snapshot?.date) bits.push(`from ${shortDate(r.bal.snapshot.date)}`);
  if (a.type === "bank" && a.use && a.use !== "everyday") bits.push(BANK_USES[a.use]);
  if (r.reservedSen) bits.push(`${rm(r.reservedSen)} set aside`);
  if (r.holdSen) bits.push(`${rm(r.holdSen)} pending`);
  if (r.card?.last?.paidSen) bits.push(`${rm(r.card.last.paidSen)} paid`);
  if (r.card?.known && r.card.stmtLeftSen) bits.push(`${rm(r.card.stmtLeftSen)} due ${r.card.due ? shortDate(r.card.due) : ""}`);
  if (r.loan?.nextDue) bits.push(`next ${r.loan.instalmentSen ? rm(r.loan.instalmentSen) : ""} on ${shortDate(r.loan.nextDue)}${r.loan.left != null ? `, ${r.loan.left} left` : ""}`);
  if (r.role !== "pointer") bits.push(r.checkedOn ? `checked ${shortDate(r.checkedOn)}` : r.card?.last ? (r.card.estimate ? "estimated" : "calculated") : "not checked");
  if (a.type === "investment" && a.balance?.valuedOn) bits.push(`valued ${shortDate(a.balance.valuedOn)}`);
  const detail = `<button type="button" class="lp-row lac-row" data-acct="${esc(a.id)}"><span class="lp-main"><span class="lp-line"><b>${esc(a.name)}</b><b class="${r.known ? "" : "muted"}">${figure}</b></span><small>${bits.map(esc).join(" · ")}</small></span><span class="lp-go" aria-hidden="true">›</span></button>`;
  if (!r.card || !M.mayChange(a.owner)) return detail;
  return `<div class="lac-card-row">${detail}<button type="button" class="mini" data-edit-card="${esc(a.id)}" aria-label="Edit ${esc(a.name)}">Edit</button></div>`;
}

// ---------- Add account ----------
const KIND_ORDER = ["bank", "ewallet", "cash", "credit_card", "debit", "loan", "bnpl", "debt", "investment"];
export function openAddAccount(kind = "bank", { after = null } = {}) {
  form = { kind: "account", id: M.draftId("ledgerAccounts"), type: kind, after, saved: null };
  const owners = [...ctx.people().map((p) => `<option value="${p.id}"${p.id === M.me() ? " selected" : ""}>${esc(p.name)}</option>`), `<option value="both">Both of us (shared)</option>`].join("");
  const banks = live().filter((a) => a.type === "bank"), cards = live().filter((a) => a.type === "credit_card" && !a.supplementaryOf);
  const bills = ctx.commitments();
  const k = (list) => `data-k="${list}"`;
  openSheet("accounts", `${sheetHead("Add account")}
    <div class="chips lac-kinds" role="group" aria-label="Kind of account">${KIND_ORDER.map((t) => `<button type="button" class="chip" data-kind="${t}" aria-pressed="${t === kind}">${esc(KINDS[t].name)}</button>`).join("")}</div>
    <label>Nickname<input type="text" id="laName" autocomplete="off" maxlength="40" placeholder="e.g. Maybank, Wallet, TNG"></label>
    <div class="two"><label>Whose<select id="laOwner">${owners}</select></label>
      <label ${k("credit_card debit")}>Last 4 digits <small>optional</small><input type="text" id="laLast4" inputmode="numeric" maxlength="4" autocomplete="off"></label>
      <label ${k("bank")}>Used for<select id="laUse">${Object.entries(BANK_USES).map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join("")}</select></label>
      <label ${k("ewallet")}>Which wallet<input type="text" id="laWallet" list="laWallets" autocomplete="off"><datalist id="laWallets">${WALLETS.map((w) => `<option value="${esc(w)}">`).join("")}</datalist></label></div>
    <label ${k("debit")}>Spends from<select id="laLinked">${banks.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join("") || `<option value="">Add the bank account first</option>`}</select></label>
    <p class="note" ${k("debit")}>A debit card holds no money of its own: its spending comes off this bank account's balance.</p>
    <fieldset class="lac-cash" ${k("cash")}><legend>Count your notes and coins <small>optional</small></legend>
      <div class="lac-dens">${DENOMINATIONS.map((d) => `<label><span>${d >= 100 ? `RM${d / 100}` : `${d} sen`}</span><input type="number" min="0" step="1" inputmode="numeric" data-den="${d}" aria-label="How many ${d >= 100 ? `RM${d / 100} notes` : `${d} sen coins`}"></label>`).join("")}</div>
      <p class="note" id="laCount" aria-live="polite"></p></fieldset>
    <div ${k("credit_card")}>
      <label>Rebate rules<select id="laPreset">${Object.entries(PRESETS).map(([id, p]) => `<option value="${id}">${esc(p.name)}</option>`).join("")}<option value="">No rebate rules</option></select></label>
      <label>Shares a balance with <small>for a supplementary card</small><select id="laSupp"><option value="">No, it's a main card</option>${cards.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label>
      <div class="two"><label>Statement day<input type="number" id="laStmt" min="1" max="31" inputmode="numeric" value="20"></label><label>Payment due day<input type="number" id="laDue" min="1" max="31" inputmode="numeric" value="10"></label></div>
    </div>
    <div class="lac-bal" ${k("bank ewallet cash credit_card loan bnpl debt investment")}>
      <div class="two"><label><span id="laBalLabel">Balance today, RM</span><input type="text" id="laSen" inputmode="decimal" autocomplete="off" placeholder="0.00"></label>
        <label><span id="laDateLabel">As on</span><input type="date" id="laDate" value="${day()}" max="${day()}"></label></div>
      <label class="check"><input type="checkbox" id="laLater"> I'll check later <small>(the balance stays "not known" and is left out of totals)</small></label>
    </div>
    <label ${k("bank")}>Set aside inside this account, RM <small>optional, e.g. money for bills or savings kept here</small><input type="text" id="laReserved" inputmode="decimal" autocomplete="off" placeholder="0.00"></label>
    <label class="check" ${k("ewallet")}><input type="checkbox" id="laPrefunded"> Its top-ups already count as spending <small>(topped up by card, like Setel: spending from it then doesn't count again)</small></label>
    <div ${k("credit_card")} class="lac-stmt"><p class="note">Enter the statement amount remaining after payments and posted credits.</p>
      <div class="two"><label>Left to pay from last statement, RM<input type="text" id="laStmtLeft" inputmode="decimal" autocomplete="off" placeholder="0.00"></label><label>Due on<input type="date" id="laStmtDue"></label></div></div>
    <div ${k("loan bnpl debt")} class="lac-loan">
      <div class="two"><label>Monthly instalment, RM<input type="text" id="laInst" inputmode="decimal" autocomplete="off"></label><label>Instalments left<input type="number" id="laLeft" min="0" max="600" inputmode="numeric"></label></div>
      <div class="two"><label>Next due<input type="date" id="laNext"></label><label>Final payment on<input type="date" id="laFinal"></label></div>
      <label>Final payment, RM <small>if different</small><input type="text" id="laFinalSen" inputmode="decimal" autocomplete="off"></label>
      ${bills.length ? `<label>Already a bill in Plan? <small>so it's counted once</small><select id="laBill"><option value="">No</option>${bills.map((c) => `<option value="${c.id}">${esc(c.name)} · ${rm(c.amountSen)}</option>`).join("")}</select></label>` : `<p class="note">To take it off each month's budget, add it as a bill in <a href="#ledger/plan">Plan</a> too.</p>`}
    </div>
    <p class="note" ${k("investment")}>Investments are tracked apart from cash and never counted as money you can spend.</p>
    <div class="lwarn calm lx-prev" id="laPreview" hidden></div>
    <p class="msg" id="laMsg" aria-live="polite"></p>
    <div class="actions"><button type="button" class="primary" id="laSave">Save account</button></div>`, { focus: "#laName", close: () => { if (form?.kind === "account") form = null; } });
  paintKind();
}
function paintKind() {
  const t = form.type, body = sheetBody(); if (!body) return;
  body.querySelectorAll("[data-k]").forEach((el) => { el.hidden = !el.dataset.k.split(" ").includes(t); });
  body.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === t)));
  const debt = roleOf({ type: t }) === "debt";
  $("laBalLabel").textContent = t === "investment" ? "Value, RM" : debt ? "Owed today, RM" : "Balance today, RM";
  $("laDateLabel").textContent = t === "investment" ? "Valued on" : "As on";
  if ($("laSupp")) { const supp = t === "credit_card" && !!$("laSupp").value; body.querySelector(".lac-bal").hidden = supp || t === "debit"; body.querySelector(".lac-stmt").hidden = supp || t !== "credit_card"; }
  paintPreview();
}
function accountForm() {
  const v = (id) => $(id)?.value?.trim() ?? "", sen = (id) => (v(id) ? toSen(v(id)) : null), t = form.type;
  // Empty means "type it, or tick I'll check later" (NaN fails the check with that message); ticked = not known (null).
  const f = { type: t, name: v("laName"), owner: v("laOwner"), date: v("laDate"), sen: $("laLater").checked ? null : v("laSen") ? toSen(v("laSen")) : NaN, by: M.me(), at: Date.now() };
  if (t === "bank") { f.use = v("laUse"); f.reservedSen = sen("laReserved"); }
  if (t === "ewallet") { f.wallet = v("laWallet"); f.prefunded = $("laPrefunded").checked; }
  if (t === "debit") { f.linkedTo = v("laLinked"); f.last4 = v("laLast4"); }
  if (t === "credit_card") { f.last4 = v("laLast4"); f.supplementaryOf = v("laSupp") || null; f.stmtLeftSen = sen("laStmtLeft"); f.stmtDue = v("laStmtDue"); }
  if (["loan", "bnpl", "debt"].includes(t)) { f.instalmentSen = sen("laInst"); f.remaining = v("laLeft") ? Number(v("laLeft")) : null; f.nextDue = v("laNext"); f.finalDate = v("laFinal"); f.finalSen = sen("laFinalSen"); f.commitment = v("laBill") || null; }
  if (t === "investment") f.valuedOn = v("laDate");
  return f;
}
function paintPreview() {
  const el = $("laPreview"); if (!el) return;
  const f = accountForm(), name = f.name || KINDS[f.type].name;
  if (f.type === "debit") { el.hidden = !f.linkedTo; el.innerHTML = `Saves <b>${esc(name)}</b>, a debit card on ${esc(byId(f.linkedTo)?.name ?? "")}. It adds nothing to the totals.`; return; }
  const ok = f.sen === null || Number.isInteger(f.sen);
  el.hidden = !ok || (!f.name && f.sen == null);
  el.innerHTML = `Saves <b>${esc(name)}</b> for ${esc(ownerName(f.owner))}: ${f.sen == null ? "balance not known yet, left out of totals" : `<b>${rm(f.sen)}</b> ${isDebt({ type: f.type }) ? "owed" : ""} on ${shortDate(f.date || day())}`}${f.reservedSen ? `, of which ${rm(f.reservedSen)} set aside` : ""}${f.type === "credit_card" && f.stmtLeftSen ? `, including ${rm(f.stmtLeftSen)} left from the last statement` : ""}.`;
}
async function saveAccountForm(allowSame = false) {
  const f = { ...accountForm(), allowSame };
  const r = checkAccount(f, { accounts: accts(), day: day() });
  if (!r.ok) {
    $("laMsg").innerHTML = `${esc(r.error)}${r.duplicate ? ` <button type="button" class="linkbtn" data-acct-open="${esc(r.duplicate.id)}">${r.duplicate.active === false ? "Bring it back" : "Open it"}</button> <button type="button" class="linkbtn" id="laSame">It's a different one</button>` : ""}`;
    return;
  }
  const acc = r.account;
  if (acc.type === "credit_card") {
    Object.assign(acc, { statementDay: Number($("laStmt").value), dueDay: Number($("laDue").value) });
    if (!(acc.statementDay >= 1 && acc.statementDay <= 31 && acc.dueDay >= 1 && acc.dueDay <= 31)) { $("laMsg").textContent = "Statement and due days are 1 to 31."; return; }
    acc.openingDate = lastStatement({ id: "x", statementDay: acc.statementDay }, day());
    acc.openingSen = acc.balance?.stmtLeftSen ?? 0;
  }
  if (f.commitment) acc.commitment = f.commitment;
  $("laSave").disabled = true;
  try { await M.saveAccount(form.id, acc, acc.type === "credit_card" && !acc.supplementaryOf ? $("laPreset").value || null : null, PRESETS); }
  catch (_) { $("laSave").disabled = false; $("laMsg").textContent = "Not saved yet. What you typed is still here: try again."; return; }
  form.saved = form.id;
  ctx.refresh();
  savedPanel(acc);
}
// After saving: where things stand now (guide lesson 1 checks this) and what's next.
function savedTiles() {
  const p = M.positionFor("household"), unknown = p.liquidUnknown.length + p.debtUnknown.length;
  return `<div><dt>Known in banks, cash and wallets</dt><dd>${rm(p.liquidSen)}</dd></div><div><dt>Not known yet</dt><dd>${unknown}</dd></div><div><dt>Last checked</dt><dd>${p.lastChecked ? shortDate(p.lastChecked) : "Not yet"}</dd></div>`;
}
function savedPanel(acc) {
  form.panel = acc;
  const p = M.positionFor("household"), unknown = p.liquidUnknown.length + p.debtUnknown.length, after = form.after;
  openSheet("accounts", `${sheetHead("Saved")}
    <p role="status"><b>${esc(acc.name)}</b> is in Accounts${acc.balance && acc.balance.sen == null ? ", balance not known yet" : ""}.</p>
    <dl class="lac-tiles" data-savedtiles>${savedTiles()}</dl>
    <div class="actions"><button type="button" class="primary" data-acct-open="${esc(form.id)}">Open it</button><button type="button" id="laAnother">Add another</button><button type="button" data-lxclose>Continue later</button></div>`, { close: () => { form = null; after?.(); } });
}

// ---------- credit card setup ----------
function openCardEdit(id, fromDetail = false) {
  const a = byId(id);
  if (a?.type !== "credit_card" || !M.mayChange(a.owner)) return;
  form = { kind: "cardEdit", id, original: a, fromDetail };
  const bal = a.balance, amount = (sen) => sen == null ? "" : (sen / 100).toFixed(2);
  const owners = [...ctx.people().filter((p) => M.mayChange(p.id)), { id: "both", name: "Both of us (shared)" }];
  openSheet("accounts", `${sheetHead("Edit credit card")}
    <label>Nickname<input type="text" id="lceName" maxlength="40" autocomplete="off" value="${esc(a.name)}"></label>
    <div class="two"><label>Whose<select id="lceOwner">${owners.map((p) => `<option value="${esc(p.id)}"${(a.owner || "both") === p.id ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
      <label><span>Last 4 digits <small>optional</small></span><input type="text" id="lceLast4" inputmode="numeric" maxlength="4" autocomplete="off" value="${esc(a.last4 ?? "")}"></label></div>
    <div class="two"><label>Statement day<input type="number" id="lceStmt" min="1" max="31" inputmode="numeric" value="${esc(a.statementDay ?? 20)}"></label>
      <label>Payment due day<input type="number" id="lceDue" min="1" max="31" inputmode="numeric" value="${esc(a.dueDay ?? 10)}"></label></div>
    ${a.supplementaryOf ? `<p class="note">This card shares the balance of ${esc(byId(a.supplementaryOf)?.name ?? "its main card")}.</p>` : bal?.date ? `
      <div class="two"><label>Starting amount owed, RM<input type="text" id="lceSen" inputmode="decimal" autocomplete="off" value="${amount(bal.sen)}"${bal.sen == null ? " disabled" : ""}></label>
        <label>As on<input type="date" id="lceDate" value="${esc(bal.date)}" max="${day()}"></label></div>
      <label class="check"><input type="checkbox" id="lceLater"${bal.sen == null ? " checked" : ""}> I'll check the balance later</label>
      <div class="two"><label>Statement amount still due, RM<input type="text" id="lceLeft" inputmode="decimal" autocomplete="off" value="${amount(bal.stmtLeftSen)}"></label>
        <label><span>Due on <small>leave blank to use the payment due day</small></span><input type="date" id="lceStmtDue" value="${esc(bal.stmtDue ?? "")}"></label></div>` : `
      <label>Opening statement balance, RM <small id="lceWhen"></small><input type="text" id="lceOpen" inputmode="decimal" autocomplete="off" value="${amount(a.openingSen ?? 0)}"></label>`}
    ${a.supplementaryOf ? "" : `<p class="note">Enter the amount at the start. Ledger adds later purchases and subtracts payments automatically.</p>
      <p class="lwarn calm" id="lcePreview" aria-live="polite" hidden></p>`}
    <p class="msg" id="lceMsg" aria-live="polite"></p>
    <div class="actions"><button type="button" class="primary" id="lceSave">Save changes</button><button type="button" id="lceCancel">Cancel</button></div>`,
    { close: () => { if (form?.kind === "cardEdit") form = null; } });
  $("lxSheet").scrollTop = 0;
  paintCardEdit();
}
function cardEditResult() {
  const value = (id) => $(id)?.value.trim() ?? "";
  return checkCardEdit(form.original, {
    name: value("lceName"), owner: value("lceOwner"), last4: value("lceLast4"),
    statementDay: Number(value("lceStmt")), dueDay: Number(value("lceDue")), openingSen: toSen(value("lceOpen")),
    date: value("lceDate"), sen: $("lceLater")?.checked ? null : toSen(value("lceSen")),
    stmtLeftSen: value("lceLeft") ? toSen(value("lceLeft")) : null, stmtDue: value("lceStmtDue"),
  }, { accounts: accts(), day: day() });
}
function paintCardEdit() {
  const a = form.original, el = $("lcePreview");
  if (!el) return;
  if ($("lceLater")) $("lceSen").disabled = $("lceLater").checked;
  const stmt = Number($("lceStmt").value);
  if ($("lceWhen")) {
    const date = Number.isInteger(stmt) && stmt >= 1 && stmt <= 31 ? cardOpeningDate(a, stmt, day()) : "";
    $("lceWhen").textContent = date ? `${shortDate(date)} ${date.slice(0, 4)}` : "";
  }
  const r = cardEditResult();
  el.hidden = !r.ok || !isKnown("txns", "cycles", "transfers", "adjustments") || !M.olderReady();
  if (el.hidden) return;
  const card = { ...a, ...r.patch }, data = M.moneyData();
  if (card.balance?.date < ctx.loadedFrom() && card.balance.date < a.balance.date) { el.hidden = true; return; }
  const d = cardDebt(card, data);
  el.textContent = !d.known ? "Balance unknown and left out of totals." : d.totalSen < 0 ? `After saving, ${rm(-d.totalSen)} in credit.`
    : `After saving, ${rm(d.totalSen)} owed${d.stmtLeftSen ? `, including ${rm(d.stmtLeftSen)} due ${shortDate(d.due)}` : ""}.`;
  if (!card.balance?.date && data.cycles[`${card.id}_${card.openingDate}`]?.balanceSen != null)
    el.textContent += " The imported statement takes priority over the opening amount.";
}
function finishCardEdit() {
  if (form.fromDetail) openAccount(form.id);
  else closeSheet();
}
async function saveCardEdit() {
  const edit = form, a = byId(edit.id), msg = $("lceMsg"), save = $("lceSave");
  if (!a || !M.mayChange(a.owner) || a.updated !== edit.original.updated) {
    msg.textContent = "This card changed while you were editing. Reopen it to see the latest details."; return;
  }
  const r = cardEditResult();
  if (!r.ok) { msg.textContent = r.error; return; }
  if (!M.mayChange(r.patch.owner)) { msg.textContent = "Choose yourself or both of you."; return; }
  save.disabled = true;
  try { await M.patchAccount(a.id, r.patch, "Card updated."); }
  catch (_) { save.disabled = false; msg.textContent = "Changes couldn't be saved. Try again."; return; }
  ctx.refresh();
  if (form === edit && sheetOwner() === "accounts") finishCardEdit();
}

// ---------- an account's own page ----------
export async function openCardReview(id, fromAccount = false) {
  const a = byId(id);
  if (!a) return;
  const state = form = { kind: "review", id, fromAccount, older: [], loading: true };
  const dialog = openSheet("accounts", `${sheetHead("Card transactions")}
    <div class="actions">${fromAccount ? '<button type="button" class="mini" data-ax="backcard">← Account</button>' : ""}<b>${esc(a.name)}</b></div>
    <div class="lr-review" id="lrReview"></div>
    <div class="lr-total"><output id="lrTotal" aria-live="polite" aria-atomic="true">${selectedTotal([])}</output>
      <button type="button" class="mini" id="lrClear" disabled>Clear</button></div>`);
  dialog.scrollTop = 0;
  paintReview();
  try {
    const from = ctx.loadedFrom();
    const snap = await getDocs(query(collection(ctx.db(), "ledgerTxns"), where("date", "<", from)));
    state.older = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(t =>
      t.account === id && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && Number.isInteger(t.amountSen));
    state.cached = snap.metadata?.fromCache;
  } catch { state.failed = true; }
  state.loading = false;
  if (form === state && sheetOwner() === "accounts") paintReview();
}

function updateReviewTotal() {
  const host = $("lrReview");
  const selected = [...host.querySelectorAll("[data-lr-pick]:checked")];
  const amounts = selected.map(box => Number(box.value));
  const eligible = [...host.querySelectorAll("[data-lr-cat]")];
  for (const button of host.querySelectorAll("[data-lr-select]")) {
    const cat = button.dataset.lrSelect;
    const active = selected.length > 0 && selected.every(box => box.dataset.lrCat === cat)
      && eligible.every(box => box.dataset.lrCat !== cat || box.checked);
    button.setAttribute("aria-pressed", String(active));
  }
  $("lrTotal").innerHTML = selectedTotal(amounts);
  $("lrClear").disabled = !amounts.length;
}

function paintReview() {
  const host = $("lrReview"), a = byId(form.id);
  if (!host || !a) return;
  const status = readState("txns", "cycles", "programs");
  if (!isKnown("txns", "cycles", "programs")) {
    host.innerHTML = waitingHtml(status, "Card transactions");
    updateReviewTotal();
    return;
  }
  const data = { ...ctx.rebateFacts(), programs: ctx.programs(), day: day(), txns: [...form.older, ...ctx.txns()] };
  const note = form.failed ? "Older transactions could not load. Totals may be incomplete." :
    form.loading ? "Loading older transactions…" : form.cached || status === "cache" ? "Showing cached records. Some transactions may be missing." : "";
  // Keep checked transactions through live refreshes, dropping rows that leave the view.
  const checked = new Set([...host.querySelectorAll("[data-lr-pick]:checked")].map(box => box.dataset.lrPick));
  const focused = document.activeElement === $("lrStatement");
  const focusedId = document.activeElement?.dataset.lrPick;
  host.innerHTML = (note ? `<p class="note">${note}</p>` : "") + cardReviewHtml(a, data, form.statement);
  for (const box of host.querySelectorAll("[data-lr-pick]")) {
    box.checked = checked.has(box.dataset.lrPick);
    if (box.dataset.lrPick === focusedId) box.focus({ preventScroll: true });
  }
  updateReviewTotal();
  if (focused) $("lrStatement")?.focus({ preventScroll: true });
}

export function openAccount(id) {
  const a = byId(id); if (!a) { toast("That account isn't in Ledger any more."); return; }
  form = { kind: "detail", id };
  paintAccount();
}
function paintAccount() {
  const a = byId(form.id); if (!a) { closeSheet(); return; }
  const data = M.moneyData(), b = accountBalance(a, data), card = a.type === "credit_card" ? cardDebt(a, data) : null, loan = ["loan", "bnpl", "debt"].includes(a.type) ? loanState(a, data, day()) : null;
  const mine = M.mayChange(a.owner), sen = card ? card.totalSen : loan ? loan.owedSen : b.sen, known = card ? card.known : b.known;
  const moves = b.after.slice().reverse(), unsure = b.unsure ?? [];
  const xfers = M.transfers.filter((x) => x.from === a.id || x.to === a.id).sort((x, y) => (y.at ?? 0) - (x.at ?? 0));
  const chks = M.checks.filter((c) => c.account === a.id).sort((x, y) => (y.at ?? 0) - (x.at ?? 0));
  const adjs = M.adjustments.filter((j) => j.account === a.id).sort((x, y) => (y.at ?? 0) - (x.at ?? 0));
  const label = (m) => ({ purchase: "Spending", refund: "Refund", payment: "Card payment", fee: "Fee", rebate_credit: "Rebate", transfer_in: "Transfer in", transfer_out: "Transfer out", income: "Income", bill: "Bill paid", adjustment: "Adjustment" }[m.kind] ?? m.kind);
  const name = (m) => { const t = m.ref.txn && M.allTxns().find((x) => x.id === m.ref.txn); if (t) return t.merchant || t.raw || label(m); const x = m.ref.transfer && M.transfers.find((y) => y.id === m.ref.transfer); if (x) return `${label(m)}: ${byId(m.kind === "transfer_in" ? x.from : x.to)?.name ?? ""}`; return label(m); };
  const mrow = (m) => `<div class="lm-reb"><span class="lpbn"><b>${esc(name(m))}</b><small>${shortDate(m.date)} · ${esc(label(m))}</small></span><b class="lpba">${m.sen > 0 ? "+" : "−"}${rm(Math.abs(m.sen))}</b></div>`;
  const pointer = b.basis === "pointer";
  openSheet("accounts", `${sheetHead(esc(a.name))}
    <p class="note">${esc(KINDS[a.type]?.name ?? "Account")} · ${esc(ownerName(a.owner))}${a.last4 ? ` · ··${esc(a.last4)}` : ""}${a.active === false ? " · archived" : ""}</p>
    ${mine && card ? `<div class="actions"><button type="button" data-edit-card="${esc(a.id)}">${ico("pen")} Edit card</button></div>` : ""}
    ${pointer ? `<p class="lh-sub">This card holds no money of its own: its spending comes off <b>${esc(byId(b.pointer)?.name ?? "the linked account")}</b>.</p>` : `<p class="lh-big lac-big">${known ? rm(sen ?? 0) : "Not known"}</p>
    <p class="note">${b.snapshot && card?.basis !== "statements" ? `Starting balance ${b.snapshot.sen == null ? "not known yet" : rm(b.snapshot.sen)} on ${shortDate(b.snapshot.date)}${b.snapshot.by ? ` (set by ${esc(M.personName(b.snapshot.by))})` : ""}, plus ${b.after.length} ${b.after.length === 1 ? "movement" : "movements"} after it.` : card ? "Worked out from its statements, as on Cards." : "No starting balance yet."}</p>`}
    ${card ? '<button type="button" data-ax="review">View transactions &amp; cashback eligibility</button>' : ""}
    ${statementSummary(card, mine && a.active !== false && !pointer ? a.id : "")}
    ${loan ? `<dl class="lac-tiles"><div><dt>Instalment</dt><dd>${loan.instalmentSen ? rm(loan.instalmentSen) : "–"}</dd><small>${loan.nextDue ? `next ${shortDate(loan.nextDue)}` : "no date"}</small></div><div><dt>Left</dt><dd>${loan.left ?? "–"}</dd><small>${loan.finalDate ? `final ${loan.finalSen ? rm(loan.finalSen) : ""} on ${shortDate(loan.finalDate)}` : ""}</small></div></dl>${loan.overdue ? `<p class="lwarn">The next instalment's date has passed and no payment is recorded. Record it with Transfer → Loan or PayLater payment.</p>` : ""}` : ""}
    ${mine && a.active !== false ? `<div class="actions">${pointer ? "" : `<button type="button" data-ax="check">Check balance</button>`}${isLiquid(a) ? `<button type="button" data-ax="transfer">Transfer from here</button>` : ""}${isDebt(a) && !a.supplementaryOf ? `<button type="button" data-ax="pay">Record a payment</button>` : ""}${pointer ? "" : `<button type="button" data-ax="start">New starting balance</button>`}${canBeSalaryBank(a) && !isSalaryBank(a.id) ? `<button type="button" data-ax="salary">Use for my salary</button>` : ""}</div>${isSalaryBank(a.id) ? `<p class="note">Your salary goes here. <button type="button" class="linkbtn" data-settings>Change it in Settings</button></p>` : ""}` : mine ? "" : `<p class="viewonly">${esc(M.personName(a.owner))}'s account. Only ${esc(M.personName(a.owner))} can change it.</p>`}
    ${unsure.length ? `<div class="lwarn"><b>Same day as the starting balance.</b> ${unsure.length} ${unsure.length === 1 ? "item is" : "items are"} dated ${shortDate(b.snapshot.date)}. Ledger takes ${unsure.length === 1 ? "it" : "them"} as already in the balance until you say. <a href="#ledger/inbox">Review</a></div>` : ""}
    <details class="lgmore" open><summary><span>Since the starting balance</span><span class="note">${moves.length}</span></summary><div class="lpbl">${moves.length ? moves.slice(0, 40).map(mrow).join("") : `<p class="note">Nothing yet.</p>`}</div></details>
    ${xfers.length ? `<details class="lgmore"><summary><span>Transfers</span><span class="note">${xfers.length}</span></summary><div class="lpbl">${xfers.map((x) => `<div class="lm-reb"><span class="lpbn"><b>${x.from === a.id ? `To ${esc(byId(x.to)?.name ?? "")}` : `From ${esc(byId(x.from)?.name ?? "")}`}</b><small>${shortDate(x.date)} · ${esc(TRANSFER_KINDS[x.kind]?.name ?? "")}${x.feeSen ? ` · fee ${rm(x.feeSen)}` : ""}${x.undone ? " · undone" : ""} · by ${esc(M.personName(x.by))}</small></span><b class="lpba">${rm(x.amountSen)}</b>${!x.undone && x.by === M.me() ? `<button type="button" class="mini" data-undo-transfer="${esc(x.id)}">Undo</button>` : ""}</div>`).join("")}</div></details>` : ""}
    ${chks.length ? `<details class="lgmore"><summary><span>Balance checks</span><span class="note">${chks.length}</span></summary><div class="lpbl">${chks.map((c) => `<div class="lm-reb"><span class="lpbn"><b>${shortDate(c.date)}: ${c.status === "match" ? "matched" : c.status === "unknown" ? "set the starting balance" : `differed by ${rm(Math.abs(c.diffSen))}`}</b><small>App ${rm(c.appSen)} (${c.basis === "available" ? "available" : "posted"})${c.ledgerSen != null ? ` · Ledger ${rm(c.ledgerSen)}` : ""}${c.answer ? ` · ${esc(ANSWERS[c.answer]?.title ?? (c.answer === "later" ? "Decide later" : c.answer))}` : ""} · by ${esc(M.personName(c.by))}</small></span>${c.status === "diff" && (!c.answer || c.answer === "later") && mine ? `<button type="button" class="mini" data-fix="${esc(c.id)}">Fix</button>` : ""}${c.answer === "pending" && !c.settled && mine ? `<button type="button" class="mini" data-settle="${esc(c.id)}">It posted</button>` : ""}</div>`).join("")}</div></details>` : ""}
    ${adjs.length ? `<details class="lgmore"><summary><span>Corrections</span><span class="note">${adjs.length}</span></summary><div class="lpbl">${adjs.map((j) => `<div class="lm-reb"><span class="lpbn"><b>${esc(j.reason || "Adjustment")}</b><small>${shortDate(j.date)} · ${rm(Math.abs(j.amountSen))} ${j.amountSen < 0 ? "less" : "more"} · ${openSen(j) ? `${rm(openSen(j))} still unexplained` : "fully explained"}</small></span>${openSen(j) && mine ? `<button type="button" class="mini" data-resolve="${esc(j.id)}">Match</button>` : ""}</div>`).join("")}</div></details>` : ""}
    ${a.history?.length ? `<details class="lgmore"><summary><span>Earlier starting balances</span><span class="note">${a.history.length}</span></summary><div class="lpbl">${a.history.slice().reverse().map((h) => `<div class="lm-reb"><span class="lpbn"><b>${h.sen == null ? "Not known" : rm(h.sen)}</b><small>${shortDate(h.date)}${h.by ? ` · ${esc(M.personName(h.by))}` : ""}</small></span></div>`).join("")}</div></details>` : ""}
    ${mine ? `<details class="lgmore" id="laEditBox"><summary><span>${card ? (a.active === false ? "Restore card" : "Archive card") : "Edit or archive"}</span></summary><div class="lgmorein">
      ${card ? "" : `
      <label>Nickname<input type="text" id="lxeName" maxlength="40" value="${esc(a.name)}"></label>
      ${a.type === "bank" ? `<label>Used for<select id="lxeUse">${Object.entries(BANK_USES).map(([v, n]) => `<option value="${v}"${(a.use ?? "everyday") === v ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label><label>Set aside inside it, RM<input type="text" id="lxeReserved" inputmode="decimal" value="${a.balance?.reservedSen ? (a.balance.reservedSen / 100).toFixed(2) : ""}"></label>` : ""}
      ${a.type === "ewallet" ? `<label class="check"><input type="checkbox" id="lxePrefunded"${a.prefunded ? " checked" : ""}> Its top-ups already count as spending</label>` : ""}
      <p class="msg" id="lxeMsg" aria-live="polite"></p>`}
      <div class="actions">${card ? "" : `<button type="button" data-ax="edit">Save changes</button>`}${a.active === false ? `<button type="button" data-ax="restore">Bring it back</button>` : `<button type="button" data-ax="archive">Archive</button>`}</div>
      <p class="note">Archiving hides it from new forms and totals. Everything it was used for stays, and it can be brought back.</p></div></details>` : ""}`, { close: () => { if (form?.kind === "detail") form = null; } });
}
// A new starting balance for an account: today's balance, and which of today's items it already includes.
function openStart(id) {
  const a = byId(id); if (!a) return;
  const data = M.moneyData(), sameDay = movements(a, data).filter((m) => m.date === day());
  form = { kind: "start", id };
  openSheet("accounts", `${sheetHead(`New starting balance: ${esc(a.name)}`)}
    <p class="note">Ledger then counts from this balance. The old one is kept in the account's history.</p>
    <div class="two"><label>${isDebt(a) ? "Owed" : "Balance"}, RM<input type="text" id="lsSen" inputmode="decimal" autocomplete="off"></label><label>As on<input type="date" id="lsDate" value="${day()}" max="${day()}"></label></div>
    ${sameDay.length ? `<fieldset><legend>Already in this balance?</legend>${sameDay.map((m) => `<label class="check"><input type="checkbox" data-incl="${esc(m.id)}" checked> ${esc(m.kind)} ${rm(Math.abs(m.sen))}</label>`).join("")}<p class="note">Untick anything from today that the bank app didn't show yet: it's then taken off once, after the balance.</p></fieldset>` : ""}
    <p class="msg" id="lsMsg" aria-live="polite"></p>
    <div class="actions"><button type="button" class="primary" data-ax="savestart">Save starting balance</button></div>`, { focus: "#lsSen" });
}
async function saveStart() {
  const a = byId(form.id), sen = toSen($("lsSen").value), date = $("lsDate").value;
  if (!Number.isInteger(sen) || sen < 0) { $("lsMsg").textContent = "Type the balance, like 2350.00."; return; }
  if (!date || date > day()) { $("lsMsg").textContent = "Pick a day up to today."; return; }
  const start = newStartingPoint(a, { sen, date, at: Date.now(), by: M.me() });
  const boxes = [...sheetBody().querySelectorAll("[data-incl]")];
  if (date === day() && boxes.length) { start.balance.included = boxes.filter((b) => b.checked).map((b) => b.dataset.incl); start.balance.applied = boxes.filter((b) => !b.checked).map((b) => b.dataset.incl); }
  try { await M.setStart(a.id, start, `New starting balance for ${a.name}.`); } catch (_) { return; }
  M.watchOlder(); openAccount(a.id);
}

// ---------- Transfer ----------
export function openTransfer({ kind = "transfer", from = "", to = "", amountSen = null, check = null } = {}) {
  form = { kind: "transfer", id: M.draftId("ledgerTransfers"), type: kind, check, dupOk: false };
  openSheet("accounts", `${sheetHead("Transfer")}
    <p class="note">Moving money between your own accounts. It isn't income or spending, so neither changes; only a fee is spending.</p>
    <div class="chips" role="group" aria-label="Kind of move">${Object.entries(TRANSFER_KINDS).map(([k, v]) => `<button type="button" class="chip" data-tkind="${k}" aria-pressed="${k === kind}">${esc(v.name)}</button>`).join("")}</div>
    <div class="two"><label>From<select id="ltFrom"></select></label><label>To<select id="ltTo"></select></label></div>
    <div class="two"><label>Amount, RM<input type="text" id="ltAmt" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${amountSen ? (amountSen / 100).toFixed(2) : ""}"></label><label><span id="ltFeeLabel">Fee, RM</span> <small>optional, kept separate</small><input type="text" id="ltFee" inputmode="decimal" autocomplete="off" placeholder="0.00"></label></div>
    <div class="two"><label>Day<input type="date" id="ltDate" value="${day()}" max="${day()}"></label><label>Note <small>optional</small><input type="text" id="ltNote" maxlength="120" autocomplete="off"></label></div>
    <dl class="lgafter" id="ltPreview" hidden></dl>
    <div class="lwarn" id="ltDup" role="alert" hidden></div>
    <p class="msg" id="ltMsg" aria-live="polite"></p>
    <div class="actions"><button type="button" class="primary" id="ltSave">Record transfer</button></div>`, { focus: "#ltAmt", close: () => { if (form?.kind === "transfer") form = null; } });
  fillEnds(from, to);
}
function fillEnds(from = "", to = "") {
  const [okFrom, okTo] = transferEnds(form.type), bal = M.balances();
  const opt = (a, sel) => `<option value="${a.id}"${a.id === sel ? " selected" : ""}>${esc(a.name)}${bal[a.id] == null ? "" : ` · ${rm(bal[a.id])}`}${a.owner && a.owner !== "both" ? ` (${esc(M.personName(a.owner))})` : ""}</option>`;
  const mine = live().filter((a) => M.mayChange(a.owner));
  const fs = mine.filter(okFrom), ts = mine.filter(okTo);
  $("ltFrom").innerHTML = fs.map((a) => opt(a, from || $("ltFrom").value)).join("") || `<option value="">No account fits</option>`;
  $("ltTo").innerHTML = ts.map((a) => opt(a, to || $("ltTo").value)).join("") || `<option value="">No account fits</option>`;
  if ($("ltTo").value === $("ltFrom").value && ts.length > 1) $("ltTo").value = ts.find((a) => a.id !== $("ltFrom").value).id;
  $("ltFeeLabel").textContent = form.type === "loan_payment" ? "Interest or fee, RM" : "Fee, RM";
  sheetBody().querySelectorAll("[data-tkind]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tkind === form.type)));
  paintTransfer();
}
function transferForm() {
  const fee = $("ltFee").value.trim();
  return { kind: form.type, from: $("ltFrom").value, to: $("ltTo").value, amountSen: toSen($("ltAmt").value), feeSen: fee ? toSen(fee) : 0, date: $("ltDate").value, note: $("ltNote").value.trim() };
}
function paintTransfer() {
  const f = transferForm(), el = $("ltPreview"); if (!el) return;
  if (!(f.amountSen > 0) || !f.from || !f.to || f.from === f.to) { el.hidden = true; return; }
  const p = transferPreview(f, accts(), M.balances()), side = (s) => `<div><dt>${esc(s.name)}${s.debt ? " <small>owed</small>" : ""}</dt><dd>${s.before == null ? "not known" : `${rm(s.before)} → <b>${rm(s.after)}</b>`}</dd></div>`;
  el.hidden = false;
  el.innerHTML = `${side(p.from)}${side(p.to)}<div><dt>Total cash</dt><dd>${p.cashDelta ? `${p.cashDelta < 0 ? "−" : "+"}${rm(Math.abs(p.cashDelta))}` : "unchanged"}</dd></div>${p.debtDelta ? `<div><dt>Debt</dt><dd>−${rm(-p.debtDelta)}</dd></div>` : ""}<div><dt>Spending</dt><dd>${p.spendingSen ? `${rm(p.spendingSen)} fee` : "none"}</dd></div>`;
  $("ltSave").textContent = `${TRANSFER_KINDS[f.kind].verb} ${f.amountSen > 0 ? rm(f.amountSen) : ""}`.trim();
}
async function saveTransferForm() {
  const f = transferForm(), r = checkTransfer(f, { accounts: accts(), day: day(), canEdit: M.mayChange });
  if (!r.ok) { $("ltMsg").textContent = r.error; return; }
  const dup = !form.dupOk && sameTransfer(M.transfers, { ...r.transfer, id: form.id });
  if (dup) {
    const el = $("ltDup"); el.hidden = false;
    el.innerHTML = `<b>Already recorded?</b> ${rm(dup.amountSen)} from ${esc(byId(dup.from)?.name ?? "")} to ${esc(byId(dup.to)?.name ?? "")} on ${shortDate(dup.date)} is in Ledger. <div class="actions"><button type="button" id="ltDupYes">It's another one, record it</button><button type="button" data-lxclose>It's the same one</button></div>`;
    return;
  }
  $("ltSave").disabled = true;
  try { await M.saveTransfer(form.id, r.transfer, { accounts: accts() }); }
  catch (_) { $("ltSave").disabled = false; $("ltMsg").textContent = "Not recorded yet. Try again: it can't be saved twice."; return; }
  const id = form.id, check = form.check;
  if (check) await M.answerCheck(check, "transfer").catch(() => {});
  ctx.refresh();
  openSheet("accounts", `${sheetHead("Transfer recorded")}<p role="status">${rm(r.transfer.amountSen)} from <b>${esc(byId(r.transfer.from)?.name ?? "")}</b> to <b>${esc(byId(r.transfer.to)?.name ?? "")}</b>. Both balances changed together; total cash ${r.transfer.feeSen ? `went down by the ${rm(r.transfer.feeSen)} fee` : "is the same"}.</p>
    <div class="actions"><button type="button" class="primary" data-lxclose>Done</button><button type="button" data-undo-transfer="${esc(id)}">Undo</button><button type="button" data-lx-again>Another transfer</button></div>`);
  form = { kind: "transferDone", id };
}

// The same calculation drives the account, Cards and the optional bank comparison.
export function statementSummary(card, uploadId = "") {
  if (card?.shares) return "";
  const upload = uploadId ? `<button type="button" class="primary lac-upload" data-upload-card="${esc(uploadId)}">${ico("file")} Upload PDF or CSV</button>` : "";
  const l = card?.last;
  if (!l) return `<p class="note">Import a statement to see how much is left to pay.</p>${upload}`;
  const row = (r) => `<div class="lm-reb"><span>${r.label}</span><b>${rm(r.sen)}</b></div>`;
  const paid = `${rm(l.paidSen)} paid${l.fromDate ? " since " + shortDate(l.fromDate) : ""}`;
  const status = card.stmtLeftSen ? `Left to pay by ${shortDate(card.due)}` : "Nothing left to pay";
  return `<section class="lbill" aria-label="Statement payments">
    <p class="lbill-top"><small>${status}${card.estimate || l.rebateSen ? " · Estimated" : ""}</small>${card.stmtLeftSen ? `<b>${rm(card.stmtLeftSen)}</b>` : ""}</p>
    ${card.stmtLeftSen && l.paidSen ? `<p class="note">${paid}</p>` : ""}
    ${l.rebateSen ? cashbackDetails(l.credits, rm(l.rebateSen) + " cashback") : ""}
    ${l.rebateSen ? `<p class="note">Ledger applies cashback to the unpaid statement first. Confirm the amount with your bank before paying.</p>` : ""}
    ${card.lastImport ? `<small class="note">Imported ${lastImportDate(card)}</small>` : ""}
    ${upload}
    <details class="lac-breakdown"><summary>View breakdown</summary>
      ${statementLines(card).map(row).join("")}
      ${card.estimate ? `<p class="note">${ESTIMATE_NOTE}</p>` : ""}
    </details>
  </section>`;
}
export const ESTIMATE_NOTE = "Estimated from logged transactions. Import the statement to confirm the balance.";
export const lastImportDate = (card) => new Date(card.lastImport).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
/** A card's statement breakdown, signed as Ledger counts it (credits negative): the same rows wherever it's shown.
 *  `sum` marks the two totals. Empty without a statement. */
export function statementLines(card) {
  const l = card?.last; if (!l) return [];
  const paid = Math.min(Math.max(0, l.sen), l.paidSen);
  const rebate = Math.min(Math.max(0, l.sen - paid), l.rebateSen);
  const credits = Math.max(0, l.sen - paid - rebate - card.stmtLeftSen);
  return [
    { label: l.fromDate ? `Left on ${shortDate(l.fromDate)}` : `${shortDate(l.statement)} statement`, sen: Math.max(0, l.sen) },
    { label: l.fromDate ? "Paid since then" : "Payments", sen: -paid },
    rebate ? { label: "Cashback applied", sen: -rebate } : null,
    credits ? { label: "Other credits", sen: -credits } : null,
    { label: "Left to pay", sen: card.stmtLeftSen, sum: true },
    { label: card.unbilledSen < 0 ? "Credit balance" : "Unbilled", sen: card.unbilledSen, balance: true },
    { label: "Total outstanding", sen: card.totalSen, sum: true, balance: true },
  ].filter(Boolean);
}

// ---------- Check balances (checkbal.js) and fixing a difference ----------
export function openCheck(only = "") {
  form = { kind: "check" };
  showCheck(only);
}
/** Fix a difference: five answers, each saying what it changes; nothing changes until one is confirmed. */
export function openFix(check) {
  const a = byId(check.account); if (!a) return;
  form = { kind: "fix", check, pick: "" };
  const less = isDebt(a) ? check.diffSen > 0 : check.diffSen < 0, amt = rm(Math.abs(check.diffSen));
  openSheet("accounts", `${sheetHead("Fix a difference")}
    <p><b>${esc(a.name)}</b> on ${shortDate(check.date)}: the app shows <b>${rm(check.appSen)}</b>, Ledger <b>${check.ledgerSen == null ? "not known" : rm(check.ledgerSen)}</b>. ${less ? `${amt} ${isDebt(a) ? "more owed" : "less money"} than Ledger works out.` : `${amt} ${isDebt(a) ? "less owed" : "more money"} than Ledger works out.`}</p>
    <div class="lac-answers" role="radiogroup" aria-label="What happened">${Object.entries(ANSWERS).map(([k, v]) => `<label class="lac-ans"><input type="radio" name="lfAns" value="${k}"><span><b>${esc(v.title)}</b><small>${esc(v.text)}</small></span></label>`).join("")}
      <label class="lac-ans"><input type="radio" name="lfAns" value="correct"><span><b>An entry is wrong</b><small>Fix the original item in Spending. Its amount or card changes there, once.</small></span></label>
      <label class="lac-ans"><input type="radio" name="lfAns" value="later"><span><b>Decide later</b><small>It waits in Review transactions. Nothing changes now.</small></span></label></div>
    <label id="lfReasonBox" hidden>What it might be <small>optional</small><input type="text" id="lfReason" maxlength="80" autocomplete="off" placeholder="e.g. cash at the pasar, not sure"></label>
    <p class="note" id="lfWhat" aria-live="polite"></p>
    <p class="msg" id="lfMsg" aria-live="polite"></p>
    <div class="actions"><button type="button" class="primary" id="lfGo" disabled>Choose one</button></div>`, { close: () => { if (form?.kind === "fix") form = null; } });
}
const FIX_GO = { missing: "Add the purchase", transfer: "Record the transfer", pending: "Keep it as pending", statement: "Open the statement", adjust: "Keep an adjustment", correct: "Find the entry", later: "Decide later" };
function paintFix() {
  const v = sheetBody().querySelector('[name="lfAns"]:checked')?.value ?? "";
  form.pick = v; $("lfGo").disabled = !v; $("lfGo").textContent = FIX_GO[v] ?? "Choose one";
  $("lfReasonBox").hidden = v !== "adjust";
  const c = form.check, amt = rm(Math.abs(c.diffSen));
  $("lfWhat").textContent = { missing: `Opens Add spending with ${amt} on this account. Saved once, it counts as spending.`, transfer: `Opens Transfer with ${amt}. Both sides change together; no spending.`, pending: `${amt} is kept apart as pending. Tap "It posted" on the account once it does.`, statement: "Takes you to the statement import or to a new starting balance from a statement.", adjust: `Ledger's balance moves by ${amt} so it matches. The amount stays unexplained, outside spending categories, until you match it to purchases.`, correct: "Opens Spending to find and fix the item.", later: "Stays open in Review transactions, marked Later." }[v] ?? "";
}
async function goFix() {
  const c = form.check, a = byId(c.account), v = form.pick, amt = Math.abs(c.diffSen);
  if (v === "missing") { await M.answerCheck(c, "missing").catch(() => {}); closeSheet(); ctx.openSpending({ amountSen: amt, account: a.id }); return; }
  if (v === "transfer") { const less = c.diffSen < 0; openTransfer({ kind: "transfer", from: less ? a.id : "", to: less ? "" : a.id, amountSen: amt, check: c }); return; }
  if (v === "statement") { await M.answerCheck(c, "statement").catch(() => {}); closeSheet(); if (a.type === "credit_card") location.hash = "#ledger/cards"; else { openStart(a.id); } return; }
  if (v === "correct") { await M.answerCheck(c, "later").catch(() => {}); closeSheet(); location.hash = "#ledger/spending"; toast(`Find the item on ${a.name} and tap it to fix. The check stays in Review until it matches.`); return; }
  const adjustmentId = v === "adjust" ? M.draftId("ledgerAdjustments") : null;
  try { await M.answerCheck(c, v, { adjustmentId, reason: $("lfReason")?.value?.trim() }); } catch (_) { $("lfMsg").textContent = "Not saved yet. Try again."; return; }
  ctx.refresh(); closeSheet();
  toast(v === "adjust" ? `Adjustment kept: ${a.name} now matches. Match it to purchases in Review whenever you can.` : v === "pending" ? "Kept as pending." : "It's waiting in Review transactions.");
}

// ---------- the sheet's clicks ----------
async function sheetClick(ev) {
  if (sheetOwner() !== "accounts") return;
  const b = ev.target.closest("button"); if (!b) return;
  if (form?.kind === "check" && checkClick(b)) return;
  if (b.id === "lrClear" || b.dataset.lrSelect) {
    const cat = b.getAttribute("aria-pressed") === "true" ? null : b.dataset.lrSelect;
    for (const box of $("lrReview").querySelectorAll("[data-lr-pick]")) box.checked = !!cat && box.dataset.lrCat === cat;
    updateReviewTotal();
    return;
  }
  if (b.dataset.editCard) return openCardEdit(b.dataset.editCard, true);
  if (b.id === "lceSave") return saveCardEdit();
  if (b.id === "lceCancel") return finishCardEdit();
  if (b.dataset.uploadCard) {
    closeSheet();
    ctx.uploadCard(b.dataset.uploadCard);
    return;
  }
  if (b.dataset.kind) { form.type = b.dataset.kind; paintKind(); return; }
  if (b.id === "laSave") return saveAccountForm();
  if (b.id === "laSame") return saveAccountForm(true);
  if (b.id === "laAnother") return openAddAccount(form?.type ?? "bank", { after: form?.after });
  if (b.dataset.acctOpen) { const a = byId(b.dataset.acctOpen); if (a?.active === false) { await M.patchAccount(a.id, { active: true }, `${a.name} is back.`).catch(() => {}); } return openAccount(b.dataset.acctOpen); }
  if (b.dataset.tkind) { form.type = b.dataset.tkind; fillEnds(); return; }
  if (b.id === "ltSave") return saveTransferForm();
  if (b.id === "ltDupYes") { form.dupOk = true; return saveTransferForm(); }
  if (b.dataset.lxAgain !== undefined) return openTransfer();
  if (b.dataset.undoTransfer) {
    const x = M.transfers.find((t) => t.id === b.dataset.undoTransfer); if (!x) return;
    b.disabled = true;
    try { await M.undoTransfer(x); } catch (e) { b.disabled = false; if (e?.message && !e.code) toast(e.message, { kind: "error" }); return; }
    ctx.refresh(); if (form?.kind === "detail") paintAccount(); else closeSheet();
    return;
  }
  if (b.id === "lfGo") return goFix();
  if (b.dataset.fix) { const c = M.checks.find((x) => x.id === b.dataset.fix); if (c) openFix(c); return; }
  if (b.dataset.settle) { const c = M.checks.find((x) => x.id === b.dataset.settle); if (c) { await M.settleCheck(c).catch(() => {}); paintAccount(); } return; }
  if (b.dataset.resolve) { closeSheet(); ctx.openResolve(b.dataset.resolve); return; }
  const ax = b.dataset.ax; if (!ax) return;
  const a = byId(form?.id);
  if (ax === "review") return openCardReview(a.id, true);
  if (ax === "backcard") return openAccount(a.id);
  if (ax === "check") return openCheck(a.id);
  if (ax === "transfer") return openTransfer({ kind: "transfer", from: a.id });
  if (ax === "pay") return openTransfer({ kind: a.type === "credit_card" ? "card_payment" : "loan_payment", to: a.id });
  if (ax === "start") return openStart(a.id);
  if (ax === "salary") { b.disabled = true; await setSalaryBank(a.id).catch(() => {}); paintAccount(); return; }
  if (ax === "savestart") return saveStart();
  if (ax === "edit") {
    const name = $("lxeName").value.trim(); if (!name) { $("lxeMsg").textContent = "Give it a name."; return; }
    const patch = { name };
    if (a.type === "bank") { patch.use = $("lxeUse").value; const r = $("lxeReserved").value.trim(), sen = r ? toSen(r) : 0; if (!Number.isInteger(sen) || sen < 0) { $("lxeMsg").textContent = "Type what's set aside like 500.00, or leave it empty."; return; } patch.balance = { ...(a.balance ?? {}), reservedSen: sen }; }
    if (a.type === "ewallet") patch.prefunded = $("lxePrefunded").checked;
    await M.patchAccount(a.id, patch, "Saved.").catch(() => {}); paintAccount(); return;
  }
  if (ax === "archive") {
    if (!(await confirmDelete({ title: `Archive ${a.name}?`, body: "<p>It leaves the totals and the forms. Its history, transfers and spending stay, and you can bring it back.</p>", yes: "Archive", note: "" }))) return;
    await M.patchAccount(a.id, { active: false }, `${a.name} archived.`).catch(() => {}); ctx.refresh(); paintAccount(); return;
  }
  if (ax === "restore") { await M.patchAccount(a.id, { active: true }, `${a.name} is back.`).catch(() => {}); ctx.refresh(); paintAccount(); }
}
function sheetInput(ev) {
  if (sheetOwner() !== "accounts" || !form) return;
  const t = ev.target;
  if (t.id === "lrStatement" && ev.type === "change") { form.statement = t.value; paintReview(); return; }
  if (t.hasAttribute("data-lr-pick") && ev.type === "change") return updateReviewTotal();
  if (form.kind === "cardEdit") { $("lceMsg").textContent = ""; paintCardEdit(); return; }
  if (form.kind === "account") {
    if (t.dataset.den) { const counts = Object.fromEntries([...sheetBody().querySelectorAll("[data-den]")].map((i) => [i.dataset.den, i.value])), sen = countCash(counts); $("laSen").value = sen ? (sen / 100).toFixed(2) : ""; $("laCount").textContent = sen ? `Counted ${rm(sen)}.` : ""; }
    if (t.id === "laSupp") paintKind();
    if (t.id === "laLater") { $("laSen").disabled = t.checked; }
    paintPreview();
  }
  if (form.kind === "transfer") { if (t.id === "ltFrom" || t.id === "ltTo") $("ltDup").hidden = true; paintTransfer(); }
  if (form.kind === "check") checkInput(t);
  if (form.kind === "fix" && t.name === "lfAns") paintFix();
}
/** The sheet repaints its own page when data changes under it (only the account page: forms keep what's typed). */
export function accountsChanged() {
  if (sheetOwner() !== "accounts") return;
  if (form?.kind === "detail") paintAccount();
  else if (form?.kind === "review") paintReview();
  else if (form?.kind === "check") checkChanged();
  else if (form?.kind === "cardEdit") paintCardEdit();
  else if (form?.saved && form.panel) { const el = sheetBody()?.querySelector("[data-savedtiles]"); if (el) el.innerHTML = savedTiles(); } // its listener can land after Save
}
