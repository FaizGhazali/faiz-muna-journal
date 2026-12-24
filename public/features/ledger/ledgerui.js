// The Ledger journal (#ledger view, picked on the wheel), in four tabs since 22 Dec 2026 (LEDGER_TABS in
// logic/ledgertabs.js): This month (month.js), Spending (spending.js + trends.js), Cards (renderCards here, import.js,
// rules.js) and Plan (plan.js + income.js). This file loads the data, paints the tabs and owns what they share: the Add
// spending sheet, the list of items with fixing in place, and the cards. All maths lives in logic/ (pure).
import { cashbackDetails } from "./cashback.js";
import { collection, doc, setDoc, getDoc, getDocs, deleteDoc, onSnapshot, query, where, writeBatch } from "../../core/fs.js";
import { $, esc, today, addDays } from "../../core/util.js";
import { confirmDelete } from "../../core/confirm.js";
import { toast, hide as hideToast } from "../../core/toast.js";
import { canEdit, viewOnly, selfId } from "../../core/owner.js";
import { failText } from "../../core/outcome.js";
import { backAction } from "../../core/returnto.js";
import { viewNow } from "../../core/journal.js";
import {
  SYSTEM_CATEGORIES, PRESETS, toSen, rm, shortDate, norm, categorise, lastStatement, cycleView, cycleOf, cycleForTxn, prevStatement, statementView, computeRebate,
  manualTxn, payWarning, warningText, tierLabel, ruleMatches, topUpToCap, setelFeeBps, SETEL_FEE_BPS,
} from "../../logic/ledger.js";
import { suggestPattern } from "../../logic/ledgerimport.js";
import { shopKey, byNick, usualCat, nickMap, findItems } from "../../logic/bucketspend.js";
import { SEARCH_MIN } from "../../logic/search.js";
import { ledgerShopNames, whereChoices, whereMatches } from "../../logic/shops.js";
import { LEDGER_TABS, ledgerRoute, sameSpending, lastPaidWith, payForecast, afterSpending, rebateHistory, upcomingDates } from "../../logic/ledgertabs.js";
import { createOutbox } from "../../logic/outbox.js";
import { recentMerchants } from "../../logic/daily.js";
import { initMonth, renderMonth, rebateWord, rebateSen } from "./month.js";
import { initSpending, renderSpending, spendingItems, spendWho, showAllItems } from "./spending.js";
import { initImport, startImport, renderImport, stopImport, importing } from "./import.js";
import { initTrends, renderTrends } from "./trends.js";
import { initRules, startRules, renderRules, closeRules } from "./rules.js";
import { ensureSeeds, addAccount, saveItem } from "./seeds.js";
import { beginReads, readState, isKnown, moneyState, follow, waitingHtml, RETRY } from "./reads.js";
import { initPlan, planSubs, renderPlan, planState, billEntry, monthView, billsView, noPlanYet, stopPlanReads, planClick } from "./plan.js";
// Today (decision 02, through app.js): bills due or overdue and how sure that is, the shared ticks, and opening a bill here.
export { todayBills, billFacts, reviewBill, spendLeft, paydayFacts } from "./plan.js";
import { bucketsOf, txnBucket, ownBucket } from "../../logic/moneyplan.js";
import { initSpend, renderSpend, shopHtml, editCollections, searchEveryMonth } from "./spend.js";
export { allSpending, loadSpending, editShop, editCollections } from "./spend.js";
import { allSpending as allTxns, loadSpending as loadTxns, historyLoaded } from "./spend.js";
import { initAnalytics, renderAnalytics } from "./analytics.js";
import { initFuel, renderFuel } from "./fuel.js";
import { initDocs, openDocs, refreshDocs, resumeDocs, afterSignIn, docsOn } from "./docsui.js";
import { initTax, TAX, refreshTax, taxDocEntry, openTaxFor, scanToTax, scanCases } from "./taxui.js";
export { scanToTax, scanCases }; // for the scan intake sheet (shell/scanin.js), wired in app.js
import { startTaxCases, stopTaxCases } from "./taxcases.js";
import { startPapers, stopPapers, syncSoon } from "./evidence/papers.js";
import { findCaseEntry } from "./taxcaseui.js";
import { initSalaryBank } from "./salarybank.js";
import { initIncome, renderIncome, incomeEntry, openIncome } from "./income.js";
import { ico } from "../../core/icons.js";
import { amountsButton } from "../../core/privacy.js";
import { chooseButton } from "../../shell/amounts.js";
// Accounts, recovery, savings, allocations and the guide (Dec 2026, Ledger-Complete).
import { initSheet } from "./sheet.js";
import * as Money from "./money.js";
import { initAccounts, renderAccounts, accountsChanged, openFix, openCheck, openAddAccount, openCardReview } from "./accounts.js";
import { initInbox, renderInbox, renderReview, inboxChanged, openResolve, reviewCounts } from "./inbox.js";
import { initGoals, renderGoals, goalsChanged, openLink, fundingGoals } from "./goals.js";
import { initAlloc, renderAlloc, renderMonthReview } from "./alloc.js";
import { initGuide, renderGuide, startCard, startCardClick, sheetHint } from "./guide.js";
import { canPayWith, cardDebt } from "../../logic/accounts.js";
import { heroState, pickCard, walletSummary } from "../../logic/cardview.js";
import { walletHtml, detailHtml } from "./cardsview.js";
import { checkMove as checkMoveFn } from "../../logic/savings.js";
import { instalment } from "../../logic/allocation.js";
import { payOf, monthOf } from "../../logic/moneyplan.js";

const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
};
const ACCT_KEY = "journal-ledger-acct";
const LOAD_DAYS = 400; // a year and a bit, for trends later
const PAGE = 15; // items on Spending before "Show more"
const LATEST = 3; // items on This month
const KINDS = { purchase: "Spend", payment: "Card payment", refund: "Refund" };
const ITEM_KINDS = { ...KINDS, fee: "Fee", rebate_credit: "Rebate" }; // how an item's kind reads in the list
const TYPES = { credit_card: "Credit card", debit: "Debit card", ewallet: "E-wallet", cash: "Cash", bank: "Bank account" };
const CATS = SYSTEM_CATEGORIES.filter((c) => !c.hidden);
const cat = (id) => SYSTEM_CATEGORIES.find((c) => c.id === id) ?? SYSTEM_CATEGORIES.find((c) => c.id === "other");

let db, commit, people, me, unsubs = [], seeded = false;
let accounts = [], programs = [], aliases = [], cycles = {}, txns = [], credits = [], rebates = {}, shopNames = [], incomes = [], taxRecords = [];
// "Always categorise" offer after a category is changed by hand: { raw, cat, pattern, host, msg }.
let offer = null, openRow = null;
// The add form. catAuto: the category came from a merchant rule (it follows the shop until picked by hand).
// bucket / bucketPicked: "Counts in", which follows the category and shop until a chip is tapped.
const f = { who: null, type: "purchase", amount: "", raw: "", cat: "other", catAuto: true, bucket: null, bucketPicked: false, account: null, date: today(), fundGoal: "", fundAmt: "" }; // account null = the app's pick (acct()); fundGoal/fundAmt = "Pay part from savings"
let msg = "", cardForm = false, backToAdd = false, cardMsg = "", formKey = "", extra = 0, listKey = "", itemQ = "", accountsIn = false;
// The Recent item being fixed in place (its own row turns into the form): { id, where, who, type, amount, raw,
// cat, account, date, msg }. where = the Where text it opened with. While it's open the list isn't redrawn.
let edit = null;
// The row just saved glows for FLASH_MS; kept here so a live redraw carries the glow on instead of cutting it.
const FLASH_MS = 1800;
let flashed = null; // { id, at }

// Each person logs and fixes only their own spending (core/owner.js); older items with no spentBy are anyone's.
const who = () => (people().some((p) => p.id === f.who) && canEdit(f.who) ? f.who : me());
const own = (t) => !t.spentBy || canEdit(t.spentBy);
const whoSeg = (name, sel, idp) => { const ps = people().filter((p) => canEdit(p.id)); return ps.length < 2 ? "" : `<div class="lbl mwho"><span>${name}</span><div class="seg">${ps.map((p) => `<input type="radio" name="${idp}Who" id="${idp}w-${p.id}" value="${p.id}"${p.id === sel ? " checked" : ""}><label for="${idp}w-${p.id}">${esc(p.name)}</label>`).join("")}</div></div>`; };
const live = () => accounts.filter((a) => a.active !== false).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
// What it's paid with: the one picked, else what you last used at this shop, else the last one used on this phone.
// A purchase is paid with money you hold, a card or a debit card: never a loan or an investment (accounts.js canPayWith).
const payable = () => live().filter((a) => (f.type === "payment" ? a.type === "credit_card" && !a.supplementaryOf : canPayWith(a)));
function acct() {
  const list = payable(), by = (id) => list.find((a) => a.id === id);
  return by(f.account) ?? by(f.type === "purchase" ? lastPaidWith(txns, whereRaw(), who(), list.map((a) => a.id)) : null) ?? by(store.get(ACCT_KEY, "")) ?? list[0] ?? null;
}
const personName = (id) => people().find((p) => p.id === id)?.name ?? "";

export { billsDue, billsRange, payBill, undoPayBill } from "./plan.js";

