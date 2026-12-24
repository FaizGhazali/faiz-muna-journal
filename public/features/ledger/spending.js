// Ledger → Spending (#ledger/spending): where did it go? The household or one of you, a pay month against the same days
// of the one before, then categories, shops or every item (#ledgerList in ledgerui.js, where items are fixed). Counts
// day-to-day spending like This month does; PayLater on a card is a bill in the plan, so it's named but left out.
// Older months and a search over everything are the page behind "Search every month" (spend.js).
import { $, esc } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { rm, shortDate, isSpend, SYSTEM_CATEGORIES } from "../../logic/ledger.js";
import { ALL, bucketItems, byShop, byCat } from "../../logic/bucketspend.js";
import { inBuckets, monthOf, monthRange, addMonths, payOf, payLabel } from "../../logic/moneyplan.js";
import { likeForLike, splitByPerson, inside, sumOf, monthsLoaded } from "../../logic/ledgertabs.js";
import { planState } from "./plan.js";
import { readState, isKnown, waitingHtml } from "./reads.js";
import { shopHtml } from "./spend.js";
import { catColour } from "./trends.js";

const VIEWS = { cats: "Categories", shops: "Shops", items: "Items" };
const SHOPS = 8;
const cat = (id) => SYSTEM_CATEGORIES.find((c) => c.id === id) ?? SYSTEM_CATEGORIES.find((c) => c.id === "other");
const times = (n) => `${n} ${n === 1 ? "purchase" : "purchases"}`;
let ctx;
const st = { who: "", month: null, view: "cats", cat: null, allShops: false }; // who "" = the household

export function initSpending(c) {
  ctx = c;
  for (const id of ["ledgerSpending", "ledgerBreak"]) {
    $(id).addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (b) click(b); });
    $(id).addEventListener("change", (ev) => { if (ev.target.id === "lpMonth") { st.month = ev.target.value; st.allShops = false; ctx.refresh(); $("lpMonth")?.focus(); } });
  }
}
/** Whose spending is picked ("" = both), for Spending trends. */
export const spendWho = () => st.who;

/** "See all" on This month: everything in this pay month, both of you. */
export function showAllItems() { Object.assign(st, { who: "", month: null, view: "items", cat: null }); }

function pick() {
  const { plan } = planState(), pay = payOf(plan), day = ctx.today(), now = monthOf(day, pay);
  if (st.who && !ctx.people().some((p) => p.id === st.who)) st.who = "";
  const months = monthsLoaded(ctx.txns(), day, pay, ctx.loadedFrom());
  if (!months.includes(st.month)) st.month = now;
  const month = st.month, mine = (m) => bucketItems(ctx.txns(), plan, ALL, { month: m, person: st.who || null });
  return { plan, pay, day, now, months, month, items: mine(month), mine, span: likeForLike(day, month, pay) };
}
/** The Items view for #ledgerList: { items, title } or null while another view is on. Card payments, rebates and PayLater
 *  are listed too (they can be fixed there), unless one category was tapped. */
export function spendingItems() {
  if (st.view !== "items") return null;
  const { pay, month } = pick();
  return { items: ctx.txns().filter((t) => monthOf(t.date, pay) === month && (!st.who || t.spentBy === st.who) && (!st.cat || (t.cat === st.cat && inBuckets(t)))) };
}

