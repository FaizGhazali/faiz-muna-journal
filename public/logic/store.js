// The store pop-up (decided 15 Dec 2026: one pop-up for a shop, the same from Stocky and Ledger): every shop
// the family uses, and for one shop what Stocky bought or priced there and what Ledger spent there.
// Pure: no Firebase, no DOM. Tests: tests/store.test.mjs.
//
// A shop is one Ledger shop (its statement name's shopKey, plus your name for it in ledgerShops) joined with the
// names Stocky typed for it: a Stocky name is the Ledger shop when it matches the shop's nick or statement name
// (ignoring case, spaces and punctuation, shopId()). A Stocky name that matches no Ledger shop is a shop of its
// own ("s:<shopId>"). Nothing is stored: it's all worked out when drawing.

import { shopId, ledgerShopOf, shopLabel } from "./shops.js";
import { shopKey, shopName, monthOf } from "./moneyplan.js";
import { priceBoard, perUnit, shown, saleOn, amount } from "./stocky.js";
import { isFuel, fillsOf, classify, tripsOf } from "./fuel.js";
import { addDays } from "../core/util.js";

export const SAVED_DAYS = 30; // "would have saved" looks at buys this many days back
export const SAVED_MIN = 0.5; // RM: less than this isn't worth saying
export const LIST_SHOWN = 20; // shops in the list before "Show more"

const spends = (txns) => txns.filter((t) => t.type !== "payment" && (t.merchant || t.raw) && Number.isInteger(t.amountSen));
const newest = (a, b) => (a && b ? (a > b ? a : b) : a || b || null);

// Every shop: [{ id, key (Ledger shopKey or null), doc (ledgerShops doc or null), label { main, remark, mainIsNick },
//   names (every name it goes by), fuel, monthSen, monthN (this pay month, Ledger), allSen, allN, last, buys (Stocky),
//   items (Stocky items bought or priced there) }]. `month` is the pay month, `pay` the payday.
export function stores({ txns = [], ledgerShops = [], buys = [], prices = [], month, pay = 1 }) {
  const out = new Map(), byName = new Map(); // byName: shopId of any name → store id
  const docs = new Map(ledgerShops.filter((s) => s.key).map((s) => [s.key, s]));
  for (const t of spends(txns)) {
    const key = shopKey(t);
    let s = out.get(key);
    if (!s) {
      s = { id: key, key, doc: docs.get(key) ?? null, stmt: shopName(t), names: new Set(), fuelN: 0, monthSen: 0, monthN: 0, allSen: 0, allN: 0, last: null, buys: 0, items: new Set() };
      out.set(key, s);
    }
    s.names.add(shopName(t));
    s.allSen += t.amountSen; s.allN++;
    if (monthOf(t.date, pay) === month) { s.monthSen += t.amountSen; s.monthN++; }
    if (isFuel(t)) s.fuelN++;
    s.last = newest(s.last, t.date);
  }
  for (const s of out.values()) {
    if (s.doc?.nick) s.names.add(s.doc.nick);
    for (const n of s.names) if (!byName.has(shopId(n))) byName.set(shopId(n), s.id);
  }
  // Stocky's names join the Ledger shop they mean (its nick or statement name), else make their own shop.
  const counts = new Map();
  for (const r of [...buys, ...prices]) if (shopId(r.shop)) counts.set(String(r.shop).trim(), (counts.get(String(r.shop).trim()) ?? 0) + 1);
  const spelled = [...counts].sort((a, b) => b[1] - a[1]).map(([n]) => n); // the most used spelling names a Stocky-only shop
  for (const n of spelled) {
    const k = shopId(n);
    if (byName.has(k)) { out.get(byName.get(k)).names.add(n); continue; }
    const doc = ledgerShopOf(n, ledgerShops);
    if (doc?.key && out.has(doc.key)) { out.get(doc.key).names.add(n); byName.set(k, doc.key); continue; }
    const id = `s:${k}`;
    out.set(id, { id, key: null, doc: null, stmt: n, names: new Set([n]), fuelN: 0, monthSen: 0, monthN: 0, allSen: 0, allN: 0, last: null, buys: 0, items: new Set() });
    byName.set(k, id);
  }
  for (const r of buys) { const s = out.get(byName.get(shopId(r.shop))); if (s) { s.buys++; if (r.item) s.items.add(r.item); s.last = newest(s.last, r.date); } }
  for (const r of prices) { const s = out.get(byName.get(shopId(r.shop))); if (s) { if (r.item) s.items.add(r.item); s.last = newest(s.last, r.date); } }
  return [...out.values()].map(({ fuelN, stmt, names, items, ...s }) => ({
    ...s, label: s.key ? shopLabel(s.doc, stmt) : { main: stmt, remark: "", mainIsNick: false },
    names: [...names], items: items.size, fuel: fuelN > 0 && fuelN * 2 >= s.allN,
  }));
}

