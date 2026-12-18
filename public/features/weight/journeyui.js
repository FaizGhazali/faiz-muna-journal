// "My journey" on the Fitness detail page (#fdJourney, above the graphs): the ten animals, a dated score line, a
// month / year filter and the timeline, for the person the page shows. Read-only and worked out from their runs each
// time (matchFor() in features/grow/matchui.js), so nothing is saved and a corrected run corrects the story.
// A milestone opens in place with its exact 28 days and a comparison; one open at a time.
import { collection, periodSummary, compare, stateOn, animalOf, windowStart } from "../../logic/match.js";
import { clock } from "../../logic/fitness.js";
import { matchFor, sceneUrl, ageLine } from "../grow/matchui.js";
import { selfId } from "../../core/owner.js";
import { $, esc, fmt, today } from "../../core/util.js";

let pid = null, period = "all", open = null, against = "today"; // open = the date whose 28 days are shown
const day = (d) => fmt(d, { day: "numeric", month: "short", year: "numeric" });
const short = (d) => fmt(d, { day: "numeric", month: "short" });
const km1 = (v) => (Math.round(v * 10) / 10).toLocaleString("en", { maximumFractionDigits: 1 });
const one = (v) => (Math.round(v * 10) / 10).toFixed(1);
const plural = (n, w, many = w + "s") => `${n} ${n === 1 ? w : many}`;
const signed = (v, unit = "") => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${km1(Math.abs(v))}${unit}`;

export function initJourney() {
  const el = $("fdJourney");
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-fj]"); if (!b) return;
    const act = b.dataset.fj;
    if (act === "open") { open = open === b.dataset.date ? null : b.dataset.date; against = "today"; draw(); $("fdJourney").querySelector(`[data-fj=open][data-date="${b.dataset.date}"]`)?.focus(); return; }
    if (act === "close") { const d = open; open = null; draw(); $("fdJourney").querySelector(`[data-fj=open][data-date="${d}"]`)?.focus(); return; }
    if (act === "text" || act === "json") exportJourney(act);
  });
  el.addEventListener("change", (ev) => {
    if (ev.target.id === "fjPeriod") { period = ev.target.value; draw(); $("fjPeriod")?.focus(); }
    if (ev.target.id === "fjAgainst") { against = ev.target.value; draw(); $("fjAgainst")?.focus(); }
  });
}

// Called by fitdetail's draw() with the person shown.
export function drawJourney(personId) {
  if (personId !== pid) { pid = personId; period = "all"; open = null; }
  draw();
}

function draw() {
  const el = $("fdJourney"), m = matchFor(pid);
  if (!el || !pid) return;
  const mine = pid === selfId(), name = m.p?.name || "";
  const head = `<p class="eyebrow">Fitness Match</p><h2 id="fjTitle">${mine ? "My journey" : `${esc(name)}'s journey`}</h2>`;
  if (m.state !== "ready") { el.innerHTML = `${head}<p class="note">${m.state === "failed" ? "Runs couldn't load, so the journey can't be worked out right now." : "Loading runs…"}</p>`; return; }
  const { j } = m;
  if (!j.history.some((s) => s.km > 0)) { el.innerHTML = `${head}<p class="note">No runs yet. The journey starts with the first rating: three run days with heart rate inside 28 days.</p>`; return; }
  const rows = j.history.flatMap((s) => s.runs); // every source run the replay saw, each once below
  const [from, to] = range(j);
  const sum = periodSummary(j, uniq(rows), from, to);
  el.innerHTML = `${head}
    <p class="note">Worked out from ${mine ? "your" : `${esc(name)}'s`} runs every time this page opens, back to the first one, so a corrected run corrects the story. Nothing extra is saved. ${esc(ageLine(m.p))}</p>
    ${animalsHtml(j)}
    ${lineHtml(j)}
    <div class="fj-filter"><label for="fjPeriod">Show</label><select id="fjPeriod">${periods(j).map(([v, l]) => `<option value="${v}"${v === period ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
    ${summaryHtml(sum)}
    <h3 class="fj-h">Timeline</h3>
    ${timelineHtml(j, from, to)}
    <div class="actions fj-export"><button type="button" class="mini" data-fj="text">Download timeline</button><button type="button" class="mini" data-fj="json">Download as JSON</button></div>`;
}
const uniq = (runs) => [...new Map(runs.map((r) => [r.id, { ...r, person: pid }])).values()];

// ---------- the ten animals ----------
const STATE = { now: "Now", reached: "Reached", crossed: "Crossed", locked: "Locked" };
function animalsHtml(j) {
  return `<ol class="fj-animals">${collection(j).map((a) => {
    const first = a.unlock ? a.unlock.date : null;
    return `<li class="fj-animal is-${a.state}">
      <img src="${sceneUrl(a.level)}" alt="" width="380" height="157" loading="lazy" decoding="async">
      <p><b>${esc(a.name)}</b> <span class="c-status">${STATE[a.state]}</span></p>
      <p class="note">Level ${a.level}</p>
      ${first ? `<dl><div><dt>${a.state === "crossed" ? "Crossed" : "First reached"}</dt><dd>${esc(short(a.firstReached || first))}</dd></div>${a.best ? `<div><dt>Best</dt><dd>${a.best.score}</dd></div>` : ""}${a.lastSeen ? `<div><dt>Last seen</dt><dd>${a.lastSeen === today() ? "today" : esc(short(a.lastSeen))}</dd></div>` : ""}</dl>
        <button type="button" class="link" data-fj="open" data-date="${esc(first)}">See the 28 days</button>` : ""}
    </li>`;
  }).join("")}</ol>`;
}

// ---------- the dated score line: steps between key dates, a gap while unrated ----------
function lineHtml(j) {
  const h = j.history, first = h.find((s) => s.km > 0)?.date || h[0].date, last = j.through;
  const L = 28, R = 312, T = 10, B = 120, span = Math.max(1, (Date.parse(last) - Date.parse(first)) / 864e5);
  const X = (d) => L + ((Date.parse(d) - Date.parse(first)) / 864e5 / span) * (R - L), Y = (v) => B - (v / 100) * (B - T);
  const segs = [];
  h.forEach((s, i) => {
    if (s.level === null || s.date < first) return;
    const x1 = X(s.date), x2 = X(i + 1 < h.length ? h[i + 1].date : last);
    segs.push(`M${x1.toFixed(1)} ${Y(s.score).toFixed(1)}H${Math.max(x1 + 1.5, x2).toFixed(1)}`);
  });
  const dots = j.unlocks.filter((u, i, all) => all.findIndex((v) => v.date === u.date) === i).map((u) => `<circle cx="${X(u.date).toFixed(1)}" cy="${Y(stateOn(j, u.date).score).toFixed(1)}" r="3.5" class="fj-dot"/>`).join("");
  const label = j.events.filter((e) => e.score != null).map((e) => `${short(e.date)} ${e.score}`).join(", ");
  return `<svg class="fj-line" viewBox="0 0 320 140" role="img" aria-label="Score over time: ${esc(label)}">
    ${[0, 50, 100].map((v) => `<path d="M${L} ${Y(v)}H${R}" class="g-axis"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join("")}
    ${[10, 20, 30, 40, 60, 70, 80, 90].map((v) => `<path d="M${L} ${Y(v)}H${R}" class="fj-band"/>`).join("")}
    <path d="${segs.join("")}" class="fj-step"/>${dots}
    <text x="${L}" y="136">${esc(short(first))}</text><text x="${R}" y="136" text-anchor="end">Today</text></svg>
    <p class="note">Score at the end of each day. A gap is a stretch with no rating (not enough runs in 28 days); nothing is filled in.</p>`;
}

// ---------- month and year filter ----------
function periods(j) {
  const first = j.history.find((s) => s.km > 0)?.date || j.through, out = [["all", "All time"]];
  const years = new Set(), months = [];
  for (let d = j.through.slice(0, 7); d >= first.slice(0, 7); d = prevMonth(d)) { months.push(d); years.add(d.slice(0, 4)); }
  for (const y of years) out.push([y, y]);
  for (const mo of months) out.push([mo, fmt(mo + "-01", { month: "long", year: "numeric" })]);
  if (!out.some(([v]) => v === period)) period = "all";
  return out;
}
const prevMonth = (m) => { const [y, mo] = m.split("-").map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`; };
function range(j) {
  if (period === "all") return ["0000-01-01", j.through];
  if (period.length === 4) return [`${period}-01-01`, `${period}-12-31` > j.through ? j.through : `${period}-12-31`];
  const [y, mo] = period.split("-").map(Number), end = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
  return [`${period}-01`, end > j.through ? j.through : end];
}
function summaryHtml(s) {
  const cell = (t, v) => `<div><dt>${t}</dt><dd>${v}</dd></div>`;
  return `<dl class="fj-sum">
    ${cell("First rated", s.firstRated ? `${s.firstRated.score} · ${esc(s.firstRated.animal)}` : "–")}
    ${cell("Last rated", s.lastRated ? `${s.lastRated.score} · ${esc(s.lastRated.animal)}` : "–")}
    ${cell("Highest", s.highest ? `${s.highest.score} on ${esc(short(s.highest.date))}` : "–")}
    ${cell("New animals", s.newAnimals.length ? esc(s.newAnimals.map((u) => u.animal).join(", ")) : "None")}
    ${cell("Distance", s.runs ? `${km1(s.km)} km · ${plural(s.runs, "run")}` : "No runs")}
  </dl>`;
}

