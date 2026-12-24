// Ledger: what a money-plan bucket was spent on (#ledger/spend/<bucket id>, or "all"), opened by tapping
// a bucket on the money plan. Pick a month or All months, Both or one person, search a shop or category;
// tap a shop to open it in the Shops pop-up (features/shops/shopsui.js, ctx.openStore), the same one Stocky opens.
// That pop-up's Edit opens this module's popup (#lsSheet, editShop()) puts the whole shop in another bucket (a rule on
// the plan, `shopBuckets`, so new purchases follow) and/or another category (every item, plus a merchant
// rule so new purchases get it too), and your own name for the shop (ledgerShops), shown as a tag beside
// the statement name, found by the search and offered under "Where" when adding spending.
// The page loads every Ledger item once (the live list only holds the last LOAD_DAYS). Sums: logic/bucketspend.js.
import { collection, doc, getDocs, setDoc, updateDoc, writeBatch } from "../../core/fs.js";
import { $, esc } from "../../core/util.js";
import { SYSTEM_CATEGORIES, rm, shortDate, categorise, norm } from "../../logic/ledger.js";
import { suggestPattern } from "../../logic/ledgerimport.js";
import { bucketsOf, bucketFor, monthOf, monthName, monthBills, txnBucket, catBucket, shopBucketsWith, payOf, payLabel } from "../../logic/moneyplan.js";
import { ALL, collectionNames, collectionItems, collectionGroups, matches, bucketItems, byMonth, byShop, byCat, totals, monthsWith, shopKey, shopName, usualCat, nickMap, cleanNick, NICK_MAX } from "../../logic/bucketspend.js";
import { planState, bucketColours } from "./plan.js";
import { shopLabel, whichFirst } from "../../logic/shops.js";
import { ico } from "../../core/icons.js";
import * as C from "../../logic/collections.js";
import { readState, isKnown, waitingHtml } from "./reads.js";
import { initCollect, renderCollect, leaveCollect, collectRoute, collectHref } from "./collect.js";

const ROUTE = /^#ledger\/spend\/([\w-]+)(?:\/.*)?$/; // a collection has its own page under "collections" (collect.js)
export const spendRoute = () => location.hash.match(ROUTE)?.[1] ?? null;
const SHOPS_SHOWN = 6, PAGE = 40;
const CATS = SYSTEM_CATEGORIES.filter((c) => !c.hidden);
const BATCH = 400; // writes per batch
const cat = (id) => SYSTEM_CATEGORIES.find((c) => c.id === id) ?? SYSTEM_CATEGORIES.find((c) => c.id === "other");
const money = (sen) => `${rm(Math.abs(sen))}${sen < 0 ? " CR" : ""}`;
// Your own name for a shop, as a small tag after the statement name.
const nicks = () => nickMap(ctx.shops());
// A shop's two names (statement name and your name for it): the one that came first, the other as a
// remark tag (tag icon: your name, receipt icon: the statement's). shopLabel() in logic/shops.js.
const shopDocs = () => Object.fromEntries(ctx.shops().filter((x) => x.key).map((x) => [x.key, x]));
export function shopHtml(shopDoc, name) {
  const l = shopLabel(shopDoc, name);
  return `${esc(l.main)}${l.remark ? ` <span class="lsnick">${ico(l.mainIsNick ? "receipt" : "tag")} ${esc(l.remark)}</span>` : ""}`;
}
const times = (n) => `${n} ${n === 1 ? "time" : "times"}`;
// Months here are pay months (the plan's payday): "25 Oct – 24 Nov", with the year when it isn't this year's.
const pay = () => payOf(planState().plan);
const thisMonth = () => monthOf(ctx.today(), pay());
const mLabel = (m) => (pay() > 1 ? `${payLabel(m, pay())}${m.slice(0, 4) !== thisMonth().slice(0, 4) ? ` ${m.slice(0, 4)}` : ""}` : monthName(m));

let ctx, history = null, loading = null, frameKey = "";
let histState = "loading"; // the older months: loading | ready | cache (this phone's copy: some may be missing) | failed
let listTop = 0, openedKey = null; // where the collections list was, for coming back to it
// month: "YYYY-MM" or ALL (null = this month); who: "" = both.
// msg: what the last Edit did. ed: the Edit popup's choices { key, bucket, cat, touched }.
const st = { month: null, who: "", q: "", allShops: false, shown: PAGE, route: null, msg: "" };
let ed = null;

