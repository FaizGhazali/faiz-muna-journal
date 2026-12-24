// Ledger → Fuel (#ledger/fuel, section #ledgerFuel), opened from the Spending tab. Built 15 Dec 2026 from the
// Fuel.html mock-up: the month's fuel split into routine and possible trips, each trip with its stops, the
// motorcycle, the BUDI95 quota when Setel gave it, six months of history, stations and every fill. All the
// sorting is logic/fuel.js, worked out when drawing; the only thing saved is a correction on a fill
// (`fuelVeh`, `fuelTrip`; null = the app's guess), and only on your own spending.
import { $, esc, today } from "../../core/util.js";
import { collection, doc, setDoc } from "../../core/fs.js";
import { selfId, canEdit } from "../../core/owner.js";
import { toast } from "../../core/toast.js";
import { rm, shortDate } from "../../logic/ledger.js";
import { fillsOf, classify, monthFuel, tripsOf, history, storyOf, VEHICLES, FUEL_PAGE } from "../../logic/fuel.js";

export const FUEL = FUEL_PAGE;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const METRICS = [["sen", "RM"], ["litres", "Litres"], ["routine", "Routine"]];
let ctx;
// What's on screen, kept in memory: whose fuel, which month, the chart's measure and bar, the open fill and
// the trips whose reasons are showing.
const v = { who: null, month: null, metric: "sen", bar: null, open: null, why: new Set() };

export function initFuel(c) {
  ctx = c;
  addEventListener("hashchange", () => { const was = $("ledger").classList.contains("fuelpage"); renderFuel(); if (location.hash === FUEL && !was) scrollTo({ top: 0 }); });
  $("ledgerFuel").addEventListener("click", onClick);
}

const thisMonth = () => today().slice(0, 7);
const monthName = (m, short) => { const s = MONTHS[+m.slice(5) - 1]; return short ? s.slice(0, 3) : s; };
const addMonth = (m, n) => { let [y, mo] = m.split("-").map(Number); mo += n; while (mo < 1) { mo += 12; y--; } while (mo > 12) { mo -= 12; y++; } return `${y}-${String(mo).padStart(2, "0")}`; };
const litres = (n) => `${(n ?? 0).toFixed(1)} L`;
const ampm = (t) => { if (!t) return ""; const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
const daySpan = (a, b) => (a === b ? shortDate(a) : a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)}–${shortDate(b)}` : `${shortDate(a)} – ${shortDate(b)}`);

function sorted() {
  return classify(fillsOf(ctx.txns(), v.who, ctx.accounts()));
}

export function renderFuel() {
  const on = location.hash === FUEL, host = $("ledgerFuel");
  $("ledger").classList.toggle("fuelpage", on);
  if (!on || !host || !ctx.people().length) return;
  const ps = ctx.people();
  if (!ps.some((p) => p.id === v.who)) v.who = selfId() ?? ps[0].id;
  if (!v.month || v.month > thisMonth()) v.month = thisMonth();
  if (!v.bar) v.bar = v.month;
  const all = sorted();
  const head = `<div class="lhead"><a class="btn mini" href="#ledger/spending">← Spending</a></div>
    <div class="fu-top"><h2 id="fuTitle">Fuel</h2>${ps.length > 1 ? `<div class="chips" role="group" aria-label="Whose fuel">${ps.map((p) => `<button type="button" class="chip" data-fu="who" data-id="${esc(p.id)}" aria-pressed="${p.id === v.who}">${esc(p.name)}</button>`).join("")}</div>` : ""}</div>`;
  if (!all.length) {
    host.innerHTML = `${head}<p class="note">No fuel yet${v.who === selfId() ? "" : ` for ${esc(name(v.who))}`}. Import your Setel statement (Cards → Import statement → Setel, then the card you paid with) and each fill shows up here with its station, time and litres.</p>`;
    return;
  }
  const first = all[0].date.slice(0, 7);
  if (v.month < first) v.month = first;
  const mf = monthFuel(all, v.month);
  const mine = canEdit(v.who);
  host.innerHTML = `${head}
    ${mine ? "" : `<p class="note fu-ro">👀 ${esc(name(v.who))}'s fuel. Only ${esc(name(v.who))} can change the guesses.</p>`}
    <div class="fu-nav" role="group" aria-label="Month">
      <button type="button" class="btn mini" data-fu="month" data-n="-1" aria-label="Previous month"${v.month <= first ? " disabled" : ""}>‹</button>
      <b aria-live="polite">${monthName(v.month)} ${v.month.slice(0, 4)}</b>
      <button type="button" class="btn mini" data-fu="month" data-n="1" aria-label="Next month"${v.month >= thisMonth() ? " disabled" : ""}>›</button>
    </div>
    ${hero(mf)}
    <div class="fu-grid">
      <div class="fu-col">${mf.trips.map((g) => tripCard(g, mine)).join("")}${bikeCard(mf)}${quotaCard(mf)}</div>
      <div class="fu-col">${historyCard(all)}${stationsCard(mf)}${fillsCard(mf, mine)}</div>
    </div>`;
}

const name = (id) => ctx.people().find((p) => p.id === id)?.name ?? "";

const STATION = `<svg class="fu-art" viewBox="0 0 120 80" aria-hidden="true">
  <circle cx="92" cy="22" r="14" class="sun"/>
  <path d="M4 66h112" class="ln"/>
  <path d="M30 66V30h44v36" class="bd"/><path d="M24 24h56v8H24z" class="roof"/>
  <rect x="40" y="40" width="14" height="26" rx="2" class="pump"/><rect x="43" y="44" width="8" height="7" class="ln"/>
  <path d="M54 48q8 0 8 7v6q0 4 3 2" class="ln"/>
  <circle cx="92" cy="62" r="5" class="ln"/><circle cx="108" cy="62" r="5" class="ln"/><path d="M92 62l6-8h7l3 8M96 54l-2-4" class="ln"/>
