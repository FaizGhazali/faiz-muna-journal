// Baseline's screens (Grow → Health → Baseline, #baseline): the slim row at the top of Health, the small "Today's health"
// row in Dearly's check-in area, and the page itself: progress, the first week's seven dates, one useful missing item,
// what we know so far (Body, Nutrition, Activity, Recovery), how energy is estimated, and recent days with Edit.
// Everything is worked out when drawing (baselinedata.js → logic/baseline.js); only visible surfaces are drawn.
// It follows "For" like the rest of Grow; only your own days can be changed (checkin.js decides, never this file).
import { ico } from "../../core/icons.js";
import { selfId } from "../../core/owner.js";
import { journalView } from "../../core/journal.js";
import { toast } from "../../core/toast.js";
import { QUALITY, missingOn, sleepText, SCALE_WORDS, COMPOSITION_KEYS, LEAN_FRESH_DAYS } from "../../logic/baseline.js";
import { BODY_FIELDS } from "../../logic/body.js";
import { view, settled, onBaselineChange, startWeek, sinceOf, isPending } from "./baselinedata.js";
import { openCheckin } from "./checkin.js";
import { $, esc, fmt, addDays, today } from "../../core/util.js";

let people = () => [], me = () => null, insight = null; // insight(): Insights' one contextual card for Grow (sleep), or ""
let pick = null; // { days, asOf } chosen on the page, or null for the default period (in memory only)
const openRows = new Set(); // which "What we know" rows are expanded, kept through live redraws
const nameOf = (pid) => people().find((p) => p.id === pid)?.name || "";
const otherOf = (pid) => people().find((p) => p.id !== pid)?.name || "";
const own = (pid) => !!pid && pid === selfId();
const shown = (id) => { const el = $(id); return !!el && !el.hidden && !!el.offsetParent; };
const here = () => location.hash || `#${journalView()}`; // an empty hash is the wheel's journal: name it before leaving
const short = (d) => fmt(d, { day: "numeric", month: "short" });
const wday = (d) => (d === today() ? "Today" : d === addDays(today(), -1) ? "Yesterday" : fmt(d, { weekday: "long" }));
const range = (from, to) => (from === to ? short(from) : `${short(from)} – ${short(to)}`);
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const WHAT = { anything: "records", sleep: "sleep", weight: "a weigh-in", meals: "meals", movement: "movement" };
const FIELD = { sleep: "sleepMin", weight: null, anything: null };
const MISS = { weight: "weigh-in", meals: "meals", movement: "movement", sleep: "sleep" };

export function initBaselineUI(o) {
  ({ people, me } = o);
  insight = o.insight || null;
  o.wireInsight?.($("baseline"));
  onBaselineChange(refreshBaseline);
  addEventListener("hashchange", () => { if (location.hash === "#baseline") scrollTo({ top: 0 }); refreshBaseline(); });
  $("baseline").addEventListener("click", pageClick);
  $("baseline").addEventListener("toggle", (ev) => { const d = ev.target.closest?.("details[data-row]"); if (d) d.open ? openRows.add(d.dataset.row) : openRows.delete(d.dataset.row); }, true);
  $("baselineRow").addEventListener("click", rowClick);
  $("dyHealth").addEventListener("click", rowClick);
}
// The For switch, the day, any source or route change: redraw what's on screen.
export function refreshBaseline() {
  const pid = me();
  if (!pid || !people().length) return;
  if (shown("baselineRow")) drawHealthRow(pid);
  if (shown("dyHealth")) drawDearlyRow(pid);
  if (!$("baseline").hidden) drawPage(pid);
}
export function openHealthCheckin(opener, field = null, date = today()) {
  openCheckin({ person: me(), date, opener, origin: here(), field });
}

// ---------- the one sentence everywhere ----------
function progress(v, pid) {
  const l = v.life;
  if (v.since === undefined) return "Loading…";
  if (l.stage === "before") return own(pid) ? "Your weight, meals and workouts so far. Start your first week whenever you like." : `${nameOf(pid)} hasn't started a first week.`;
  if (l.stage === "week1") {
    const gap = v.result?.gap;
    return `Day ${l.day} of 7 · ${plural(v.strip.count.days, "day")} with records${gap ? ` · ${gap.what === "anything" ? `${wday(gap.date)} has no records` : `${WHAT[gap.what][0].toUpperCase()}${WHAT[gap.what].slice(1)} missing on ${wday(gap.date)}`}` : ""}`;
  }
  return `${l.window.label} · ${v.result.observed} of ${l.window.days} days with records`;
}