export function initSpend(c) {
  ctx = c;
  const host = $("ledgerSpend");
  host.addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (b) click(b); });
  host.addEventListener("input", (ev) => { if (ev.target.id === "lsQ") { st.q = ev.target.value; st.shown = PAGE; st.allShops = false; paintBody(); } });
  host.addEventListener("change", (ev) => { if (ev.target.id === "lsMonth") { st.month = ev.target.value; st.shown = PAGE; renderSpend(); } });
  const sheet = $("lsSheet");
  sheet.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.lsebucket) { ed.bucket = b.dataset.lsebucket; ed.touched = true; paintSheet(); }
    if (b.dataset.lsefirst) { ed.first = b.dataset.lsefirst; paintFirst(); }
    if (b.dataset.lse === "close") closeEdit();
    if (b.dataset.lse === "save") saveEdit();
  });
  sheet.addEventListener("input", (ev) => { if (ev.target.id === "lseNick") { ed.nick = ev.target.value; paintFirst(); } });
  sheet.addEventListener("change", (ev) => {
    if (ev.target.id !== "lseCat") return;
    ed.cat = ev.target.value;
    // Until a bucket is picked here, it follows the new category (or the shop's own rule).
    if (!ed.touched) ed.bucket = planState().plan?.shopBuckets?.[ed.key] ?? catBucket(ed.cat, planState().plan);
    paintSheet();
  });
  initCollect({
    host, st, all, pay, today: ctx.today, people: ctx.people, mLabel, nicks, periodText,
    known: () => ({ complete: histState === "ready", first: C.eligible(all()).at(-1)?.date, loadedFrom: ctx.loadedFrom() }),
    status: historyHtml, who: whoHtml, period: () => periodHtml(monthsOf()),
    shop: (key, name) => shopHtml(shopDocs()[key], name), row: rowHtml, edit: (id) => editCollections(id), openStore: ctx.openStore, render: renderSpend,
  });
  addEventListener("online", () => { if (histState !== "ready" && spendRoute()) loadHistory(true); });
  addEventListener("hashchange", () => {
    if (spendRoute() !== st.route) { st.msg = ""; st.allShops = false; st.shown = PAGE; frameKey = ""; }
    closeEdit();
    renderSpend();
    const back = st.route === "collections" && !collectRoute() && openedKey;
    if (spendRoute()) scrollTo({ top: back ? listTop : 0 });
    if (back) $("lsBody")?.querySelector(`[data-copen="${CSS.escape(openedKey)}"]`)?.focus({ preventScroll: true });
    if (!collectRoute()) openedKey = null;
  });
}

// Every item: the full history for older months, the live list for the loaded ones (so edits and deletes show).
function all() {
  const live = ctx.txns(); if (!history) return live;
  return C.mergeTxns(history, live, ctx.loadedFrom());
}
function loadHistory(again = false) {
  if (history && !again) return Promise.resolve();
  loading ??= (async () => {
    if (!history) histState = "loading";
    try {
      const s = await getDocs(collection(ctx.db(), "ledgerTxns"));
      history = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date || "") && Number.isInteger(t.amountSen));
      histState = s.metadata?.fromCache ? "cache" : "ready";
    } catch (_) { if (!history) histState = "failed"; /* offline: the loaded months still show */ }
    loading = null;
    if (spendRoute()) renderSpend(histState === "failed");
  })();
  return loading;
}
// For the Shops pop-up (through app.js): every Ledger item (older months once fetched), and fetching them.
export const allSpending = () => all();
export const loadSpending = () => loadHistory();
// Whether every older item has been fetched (Income Tax only calls an old payment missing once it has).
export const historyLoaded = () => !!history;

