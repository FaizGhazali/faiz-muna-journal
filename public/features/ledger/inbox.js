// Ledger → Review transactions (#ledger/inbox, #ledgerInbox) and Quick review (#ledger/review, #ledgerReview), Dec 2026:
// everything Ledger has a question about, worked out from the records (logic/recovery.js inboxItems): adjustments still
// unexplained, savings withdrawals not linked, balance checks waiting for an answer, same-day items at a starting balance,
// balances not known yet, and card payments that look like a transfer already recorded. Open, Later and Resolved; whose;
// Undo. Quick review shows one at a time and remembers where you paused (prefs/{person}.ledgerReview).
// Matching an adjustment to purchases, in part or in full, is here too (the sheet, "Resolve an adjustment").
import { $, esc } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { toast } from "../../core/toast.js";
import { ownPrefs } from "../../shell/prefs.js";
import { rm, toSen, shortDate, manualTxn, SYSTEM_CATEGORIES, categorise } from "../../logic/ledger.js";
import { inboxFilter, inboxCounts, quickQueue, openSen, checkResolve } from "../../logic/recovery.js";
import { isKnown, readState, waitingHtml } from "./reads.js";
import { openSheet, closeSheet, sheetHead, sheetBody, sheetOwner } from "./sheet.js";
import * as M from "./money.js";

const review = ownPrefs("ledgerReview");
let ctx, status = "open", owner = "all", lastDone = []; // lastDone: this visit's decisions, newest last, for Undo
let resolving = null; // { adj, made: Set of txn ids written for it }
const CATS = SYSTEM_CATEGORIES.filter((c) => !c.hidden);

export function initInbox(c) {
  ctx = c;
  review.changed?.(() => { if (location.hash.startsWith("#ledger/review")) renderReview(); });
  $("ledgerInbox").addEventListener("click", (ev) => click(ev, "inbox"));
  $("ledgerReview").addEventListener("click", (ev) => click(ev, "review"));
  $("lxSheet").addEventListener("click", sheetClick);
  $("lxSheet").addEventListener("input", (ev) => { if (sheetOwner() !== "inbox") return; if (ev.target.id === "lrSen") ev.target.dataset.typed = "1"; paintResolve(); });
  $("lxSheet").addEventListener("change", (ev) => { if (sheetOwner() === "inbox") paintResolve(); });
}
const ready = () => isKnown("accounts", "adjustments", "inbox", "checks", "moves", "transfers", "txns");
const owners = () => [{ id: "all", name: "Everyone" }, { id: "household", name: "Household" }, ...ctx.people().map((p) => ({ id: p.id, name: p.name }))];
const ownerLabel = (o) => (!o || o === "both" ? "Household" : M.personName(o));

/** For This month: what's left to review, deferred included, or null while it isn't known. */
export function reviewCounts() { return ready() ? inboxCounts(M.inbox()) : null; }

