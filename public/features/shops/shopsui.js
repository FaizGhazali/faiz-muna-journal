// Shops: one pop-up (#shopSheet) for every shop the family uses, the same from Stocky and Ledger (decided 15 Dec 2026,
// from the store page mock-up). Two views in one sheet: the list of shops (search, Most spent / Last visit / A–Z) and one
// shop: what Stocky bought or priced there (cheapest here / cheaper elsewhere / on sale here), its money from Ledger
// and its visits; a petrol station swaps the items for its fuel (vehicles, stations, BUDI95) and links to Fuel.
// Opened by any [data-shops] button (Stocky's chips, Ledger's bar, the wheel's ⋯ menu, Show me how), and by
// openStore(id) (tapping a shop on a Ledger spending page). Data comes through hooks from app.js; nothing is stored here.
// Rules: logic/store.js (tested).
import { $, esc, today } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { amountsButton } from "../../core/privacy.js";
import { rm, shortDate } from "../../logic/ledger.js";
import { payOf, monthOf, monthName, payLabel } from "../../logic/moneyplan.js";
import { canEdit } from "../../core/owner.js";
import { collectionNames, shopTrack } from "../../logic/bucketspend.js";
import { findByName } from "../../logic/search.js";
import { unitLabel } from "../../logic/stocky.js";
import { VEHICLES } from "../../logic/fuel.js";
import { stores, storeOf, sortStores, SORTS, storeItems, ITEM_FILTERS, filterItems, savedElsewhere, storeFuel, stationBuys, stockyDays, LIST_SHOWN } from "../../logic/store.js";

const ITEMS_SHOWN = 8, VISITS_SHOWN = 12;
let h; // hooks: people, stocky(), ledger(), spending(), loadSpending(), editShop(key), openPrices(id), priceBook(name)
// What's on screen, in memory only: the view, the shop, the list's search / sort / length, the shop's item filter and
// how many items show, whose money; `loaded` once Ledger's older months have been fetched.
const v = { view: "list", id: null, q: "", sort: "spent", shown: LIST_SHOWN, filter: "all", items: ITEMS_SHOWN, who: "" };
let loaded = false, frameKey = "";

export function initShops(hooks) {
  h = hooks;
  const sheet = $("shopSheet");
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest?.("[data-shops]");
    if (b) { ev.preventDefault(); openShops(); }
  });
  sheet.addEventListener("click", (ev) => {
    if (ev.target === sheet) { close(); return; } // a tap on the dim area outside
    const b = ev.target.closest("button, a[data-sh]"); if (!b) return;
    const a = b.dataset.sh;
    if (a === "close") close();
    if (a === "list") { v.view = "list"; frameKey = ""; paint(); sheet.scrollTop = 0; }
    if (a === "open") openStore(b.dataset.id);
    if (a === "sort") { v.sort = b.dataset.k; v.shown = LIST_SHOWN; paintBody(); }
    if (a === "more") { v.shown += LIST_SHOWN; paintBody(); }
    if (a === "filter") { v.filter = b.dataset.k; v.items = ITEMS_SHOWN; paint(); }
    if (a === "moreitems") { v.items += ITEMS_SHOWN * 3; paint(); }
    if (a === "who") { v.visits = 3; v.who = b.dataset.k; paint(); }
    if (a === "item") h.openPrices(b.dataset.id);
    if (a === "collect") h.editCollections(b.dataset.id, refreshShops);
    if (a === "visits") { v.visits += VISITS_SHOWN; paint(); }
    if (a === "collections") close();
    if (a === "edit") h.editShop(b.dataset.key);
    if (a === "pricebook") { const n = b.dataset.name; close(); h.priceBook(n); }
    if (a === "fuel") close();
  });
  sheet.addEventListener("input", (ev) => { if (ev.target.id === "shQ") { v.q = ev.target.value; v.shown = LIST_SHOWN; paintBody(); } });
  addEventListener("hashchange", () => { if (sheet.open) close(); });
}

// The list of shops, from anywhere.
export function openShops() {
  v.view = "list"; frameKey = "";
  show();
  setTimeout(() => $("shQ")?.focus({ preventScroll: true }), 50);
}
// One shop by its id (a Ledger shop's key, or "s:<name>" for a Stocky-only one). "← All shops" goes to the list.
export function openStore(id) {
  v.view = "store"; v.visits = 3; v.id = id; v.filter = "all"; v.items = ITEMS_SHOWN;
  show();
  $("shopSheet").scrollTop = 0;
}
// Data changed (a buy, a price, new spending, an edit): repaint what's open.
export function refreshShops() { if ($("shopSheet")?.open) paint(); }

