// The Running plan's Progress page: consistency, distance, pace and heart rate, load, the race and milestones.
// Everything is worked out from the workouts and sessions when drawing (logic/training.js), never stored, so a
// corrected or deleted workout changes it straight away. Bars are plain HTML in the chart colours (--s1, --s2).
import { weekSeries, loadJump, paceTrend, hrrTrend, zoneMix, raceView, milestones } from "../../logic/training.js";
import { clock, perBeat } from "../../logic/fitness.js";
import { esc, fmt } from "../../core/util.js";
import { day, paceText } from "./trainhtml.js";

const WEEKS = 8;
const short = (d) => fmt(d, { day: "numeric", month: "short" });

function bars(rows, max, label) {
  // A week with nothing to show is "–" on a dashed track (never drawn as a zero), like Fuel's empty months.
  return `<ol class="tr-bars" aria-label="${esc(label)}">${rows.map((r) => `<li${r.none ? ` class="is-none" aria-label="${esc(r.label)}: nothing logged"` : ""}><span class="tr-bar">${r.parts.map((p) => `<i style="height:${max ? (p.v / max) * 100 : 0}%;background:var(${p.c})" title="${esc(p.t)}"></i>`).join("")}</span><b>${esc(r.none ? "–" : r.top)}</b><small>${esc(r.label)}</small></li>`).join("")}</ol>`;
}

// Rest days kept: a planned rest day with nothing harder than a walk on it. Only weeks that had one.
function restHtml(weeks, sessions, workouts, today) {
  const rests = sessions.filter((s) => s.type === "rest" && s.date < today && s.date >= weeks[0].from);
  if (!rests.length) return "";
  const kept = rests.filter((s) => !workouts.some((x) => x.date === s.date && x.kind !== "walk")).length;
  return `<p class="note">Rest days kept: <b>${kept} of ${rests.length}</b>. Rest is when the training turns into fitness.</p>`;
}

// Body composition through the plan (raceBody() in logic/body.js): the scan at the start against the latest. Describes only.
function bodyHtml(b, start) {
  const unit = (r) => (r.unit === "%" ? "%" : r.unit === "level" || !r.unit ? "" : ` ${r.unit.replace(" (≈ L)", "")}`);
  const ch = (r) => (r.change == null ? "" : `${r.change > 0 ? "+" : r.change < 0 ? "−" : "±"}${Math.abs(r.change)}${r.unit === "%" ? " points" : unit(r)}`);
  if (!b) return `<h3>Body composition</h3><p class="note">Add your smart scale's report with a weigh-in (<a href="#health">Health</a>) to follow body fat and muscle from the start of the plan to race day.</p>`;
  return `<h3>Body composition ${b.single ? "so far" : "through the plan"}</h3>
    <table class="tr-table"><thead><tr><th>From your scale</th>${b.single ? "" : `<th>${esc(short(b.from))}</th>`}<th>${esc(short(b.to))}</th>${b.single ? "" : "<th>Change</th>"}</tr></thead><tbody>
    ${b.rows.map((r) => `<tr><td>${esc(r.label)}</td>${b.single ? "" : `<td>${r.from == null ? "–" : esc(`${r.from}${unit(r)}`)}</td>`}<td>${esc(`${r.to}${unit(r)}`)}</td>${b.single ? "" : `<td>${esc(ch(r) || "–")}</td>`}</tr>`).join("")}</tbody></table>
    <p class="note">${b.single ? "One scan so far. Another one later in the plan shows the change." : `${b.beforeStart ? "Your last scan before the plan began" : `Your first scan after the plan began on ${esc(short(start))}`}, against the latest.`} Home scales move with water, food and time of day, so scan the same way each time.</p>`;
}

