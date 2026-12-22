// Run with: npm test
// The fills below have the times, litres and amounts of a real December, with made-up station names
// (this repo is public: never real station names, statements or card numbers).
import { test } from "node:test";
import assert from "node:assert/strict";
import { isFuel, fillsOf, classify, tripsOf, monthFuel, bikeOf, history, storyOf, TRIP_GAP_DAYS } from "../public/logic/fuel.js";
import { parseSetel, setelTxn, setelFacts, factsToAdd, fuelOf } from "../public/logic/setel.js";
import { SETEL_CSV } from "./fixtures/setel-statement.mjs";

const HOME = "PETRONAS Taman Rumah", HIGHWAY = "PETRONAS Lebuhraya Pagi", NEAR = "PETRONAS Taman Jiran";
const NORTH = "PETRONAS Utara Jauh", SOUTH = "PETRONAS Arah Selatan";
let n = 0;
const fill = (date, time, place, litres, amountSen, extra = {}) => ({
  id: `t${n++}`, date, time, place, litres, amountSen, type: "purchase", cat: "fuel-petronas", merchant: "PETRONAS",
  raw: `FUEL - ${place}`, spentBy: "p1", source: "setel_import", ...extra,
});
const DEC = () => [
  fill("2026-11-25", "17:49", HOME, 2.8, 558),
  fill("2026-11-30", "07:26", HIGHWAY, 2.614, 520),
  fill("2026-12-03", "07:17", HOME, 2.565, 510),
  fill("2026-12-07", "07:13", HOME, 2.15, 428),
  fill("2026-12-09", "07:29", NEAR, 1.887, 375),
  fill("2026-12-10", "20:37", SOUTH, 14.418, 2869),
  fill("2026-12-14", "10:52", NORTH, 26.852, 5343),
  fill("2026-12-15", "07:16", HOME, 2.122, 423),
];
const run = (txns) => classify(fillsOf(txns, "p1"));

test("isFuel: fuel purchases only, never a Setel Wallet top-up, a refund or another category", () => {
  assert.equal(isFuel(fill("2026-12-01", "07:00", HOME, 2, 400)), true);
  assert.equal(isFuel({ ...fill("2026-12-01", "", "", null, 47975), raw: "SETEL TOP-UP", merchant: "Setel top-up" }), false);
  assert.equal(isFuel({ ...fill("2026-12-01", "", "", null, 5000), raw: "ECS* SETEL VENTURES" }), false);
  // The same statement line once the Setel import matched it to a pump fill is a fill.
  assert.equal(isFuel({ ...fill("2026-12-17", "", "", null, 50500), raw: "SETEL KUALA LUMPUR MY" }), false);
  assert.equal(isFuel({ ...fill("2026-12-14", "07:27", HOME, 26.8, 5343), raw: "SETEL KUALA LUMPUR MY" }), true);
  assert.equal(isFuel({ ...fill("2026-11-23", "07:27", HOME, 2.803, 558), raw: "ECS* SETEL VENTURES" }), true);
  assert.equal(isFuel({ ...fill("2026-11-23", "07:27", HOME, null, 558), raw: "ECS* SETEL VENTURES" }), true);
  assert.equal(isFuel({ ...fill("2026-12-01", "", "", null, 400), type: "refund" }), false);
  assert.equal(isFuel({ ...fill("2026-12-01", "", "", null, 400), cat: "groceries" }), false);
});

test("fillsOf: only that person's, oldest first; no spentBy counts for the card's owner", () => {
  const t = [fill("2026-12-03", "07:00", HOME, 2, 400), fill("2026-12-01", "07:00", HOME, 2, 400, { spentBy: "p2" }),
    { ...fill("2026-12-02", "07:00", HOME, 2, 400), spentBy: undefined, account: "c1" }];
  const f = fillsOf(t, "p1", [{ id: "c1", owner: "p1" }]);
  assert.deepEqual(f.map((x) => x.date), ["2026-12-02", "2026-12-03"]);
});

