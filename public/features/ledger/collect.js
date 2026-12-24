// Ledger → Spending → Spending collections → one collection (#ledger/spend/collections/<name>[/compare|/payments]):
// Overview (what it came to, by month, why it changed, where it went, who paid), Compare (two collections or two
// categories side by side) and Payments. Drawn inside spend.js's page, which owns the payments, whose spending and the
// period (`st`), and the "Collections" form; any figure opens the payments behind it in Ledger's sheet.
// Sums: logic/collections.js. Nothing is stored.
import { $, esc } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { rm, shortDate, catName } from "../../logic/ledger.js";
import { searchItems } from "../../logic/bucketspend.js";
import { monthOf, monthName } from "../../logic/moneyplan.js";
import { sumOf } from "../../logic/ledgertabs.js";
import * as C from "../../logic/collections.js";
import { catColour } from "./trends.js";
import { openSheet, closeSheet, sheetBody, sheetOwner, sheetHead } from "./sheet.js";

const BASE = "#ledger/spend/collections";
const ROUTE = /^#ledger\/spend\/collections\/([^/?]+)(?:\/(compare|payments))?$/;
const TABS = [["overview", "Overview", "chart"], ["compare", "Compare", "repeat"], ["payments", "Payments", "note"]];
const SHOPS_SHOWN = 6, MONTHS_SHOWN = 12, PAGE = 40, SHEET = "collect";
/** The collection in the address: { key, tab }, or null on every other page. */
export function collectRoute() {
  const m = location.hash.match(ROUTE); if (!m) return null;
  try { const key = C.nameKey(decodeURIComponent(m[1])); return key ? { key, tab: m[2] ?? "overview" } : null; } catch (_) { return null; }
}
export const collectHref = (key, tab = "overview") => `${BASE}/${encodeURIComponent(key)}${tab === "overview" ? "" : `/${tab}`}`;

// h: { host, st, all, pay, today, people, known, status, who, period, periodText, mLabel, nicks, row, edit, openStore, render }
let h, last = "", sheet = null, seen = "";
// Kept while the app is open, so a detail or the list and back changes nothing.
const s = { by: "cats", allShops: false, allMonths: false, q: "", order: "new", shown: PAGE, mode: "collections", pair: { a: "", b: "" }, cats: { a: null, b: null }, scope: "" }; // null = not picked ("" is a category: none)

export function initCollect(hooks) {
  h = hooks;
  h.host.addEventListener("click", click);
  h.host.addEventListener("change", change);
  h.host.addEventListener("input", (ev) => { if (ev.target.id === "cxQ") { s.q = ev.target.value; s.shown = PAGE; paintResults(); } });
  $("lxSheet").addEventListener("click", (ev) => { if (sheetOwner() === SHEET) click(ev); });
  $("lxSheet").addEventListener("change", (ev) => { if (sheetOwner() === SHEET) change(ev); });
}

// ---------- what's being looked at ----------
const count = (n) => `${n} ${n === 1 ? "payment" : "payments"}`;
const amount = (sen) => `<b class="cx-amt${sen < 0 ? " cr" : ""}">${rm(sen)}</b>`;
const shortMonth = (m) => monthName(m, { short: true });
function model() {
  const pay = h.pay(), now = monthOf(h.today(), pay), everyone = C.eligible(h.all()), mine = C.eligible(everyone, h.st.who);
  const names = C.collectionList(everyone), route = collectRoute(), key = route?.key ?? "";
  const nameOf = (k) => names.find((c) => c.key === k)?.name ?? k;
  return { pay, now, everyone, mine, names, route, key, nameOf, known: C.knownFrom(h.known(), pay) };
}
// The period for these payments; "All months" runs from the first of them.
const spanOf = (m, items) => C.periodOf(h.st.month, m.now, items, m.pay);
function current(m = model()) {
  const every = C.inCollection(m.mine, m.key), period = spanOf(m, every);
  return { every, period, items: C.inPeriod(every, period, m.pay) };
}
// Compare's two sides. Choices come from everybody's payments of all time, so a filter never drops the pick.
function sides(m = model()) {
  const byName = s.mode === "collections", pick = byName ? s.pair : s.cats;
  if (s.scope && !m.names.some((c) => c.key === s.scope)) s.scope = "";
  const from = byName || !s.scope ? m.mine : C.inCollection(m.mine, s.scope);
  const choices = byName ? m.names : C.groupCats(m.everyone).map(({ key, name }) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name));
  const has = (k) => choices.some((c) => c.key === k);
  if (!has(pick.a)) pick.a = byName ? m.key : (C.groupCats(from)[0]?.key ?? choices[0]?.key ?? "");
  if (!has(pick.b) || pick.b === pick.a) pick.b = (byName ? C.partnerOf(m.mine, m.names, pick.a) : [...C.groupCats(from), ...choices].find((c) => c.key !== pick.a)?.key) ?? null;
  const side = (k) => (k == null ? [] : byName ? C.inCollection(from, k) : from.filter((t) => C.catKey(t) === k));
  const a = side(pick.a), b = side(pick.b), period = spanOf(m, [...a, ...b]);
  const name = (k) => choices.find((c) => c.key === k)?.name ?? "";
  return { byName, pick, choices, period, a: C.inPeriod(a, period, m.pay), b: C.inPeriod(b, period, m.pay), nameA: name(pick.a), nameB: name(pick.b) };
}