export function statsHtml({ workouts, sessions, custom, plan, today, body = null }) {
  const weeks = weekSeries(workouts, sessions, today, WEEKS, custom), jump = loadJump(weeks);
  const planned = weeks.reduce((a, w) => a + w.planned, 0), done = weeks.reduce((a, w) => a + w.done, 0), missed = weeks.reduce((a, w) => a + w.missed, 0);
  const due = weeks.reduce((a, w) => a + (w.rate == null ? 0 : w.done + w.missed + w.skipped), 0);
  const kmMax = Math.max(...weeks.map((w) => w.km), 0);
  const paces = paceTrend(workouts).slice(-10).reverse(), hrr = hrrTrend(workouts), zones = zoneMix(workouts);
  const race = plan ? raceView(plan.goal, workouts, today) : null, ms = milestones(workouts, sessions, today, custom);
  const tile = (v, l) => `<div class="tile"><b>${v}</b><span>${l}</span></div>`;
  return `<section class="panel" aria-labelledby="tsC"><p class="eyebrow">Training consistency</p><h2 id="tsC">Planned vs done, last ${WEEKS} weeks</h2>
    <div class="tiles">${tile(due ? `${Math.round((done / due) * 100)}%` : "–", "of sessions due were done")}${tile(done, "done")}${tile(missed, "missed")}${tile(planned, "planned")}</div>
    ${bars(weeks.map((w) => ({ label: short(w.from), none: w.rate == null, top: w.rate == null ? "" : `${w.rate}%`, parts: [{ v: w.rate || 0, c: "--s1", t: `${w.done} of ${w.planned} done` }] })), 100, "Share of planned sessions done each week")}
    <p class="note">This is your own consistency, not a fitness score. Optional sessions and rest days don't count.</p></section>

  <section class="panel" aria-labelledby="tsD"><p class="eyebrow">Endurance</p><h2 id="tsD">Distance each week</h2>
    ${bars(weeks.map((w) => ({ label: short(w.from), none: !w.km, top: w.km ? `${w.km}` : "", parts: [{ v: w.runKm, c: "--s1", t: `Running ${w.runKm} km` }, { v: w.walkKm, c: "--s2", t: `Walking ${w.walkKm} km` }] })), kmMax, "Kilometres each week, running and walking")}
    <p class="tr-key"><span><i style="background:var(--s1)"></i>Running and run-walk</span><span><i style="background:var(--s2)"></i>Walking</span></p>
    <table class="tr-table"><thead><tr><th>Week of</th><th>Run km</th><th>Walk km</th><th>Longest in one go</th><th>Time</th></tr></thead><tbody>
    ${weeks.slice().reverse().map((w) => `<tr><td>${esc(short(w.from))}</td><td>${w.runKm}</td><td>${w.walkKm}</td><td>${w.longest || "–"}</td><td>${w.secs ? clock(w.secs) : "–"}</td></tr>`).join("")}</tbody></table>
    <p class="note">"Longest in one go" is your longest single session. Four walks of 1 to 1.5 km add up to 5 km for the day, but the longest in one go is still 1.5 km.</p></section>

  <section class="panel" aria-labelledby="tsH"><p class="eyebrow">Heart and pace</p><h2 id="tsH">Recent runs</h2>
    ${paces.length ? `<table class="tr-table"><thead><tr><th>Day</th><th>km</th><th>Pace</th><th>Avg HR</th><th>m per beat</th></tr></thead><tbody>${paces.map((p) => `<tr><td>${esc(short(p.date))}</td><td>${p.km}</td><td>${esc(paceText(p.pace))}</td><td>${p.hr || "–"}</td><td>${p.hr ? perBeat({ pace: p.pace, hr: p.hr }).toFixed(2) : "–"}</td></tr>`).join("")}</tbody></table>
      <p class="note">Metres per heartbeat going up at the same easy effort is a good sign. Heat, sleep and hills move it too, so look at the trend, not one run.</p>` : `<p class="note">No runs yet.</p>`}
    ${hrr.length > 1 ? `<h3>Heart-rate recovery</h3>${bars(hrr.slice(-10).map((h) => ({ label: short(h.date), top: `${h.hrr}`, parts: [{ v: h.hrr, c: "--s1", t: `${h.hrr} bpm` }] })), Math.max(...hrr.map((h) => h.hrr)), "Heart-rate recovery after each run, beats per minute")}<p class="note">Beats per minute your heart dropped after stopping (higher is better)${hrr.length > 10 ? `, the last 10 of ${hrr.length}` : ""}. Only runs of a similar distance are compared.</p>` : ""}
    <h3>Heart-rate zones</h3>${zones ? `<p>${zones.map((z, i) => `Zone ${i + 1}: <b>${z}%</b>`).join(" · ")}</p>` : `<p class="note">Zone times aren't read from COROS pictures yet, so nothing to show.</p>`}
    <p class="note">Your fitness score on the Weight page uses these runs too (pace against heart rate). It is an estimate, not a lab test.</p></section>

  <section class="panel" aria-labelledby="tsL"><p class="eyebrow">Training load</p><h2 id="tsL">How fast it's growing</h2>
    ${jump ? `<p class="viewonly" role="note">The week of ${esc(day(jump.from))} was ${jump.pct}% more time than the three weeks before. Big jumps are when niggles start: keep the next week steady.</p>` : `<p>No sudden jumps lately.</p>`}
    ${weeks.some((w) => w.hload) ? `${bars(weeks.map((w) => ({ label: short(w.from), none: !w.hload, top: `${w.hload || ""}`, parts: [{ v: w.hload || 0, c: "--s1", t: `Heart-rate load ${w.hload}` }] })), Math.max(...weeks.map((w) => w.hload || 0)), "Heart-rate load each week")}<p class="note">Heart-rate load each week: minutes in each heart-rate zone, zone 1 counting 1 a minute up to zone 5 counting 5. The app works it out itself, so it won't match COROS's training load. "–" = no workout with heart-rate zones that week.${weeks.some((w) => w.noZones) ? " Workouts without zones (older pictures, typed by hand) aren't counted." : ""}</p>` : weeks.some((w) => w.load) ? `${bars(weeks.map((w) => ({ label: short(w.from), none: !w.load, top: `${w.load || ""}`, parts: [{ v: w.load || 0, c: "--s1", t: `Load ${w.load}` }] })), Math.max(...weeks.map((w) => w.load || 0)), "COROS training load each week")}<p class="note">COROS training load each week. "–" = no load read that week.</p>` : `<p class="note">No COROS training load read yet.</p>`}
    ${restHtml(weeks, sessions, workouts, today)}</section>

  ${race ? `<section class="panel" aria-labelledby="tsR"><p class="eyebrow">Race</p><h2 id="tsR">${esc(race.name)}, ${race.km} km</h2>
    <div class="tiles">${tile(race.daysLeft == null ? "–" : race.daysLeft, race.daysLeft == null ? "no race day yet" : "days to go")}${tile(race.longest ? `${race.longest} km` : "–", "longest in 4 weeks")}${tile(race.best ? `${race.best} km` : "–", "longest ever")}${tile(race.cutoff ? esc(race.cutoff) : "–", "cut-off (your note)")}</div>
    ${race.estimate.secs ? `<p>Estimated finish: <b>about ${clock(race.estimate.secs)}</b> <small>(an estimate from your ${race.estimate.from.km} km session on ${esc(short(race.estimate.from.date))}, not a promise)</small></p>` : `<p class="note">No finish estimate yet. ${esc(race.estimate.why)} A short run's pace says little about ${race.km} km.</p>`}
    ${bodyHtml(body, plan.start)}</section>` : ""}

  <section class="panel" aria-labelledby="tsM"><p class="eyebrow">Milestones</p><h2 id="tsM">What you've done</h2>
    ${ms.length ? `<ul class="tr-ms">${ms.map((m) => `<li><b>${esc(m.label)}</b> <small>${esc(day(m.date))}</small></li>`).join("")}</ul>` : `<p class="note">Your first run will be the first one.</p>`}</section>`;
}