/** Opens the every-month page with a search already typed (from Spending's Items list). */
export function searchEveryMonth(q, who = "") {
  Object.assign(st, { q, who, month: ALL, shown: PAGE, allShops: false, route: ALL });
  frameKey = "";
  location.hash = `ledger/spend/${ALL}`;
}
export function renderSpend(failed = false) {
  const id = spendRoute(), host = $("ledgerSpend");
  $("ledger").classList.toggle("spendpage", !!id);
  if (id !== st.route && (id === "collections" || st.route === "collections")) {
    Object.assign(st, { month: id === "collections" ? ALL : null, who: "", q: "", selected: "", shown: PAGE });
    frameKey = "";
  }
  st.route = id;
  const one = id === "collections" && collectRoute();
  host?.classList.toggle("cx-on", !!one);
  if (!one) leaveCollect();
  if (!id || !host || !ctx.people().length) return;
  if (!failed) loadHistory(); // straight after a failure it waits for Try again, the network or the next change
  const { plan } = planState(), buckets = bucketsOf(plan), now = thisMonth();
  const bucket = id === ALL ? ALL : bucketFor(plan, id);
  if (!st.month) st.month = now;
  if (st.who && !ctx.people().some((p) => p.id === st.who)) st.who = "";
  if (id === "collections" && !isKnown("txns")) { frameKey = ""; leaveCollect(); host.innerHTML = `<div class="lhead"><a class="btn mini" href="#ledger/spending">← Spending</a></div><h2 id="lsTitle">Spending collections</h2>${waitingHtml(readState("txns"), "Your spending")}`; return; }
  const months = id === "collections" ? monthsOf() : monthsWith(all(), plan, bucket, now);
  if (st.month !== ALL && !C.PERIODS[st.month] && !months.includes(st.month)) st.month = now;
  if (one) { frameKey = ""; renderCollect(); return; }
  // The frame (with the search box) is drawn once per shape, so typing keeps its place.
  const key = [bucket, st.month, st.who, months.join(), buckets.map((b) => b.id + b.name).join(), ctx.people().map((p) => p.id + p.name).join()].join("|");
  if (key !== frameKey || !$("lsQ")) { frameKey = key; host.innerHTML = frame(bucket, buckets, months, now); }
  paintBody();
}

// The pay months with payments, newest first, for the collections' period menu.
const monthsOf = () => [...new Set([thisMonth(), ...collectionItems(all()).map((t) => monthOf(t.date, pay()))])].sort().reverse();
const whoHtml = () => `<div class="chips" role="group" aria-label="Whose spending">${[["", "Both"], ...ctx.people().map((p) => [p.id, p.name])].map(([i, n]) => `<button type="button" class="chip" data-lsw="${i}" aria-pressed="${st.who === i}">${esc(n)}</button>`).join("")}</div>`;
function periodHtml(months, spans = true) {
  const now = thisMonth(), opt = (v, n) => `<option value="${v}"${v === st.month ? " selected" : ""}>${n}</option>`;
  return `<select id="lsMonth" aria-label="Which ${spans ? "months" : "month"}">${opt(ALL, "All months")}${spans ? Object.entries(C.PERIODS).map(([v, n]) => opt(v, `Last ${n} months`)).join("") : ""}${months.map((m) => opt(m, m === now ? "This month" : esc(mLabel(m)))).join("")}</select>`;
}
// The period in words: "Last 6 months", or a month's dates.
const periodText = ({ from, to }) => (st.month === ALL ? "all months" : C.PERIODS[st.month] ? `last ${C.PERIODS[st.month]} months` : from === to ? mLabel(from) : `${mLabel(from)} to ${mLabel(to)}`);
// Older months that aren't (all) here are said, never counted as nothing.
const historyHtml = () => (histState === "ready" ? "" : `<p class="note" role="status">${histState === "loading" ? "Loading older months…" : `${histState === "cache" ? "This is what this phone has saved, so older months may be missing." : "Older months couldn't be loaded, so they're missing here."} <button type="button" class="mini" data-ls="history">Try again</button>`}</p>`);