// ---------- the inbox ----------
export function renderInbox() {
  const host = $("ledgerInbox"); if (!host || !ctx?.people().length) return;
  if (!ready()) { host.innerHTML = `<section class="lhero"><h2>Review transactions</h2>${waitingHtml(readState("accounts", "adjustments", "inbox", "checks", "moves", "transfers", "txns"), "What needs a look")}</section>`; return; }
  const all = M.inbox(), byOwner = all.filter((i) => owner === "all" || (owner === "household" ? (i.owner ?? "both") === "both" : i.owner === owner));
  const n = (s) => byOwner.filter((i) => i.status === s).length, list = inboxFilter(all, { status, owner });
  host.innerHTML = `<section class="panel lib" aria-labelledby="libTitle">
    <div class="lhead"><h2 id="libTitle">Review transactions</h2><a class="mini btn" href="#ledger/accounts">Accounts</a></div>
    <p class="note">Questions Ledger can't answer alone. Nothing changes until you choose; Later keeps it here without nagging.</p>
    <div class="seg" role="group" aria-label="Show">${["open", "later", "resolved"].map((s) => `<button type="button" data-status="${s}" aria-pressed="${s === status}">${{ open: "Open", later: "Later", resolved: "Resolved" }[s]} <small>${n(s)}</small></button>`).join("")}</div>
    <label>Whose<select id="libOwner">${owners().map((o) => `<option value="${o.id}"${o.id === owner ? " selected" : ""}>${esc(o.name)}</option>`).join("")}</select></label>
    ${n("open") ? `<a class="btn primary" href="#ledger/review">${ico("play")} Quick review, one at a time</a>` : ""}
    <div class="lib-list">${list.length ? list.map(item).join("") : `<p class="note">${status === "open" ? (n("later") ? `Nothing open. ${n("later")} waiting under Later.` : "All clear. Nothing to review.") : status === "later" ? "Nothing put off for later." : "Nothing resolved yet."}</p>`}</div>
    ${M.adjustments.some((a) => !a.undone && spendGap(a) && openSen(a) > 0) ? `<p class="note">${ico("alert")} Some money left an account without saying what for, so spending history isn't complete even where balances match.</p>` : ""}
  </section>`;
  const sel = $("libOwner"); sel.onchange = () => { owner = sel.value; renderInbox(); };
}
function item(i) {
  const acts = actions(i);
  return `<article class="lib-item" data-item="${esc(i.id)}"><div class="lib-top"><b>${esc(i.title)}</b><small>${esc(ownerLabel(i.owner))}${i.date ? ` · ${shortDate(i.date)}` : ""}</small></div>
    <p class="note">${esc(i.text)}</p>
    ${i.status === "resolved" ? `<p class="note">Resolved${i.decision?.answer ? `: ${esc(answerName(i.decision.answer))}` : ""} by ${esc(M.personName(i.decision?.by))}.</p>` : ""}
    <div class="actions">${acts}</div></article>`;
}
// An adjustment that is money gone without a reason (less in a bank, more owed on a card) can be explained by purchases.
function spendGap(adj) { const a = ctx.accounts().find((x) => x.id === adj.account); return M.isDebt(a) ? adj.amountSen > 0 : adj.amountSen < 0; }
const answerName = (a) => ({ keep: "kept unexplained", included: "already in the balance", applied: "not in the balance yet", zero: "confirmed zero", nopurchase: "no purchase", linked: "linked", both: "kept both", checked: "checked" }[a] ?? a);
// The buttons each kind of question has. A real change (matching, linking, a balance) goes through its own form; the inbox
// only records the decision.
function actions(i) {
  if (i.status === "resolved") return `<button type="button" class="mini" data-undo="${esc(i.id)}">Undo</button>`;
  const later = i.status === "later" ? `<button type="button" class="mini" data-open="${esc(i.id)}">Back to Open</button>` : `<button type="button" class="mini" data-later="${esc(i.id)}">Later</button>`;
  const mine = M.mayChange(i.owner === "both" ? "both" : i.owner);
  if (!mine) return `<span class="note">Only ${esc(M.personName(i.owner))} can answer this.</span> ${later}`;
  const b = (act, label, primary = false) => `<button type="button" class="${primary ? "primary " : ""}mini" data-act="${act}" data-id="${esc(i.id)}">${label}</button>`;
  const per = {
    adjustment: (spendGap(M.adjustments.find((a) => a.id === i.ref.adjustment) ?? {}) ? b("match", "Match to purchases", true) : "") + b("keep", "Keep unexplained"),
    withdrawal: b("link", "Link to a purchase", true) + b("nopurchase", "No purchase"),
    check: b("fix", "Fix the difference", true),
    boundary: b("included", "Already in the balance", true) + b("applied", "Not in it yet"),
    unknown: b("checknow", "Check it now", true) + b("zero", "It's zero"),
    payment: b("linkpay", "Link them", true) + b("both", "They're different"),
  }[i.kind] ?? "";
  return per + later;
}

// ---------- Quick review ----------
export function renderReview() {
  const host = $("ledgerReview"); if (!host || !ctx?.people().length) return;
  if (!ready()) { host.innerHTML = `<section class="lhero"><h2>Quick review</h2>${waitingHtml(readState("accounts", "adjustments", "inbox", "checks", "moves", "transfers", "txns"), "What needs a look")}</section>`; return; }
  const saved = review.get() || {}, own = saved.owner ?? "all";
  const { list, index } = quickQueue(M.inbox(), { owner: own, at: saved.at ?? null }), it = list[index];
  if (!it) {
    const n = inboxCounts(M.inbox());
    host.innerHTML = `<section class="lhero lqr" aria-labelledby="lqrTitle"><h2 id="lqrTitle">All clear</h2><p class="lh-sub">${n.later ? `Nothing open. ${n.later} put off for later: they're under Later in Review transactions.` : "Nothing left to review."}</p>
      <div class="actions"><a class="btn primary" href="#ledger">This month</a><a class="btn" href="#ledger/inbox">Review transactions</a>${lastDone.length ? `<button type="button" data-qundo>Undo the last one</button>` : ""}</div></section>`;
    return;
  }
  host.innerHTML = `<section class="lhero lqr" aria-labelledby="lqrTitle">
    <p class="lh-top"><span>Quick review</span><span>${index + 1} of ${list.length}</span></p>
    <div class="lqr-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${list.length}" aria-valuenow="${index}" aria-label="Reviewed"><i style="width:${Math.round((index / list.length) * 100)}%"></i></div>
    <h2 id="lqrTitle" tabindex="-1">${esc(it.title)}</h2>
    <p class="lh-sub">${esc(it.text)}</p><p class="note">${esc(ownerLabel(it.owner))}${it.date ? ` · ${shortDate(it.date)}` : ""}</p>
    <div class="actions" data-item="${esc(it.id)}">${actions(it)}</div>
    <div class="actions"><button type="button" data-skip="${esc(it.id)}">Skip for now</button><button type="button" data-pause="${esc(it.id)}">Pause</button>${lastDone.length ? `<button type="button" data-qundo>Undo</button>` : ""}</div>
    <label>Whose<select id="lqrOwner">${owners().map((o) => `<option value="${o.id}"${o.id === own ? " selected" : ""}>${esc(o.name)}</option>`).join("")}</select></label>
  </section>`;
  const sel = $("lqrOwner"); sel.onchange = () => { review.save({ ...(review.get() || {}), owner: sel.value, at: null }); renderReview(); };
}
// Where Quick review is: saved per person, so it resumes after a reload or on the other phone.
const savePlace = (at, paused = false) => review.save({ ...(review.get() || {}), at, paused, when: Date.now() });

async function click(ev, where) {
  const b = ev.target.closest("button"); if (!b) return;
  const all = M.inbox(), find = (id) => all.find((i) => i.id === id);
  if (b.dataset.status) { status = b.dataset.status; renderInbox(); return; }
  if (b.dataset.later) return decide(find(b.dataset.later), "later");
  if (b.dataset.open) return decide(find(b.dataset.open), "open");
  if (b.dataset.undo) { const it = find(b.dataset.undo); if (it) { await M.undoItem(it).catch(() => {}); ctx.refresh(); } return; }
  if (b.dataset.skip) { const { list } = quickQueue(all, { owner: (review.get() || {}).owner ?? "all" }), i = list.findIndex((x) => x.id === b.dataset.skip); savePlace(list[i + 1]?.id ?? null); renderReview(); return; }
  if (b.dataset.pause) { await savePlace(b.dataset.pause, true); toast("Paused. Quick review starts here again next time.", { action: { label: "This month", run: () => { location.hash = "#ledger"; } } }); location.hash = "#ledger"; return; }
  if (b.dataset.qundo !== undefined) { const it = lastDone.pop(); if (it) { await M.undoItem(it).catch(() => {}); savePlace(it.id); ctx.refresh(); } return; }
  const act = b.dataset.act, it = act && find(b.dataset.id); if (!it) return;
  if (act === "keep") return decide(it, "resolved", "keep");
  if (act === "nopurchase") { await M.linkMove(M.moves.find((m) => m.id === it.ref.move), { noPurchase: true }).catch(() => {}); return decide(it, "resolved", "nopurchase"); }
  if (act === "match") return openResolve(it.ref.adjustment);
  if (act === "link") return ctx.openLink(it.ref.move);
  if (act === "fix") { const c = M.checks.find((x) => x.id === it.ref.check); if (c) ctx.openFix(c); return; }
  if (act === "checknow") return ctx.openCheck(it.account);
  if (act === "zero") {
    const a = ctx.accounts().find((x) => x.id === it.account); if (!a) return;
    await M.setStart(a.id, { balance: { ...a.balance, sen: 0, at: Date.now(), by: M.me() } }, `${a.name}: zero.`).catch(() => {});
    return decide(it, "resolved", "zero");
  }
  if (act === "included" || act === "applied") {
    const a = ctx.accounts().find((x) => x.id === it.account); if (!a?.balance) return;
    const mid = it.ref.move, inc = new Set(a.balance.included ?? []), app = new Set(a.balance.applied ?? []);
    if (act === "included") { inc.add(mid); app.delete(mid); } else { app.add(mid); inc.delete(mid); }
    await M.setStart(a.id, { balance: { ...a.balance, included: [...inc], applied: [...app] } }).catch(() => {});
    return decide(it, "resolved", act);
  }
  if (act === "linkpay") { await M.linkPayment(it.ref.txn, it.ref.transfer).catch(() => {}); return decide(it, "resolved", "linked"); }
  if (act === "both") return decide(it, "resolved", "both");
}
async function decide(it, st, answer = null) {
  if (!it) return;
  try { await M.decideItem(it, st, answer); } catch (_) { ctx.refresh(); return; } // the other phone got there first: failText says so
  if (st !== "open") lastDone.push({ ...it, status: st });
  if (location.hash.startsWith("#ledger/review")) savePlace(null);
  ctx.refresh();
}
/** After a form elsewhere (a match, a link, a fix) finished an item, Quick review moves on by itself: the item is no longer
 *  open because the records changed, not because a button said so. */

// ---------- matching an adjustment to purchases ----------
export function openResolve(adjId) {
  const adj = M.adjustments.find((a) => a.id === adjId);
  if (!adj) { toast("That adjustment isn't there any more."); return; }
  resolving = { id: adjId, made: new Set((adj.resolved ?? []).filter((r) => String(r.txn).startsWith(`${adjId}_`)).map((r) => r.txn)) };
  paint();
}
function paint() {
  const adj = M.adjustments.find((a) => a.id === resolving.id); if (!adj) { closeSheet(); return; }
  const a = ctx.accounts().find((x) => x.id === adj.account), open = openSen(adj), linked = new Set((adj.resolved ?? []).map((r) => r.txn));
  // Only purchases from this account (or a debit card on it), logged after the check: one logged before was already in the
  // figure that differed, and a credit card's purchase never left this account.
  const same = new Set([adj.account, ...ctx.accounts().filter((a) => a.type === "debit" && a.linkedTo === adj.account).map((a) => a.id)]);
  const near = M.allTxns().filter((t) => t.type === "purchase" && t.amountSen > 0 && same.has(t.account) && (t.at ?? 0) >= (adj.at ?? 0) && !t.adjustment && !linked.has(t.id) && Math.abs(dayDiff(t.date, adj.date)) <= 21).sort((x, y) => Math.abs(dayDiff(x.date, adj.date)) - Math.abs(dayDiff(y.date, adj.date))).slice(0, 8);
  const txnOf = (id) => M.allTxns().find((t) => t.id === id);
  openSheet("inbox", `${sheetHead("Resolve an adjustment")}
    <p><b>${rm(Math.abs(adj.amountSen))}</b> on ${esc(a?.name ?? "an account")} from ${shortDate(adj.date)}: ${esc(adj.reason || "unexplained")}.</p>
    <dl class="lac-tiles"><div><dt>Still unexplained</dt><dd id="lrOpen">${rm(open)}</dd></div><div><dt>Matched</dt><dd>${rm(Math.abs(adj.amountSen) - open)}</dd></div></dl>
    <p class="note">Matching moves no money: the adjustment already changed the balance. The purchase then counts as spending, once.</p>
    ${(adj.resolved ?? []).length ? `<h3>Matched so far</h3><div class="lpbl">${adj.resolved.map((r) => { const t = txnOf(r.txn); return `<div class="lm-reb"><span class="lpbn"><b>${esc(t?.merchant || t?.raw || "Purchase")}</b><small>${t ? shortDate(t.date) : ""} · by ${esc(M.personName(r.by))}</small></span><b class="lpba">${rm(r.sen)}</b><button type="button" class="mini" data-unmatch="${esc(r.txn)}">Undo</button></div>`; }).join("")}</div>` : ""}
    ${open ? `<h3>Match a purchase already logged</h3>${near.length ? `<div class="lpbl">${near.map((t) => `<label class="lm-reb check"><input type="radio" name="lrPick" value="${esc(t.id)}"><span class="lpbn"><b>${esc(t.merchant || t.raw)}</b><small>${shortDate(t.date)} · ${esc(M.personName(t.spentBy))}</small></span><b class="lpba">${rm(t.amountSen)}</b></label>`).join("")}</div>` : `<p class="note">No purchase from this account logged since the check. Add the one it was below.</p>`}
    <h3>…or add the purchase it was</h3>
    <label class="check"><input type="radio" name="lrPick" value="new"> A new purchase</label>
    <div class="two" id="lrNew" hidden><label>Where<input type="text" id="lrWhere" autocomplete="off" placeholder="e.g. Pasar malam"></label><label>Category<select id="lrCat">${CATS.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label><label>Day<input type="date" id="lrDate" value="${adj.date}" max="${ctx.today()}"></label></div>
    <label>How much of it this explains, RM<input type="text" id="lrSen" inputmode="decimal" autocomplete="off" value="${(open / 100).toFixed(2)}"></label>
    <p class="note" id="lrAfter" aria-live="polite"></p>
    <p class="msg" id="lrMsg" aria-live="polite"></p>
    <div class="actions"><button type="button" class="primary" id="lraSave">Match</button></div>` : `<p class="ok">Fully explained.</p><div class="actions"><button type="button" class="primary" data-lxclose>Done</button></div>`}`, { close: () => { resolving = null; } });
}
const dayDiff = (a, b) => (Date.parse(a) - Date.parse(b)) / 864e5;
function paintResolve() {
  if (!resolving || !$("lrSen")) return;
  const pick = sheetBody().querySelector('[name="lrPick"]:checked')?.value, adj = M.adjustments.find((a) => a.id === resolving.id);
  $("lrNew").hidden = pick !== "new";
  const t = pick && pick !== "new" ? M.allTxns().find((x) => x.id === pick) : null;
  if (t && !$("lrSen").dataset.typed) $("lrSen").value = (Math.min(t.amountSen, openSen(adj)) / 100).toFixed(2);
  const sen = toSen($("lrSen").value);
  $("lrAfter").textContent = Number.isInteger(sen) && sen > 0 ? `Unexplained after this: ${rm(Math.max(0, openSen(adj) - sen))}. Cash on the account stays the same.` : "";
}
async function sheetClick(ev) {
  if (sheetOwner() !== "inbox" || !resolving) return;
  const b = ev.target.closest("button"); if (!b) return;
  const adj = M.adjustments.find((a) => a.id === resolving.id); if (!adj) return;
  if (b.dataset.unmatch) {
    b.disabled = true;
    await M.unresolveAdjustment(adj, b.dataset.unmatch, { made: String(b.dataset.unmatch).startsWith(`${adj.id}_`) }).catch(() => {});
    ctx.refresh(); paint(); return;
  }
  if (b.id !== "lraSave") return;
  const pick = sheetBody().querySelector('[name="lrPick"]:checked')?.value, sen = toSen($("lrSen").value), msg = (t) => { $("lrMsg").textContent = t; };
  if (!pick) return msg("Pick a purchase, or A new purchase.");
  let txnId = pick, newTxn = null, txn = null;
  const a = ctx.accounts().find((x) => x.id === adj.account);
  if (pick === "new") {
    const where = $("lrWhere").value.trim(), date = $("lrDate").value;
    if (!where) return msg("Type where it was, like Pasar malam.");
    if (!Number.isInteger(sen) || sen <= 0) return msg("Type how much, like 65.00.");
    if (!date || date > ctx.today()) return msg("Pick a day up to today.");
    txnId = `${adj.id}_${(adj.resolved?.length ?? 0) + (adj.log?.length ?? 0)}`;
    const r = categorise(where, []);
    newTxn = manualTxn(a, { spentBy: M.me(), date, amount: (sen / 100).toFixed(2), type: "purchase", raw: where, cat: $("lrCat").value, merchant: r.merchant || where }, Date.now());
    txn = { id: txnId, ...newTxn };
  } else txn = M.allTxns().find((t) => t.id === pick);
  const ok = checkResolve(adj, pick === "new" ? null : txn, sen);
  if (!ok.ok) return msg(ok.error);
  b.disabled = true;
  try { await M.resolveAdjustment(adj.id, { txnId, newTxn, sen }); } catch (_) { b.disabled = false; paint(); return; }
  ctx.refresh(); paint();
}
export function inboxChanged() { if (sheetOwner() === "inbox" && resolving) { const typing = sheetBody()?.querySelector("input:focus"); if (!typing) paint(); } }