test("the December acceptance numbers: 6 fills, RM99.48, the bike RM17.36, one car trip RM82.12 (83%)", () => {
  const m = monthFuel(run(DEC()), "2026-12");
  assert.equal(m.fills.length, 6);
  assert.equal(m.sen, 9948);
  assert.equal(m.litres.toFixed(1), "50.0");
  assert.equal(m.tripSen, 8212);
  assert.equal(m.routineSen, 1736);
  assert.equal(Math.round(m.share * 100), 83);
  assert.equal(m.bike.n, 4);
  assert.equal(m.bike.sen, 1736);
  assert.equal(m.bike.litres.toFixed(1), "8.7");
  assert.equal(m.bike.avgSen, 434);
  assert.equal(m.trips.length, 1, "the two car fills four days apart are one trip");
  assert.equal(m.trips[0].sen, 8212);
  assert.equal(m.trips[0].litres.toFixed(1), "41.3");
  assert.equal(m.stations[0].place, HOME);
  assert.equal(m.stations[0].n, 3);
  assert.match(storyOf(m), /2 car fills on a possible trip came to 83%/);
});

test("vehicles: small fills are the motorcycle, the two big ones a car", () => {
  const c = run(DEC());
  assert.deepEqual(c.map((f) => f.veh), ["bike", "bike", "bike", "bike", "bike", "car", "car", "bike"]);
});

test("a new station at the usual commute time is routine, not a trip", () => {
  const c = run(DEC());
  const near = c.find((f) => f.place === NEAR);
  assert.equal(near.trip, false);
  assert.match(near.why.join(" "), /usual time/);
});

test("early on, with too little history, nothing is called a trip", () => {
  const c = run(DEC());
  assert.equal(c[1].trip, false);
  assert.match(c[1].why[0], /Too few fills/);
});

test("marking both car fills routine moves RM82.12 to routine and leaves the bike alone", () => {
  const t = DEC().map((x) => (x.litres > 10 ? { ...x, fuelTrip: false } : x));
  const m = monthFuel(run(t), "2026-12");
  assert.equal(m.routineSen, 9948);
  assert.equal(m.tripSen, 0);
  assert.equal(m.trips.length, 0);
  assert.equal(m.bike.sen, 1736);
  assert.equal(m.sen, 9948);
  // Restoring (null = the app's guess) brings the trip back.
  const back = monthFuel(run(t.map((x) => ({ ...x, fuelTrip: null }))), "2026-12");
  assert.equal(back.tripSen, 8212);
});

test("a correction to the vehicle sticks, and a bike trip out of town is still a trip", () => {
  const t = DEC();
  t.push(fill("2026-12-20", "15:40", "PETRONAS Pekan Jauh", 2.4, 478));
  const c = run(t);
  const away = c.at(-1);
  assert.equal(away.veh, "bike");
  assert.equal(away.trip, true, "new station at an unusual hour");
  const fixed = run(t.map((x) => (x.place === NORTH ? { ...x, fuelVeh: "other" } : x)));
  assert.equal(fixed.find((f) => f.place === NORTH).veh, "other");
  assert.equal(fixed.find((f) => f.place === NORTH).fixed, true);
});

test("after a move, the new stations become routine and old months keep their guesses", () => {
  const t = DEC();
  // From January: a new home station, same commute hour.
  ["2027-01-04", "2027-01-07", "2027-01-11", "2027-01-14", "2027-01-18"].forEach((d) => t.push(fill(d, "07:20", "PETRONAS Rumah Baru", 2.3, 460)));
  const c = run(t);
  assert.ok(c.filter((f) => f.place === "PETRONAS Rumah Baru").every((f) => !f.trip));
  assert.equal(monthFuel(c, "2026-12").tripSen, 8212);
});

test("repeated car use at a station becomes routine", () => {
  const t = DEC();
  ["2026-12-17", "2026-12-24", "2026-12-31"].forEach((d) => t.push(fill(d, "18:00", HOME, 20, 3980)));
  const c = run(t);
  const cars = c.filter((f) => f.date >= "2026-12-17");
  assert.equal(cars[0].trip, true, "the first car fill at home is still unusual");
  assert.equal(cars.at(-1).trip, false, "by the third it's routine car use");
});