function frame(bucket, buckets, months, now) {
  const col = bucketColours(), b = buckets.find((x) => x.id === bucket);
  return `<div class="lhead"><a class="btn mini" href="#ledger/spending">← Spending</a></div>
    ${st.route === "collections" ? '<h2 id="lsTitle">Spending collections</h2>' : `<a class="lpall" href="#ledger/spend/collections">Spending collections →</a>
    <h2 id="lsTitle">${b ? `<span class="dot" style="--c:${col[b.id]}"></span>${esc(b.name)}` : "All spending"}</h2>
    ${b?.about ? `<p class="note">${esc(b.about)}</p>` : ""}
    <div class="chips" role="group" aria-label="Bucket">${[...buckets.map((x) => [x.id, x.name]), [ALL, "All"]].map(([i, n]) => `<button type="button" class="chip" data-lsb="${i}" aria-pressed="${i === bucket}">${esc(n)}</button>`).join("")}</div>
    `}
    <div class="ltf">
      ${whoHtml()}
      ${periodHtml(months, st.route === "collections")}
    </div>
    <input type="search" id="lsQ" placeholder="Search a shop or category" autocomplete="off" aria-label="Search a shop or category" value="${esc(st.q)}">
    <div id="lsBody" class="lsbody"></div>`;
}

function paintBody() {
  const el = $("lsBody"); if (!el) return;
  const { plan } = planState(), bucket = st.route === ALL ? ALL : bucketFor(plan, st.route);
  el.innerHTML = `${st.msg ? `<p class="lsmsg" role="status">${esc(st.msg)}</p>` : ""}${body(plan, bucket)}`;
}

