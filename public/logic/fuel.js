// Fuel: sorting each fuel fill into a vehicle (bike / car / other) and routine / trip, grouping trips, and the
// month's totals for Ledger → Fuel (features/ledger/fuel.js). Pure: no DOM, no Firestore.
// Tests: tests/fuel.test.mjs. Decided 15 Dec 2026 (discussed and mocked up first):
//   - A fill is a Ledger spending item in a fuel category; Setel imports add `place` (the station), `time`
//     and `litres` (logic/setel.js). Faiz always pays by card, so every fill is already spending.
//   - Vehicle and routine / trip are separate questions. Small fills are a motorcycle filled to full, big
//     ones a car, learned from the person's own recent fills, not from a tank size.
//   - "Routine" is worked out from the fills in the WINDOW_DAYS before each fill, never from fixed home /
//     work labels, so after a job or house move the new stations become routine by themselves and old
//     months keep the guesses they had then.
//   - A trip is what breaks that routine: a car-sized fill, or a station not used lately at an unusual hour.
//     Weekends and holidays aren't used: the real trip it was tested on was on a Monday.
//   - Nothing here is stored. The only stored input is a correction: `fuelVeh` (bike | car | other) and
//     `fuelTrip` (true | false) on the item; null or missing = the app's guess.
import { dayNum, addDays } from "../core/util.js";

// Routine looks back this many days before each fill (about 8 weeks).
// The Fuel page and the Analytics page that links to it (shared with the feature catalogue, logic/discovery.js).
export const FUEL_PAGE = "#ledger/fuel";
export const ANALYTICS_PAGE = "#ledger/analytics";
export const WINDOW_DAYS = 56;
// Fewer fills than this in the window: too little history to call anything a trip.
export const SPARSE_FILLS = 3;
// Within this many hours of the vehicle's usual fill time counts as "your usual time".
export const HOUR_SLACK = 1.5;
// A fill bigger than this is never the small vehicle (a motorcycle tank).
export const SMALL_CEIL_L = 8;
// A small fill up to this many times the usual small fill (plus 1 L) is still the small vehicle.
export const SMALL_SPREAD = 1.8;
// Trip fills this many days apart or closer belong to one trip.
export const TRIP_GAP_DAYS = 4;
// Car fills in the window before a car fill at a station it has used lately counts as routine car use.
export const CAR_ROUTINE = 2;
// Months shown in the history.
export const HISTORY_MONTHS = 6;

export const VEHICLES = { bike: "Motorcycle", car: "Car", other: "Other vehicle", unknown: "Not sure" };

const FUEL_CATS = ["fuel-petronas", "fuel-other"];
// A Setel Wallet top-up is spending on the card but not a fill. On the CIMB statement a pump payment through
// Setel CardTerus is "ECS* SETEL…" too, so such a line is a top-up only while it has no fill facts: once the
// Setel import has matched it to a fill (litres or station), it's a fill (decided 15 Dec 2026: November's
// fills, imported from the statement first, were all hidden as top-ups). From December 2026 the statement writes
// plain "SETEL KUALA LUMPUR MY" for the same payments.
const hasFill = (t) => t.litres > 0 || !!t.place;
const isTopup = (t) => /^setel top-?up$/i.test(String(t.raw ?? "")) || t.merchant === "Setel top-up"
  || (/^(ecs\*?\s*setel|setel\s+kuala)/i.test(String(t.raw ?? "")) && !hasFill(t));

// Is this Ledger item a fuel fill?
export const isFuel = (t) => t.type === "purchase" && t.amountSen > 0 && FUEL_CATS.includes(t.cat) && !isTopup(t);

const hourOf = (time) => { const m = String(time ?? "").match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] + +m[2] / 60 : null; };
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const clock = (h) => { const hh = Math.floor(h), ap = hh < 12 ? "am" : "pm", d = hh % 12 || 12; return `${d} ${ap}`; };