export function renderSpending() {
  const host = $("ledgerSpending"); if (!host || !ctx.people().length) return;
  if (!isKnown("txns")) { host.innerHTML = `<section class="lhero"><h2 id="lspTitle">Spending</h2>${waitingHtml(readState("txns"), "Your spending")}</section>`; $("ledgerBreak").innerHTML = `<p class="note">Categories, shops and items show here once it's loaded.</p>`; return; }
  const p = pick(), total = sumOf(p.items), people = ctx.people(), name = people.find((x) => x.id === st.who)?.name;
  const prev = addMonths(p.month, -1), known = monthRange(prev, p.pay).from >= ctx.loadedFrom();
  const beforeItems = known ? inside(p.mine(prev), p.span.before) : [], before = sumOf(beforeItems), diff = total - before;
  const later = sumOf(ctx.txns().filter((t) => isSpend(t) && !inBuckets(t) && monthOf(t.date, p.pay) === p.month && (!st.who || t.spentBy === st.who)));
  const split = st.who ? [] : splitByPerson(p.items, people), pos = split.reduce((s, r) => s + Math.max(0, r.sen), 0);
  const range = `${shortDate(p.span.before[0])} – ${shortDate(p.span.before[1])}`;
  // The hero (what was spent, each of you); then the card with whose, which month and how it compares, and the breakdown.
  host.innerHTML = `
    <section class="lhero lart" data-art="spending" aria-labelledby="lspTitle">
      <h2 id="lspTitle">${ico("chart")} ${name ? `${esc(name)}'s spending` : "Household spending"} · ${esc(payLabel(p.month, p.pay))}</h2>
      <p class="lh-big">${rm(total)}</p>
      ${pos > 0 && split.length > 1 ? `<dl class="lh-stats">${split.map((r) => `<div><dt>${esc(r.name)}</dt><dd>${rm(r.sen)}</dd></div>`).join("")}</dl>` : ""}
    </section>`;
  const pickHtml = `<div class="lp-pick">
      ${people.length > 1 ? `<div class="g-switch" role="group" aria-label="Whose spending">${[["", "Household"], ...people.map((x) => [x.id, x.name])].map(([id, n]) => `<button type="button" data-spw="${esc(id)}" aria-pressed="${st.who === id}">${esc(n)}</button>`).join("")}</div>` : ""}
      <select id="lpMonth" aria-label="Which month">${p.months.map((m) => `<option value="${m}"${m === p.month ? " selected" : ""}>${m === p.now ? `This month · ` : ""}${esc(payLabel(m, p.pay))}${m.slice(0, 4) !== p.now.slice(0, 4) ? ` ${m.slice(0, 4)}` : ""}</option>`).join("")}</select>
    </div>
    <p class="lp-vs">${!known ? "The month before isn't on this phone." : !beforeItems.length ? `Nothing logged ${range} to compare with.`
      : `<b>${diff === 0 ? "The same" : `${rm(Math.abs(diff))} ${diff < 0 ? "less" : "more"}`}</b> ${diff === 0 ? "as" : "than"} ${p.span.done ? "the month before" : `the same ${p.span.days} ${p.span.days === 1 ? "day" : "days"} last month`} (${range}).`}</p>
    ${later ? `<p class="note">PayLater on a card, ${rm(later)}, is left out: it's a bill in your <a href="#ledger/plan">plan</a>.</p>` : ""}`;
  $("ledgerBreak").innerHTML = pickHtml + '<a class="lpall" href="#ledger/spend/collections">Spending collections · all months →</a>' + breakdown(p, total);
}

function breakdown({ items }, total) {
  const cats = byCat(items), shops = byShop(items);
  const head = `<div class="g-switch" role="group" aria-label="Show">${Object.entries(VIEWS).map(([k, n]) => `<button type="button" data-spv="${k}" aria-pressed="${st.view === k}">${n}</button>`).join("")}</div>`;
  if (st.view === "items") return `${head}${st.cat ? `<p class="lp-only"><span>Only <b>${esc(cat(st.cat).name)}</b></span><button type="button" class="mini" data-spc="">Show all</button></p>` : ""}`;
  if (!items.length) return `${head}<p class="note">Nothing logged here yet.</p>`;
  if (st.view === "cats") return `${head}<p class="note">${times(items.length)} in ${cats.length} ${cats.length === 1 ? "category" : "categories"}. Tap one to see them.</p>
    <div class="lp-rows">${cats.map((c) => row(`data-spc="${esc(c.cat)}"`, `<span class="lic" aria-hidden="true">${ico(cat(c.cat).icon)}</span>`, esc(cat(c.cat).name), c, total, catColour(c.cat))).join("")}</div>`;
  const docs = Object.fromEntries(ctx.shops().filter((x) => x.key).map((x) => [x.key, x])), shown = st.allShops ? shops : shops.slice(0, SHOPS);
  return `${head}<p class="note">${shops.length} ${shops.length === 1 ? "shop" : "shops"}. Tap one for its whole history.</p>
    <div class="lp-rows">${shown.map((s) => row(`data-spshop="${esc(s.key)}"`, "", shopHtml(docs[s.key], s.name), s, total, "var(--accent)")).join("")}</div>
    ${shops.length > SHOPS ? `<button type="button" class="mini" data-spall aria-expanded="${st.allShops}">${st.allShops ? "Show fewer" : `Show all ${shops.length} shops`}</button>` : ""}`;
}
function row(attr, icon, name, g, total, colour) {
  const pct = total > 0 ? Math.max(0, Math.round((g.sen / total) * 100)) : 0;
  return `<button type="button" class="lp-row" ${attr}>${icon}<span class="lp-main"><span class="lp-line"><b>${name}</b><b class="lamt${g.sen < 0 ? " cr" : ""}">${rm(Math.abs(g.sen))}${g.sen < 0 ? " CR" : ""}</b></span>
    <span class="lbarbg thin"><i style="width:${pct}%;--c:${colour}"></i></span><small>${pct || g.sen <= 0 ? pct : "under 1"}% · ${times(g.n)}</small></span><span class="lp-go" aria-hidden="true">›</span></button>`;
}

function click(b) {
  const d = b.dataset;
  if (d.spshop) { ctx.openStore(d.spshop); return; }
  let focus = "";
  if (d.spw != null) { st.who = d.spw; focus = `[data-spw="${d.spw}"]`; }
  else if (d.spv) { st.view = d.spv; st.cat = null; focus = `[data-spv="${d.spv}"]`; }
  else if (d.spc != null) { st.cat = d.spc || null; st.view = "items"; focus = '[data-spv="items"]'; }
  else if (d.spall != null) { st.allShops = !st.allShops; focus = "[data-spall]"; }
  else return;
  ctx.itemsChanged();
  ctx.refresh();
  document.querySelector(`#ledger ${focus}`)?.focus({ preventScroll: true }); // the redraw replaced the button tapped
}