// ---------- the bucket ----------
function body(plan, bucket) {
  const now = thisMonth(), month = st.month === ALL ? null : st.month, q = st.q.trim();
  if (st.route === "collections") return collectionsHtml(q);
  const nk = nicks(), sd = shopDocs(), items = bucketItems(all(), plan, bucket, { month, person: st.who || null, q, nicks: nk });
  const t = totals(items, now, pay()), b = bucketsOf(plan).find((x) => x.id === bucket);
  const { commitments, paid } = planState();
  const bills = month && b && !q ? monthBills(commitments, paid, month, pay()).filter((r) => bucketFor(plan, r.c.bucket) === bucket) : [];
  const billSen = bills.reduce((s, r) => s + r.amountSen, 0), planSen = b && plan ? Math.round((plan.incomeSen * b.pct) / 100) : 0;
  const shops = byShop(items), cats = byCat(items);
  const shopList = st.allShops ? shops : shops.slice(0, SHOPS_SHOWN);
  const big = Math.max(shops[0]?.sen ?? 0, 1), bigCat = Math.max(cats[0]?.sen ?? 0, 1);
  const tiles = `<div class="stats">
      <div class="stat"><small>${q ? `Spent on “${esc(q)}”` : month ? "Spent day to day" : "Spent, all months"}</small><b>${rm(t.sen, { whole: true })}</b></div>
      <div class="stat"><small>How many times</small><b class="sm">${t.n}</b></div>
      ${!month && t.months ? `<div class="stat"><small>a month on average</small><b class="sm">${rm(t.perMonthSen, { whole: true })}</b></div>` : ""}
    </div>
    ${!month && t.first ? `<p class="note">Since ${esc(mLabel(monthOf(t.first, pay())))}${loading ? " · loading older months…" : ""}.</p>` : ""}
    ${month && b && plan && !q ? `<p class="note">With ${bills.length ? `${rm(billSen, { whole: true })} of bills` : "no bills"}: ${rm(t.sen + billSen, { whole: true })} of the ${rm(planSen, { whole: true })} planned for ${esc(b.name)}${t.sen + billSen > planSen ? ` <span class="lpover">+${rm(t.sen + billSen - planSen, { whole: true })} over</span>` : ""}.</p>` : ""}`;
  if (!items.length) {
    const dayToDay = [bucketFor(plan, "essentials"), bucketFor(plan, "fun")].includes(bucket);
    const none = q ? `Nothing matches “${esc(q)}”${month ? " in this month. Try All months." : "."}`
      : b && !dayToDay ? `Day-to-day spending doesn't go in ${esc(b.name)}: only bills do.`
      : "Nothing spent here yet.";
    return `${tiles}${bills.length ? billsHtml(bills) : ""}<p class="note">${none}</p>`;
  }
  return `${tiles}
    ${bills.length ? billsHtml(bills) : ""}
    <h3 class="lth">Where it went <span class="note">tap a shop to see it</span></h3>
    <div class="lsshops">${shopList.map((s) => `<button type="button" class="lsshop" data-lshop="${esc(s.key)}">
      <span class="lmain"><b>${shopHtml(sd[s.key], s.name)}</b><small>${times(s.n)} · last ${shortDate(s.last)}</small></span>
      <span class="lamt">${money(s.sen)}</span>
      <span class="lbarbg thin"><i style="width:${Math.max(2, Math.round((Math.max(0, s.sen) / big) * 100))}%"></i></span>
    </button>`).join("")}</div>
    ${shops.length > SHOPS_SHOWN ? `<button type="button" class="mini" data-ls="allshops" aria-expanded="${st.allShops}">${st.allShops ? "Show fewer" : `Show all ${shops.length} shops`}</button>` : ""}
    ${cats.length > 1 ? `<h3 class="lth">By category</h3>
    <div class="lcats">${cats.map((c) => `<div class="lcat"><span>${ico(cat(c.cat).icon)} ${esc(cat(c.cat).name)}</span><i style="width:${Math.max(3, Math.round((Math.max(0, c.sen) / bigCat) * 100))}%"></i><b>${rm(c.sen, { whole: true })}</b></div>`).join("")}</div>` : ""}
    <h3 class="lth">Every item</h3>
    ${itemsHtml(items)}`;
}
function billsHtml(bills) {
  return `<h3 class="lth">Bills this month</h3>
    <div class="lpbl">${bills.map((r) => `<div class="lpb lsrow">
      <span class="lpbn"><b>${esc(r.c.name)}</b><small>${r.paid ? `✓ paid ${shortDate(r.paid.date)}` : `due ${shortDate(r.due)}`}</small></span>
      <span class="lpba">${rm(r.amountSen)}</span>
    </div>`).join("")}</div>`;
}
// One payment: a tap opens its shop, the button beside it its collections (only the names on the other person's).
function rowHtml(t) {
  const who = ctx.people().find((p) => p.id === t.spentBy)?.name, year = t.date.slice(0, 4) === ctx.today().slice(0, 4) ? "" : ` ${t.date.slice(0, 4)}`, names = esc(collectionNames(t.collections).join(" · "));
  return `<div class="lrow"><button type="button" class="lopen" data-lshop="${esc(shopKey(t))}">
        <span class="lic" aria-hidden="true">${ico(cat(t.cat).icon)}</span>
        <span class="lmain"><b>${shopHtml(shopDocs()[shopKey(t)], t.merchant || t.raw || cat(t.cat).name)}</b><small>${[shortDate(t.date) + year, esc(who ?? ""), esc(cat(t.cat).name), t.amountSen < 0 ? "Refund" : ""].filter(Boolean).join(" · ")}</small></span>
        <span class="lamt${t.amountSen < 0 ? " cr" : ""}">${money(t.amountSen)}</span>
      </button>${ctx.own(t) ? `<button class="mini lc-edit" type="button" data-collect="${esc(t.id)}">${names || "+ Add to collections"}</button>` : `<small>${names}</small>`}</div>`;
}
// Items grouped by month (newest first), a page at a time. Tapping one opens its shop.
function itemsHtml(items) {
  const whole = Object.fromEntries(byMonth(items, pay()).map((g) => [g.month, g]));
  return `${byMonth(items.slice(0, st.shown), pay()).map((g) => `<div class="lsmonth">
      <h4>${esc(mLabel(g.month))} <span>${rm(whole[g.month].sen)} · ${times(whole[g.month].n)}</span></h4>
      <div class="llist">${g.items.map(rowHtml).join("")}</div>
    </div>`).join("")}
    ${items.length > st.shown ? `<button type="button" class="mini" data-ls="more">Show more (${items.length - st.shown} left)</button>` : ""}`;
}