// ---------- drawing ----------
export function renderCollect() {
  const m = model(), { key, tab } = m.route;
  if (seen !== key) { seen = key; Object.assign(s, { pair: { a: key, b: "" }, scope: "", q: "", order: "new", shown: PAGE, allShops: false }); }
  const html = `<div class="lhead"><a class="btn mini" href="${BASE}">← Collections</a></div>
    <div class="cx-head"><div class="cx-name"><p class="c-eyebrow">Spending collection</p>
      <h2 id="lsTitle" tabindex="-1">${tab === "compare" ? "Compare spending" : `<button type="button" class="cx-pick" data-cx="pick" aria-haspopup="dialog" aria-label="${esc(m.nameOf(key))}, choose another collection"><span>${esc(m.nameOf(key))}</span>${ico("down")}</button>`}</h2></div>
      <div class="cx-filters">${h.who()}${h.period()}</div></div>
    <div class="g-switch cx-tabs" role="group" aria-label="View">${TABS.map(([id, name, icon]) => `<button type="button" data-cx="tab:${id}" aria-pressed="${id === tab}">${ico(icon)} ${name}</button>`).join("")}</div>
    ${h.status()}
    ${tab === "compare" ? compareHtml(m) : tab === "payments" ? paymentsHtml() : overviewHtml(m)}`;
  // A redraw that changes nothing is skipped, so another phone's save never shuts a menu that's open here.
  if (html !== last || !h.host.querySelector(".cx-head")) { last = html; keepPlace(h.host, () => { h.host.innerHTML = html; if ($("cxQ")) $("cxQ").value = s.q; }); }
  if (tab === "payments") paintResults();
  if (sheet && sheetOwner() === SHEET) paintSheet();
}
export function leaveCollect() { last = ""; if (sheet && sheetOwner() === SHEET) closeSheet(); }
// Redraws keep the focus, what's being typed and how far the months are scrolled (they start at the newest).
function keepPlace(box, draw) {
  const el = box.contains(document.activeElement) ? document.activeElement : null, d = el?.dataset ?? {};
  const at = el?.id ? `#${el.id}` : d.cx ? `[data-cx="${CSS.escape(d.cx)}"]` : d.collect ? `[data-collect="${CSS.escape(d.collect)}"]` : null;
  const caret = el?.id === "cxQ" ? el.selectionStart : null, left = box.querySelector(".cx-bars")?.scrollLeft;
  draw();
  const bars = box.querySelector(".cx-bars"); if (bars) bars.scrollLeft = left ?? bars.scrollWidth;
  const back = at && box.querySelector(at);
  if (back) { back.focus({ preventScroll: true }); if (caret != null) back.setSelectionRange(caret, caret); }
}

const line = (act, name, sen, { colour = "", note = "", plus = false } = {}) => `<button type="button" class="cx-line" data-cx="${esc(act)}">${colour ? `<i style="--c:${colour}"></i>` : ""}<span>${name}${note ? `<small>${note}</small>` : ""}</span><b class="cx-amt${sen < 0 && !plus ? " cr" : ""}">${plus && sen > 0 ? "+" : ""}${rm(sen)}</b><em aria-hidden="true">›</em></button>`;