function show() {
  load();
  paint();
  const s = $("shopSheet"); if (!s.open) s.showModal();
}
function close() { const s = $("shopSheet"); if (s?.open) s.close(); }
// Every Ledger item once (the live list holds about a year), so a shop's whole history counts.
async function load() {
  if (loaded) return;
  try { await h.loadSpending(); loaded = true; } catch (_) { return; }
  refreshShops();
}

// ---------- data ----------
function data() {
  const st = h.stocky(), lg = h.ledger(), pay = payOf(lg.plan), t = today(), month = monthOf(t, pay);
  const txns = h.spending();
  const list = stores({ txns, ledgerShops: lg.shops, buys: st.buys, prices: st.prices, month, pay });
  return { st, lg, pay, t, month, txns, list, keyOf: storeOf(list) };
}
const nameOf = (pid) => h.people().find((p) => p.id === pid)?.name ?? "";
const kindIcon = (s) => ico(s.fuel ? "fuel" : s.items ? "cart" : "bag");
const label = (s) => `${esc(s.label.main)}${s.label.remark ? ` <span class="sh-aka">${ico(s.label.mainIsNick ? "receipt" : "tag")} ${esc(s.label.remark)}</span>` : ""}`;
const times = (n, one = "visit", many = "visits") => `${n} ${n === 1 ? one : many}`;
const money = (n) => `RM${n.toFixed(2)}`;

// ---------- drawing ----------
function paint() {
  const s = $("shopSheet"); if (!s || !h.people().length) return;
  if (v.view === "list") {
    // The frame (with the search box) is drawn once, so typing keeps its place; only the rows redraw.
    if (frameKey !== "list" || !$("shQ")) { frameKey = "list"; s.innerHTML = listFrame(); }
    paintBody();
    return;
  }
  frameKey = "store";
  const d = data(), store = d.list.find((x) => x.id === v.id);
  s.innerHTML = store ? storeHtml(store, d) : `<div class="gsin sh-in">${head("This shop", true)}<p class="note">${loaded ? "Nothing here any more." : "Opening…"}</p></div>`;
}
const head = (title, back) => `<div class="mhead sh-head">${back ? `<button type="button" class="mini" data-sh="list">← All shops</button>` : ""}
  ${amountsButton({ cls: "am-icon" })}<button type="button" class="mini sh-x" data-sh="close" aria-label="Close">✕</button></div>${title ? `<h3 id="shopSheetTitle" class="sh-title">${title}</h3>` : ""}`;

function listFrame() {
  return `<div class="gsin sh-in">
    ${head("", false)}
    <h3 id="shopSheetTitle" class="sh-title">Shops</h3>
    <p class="note">Every shop you've bought at, in Stocky or Ledger. Tap one to see what you buy there.</p>
    <input type="search" id="shQ" placeholder="Find a shop" aria-label="Find a shop" autocomplete="off" value="${esc(v.q)}">
    <div class="chips" role="group" aria-label="Order">${Object.entries(SORTS).map(([k, n]) => `<button type="button" class="chip" data-sh="sort" data-k="${k}" aria-pressed="${k === v.sort}">${n}</button>`).join("")}</div>
    <div id="shBody"></div>
  </div>`;
}
function paintBody() {
  const el = $("shBody"); if (!el) return;
  $("shopSheet").querySelectorAll('[data-sh="sort"]').forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === v.sort)));
  const d = data();
  if (!d.list.length) { el.innerHTML = `<p class="note">No shops yet. Buy something in Stocky or add spending in Ledger, and its shop shows here.</p>`; return; }
  const { hits, close: near } = findByName(sortStores(d.list, v.sort), v.q, (s) => s.names.join(" "));
  if (!hits.length) {
    el.innerHTML = `<p class="note">No shop called “${esc(v.q)}”.</p>${near.length ? `<p class="note">Did you mean:</p><div class="chips">${near.slice(0, 6).map((s) => `<button type="button" class="chip" data-sh="open" data-id="${esc(s.id)}">${esc(s.label.main)}</button>`).join("")}</div>` : ""}`;
    return;
  }
  const shown = hits.slice(0, v.shown);
  el.innerHTML = `<div class="sh-list">${shown.map((s) => `<button type="button" class="sh-row" data-sh="open" data-id="${esc(s.id)}">
      <span class="sh-ic${s.fuel ? " fuel" : s.items ? "" : " lg"}" aria-hidden="true">${kindIcon(s)}</span>
      <span class="sh-main"><b>${label(s)}</b><small>${esc(rowLine(s))}</small></span>
      <span class="sh-amt">${s.monthSen ? `<b>${rm(s.monthSen, { whole: true })}</b><small>this month</small>` : s.last ? `<small>last ${esc(shortDate(s.last))}</small>` : ""}</span>
    </button>`).join("")}</div>
    ${hits.length > shown.length ? `<button type="button" class="mini sh-more" data-sh="more">Show ${Math.min(LIST_SHOWN, hits.length - shown.length)} more of ${hits.length - shown.length}</button>` : ""}`;
}
function rowLine(s) {
  const bits = [];
  if (s.fuel) bits.push(`Fuel · ${times(s.allN, "fill", "fills")}`);
  else if (s.items) bits.push(times(s.items, "item", "items"));
  if (!s.key) bits.push("Stocky only");
  else if (!s.items && !s.fuel) bits.push(times(s.allN));
  if (s.monthSen && s.last) bits.push(`last ${shortDate(s.last)}`);
  return bits.join(" · ");
}