// Which store a typed or statement name belongs to: name → store id (or the name itself when none).
export function storeOf(list) {
  const m = new Map();
  for (const s of list) for (const n of s.names) if (!m.has(shopId(n))) m.set(shopId(n), s.id);
  return (name) => m.get(shopId(name)) ?? shopId(name);
}

// The list's order: "spent" = this month's spending, then all time, then last visit; "recent" = last visit; "az".
export const SORTS = { spent: "Most spent", recent: "Last visit", az: "A–Z" };
export function sortStores(list, by = "spent") {
  const az = (a, b) => a.label.main.localeCompare(b.label.main);
  const recent = (a, b) => String(b.last ?? "").localeCompare(String(a.last ?? ""));
  const cmp = by === "az" ? az : by === "recent" ? (a, b) => recent(a, b) || az(a, b)
    : (a, b) => b.monthSen - a.monthSen || b.allSen - a.allSen || recent(a, b) || az(a, b);
  return [...list].sort(cmp);
}

// What Stocky has from this store, one row per item bought or priced there, most bought first:
// { id, name, unit, n (buys here), last, price (now here, per kg / L / each), paid (the last buy here: { price, qty }),
//   badge: "cheapest" | "cheaper" | "sale" | null, cheaper ({ shop, rm, pack } when another shop is cheaper now),
//   until (sale end) }. labelOf turns a typed shop into the name to show.
export function storeItems(store, { pantry = [], buys = [], prices = [], today, keyOf, labelOf = (s) => s }) {
  const here = new Set(store.names.map(shopId));
  const at = (r) => here.has(shopId(r.shop));
  const mine = [...buys.filter(at).map((r) => ({ ...r, buy: true })), ...prices.filter(at)]
    .sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  return pantry.filter((p) => mine.some((r) => r.item === p.id)).map((p) => {
    const rs = mine.filter((r) => r.item === p.id), bought = rs.filter((r) => r.buy);
    const board = priceBoard(p.id, buys, prices, today, keyOf), row = board.find((s) => keyOf(s.shop) === store.id), best = board[0];
    const latest = rs.find((r) => perUnit(r));
    const now = row?.now ?? (latest ? perUnit(latest) : null);
    let badge = null, cheaper = null;
    if (row?.onSale) badge = "sale";
    else if (row && best && keyOf(best.shop) !== store.id && best.now < row.now) {
      badge = "cheaper";
      const pack = Number(p.pack) > 0 ? Number(p.pack) : p.unit === "pcs" ? 1 : 1000;
      cheaper = { shop: labelOf(best.shop), rm: (row.now - best.now) * pack, pack: amount(pack, p.unit) };
    } else if (row && board.length > 1) badge = "cheapest";
    const paid = bought.find((r) => Number(r.price) > 0);
    return {
      id: p.id, name: p.name, unit: p.unit, n: bought.length, last: rs[0].date,
      price: now == null ? null : shown(now, p.unit), paid: paid ? { price: Number(paid.price), qty: paid.qty } : null,
      badge, cheaper, until: badge === "sale" ? row.until : null,
    };
  }).sort((a, b) => b.n - a.n || b.last.localeCompare(a.last) || a.name.localeCompare(b.name));
}

// Item filters on the store pop-up.
export const ITEM_FILTERS = { all: "Most bought", cheaper: "Cheaper elsewhere", sale: "On sale here" };
export const filterItems = (items, f) => (f === "cheaper" ? items.filter((i) => i.badge === "cheaper") : f === "sale" ? items.filter((i) => i.badge === "sale") : items);