// ---------- Grow → Health: one slim row ----------
function drawHealthRow(pid) {
  const v = view(pid);
  $("baselineRow").innerHTML = `<a class="g-row bl-link" href="#baseline"><span class="g-chip sage" aria-hidden="true">${ico("heart")}</span>
      <span class="g-grow"><b>Baseline</b><small>${esc(progress(v, pid))}</small></span>${ico("next")}</a>
    ${own(pid) && me() === selfId() ? `<button type="button" class="g-pill" id="blRowCheck" data-bl="check">${ico("plus")} Check in</button>` : ""}`;
}
// ---------- Dearly: "Today's health", one small row after Yesterday and Reflection ----------
function drawDearlyRow(pid) {
  const v = view(pid), d = v.soFar.day, mine = own(pid) && me() === selfId();
  const bits = [];
  if (d?.sleepMin != null) bits.push(`${sleepText(d.sleepMin)} sleep`);
  if (d?.sleepQuality != null) bits.push(`sleep quality ${d.sleepQuality}/5`);
  if (d?.energy != null) bits.push(`energy ${d.energy}/5`);
  if (d?.waterMl != null) bits.push(`${d.waterMl.toLocaleString()} mL water`);
  const ask = mine ? [d?.sleepMin == null && "Add sleep", d?.sleepQuality == null && "Rate sleep", d?.sleepMin != null && d?.energy == null && "Add energy"].find(Boolean) : "";
  $("dyHealth").innerHTML = `<div class="dyh"><span class="g-chip sage" aria-hidden="true">${ico("heart")}</span>
      <span class="g-grow"><b>${mine ? "Today's health" : `${esc(nameOf(pid))}'s health today`}</b><small>${esc(bits.join(" · ") || (mine ? "Nothing checked in yet" : "Nothing checked in yet today"))}${ask ? ` · ${esc(ask)}` : ""}</small></span>
      ${mine ? `<button type="button" class="g-pill" id="dyHealthCheck" data-bl="check">${bits.length ? "Edit" : "Check in"}</button>` : ""}</div>
    <a class="link dyh-view" href="#baseline">View baseline</a>`;
}
function rowClick(ev) {
  const b = ev.target.closest("[data-bl=check]");
  if (b && own(me())) openHealthCheckin(b);
}

// ---------- the page ----------
function drawPage(pid) {
  const focusKey = document.activeElement?.closest?.("#baseline") ? document.activeElement.dataset.key || document.activeElement.id : null;
  const v = view(pid, pick), r = v.result, mine = own(pid) && me() === selfId(), a = v.availability;
  const ready = settled(a);
  const notes = [
    a.health === "failed" && "Health check-ins couldn't load. Sleep, water and the rest may be missing.",
    a.health === "cached" && "Showing the check-ins saved on this phone. They'll refresh when you're online.",
    a.workouts === "failed" && "Workouts couldn't load, so movement may be missing.",
    (a.meals === "failed" || a.burns === "failed") && "Meals or watch totals couldn't load, so food and burn may be missing.",
    a.prefs === "failed" && "Your first-week start couldn't load.",
  ].filter(Boolean);
  const head = `<section class="panel bl-head" aria-labelledby="blTitle">
      <a class="link bl-back" href="#health">${ico("next")} Back to Health</a>
      <div class="hhead"><div><h2 class="g-h" id="blTitle">${mine ? "Your baseline" : `${esc(nameOf(pid))}'s baseline`}</h2>
        <p class="note">${r ? `${esc(r.from === r.to ? short(r.from) : range(r.from, r.to))} · ` : ""}${esc(progress(v, pid))}</p></div>
        ${mine ? `<button type="button" class="g-pill" id="blCheck" data-bl="check-today">${ico("plus")} Check in</button>` : ""}</div>
      <p class="note bl-who">${ico("eye")} ${mine ? `${esc(otherOf(pid) || "The other person")} can see your baseline. Only you can change your check-ins.` : `View only. Only ${esc(nameOf(pid))} can change it.`}</p>
      ${notes.map((n) => `<p class="note bl-warn" role="status">${esc(n)}</p>`).join("")}
      ${v.life.stage === "before" && mine && v.since === null ? `<div class="bl-start"><p>Your weight, meals and workouts appear here as you log them. Start a first week to see seven days fill in.</p><button type="button" class="primary" data-bl="start">Start my first week</button></div>` : ""}
    </section>`;
  if (!ready && !r) { $("baseline").innerHTML = `<div class="bl">${head}<section class="panel"><p class="note">Loading your records…</p></section></div>`; return; }
  $("baseline").innerHTML = `<div class="bl">${head}${mine && insight ? insight() : ""}
    ${v.strip ? weekHtml(v, mine) : ""}
    ${todayHtml(v, mine)}
    ${r ? knowHtml(v, r, mine) : `<section class="panel"><p class="note">Waiting for the first full day. Today's records are above; results start tomorrow.</p></section>`}
    ${daysHtml(v, r, mine, pid)}
  </div>`;
  if (focusKey) ($("baseline").querySelector(`[data-key="${CSS.escape(focusKey)}"]`) || document.getElementById(focusKey))?.focus({ preventScroll: true });
}

const STATE = { recorded: ["✓", "Recorded"], partial: ["◐", "Partial: meals only"], missing: ["–", "No records"], today: ["●", "Today"], upcoming: ["", "Coming up"] };
function weekHtml(v, mine) {
  const { slots, count } = v.strip, gap = v.result?.gap;
  return `<section class="panel bl-week" aria-labelledby="blWeekTitle">
    <div class="hhead"><h3 class="g-h" id="blWeekTitle">First week</h3><span class="note">Day ${v.life.day} of 7</span></div>
    <ol class="bl-strip">${slots.map((s) => {
      const [sym, word] = STATE[s.state], label = `${fmt(s.date, { weekday: "long", day: "numeric", month: "long" })}: ${word}`;
      const inner = `<span class="bl-dow">${esc(fmt(s.date, { weekday: "short" }))}</span><span class="bl-dn">${esc(fmt(s.date, { day: "numeric" }))}</span><span class="bl-sym" aria-hidden="true">${sym}</span><span class="bl-sw">${esc(s.state === "upcoming" ? "" : word.split(":")[0])}</span>`;
      return `<li class="is-${s.state}">${s.state === "upcoming" ? `<span class="bl-cell" aria-label="${esc(label)}">${inner}</span>`
        : `<button type="button" class="bl-cell" data-bl="day" data-date="${s.date}" data-key="strip-${s.date}" aria-label="${esc(label)}${mine ? ". Open this day" : ""}">${inner}</button>`}</li>`;
    }).join("")}</ol>
    <p class="note">${plural(count.days, "day")} with records · Weight ${count.weight} · Meals ${count.meals} · Movement ${count.movement} · Sleep ${count.sleep}</p>
    ${gap ? gapHtml(gap, mine) : ""}
  </section>`;
}
function gapHtml(gap, mine) {
  const text = gap.what === "anything" ? `${wday(gap.date)} has no records.` : `${wday(gap.date)} has no ${WHAT[gap.what].replace(/^an? /, "")}.`;
  return `<p class="bl-gap">${esc(text)} ${mine ? `<button type="button" class="link" data-bl="day" data-date="${gap.date}" data-field="${FIELD[gap.what] || ""}" data-key="gap">Review ${esc(wday(gap.date))}</button>` : ""}</p>`;
}
function todayHtml(v, mine) {
  const d = v.soFar.day, bits = dayBits(d);
  return `<section class="panel bl-today" aria-labelledby="blTodayTitle">
    <div class="hhead"><h3 class="g-h" id="blTodayTitle">So far today</h3>${mine ? `<button type="button" class="mini" data-bl="day" data-date="${v.today}" data-key="today">${bits.length ? "Edit" : "Check in"}</button>` : ""}</div>
    <p class="note">${bits.length ? esc(bits.join(" · ")) : "Nothing logged yet today."} Today's numbers never count in the daily averages until the day is over.</p>
  </section>`;
}
function dayBits(d) {
  if (!d) return [];
  const out = [];
  if (d.weight != null) out.push(`${d.weight.toFixed(1)} kg`);
  if (d.food) out.push(`${plural(d.food.meals, "meal")}${d.food.quantified ? ` ${d.food.kcal.toLocaleString()} kcal` : ""}${d.food.confirmed ? " (all logged)" : ""}`);
  if (d.move?.rest) out.push("rest day");
  else if (d.move?.known) out.push(`${d.move.runKm ? `${d.move.runKm} km running, ` : ""}${Math.round(d.move.secs / 60)} min exercise${d.move.partial ? " (some untimed)" : ""}`);
  if (d.sleepMin != null) out.push(`${sleepText(d.sleepMin)} sleep`);
  if (d.sleepQuality != null) out.push(`sleep quality ${d.sleepQuality}/5`);
  if (d.energy != null) out.push(`energy ${d.energy}/5`);
  if (d.waterMl != null) out.push(`${d.waterMl.toLocaleString()} mL water`);
  if (d.burnKcal != null) out.push(`watch ${d.burnKcal.toLocaleString()} kcal`);
  return out;
}

// ---------- what we know so far ----------
const q = (m) => `<span class="bl-q q-${m.quality}">${esc(QUALITY[m.quality] || "")}</span>`;
const cov = (m) => `${m.n} of ${m.eligible} days`;
const src = (kind, how = "typed in the journal") => `<small class="bl-src">${esc(how)} · ${esc(kind)}</small>`;
function line(label, value, m, extra = "") {
  return `<li><span class="bl-l">${esc(label)}</span><span class="bl-v">${value == null || value === "" ? `<i>Not enough yet</i>` : esc(value)}</span>
    ${m ? `<span class="bl-c">${m.coverage ? `${esc(m.n != null && m.eligible != null ? cov(m) : m.coverage)} ${q(m)}` : ""}${m.lastDate ? ` · last ${esc(short(m.lastDate))}` : ""}</span>` : ""}
    ${m?.reason ? `<small class="bl-why">${esc(m.reason)}</small>` : ""}${extra}</li>`;
}
function change(c, unit, fmtV = (x) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x)} ${unit}`) {
  if (!c) return "";
  return c.eligible ? `<small class="bl-cmp">Weekly average change: <b>${esc(fmtV(c.change))}</b> (last 7 days vs the 7 before)</small>`
    : `<small class="bl-cmp">A weekly comparison needs 4 readings in each of the last two weeks (now ${c.latest} and ${c.previous}).</small>`;
}
function row(key, title, summary, body) {
  return `<details class="bl-row" data-row="${key}"${openRows.has(key) ? " open" : ""}><summary data-key="row-${key}"><b>${title}</b><span>${summary}</span></summary><ul class="bl-lines">${body}</ul></details>`;
}
// Body composition lines (the scale's latest reading of each, and the change since the scan before).
const COMP_UNIT = { fatPct: "%", fatKg: " kg", skeletalKg: " kg", leanKg: " kg", visceral: "", waterPct: "%", bmr: " kcal" };
function compLines(cp) {
  if (!cp?.scans) return "";
  return COMPOSITION_KEYS.filter((k) => k !== "bmr" && cp[k]).map((k) => {
    const m = cp[k], f = BODY_FIELDS[k], u = COMP_UNIT[k];
    const ch = m.change != null ? ` (${m.change > 0 ? "+" : m.change < 0 ? "−" : "±"}${Math.abs(m.change)}${u === "%" ? " points" : u} since ${short(m.previousDate)})` : "";
    return line(f.label, `${m.value}${u} on ${short(m.date)}${ch}`, { coverage: `${plural(m.n, "scan")}`, n: null, eligible: null, quality: m.n === 1 ? "reading" : "", lastDate: null });
  }).join("");
}