// The person's fuel fills, oldest first. accounts: for items with no spentBy (they count for the card's owner).
// -> [{ id, date, time, place, litres, sen, quotaL, setVeh, setTrip, t }]
export function fillsOf(txns, pid, accounts = []) {
  const owner = Object.fromEntries(accounts.map((a) => [a.id, a.owner]));
  return txns.filter((t) => isFuel(t) && (t.spentBy ?? owner[t.account]) === pid)
    .map((t) => ({
      id: t.id, date: t.date, time: t.time ?? "", place: t.place ?? "", litres: t.litres > 0 ? t.litres : null,
      sen: t.amountSen, quotaL: t.quotaL ?? null, setVeh: t.fuelVeh ?? null, setTrip: t.fuelTrip ?? null, t,
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || String(a.id).localeCompare(String(b.id)));
}

// Every fill's vehicle and routine / trip, with the reasons in plain words.
// fills: from fillsOf(), oldest first. -> the same fills plus
//   veh: bike | car | other | unknown, vehAuto (the app's guess), trip: true | false, tripAuto,
//   sure: false when the fill has no station (typed by hand): it's counted, but not sorted (trip false),
//   why: [reason], fixed: true when the person corrected either part.
export function classify(fills) {
  const out = [];
  for (const f of fills) {
    const from = addDays(f.date, -WINDOW_DAYS);
    const prev = out.filter((p) => p.date >= from && p.date <= f.date);
    const mine = prev.filter((p) => p.veh !== "other");
    // Vehicle: litres against the person's usual small fill.
    const smalls = mine.filter((p) => p.litres != null && p.litres <= SMALL_CEIL_L && p.veh !== "car").map((p) => p.litres);
    const usualL = median(smalls);
    let vehAuto = "unknown";
    if (f.litres != null) {
      const small = f.litres <= SMALL_CEIL_L && (usualL == null || f.litres <= usualL * SMALL_SPREAD + 1);
      vehAuto = small ? "bike" : "car";
    }
    const veh = f.setVeh ?? vehAuto;
    // Routine or trip.
    const sure = !!f.place;
    const why = [];
    let tripAuto = false;
    const here = prev.filter((p) => p.place && p.place === f.place).length;
    const same = mine.filter((p) => p.veh === veh);
    const hours = same.map((p) => hourOf(p.time)).filter((h) => h != null);
    const usualH = hours.length >= 2 ? median(hours) : null;
    const h = hourOf(f.time);
    const atUsual = usualH != null && h != null && Math.abs(h - usualH) <= HOUR_SLACK;
    if (!sure) why.push("No station on this one (typed by hand), so it isn't sorted.");
    else if (prev.length < SPARSE_FILLS) why.push("Too few fills before it to tell a trip apart yet.");
    else if (veh === "car") {
      const carsHere = same.filter((p) => p.place === f.place).length;
      if (same.length >= CAR_ROUTINE && carsHere) why.push(`You fill the car here often (${carsHere}× in 8 weeks).`);
      else { tripAuto = true; why.push(f.litres != null ? `A car-sized fill (${f.litres.toFixed(1)} L).` : "A car fill."); if (!here) why.push("First time at this station in 8 weeks."); }
    } else if (here) why.push(`You fill up here often (${here}× in 8 weeks).`);
    else if (atUsual) why.push(`New station, but at your usual time (around ${clock(usualH)}), so it looks like your routine.`);
    else {
      tripAuto = true;
      why.push("First time at this station in 8 weeks.");
      if (usualH != null && h != null) why.push(`Not your usual time (around ${clock(usualH)}).`);
    }
    const trip = sure ? (f.setTrip ?? tripAuto) : false;
    out.push({ ...f, veh, vehAuto, trip, tripAuto, sure, why, usualL, fixed: f.setVeh != null || f.setTrip != null });
  }
  return out;
}

// Trip fills grouped into trips: fills TRIP_GAP_DAYS or fewer days apart are one trip (even across months).
// -> [{ id (first fill's id), from, to, fills, sen, litres }], oldest first.
export function tripsOf(sorted) {
  const groups = [];
  for (const f of sorted.filter((x) => x.trip)) {
    const g = groups.at(-1);
    if (g && dayNum(f.date) - dayNum(g.to) <= TRIP_GAP_DAYS) { g.fills.push(f); g.to = f.date; }
    else groups.push({ id: f.id, from: f.date, to: f.date, fills: [f] });
  }
  return groups.map((g) => ({ ...g, sen: g.fills.reduce((s, f) => s + f.sen, 0), litres: g.fills.reduce((s, f) => s + (f.litres ?? 0), 0) }));
}

const inMonth = (f, month) => f.date.slice(0, 7) === month;
const sum = (a, k) => a.reduce((s, f) => s + (f[k] ?? 0), 0);

// The month (YYYY-MM) for the page. sorted: classify() output, all months, oldest first.
// -> { fills (newest first), sen, litres, routineSen, tripSen, unsureSen, share (trip share of sen, 0–1),
//      trips (touching the month, with inMonthSen), bike, vehicles, stations, quota }
export function monthFuel(sorted, month) {
  const fills = sorted.filter((f) => inMonth(f, month));
  const trips = tripsOf(sorted).filter((g) => g.fills.some((f) => inMonth(f, month)))
    .map((g) => ({ ...g, inMonthSen: sum(g.fills.filter((f) => inMonth(f, month)), "sen") }));
  const sen = sum(fills, "sen"), tripSen = sum(fills.filter((f) => f.trip), "sen"), unsureSen = sum(fills.filter((f) => !f.sure), "sen");
  const vehicles = Object.keys(VEHICLES).map((v) => {
    const a = fills.filter((f) => f.veh === v);
    return { veh: v, n: a.length, sen: sum(a, "sen"), litres: sum(a, "litres") };
  }).filter((x) => x.n);
  const places = [...new Set(fills.filter((f) => f.place).map((f) => f.place))];
  const stations = places.map((p) => { const a = fills.filter((f) => f.place === p); return { place: p, n: a.length, sen: sum(a, "sen"), litres: sum(a, "litres"), trip: a.every((f) => f.trip) }; })
    .sort((a, b) => b.n - a.n || b.sen - a.sen || a.place.localeCompare(b.place));
  const quota = [...sorted].reverse().find((f) => f.quotaL != null && f.date.slice(0, 7) <= month) ?? null;
  return {
    month, fills: [...fills].reverse(), sen, litres: sum(fills, "litres"), routineSen: sen - tripSen - unsureSen, tripSen, unsureSen,
    share: sen ? tripSen / sen : 0, trips, bike: bikeOf(sorted, month), vehicles, stations,
    quota: quota && quota.date.slice(0, 7) === month ? { litres: quota.quotaL, date: quota.date } : null,
  };
}

// The motorcycle in a month: fills, RM, litres, average fill, days between fills (the first counts from the
// last bike fill before the month) and its usual hour when most fills share it.
export function bikeOf(sorted, month) {
  const all = sorted.filter((f) => f.veh === "bike");
  const fills = all.filter((f) => inMonth(f, month));
  if (!fills.length) return { n: 0, sen: 0, litres: 0, avgSen: 0, gaps: [], hour: null };
  const before = all.filter((f) => f.date < `${month}-01`).at(-1);
  const chain = before ? [before, ...fills] : fills;
  const gaps = chain.slice(1).map((f, i) => dayNum(f.date) - dayNum(chain[i].date));
  const hours = fills.map((f) => hourOf(f.time)).filter((h) => h != null).map(Math.floor);
  const counts = {}; for (const h of hours) counts[h] = (counts[h] ?? 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const hour = top && fills.length >= 3 && top[1] / fills.length >= 0.75 ? { from: +top[0], n: top[1] } : null;
  const sen = sum(fills, "sen");
  return { n: fills.length, sen, litres: sum(fills, "litres"), avgSen: Math.round(sen / fills.length), gaps, hour };
}

// The last HISTORY_MONTHS months up to `month`: [{ month, routineSen, tripSen, unsureSen, sen, litres, n }].
export function history(sorted, month, n = HISTORY_MONTHS) {
  const out = [];
  let [y, m] = month.split("-").map(Number);
  for (let i = 0; i < n; i++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    const a = sorted.filter((f) => inMonth(f, key));
    const sen = sum(a, "sen"), tripSen = sum(a.filter((f) => f.trip), "sen"), unsureSen = sum(a.filter((f) => !f.sure), "sen");
    out.unshift({ month: key, sen, tripSen, unsureSen, routineSen: sen - tripSen - unsureSen, litres: sum(a, "litres"), n: a.length });
    if (--m < 1) { m = 12; y--; }
  }
  return out;
}

// One plain sentence about the month, only from what's there (never an invented insight).
export function storyOf(mf) {
  if (!mf.fills.length) return "";
  const n = mf.trips.length, pct = Math.round(mf.share * 100);
  if (mf.tripSen && n) {
    const cars = mf.fills.filter((f) => f.trip && f.veh === "car").length, all = mf.fills.filter((f) => f.trip).length;
    const what = cars === all ? `${all === 1 ? "One car fill" : `${all} car fills`}` : `${all === 1 ? "One trip fill" : `${all} trip fills`}`;
    return `${what} on ${n === 1 ? "a possible trip" : `${n} possible trips`} came to ${pct}% of this month's fuel.`;
  }
  return mf.unsureSen === mf.sen ? "None of these have a station yet, so they aren't sorted." : `All ${mf.fills.length} fills look like your routine.`;
}