function emptyHtml(m) {
  const narrowed = h.st.who || h.st.month !== "all";
  return `<section class="cx-card"><h3>No payments here</h3><p class="note">${m.names.some((c) => c.key === m.key) ? `Nothing in ${esc(m.nameOf(m.key))} for this choice.` : "No payment is in this collection now."}</p>
    ${narrowed ? '<div class="actions"><button type="button" data-cx="reset">Show both of you, all months</button></div>' : ""}</section>`;
}

function overviewHtml(m) {
  const { every, period, items } = current(m); if (!items.length) return emptyHtml(m);
  const rows = C.monthSeries(items, period, m.pay, m.known), t = C.summary(items, rows), also = C.overlapping(items);
  return `<div class="cx-grid">
    <section class="lhero lart" data-art="spending" aria-labelledby="cxNet">
      <h3 id="cxNet">Net spent · ${esc(h.periodText(period))}</h3>
      <p class="lh-big">${rm(t.sen)}</p>
      <p class="lh-sub">${count(t.n)}${t.refundedSen ? ` · ${rm(t.refundedSen)} refunded` : ""}</p>
      <dl class="lh-stats"><div><dt>Monthly average</dt><dd>${t.avgSen == null ? "–" : rm(t.avgSen)}</dd></div><div><dt>Biggest payment</dt><dd>${t.biggest ? rm(t.biggest.amountSen) : "–"}</dd></div></dl>
    </section>
    <section class="cx-card">${monthsHtml(m, rows, t)}${changeHtml(m, every, period)}</section>
    ${whereHtml(items)}
    <section class="cx-card">${paidHtml(items)}
      ${m.names.length > 1 ? `<div class="cx-also"><h3>Also in other collections</h3>
        ${also.length ? `<p class="cx-big">${rm(sumOf(also))}</p><p class="note">${count(also.length)} ${also.length === 1 ? "is" : "are"} in more than one collection. All spending counts each once.</p>` : '<p class="note">None of these payments are in another collection.</p>'}
        <div class="actions"><button type="button" data-cx="combine" aria-haspopup="dialog">Combine collections</button>${also.length ? '<button type="button" data-cx="shared" aria-haspopup="dialog">Shared payments</button>' : ""}</div></div>` : ""}
    </section>
    <section class="cx-card cx-wide"><div class="cx-top"><h3>Biggest payments</h3><button type="button" class="mini" data-cx="tab:payments">All payments</button></div>
      <div class="llist">${C.largest(items, 3).map(h.row).join("") || '<p class="note">Only refunds here.</p>'}</div></section>
  </div>`;
}
function monthsHtml(m, rows, t) {
  const top = Math.max(1, ...rows.map((r) => Math.abs(r.sen ?? 0))), gone = rows.length - t.months;
  const years = rows[0].month.slice(0, 4) !== rows.at(-1).month.slice(0, 4);
  return `<h3>Monthly spending</h3>
    <div class="cx-bars" role="group" aria-label="Spending by month">${rows.map((r) => {
      const what = r.sen == null ? "no records" : rm(r.sen);
      return `<button type="button" class="cx-bar${r.month === m.now ? " now" : ""}${r.sen == null ? " none" : ""}${r.sen < 0 ? " neg" : ""}" data-cx="month:${r.month}" aria-label="${esc(h.mLabel(r.month))}: ${what}${r.month === m.now ? ", so far" : ""}" title="${esc(h.mLabel(r.month))}: ${what}">
        <b data-money>${r.sen == null ? "–" : rm(r.sen, { whole: true }).replace("RM", "")}</b><i style="height:${r.sen ? Math.max(2, Math.round((Math.abs(r.sen) / top) * 96)) : 0}px"></i><span>${shortMonth(r.month)}${years ? `<small>${r.month.slice(0, 4)}</small>` : ""}</span></button>`;
    }).join("")}</div>
    <p class="note">In RM. ${m.pay > 1 ? `Months run payday to payday: ${shortMonth(rows.at(-1).month)} is ${esc(h.mLabel(rows.at(-1).month))}. ` : ""}${t.months ? `The average is over ${t.months} ${t.months === 1 ? "month" : "months"}${rows.at(-1).month === m.now ? ", this one so far included" : ""}.` : ""}${gone ? ` ${gone} earlier ${gone === 1 ? "month has" : "months have"} no records here, so ${gone === 1 ? "it's" : "they're"} left out.` : ""}</p>`;
}
const dates = ([a, b]) => (a === b ? shortDate(a) : `${shortDate(a)} – ${shortDate(b)}`);
const latest = (m, period) => (period.to < m.now ? period.to : m.now);
function changeHtml(m, every, period) {
  const c = C.changeOf(every, latest(m, period), h.today(), m.pay, m.known);
  if (period.from > m.now) return "";
  if (c.missing) return `<p class="cx-change">${dates(c.now)}: ${rm(c.nowSen)}. The records don't cover ${dates(c.before)}, so there's nothing to compare with.</p>`;
  const lead = c.cats[0], day = c.days === 1 ? "day" : "days";
  return `<p class="cx-change">${c.diffSen ? `<b>${rm(Math.abs(c.diffSen))} ${c.diffSen > 0 ? "more" : "less"}</b> than` : "<b>The same</b> as"} ${c.done ? "the month before" : `the same ${c.days} ${day} last month`}: ${dates(c.now)} against ${dates(c.before)}.${lead ? ` ${esc(lead.name)} ${lead.sen > 0 ? "rose" : "fell"} by ${rm(Math.abs(lead.sen))}.` : ""}
    ${c.cats.length ? '<button type="button" class="mini" data-cx="why" aria-haspopup="dialog">See why</button>' : ""}</p>`;
}