function knowHtml(v, r, mine) {
  const { weight, waist, composition: cp } = r.body, n = r.nutrition, a = r.activity, rc = r.recovery, e = r.energy;
  const first = r.observed === 0;
  const kg = (x) => `${x.toFixed(1)} kg`;
  const body = row("body", "Body", esc(weight.value != null ? `Average weight ${kg(weight.value)} · ${plural(weight.n, "weigh-in")}` : "No weigh-ins in these days"),
    line("Average weight", weight.value != null ? kg(weight.value) : null, weight, change(weight.change, "kg")) +
    line("Latest weigh-in", weight.latest != null ? `${kg(weight.latest)} on ${short(weight.lastDate)}` : null, null) +
    line("Waist", waist.value != null ? `${waist.value} cm on ${short(waist.lastDate)}${waist.change != null ? ` (${waist.change > 0 ? "+" : waist.change < 0 ? "−" : ""}${Math.abs(waist.change)} cm since ${short(waist.previousDate)})` : ""}` : null,
      { ...waist, coverage: waist.coverage, n: null, eligible: null }) +
    compLines(cp) +
    `<li class="bl-meta">${src("measurement", `Weight from the weight form, waist from the check-in${cp?.scans ? ", body composition from your scale's reports (a device estimate)" : ""}`)}. Averages use only days with a reading; missing days are never filled in.</li>`);
  const kc = n.kcal, lg = n.logged;
  const nut = row("nutrition", "Nutrition", esc(lg.days ? `Meals logged on ${plural(lg.days, "day")} · ${lg.confirmed} confirmed complete` : "No meals logged in these days"),
    line("Average intake, complete days", kc.value != null ? `${kc.value.toLocaleString()} kcal` : null, kc) +
    ["protein", "carb", "fat"].map((k) => line(`${{ protein: "Protein", carb: "Carbohydrate", fat: "Fat" }[k]}, complete days`, n[k].value != null ? `${n[k].value} g` : null, n[k])).join("") +
    (lg.partial ? `<li><span class="bl-l">Logged on partial days</span><span class="bl-v">${esc(`${lg.partialKcal.toLocaleString()} kcal`)}</span><small class="bl-why">Average of what was logged on ${plural(lg.partial, "day")} not marked “All meals logged”: not a full-day figure.</small></li>` : "") +
    (lg.unweighed ? `<li class="bl-meta">${plural(lg.unweighed, "day")} ${lg.unweighed === 1 ? "has" : "have"} a meal without grams, so ${lg.unweighed === 1 ? "it isn't" : "they aren't"} counted as complete.</li>` : "") +
    (lg.stale ? `<li class="bl-meta">Meals changed on ${plural(lg.stale, "day")} after “All meals logged” was ticked. Tick it again if it's still everything.</li>` : "") +
    line("Water", a.water.value != null ? `${a.water.value.toLocaleString()} mL a day` : null, a.water) +
    line("Hunger, middle rating", rc.hunger.value != null ? `${rc.hunger.value} of 5${Number.isInteger(rc.hunger.value) ? ` · ${SCALE_WORDS.hunger[rc.hunger.value - 1]}` : ""}` : null, rc.hunger) +
    `<li class="bl-meta">${src("self-report", "From the meals you logged, as saved")}. Days aren't complete unless you tick “All meals logged” in the check-in.</li>`);
  const run = a.running, ex = a.exercise;
  const act = row("activity", "Activity", esc(run.runs ? `Running ${run.km} km · ${plural(run.runs, "run")}` : ex.value != null ? `Exercise ${ex.value} min per recorded day` : "No exercise recorded in these days"),
    line("Exercise per recorded day", ex.value != null ? `${ex.value} min` : null, ex, ex.n ? `<small class="bl-cmp">${ex.totalMin} min in all${ex.restDays ? ` · ${plural(ex.restDays, "rest day")} counted as zero` : ""}</small>` : "") +
    `<li><span class="bl-l">Running and run-walk</span><span class="bl-v">${esc(run.runs ? `${run.km} km · ${plural(run.runs, "run")} · longest ${run.longest} km` : "No runs")}</span><span class="bl-c">${esc(run.coverage)}${run.sessions ? ` · ${run.timed} timed of ${run.sessions} sessions` : ""}</span>
      ${run.reason ? `<small class="bl-why">${esc(run.reason)}</small>` : ""}<small class="bl-cmp">Last 7 days ${run.change.latest.km} km (${plural(run.change.latest.runs, "run")}) · the 7 before ${run.change.previous.km} km (${plural(run.change.previous.runs, "run")}). Logged totals only.</small></li>` +
    line("Steps", a.steps.value != null ? `${a.steps.value.toLocaleString()} a day` : null, a.steps) +
    line("Active calories", a.activeKcal.value != null ? `${a.activeKcal.value.toLocaleString()} kcal a day` : null, a.activeKcal) +
    line("Watch total burn", a.burn.value != null ? `${a.burn.value.toLocaleString()} kcal a day` : null, a.burn) +
    `<li class="bl-meta">${src("device estimate and logged sessions", "Workouts, runs from the weight form, the watch total and the check-in")}. Walking distance isn't running. Watch totals are estimates, even when typed, and are never added to anything.</li>`);
  const rec = row("recovery", "Recovery", esc(rc.sleep.value != null ? `Sleep ${sleepText(rc.sleep.value)} · ${plural(rc.sleep.n, "night")}` : "No sleep recorded in these days"),
    line("Sleep", rc.sleep.value != null ? sleepText(rc.sleep.value) : null, rc.sleep, change(rc.sleep.change, "", (x) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(Math.round(x))} min`)) +
    line("Sleep quality, middle rating", rc.sleepQuality.value != null ? `${rc.sleepQuality.value} of 5` : null, rc.sleepQuality) +
    line("Resting pulse", rc.restingBpm.value != null ? `${rc.restingBpm.value} bpm` : null, rc.restingBpm, change(rc.restingBpm.change, "bpm")) +
    line("Energy, middle rating", rc.energy.value != null ? `${rc.energy.value} of 5${Number.isInteger(rc.energy.value) ? ` · ${SCALE_WORDS.energy[rc.energy.value - 1]}` : ""}` : null, rc.energy, change(rc.energy.change, "")) +
    `<li class="bl-meta">${src("self-report", "From the check-in; sleep counts on the day you woke")}. Changes are described, never diagnosed.</li>`);
  const energy = `<details class="bl-row bl-energy" data-row="energy"${openRows.has("energy") ? " open" : ""}><summary data-key="row-energy"><b>How we estimate energy</b><span>${e.off ? esc(e.why) : `About ${e.daily.toLocaleString()} kcal a day, assuming light activity`}</span></summary>
    <ul class="bl-lines">${e.off ? `<li class="bl-meta">${esc(e.why)} Your logs and averages above stay as they are.</li>` : `
      <li><span class="bl-l">Estimated resting burn (BMR)</span><span class="bl-v">${esc(`${e.restingShown.toLocaleString()} kcal a day`)}</span><small class="bl-why">${e.formula === "katch" ? `Katch–McArdle equation, which predicts resting energy from fat-free mass: ${esc(`${e.lean.kg} kg`)} from your scale on ${esc(short(e.lean.date))} (370 + 21.6 × fat-free kg). Used while a scan is under ${LEAN_FRESH_DAYS} days old.` : `Mifflin–St Jeor equation, which predicts resting energy from ${esc(`${e.kg.toFixed(1)} kg`)} (this period's average), your height, age ${e.age} and sex.${e.caveat ? ` ${esc(e.caveat)}` : ""}`}</small></li>
      ${e.scaleBmr != null ? `<li><span class="bl-l">Your scale's own BMR</span><span class="bl-v">${esc(`${e.scaleBmr.toLocaleString()} kcal a day`)}</span><small class="bl-why">The figure printed on the scale's report: a device estimate, shown on its own and never averaged with the formula.</small></li>` : ""}
      <li><span class="bl-l">Light-activity day</span><span class="bl-v">${esc(`about ${e.daily.toLocaleString()} kcal`)}</span><small class="bl-why">Resting burn × ${e.factor}, the app's own light-activity assumption, rounded to 10 kcal. Assumes light activity: actual needs may differ on training days. It isn't fitted to you.</small></li>
      <li><span class="bl-l">Watch total, separately</span><span class="bl-v">${esc(a.burn.value != null ? `${a.burn.value.toLocaleString()} kcal a day` : "None typed")}</span><small class="bl-why">${a.burn.value != null ? `Average of ${plural(a.burn.n, "day")} typed from a watch: a device estimate, shown on its own and never averaged with the formula.` : "Type a watch total in the check-in to see it here."}</small></li>`}
      <li class="bl-meta">No targets or advice: these describe, they don't prescribe.</li></ul></details>`;
  return `<section class="panel bl-know" aria-labelledby="blKnowTitle">
    <div class="hhead"><h3 class="g-h" id="blKnowTitle">What we know so far</h3><span class="note">${esc(r.from === r.to ? short(r.from) : range(r.from, r.to))}${pick ? "" : v.life.window?.label ? ` · ${esc(v.life.window.label)}` : ""}</span></div>
    ${first ? `<p class="note">No records in these days yet. ${mine ? "Log a weight, a meal, a workout or a check-in and it shows here." : ""}</p>` : ""}
    ${r.unloaded.length ? `<p class="note bl-warn">Earlier history isn't loaded: ${esc(range(r.unloaded[0], r.unloaded.at(-1)))} isn't counted.</p>` : ""}
    ${body}${nut}${act}${rec}${energy}
    <p class="note bl-fine">Coverage says how many days have a reading. It isn't accuracy and it isn't a health score.</p>
  </section>`;
}

// ---------- recent days, and choosing a period ----------
function daysHtml(v, r, mine, pid) {
  const def = v.life.window, cur = pick || (def ? { days: def.days, asOf: def.to } : { days: 7, asOf: addDays(v.today, -1) });
  const earliest = addDays(v.loadedFrom || addDays(v.today, -380), cur.days - 1);
  const dates = [];
  for (let d = cur.asOf, i = 0; i < cur.days; d = addDays(d, -1), i++) dates.push(d);
  const chips = [[null, def?.label || "Default"], [7, "7 days"], [14, "14 days"], [28, "28 days"]];
  const isOn = (k) => (k == null ? !pick : !!pick && pick.days === k);
  return `<section class="panel bl-days" aria-labelledby="blDaysTitle">
    <div class="hhead"><h3 class="g-h" id="blDaysTitle">Recent days</h3><span class="note">${esc(range(dates.at(-1), dates[0]))}</span></div>
    <div class="chips bl-chips" role="group" aria-label="Period">${chips.map(([k, label]) => `<button type="button" class="chip" data-bl="period" data-days="${k ?? ""}" data-key="period-${k ?? "def"}" aria-pressed="${isOn(k)}">${esc(label)}</button>`).join("")}</div>
    <div class="bl-step"><button type="button" class="mini" data-bl="earlier" data-key="earlier"${addDays(cur.asOf, -cur.days) < earliest ? " disabled" : ""}>‹ Earlier</button>
      <button type="button" class="mini" data-bl="later" data-key="later"${cur.asOf >= addDays(v.today, -1) ? " disabled" : ""}>Later ›</button></div>
    <ul class="bl-list">${dates.map((d) => {
      const day = v.map.get(d), bits = dayBits(day), miss = missingOn(day).filter((x) => x !== "anything");
      const loaded = !v.loadedFrom || d >= v.loadedFrom;
      return `<li><div class="g-grow"><b>${esc(fmt(d, { weekday: "short", day: "numeric", month: "short" }))}</b>
          <small>${!loaded ? "Earlier history isn't loaded" : bits.length ? esc(bits.join(" · ")) : "No records"}${loaded && day && miss.length ? ` <span class="bl-miss">· no ${esc(miss.map((x) => MISS[x]).join(", "))}</span>` : ""}${isPending(pid, d) ? ` <span class="bl-sync">· waiting to sync</span>` : ""}</small></div>
        ${loaded ? `<button type="button" class="mini" data-bl="day" data-date="${d}" data-key="day-${d}" aria-label="${mine ? "Edit" : "View"} ${esc(fmt(d, { weekday: "long", day: "numeric", month: "long" }))}">${mine ? "Edit" : "View"}</button>` : ""}</li>`;
    }).join("")}</ul>
  </section>`;
}

async function pageClick(ev) {
  const b = ev.target.closest("[data-bl]"); if (!b) return;
  const pid = me(), act = b.dataset.bl;
  if (act === "check-today") { openHealthCheckin(b); return; }
  if (act === "day") { openCheckin({ person: pid, date: b.dataset.date, opener: b, origin: "#baseline", field: b.dataset.field || null }); return; }
  if (act === "start") {
    if (!own(pid)) return;
    if (sinceOf(pid) === undefined) { toast("Still loading. Try again in a moment."); return; }
    b.disabled = true;
    try { await startWeek(pid); } catch (_) { b.disabled = false; }
    return;
  }
  const v = view(pid), def = v.life.window, cur = pick || (def ? { days: def.days, asOf: def.to } : { days: 7, asOf: addDays(v.today, -1) });
  if (act === "period") { const n = Number(b.dataset.days); pick = n ? { days: n, asOf: cur.asOf } : null; }
  if (act === "earlier") pick = { days: cur.days, asOf: addDays(cur.asOf, -cur.days) };
  if (act === "later") { const y = addDays(v.today, -1), to = addDays(cur.asOf, cur.days); pick = to >= y ? (def && def.to === y && def.days === cur.days ? null : { days: cur.days, asOf: y }) : { days: cur.days, asOf: to }; }
  drawPage(pid);
}
