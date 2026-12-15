// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { stores, storeOf, sortStores, storeItems, filterItems, savedElsewhere, storeFuel, stationBuys, stockyDays } from "../public/logic/store.js";

const T = "2026-12-15", MONTH = "2026-12", PAY = 1;
const txn = (id, merchant, date, sen, extra = {}) => ({ id, merchant, raw: merchant, date, amountSen: sen, type: "purchase", cat: "groceries", spentBy: "p1", ...extra });
const txns = [
  txn("t1", "LOTUSS SETIA ALAM", "2026-12-07", 7140),
  txn("t2", "LOTUSS SETIA ALAM", "2026-11-20", 6200),
  txn("t3", "ECONSAVE", "2026-12-10", 4300),
  txn("t4", "SHOPEE", "2026-12-02", 5800, { cat: "shopping" }),
  txn("p", "CARD PAYMENT", "2026-12-05", -50000, { type: "payment" }),
  txn("f1", "PETRONAS", "2026-12-03", 418, { cat: "fuel-petronas", place: "PETRONAS Setia Alam", time: "07:10", litres: 2.1 }),
  txn("f2", "PETRONAS", "2026-12-06", 410, { cat: "fuel-petronas", place: "PETRONAS Setia Alam", time: "07:05", litres: 2.06 }),
  txn("f3", "PETRONAS", "2026-12-12", 5200, { cat: "fuel-petronas", place: "PETRONAS Tapah", time: "15:40", litres: 26.1, quotaL: 208 }),
  txn("k1", "Kedai Mesra", "2026-12-06", 980, { cat: "dining", place: "PETRONAS Setia Alam" }),
];
const ledgerShops = [{ id: "d1", key: "LOTUSS SETIA ALAM", name: "LOTUSS SETIA ALAM", nick: "Lotus's", first: "nick" }];
const pantry = [
  { id: "bawang", name: "Bawang merah", unit: "g", pack: 1000 },
  { id: "ayam", name: "Ayam", unit: "g", pack: 1500 },
  { id: "kicap", name: "Kicap", unit: "ml", pack: 500 },
  { id: "milo", name: "Milo", unit: "g", pack: 1000 },
];
const buys = [
  { id: "b1", item: "bawang", date: "2026-12-07", qty: 1000, price: 6.9, shop: "Lotus's" },
  { id: "b2", item: "bawang", date: "2026-11-20", qty: 1000, price: 6.9, shop: "lotus's" },
  { id: "b3", item: "ayam", date: "2026-12-07", qty: 1500, price: 13.8, shop: "Lotus's" },
  { id: "b4", item: "kicap", date: "2026-12-10", qty: 500, price: 4.2, shop: "Econsave" },
  { id: "b5", item: "milo", date: "2026-12-14", qty: 1000, price: 21, shop: "Pasar" },
];
const prices = [
  { id: "x1", item: "ayam", date: "2026-12-12", qty: 1000, price: 8.4, shop: "Pasar" },
  { id: "x2", item: "bawang", date: "2026-12-12", qty: 1000, price: 7.5, shop: "Pasar" },
  { id: "x3", item: "milo", date: "2026-12-12", qty: 1000, price: 19, shop: "Lotus's", sale: true, until: "2026-12-20" },
];
const list = stores({ txns, ledgerShops, buys, prices, month: MONTH, pay: PAY });
const byId = (id) => list.find((s) => s.id === id);

test("a Ledger shop and its Stocky name are one store", () => {
  const lotus = byId("LOTUSS SETIA ALAM");
  assert.equal(lotus.label.main, "Lotus's");
  assert.equal(lotus.label.remark, "LOTUSS SETIA ALAM");
  assert.equal(lotus.monthSen, 7140);
  assert.equal(lotus.allSen, 13340);
  assert.equal(lotus.allN, 2);
  assert.equal(lotus.buys, 3);
  assert.equal(lotus.items, 3); // bawang, ayam, and the milo priced there
  assert.ok(lotus.names.includes("lotus's") || lotus.names.includes("Lotus's"));
});

test("a typed name that's spelled like the statement joins it, card payments aren't shops", () => {
  const eco = byId("ECONSAVE");
  assert.equal(eco.buys, 1);
  assert.equal(eco.items, 1);
  assert.ok(!list.some((s) => s.label.main === "Econsave" && s.id !== "ECONSAVE"));
  assert.ok(!list.some((s) => s.id === "CARD PAYMENT"));
});