</svg>`;

function hero(mf) {
  const cur = mf.month === thisMonth();
  const covered = cur ? `1–${shortDate(today())} · so far` : `${monthName(mf.month)} ${mf.month.slice(0, 4)}`;
  if (!mf.fills.length) return `<div class="fu-hero">${STATION}<div class="fu-intro"><small>${esc(covered)}</small><p class="note">No fuel logged in ${monthName(mf.month)}.</p></div></div>`;
  const w = (sen) => ((sen / mf.sen) * 100).toFixed(1);
  return `<div class="fu-hero">${STATION}<div class="fu-intro">
    <small>${esc(covered)}</small>
    <p class="fu-big">${rm(mf.sen)}</p>
    <small>${mf.fills.length} ${mf.fills.length === 1 ? "fill" : "fills"}${mf.litres ? ` · ${litres(mf.litres)}` : ""}</small>
    <div class="fu-track" role="img" aria-label="Routine ${rm(mf.routineSen)}, trips ${rm(mf.tripSen)}${mf.unsureSen ? `, not sorted ${rm(mf.unsureSen)}` : ""}">
      <i class="r" style="width:${w(mf.routineSen)}%"></i><i class="t" style="width:${w(mf.tripSen)}%"></i>${mf.unsureSen ? `<i class="u" style="width:${w(mf.unsureSen)}%"></i>` : ""}
    </div>
    <div class="fu-key"><span><i class="r"></i>Routine <b>${rm(mf.routineSen)}</b></span><span><i class="t"></i>Trips <b>${rm(mf.tripSen)}</b></span>${mf.unsureSen ? `<span><i class="u"></i>Not sorted <b>${rm(mf.unsureSen)}</b></span>` : ""}</div>
    <p class="fu-story">${esc(storyOf(mf))}</p>
  </div></div>`;
}

function stop(f) {
  return `<div class="fu-stop"><div class="row"><b>${esc(f.place || "No station")}</b><b>${rm(f.sen)}</b></div>
    <small>${shortDate(f.date)}${f.time ? ` · ${ampm(f.time)}` : ""}${f.litres ? ` · ${litres(f.litres)}` : ""} · ${VEHICLES[f.veh]}</small></div>`;
}

function tripCard(g, mine) {
  const whole = g.inMonthSen !== g.sen;
  const open = v.why.has(g.id);
  return `<section class="fu-card fu-trip" data-trip="${esc(g.id)}">
    <div class="row"><span class="fu-cap">Possible trip</span><span class="fu-pill">${daySpan(g.from, g.to)}</span></div>
    <div class="row"><h3>${rm(whole ? g.inMonthSen : g.sen)}</h3><small>${g.litres ? `${litres(g.litres)} · ` : ""}${g.fills.length} ${g.fills.length === 1 ? "fill" : "fills"}</small></div>
    ${whole ? `<small>${rm(g.inMonthSen)} this month · the whole trip ${rm(g.sen)}</small>` : ""}
    <div class="fu-path">${g.fills.map(stop).join("")}</div>
    ${open ? `<ul class="fu-why">${[...new Set(g.fills.flatMap((f) => f.why))].map((w) => `<li>${esc(w)}</li>`).join("")}${g.fills.some((f) => f.setTrip === true) ? "<li>You marked it as a trip.</li>" : ""}</ul>` : ""}
    <div class="row fu-acts"><button type="button" class="btn mini" data-fu="why" data-id="${esc(g.id)}" aria-expanded="${open}">Why this guess?</button>
      ${mine ? `<button type="button" class="btn mini" data-fu="nottrip" data-id="${esc(g.id)}">Not a trip</button>` : ""}</div>
  </section>`;
}

function bikeCard(mf) {
  const b = mf.bike, others = mf.vehicles.filter((x) => x.veh !== "bike");
  if (!b.n && !others.length) return "";
  return `<section class="fu-card">
    <div class="row"><h3>${b.n ? "Motorcycle" : "Vehicles"}</h3>${b.n ? `<span class="fu-pill">${b.n} ${b.n === 1 ? "fill" : "fills"}</span>` : ""}</div>
    ${b.n ? `<p class="fu-num">${rm(b.avgSen)} <small>a fill</small></p>
      <div class="row fu-line"><span>Bike total</span><b>${rm(b.sen)}${b.litres ? ` · ${litres(b.litres)}` : ""}</b></div>
      ${b.gaps.length ? `<div class="row fu-line"><span>Days between fills</span><b>${b.gaps.join(" · ")}</b></div>` : ""}
      ${b.hour ? `<p class="fu-note">${b.hour.n} of ${b.n} bike fills were between ${ampm(`${b.hour.from}:00`).replace(":00", "")} and ${ampm(`${(b.hour.from + 1) % 24}:00`).replace(":00", "")}.</p>` : ""}` : ""}
    ${others.map((x) => `<div class="row fu-line"><span>${VEHICLES[x.veh]}</span><b>${rm(x.sen)}${x.litres ? ` · ${litres(x.litres)}` : ""} · ${x.n} ${x.n === 1 ? "fill" : "fills"}</b></div>`).join("")}
  </section>`;
}

// Only what Setel said: the balance left and when. How much a month allows isn't in the statement, so no bar.
function quotaCard(mf) {
  if (!mf.quota) return "";
  return `<section class="fu-card"><div class="row"><h3>BUDI95</h3><span class="fu-pill">as of ${shortDate(mf.quota.date)}</span></div>
    <p class="fu-num">${mf.quota.litres.toFixed(1)} L <small>left</small></p>
    <small>From your last Setel fill this month.</small></section>`;
}

function historyCard(all) {
  const h = history(all, v.month);
  const val = (x) => (v.metric === "litres" ? x.litres : v.metric === "routine" ? x.routineSen : x.sen);
  const max = Math.max(...h.map(val), 1);
  const fmt = (n) => (v.metric === "litres" ? litres(n) : rm(n));
  const sel = h.find((x) => x.month === v.bar) ?? h.at(-1);
  const part = (x, k) => (v.metric === "litres" ? 0 : x[k]);
  return `<section class="fu-card"><div class="row"><h3>Fuel history</h3><small>6 months</small></div>
    <div class="fu-tabs" role="group" aria-label="Show">${METRICS.map(([k, l]) => `<button type="button" data-fu="metric" data-k="${k}" aria-pressed="${v.metric === k}">${l}</button>`).join("")}</div>
    <div class="fu-bars">${h.map((x) => {
      const tot = val(x), H = 110;
      const segs = v.metric === "litres" ? `<i class="r" style="height:${(tot / max) * H}px"></i>`
        : `${v.metric === "sen" ? `<i class="t" style="height:${(part(x, "tripSen") / max) * H}px"></i>` : ""}${x.unsureSen ? `<i class="u" style="height:${(part(x, "unsureSen") / max) * H}px"></i>` : ""}<i class="r" style="height:${(x.routineSen / max) * H}px"></i>`;
      return `<button type="button" data-fu="bar" data-m="${x.month}" aria-pressed="${x.month === sel.month}" aria-label="${monthName(x.month)} ${x.n ? fmt(tot) : "nothing logged"}">
        <span${v.metric === "litres" ? "" : " data-money"}>${x.n ? (v.metric === "litres" ? Math.round(tot) : Math.round(tot / 100)) : "–"}</span>${segs}<em>${monthName(x.month, true)}</em></button>`;
    }).join("")}</div>
    <div class="row"><b>${monthName(sel.month)}${sel.month === thisMonth() ? " · so far" : ""}</b><b>${sel.n ? fmt(val(sel)) : "Nothing logged"}</b></div>
    ${sel.n && v.metric !== "litres" ? `<small><i class="fu-k r"></i>Routine ${rm(sel.routineSen)}${v.metric === "sen" ? ` <i class="fu-k t"></i>Trips ${rm(sel.tripSen)}` : ""}${sel.unsureSen ? ` <i class="fu-k u"></i>Not sorted ${rm(sel.unsureSen)}` : ""}</small>` : ""}
    <small class="fu-muted">A month with nothing logged may just not be imported yet.</small>
  </section>`;
}

function stationsCard(mf) {
  if (!mf.stations.length) return "";
  return `<details class="fu-card fu-fold"><summary>Where you fill <small>${mf.stations.length} ${mf.stations.length === 1 ? "station" : "stations"}</small></summary>
    ${mf.stations.map((s) => `<div class="row fu-line"><span>${esc(s.place)}<small>${s.n}× · ${litres(s.litres)}${s.trip ? " · trip" : ""}</small></span><b>${rm(s.sen)}</b></div>`).join("")}
  </details>`;
}

function fillsCard(mf, mine) {
  if (!mf.fills.length) return "";
  const open = mf.fills.some((f) => f.id === v.open);
  return `<details class="fu-card fu-fold" id="fuFills"${open ? " open" : ""}><summary>All fills <small>${mf.fills.length}</small></summary>
    ${mine ? `<small class="fu-muted">Tap a fill to correct the vehicle or trip.</small>` : ""}
    ${mf.fills.map((f) => fillRow(f, mine)).join("")}
  </details>`;
}

function fillRow(f, mine) {
  const open = v.open === f.id;
  const line = `<span>${esc(f.place || "No station")}<small>${shortDate(f.date)}${f.time ? ` · ${ampm(f.time)}` : ""} · ${VEHICLES[f.veh]} · ${f.sure ? (f.trip ? "Trip" : "Routine") : "Not sorted"}${f.fixed ? " · yours" : ""}</small></span><b>${rm(f.sen)}${f.litres ? `<small>${litres(f.litres)}</small>` : ""}</b>`;
  if (!mine) return `<div class="row fu-line">${line}</div>`;
  const chip = (k, val, label, on) => `<button type="button" class="chip" data-fu="set" data-id="${esc(f.id)}" data-k="${k}" data-v="${val}" aria-pressed="${on}">${label}</button>`;
  return `<div class="fu-fill${open ? " is-open" : ""}">
    <button type="button" class="row fu-line" data-fu="open" data-id="${esc(f.id)}" aria-expanded="${open}">${line}</button>
    ${open ? `<div class="fu-edit" data-form>
      <small>Vehicle</small><div class="chips">${["bike", "car", "other"].map((k) => chip("veh", k, VEHICLES[k], f.veh === k)).join("")}</div>
      ${f.sure ? `<small>This fill was</small><div class="chips">${chip("trip", "false", "Routine", !f.trip)}${chip("trip", "true", "A trip", f.trip)}</div>` : ""}
      <ul class="fu-why">${f.why.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
      ${f.fixed ? `<button type="button" class="btn mini" data-fu="auto" data-id="${esc(f.id)}">Use the app's guess</button>` : ""}
    </div>` : ""}
  </div>`;
}