// A saved Stocky receipt can become one Ledger purchase (decision 07, features/stocky/receipt.js through app.js).
// Money always asks: the receipt page shows the amount and card and this only runs on its Confirm. The doc id is
// fixed per receipt (ledgerTxnId), so a retry after a failure, or a double tap, saves it once. Always the signed-in
// person's own spending (spentBy = me(), as the rules want).
export const receiptLedger = {
  accounts: () => live().map((a) => ({ id: a.id, name: a.name })),
  account: () => acct()?.id ?? null,
  txns: () => txns,
  me: () => me(),
  name: personName,
  async save({ id, receiptId, shop, date, amountSen, account }) {
    const a = live().find((x) => x.id === account);
    if (!a) throw new Error("no-account");
    const raw = String(shop || "Shop").trim(), r = categorise(raw, aliases);
    const t = { ...manualTxn(a, { spentBy: me(), date, amount: (amountSen / 100).toFixed(2), type: "purchase", raw, cat: r.rule && r.cat !== "payment" ? r.cat : "groceries", merchant: r.merchant || raw }, Date.now()), receipt: receiptId };
    store.set(ACCT_KEY, a.id);
    await commit(() => saveItem(db, id, t, a), `Saved ${rm(amountSen)} at ${raw} in Ledger for ${personName(me())}.`, { waiting: `${rm(amountSen)} at ${raw} is kept on this phone and still waiting to reach Ledger.` });
  },
};
// Income Tax's Create expense (taxcases.js writes it in one transaction with the case, id tax_<case id>): the same
// purchase shape Add spending saves, always the signed-in person's own.
function taxTxn({ account, date, amountSen, merchant, cat, caseId }) {
  const raw = String(merchant || "Purchase").trim(), r = categorise(raw, aliases);
  return { ...manualTxn(account, { spentBy: me(), date, amount: (amountSen / 100).toFixed(2), type: "purchase", raw, cat: cat || (r.rule && r.cat !== "payment" ? r.cat : "other"), merchant: r.merchant || raw }, Date.now()), taxCase: caseId };
}
// Stocky's side of the one shop list (from app.js): its shop names, what it bought at a shop, renaming its rows.
let stocky = { shops: () => [], at: () => null, since: () => null, rename: async () => 0 };
// For Stocky (through app.js): every shop Ledger has spending at, so one shop list serves both journals.
export const ledgerShops = () => ledgerShopNames(txns, shopNames);
// For the Shops pop-up (through app.js): the live spending, saved shop names, the plan (payday) and accounts.
export const ledgerData = () => ({ txns, shops: shopNames, plan: planState().plan, accounts });
// Tells Stocky (opts.shopsChanged) when that list changes, so its shop picker never misses a shop.
let shopsChanged = () => {}, shopsSeen = "", changed = () => {};
function checkShops() { const k = ledgerShops().join("|"); if (k !== shopsSeen) { shopsSeen = k; shopsChanged(); } }
export function initLedger(opts) {
  ({ db, commit, people, me } = opts);
  txnReads = opts.readsChanged || txnReads;
  if (opts.stocky) stocky = opts.stocky;
  if (opts.shopsChanged) shopsChanged = opts.shopsChanged;
  if (opts.changed) changed = opts.changed; // anything in Ledger changed (the Shops pop-up repaints)
  wire();
  initImport({
    db: () => db, commit, people, me, today, accounts: () => accounts, programs: () => programs, aliases: () => aliases, txns: () => txns,
    refresh: () => refreshLedger(), offer: makeOffer, paintOffer, history: olderTxns, accountsState: () => readState("accounts"),
  });
  const shared = { db: () => db, commit, people, today, accounts: () => live(), programs: () => programs, cycles: () => cycles, txns: () => txns, incomes: () => incomes, refresh: () => refreshLedger(), rebates: () => rebates, shops: () => shopNames, loadedFrom: () => loadedFrom || addDays(today(), -LOAD_DAYS), spendWho, openStore: opts.openStore ?? (() => {}) };
  initMonth({ ...shared, openAdd, outbox: outboxHtml, rebateFacts, guideCard: () => startCard(), guideClick: startCardClick, reviewCounts: () => reviewCounts(), cash: () => cashFacts() });
  initSpending({ ...shared, itemsChanged: () => { extra = 0; } });
  initTrends(shared);
  initRules(shared);
  initPlan({ ...shared, me, budget: () => Money.budgetFn(), monthChanged: () => renderMonth(), planChanged: () => { renderAnalytics(); renderSpending(); renderIncome(); paintSum(); paintSaved(); }, billsChanged: opts.billsChanged, readsChanged: opts.readsChanged });
  initAnalytics(shared);
  initFuel(shared);
  initDocs({ db: () => db, commit, me, refresh: () => refreshDocs(findEntry) });
  initSalaryBank({ db: () => db, accounts: () => accounts, incomes: () => incomes, me, refresh: () => renderIncome() });
  initIncome({ ...shared, me, token: opts.token, taxRoute: TAX });
  initTax({ ...shared, me, taxRecords: () => taxRecords, openIncome, incomeEntry, allTxns, loadTxns, historyLoaded, aliases: () => aliases, recordsReady: () => readState("income", "txns") === "ready", docsChanged: () => refreshDocs(findEntry),
    payable: () => live().filter((a) => canPayWith(a)), buildTxn: taxTxn });
  afterSignIn();
  initSpend({ ...shared, own, aliases: () => aliases, stocky });
  initSheet();
  const money = { db: () => db, commit, people, me, today, accounts: () => accounts, txns: () => txns, incomes: () => incomes, paid: () => planState().paid, programs: () => programs,
    cycles: () => cycles, plan: () => planState().plan, billsDueSen: () => billsView()?.toPaySen ?? 0, loadedFrom: () => loadedFrom || addDays(today(), -LOAD_DAYS), changed: () => refreshLedger() };
  Money.initMoney(money);
  const more = { ...money, refresh: () => refreshLedger(), monthView, planState, commitments: () => planState().commitments, openSpending: openSpendingWith,
    openResolve: (id) => openResolve(id), openLink: (id) => openLink(id), openFix: (c) => openFix(c), openCheck: (id) => openCheck(id), refreshMonth: () => renderMonth() };
  initAccounts({ ...more, uploadCard, rebateFacts }); initInbox(more); initGoals(more); initAlloc(more); initGuide(more);
  $("me").addEventListener("change", () => { f.who = null; formKey = ""; refreshLedger(); });
  $("ledgerTabs").innerHTML = LEDGER_TABS.map((t) => `<a href="${t.href}" data-ltab="${t.id}">${TAB_ICONS[t.id] ? ico(TAB_ICONS[t.id]) : ""}<span>${t.label}</span></a>`).join("") + `${amountsButton({ label: true, cls: "am-tab" })}${chooseButton("am-tab")}<span class="ltool" id="ledgerTool"></span>`;
  $("ledgerEye").innerHTML = amountsButton({ label: true }) + chooseButton();
  // The tab's one action, at the end of the tab row on a computer (on a phone it stays in the page). Each goes to the
  // feature that owns it; nothing here writes.
  $("ledgerTabs").addEventListener("click", (ev) => {
    const b = ev.target.closest("#ledgerTool button"); if (!b) return;
    if (b.dataset.lgadd != null) openAdd();
    else if (b.dataset.laddcard != null) openCardForm();
    else if (b.dataset.lx === "add") openAddAccount();
    else if (b.dataset.lp) planClick(b);
  });
  addEventListener("viewchange", paintTabs); // fired by showView (activities.js) once the page is on screen
}
const TAB_ICONS = { month: "calendar", spending: "chart", accounts: "bank", cards: "card", plan: "pie" };
// The one action of the tab on show (the desktop toolbar), redrawn only when it changes so focus stays on it.
let toolKey = "";
function paintTool() {
  const el = $("ledgerTool"); if (!el) return;
  const { page } = route(), plan = planState().plan;
  const t = ["month", "spending"].includes(page) && live().length ? ["lgadd", "plus", "Add spending", 'data-lgadd aria-haspopup="dialog"']
    : page === "accounts" && isKnown("accounts") ? ["lx", "plus", "Add account", 'data-lx="add" aria-haspopup="dialog"']
    : page === "cards" && !cardForm ? ["laddcard", "plus", "Card or wallet", "data-laddcard"]
    : page === "plan" && plan ? ["lp", "pen", "Edit plan", 'data-lp="edit-plan"'] : null;
  const key = t ? t[0] : "";
  if (key === toolKey) return;
  toolKey = key;
  el.innerHTML = t ? `<button type="button"${t[0] === "laddcard" ? "" : ' class="primary"'} ${t[3]}>${ico(t[1])} ${t[2]}</button>` : "";
}
// The tab on show: data-page on #ledger says which of its parts are visible (data-on, styles.css).
const route = () => ledgerRoute(viewNow() === "ledger" ? location.hash : "");
// From a card on Accounts or Check balances: the import opens on Cards with that card first in the list (a hint, never a pick).
function uploadCard(id) {
  if (!accounts.some(a => a.id === id)) return;
  const open = () => requestAnimationFrame(() => {
    if (route().page === "cards") startImport(id);
  });
  if (route().page === "cards") open();
  else {
    addEventListener("viewchange", open, { once: true });
    location.hash = "#ledger/cards";
  }
}
function paintTabs() {
  const on = viewNow() === "ledger", { tab, page } = route();
  if (!on || page !== "cards") document.querySelector(".lcv-popup[open]")?.close();
  if (importing() && (!on || page !== "cards")) stopImport(); // the import's dialog never stays over another page
  $("ledgerTabs").hidden = $("ledgerEye").hidden = !on;
  $("ledgerTabs").querySelectorAll("a").forEach((a) => (a.dataset.ltab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  if (!on) return;
  $("ledger").dataset.page = page;
  refreshLedger();
}
// Cards' wallet (cardsview.js walletHtml): the picker, and the all-cards menu with the subtotal, what it leaves out and
// the dates coming up. Beside the picked card from 931 px, a row of buttons above it under that.
function renderCardsSide() {
  const host = $("ledgerCardsSide"); if (!host) return;
  const cards = live().filter((a) => a.type === "credit_card");
  if (!cards.length || !isKnown("txns", "cycles")) { paintCards(host, ""); return; }
  const day = today(), list = cardList(cards, day);
  const dates = upcomingDates(list.map(({ a, debt }) => ({ id: a.id, name: a.name, debt })), day);
  paintCards(host, walletHtml({ list, sel: selCard, day, sum: walletSummary(list.map(({ a, debt }) => ({ id: a.id, name: a.name, debt })), day),
    futureSen: futureDebt(day), cache: readState("txns", "cycles") === "cache", dates, menuOpen: cardsMenu, adding: cardForm }));
}
export function startLedger() {
  beginReads();
  if (signedIn !== selfId()) { accounts = []; programs = []; aliases = []; shopNames = []; }
  takeOver();
  const changedRead = () => { refreshLedger(); txnReads(); };
  const sub = (name, fn) => unsubs.push(onSnapshot(collection(db, name), (s) => { fn(s.docs.map((d) => ({ id: d.id, ...d.data() }))); refreshLedger(); }));
  unsubs.push(follow(collection(db, "ledgerAccounts"), "accounts", (x) => { accounts = x; accountsIn = readState("accounts") === "ready"; }, () => refreshLedger()));
  unsubs.push(follow(collection(db, "ledgerPrograms"), "programs", (x) => { programs = x; }, () => refreshLedger()));
  sub("ledgerAliases", (x) => { aliases = x; });
  unsubs.push(follow(collection(db, "ledgerCycles"), "cycles", (x) => { cycles = Object.fromEntries(x.map((c) => [c.id, c])); }, changedRead));
  unsubs.push(follow(collection(db, "ledgerRebates"), "rebates", (x) => { rebates = Object.fromEntries(x.map((r) => [r.id, r])); }, changedRead));
  sub("ledgerShops", (x) => { shopNames = x; checkShops(); });
  unsubs.push(follow(collection(db, "ledgerIncome"), "income", (x) => {
    incomes = x.filter((i) => !i.taxType && /^\d{4}-\d{2}-\d{2}$/.test(i.date || "") && Number.isInteger(i.amountSen));
    taxRecords = x.filter((i) => ["ea", "relief"].includes(i.taxType) && /^\d{4}$/.test(i.year || ""));
  }, changedRead));
  const valid = (x) => x.filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date || "") && Number.isInteger(t.amountSen));
  loadedFrom = addDays(today(), -LOAD_DAYS);
  unsubs.push(follow(query(collection(db, "ledgerTxns"), where("date", ">=", loadedFrom)), "txns", (x, pending) => { txns = valid(x); sending = pending; settleOld(); }, () => { changedRead(); checkShops(); }));
  // Every rebate the bank ever credited (a handful), so an old statement's isn't called missing just because spending
  // is only loaded LOAD_DAYS back.
  unsubs.push(follow(query(collection(db, "ledgerTxns"), where("type", "==", "rebate_credit")), "credits", (x) => { credits = valid(x); }, changedRead));
  unsubs.push(...planSubs(db));
  unsubs.push(...Money.moneySubs(db));
  startTaxCases(db, taxChanged); startPapers();
  if (!seeded) { seeded = true; ensureSeeds(db).catch(() => { seeded = false; }); }
}
// Money from before is dropped, never shown as if it were fresh; a form being typed stays (startLedger clears it only for
// someone else).
// Spending from before the live list (LOAD_DAYS), for an import whose dates reach further back. -> [txn] or throws.
async function olderTxns(from) {
  const until = loadedFrom || addDays(today(), -LOAD_DAYS);
  if (!from || from >= until) return [];
  const s = await getDocs(query(collection(db, "ledgerTxns"), where("date", ">=", from)));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((t) => t.date < until && Number.isInteger(t.amountSen));
}
export function stopLedger() {
  cashbackDate = "";
  stopImport(); stopTaxCases(); stopPapers();
  unsubs.forEach((u) => u()); unsubs = []; beginReads(); stopPlanReads(); Money.stopMoney();
  txns = []; credits = []; incomes = []; taxRecords = []; cycles = {}; rebates = {}; sending = new Set(); accountsIn = false;
}
let signedIn = null, loadedFrom = "", sending = new Set(); // sending: items this phone wrote that the database hasn't answered
// For Day Review (decision 03): whether spending has arrived ("loading" | "ready" | "cached" | "failed").
let txnReads = () => {};
export const txnsState = () => ({ pending: "loading", cache: "cached" })[readState("txns")] ?? readState("txns");
// What rebateHistory() may be sure about: the full list of credits once the database has confirmed it, else the loaded
// spending, which only goes back to loadedFrom.
function rebateFacts() {
  const rest = { cycles, rebates }, settled = readState("cycles", "rebates") === "ready";
  if (readState("credits") === "ready") return { ...rest, txns: credits, sure: settled };
  const seen = new Set(txns.map((t) => t.id));
  return { ...rest, txns: [...txns, ...credits.filter((t) => !seen.has(t.id))], sure: settled && readState("txns") === "ready", from: loadedFrom };
}