// What buying here cost over buying at the cheapest shop, over the last SAVED_DAYS: RM, only items another shop has
// cheaper now, each buy's own price per unit against the cheapest now. { rm, items } or null when under SAVED_MIN.
export function savedElsewhere(store, items, { buys = [], prices = [], today, keyOf }) {
  const from = addDays(today, -SAVED_DAYS), here = new Set(store.names.map(shopId)), cheaper = new Set(items.filter((i) => i.badge === "cheaper").map((i) => i.id));
  let rm = 0;
  for (const b of buys) {
    if (!cheaper.has(b.item) || !here.has(shopId(b.shop)) || b.date < from || b.date > today) continue;
    const best = priceBoard(b.item, buys, prices, today, keyOf)[0], unit = perUnit(b);
    if (best && unit != null && unit > best.now) rm += (unit - best.now) * b.qty;
  }
  return rm >= SAVED_MIN ? { rm, items: cheaper.size } : null;
}

// ---------- fuel ----------
// A petrol station's fills in a pay month, for each person (fills are sorted per person, fuel.js):
// { n, sen, litres, vehicles: [{ pid, veh, n, sen, litres }], trips, stations: [{ place, n, sen }], quota: [{ pid, litres, date }] }.
export function storeFuel(txns, key, { pids = [], accounts = [], month, pay = 1 }) {
  const fills = [], quota = [];
  for (const pid of pids) {
    const mine = classify(fillsOf(txns, pid, accounts)).filter((f) => shopKey(f.t) === key);
    const inMonth = mine.filter((f) => monthOf(f.date, pay) === month).map((f) => ({ ...f, pid }));
    fills.push(...inMonth);
    const q = [...mine].reverse().find((f) => f.quotaL != null);
    if (q && inMonth.length) quota.push({ pid, litres: q.quotaL, date: q.date });
  }
  const group = (keyOf, make) => {
    const m = new Map();
    for (const f of fills) { const k = keyOf(f), g = m.get(k) ?? make(f); g.n++; g.sen += f.sen; g.litres += f.litres ?? 0; m.set(k, g); }
    return [...m.values()].sort((a, b) => b.n - a.n || b.sen - a.sen);
  };
  const trips = pids.reduce((n, pid) => n + tripsOf(fills.filter((f) => f.pid === pid)).length, 0);
  return {
    n: fills.length, sen: fills.reduce((s, f) => s + f.sen, 0), litres: fills.reduce((s, f) => s + (f.litres ?? 0), 0),
    vehicles: group((f) => `${f.pid}|${f.veh}`, (f) => ({ pid: f.pid, veh: f.veh, n: 0, sen: 0, litres: 0, trips: 0 }))
      .map((v) => ({ ...v, trips: fills.filter((f) => f.pid === v.pid && f.veh === v.veh && f.trip).length })),
    trips,
    stations: group((f) => f.place || "", (f) => ({ place: f.place || "", n: 0, sen: 0, litres: 0 })).filter((s) => s.place),
    quota,
  };
}

// What was bought at the station's shop (a Kedai Mesra buy keeps its own name, with the station as `place`):
// non-fuel spending whose place starts with one of the store's names. [{ name, n, sen, last, places }], most first.
export function stationBuys(txns, store, { month = null, pay = 1 } = {}) {
  const ids = store.names.map(shopId).filter(Boolean), m = new Map();
  for (const t of spends(txns)) {
    if (!t.place || isFuel(t) || shopKey(t) === store.key || (month && monthOf(t.date, pay) !== month)) continue;
    const p = shopId(t.place);
    if (!ids.some((k) => p.startsWith(k))) continue;
    const name = shopName(t), g = m.get(shopKey(t)) ?? { name, n: 0, sen: 0, last: t.date, places: new Set() };
    g.n++; g.sen += t.amountSen; g.last = newest(g.last, t.date); g.places.add(t.place); m.set(shopKey(t), g);
  }
  return [...m.values()].map((g) => ({ ...g, places: [...g.places] })).sort((a, b) => b.sen - a.sen);
}

// A Stocky-only shop's visits: its buys grouped by day, newest first: [{ date, n, rm (with a price), items: [ids] }].
export function stockyDays(store, buys = []) {
  const here = new Set(store.names.map(shopId)), m = new Map();
  for (const b of buys) {
    if (!here.has(shopId(b.shop))) continue;
    const g = m.get(b.date) ?? { date: b.date, n: 0, rm: 0, items: [] };
    g.n++; g.rm += Number(b.price) > 0 ? Number(b.price) : 0; if (b.item) g.items.push(b.item); m.set(b.date, g);
  }
  return [...m.values()].sort((a, b) => b.date.localeCompare(a.date));
}