function whereHtml(items) {
  const cats = s.by === "cats", groups = cats ? C.groupCats(items) : C.groupShops(items), pct = C.shares(groups);
  const shown = cats || s.allShops ? groups : groups.slice(0, SHOPS_SHOWN), sw = `<div class="g-switch" role="group" aria-label="Show">${[["cats", "Categories"], ["shops", "Shops"]].map(([k, n]) => `<button type="button" data-cx="by:${k}" aria-pressed="${s.by === k}">${n}</button>`).join("")}</div>`;
  const share = (i) => (pct ? `${pct[i] && pct[i] < 1 ? "under 1" : Math.round(pct[i])}% · ` : "") + count(groups[i].items.length);
  return `<section class="cx-card"><div class="cx-top"><h3>Where it went</h3>${sw}</div>
    <div class="${cats && pct ? "cx-ringed" : ""}">${cats && pct ? ringHtml(groups, pct) : ""}
      <div class="cx-lines">${shown.map((g, i) => line(`${cats ? "cat" : "shop"}:${g.key}`, cats ? esc(g.name) : h.shop(g.key, g.name), g.sen, { colour: cats ? catColour(g.key) : "", note: share(i) })).join("")}</div></div>
    ${!cats && groups.length > SHOPS_SHOWN ? `<button type="button" class="mini" data-cx="allshops" aria-expanded="${s.allShops}">${s.allShops ? "Show fewer" : `Show all ${groups.length} shops`}</button>` : ""}
    ${pct ? "" : '<p class="note">Refunds outweigh spending somewhere here, so shares are left out.</p>'}</section>`;
}
// A ring with a small gap between slices; the list beside it says the same in words.
function ringHtml(groups, pct) {
  let at = 0;
  const gap = groups.length > 1 ? 0.8 : 0;
  return `<div class="cx-ring" aria-hidden="true"><svg viewBox="0 0 42 42">${groups.map((g, i) => { const from = at; at += pct[i]; return pct[i] ? `<circle cx="21" cy="21" r="15.9155" style="stroke:${catColour(g.key)}" stroke-dasharray="${Math.max(0.3, pct[i] - gap).toFixed(2)} 100" stroke-dashoffset="${(-from).toFixed(2)}"/>` : ""; }).join("")}</svg>
    <p><b>${Math.round(pct[0])}%</b><small>${esc(groups[0].name)}</small></p></div>`;
}
const payerColour = (key) => { const i = h.people().findIndex((p) => p.id === key); return i < 0 ? "var(--s-other)" : `var(--s${i + 1})`; };
function paidHtml(items) {
  const groups = C.groupPayers(items, h.people()), pct = C.shares(groups);
  return `<h3>Who paid</h3>${pct ? `<div class="lsplit" aria-hidden="true">${groups.map((g, i) => (pct[i] ? `<i style="flex:${pct[i]};--c:${payerColour(g.key)}"></i>` : "")).join("")}</div>` : ""}
    <div class="cx-lines">${groups.map((g) => line(`payer:${g.key}`, esc(g.name), g.sen, { colour: payerColour(g.key), note: count(g.items.length) })).join("")}</div>`;
}