// Someone (else) signed in: nothing typed or waiting carries over, and what this phone still has of theirs is picked up.
// Also from refreshLedger(), as the demo only knows who's playing once the people have loaded.
function takeOver() {
  if (signedIn === selfId()) return;
  signedIn = selfId(); edit = null; offer = null; openRow = null; draftId = null; saved = null;
  clearForm(); outbox.open(); settleOld();
}
// A receipt changed: its page, an open files sheet, and its papers' place and name in OneDrive follow.
function taxChanged() { refreshTax(); refreshDocs(findEntry); syncSoon(); }
export function refreshLedger() {
  if (!$("ledgerAdd") || !people().length) return;
  takeOver();
  renderPlan(); // draws This month too (monthChanged)
  renderSpending();
  renderSpend();
  renderAnalytics();
  renderFuel();
  renderIncome();
  if (db) { startTaxCases(db, taxChanged); startPapers(); syncSoon(); } // once the signed-in person is known (no-op after that)
  refreshTax();
  refreshDocs(findEntry); resumeDocs(findEntry);
  renderAdd();
  renderImport();
  renderRules();
  renderCards(); renderCardsSide(); paintTool();
  renderTrends();
  renderList();
  Money.watchOlder(db); // an account's starting balance older than the loaded spending reads the days before it too
  renderAccounts(); renderInbox(); renderReview(); renderGoals(); renderAlloc(); renderMonthReview(); renderGuide();
  accountsChanged(); inboxChanged(); goalsChanged();
  changed();
}
// For This month: the household's cash next to the plan (Accounts' own sums), or null until it's known.
function cashFacts() {
  if (!live().length || !isKnown("accounts", "txns", "transfers", "adjustments", "goals", "moves") || !Money.olderReady()) return null;
  const p = Money.positionFor("household");
  return { cashSen: p.liquidSen, reservedSen: p.reservedSen + p.holdsSen, dueSen: p.dueSoonSen, afterSen: p.cashAfterSen, unknown: p.liquidUnknown.length + p.debtUnknown.length, complete: p.complete, any: p.liquidKnown > 0 };
}

// ---------- add spending ----------
// One sheet over whatever page you're on (#lgSheet): amount, where, paid with and category on top, the rest under More
// options. After saving, the same sheet says so (a toast would sit behind it) with Undo, Next one and Done.
let savingSpending = false, moreOpen = false;
let draftId = null;  // the doc id kept through a refused save, so trying again writes the same item
let dupSeen = "";    // "Add it again" said for exactly this spending
let saved = null;    // what the Saved panel is about: { id, form, what, receipt: { shop, date } | null }
// What was sent and not yet answered, or refused (logic/outbox.js), kept on this phone for the person who typed it.
const BOX_KEY = "journal-ledger-unsent-";
const outbox = createOutbox({
  load: () => { try { return JSON.parse(store.get(BOX_KEY + signedIn, "[]")) || []; } catch (_) { return []; } },
  store: (list) => { if (signedIn) store.set(BOX_KEY + signedIn, JSON.stringify(list)); },
  changed: outboxChanged,
});
function clearForm() { Object.assign(f, { amount: "", raw: "", cat: "other", catAuto: true, bucket: null, bucketPicked: false, account: null, type: "purchase", fundGoal: "", fundAmt: "" }); formKey = ""; }
// The fields someone typed or picked: has the form changed since Save was tapped?
const typing = () => JSON.stringify([f.type, f.amount, f.raw, f.cat, f.account, f.date, f.who, f.bucketPicked && f.bucket, f.fundGoal, f.fundAmt]);
const sheetOpen = () => $("lgSheet").open;
const typed = () => !!(f.amount.trim() || f.raw.trim());