function storeHtml(s, d) {
  const track = s.key ? shopTrack(d.txns, d.lg.plan, s.key, { person: v.who || null, month: d.month }) : null;
  const month = track?.recent.at(-1);
  const fuel = s.fuel ? storeFuel(d.txns, s.key, { pids: v.who ? [v.who] : h.people().map((p) => p.id), accounts: d.lg.accounts, month: d.month, pay: d.pay }) : null;
  const items = s.fuel ? [] : storeItems(s, { pantry: d.st.pantry, buys: d.st.buys, prices: d.st.prices, today: d.t, keyOf: d.keyOf, labelOf: (n) => d.list.find((x) => x.id === d.keyOf(n))?.label.main ?? n });
  const saved = items.length ? savedElsewhere(s, items, { buys: d.st.buys, prices: d.st.prices, today: d.t, keyOf: d.keyOf }) : null;
  const tiles = fuel
    ? [["This month", rm(fuel.sen, { whole: true })], ["Litres", `${fuel.litres.toFixed(1)} L`], ["Fills", fuel.n]]
    : track ? [["This month", rm(month?.sen ?? 0, { whole: true })], ["Usual visit", rm(track.perVisitSen, { whole: true })], ["Visits", track.n]]
    : [["Items", items.length], ["Buys", s.buys], ["Last", s.last ? shortDate(s.last) : "–"]];
  const sub = s.fuel ? "Fuel · from your Ledger and Setel imports" : s.key ? (s.items ? "" : "Ledger only: no Stocky items yet") : "Stocky only: not in Ledger";
  return `<div class="gsin sh-in">
    ${head("", true)}
    <div class="sh-top"><h3 id="shopSheetTitle" class="sh-title">${esc(s.label.main)}</h3>
      ${s.key ? `<button type="button" class="mini" data-sh="edit" data-key="${esc(s.key)}">✎ Edit</button>` : ""}</div>
    ${s.label.remark ? `<p class="note">${s.label.mainIsNick ? "On statements as" : "You call it"} <span class="sh-aka">${esc(s.label.remark)}</span></p>` : ""}
    ${sub ? `<p class="note">${esc(sub)}</p>` : ""}
    ${s.key && h.people().length > 1 ? `<div class="chips" role="group" aria-label="Whose spending">${[["", "Both"], ...h.people().map((p) => [p.id, p.name])].map(([k, n]) => `<button type="button" class="chip" data-sh="who" data-k="${esc(k)}" aria-pressed="${k === v.who}">${esc(n)}</button>`).join("")}</div>` : ""}
    <div class="sh-tiles">${tiles.map(([k, n]) => `<div class="sh-tile"><small>${k}</small><b>${esc(String(n))}</b></div>`).join("")}</div>
    ${track?.items.length ? visitsHtml(s, track, d) : ""}
    ${saved ? `<p class="sh-tip"><b>${saved.items === 1 ? "1 thing is" : `${saved.items} things are`} cheaper elsewhere.</b> Buying ${saved.items === 1 ? "it" : "them"} at the cheapest shop would have saved about ${money(saved.rm)} in the last 30 days.</p>` : ""}
    ${fuel ? fuelHtml(s, fuel, d) : itemsHtml(s, items)}
    ${track ? moneyHtml(s, track, d) : ""}
    ${!track?.items.length ? visitsHtml(s, track, d) : ""}
  </div>`;
}