// ---------- compare ----------
function compareHtml(m) {
  const v = sides(m), modes = `<div class="cx-config"><div class="g-switch" role="group" aria-label="Compare">${[["collections", "Collections"], ["cats", "Categories"]].map(([k, n]) => `<button type="button" data-cx="mode:${k}" aria-pressed="${s.mode === k}">${n}</button>`).join("")}</div>
    ${v.byName ? "" : `<select id="cxScope" aria-label="Which payments"><option value="">All spending</option>${m.names.map((c) => `<option value="${esc(c.key)}"${c.key === s.scope ? " selected" : ""}>Inside ${esc(c.name)}</option>`).join("")}</select>`}</div>`;
  if (v.pick.b == null) return `${modes}<section class="cx-card"><h3>Only one ${v.byName ? "collection" : "category"} so far</h3><p class="note">${v.byName ? "Add a payment to a second collection to compare the two, or compare categories." : "Spending in a second category gives this something to compare with."}</p></section>`;
  const c = C.compareMonths(v.a, v.b, v.period, m.pay, m.known), o = C.overlap(v.a, v.b), w = c.widest;
  const card = (side, name, items) => `<section class="cx-side ${side}"><label><i></i><select id="cx${side.toUpperCase()}" aria-label="${side === "a" ? "First" : "Second"} ${v.byName ? "collection" : "category"}">${v.choices.map((x) => `<option value="${esc(x.key)}"${x.key === v.pick[side] ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
    <button type="button" data-cx="side:${side}" aria-label="${esc(name)}: ${rm(sumOf(items))}, ${count(items.length)}"><strong>${rm(sumOf(items))}</strong><span>${count(items.length)} ›</span></button></section>`;
  return `${modes}<div class="cx-sides">${card("a", v.nameA, v.a)}${card("b", v.nameB, v.b)}</div>
    <div class="cx-grid"><section class="cx-card"><h3>Month by month</h3>
      <p class="cx-key"><span class="a"><i></i>${esc(v.nameA)}</span><span class="b"><i></i>${esc(v.nameB)}</span></p>${pairsHtml(m, v, c.rows)}</section>
    <section class="cx-card"><h3>Spending gap</h3><p class="cx-big">${rm(Math.abs(c.gapSen))}</p>
      <p>${!o.union.length ? "No payments on either side for this choice." : c.gapSen ? `${esc(c.gapSen > 0 ? v.nameA : v.nameB)} cost more over ${esc(h.periodText(v.period).replace(/^last/, "the last"))}.` : "Both come to the same."}</p>
      ${w ? `<p class="cx-tip">The widest gap was in <b>${m.pay > 1 ? `${shortMonth(w.month)}</b> (${esc(h.mLabel(w.month))})` : `${esc(h.mLabel(w.month))}</b>`}: ${esc(w.a > w.b ? v.nameA : v.nameB)} was ${rm(Math.abs(w.a - w.b))} higher.</p>` : ""}
      <h3>Together</h3><div class="cx-lines">${line("part:onlyA", `${esc(v.nameA)}${v.byName ? " only" : ""}`, sumOf(o.onlyA), { note: count(o.onlyA.length) })}${line("part:onlyB", `${esc(v.nameB)}${v.byName ? " only" : ""}`, sumOf(o.onlyB), { note: count(o.onlyB.length) })}
        ${v.byName ? line("part:both", "In both", sumOf(o.both), { note: count(o.both.length) }) : ""}${line("part:union", "<b>Total</b>", sumOf(o.union), { note: count(o.union.length) })}</div>
      <p class="note">${v.byName ? "Each side above includes the payments in both. The total counts them once." : "A payment has one category, so nothing is counted twice."}</p></section></div>`;
}
function pairsHtml(m, v, rows) {
  const top = Math.max(1, ...rows.flatMap((r) => [Math.abs(r.a ?? 0), Math.abs(r.b ?? 0)]));
  const hidden = s.allMonths ? 0 : Math.max(0, rows.length - MONTHS_SHOWN), years = rows[0].month.slice(0, 4) !== rows.at(-1).month.slice(0, 4);
  const bar = (side, name, r) => `<button type="button" class="cx-pbar ${side}${r[side] < 0 ? " neg" : ""}${r[side] == null ? " none" : ""}" data-cx="pair:${side}:${r.month}" aria-label="${esc(name)}, ${esc(h.mLabel(r.month))}: ${r[side] == null ? "no records" : rm(r[side])}"><span><i style="width:${(Math.abs(r[side] ?? 0) / top) * 100}%"></i></span><b>${r[side] == null ? "–" : rm(r[side])}</b></button>`;
  return `${rows.length > MONTHS_SHOWN ? `<button type="button" class="mini" data-cx="allmonths" aria-expanded="${s.allMonths}">${s.allMonths ? "Show fewer months" : `Show ${hidden} earlier ${hidden === 1 ? "month" : "months"}`}</button>` : ""}
    ${rows.slice(hidden).map((r) => `<div class="cx-pair"><span>${shortMonth(r.month)}${years ? `<small>${r.month.slice(0, 4)}</small>` : ""}</span><div>${bar("a", v.nameA, r)}${bar("b", v.nameB, r)}</div></div>`).join("")}
    <p class="note">Tap a bar to see its payments.${rows.some((r) => r.a == null) ? " “–” means there are no records that far back." : ""}</p>`;
}

// ---------- payments ----------
const ORDERS = { new: "Newest first", big: "Largest first", refunds: "Refunds only" };
const paymentsHtml = () => `<section class="cx-card"><div class="cx-find"><input type="search" id="cxQ" class="gsearch" placeholder="Search a shop or category" aria-label="Search a shop or category" autocomplete="off" enterkeyhint="search">
    <select id="cxOrder" aria-label="Order">${Object.entries(ORDERS).map(([k, n]) => `<option value="${k}"${k === s.order ? " selected" : ""}>${n}</option>`).join("")}</select></div>
    <div id="cxResults"></div></section>`;
function paintResults() {
  const box = $("cxResults"); if (!box) return;
  const q = s.q.trim(), nicks = h.nicks(), items = [...searchItems(current().items.filter((t) => s.order !== "refunds" || t.amountSen < 0), q, nicks)];
  if (s.order === "big") items.sort((a, b) => b.amountSen - a.amountSen);
  const html = `<p class="cx-found" role="status"><span>${count(items.length)}</span>${amount(sumOf(items))}</p>
    ${items.length ? `<div class="llist">${items.slice(0, s.shown).map(h.row).join("")}</div>` : `<p class="note">${q ? `Nothing matches “${esc(q)}”${s.order === "refunds" ? " among the refunds" : ""}.` : s.order === "refunds" ? "No refunds here." : "No payments for this choice."}</p>`}
    ${items.length > s.shown ? `<button type="button" class="mini" data-cx="more">Show more (${items.length - s.shown} left)</button>` : ""}`;
  if (box.innerHTML !== html) keepPlace(box, () => { box.innerHTML = html; });
}

// ---------- the payments behind a figure ----------
// sheet = { html(), from } : worked out again on every redraw, so a payment moved to another collection leaves it at once.
function open(html, from) {
  sheet = { html, from };
  openSheet(SHEET, html(), { close: () => { sheet = null; h.host.querySelector(`[data-cx="${CSS.escape(from)}"]`)?.focus({ preventScroll: true }); } });
}
function paintSheet() {
  const box = sheetBody(), html = sheet.html(); if (!box) return;
  const top = $("lxSheet").scrollTop;
  keepPlace(box, () => { box.innerHTML = html; });
  $("lxSheet").scrollTop = top;
}
// Another page of the same sheet (a category out of "See why"), or back.
function turn(html) { sheet.html = html; paintSheet(); $("lxSheet").scrollTop = 0; const t = $("lxTitle"); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); } }
const who = () => h.people().find((p) => p.id === h.st.who)?.name ?? "Both of you";
const listed = (title, items, { note = "", back = "" } = {}) => `${sheetHead(esc(title))}${back}
  <p class="cx-big">${rm(sumOf(items))}</p><p class="note">${count(items.length)} · ${esc(who())}${note ? ` · ${esc(note)}` : ""}</p>
  <div class="llist">${items.map(h.row).join("") || '<p class="note">No payments here.</p>'}</div>`;
const inCurrent = (title, pick, act) => open(() => { const { items, period } = current(); return listed(title, items.filter(pick), { note: h.periodText(period) }); }, act);

function whyHtml() {
  const m = model(), { every, period } = current(m), c = C.changeOf(every, latest(m, period), h.today(), m.pay, m.known);
  if (c.missing) return `${sheetHead("What changed")}<p class="note">The records don't cover ${dates(c.before)}.</p>`;
  return `${sheetHead("What changed")}<dl class="cx-two"><div><dt>${dates(c.before)}</dt><dd>${rm(c.beforeSen)}</dd></div><div><dt>${dates(c.now)}</dt><dd>${rm(c.nowSen)}</dd></div></dl>
    ${c.done ? "" : `<p class="note">This month isn't over, so it's compared with the same ${c.days} ${c.days === 1 ? "day" : "days"} of last month.</p>`}
    <h3>By category</h3><div class="cx-lines">${c.cats.map((x) => line(`delta:${x.key}`, esc(x.name), x.sen, { plus: true })).join("")}</div>
    <p class="cx-found"><span>Change in all</span><b class="cx-amt">${c.diffSen > 0 ? "+" : ""}${rm(c.diffSen)}</b></p>`;
}
function deltaHtml(key) {
  const m = model(), { every, period } = current(m), c = C.changeOf(every, latest(m, period), h.today(), m.pay, m.known), x = c.cats?.find((y) => y.key === key);
  const part = (span, items) => `<h3 class="cx-found"><span>${dates(span)}</span>${amount(sumOf(items))}</h3><div class="llist">${items.map(h.row).join("") || '<p class="note">Nothing.</p>'}</div>`;
  return `${sheetHead(esc(x?.name ?? "What changed"))}<button type="button" class="mini cx-back" data-cx="whyback">← What changed</button>${x ? `${part(c.now, x.now)}${part(c.before, x.before)}` : '<p class="note">This category is the same in both now.</p>'}`;
}
let withKey = null; // the collection picked in "Combine"
function combineHtml() {
  const m = model(), other = m.names.some((c) => c.key === withKey && c.key !== m.key) ? withKey : C.partnerOf(m.mine, m.names, m.key);
  if (other == null) return `${sheetHead("Combine collections")}<p class="note">There's no other collection yet.</p>`;
  const a = C.inCollection(m.mine, m.key), b = C.inCollection(m.mine, other), period = spanOf(m, [...a, ...b]), x = C.inPeriod(a, period, m.pay), y = C.inPeriod(b, period, m.pay), o = C.overlap(x, y);
  const row = (name, sen) => `<p class="cx-found"><span>${name}</span>${amount(sen)}</p>`;
  withKey = other;
  return `${sheetHead("Combine collections")}<p class="note">${esc(who())} · ${esc(h.periodText(period))}</p>
    <label class="lbl">${esc(m.nameOf(m.key))} with<select id="cxWith">${m.names.filter((c) => c.key !== m.key).map((c) => `<option value="${esc(c.key)}"${c.key === other ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
    ${row(esc(m.nameOf(m.key)), sumOf(x))}${row(esc(m.nameOf(other)), sumOf(y))}${row(`In both, counted once · ${count(o.both.length)}`, -sumOf(o.both))}
    <h3>Together</h3><p class="cx-big">${rm(sumOf(o.union))}</p><p class="note">${count(o.union.length)}, refunds included.</p>
    <div class="actions"><button type="button" class="primary" data-cx="combined">See these payments</button><button type="button" data-cx="tocompare">Compare them</button></div>`;
}
const combinedHtml = () => {
  const m = model(), a = C.inCollection(m.mine, m.key), b = C.inCollection(m.mine, withKey), period = spanOf(m, [...a, ...b]);
  return listed(`${m.nameOf(m.key)} and ${m.nameOf(withKey)}`, C.inPeriod(C.overlap(a, b).union, period, m.pay), { note: h.periodText(period), back: '<button type="button" class="mini cx-back" data-cx="combineback">← Combine collections</button>' });
};
function pickHtml() {
  const m = model();
  return `${sheetHead("Choose a collection")}<p class="note">${esc(who())}, for the period picked.</p><div class="cx-lines">${m.names.map((c) => { const items = C.inCollection(m.mine, c.key); return line(`name:${c.key}`, `${c.key === m.key ? `${ico("check")} ` : ""}${esc(c.name)}`, sumOf(C.inPeriod(items, spanOf(m, items), m.pay))); }).join("")}</div>`;
}

// ---------- taps ----------
// Tabs and another collection replace the address, so Back always goes to the list, not through every tap.
function go(key, tab) { history.replaceState(null, "", collectHref(key, tab)); h.render(); }
function change(ev) {
  const { id, value } = ev.target, side = { cxA: "a", cxB: "b" }[id];
  if (id === "cxWith") { withKey = value; paintSheet(); return; }
  if (side) { const k = s.mode === "collections" ? "pair" : "cats"; s[k] = C.pickSide(s[k], side, value); }
  else if (id === "cxScope") {
    s.scope = value;
    // A category this collection doesn't have makes way for one it does, so the page never opens on nothing.
    const m = model(), has = new Set(C.groupCats(value ? C.inCollection(m.mine, value) : m.mine).map((g) => g.key));
    for (const x of ["a", "b"]) if (!has.has(s.cats[x])) s.cats[x] = null;
  }
  else if (id === "cxOrder") { s.order = value; s.shown = PAGE; }
  else return;
  h.render();
}
function click(ev) {
  const b = ev.target.closest("button"); if (!b || !collectRoute()) return;
  const inSheet = $("lxSheet").contains(b);
  if (inSheet && b.dataset.collect) { h.edit(b.dataset.collect); return; }
  if (inSheet && b.dataset.lshop) { h.openStore(b.dataset.lshop); return; }
  const act = b.dataset.cx; if (!act) return;
  const cut = act.indexOf(":"), a = cut < 0 ? act : act.slice(0, cut), v = cut < 0 ? "" : act.slice(cut + 1), r = collectRoute();
  const m = model(), named = (groups) => groups.find((g) => g.key === v)?.name ?? "";
  if (a === "tab") go(r.key, v);
  else if (a === "pick") open(pickHtml, act);
  else if (a === "name") { const t = r.tab; closeSheet(); go(v, t); h.host.querySelector('[data-cx="pick"]')?.focus({ preventScroll: true }); }
  else if (a === "reset") { h.st.who = ""; h.st.month = "all"; h.render(); $("lsTitle")?.focus({ preventScroll: true }); }
  else if (a === "by") { s.by = v; h.render(); }
  else if (a === "mode") { s.mode = v; h.render(); }
  else if (a === "allshops") { s.allShops = !s.allShops; h.render(); }
  else if (a === "allmonths") { s.allMonths = !s.allMonths; h.render(); }
  else if (a === "more") { s.shown += PAGE; paintResults(); }
  else if (a === "month") inCurrent(h.mLabel(v), (t) => monthOf(t.date, h.pay()) === v, act);
  else if (a === "cat") inCurrent(v ? catName(v) : "No category", (t) => C.catKey(t) === v, act);
  else if (a === "shop") { const keys = new Set(C.groupShops(current(m).items).find((g) => g.key === v)?.items.map((t) => t.id)); inCurrent(named(C.groupShops(current(m).items)), (t) => keys.has(t.id), act); }
  else if (a === "payer") inCurrent(`Paid by ${named(C.groupPayers(m.mine, h.people()))}`, (t) => C.payerKey(t, h.people()) === v, act);
  else if (a === "shared") open(() => { const { items, period } = current(); return listed("Shared payments", C.overlapping(items), { note: h.periodText(period) }); }, act);
  else if (a === "why") open(whyHtml, act);
  else if (a === "delta") turn(() => deltaHtml(v));
  else if (a === "whyback") turn(whyHtml);
  else if (a === "combine") { withKey = null; open(combineHtml, act); }
  else if (a === "combined") turn(combinedHtml);
  else if (a === "combineback") turn(combineHtml);
  else if (a === "tocompare") { s.mode = "collections"; s.pair = { a: r.key, b: withKey }; closeSheet(); go(r.key, "compare"); $("lsTitle")?.focus({ preventScroll: true }); }
  else if (a === "side" || a === "pair") {
    const [side, month] = v.split(":");
    open(() => { const x = sides(), items = x[side]; return listed(side === "a" ? x.nameA : x.nameB, month ? items.filter((t) => monthOf(t.date, h.pay()) === month) : items, { note: month ? h.mLabel(month) : h.periodText(x.period) }); }, act);
  } else if (a === "part") {
    open(() => { const x = sides(), title = { onlyA: `${x.nameA}${x.byName ? " only" : ""}`, onlyB: `${x.nameB}${x.byName ? " only" : ""}`, both: "In both", union: `${x.nameA} and ${x.nameB}` }[v]; return listed(title, C.overlap(x.a, x.b)[v], { note: h.periodText(x.period) }); }, act);
  }
}