// ---------- Edit: a whole shop's bucket and category ----------
const bucketName = (id) => bucketsOf(planState().plan).find((b) => b.id === id)?.name ?? id;
const shopItems = (key) => all().filter((t) => t.type !== "payment" && shopKey(t) === key);
// Opened by the Shops pop-up's Edit (through app.js), over it.
export function editShop(key) {
  const items = shopItems(key); if (!items.length) return;
  const c = usualCat(items), plan = planState().plan;
  ed = { key, name: shopName(items[0]), nick: nicks()[key] ?? "", first: shopDocs()[key]?.first ?? null, cat: c, bucket: txnBucket({ ...items[0], cat: c, bucket: null }, plan) ?? catBucket(c, plan), touched: false, from: c };
  paintSheet();
  const d = $("lsSheet"); if (!d.open) d.showModal();
}
function closeEdit() { ed = null; const d = $("lsSheet"); if (d?.open) d.close(); }
function paintSheet() {
  const plan = planState().plan, items = shopItems(ed.key);
  const mix = Object.entries(items.reduce((o, t) => ({ ...o, [t.cat]: (o[t.cat] ?? 0) + 1 }), {}));
  const own = ed.bucket !== catBucket(ed.cat, plan);
  $("lsSheet").innerHTML = `<div class="gsin">
    <div class="mhead"><h3 id="lsSheetTitle">Edit ${esc(ed.name)}</h3><button type="button" class="mini lsx" data-lse="close" aria-label="Close">✕</button></div>
    <p class="note">For all ${items.length} ${items.length === 1 ? "purchase" : "purchases"} here, and new ones.</p>
    <label>Your name for it <small>optional</small><input type="text" id="lseNick" list="lseShops" maxlength="${NICK_MAX}" autocomplete="off" placeholder="e.g. Morning donuts" value="${esc(ed.nick)}"></label>
    <datalist id="lseShops">${ctx.stocky.shops().map((x) => `<option value="${esc(x)}"></option>`).join("")}</datalist>
    <p class="note">Both names find this shop, here and in Stocky. Use the name you type in Stocky and its groceries show on this page.</p>
    <div id="lseFirst">${firstHtml()}</div>
    ${plan ? `<div class="lbl"><span>Counts in</span><div class="chips" role="group" aria-label="Counts in which bucket">${bucketsOf(plan).map((b) => `<button type="button" class="chip" data-lsebucket="${b.id}" aria-pressed="${b.id === ed.bucket}">${esc(b.name)}</button>`).join("")}</div></div>`
      : `<p class="note">Save your money plan first to pick a bucket.</p>`}
    <label>Category<select id="lseCat">${CATS.map((c) => `<option value="${c.id}"${c.id === ed.cat ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
    <p class="note">${mix.length > 1 ? `Now: ${mix.map(([c, n]) => `${esc(cat(c).name)} ${n}`).join(", ")}. All become ${esc(cat(ed.cat).name)}. ` : ""}${plan ? (own ? `${esc(cat(ed.cat).name)} usually counts in ${esc(bucketName(catBucket(ed.cat, plan)))}; this shop goes in ${esc(bucketName(ed.bucket))}.` : `${esc(cat(ed.cat).name)} counts in ${esc(bucketName(ed.bucket))}.`) : ""}</p>
    <div class="actions"><button type="button" class="primary" data-lse="save">Save</button><button type="button" data-lse="close">Cancel</button></div>
    <p class="msg" id="lseMsg" aria-live="polite"></p>
  </div>`;
}
// Which of the two names shows first (the other is the remark). Until picked: the one used first.
const autoFirst = (nick) => whichFirst(ctx.stocky.since([nick]), shopItems(ed.key).map((t) => t.date).sort()[0] ?? null);
function firstHtml() {
  const nick = cleanNick(ed.nick);
  if (!nick || norm(nick) === norm(ed.name)) return "";
  const f = ed.first ?? autoFirst(nick);
  return `<div class="lbl"><span>Show first</span><div class="chips" role="group" aria-label="Which name shows first">
    <button type="button" class="chip" data-lsefirst="nick" aria-pressed="${f === "nick"}">${esc(nick)}</button>
    <button type="button" class="chip" data-lsefirst="name" aria-pressed="${f === "name"}">${esc(ed.name)}</button></div></div>
    <p class="note">The other one shows beside it as a remark.</p>`;
}
const paintFirst = () => { const el = $("lseFirst"); if (el) el.innerHTML = firstHtml(); };
// Saves the popup: every item gets the category (and loses an older per-item bucket, so the shop rule leads),
// a merchant rule gives new purchases the category, and the plan's shopBuckets gives them the bucket.
async function saveEdit() {
  if (!ed) return;
  const e = ed, plan = planState().plan, items = shopItems(e.key), db = ctx.db(), now = Date.now();
  const patches = items.filter((t) => t.cat !== e.cat || t.bucket != null).map((t) => [t.id, { cat: e.cat, bucket: null, updated: now }]);
  const raw = items[0]?.raw || items[0]?.merchant || "", pattern = norm(suggestPattern(raw));
  const rule = e.cat !== e.from || items.some((t) => t.cat !== e.cat) ? (categorise(raw, ctx.aliases()).cat !== e.cat && pattern.length >= 3) : false;
  const shops = plan ? shopBucketsWith(plan, e.key, e.bucket, e.cat) : null;
  const planChanged = plan && JSON.stringify(shops) !== JSON.stringify(plan.shopBuckets ?? {});
  const nick = cleanNick(e.nick), shopDoc = ctx.shops().find((x) => x.key === e.key);
  const first = nick ? (ed.first ?? autoFirst(nick)) : (shopDoc?.first ?? "name");
  const nickChanged = nick !== (shopDoc?.nick ?? "") || first !== (shopDoc?.first ?? "name");
  $("lsSheet").querySelector("[data-lse=save]").disabled = true;
  await ctx.commit(async () => {
    for (let i = 0; i < patches.length || (i === 0 && rule); i += BATCH) {
      const b = writeBatch(db);
      patches.slice(i, i + BATCH).forEach(([id, p]) => b.set(doc(db, "ledgerTxns", id), p, { merge: true }));
      if (i === 0 && rule) b.set(doc(collection(db, "ledgerAliases")), { pattern, match: "prefix", cat: e.cat, priority: 70, from: "user", created: now });
      await b.commit();
    }
    if (planChanged) await updateDoc(doc(db, "ledgerPlan", "main"), { shopBuckets: shops, updated: now });
    // Clearing the name keeps the doc with nick "" (an edit, not a delete).
    if (nickChanged) await setDoc(shopDoc ? doc(db, "ledgerShops", shopDoc.id) : doc(collection(db, "ledgerShops")), shopDoc ? { nick, first, name: e.name, updated: now } : { key: e.key, name: e.name, nick, first, created: now, updated: now }, { merge: true });
    // Stocky rows that used the old name follow the shop to its new one (one shop list for both journals).
    if (shopDoc?.nick && nick && nick !== shopDoc.nick) await ctx.stocky.rename(shopDoc.nick, nick);
  }, `Saved ${nick || e.name}.`);
  // Older items (not in the live list) are patched in the fetched history too, so they move at once.
  const byId = Object.fromEntries(patches);
  history?.forEach((t) => { if (byId[t.id]) Object.assign(t, byId[t.id]); });
  st.msg = `Saved: ${first === "nick" && nick ? `${nick} (${e.name})` : `${e.name}${nick ? ` (${nick})` : ""}`} is ${cat(e.cat).name}${plan ? `, counted in ${bucketName(e.bucket)}` : ""}.`;
  closeEdit();
  renderSpend();
}

function click(b) {
  if (b.dataset.collect) return editCollections(b.dataset.collect);
  if (b.dataset.group != null) { const top = b.parentElement.scrollTop;
    st.selected = b.dataset.group; st.shown = PAGE; paintBody();
    $("lsBody").querySelector(".lc-menu").scrollTop = top;
    $("lsBody").querySelector('[data-group][aria-pressed="true"]')?.focus({ preventScroll: true });
    return; }
  if (b.dataset.copen) { listTop = scrollY; openedKey = b.dataset.copen; location.hash = collectHref(openedKey); return; }
  if (b.dataset.lsb) { location.hash = `#ledger/spend/${b.dataset.lsb}`; return; }
  if (b.dataset.lsw != null) { st.who = b.dataset.lsw; st.shown = PAGE; renderSpend(); return; }
  if (b.dataset.lshop) { ctx.openStore(b.dataset.lshop); return; }
  const a = b.dataset.ls;
  if (a === "allshops") { st.allShops = !st.allShops; paintBody(); }
  if (a === "history") loadHistory(true);
  if (a === "more") { st.shown += PAGE; paintBody(); }
}

// The list: every collection (each opens its own page, collect.js), with All spending and Unassigned read right here.
// The amounts are for whose and which months; the search only narrows the payments below them.
function collectionsHtml(q) {
  const everyone = C.eligible(all()), mine = C.eligible(everyone, st.who || ""), names = C.collectionList(everyone);
  const period = C.periodOf(st.month, thisMonth(), mine, pay()), items = C.inPeriod(mine, period, pay()), sen = (x) => totals(x, thisMonth(), pay()).sen;
  const sums = Object.fromEntries(collectionGroups(items).map((g) => [g.key, g.sen])), groups = names.map((c) => ({ ...c, sen: sums[c.key] ?? 0 })).sort((a, b) => b.sen - a.sen || a.name.localeCompare(b.name));
  const here = [{ key: "", name: "All spending", items }, { key: "none", name: "Unassigned", items: items.filter((t) => !collectionNames(t.collections).length) }];
  const active = here.find((g) => g.key === st.selected) ?? here[0], nk = nicks(), found = active.items.filter((t) => matches(t, q, nk));
  const pick = (g) => `<button type="button" data-group="${g.key}" aria-pressed="${g === active}"><span>${g.name}</span><b>${rm(sen(g.items))}</b></button>`;
  return `${historyHtml()}
    <div class="lc-layout">
      <div class="lc-menu" role="group" aria-label="Choose a collection">
        ${pick(here[0])}
        ${groups.map((g) => `<button type="button" data-copen="${esc(g.key)}"><span>${esc(g.name)} <em aria-hidden="true">›</em></span><b>${rm(g.sen)}</b></button>`).join("")}
        ${pick(here[1])}
      </div>
      <div class="lc-detail">
        <div class="lc-total" aria-live="polite"><b>${active.name}</b><strong>${rm(sen(found))}</strong>
          <span>${found.length} ${found.length === 1 ? "payment" : "payments"}${q ? ` matching “${esc(q)}”` : ""} · ${esc(periodText(period))}</span></div>
        <p class="note">${groups.length ? "Tap a collection for its totals and comparisons. A payment can be in several; All spending counts it once." : "Use Add to collections on a payment to start tracking Running, Pregnancy or another goal."}</p>
        ${found.length ? itemsHtml(found) : '<p class="note">No matching payments. Try All spending or change the filters.</p>'}
      </div>
    </div>`;
}

export async function editCollections(id, saved) {
  const sheet = $("lcSheet");
  if (!history && !all().some(x => x.id === id)) await loadHistory();
  const t = all().find(x => x.id === id);
  if (!t || !ctx.own(t) || sheet.open) return;
  const current = collectionNames(t.collections);
  const choices = collectionNames([...current, ...all().flatMap(x => collectionNames(x.collections)), "Running", "Pregnancy"]);
  sheet.innerHTML = `<form class="lc-form">
    <h2 id="lcTitle">Collections</h2>
    <b>${esc(t.merchant || t.raw || "Payment")} · ${rm(t.amountSen)}</b>
    <p class="note">${shortDate(t.date)} · Select as many as you like. This keeps the spending category and tax decision unchanged.</p>
    <div class="lc-options">${choices.map(name => `<label><input type="checkbox" name="group" value="${esc(name)}" ${current.includes(name) ? "checked" : ""}>${esc(name)}</label>`).join("")}</div>
    <label>New collections<input type="text" name="names" placeholder="Separate names with commas" maxlength="250"></label>
    <p role="alert" hidden></p>
    <div class="actions"><button class="primary" type="submit">Save collections</button><button type="button">Cancel</button></div>
  </form>`;
  const form = sheet.querySelector("form");
  form.querySelector('[type="button"]').onclick = () => sheet.close();
  form.onsubmit = async ev => {
    ev.preventDefault();
    const data = new FormData(form);
    const collections = collectionNames([...data.getAll("group"), ...data.get("names").split(",")]);
    const error = form.querySelector('[role="alert"]');
    error.hidden = false;
    if (collections.some(name => name.length > 40)) { error.textContent = "Keep each name within 40 characters."; return; }
    const save = form.querySelector('[type="submit"]');
    save.disabled = true;
    try {
      await ctx.commit(() => updateDoc(doc(ctx.db(), "ledgerTxns", id), { collections }), "Collections saved.");
      const old = history?.find(x => x.id === id);
      if (old) old.collections = collections;
      if (sheet.contains(form)) sheet.close();
      renderSpend();
      saved?.();
    } catch {
      error.textContent = "Could not save the collections. Please try again.";
      save.disabled = false;
    }
  };
  sheet.showModal();
}