function itemsHtml(s, items) {
  if (!items.length) return s.key ? `<p class="note">No Stocky buys here yet. If you shop here, use this shop's name when you add a buy in Stocky${s.label.remark || s.doc?.nick ? "" : ", or give it the name you use in Stocky with ✎ Edit"}, and its items show here.</p>` : "";
  const shown = filterItems(items, v.filter), list = shown.slice(0, v.items);
  const badge = (i) => i.badge === "cheapest" ? `<i class="sh-good">Cheapest here</i>`
    : i.badge === "sale" ? `<i class="sh-good">On sale here${i.until ? ` till ${esc(shortDate(i.until))}` : ""}</i>`
    : i.badge === "cheaper" ? `<i class="sh-warn">${money(i.cheaper.rm)} less at ${esc(i.cheaper.shop)} for ${esc(i.cheaper.pack)}</i>` : "";
  return `<h4 class="sh-h">Items you get here <span class="note">${items.length}</span></h4>
    ${items.some((i) => i.badge === "cheaper" || i.badge === "sale") ? `<div class="chips" role="group" aria-label="Show">${Object.entries(ITEM_FILTERS).map(([k, n]) => `<button type="button" class="chip" data-sh="filter" data-k="${k}" aria-pressed="${k === v.filter}">${n}</button>`).join("")}</div>` : ""}
    ${list.length ? `<div class="sh-list">${list.map((i) => `<button type="button" class="sh-item" data-sh="item" data-id="${esc(i.id)}">
      <span class="sh-main"><b>${esc(i.name)}</b><small>${i.n ? `Bought ${i.n}×` : "Price seen"} · last ${esc(shortDate(i.last))}</small>${badge(i)}</span>
      <span class="sh-amt">${i.paid ? `<b>${money(i.paid.price)}</b>` : ""}${i.price != null ? `<small>${money(i.price)} ${unitLabel(i.unit)}</small>` : ""}</span>
    </button>`).join("")}</div>` : `<p class="note">Nothing ${v.filter === "sale" ? "on sale here now" : "cheaper elsewhere"}.</p>`}
    ${shown.length > list.length ? `<button type="button" class="mini sh-more" data-sh="moreitems">Show ${shown.length - list.length} more</button>` : ""}
    <p class="note">Tap an item for every shop's price and its history.</p>
    <div class="actions"><button type="button" data-sh="pricebook" data-name="${esc(s.names.find((n) => n === s.label.main) ?? s.names.at(-1))}">${ico("tag")} This shop in the Price book</button></div>`;
}

function fuelHtml(s, f, d) {
  const both = !v.who && h.people().length > 1;
  const stops = stationBuys(d.txns, s, { month: d.month, pay: d.pay });
  if (!f.n) return `<p class="note">No fills here this month.</p><a class="btn" href="#ledger/fuel" data-sh="fuel">${ico("fuel")} Open Fuel</a>`;
  return `<h4 class="sh-h">Fuel this month</h4>
    <div class="sh-list">${f.vehicles.map((x) => `<div class="sh-item">
      <span class="sh-ic fuel" aria-hidden="true">${ico("fuel")}</span>
      <span class="sh-main"><b>${esc(VEHICLES[x.veh])}${both ? ` · ${esc(nameOf(x.pid))}` : ""}</b><small>${times(x.n, "fill", "fills")}${x.litres ? ` · ${x.litres.toFixed(1)} L` : ""}${x.trips ? ` · ${times(x.trips, "trip fill", "trip fills")}` : ""}</small></span>
      <span class="sh-amt"><b>${rm(x.sen, { whole: true })}</b><small>${rm(Math.round(x.sen / x.n))} a fill</small></span>
    </div>`).join("")}</div>
    <a class="btn sh-fuel" href="#ledger/fuel" data-sh="fuel">${ico("fuel")} Routine vs trips, in Fuel →</a>
    ${f.quota.map((q) => `<p class="sh-tip">BUDI95 left after ${both ? `${esc(nameOf(q.pid))}'s` : "your"} last fill: <b>${q.litres} L</b> <span class="note">(${esc(shortDate(q.date))})</span></p>`).join("")}
    ${f.stations.length ? `<h4 class="sh-h">Stations</h4>
    <div class="sh-list">${f.stations.map((x) => `<div class="sh-item"><span class="sh-main"><b>${esc(x.place)}</b><small>${times(x.n, "fill", "fills")}</small></span><span class="sh-amt"><b>${rm(x.sen, { whole: true })}</b></span></div>`).join("")}</div>` : ""}
    ${stops.length ? `<h4 class="sh-h">Bought at the station</h4>
    <div class="sh-list">${stops.map((x) => `<div class="sh-item"><span class="sh-main"><b>${esc(x.name)}</b><small>${times(x.n, "time", "times")} · ${esc(x.places.join(", "))}</small></span><span class="sh-amt"><b>${rm(x.sen)}</b></span></div>`).join("")}</div>
    <p class="note">A station shop keeps its own name; it shows here because it was at a ${esc(s.label.main)}.</p>` : ""}`;
}