// #ledgerAdd is only the form for a card or wallet: first thing on This month, and on Cards when asked for.
function renderAdd() {
  const card = $("ledgerAdd"), first = accountsIn && !live().length;
  card.hidden = !(first || (cardForm && route().page === "cards"));
  if (card.hidden) { if (!cardForm) card.innerHTML = ""; } else renderCardForm(card);
  if (sheetOpen()) { if (saved) paintSaved(); else renderForm(); }
}
function renderForm() {
  const host = $("lgSheet"), a = acct(), pay = f.type === "payment";
  // Drawn once per shape, so new data from the other phone never wipes what's being typed.
  const key = [who(), f.type, live().map((x) => x.id + x.name).join(","), people().map((p) => p.id + p.name).join(",")].join("|");
  if (key !== formKey || !$("lgAmt")) {
    formKey = key;
    const recent = pay || f.raw.trim() ? [] : recentMerchants({ self: who(), day: today(), txns });
    host.innerHTML = `<div class="gsin ladd">${sheetHint()}
      <div class="mhead"><h2 id="lgSheetTitle">${pay ? "Log a card payment" : f.type === "refund" ? "Log a refund" : "Add spending"}</h2><button type="button" class="mini lsx" id="lgClose">Close</button></div>
      <div class="lgbig"><label for="lgAmt">Amount</label><span class="lgleft" id="lgLeft"></span>
        <span class="lgrm"><b aria-hidden="true">RM</b><input type="text" id="lgAmt" inputmode="decimal" autocomplete="off" placeholder="0.00" aria-label="Amount in ringgit" value="${esc(f.amount)}"></span></div>
      ${pay ? "" : `<div class="lgwhere"><label>Where<input type="text" id="lgRaw" autocomplete="off" autocapitalize="words" enterkeyhint="done" role="combobox" aria-autocomplete="list" aria-controls="lgSug" aria-expanded="false" placeholder="Shop, e.g. Setel or Econsave" value="${esc(f.raw)}"></label>
        <div class="sk-menu lgsug" id="lgSug" role="listbox" aria-label="Shops" hidden></div>
        ${recent.length ? `<div class="chips lgrecent" id="lgRecent" role="group" aria-label="Recent shops">${recent.map((x) => `<button type="button" class="chip" data-lgshop="${esc(x)}">${esc(x)}</button>`).join("")}</div>` : ""}</div>`}
      <div class="${pay ? "" : "two"}">
        <label>${pay ? "Card" : "Paid with"}<select id="lgAcct">${payable().map((x, _, all) => `<option value="${x.id}"${x.id === a?.id ? " selected" : ""}>${esc(x.name)}${x.last4 && all.filter((y) => y.name === x.name).length > 1 ? ` ··${esc(x.last4)}` : ""}</option>`).join("")}</select></label>
        ${pay ? "" : `<label>Category<select id="lgCat">${CATS.map((c) => `<option value="${c.id}"${c.id === f.cat ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>`}
      </div>
      <p class="note lgwhy" id="lgWhy"></p>
      <details class="lgmore" id="lgMore"${moreOpen ? " open" : ""}><summary><span>More options</span><span class="note" id="lgQuick"></span></summary><div class="lgmorein">
        <div class="chips" role="group" aria-label="Kind">${Object.entries(KINDS).map(([k, v]) => `<button type="button" class="chip" data-ltype="${k}" aria-pressed="${k === f.type}">${v}</button>`).join("")}</div>
        ${whoSeg(pay ? "Paid by" : "Spent by", who(), "lg")}
        <label>Day<input type="date" id="lgDate" value="${esc(f.date)}" max="${today()}"></label>
        <div id="lgBucket"></div>
        <div id="lgFund"></div>
        <button type="button" class="mini" id="lgCard">${ico("plus")} Card or wallet</button>
      </div></details>
      <dl class="lgafter" id="lgAfter" hidden></dl>
      <div class="lwarn" id="lgWarn" role="status" hidden></div>
      <div class="lwarn" id="lgDup" role="alert" hidden></div>
      <p class="msg" id="lgMsg" aria-live="polite"></p>
      <div class="actions"><button type="button" class="primary" id="lgSave">Save</button></div>
    </div>`;
  }
  paintSug(); paintWhy(); paintFund(); paintSum();
  $("lgMsg").textContent = msg;
}
// Everything the form works out from what's typed: what's left, what this leaves, the payday forecast, warnings, Save.
function paintSum() {
  if (!sheetOpen() || !$("lgAmt")) return;
  // Without the item being sent from this very form: this phone's list already has it while the database hasn't answered.
  const v = monthView(today(), { without: draftId }), sen = toSen(f.amount), pay = f.type === "payment";
  const left = $("lgLeft"); left.hidden = pay || noPlanYet();
  left.innerHTML = !v ? (moneyState() === "failed" ? "What's left couldn't be loaded" : "Loading what's left…") : `${v.freeSen < 0 ? `<b class="over">${rm(-v.freeSen)}</b> over` : `<b>${rm(v.freeSen)}</b> left`}${v.estimate ? ", estimate" : ""}`;
  // The month as it will be with this in it, by the same sums as after saving (null when it doesn't change this month).
  const fund = fundSen(), budgetSen = fund > 0 && fund <= sen ? sen - fund : undefined;
  const after = v && sen > 0 ? afterSpending(v, { type: f.type, cat: f.cat, date: f.date, amountSen: f.type === "refund" ? -sen : sen, ...(budgetSen != null ? { budgetSen } : {}) }) : null;
  const fc = after ? payForecast(after, today()) : null, box = $("lgAfter");
  const money = (n) => `<dd class="${n < 0 ? "over" : ""}">${n < 0 ? `${rm(-n)} over` : rm(n)}</dd>`;
  box.hidden = !after;
  box.innerHTML = after ? `${budgetSen != null ? `<div><dt>Purchase<small>one item in Spending</small></dt><dd>${rm(sen)}</dd></div><div><dt>From savings</dt><dd>−${rm(fund)}</dd></div><div><dt>Counts against this month</dt><dd>${rm(budgetSen)}</dd></div>` : ""}<div class="big"><dt>Left after this</dt>${money(after.freeSen)}</div>${fc ? `<div><dt>Payday forecast<small>if you keep spending ${rm(fc.paceSen, { whole: true })} a day</small></dt>${money(fc.leftSen)}</div>` : ""}` : "";
  const day = f.date === today() ? "Today" : f.date ? shortDate(f.date) : "No day";
  $("lgQuick").textContent = [personName(who()), day, f.type === "purchase" ? "" : KINDS[f.type]].filter(Boolean).join(" · ");
  if ($("lgAcct") && !f.account) { const a = acct(); if (a) $("lgAcct").value = a.id; }
  paintWarn();
  if (dupKey() !== $("lgDup").dataset.key) $("lgDup").hidden = true; // the question was about something else
}
// "Pay part from savings" (under More options): a goal this person may take from, and how much of the purchase.
const fundSen = () => (f.type === "purchase" && f.fundGoal && f.fundAmt.trim() ? toSen(f.fundAmt) : 0);
function paintFund() {
  const el = $("lgFund"); if (!el) return;
  const goals = f.type === "purchase" ? fundingGoals() : [];
  if (!goals.some((g) => g.id === f.fundGoal)) f.fundGoal = "";
  const key = goals.map((g) => g.id + g.balanceSen).join(",") + f.type;
  if (el.dataset.k === key && $("lgFundGoal")) return; // keeps what's typed
  el.dataset.k = key;
  el.innerHTML = goals.length ? `<label>Pay part from savings <small>optional</small><select id="lgFundGoal"><option value="">No, all from this month</option>${goals.map((g) => `<option value="${g.id}"${g.id === f.fundGoal ? " selected" : ""}>${esc(g.name)} · ${rm(g.balanceSen)}</option>`).join("")}</select></label>
    <label id="lgFundBox"${f.fundGoal ? "" : " hidden"}>From savings, RM<input type="text" id="lgFundAmt" inputmode="decimal" autocomplete="off" value="${esc(f.fundAmt)}"></label>` : "";
}
const dupKey = () => [f.type, whereRaw().trim().toLowerCase(), f.date, toSen(f.amount)].join("|");
// Logged already? Asked once, in place of saving; "Add it again" saves it.
function askDup(same) {
  const el = $("lgDup"); el.hidden = false; el.dataset.key = dupKey();
  el.innerHTML = `<b>Already logged?</b> ${rm(Math.abs(same.amountSen))} at ${esc(same.merchant || same.raw)} is in Ledger for ${same.date === today() ? "today" : shortDate(same.date)}${personName(same.spentBy) ? `, by ${esc(personName(same.spentBy))}` : ""}.
    <div class="actions"><button type="button" id="lgDupYes">It's a new one, add it</button><button type="button" id="lgDupNo">It's the same one</button></div>`;
  el.scrollIntoView({ block: "nearest" }); $("lgDupNo").focus({ preventScroll: true });
}
/** Opens Add spending over the page you're on. With no card or wallet yet, that form comes first (This month). */
function openAdd() {
  if (!live().length) { if (route().page !== "month") location.hash = "#ledger"; setTimeout(() => { $("ledgerAdd").scrollIntoView({ block: "nearest" }); $("lcName")?.focus(); }, 80); return; }
  if (!typed()) f.date = today(); // a day left from last time (or a phone left open overnight) isn't carried over
  leaveSaved(); msg = ""; formKey = "";
  const d = $("lgSheet"); if (!d.open) d.showModal();
  renderForm();
  $("lgAmt").focus();
}
// Quick Add (decision 03): open Add spending, with a recent shop in Where when one was picked. Nothing is saved until the
// person types the amount, checks the card and taps Save; a form already being typed is kept as it is.
export function openSpending({ where = "" } = {}) {
  const go = () => {
    const kept = typed();
    if (where && !kept) { f.type = "purchase"; f.raw = where; followShop(); }
    openAdd();
    if (kept && where) say("You had already typed something, so it's kept as it was.");
  };
  atLedger(go);
}
// Fix a difference → Missing expense: Add spending with that amount on that account (nothing saved until Save).
function openSpendingWith({ amountSen = null, account = null } = {}) {
  atLedger(() => {
    if (!typed()) { Object.assign(f, { type: "purchase", amount: amountSen ? (amountSen / 100).toFixed(2) : "", account }); formKey = ""; }
    openAdd();
  });
}
function atLedger(go) { if (viewNow() === "ledger") go(); else { addEventListener("hashchange", () => setTimeout(go, 80), { once: true }); location.hash = "#ledger"; } }
function openReceiptItem() {
  if (!saved?.receipt) return;
  const receipt = saved.receipt, back = location.hash || "#ledger";
  closeSheet();
  stocky.addFromLedger({
    ...receipt,
    onReturn() {
      addEventListener("hashchange", () => { if (location.hash === back) openAdd(); }, { once: true });
      location.replace(back);
    },
  });
}
// Leaving the Saved panel: a finished item needs no more watching; one still on its way is kept in the outbox.
function leaveSaved() { if (saved && outbox.get(saved.id)?.state === "saved") outbox.drop(saved.id); saved = null; }
function closeSheet() {
  const d = $("lgSheet");
  leaveSaved(); formKey = ""; moreOpen = false;
  if (d.open) d.close();
  d.innerHTML = "";
}
// The sheet once it's sent: "Saved" only when the database has it, otherwise that it's still waiting; and what's next.
const SENT = {
  saved: { icon: "check", title: "Saved", text: "" },
  waiting: { icon: "clock", title: "Kept on this phone", text: "It isn't in the journal yet. It goes in by itself once the connection is back, and you'll be told if it doesn't." },
  undoing: { icon: "clock", title: "Taking it back out", text: "It's off the list on this phone, but the journal hasn't answered yet. You'll be told if it has to stay." },
};
function renderSaved(note = "") {
  const state = outbox.get(saved.id)?.state ?? "saved", s = SENT[state] ?? SENT.saved;
  $("lgSheet").innerHTML = `<div class="gsin ladd lgdone">
    <span class="lgtick${state === "saved" ? "" : " wait"}" aria-hidden="true">${ico(s.icon)}</span>
    <h2 id="lgSheetTitle" tabindex="-1">${s.title}</h2>
    <p role="status">${esc(saved.what)}.${s.text ? ` ${s.text}` : ""}</p>
    <p class="note" id="lgSavedLeft"></p>
    <p class="msg" id="lgMsg" aria-live="polite">${esc(note)}</p>
    <div class="actions"><button type="button" class="primary" id="lgDone">Done</button><button type="button" id="lgNextReceipt">Add another</button></div>
    <div class="actions">${state === "undoing" ? "" : `<button type="button" class="mini" id="lgUndo">Undo</button>`}${state === "saved" && saved.receipt && stocky.addFromLedger ? `<button type="button" class="mini" id="lgStocky">${ico("cart")} Add item in Stocky</button>` : ""}</div>
  </div>`;
  paintSaved();
}
// What's left now (again when the live update brings the new item in).
function paintSaved() {
  const v = monthView(), el = $("lgSavedLeft"); if (!el) return;
  el.textContent = !v ? "" : `${v.freeSen < 0 ? `${rm(-v.freeSen)} over this month` : `${rm(v.freeSen)} left · ${rm(v.perDaySen)} a day`}${v.estimate ? ". An estimate from this phone's copy." : ""}`;
}
// Undo takes that one item back out. Its form comes back only once it's really out: saving it again while the journal
// might still keep the first one could log it twice.
async function undoSaved() {
  const s0 = saved; if (!s0) return;
  $("lgUndo").disabled = true;
  const word = await outbox.undo(s0.id, () => (s0.move ? Money.undoMoveWrite(s0.move, { deleteTxn: s0.id }) : deleteDoc(doc(db, "ledgerTxns", s0.id))));
  if (word === "undoing") { if (saved === s0) renderSaved(); return; }
  undoAnswered(s0, word);
}
function undoAnswered(x, word) {
  const open = sheetOpen() && saved?.id === x.id;
  if (word === "kept") {
    if (open) renderSaved("Undo didn't work, so it's still in Ledger. Try again.");
    else { toast(`${x.what} couldn't be taken back out, so it's still in Ledger. You can delete it in the list.`, { kind: "error" }); if (outbox.get(x.id)?.state === "saved") outbox.drop(x.id); }
  } else {
    toast(`Taken back out: ${x.what}.`);
    if (open && !typed()) { Object.assign(f, x.form); saved = null; openAdd(); say("Taken back out. Change it and save again, or close."); }
  }
  refreshLedger();
}
// An answer that came after the form had stopped waiting for it.
function outboxChanged(x, word, error) {
  if (error) console.error("Spending not saved", error);
  if (word === "failed") { toast(failText(error), { kind: "error" }); return; } // the form is still there and says so
  if (word === "undone" || word === "kept") return undoAnswered(x, word);
  const open = sheetOpen() && saved?.id === x.id;
  if (word === "saved") {
    if (open) renderSaved(); else outbox.drop(x.id);
    toast(`Saved ${x.what}.`);
  } else if (open && !typed()) { reopen(x); toast(failText(error), { kind: "error" }); }
  else toast(`${x.what} didn't save.`, { kind: "error", action: { label: "Open it", run: () => reopen(x) } });
  refreshLedger();
}
// Puts a refused item back in the form under the same id, so saving it again can't make a second one.
function reopen(x) {
  if (!outbox.get(x.id)) return;
  hideToast();
  atLedger(() => {
    if (typed() && draftId !== x.id) { openAdd(); say(`Save or clear this one first. ${x.what} is waiting on This month.`); return; }
    if (draftId !== x.id) { Object.assign(f, x.form); draftId = x.id; }
    saved = null; openAdd(); say("This didn't save. Check it and tap Save again.");
  });
}
async function discard(x) {
  const ok = await confirmDelete({ title: `Discard ${x.what}?`, body: "<p>It was never saved, so it goes from this phone only.</p>", yes: "Discard it" });
  if (!ok) return;
  hideToast();
  outbox.drop(x.id); if (draftId === x.id) { draftId = null; clearForm(); }
  refreshLedger();
}
/** For the top of This month: what didn't save, and what's still on its way. */
function outboxHtml() {
  const bad = outbox.list("refused"), out = outbox.list("waiting"), back = outbox.list("undoing"), names = (l) => l.map((x) => esc(x.what)).join(", ");
  return `${bad.map((x) => `<div class="lwarn" role="alert"><b>${esc(x.what)} didn't save</b> It isn't in Ledger.<div class="actions"><button type="button" data-lbox="open" data-id="${esc(x.id)}">Open it</button><button type="button" data-lbox="drop" data-id="${esc(x.id)}">Discard</button></div></div>`).join("")}
    ${out.length ? `<p class="note" role="status">${ico("clock")} Waiting to sync: ${names(out)}.</p>` : ""}${back.length ? `<p class="note" role="status">${ico("clock")} Still being taken out: ${names(back)}.</p>` : ""}`;
}
// Items sent before the app was last closed: look them up once the database's own list is in.
function settleOld() {
  if (readState("txns") !== "ready") return;
  outbox.settleOld(async (id) => {
    if (sending.has(id)) return null;
    if (txns.some((t) => t.id === id)) return true;
    try { const s = await getDoc(doc(db, "ledgerTxns", id)); return s.metadata?.fromCache || s.metadata?.hasPendingWrites ? null : s.exists(); } catch (_) { return null; }
  });
}
// The "Where" suggestions under the field while it's focused: whereMatches() over whereChoices() (your
// shop names, every shop with spending, saved shops, then Stocky's). Tapping one fills Where.
function paintSug(open = !$("lgSug")?.hidden) {
  const box = $("lgSug"), input = $("lgRaw"); if (!box || !input) return;
  const { hits, close } = open ? whereMatches(input.value, whereChoices(txns, shopNames, stocky.shops())) : { hits: [], close: [] };
  const row = (o) => `<div class="sk-opt" role="option"><button type="button" data-lgshop="${esc(o.value)}">${esc(o.value)}${o.label ? ` <small>${o.label === "Stocky" ? "Stocky" : `🏷 ${esc(o.label)}`}</small>` : ""}</button></div>`;
  const html = hits.length ? hits.map(row).join("") : close.length ? `<p class="note">Did you mean</p>${close.map(row).join("")}` : "";
  if (box.innerHTML !== html) box.innerHTML = html;
  box.hidden = !html;
  input.setAttribute("aria-expanded", String(!!html));
}
// What's typed (or picked) in Where: the category follows it while it's still the guessed one.
function setWhere(v) {
  f.raw = v; followShop();
  if ($("lgCat")) $("lgCat").value = f.cat;
  paintWhy(); paintSum();
}
function followShop() { if (f.catAuto) { const r = autoCat(); f.cat = r.cat === "payment" ? "other" : r.cat; } }
// The shop name to save: a typed nickname gives its shop's statement name, so it groups with the rest.
const whereRaw = () => byNick(f.raw, shopNames)?.name ?? f.raw;
// The category for what's typed in Where: the merchant rules first; with no rule, the category that shop's items
// usually have. { cat, rule, usual }
function autoCat() {
  const r = categorise(whereRaw(), aliases), key = byNick(f.raw, shopNames)?.key ?? norm(f.raw);
  if (r.rule || !key) return r;
  const mine = txns.filter((t) => t.type !== "payment" && shopKey(t) === key);
  return mine.length ? { cat: usualCat(mine), usual: true } : r;
}
function paintWhy() {
  paintAddBucket();
  const el = $("lgWhy"); if (!el) return;
  if (f.type === "payment") { el.hidden = true; return; }
  const r = f.raw.trim() ? autoCat() : null, named = byNick(f.raw, shopNames), ids = live().map((a) => a.id);
  const usualPay = f.type === "purchase" && ids.length > 1 && !f.account && !!lastPaidWith(txns, whereRaw(), who(), ids);
  const guess = f.catAuto && r?.rule ? "category picked from the shop name" : f.catAuto && r?.usual ? "category is what it usually is" : "";
  const line = [named ? `your name for ${named.name}` : "", guess, usualPay ? "paid with is from your last visit" : ""].filter(Boolean).join(" · ");
  el.textContent = line ? line[0].toUpperCase() + line.slice(1) + "." : ""; el.hidden = !line;
}
// The item as Add spending would save it, for working out its bucket.
function addItem() {
  const raw = whereRaw(), r = categorise(raw, aliases);
  return { type: f.type, cat: f.cat, raw, merchant: r.merchant || raw.trim() };
}
function paintAddBucket() {
  const el = $("lgBucket"); if (!el) return;
  const x = addItem();
  if (!f.bucketPicked) f.bucket = txnBucket(x, planState().plan);
  el.innerHTML = bucketPicker(x, f.bucket, "lgbucket");
}
// The live "don't pay yet" check while a card payment is being typed.
function paintWarn() {
  const el = $("lgWarn"), save = $("lgSave"); if (!el) return;
  const w = f.type === "payment" ? warning() : null;
  el.hidden = !w;
  el.classList.toggle("calm", !!w?.calm);
  el.innerHTML = w ? (w.calm ? esc(w.text) : `<b>Wait, don't pay yet?</b> ${esc(w.text)}`) : "";
  const sen = toSen(f.amount);
  if (save) save.disabled = savingSpending;
  if (save) save.textContent = savingSpending ? "Saving…" : w && !w.calm ? "Save anyway" : sen > 0 ? `Save ${rm(sen)}` : "Save";
}
function warning() {
  const a = acct(), sen = toSen(f.amount);
  if (!a || a.type !== "credit_card" || !(sen > 0) || !f.date) return null;
  const v = cycleView(a, { programs, cycles, txns, day: f.date });
  if (!v.program) return null;
  const w = payWarning({ program: v.program, cycle: v.cycle, prevSen: v.prevSen, txns: v.txns, payment: { date: f.date, amountSen: sen } });
  if (w) return { text: warningText(w) };
  if (v.program.qualifier === "statement_balance" && f.date <= v.cycle.statement && v.rebate.tier > 0) return { calm: true, text: `This keeps you in the ${v.rebate.tierLabel} tier. Payment limit to keep this tier before ${shortDate(v.cycle.statement)}: ${rm(v.safeSen)}.` };
  return null;
}

async function save() {
  if (savingSpending) return;
  const a = acct(), sen = toSen(f.amount);
  if (!a) return say(f.type === "payment" ? "Card payments are for credit cards. Add one under More options." : "Add a card or wallet first.");
  if (!(sen > 0)) return say("Type the amount, like 12.50.");
  if (f.type !== "payment" && !f.raw.trim()) return say("Type where, like Setel or Econsave.");
  if (!f.date || f.date > today()) return say("Pick a day up to today.");
  const raw = whereRaw(), r = categorise(raw, aliases);
  const same = f.type === "payment" || dupSeen === dupKey() ? null : sameSpending(txns, { shop: r.merchant || raw.trim(), date: f.date, amountSen: sen, type: f.type });
  if (same && same.id !== draftId) return askDup(same);
  // `at` (ms) is required: Firestore refuses a field that is undefined, and the save used to fail silently.
  const t = manualTxn(a, { spentBy: who(), date: f.date, amount: f.amount, type: f.type, raw: f.type === "payment" ? "Card payment" : raw, cat: f.cat, merchant: r.merchant || raw.trim() }, Date.now());
  const own = f.bucketPicked ? ownBucket(t, planState().plan, f.bucket) : null;
  if (own) t.bucket = own; // only when the shop or category wouldn't put it there anyway
  store.set(ACCT_KEY, a.id);
  const what = f.type === "payment" ? `${rm(sen)} paid to ${a.name}` : `${f.type === "refund" ? "Refund of " : ""}${rm(sen)} at ${f.raw.trim()}`;
  const receipt = t.type === "purchase" && stocky.addFromLedger ? { shop: raw.trim(), date: t.date } : null;
  const id = draftId ??= doc(collection(db, "ledgerTxns")).id, form = { ...f }, whom = personName(who()), asTyped = typing();
  // Part paid from savings: the purchase and the goal's withdrawal in one transaction (savings.js, money.js moveWrite).
  let move = null;
  if (f.type === "purchase" && f.fundGoal) {
    const fund = fundSen(), g = Money.goals.find((x) => x.id === f.fundGoal);
    if (!Number.isInteger(fund) || fund <= 0) return say("Type how much savings pay, like 300.00, or pick No.");
    if (fund > sen) return say("Savings can't pay more than the purchase.");
    const r = checkMoveFn({ kind: "out", amountSen: fund, date: f.date, person: who(), reason: "Planned purchase", note: raw.trim() }, g, Money.moves, { me: me(), day: today() });
    if (!r.ok) return say(r.error);
    move = { ...r.move, id: `${id}_fund`, txn: id, fundSen: fund };
  }
  savingSpending = true; say(""); paintWarn();
  const state = await outbox.send({ id, form, what }, move ? () => Money.moveWrite(move.id, (({ id: _i, ...m }) => m)(move), { newTxn: t, account: a }) : () => saveItem(db, id, t, a));
  savingSpending = false;
  if (state === "failed") { paintWarn(); return say("Not saved yet. Your numbers are still here: try again."); }
  draftId = null; dupSeen = "";
  const newer = typing() !== asTyped; // the form was changed while this one was being sent: that's the next one now
  if (!newer) { clearForm(); moreOpen = false; if (sheetOpen()) saved = { id, form, what: `${what} · ${a.name}${move ? `, ${rm(move.fundSen)} from savings` : ""}`, receipt, move }; }
  const back = backAction();
  if (state === "saved") toast(`Saved ${what} for ${whom}.`, back ? { action: back } : undefined);
  else if (!saved) toast(`${what} is kept on this phone and still waiting to reach Ledger.`, { kind: "info" });
  if (!saved && state === "saved") outbox.drop(id);
  refreshLedger();
  if (saved) { renderSaved(); $("lgSheetTitle").focus({ preventScroll: true }); }
  else if (newer && sheetOpen()) say(`${what} was sent as you first typed it. This is a new one.`);
}
function say(text) { msg = text; const el = $("lgMsg"); if (el) el.textContent = text; }

// ---------- add a card or wallet ----------
function renderCardForm(host) {
  if ($("lcName")) return; // already open: keep what's typed
  const first = !live().length;
  host.innerHTML = `<h2 id="ledgerAddTitle">${first ? "Start with your card" : "Add a card or wallet"}</h2>
    <p class="note">${first ? "Ledger tracks what you both spend and how much rebate your card will give. " : ""}Card details stay as plain names here: never the full card number.</p>
    <label>Kind<select id="lcType">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
    <div class="lcc">
      <label>Rebate rules<select id="lcPreset"><option value="cimb-petronas">${esc(PRESETS["cimb-petronas"].name)}</option><option value="">No rebate rules</option></select></label>
    </div>
    <label>Name<input type="text" id="lcName" autocomplete="off" value="CIMB PETRONAS"></label>
    <div class="two">
      <label>Whose<select id="lcOwner">${people().map((p) => `<option value="${p.id}"${p.id === me() ? " selected" : ""}>${esc(p.name)}</option>`).join("")}<option value="both">Both</option></select></label>
      <label class="lcc">Last 4 digits <small>optional</small><input type="text" id="lcLast4" inputmode="numeric" maxlength="4" autocomplete="off"></label>
    </div>
    <div class="two lcc">
      <label>Statement day<input type="number" id="lcStmt" min="1" max="31" inputmode="numeric" value="20"></label>
      <label>Payment due day<input type="number" id="lcDue" min="1" max="31" inputmode="numeric" value="10"></label>
    </div>
    <label class="lcc">Balance on your last statement, RM <small id="lcWhen"></small><input type="text" id="lcOpen" inputmode="decimal" autocomplete="off" placeholder="0.00"></label>
    <div class="actions"><button type="button" class="primary" id="lcSave">Save</button>${first ? "" : `<button type="button" id="lcCancel">Cancel</button>`}</div>
    <p class="msg" id="lcMsg" aria-live="polite">${esc(cardMsg)}</p>`;
  paintCardForm();
}
function paintCardForm() {
  const cc = $("lcType").value === "credit_card";
  document.querySelectorAll("#ledgerAdd .lcc").forEach((el) => { el.hidden = !cc; });
  const day = Number($("lcStmt").value);
  $("lcWhen").textContent = day >= 1 && day <= 31 ? `(${shortDate(lastStatement({ id: "x", statementDay: day }, today()))})` : "";
}
async function saveCard() {
  const type = $("lcType").value, cc = type === "credit_card", name = $("lcName").value.trim();
  const stmt = Number($("lcStmt").value), due = Number($("lcDue").value), last4 = $("lcLast4").value.trim(), open = $("lcOpen").value.trim();
  const tell = (t) => { $("lcMsg").textContent = t; };
  if (!name) return tell("Give it a name, like CIMB PETRONAS.");
  if (cc && !(stmt >= 1 && stmt <= 31 && due >= 1 && due <= 31)) return tell("Statement and due days are 1 to 31.");
  if (cc && last4 && !/^\d{4}$/.test(last4)) return tell("Last 4 digits: four numbers, or leave it empty.");
  if (cc && open && Number.isNaN(toSen(open))) return tell("Type the balance like 34.50, or leave it empty.");
  const now = Date.now(), acc = { type, name, owner: $("lcOwner").value, created: now, updated: now, statementDay: cc ? stmt : 31 };
  if (cc) Object.assign(acc, { dueDay: due, openingSen: open ? toSen(open) : 0, openingDate: lastStatement({ id: "x", statementDay: stmt }, today()) });
  if (cc && last4) acc.last4 = last4;
  $("lcSave").disabled = true;
  let id = null;
  try { await commit(async () => { id = await addAccount(db, acc, cc ? $("lcPreset").value : null); }, `Added ${name}.`); } catch (_) { $("lcSave").disabled = false; return; }
  if (id) { f.account = id; store.set(ACCT_KEY, id); }
  cardForm = false; cardMsg = ""; msg = "";
  $("ledgerAdd").innerHTML = "";
  refreshLedger();
  if (backToAdd) { backToAdd = false; if (typed()) openAdd(); } // the spending they were typing when they needed the card
}

// ---------- card rebates ----------
const GROUP_NAMES = { petronas: "PETRONAS", lifestyle: "Groceries, dining & parking" };
const groupName = (g) => GROUP_NAMES[g.id] ?? g.cats.map((c) => cat(c).name).join(", ");

// One card at a time (cards-revamp handoff): the wallet picks (renderCardsSide), this draws the picked card. The pick is
// by account id: a link to #ledger/cards/<id> wins, then the one already picked, then the earliest unpaid due date.
let cashbackDate = "", selCard = "", cardsMenu = false;
const keptOpen = new Set(); // the breakdown / "How cashback works" left open, by "bd:<id>" / "how:<id>", through redraws
const linkedCard = () => decodeURIComponent((location.hash.split("?")[0].split("/")[1] === "cards" && location.hash.split("?")[0].split("/")[2]) || "");
const subOf = (a) => [a.last4 ? `··${a.last4}` : "", a.owner === "both" || !a.owner ? "Shared" : personName(a.owner)].filter(Boolean).join(" · ");
function cardList(cards, day) {
  const data = Money.moneyData(), debts = cards.map((a) => ({ a, debt: cardDebt(a, data) }));
  const previousCard = selCard;
  selCard = pickCard(debts.map(({ a, debt }) => ({ id: a.id, debt })), day, { wanted: linkedCard(), keep: selCard });
  if (previousCard !== selCard) cashbackDate = "";
  return debts.map(({ a, debt }) => ({ a, debt, state: heroState(debt, day), sub: subOf(a), mainName: debt.shares ? accounts.find((x) => x.id === debt.shares)?.name ?? "" : "" }));
}
// Redraw only what changed, keeping the picker's sideways scroll and the focused button (a live update from the other
// phone never moves anyone).
function paintCards(host, html) {
  if (host.dataset.html === html) { const p = host.querySelector(".lcv-picker"); if (p) showPicked(p); return; }
  const pick = host.querySelector(".lcv-picker"), left = pick?.scrollLeft ?? 0, f = document.activeElement;
  const focus = f && host.contains(f) ? ["data-lsel", "data-limport", "data-lcheck", "data-lrules", "data-lreview", "id"].map((k) => [k, f.getAttribute(k)]).find(([, v]) => v != null) : null;
  host.dataset.html = html; host.innerHTML = html;
  const again = host.querySelector(".lcv-picker"); if (again) { again.scrollLeft = left; showPicked(again); }
  if (focus) host.querySelector(`[${focus[0]}="${CSS.escape(focus[1])}"]`)?.focus({ preventScroll: true });
}
// The picked card is in sight in the sideways picker (only the picker scrolls, never the page): on the first drawing and
// whenever the pick changes, not on every live update.
let shownSel = "";
function showPicked(pick) {
  const b = pick.querySelector('[aria-pressed="true"]');
  if (!b || shownSel === selCard || pick.scrollWidth <= pick.clientWidth) return;
  shownSel = selCard;
  const l = b.offsetLeft - pick.offsetLeft, r = l + b.offsetWidth;
  if (l < pick.scrollLeft) pick.scrollLeft = l - 8;
  else if (r > pick.scrollLeft + pick.clientWidth) pick.scrollLeft = r - pick.clientWidth + 8;
}
function renderCards() {
  const host = $("ledgerCards"), day = today();
  const cards = live().filter((a) => a.type === "credit_card");
  if (!live().length) { paintCards(host, ""); return; }
  if (!isKnown("txns", "cycles")) { paintCards(host, `<section class="lhero" aria-labelledby="lcaTitle"><h2 id="lcaTitle">Your cards</h2>${waitingHtml(readState("txns", "cycles"), "Your statements and spending")}</section>`); return; }
  if (!cards.length) { paintCards(host, noCardsHtml()); return; }
  const list = cardList(cards, day), c = list.find((x) => x.a.id === selCard), a = c.a;
  const v = cycleView(a, { programs, cycles, txns, day });
  const last = Object.values(cycles).filter((x) => x.account === a.id && x.status === "closed").sort((x, y) => y.statement.localeCompare(x.statement))[0];
  const lastReb = last && rebates[last.id];
  const lastLine = last?.statement === v.last.statement ? `<p class="note">Last statement ${shortDate(last.statement)}: <b>${last.balanceSen == null ? "–" : rm(last.balanceSen)}</b>${lastReb ? ` · cashback <b>${rm(lastReb.totalSen)}</b> (${esc(lastReb.tierLabel)} tier)` : ""} ✓</p>` : "";
  const history = rebateHistory(a, rebateFacts());
  const rows = history.filter(r => r.expectedSen != null || r.creditedSen);
  const dates = new Set([v.cycle.statement, prevStatement(a, v.cycle.statement)]);
  for (const row of history) dates.add(row.statement);
  for (const t of txns) if (t.account === a.id) dates.add(cycleForTxn(a, t).statement);
  const statements = [...dates].filter(d => d <= v.cycle.statement && cycleOf(a, d).statement === d).sort().reverse();
  const past = cashbackDate && cashbackDate !== v.cycle.statement && statements.includes(cashbackDate);
  const reward = past ? statementView(a, { programs, cycles, txns: allTxns(), day }, cashbackDate) : v;
  const credit = past && rows.find(r => r.statement === cashbackDate);
  const status = credit ? [credit.creditedSen ? rm(credit.creditedSen) : "", rebateWord(credit)].filter(Boolean).join(" · ") : "";
  const shopDocs = Object.fromEntries(shopNames.filter((x) => x.key).map((x) => [x.key, x]));
  paintCards(host, detailHtml({ ...c, v, reward, statements, status, lastLine, history: historyHtml(a, rows), topUp: topUpHtml, eligible: withEligible, groupName, shopName: (t) => shopHtml(shopDocs[shopKey(t)], t.merchant || t.raw || cat(t.cat).name), open: keptOpen }));
}
// Pick a card: the address names it (replaceState, so Back still leaves Cards), and the picked button stays in view.
function selectCard(id, from) {
  if (!accounts.some((a) => a.id === id)) return;
  const was = selCard; selCard = id;
  if (was !== id) cashbackDate = "";
  const menu = from?.closest(".lcv-menu");
  if (menu) cardsMenu = false;
  if (was !== id) history.replaceState(history.state, "", `#ledger/cards/${encodeURIComponent(id)}`);
  closeRules(id); // a Rules form for another card never stays above this one
  renderCards(); renderCardsSide();
  const btn = document.querySelector(`#ledgerCardsSide .lcv-picker [data-lsel="${CSS.escape(id)}"]`);
  (menu ? $("lcvAll") : btn)?.focus({ preventScroll: true });
}
// Instalments and PayLater on Plan still to come, apart from what's owed now. One tied to a loan account on Accounts is
// that loan's balance already, so it's left out here.
function futureDebt(day) {
  const plan = planState(), m = plan.plan ? monthOf(day, payOf(plan.plan)) : null;
  if (!m) return 0;
  const asLoan = new Set(accounts.filter((a) => a.commitment && a.type !== "credit_card").map((a) => a.commitment));
  return plan.commitments.filter((c) => c.bucket === "debt" && !asLoan.has(c.id)).map((c) => instalment(c, m, payOf(plan.plan), plan.paid)).filter((x) => x && !x.done).reduce((n, x) => n + x.futureSen, 0);
}
function noCardsHtml() {
  return `<section class="lhero lc-none" aria-labelledby="lcaTitle">
    <h2 id="lcaTitle">No credit card yet</h2>
    <p class="lh-sub">Add a card to track payments and rebates.</p>
    <div class="actions"><button type="button" class="primary" data-limport="">${ico("upload")} Import statement</button>${cardForm ? "" : `<button type="button" data-laddcard>${ico("plus")} Card or wallet</button>`}</div>
  </section>`;
}
// Every closed statement: the rebate it earned and whether the bank really paid it.
const openHistory = new Set();
function historyHtml(a, rows) {
  if (!rows.length) return "";
  const ok = (r) => ["credited", "more"].includes(r.status);
  return `<details class="lhist" data-lhist="${a.id}"${openHistory.has(a.id) ? " open" : ""}><summary><span>Cashback history</span><span class="note">${rows.length} ${rows.length === 1 ? "statement" : "statements"}</span></summary>
    <div class="lpbl">${rows.map((r) => cashbackDetails(r.credits, `<span class="lpbn"><b>${shortDate(r.statement)}${r.statement.slice(0, 4) === today().slice(0, 4) ? "" : ` ${r.statement.slice(0, 4)}`}</b><small class="${ok(r) ? "ok" : r.status === "short" || r.status === "missing" ? "over" : ""}">${rebateWord(r)}${r.creditedSen && r.expectedSen != null && r.creditedSen !== r.expectedSen ? ` · expected ${rm(r.expectedSen)}` : ""}</small></span><b class="lpba">${rebateSen(r)}</b>`, true)).join("")}</div>${readState("credits") === "failed" ? `<p class="note">The bank's credits couldn't all be loaded.</p><div class="actions">${RETRY}</div>` : ""}</details>`;
}
// "Top up RM… in Setel to fill the PETRONAS cap": the card is charged the top-up plus Setel's fee (SST in it),
// all of it PETRONAS spending. Fee rate from the newest imported top-up, else Setel's 1%.
function topUpHtml(v) {
  if (v.daysLeft < 0) return "";
  const learned = setelFeeBps(txns), t = topUpToCap(v.program, { txns: v.txns, balanceSen: v.balanceSen, feeBps: learned ?? SETEL_FEE_BPS });
  if (!t) return "";
  const pct = `${(Math.round((learned ?? SETEL_FEE_BPS)) / 100).toFixed(2).replace(/\.?0+$/, "")}%`;
  const when = v.daysLeft <= 1 ? ` Do it today so it posts before ${shortDate(v.cycle.statement)}.` : ` Before ${shortDate(v.cycle.statement)}.`;
  return `<p class="ltopup"><span>${ico("fuel")} Top up <b>${rm(t.topupSen, { whole: true })}</b> in Setel to fill the ${rm(t.capSen, { whole: true })} cap.</span>
    <small class="note">Card charged ${rm(t.chargeSen)} (${rm(t.feeSen)} fee incl. SST, ${pct}${learned ? " as on your last top-up" : ""}) · +${rm(t.gainSen, { whole: true })} rebate in all${t.tierUp ? `, lifts you to ${esc(t.tierLabel)}` : ""}.${when}</small></p>`;
}
// Adds each group's eligible spend (sum of its categories) for the "RM… spent" line.
function withEligible(r) {
  return { ...r, groups: r.groups.map((g) => ({ ...g, eligible: r.cats.filter((c) => g.cats.includes(c.cat)).reduce((s, c) => s + c.eligibleSen, 0) })) };
}

// ---------- items ----------
// The last few on This month, or the Items view on Spending (spendingItems()). Tap one to open it: change its category
// (which offers "always categorise"), fix it or delete it.
function renderList() {
  const host = $("ledgerList"), page = route().page, month = page === "month", picked = page === "spending" ? spendingItems() : null;
  if (month || (page === "spending" && !picked)) itemQ = ""; // leaving Items ends its search; Back from a page behind it keeps it
  host.hidden = !(month ? live().length || txns.length : picked);
  if (host.hidden) { listKey = ""; host.innerHTML = ""; return; } // a fix that was being typed waits in `edit`
  const same = listKey === page; listKey = page;
  // A row being fixed keeps what's typed: no redraw until it's saved or cancelled (unless it was deleted elsewhere).
  if (same && edit && $("leForm")) { if (!isKnown("txns") || txns.some((x) => x.id === edit.id)) return; edit = null; }
  const list = itemsOf(month, picked);
  if (month) {
    host.innerHTML = `<div class="lhead"><h2>Recent</h2><span class="lbtnrow"><a class="btn mini" href="#ledger/spending" data-lgall>See all</a></span></div><div id="lgOffer"></div>${list.length ? rowsHtml(list.slice(0, LATEST), true) : `<p class="note">Nothing yet. What you add shows here.</p>`}`;
  } else {
    // The frame (with the search box) is drawn once, so typing keeps its place; only the count and the rows redraw.
    if (!same || !$("lgFind")) host.innerHTML = `<div class="lhead"><h2 id="lgCount" aria-live="polite"></h2><span class="lbtnrow"><button type="button" class="mini" data-lgadd>${ico("plus")} Add spending</button></span></div>
      <input type="search" id="lgFind" class="gsearch" placeholder="Search shop, category or amount" aria-label="Search these items" aria-controls="lgRows" autocomplete="off" enterkeyhint="search" value="${esc(itemQ)}"><div id="lgOffer"></div><div id="lgRows"></div>`;
    paintItems(list);
  }
  paintOffer("lgOffer");
}
const itemsOf = (month, picked) => [...(month ? txns : picked.items)].sort((a, b) => b.date.localeCompare(a.date) || (b.at ?? 0) - (a.at ?? 0));
function paintItems(list) {
  const q = itemQ.trim(), { hits, close } = findItems(list, q, { nicks: nickMap(shopNames), people: Object.fromEntries(people().map((p) => [p.id, p.name])), cards: Object.fromEntries(accounts.map((a) => [a.id, a.name])) });
  const found = new Set(hits), shown = PAGE + extra;
  // An open row (or one being fixed) stays even when the search or its new category no longer fits it.
  const matching = q ? list.filter((t) => found.has(t) || t.id === openRow) : list;
  const rows = matching.filter((t, i) => i < shown || t.id === openRow);
  $("lgFind").hidden = list.length < SEARCH_MIN && !itemQ;
  $("lgCount").textContent = q ? `${hits.length} of ${list.length} ${list.length === 1 ? "item" : "items"}` : list.length === 1 ? "1 item" : `${list.length} items`;
  $("lgRows").innerHTML = `${q && !hits.length ? `<p class="note">Nothing here matches "${esc(q)}".</p>${close.length ? `<div class="chips"><span class="note">Did you mean</span>${close.map((n) => `<button type="button" class="chip" data-lgmean="${esc(n)}">${esc(n)}</button>`).join("")}</div>` : ""}` : ""}
    ${rows.length ? rowsHtml(rows, false) : q ? "" : `<p class="note">Nothing logged here.</p>`}
    ${matching.length > shown ? `<button type="button" class="mini" id="lgMore">Show more</button>` : ""}${q ? `<button type="button" class="mini" id="lgEvery">Search every month</button>` : ""}`;
}
function rowsHtml(list, month) {
  const names = Object.fromEntries(accounts.map((a) => [a.id, a.name])), shopDocs = Object.fromEntries(shopNames.filter((x) => x.key).map((x) => [x.key, x]));
  return `<div class="llist">${list.map((t) => {
    const c = cat(t.cat), credit = t.amountSen < 0, open = openRow === t.id, name = t.merchant || t.raw || c.name;
    if (open && edit?.id === t.id) return `<div class="lrow open editing" data-row="${t.id}">${editForm(t)}</div>`;
    const glow = flashed?.id === t.id && Date.now() - flashed.at < FLASH_MS;
    return `<div class="lrow${open ? " open" : ""}${glow ? " lflash" : ""}" data-row="${t.id}"${glow ? ` style="animation-delay:-${Date.now() - flashed.at}ms"` : ""}>
      <button type="button" class="lopen" data-lopen="${t.id}" aria-expanded="${open}">
        <span class="lic" aria-hidden="true">${ico(c.icon)}</span>
        <span class="lmain"><b>${t.type === "payment" ? esc(name) : shopHtml(shopDocs[shopKey(t)], name)}</b><small>${[shortDate(t.date), month ? "" : esc(personName(t.spentBy)), esc(names[t.account] ?? "")].filter(Boolean).join(" · ")}${t.type === "payment" ? "" : ` · ${esc(c.name)}`}${t.type === "fee" ? " · fee" : ""}${itemNote(t)}${t.reconciled ? " · ✓ statement" : ""}${t.docs?.length ? ` · ${ico("clip")}${t.docs.length > 1 ? ` ${t.docs.length}` : ""}` : ""}</small></span>
        <span class="lamt${credit ? " cr" : ""}">${rm(Math.abs(t.amountSen))}${credit ? " CR" : ""}</span>
      </button>
      ${open && !own(t) ? `<div class="ledit">${t.raw && t.raw !== norm(name) ? `<p class="note">On the statement: ${esc(t.raw)}</p>` : ""}${viewOnly(t.spentBy, "spending")}${docsOn() && t.docs?.length ? `<div class="actions">${docsBtn(t)}</div>` : ""}</div>` : open ? `<div class="ledit">
        ${t.type === "payment" ? "" : `<label>Category<select data-lcat="${t.id}">${CATS.map((x) => `<option value="${x.id}"${x.id === t.cat ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>`}
        ${t.raw && t.raw !== norm(name) ? `<p class="note">On the statement: ${esc(t.raw)}</p>` : ""}
        <div class="actions"><button type="button" class="mini" data-ledit="${t.id}">${ico("pen")} Edit</button>${docsOn() ? docsBtn(t) : ""}
          ${t.type !== "payment" && t.type !== "rebate_credit" ? `<button type="button" class="mini" data-lcollect="${esc(t.id)}">Collections</button>` : ""}
          ${t.type === "purchase" && t.amountSen > 0 ? `<button type="button" class="mini" data-ltax="${t.id}">For tax</button>` : ""}<button type="button" class="mini" data-ldel="${t.id}">Delete</button></div>
      </div>` : ""}
    </div>`;
  }).join("")}</div>`;
}

// What makes an item count differently: part paid from savings, explaining an adjustment, funding a wallet, a transfer's side.
function itemNote(t) {
  const funded = Money.moves.filter((m) => !m.undone && m.txn === t.id).reduce((n, m) => n + (m.fundSen ?? m.amountSen), 0);
  return [funded ? ` · ${rm(funded)} from savings` : "", t.adjustment ? " · explains an adjustment" : "", t.funding ? " · wallet top-up, its spending counts instead" : "",
    accounts.find((a) => a.id === t.account)?.prefunded && t.type === "purchase" ? " · paid from a topped-up wallet, already counted" : "", t.transfer && t.type === "payment" ? " · from a transfer" : ""].join("");
}
// ---------- receipts and documents (docsui.js) ----------
const docsBtn = (t) => `<button type="button" class="mini" data-ldocs="${t.id}">${ico("clip")} ${t.docs?.length ? `${t.docs.length} ${t.docs.length === 1 ? "file" : "files"}` : t.type === "payment" ? "Add proof" : "Add receipt"}</button>`;
function txnEntry(t) {
  const name = t.type === "payment" ? `Card payment ${accounts.find((a) => a.id === t.account)?.name ?? ""}`.trim() : t.merchant || t.raw || cat(t.cat).name;
  return { coll: "ledgerTxns", id: t.id, kind: t.type, date: t.date, what: name, amountSen: Math.abs(t.amountSen), person: personName(t.spentBy),
    docs: t.docs, canEdit: own(t), title: `${name} · ${rm(Math.abs(t.amountSen))} · ${shortDate(t.date)}` };
}
// The entry behind a paperclip sheet, from the live data (null when it's gone).
function findEntry(coll, id) {
  if (coll === "ledgerTxns") { const t = txns.find((x) => x.id === id); return t ? txnEntry(t) : null; }
  if (coll === "ledgerIncome") {
    const x = incomes.find((y) => y.id === id), tax = taxRecords.find((y) => y.id === id);
    return x ? incomeEntry(x) : tax ? taxDocEntry(tax) : null;
  }
  if (coll === "taxCases") return findCaseEntry(id);
  if (coll === "ledgerPaid") { const { paid, commitments } = planState(), p = paid[id], c = p && commitments.find((x) => x.id === p.commitment); return c ? billEntry(p, c) : null; }
  return null;
}

// ---------- fix an item in place ----------
// "Edit" turns the row itself into a small form, so you never lose your place in the list.
function startEdit(id) {
  const t = txns.find((x) => x.id === id); if (!t || !own(t)) return;
  const where = t.type === "payment" ? "" : t.merchant || t.raw || "";
  edit = { id, where, who: t.spentBy || who(), type: t.type, amount: (Math.abs(t.amountSen) / 100).toFixed(2), raw: where,
    cat: t.cat === "payment" ? "other" : t.cat || "other", account: t.account, date: t.date, msg: "" };
  edit.bucketPicked = false; // "Counts in" follows the category until a chip is tapped
  openRow = id;
  renderList();
  rowEl(id)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  $("leAmt")?.focus({ preventScroll: true });
}
const rowEl = (id) => (id ? document.querySelector(`#ledgerList [data-row="${id}"]`) : null);
function editForm(t) {
  const e = edit, pay = e.type === "payment";
  const cards = live().filter((x) => !pay || x.type === "credit_card");
  if (!cards.some((x) => x.id === e.account)) { const gone = accounts.find((x) => x.id === e.account); if (gone) cards.push(gone); }
  return `<form class="ledform" id="leForm" novalidate aria-label="Fix this item">
    <div class="ledtop"><b>Fix this item</b><span class="note">${esc(t.merchant || t.raw || cat(t.cat).name)} · ${rm(Math.abs(t.amountSen))}</span></div>
    ${whoSeg(pay ? "Paid by" : "Spent by", e.who, "le")}
    ${e.type === "purchase" || e.type === "refund" ? `<div class="chips" role="group" aria-label="Kind">${["purchase", "refund"].map((k) => `<button type="button" class="chip" data-letype="${k}" aria-pressed="${k === e.type}">${KINDS[k]}</button>`).join("")}</div>` : ""}
    <div class="two">
      <label>Amount, RM<input type="text" id="leAmt" inputmode="decimal" autocomplete="off" value="${esc(e.amount)}"></label>
      <label>Day<input type="date" id="leDate" value="${esc(e.date)}" max="${today()}"></label>
    </div>
    <label>${pay ? "Card" : "Paid with"}<select id="leAcct">${cards.map((x) => `<option value="${x.id}"${x.id === e.account ? " selected" : ""}>${esc(x.name)}${x.last4 ? ` ··${esc(x.last4)}` : ""}</option>`).join("")}</select></label>
    ${pay ? "" : `<label>Where<input type="text" id="leRaw" list="lgShops" autocomplete="off" value="${esc(e.raw)}"></label>
    <label>Category<select id="leCat">${CATS.map((c) => `<option value="${c.id}"${c.id === e.cat ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
    <div id="leBucket">${bucketChips(t)}</div>`}
    <p class="msg" id="leMsg" aria-live="polite">${esc(e.msg)}</p>
    <div class="actions"><button type="submit" class="primary" id="leSave">Save changes</button><button type="button" id="leCancel">Cancel</button></div>
  </form>`;
}
// "Counts in": which money-plan bucket this one item counts in. Until a chip is tapped it follows the
// category (or the shop's rule); hidden when the item isn't day-to-day spending (PayLater, no plan yet).
function editedItem(t) { return { ...t, type: edit.type, cat: edit.cat, merchant: edit.raw.trim() || t.merchant, raw: edit.raw.trim() || t.raw, bucket: null }; }
function bucketChips(t) {
  const x = editedItem(t);
  if (!edit.bucketPicked) edit.bucket = txnBucket({ ...x, bucket: t.bucket }, planState().plan);
  return bucketPicker(x, edit.bucket, "lebucket");
}
// The "Counts in" chips (Add spending and Fix this item); data-<attr> = bucket id. Empty when there's no plan
// yet or the item isn't day-to-day spending (a card payment, PayLater).
function bucketPicker(x, chosen, attr) {
  const plan = planState().plan;
  if (!plan || !txnBucket({ ...x, bucket: null }, plan)) return "";
  return `<div class="lbl"><span>Counts in</span><div class="chips" role="group" aria-label="Counts in which bucket">${bucketsOf(plan).map((b) => `<button type="button" class="chip" data-${attr}="${b.id}" aria-pressed="${b.id === chosen}">${esc(b.name)}</button>`).join("")}</div></div>`;
}
function paintBucket() {
  const t = txns.find((x) => x.id === edit?.id), el = $("leBucket");
  if (t && el) el.innerHTML = bucketChips(t);
}
function cancelEdit() {
  const id = edit?.id; edit = null; openRow = null;
  renderList(); flashRow(id, false);
}
// After saving or cancelling: keep the row on screen (it may have moved if the day changed) and, after a save, light it up.
function flashRow(id, lit = true) {
  const row = rowEl(id); if (!row) return;
  row.scrollIntoView({ block: "nearest", behavior: "smooth" });
  if (!lit) return;
  flashed = { id, at: Date.now() };
  row.style.animationDelay = "0ms"; row.classList.remove("lflash"); void row.offsetWidth; row.classList.add("lflash");
}
async function saveEdit() {
  const e = edit, old = txns.find((x) => x.id === e?.id); if (!old) return cancelEdit();
  const tell = (text) => { e.msg = text; const el = $("leMsg"); if (el) el.textContent = text; };
  const a = accounts.find((x) => x.id === e.account), sen = toSen(e.amount), pay = e.type === "payment";
  if (!a) return tell("Pick the card or wallet.");
  if (!(sen > 0)) return tell("Type the amount, like 12.50.");
  if (!pay && !e.raw.trim()) return tell("Type where, like Setel or Econsave.");
  if (!e.date || e.date > today()) return tell("Pick a day up to today.");
  const raw = byNick(e.raw, shopNames)?.name ?? e.raw, r = categorise(raw, aliases);
  const t = manualTxn(a, { spentBy: e.who, date: e.date, amount: e.amount, type: e.type, raw: pay ? "Card payment" : raw, cat: e.cat, merchant: r.merchant || raw.trim() }, old.at ?? Date.now());
  const body = editedTxn(old, t, e.raw.trim() === e.where);
  // A picked bucket is kept on the item only when its shop rule or category wouldn't put it there anyway.
  if (!pay && e.bucketPicked) body.bucket = ownBucket(body, planState().plan, e.bucket);
  const what = pay ? `${rm(sen)} paid to ${a.name}` : `${rm(sen)} at ${e.raw.trim()}`;
  const btn = $("leSave"); if (btn) btn.disabled = true;
  try {
    await commit(() => saveItem(db, old.id, body, a), `Updated: ${what}.`, { waiting: `Your change to ${what} is kept on this phone and still waiting to reach Ledger.` });
  } catch (_) {
    if (btn) btn.disabled = false;
    return tell("Not saved yet. Your changes are still here: try again.");
  }
  // Show the change at once (the live update follows), then close the form right where it is.
  Object.assign(old, body);
  edit = null; openRow = null;
  refreshLedger(); flashRow(old.id);
}
// The saved item after a fix: the form's fields over the old item, keeping what the form doesn't show (where it
// came from, statement check, notes, created time). A statement item keeps its statement name unless Where changed,
// and its posting date unless the day or card changed.
function editedTxn(old, t, sameWhere) {
  const { id: _id, ...keep } = old;
  const out = { ...keep, ...t, source: old.source ?? "manual", reconciled: old.reconciled ?? false, at: old.at ?? t.at, updated: Date.now() };
  if (old.source !== "manual" && sameWhere) Object.assign(out, { raw: old.raw, merchant: old.merchant ?? t.merchant });
  if (old.date === t.date && old.account === t.account) Object.assign(out, { posted: old.posted ?? t.posted, postedGuess: old.postedGuess ?? t.postedGuess, cycle: old.cycle ?? t.cycle });
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

// Delete one item, after asking (safe-delete). A statement item comes back if that statement is imported again.
async function removeTxn(id) {
  const t = txns.find((x) => x.id === id); if (!t || !own(t)) return;
  const name = t.merchant || t.raw || cat(t.cat).name;
  // A linked item goes with what it belongs to, never alone (no half transfer, no withdrawal paying for nothing).
  if (t.transfer && Money.transfers.some((x) => x.id === t.transfer && !x.undone)) { toast(`${name} is one side of a transfer. Undo the transfer on its account in Accounts instead.`, { kind: "error" }); return; }
  const funds = Money.moves.filter((m) => !m.undone && m.txn === id);
  if (funds.length) { toast(`Savings paid part of ${name}. Unlink it in the goal's history first, then delete it.`, { kind: "error" }); return; }
  if (t.adjustment && Money.adjustments.some((a) => a.id === t.adjustment && (a.resolved ?? []).some((r) => r.txn === id))) { toast(`${name} explains an adjustment. Undo that match in Review transactions first.`, { kind: "error" }); return; }
  const ok = await confirmDelete({
    title: `Delete ${name}?`,
    body: `<p>${rm(Math.abs(t.amountSen))} on ${shortDate(t.date)}${t.reconciled ? ". It's on a statement, so importing that statement again brings it back." : "."}</p>`,
    yes: "Delete it",
  });
  if (!ok) return;
  openRow = null; if (edit?.id === id) edit = null;
  outbox.drop(id); // if it was still on its way, there's nothing more to say about saving it
  await commit(() => deleteDoc(doc(db, "ledgerTxns", id)), `Deleted ${name}.`, { waiting: `${name} is off the list on this phone, but the journal hasn't confirmed it yet.` });
}

// ---------- "always categorise" ----------
// Offered after a category is changed by hand, unless the merchant rules already say so.
function makeOffer(raw, catId, host) {
  if (!raw || catId === "payment" || categorise(raw, aliases).cat === catId) { if (offer?.host === host) { offer = null; paintOffer(host); } return; }
  offer = { raw, cat: catId, pattern: suggestPattern(raw), host, msg: "" };
  paintOffer(host);
}
// Earlier purchases a rule with this pattern would move.
const movable = (o, pattern) => txns.filter((t) => t.type === "purchase" && t.cat !== o.cat && ruleMatches({ pattern, match: "prefix" }, t.raw || t.merchant || ""));
function paintOffer(host) {
  const el = $(host); if (!el) return;
  if (!offer || offer.host !== host) { el.innerHTML = ""; return; }
  // The import review's offer never moves other cards' items: the import is about one card.
  const c = cat(offer.cat), n = host === "liOffer" ? 0 : movable(offer, offer.pattern).length;
  el.innerHTML = `<div class="loffer" role="group" aria-label="Always categorise this shop">
    <p><b>Always put this shop in ${esc(c.name)}?</b> Shop names starting with:</p>
    <input type="text" id="${host}-pat" value="${esc(offer.pattern)}" autocomplete="off" aria-label="Shop name starts with">
    ${n ? `<label class="inline"><input type="checkbox" id="${host}-also" checked> Also move ${n} earlier ${n === 1 ? "item" : "items"}</label>` : ""}
    <div class="actions"><button type="button" class="primary" data-offer="yes" data-host="${host}">Yes, always</button><button type="button" data-offer="no" data-host="${host}">Not now</button></div>
    <p class="msg">${esc(offer.msg)}</p>
  </div>`;
}
async function acceptOffer(host) {
  const pattern = norm($(`${host}-pat`)?.value ?? "");
  if (pattern.length < 3) { offer.msg = "Use at least 3 letters of the shop name."; return paintOffer(host); }
  const also = host !== "liOffer" && $(`${host}-also`)?.checked, b = writeBatch(db), o = offer;
  b.set(doc(collection(db, "ledgerAliases")), { pattern, match: "prefix", cat: o.cat, priority: 70, from: "user", created: Date.now() });
  if (also) movable(o, pattern).slice(0, 400).forEach((t) => b.set(doc(db, "ledgerTxns", t.id), { cat: o.cat }, { merge: true }));
  offer = null; paintOffer(host);
  await commit(() => b.commit());
}

// ---------- events ----------
function wire() {
  const sheet = $("lgSheet");
  sheet.addEventListener("close", () => { if (!sheet.open && sheet.innerHTML) closeSheet(); });
  addEventListener("hashchange", () => { if (sheet.open) closeSheet(); });
  // Tapping outside closes it, unless something's been typed (Escape or Close still do; typing is kept in `f`).
  sheet.addEventListener("click", (ev) => { if (ev.target === sheet && !typed()) closeSheet(); });
  sheet.addEventListener("toggle", (ev) => { if (ev.target.id === "lgMore") moreOpen = ev.target.open; }, true);
  for (const add of [$("ledgerAdd"), sheet]) wireAdd(add);
  wireRest();
}
function wireAdd(add) {
  // Where's suggestions: open on focus, shut on leaving it, Escape or Enter. A tap on one keeps the focus
  // (pointerdown), so the list isn't shut before the tap lands.
  add.addEventListener("focusin", (ev) => { if (ev.target.id === "lgRaw") paintSug(true); });
  add.addEventListener("focusout", (ev) => { if (ev.target.id === "lgRaw") paintSug(false); });
  add.addEventListener("pointerdown", (ev) => { if (ev.target.closest("[data-lgshop]")) ev.preventDefault(); });
  add.addEventListener("keydown", (ev) => {
    if (ev.target.id !== "lgRaw" || $("lgSug")?.hidden) return;
    if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); paintSug(false); }
    if (ev.key === "Enter") { ev.preventDefault(); paintSug(false); }
  });
  add.addEventListener("input", (ev) => {
    const id = ev.target.id;
    if (id === "lgAmt") { f.amount = ev.target.value; paintSum(); }
    if (id === "lgFundAmt") { f.fundAmt = ev.target.value; paintSum(); }
    if (id === "lgRaw") { setWhere(ev.target.value); paintSug(true); }
    if (id === "lcStmt") paintCardForm();
  });
  add.addEventListener("change", (ev) => {
    const el = ev.target;
    if (el.name === "lgWho") { f.who = el.value; formKey = ""; renderAdd(); }
    if (el.id === "lgDate") { f.date = el.value; paintSum(); }
    if (el.id === "lgFundGoal") { f.fundGoal = el.value; $("lgFundBox").hidden = !el.value; if (el.value && !f.fundAmt) { f.fundAmt = f.amount; $("lgFundAmt").value = f.amount; } paintSum(); }
    if (el.id === "lgAcct") { f.account = el.value; paintWhy(); paintSum(); }
    if (el.id === "lgCat") { f.cat = el.value; f.catAuto = false; paintWhy(); paintSum(); }
    if (el.id === "lcType") { const cc = el.value === "credit_card"; $("lcName").value = cc ? ($("lcPreset").value ? "CIMB PETRONAS" : "") : TYPES[el.value]; paintCardForm(); }
    if (el.id === "lcPreset") $("lcName").value = el.value ? "CIMB PETRONAS" : "";
  });
  add.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.lgshop != null) { $("lgRaw").value = b.dataset.lgshop; setWhere(b.dataset.lgshop); paintSug(false); return; }
    if (b.dataset.ltype) { f.type = b.dataset.ltype; msg = ""; formKey = ""; renderAdd(); document.querySelector(`#lgSheet [data-ltype="${f.type}"]`)?.focus({ preventScroll: true }); }
    if (b.dataset.lgbucket) { f.bucket = b.dataset.lgbucket; f.bucketPicked = true; paintAddBucket(); }
    if (b.id === "lgSave") save();
    if (b.id === "lgStocky") openReceiptItem();
    if (b.id === "lgNextReceipt") openAdd();
    if (b.id === "lgClose" || b.id === "lgDone") closeSheet();
    if (b.id === "lgUndo") undoSaved();
    if (b.id === "lgDupYes") { dupSeen = dupKey(); save(); }
    if (b.id === "lgDupNo") { clearForm(); closeSheet(); toast("Nothing added. It was already in Ledger."); }
    if (b.id === "lgCard") { closeSheet(); backToAdd = true; openCardForm(); }
    if (b.id === "lcSave") saveCard();
    if (b.id === "lcCancel") { cardForm = false; $("ledgerAdd").innerHTML = ""; refreshLedger(); if (backToAdd) { backToAdd = false; if (typed()) openAdd(); } }
  });
}
// "+ Card or wallet": its form opens at the top of Cards.
function openCardForm() {
  cardForm = true; msg = "";
  if (route().page !== "cards") location.hash = "#ledger/cards"; else refreshLedger();
  setTimeout(() => { $("ledgerAdd").scrollIntoView({ block: "nearest" }); $("lcName")?.focus({ preventScroll: true }); }, 80);
}
function wireRest() {
  $("ledgerCards").addEventListener("click", (ev) => {
    const trigger = ev.target.closest(".lcv-spend-open");
    if (trigger) {
      const popup = trigger.closest(".lcv-group").querySelector(".lcv-popup");
      popup.showModal();
      popup.querySelector(".lcv-popup-body").scrollTop = 0;
    }
    if (ev.target.matches(".lcv-popup")) ev.target.close();
  });
  $("ledgerCards").addEventListener("change", async (ev) => {
    if (ev.target.id !== "lcvCycle") return;
    const date = ev.target.value, card = live().find(a => a.id === selCard);
    if (!card) return;
    if (date && cycleOf(card, date).start < loadedFrom && !historyLoaded()) {
      ev.target.disabled = true;
      await loadTxns();
      if (!ev.target.isConnected || card.id !== selCard) return;
      ev.target.disabled = false;
      if (!historyLoaded()) {
        ev.target.value = cashbackDate;
        toast("Couldn't load older transactions. Try again online.", { kind: "error" });
        return;
      }
    }
    cashbackDate = date;
    renderCards();
  });
  $("ledgerCards").addEventListener("toggle", (ev) => {
    const id = ev.target.dataset.lhist, keep = ev.target.dataset.lkeep;
    if (id) openHistory[ev.target.open ? "add" : "delete"](id);
    if (keep) keptOpen[ev.target.open ? "add" : "delete"](keep);
    $("ledgerCards").dataset.html = ""; // what's open is part of the next drawing, so the next one isn't skipped as unchanged
  }, true);
  // The wallet: pick a card, open the all-cards menu (phones and tablets), Escape shuts it and goes back to its button.
  const side = $("ledgerCardsSide");
  side.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.lsel) selectCard(b.dataset.lsel, b);
    if (b.id === "lcvAll") { cardsMenu = !cardsMenu; renderCardsSide(); $("lcvAll")?.focus({ preventScroll: true }); if (cardsMenu) $("lcvMenu")?.querySelector("button")?.focus({ preventScroll: true }); }
  });
  side.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && cardsMenu) { ev.stopPropagation(); cardsMenu = false; renderCardsSide(); $("lcvAll")?.focus({ preventScroll: true }); }
  });
  // The in-row fix form: every field goes straight into `edit`.
  const list = $("ledgerList");
  const repaintItems = () => { const picked = spendingItems(); if (picked) paintItems(itemsOf(false, picked)); };
  const readEdit = (el) => {
    if (!edit) return;
    if (el.id === "leAmt") edit.amount = el.value;
    if (el.id === "leDate") edit.date = el.value;
    if (el.id === "leAcct") edit.account = el.value;
    if (el.id === "leRaw") { edit.raw = el.value; paintBucket(); }
    if (el.id === "leCat") { edit.cat = el.value; paintBucket(); }
    if (el.name === "leWho") edit.who = el.value;
  };
  list.addEventListener("input", (ev) => {
    if (ev.target.id !== "lgFind") return readEdit(ev.target);
    itemQ = ev.target.value; extra = 0; if (!edit) openRow = null;
    repaintItems();
  });
  list.addEventListener("submit", (ev) => { ev.preventDefault(); saveEdit(); });
  list.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && edit && ev.target.id !== "lgFind") cancelEdit(); });
  list.addEventListener("change", async (ev) => {
    readEdit(ev.target);
    const id = ev.target.dataset.lcat; if (!id) return;
    const t = txns.find((x) => x.id === id); if (!t || !own(t)) return;
    await commit(() => setDoc(doc(db, "ledgerTxns", id), { cat: ev.target.value }, { merge: true }));
    makeOffer(t.raw || t.merchant, ev.target.value, "lgOffer");
  });
  $("ledger").addEventListener("click", (ev) => {
    if (ev.target.closest("[data-lgall]")) { extra = 0; showAllItems(); }
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.lgadd != null) openAdd();
    if (b.dataset.lretry != null) { stopLedger(); startLedger(); refreshLedger(); }
    if (b.dataset.lbox) { const x = outbox.get(b.dataset.id); if (x) (b.dataset.lbox === "open" ? reopen : discard)(x); }
    if (b.dataset.laddcard != null) openCardForm();
    if (b.dataset.limport != null) startImport(b.dataset.limport);
    if (b.dataset.lcheck) openCheck(b.dataset.lcheck); // any bank's card: type what the card app or statement says
    if (b.dataset.lrules) startRules(b.dataset.lrules);
    if (b.dataset.lreview) openCardReview(b.dataset.lreview);
    if (b.dataset.offer === "yes") acceptOffer(b.dataset.host);
    if (b.dataset.offer === "no") { const h = b.dataset.host; offer = null; paintOffer(h); }
  });
  $("ledgerList").addEventListener("click", async (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.ldocs) { const t = txns.find((x) => x.id === b.dataset.ldocs); if (t) openDocs(txnEntry(t)); }
    if (b.dataset.lcollect) return editCollections(b.dataset.lcollect);
    if (b.dataset.ltax) { const t = txns.find((x) => x.id === b.dataset.ltax); if (t && own(t)) openTaxFor(t); }
    if (b.dataset.lopen) { edit = null; openRow = openRow === b.dataset.lopen ? null : b.dataset.lopen; renderList(); }
    if (b.dataset.lgmean) { itemQ = $("lgFind").value = b.dataset.lgmean; repaintItems(); $("lgFind").focus({ preventScroll: true }); }
    if (b.id === "lgEvery") return searchEveryMonth(itemQ.trim(), spendWho());
    if (b.id === "lgMore") { extra += PAGE; renderList(); }
    if (b.dataset.ldel) removeTxn(b.dataset.ldel);
    if (b.dataset.ledit) startEdit(b.dataset.ledit);
    if (b.dataset.letype && edit) { edit.type = b.dataset.letype; b.parentElement.querySelectorAll("[data-letype]").forEach((c) => c.setAttribute("aria-pressed", String(c === b))); }
    if (b.dataset.lebucket && edit) { edit.bucket = b.dataset.lebucket; edit.bucketPicked = true; paintBucket(); }
    if (b.id === "leCancel") cancelEdit();
  });
}