test("unrelated trips stay apart; a trip can cross into the next month", () => {
  const t = DEC();
  t.push(fill("2026-12-30", "11:00", "PETRONAS Timur A", 25, 4975), fill("2027-01-02", "16:00", "PETRONAS Timur B", 24, 4776));
  const trips = tripsOf(run(t));
  assert.equal(trips.length, 2);
  assert.equal(trips[1].from, "2026-12-30");
  assert.equal(trips[1].to, "2027-01-02");
  const jan = monthFuel(run(t), "2027-01");
  assert.equal(jan.trips[0].inMonthSen, 4776, "each fill counts in its own month");
  assert.equal(jan.trips[0].sen, 9751, "the whole trip is shown too");
  assert.ok(TRIP_GAP_DAYS >= 3);
});

test("a typed fill with no station is counted but not sorted", () => {
  const t = [...DEC(), { ...fill("2026-12-12", "", "", null, 3000), source: undefined, place: undefined }];
  const m = monthFuel(run(t), "2026-12");
  assert.equal(m.unsureSen, 3000);
  assert.equal(m.sen, 12948);
  assert.equal(m.routineSen + m.tripSen + m.unsureSen, m.sen);
});

test("bike: days between fills count from the last fill before the month, usual hour when most share it", () => {
  const b = bikeOf(run(DEC()), "2026-12");
  assert.deepEqual(b.gaps, [3, 4, 2, 6]);
  assert.deepEqual(b.hour, { from: 7, n: 4 });
});

test("history: six months, empty months as zero, oldest first", () => {
  const h = history(run(DEC()), "2026-12");
  assert.deepEqual(h.map((x) => x.month), ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  assert.equal(h[0].n, 0);
  assert.equal(h[4].sen, 1078);
  assert.equal(h[5].tripSen, 8212);
});

test("quota: the latest BUDI95 balance in the month, only when one was imported", () => {
  const t = DEC();
  t[7].quotaL = 230.006;
  assert.deepEqual(monthFuel(run(t), "2026-12").quota, { litres: 230.006, date: "2026-12-15" });
  assert.equal(monthFuel(run(DEC()), "2026-12").quota, null);
});

// ---------- the Setel import keeps the facts ----------

test("fuelOf: both Setel layouts, and the quota", () => {
  assert.deepEqual(fuelOf("PRIMAX 95 (RM1.99/L) * 2.122 L (BUDI RON95 price)", "Eligible balance: 230.006 L"), { litres: 2.122, perLSen: 199, quotaL: 230.006 });
  assert.deepEqual(fuelOf("23.557 x PETRONAS Primax 95 with Pro-Drive (Subsidized V2)", ""), { litres: 23.557 });
  assert.deepEqual(fuelOf("", ""), {});
});

test("a Setel fuel row is saved as PETRONAS with the station as its place, time, litres and quota", () => {
  const rows = parseSetel(SETEL_CSV).rows;
  const t = setelTxn(rows[0], { id: "c1", statementDay: 20, cycleBasis: "posted" }, { spentBy: "p1", at: 1 });
  assert.equal(t.merchant, "PETRONAS");
  assert.equal(t.place, "PETRONAS Jalan Contoh");
  assert.equal(t.time, "07:16");
  assert.equal(t.litres, 2.122);
  assert.equal(t.quotaL, 230.006);
  assert.equal(t.raw, "FUEL - PETRONAS JALAN CONTOH", "the bank's words stay as they were");
  const shop = setelFacts(rows.find((x) => x.kind === "other"), { own: true });
  assert.deepEqual(shop, { time: "18:00", merchant: "Kedai Mesra", place: "PETRONAS Contoh" });
});

test("importing again fills in what an older item is missing, and keeps a typed item's own name", () => {
  const row = parseSetel(SETEL_CSV).rows[0];
  const old = { id: "x", source: "setel_import", setel: row.ref, merchant: "PETRONAS Jalan Contoh", amountSen: 423, date: row.date };
  assert.deepEqual(factsToAdd(row, old), { time: "07:16", merchant: "PETRONAS", place: "PETRONAS Jalan Contoh", litres: 2.122, quotaL: 230.006 });
  const typed = { id: "y", merchant: "Petrol", amountSen: 423 };
  const p = factsToAdd(row, typed);
  assert.equal(p.merchant, undefined);
  assert.equal(p.place, "PETRONAS Jalan Contoh");
  assert.equal(p.setel, row.ref);
  assert.deepEqual(factsToAdd(row, { ...old, ...factsToAdd(row, old) }), {}, "a second import changes nothing");
});