// ---------- timeline: events, first unlocks and personal bests, newest first ----------
function items(j) {
  const out = [];
  for (const e of j.events) {
    const got = j.unlocks.filter((u) => u.date === e.date), crossed = got.filter((u) => u.crossed).map((u) => u.animal);
    const to = e.to ? animalOf(e.to).name : null;
    let text;
    if (e.type === "first") text = `First rating: ${to} (${e.score}).${crossed.length ? ` Unlocked ${crossed.join(", ")} on the way.` : ""}`;
    else if (e.type === "up") text = got.length ? `Up to ${to} (${e.score}), a new animal.${crossed.length ? ` Crossed ${crossed.join(", ")}.` : ""}` : `Back up to ${to} (${e.score}).`;
    else if (e.type === "down") text = `Down to ${to} (${e.score}).${j.landed[e.to] === e.date && j.unlocks.find((u) => u.level === e.to)?.date !== e.date ? ` The first time landing on ${to}.` : ""} Earned animals stay.`;
    else if (e.type === "paused") text = "No recent rating: fewer than three run days or heart-rate runs in 28 days. Everything earned stays.";
    else text = `Rated again: ${to} (${e.score}).`;
    out.push({ date: e.date, kind: e.type, text, rated: e.score != null });
  }
  for (const b of j.bests.slice(1)) if (!j.events.some((e) => e.date === b.date)) out.push({ date: b.date, kind: "best", text: `New best score: ${b.score} (${stateOn(j, b.date).animal}).`, rated: true });
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
function timelineHtml(j, from, to) {
  const list = items(j).filter((i) => i.date >= from && i.date <= to);
  if (!list.length) return `<p class="note">Nothing changed in this stretch.</p>`;
  return `<ol class="fj-time">${list.map((i) => `<li class="fj-ev is-${i.kind}">
      <p class="fj-when">${esc(day(i.date))}${i.date === j.through ? " · today, so far" : ""}</p>
      <p>${esc(i.text)}</p>
      ${i.rated || i.kind === "paused" ? `<button type="button" class="link" data-fj="open" data-date="${esc(i.date)}" aria-expanded="${open === i.date}">${open === i.date ? "Hide the 28 days" : "See the 28 days"}</button>` : ""}
      ${open === i.date ? detailHtml(j, i.date) : ""}</li>`).join("")}</ol>
    ${open && !list.some((i) => i.date === open) ? `<div class="fj-ev">${detailHtml(j, open)}</div>` : ""}`;
}

// ---------- one milestone's exact 28 days, compared with today or another milestone ----------
function detailHtml(j, date) {
  const s = stateOn(j, date); if (!s) return "";
  const others = [...new Set(items(j).filter((i) => i.rated && i.date !== date).map((i) => i.date))];
  const other = against === "today" ? j.current : stateOn(j, against) || j.current;
  const c = compare(s, other);
  const p = s.parts;
  const breakdown = p ? `<p class="note">Efficiency ${one(p.efficiency)} of 60 · distance ${one(p.distance)} of 25 · consistency ${one(p.consistency)} of 15 → ${s.score} (rounded down once).</p>` : `<p class="note">Not rated: ${s.neededDays ? plural(s.neededDays, "more run day") : ""}${s.neededDays && s.neededHR ? " and " : ""}${s.neededHR ? `${plural(s.neededHR, "more run")} with heart rate` : ""} needed.</p>`;
  const runs = s.runs.length ? `<details class="fj-runs"><summary>${plural(s.runs.length, "run")} in these 28 days</summary><table><thead><tr><th>Day</th><th>km</th><th>Time</th><th>Pace</th><th>HR</th></tr></thead><tbody>
      ${s.runs.map((r) => `<tr><td>${esc(short(r.date))}</td><td>${km1(r.km)}</td><td>${clock(r.secs)}</td><td>${clock(r.secs / r.km)}</td><td>${r.hr ?? "–"}</td></tr>`).join("")}</tbody></table></details>` : `<p class="note">No runs in these 28 days.</p>`;
  const vs = other.date === s.date ? "" : `<div class="fj-vs"><label for="fjAgainst">Compare with</label><select id="fjAgainst"><option value="today"${against === "today" ? " selected" : ""}>Today</option>${others.map((d) => `<option value="${esc(d)}"${against === d ? " selected" : ""}>${esc(day(d))}</option>`).join("")}</select>
      <p class="note">${esc(other.date === j.through ? "Today" : day(other.date))} against this: ${signed(c.km, " km")} · ${c.pace == null ? "pace –" : `${clock(Math.abs(c.pace))} /km ${c.pace < 0 ? "faster" : c.pace > 0 ? "slower" : "the same"}`} · ${signed(c.days)} run days${c.score != null ? ` · ${signed(c.score)} points` : ""}</p></div>`;
  return `<div class="fj-detail">
    <p class="g-h">${esc(day(windowStart(date)))} – ${esc(day(date))}${s.level ? ` · ${esc(s.animal)}, level ${s.level}` : ""}</p>
    <dl class="fj-sum">
      <div><dt>Distance</dt><dd>${km1(s.km)} km</dd></div>
      <div><dt>Run days</dt><dd>${s.days}</dd></div>
      <div><dt>Average pace</dt><dd>${s.pace ? `${clock(s.pace)} /km` : "–"}</dd></div>
      <div><dt>Efficiency</dt><dd>${s.median ? one(s.median) : "–"}</dd></div>
      <div><dt>Heart rate</dt><dd>${s.scored} of ${s.runs.length} runs</dd></div>
      <div><dt>Recovery</dt><dd>${s.withHrr} of ${s.runs.length} runs</dd></div>
    </dl>
    ${breakdown}
    <p class="note">Max heart rate ${s.top} bpm, from age ${s.ageUsed}${s.ageAssumed ? " (assumed: no age added)" : ""}.</p>
    ${runs}${vs}
    <button type="button" class="link" data-fj="close">Close</button></div>`;
}

// ---------- export: a readable timeline and the full replay as JSON, made on the phone ----------
function exportJourney(kind) {
  const m = matchFor(pid); if (m.state !== "ready") return;
  const { j, p } = m, stamp = today();
  const body = kind === "json"
    ? JSON.stringify({ app: "our-journal", kind: "fitness-journey", version: j.version, person: j.person, name: p.name, through: j.through, reconstructedAt: new Date().toISOString(), high: j.high, events: j.events, unlocks: j.unlocks, bests: j.bests, history: j.history }, null, 2)
    : [`${p.name}'s running journey (Fitness Match ${j.version}), worked out ${day(stamp)}`, `Highest level: ${j.high ? `${animalOf(j.high).name} (${j.high})` : "none yet"}`, "",
      ...items(j).reverse().map((i) => `${i.date}  ${i.text}`)].join("\n");
  const url = URL.createObjectURL(new Blob([body], { type: kind === "json" ? "application/json" : "text/plain" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `fitness-journey-${stamp}.${kind === "json" ? "json" : "txt"}` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