// ---------- taps ----------

function onClick(ev) {
  const b = ev.target.closest("[data-fu]");
  if (!b || b.disabled) return;
  const k = b.dataset.fu, id = b.dataset.id;
  if (k === "who") { v.who = id; v.open = null; v.why.clear(); }
  else if (k === "month") { v.month = addMonth(v.month, +b.dataset.n); v.bar = v.month; v.open = null; }
  else if (k === "metric") v.metric = b.dataset.k;
  else if (k === "bar") v.bar = b.dataset.m;
  else if (k === "why") v.why.has(id) ? v.why.delete(id) : v.why.add(id);
  else if (k === "open") v.open = v.open === id ? null : id;
  else if (k === "set") return setFill([id], b.dataset.k === "veh" ? { fuelVeh: b.dataset.v } : { fuelTrip: b.dataset.v === "true" }, "Fill updated.");
  else if (k === "auto") return setFill([id], { fuelVeh: null, fuelTrip: null }, "Back to the app's guess.");
  else if (k === "nottrip") return notTrip(id);
  renderFuel();
}

// Saves a correction on the fills (your own spending only), then offers to undo it.
async function setFill(ids, patch, ok, undo = true) {
  const byId = Object.fromEntries(ctx.txns().map((t) => [t.id, t]));
  const own = ids.filter((id) => byId[id] && canEdit(byId[id].spentBy ?? selfId()));
  if (!own.length) return;
  const before = own.map((id) => [id, { fuelVeh: byId[id].fuelVeh ?? null, fuelTrip: byId[id].fuelTrip ?? null }]);
  const col = collection(ctx.db(), "ledgerTxns"), at = Date.now();
  try {
    await ctx.commit(() => Promise.all(own.map((id) => setDoc(doc(col, id), { ...patch, updated: at }, { merge: true }))));
  } catch (_) { return; }
  if (undo) toast(ok, { action: { label: "Undo", run: () => Promise.all(before.map(([id, was]) => setFill([id], was, "", false))) } });
}

function notTrip(id) {
  const ids = tripsOf(sorted()).find((g) => g.id === id)?.fills.map((f) => f.id) ?? [];
  v.why.delete(id);
  setFill(ids, { fuelTrip: false }, ids.length === 1 ? "Moved to your routine." : `${ids.length} fills moved to your routine.`);
}