test("a Stocky-only shop is its own store, a Ledger-only one has no items", () => {
  const pasar = byId("s:pasar");
  assert.equal(pasar.key, null);
  assert.equal(pasar.label.main, "Pasar");
  assert.equal(pasar.items, 3);
  assert.equal(pasar.last, "2026-12-14");
  assert.equal(byId("SHOPEE").items, 0);
});

test("a petrol station is marked fuel", () => {
  assert.ok(byId("PETRONAS").fuel);
  assert.ok(!byId("LOTUSS SETIA ALAM").fuel);
});

test("sorting", () => {
  assert.equal(sortStores(list, "spent")[0].id, "LOTUSS SETIA ALAM");
  assert.equal(sortStores(list, "recent")[0].id, "s:pasar");
  assert.equal(sortStores(list, "az")[0].label.main, "ECONSAVE");
});

test("storeOf maps any name to its store", () => {
  const of = storeOf(list);
  assert.equal(of("LOTUS'S"), "LOTUSS SETIA ALAM");
  assert.equal(of("lotuss setia alam"), "LOTUSS SETIA ALAM");
  assert.equal(of("Pasar"), "s:pasar");
});

test("items at a store: cheapest here, cheaper elsewhere, on sale here", () => {
  const keyOf = storeOf(list), lotus = byId("LOTUSS SETIA ALAM");
  const items = storeItems(lotus, { pantry, buys, prices, today: T, keyOf, labelOf: (s) => (keyOf(s) === "s:pasar" ? "Pasar" : s) });
  assert.deepEqual(items.map((i) => i.id), ["bawang", "ayam", "milo"]);
  const [bawang, ayam, milo] = items;
  assert.equal(bawang.badge, "cheapest");
  assert.equal(bawang.n, 2);
  assert.equal(bawang.price, 6.9);
  assert.equal(ayam.badge, "cheaper");
  assert.equal(ayam.cheaper.shop, "Pasar");
  assert.ok(Math.abs(ayam.cheaper.rm - 1.2) < 1e-9); // (9.20 - 8.40) a kg × 1.5 kg
  assert.equal(ayam.cheaper.pack, "1.5 kg");
  assert.equal(ayam.paid.price, 13.8);
  assert.equal(milo.badge, "sale");
  assert.equal(milo.until, "2026-12-20");
  assert.equal(milo.n, 0);
  assert.deepEqual(filterItems(items, "cheaper").map((i) => i.id), ["ayam"]);
  assert.deepEqual(filterItems(items, "sale").map((i) => i.id), ["milo"]);
  const saved = savedElsewhere(lotus, items, { buys, prices, today: T, keyOf });
  assert.ok(Math.abs(saved.rm - 1.2) < 1e-9);
  assert.equal(saved.items, 1);
});

test("nothing to save is not said", () => {
  const keyOf = storeOf(list), eco = byId("ECONSAVE");
  assert.equal(savedElsewhere(eco, storeItems(eco, { pantry, buys, prices, today: T, keyOf }), { buys, prices, today: T, keyOf }), null);
});

test("a station's fuel: vehicles, trips, stations, quota", () => {
  const f = storeFuel(txns, "PETRONAS", { pids: ["p1", "p2"], month: MONTH, pay: PAY });
  assert.equal(f.n, 3);
  assert.equal(f.sen, 6028);
  assert.equal(f.stations[0].place, "PETRONAS Setia Alam");
  assert.equal(f.stations[0].n, 2);
  assert.deepEqual(f.quota, [{ pid: "p1", litres: 208, date: "2026-12-12" }]);
  const car = f.vehicles.find((v) => v.veh === "car");
  assert.equal(car.n, 1);
  assert.equal(f.vehicles.find((v) => v.veh === "bike").n, 2);
});

test("shop buys at the station show under it", () => {
  const got = stationBuys(txns, byId("PETRONAS"));
  assert.equal(got.length, 1);
  assert.equal(got[0].name, "Kedai Mesra");
  assert.equal(got[0].sen, 980);
  assert.deepEqual(stationBuys(txns, byId("LOTUSS SETIA ALAM")), []);
});

test("a Stocky-only shop's visits are its buy days", () => {
  const d = stockyDays(byId("s:pasar"), buys);
  assert.deepEqual(d.map((x) => [x.date, x.n, x.rm]), [["2026-12-14", 1, 21]]);
});