function moneyHtml(s, t, d) {
  if (!t.n) return `<h4 class="sh-h">Money</h4><p class="note">No spending here${v.who ? ` by ${esc(nameOf(v.who))}` : ""} in Ledger yet.</p>`;
  const recent = t.recent.slice(-6), big = Math.max(...recent.map((m) => m.sen), 1), now = recent.at(-1), diff = now.sen - t.perMonthSen;
  const mName = (m) => (d.pay > 1 ? payLabel(m, d.pay) : monthName(m));
  return `<h4 class="sh-h">Money at ${esc(s.label.main)}</h4>
    <div class="sh-bars" role="img" aria-label="${recent.map((m) => `${mName(m.month)} ${rm(m.sen, { whole: true })}`).join(", ")}">${recent.map((m) => `<span class="sh-bar${m === now ? " now" : ""}"><i style="height:${m.sen > 0 ? Math.max(4, Math.round((m.sen / big) * 100)) : 0}%"></i><small>${esc(monthName(m.month, { short: true }))}</small></span>`).join("")}</div>
    <p class="note">${rm(t.sen, { whole: true })} in ${times(t.n)} since ${esc(shortDate(t.first))} ${esc(t.first.slice(0, 4))}, about ${rm(t.perMonthSen, { whole: true })} a month.${t.months.length > 1 ? ` This month so far: ${rm(now.sen, { whole: true })}, ${diff === 0 ? "the same as" : `${rm(Math.abs(diff), { whole: true })} ${diff > 0 ? "more than" : "less than"}`} a usual month.` : ""}${loaded ? "" : " Loading older months…"}</p>`;
}

function visitsHtml(s, t, d) {
  const names = Object.fromEntries(h.people().map((p) => [p.id, p.name]));
  if (t?.items.length) return `<section class="sh-payments">
    <div class="sh-top"><b>Visits · ${t.items.length}</b><a href="#ledger/spend/collections" data-sh="collections">View collections →</a></div>
    ${t.items.slice(0, v.visits).map(x => {
      const labels = collectionNames(x.collections);
      return `<div class="sh-payment">
        <div><span>${esc(shortDate(x.date))} ${esc(x.date.slice(0, 4))}${names[x.spentBy] ? ` · ${esc(names[x.spentBy])}` : ""}${x.place && x.place !== s.label.main ? ` · ${esc(x.place)}` : ""}${x.litres ? ` · ${x.litres.toFixed(1)} L` : ""}</span><b>${rm(x.amountSen)}</b></div>
        ${labels.length ? `<small>${esc(labels.join(" · "))}</small>` : ""}
        ${!x.spentBy || canEdit(x.spentBy) ? `<button type="button" class="mini" data-sh="collect" data-id="${esc(x.id)}">${labels.length ? "Edit collections" : "+ Add to collections"}</button>` : ""}
      </div>`;
    }).join("")}
    ${t.items.length > v.visits ? `<button type="button" class="mini" data-sh="visits">More visits (${t.items.length - v.visits} left)</button>` : ""}
  </section>`;
  const days = stockyDays(s, d.st.buys);
  if (!days.length) return "";
  const item = Object.fromEntries(d.st.pantry.map((p) => [p.id, p.name]));
  return `<details class="sh-fold"><summary><b>Every visit</b><small>${days.length}</small></summary>
    <div class="sh-visits">${days.slice(0, VISITS_SHOWN * 4).map((x) => `<div><span>${esc(shortDate(x.date))} · ${esc(x.items.map((i) => item[i]).filter(Boolean).join(", ") || times(x.n, "item", "items"))}</span><b>${x.rm ? money(x.rm) : ""}</b></div>`).join("")}</div></details>`;
}
