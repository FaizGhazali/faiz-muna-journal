// Health's "Fitness Match" card (#healthMatch, between Body composition and Movement): today's animal for whoever
// "For" shows, from their own runs in the last 28 days (logic/match.js). Worked out when drawing; nothing is stored.
// The journey (journeyui.js on the Fitness detail page) reads the same replay through matchFor().
import { journey, ageFrom, cover, animalOf } from "../../logic/match.js";
import { ageOn } from "../../logic/runweight.js";
import { clock } from "../../logic/fitness.js";
import { canEdit, selfId } from "../../core/owner.js";
import { esc, fmt, today } from "../../core/util.js";

const COVER_KM = [1, 3, 5];
let source = () => ({ state: "loading", rows: [] }), people = () => [];
let coverKm = 1; // the picked "What you could cover" distance, in memory
const cache = new Map(); // pid → { key, j }

export function initMatch(o) { ({ source, people } = o); }

export const sceneUrl = (level) => `/assets/fitness/${animalOf(level).id}.svg`;
const day = (d) => fmt(d, { day: "numeric", month: "short" });
const km1 = (v) => (Math.round(v * 10) / 10).toLocaleString("en", { maximumFractionDigits: 1 });
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// { state: loading | failed | ready, j?, p? }. The replay runs again only when a run, the profile or the day changed.
export function matchFor(pid) {
  const s = source(pid), p = people().find((x) => x.id === pid);
  if (!p || s.state !== "ready") return { state: s.state === "failed" ? "failed" : "loading" };
  const key = [today(), p.born || "", p.age || "", ...s.rows.map((r) => [r.id, r.date, r.kind, r.km, r.secs, r.hr, r.hrMax, r.hrr, r.pace, r.effort, r.deleted ? 1 : 0].join(":"))].join("|");
  const hit = cache.get(pid);
  if (hit?.key === key) return { state: "ready", j: hit.j, p };
  const j = journey(s.rows, pid, today(), ageFrom(p, ageOn));
  cache.set(pid, { key, j });
  return { state: "ready", j, p };
}
export const resetMatch = () => cache.clear();

// The actual profile age, said apart from the score (there is no fitness age: no validated method yet).
export function ageLine(p) {
  const a = p.born ? ageOn(p.born, today())?.years : null;
  if (a != null) return `Age ${a}, from the birth date.`;
  if (Number.isInteger(p.age) && p.age > 0) return `Age ${p.age}, from the profile.`;
  return `No age added, so 35 is assumed for maximum heart rate.`;
}

function missing(s) {
  const bits = [];
  if (s.neededDays) bits.push(`${plural(s.neededDays, "more run day")}`);
  if (s.neededHR) bits.push(`${plural(s.neededHR, "more run")} with heart rate`);
  return bits.length ? `Needs ${bits.join(" and ")} in the last 28 days.` : "";
}

export function matchCardHtml(p) {
  const m = matchFor(p.id), mine = canEdit(p.id), whose = p.id === selfId() ? "Your" : `${esc(p.name)}'s`;
  const head = `<div class="hhead"><h2 class="g-h">Fitness Match</h2><a class="link" href="#fitness/${encodeURIComponent(p.id)}/journey">My journey</a></div>`;
  if (m.state === "loading") return `${head}<p class="note">Loading runs…</p>`;
  if (m.state === "failed") return `${head}<p class="note">Runs couldn't load, so there's no rating to show. It'll try again when the connection is back.</p>`;
  const { j } = m, s = j.current, rated = s.level !== null;
  const lastRated = rated ? s : [...j.history].reverse().find((x) => x.level !== null) || null;
  const show = lastRated?.level || 1, high = j.high ? animalOf(j.high).name : null;
  const scene = `<div class="fm-scene${rated ? "" : " off"}"><img class="fm-art" src="${sceneUrl(show)}" alt="" width="380" height="157" decoding="async">
    <div class="fm-text"><p class="fm-eye">${whose} animal</p>
      ${rated ? `<p class="fm-name">${esc(s.animal)}</p><p class="fm-lvl">Level ${s.level} · ${s.score} points</p>`
        : `<p class="fm-name">${lastRated ? "Resting" : "Not rated yet"}</p><p class="fm-lvl">No recent rating</p>`}</div></div>`;
  const prog = rated ? `<div class="g-prog" role="img" aria-label="${s.progress}% of level ${s.level}"><span style="width:${s.progress}%"></span></div>
    <p class="note">${s.level === 10 ? "Highest level reached." : `${s.remaining} ${s.remaining === 1 ? "point" : "points"} to ${esc(s.next)}.`}${high && j.high > s.level ? ` Highest so far: ${esc(high)} (level ${j.high}).` : ""}</p>`
    : `<p class="note">${esc(missing(s))}${lastRated ? ` Last rated ${esc(lastRated.animal)} (${lastRated.score}) on ${esc(day(lastRated.date))}.` : ""}${high ? ` Every animal ${mine ? "you've" : "they've"} unlocked stays.` : ""}</p>`;
  const win = s.km > 0 ? `<p class="note">Last 28 days: ${plural(s.runs.length, "run")} on ${plural(s.days, "day")} · ${km1(s.km)} km · ${clock(s.pace)} /km average</p>` : `<p class="note">No runs in the last 28 days.</p>`;
  const c = cover(s, coverKm);
  const coverBox = c ? `<div class="fm-cover"><p class="g-h">What ${mine ? "you" : esc(p.name)} could cover</p>
      <div class="g-switch" role="group" aria-label="Distance">${COVER_KM.map((k) => `<button type="button" data-fm-km="${k}" aria-pressed="${k === coverKm}">${k} km</button>`).join("")}</div>
      <p class="fm-est"><b>About ${clock(c.secs)}</b> · ${km1(c.laps)} laps of a 400 m track</p>
      <p class="note">An estimate at the last 28 days' average speed${c.beyond ? `, and longer than the longest run (${km1(s.longest)} km), so a stretch` : ""}.</p></div>` : "";
  return `${head}${scene}${prog}${win}${coverBox}
    <p class="note fm-age">${esc(ageLine(m.p))} Fitness age isn't shown: there's no checked way to work it out yet. Points are a game scale, not an age or a target.</p>`;
}

// One listener: the distance chips redraw only this card.
export function wireMatch(el, redraw) {
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-fm-km]"); if (!b) return;
    coverKm = Number(b.dataset.fmKm);
    redraw();
    el.querySelector(`[data-fm-km="${coverKm}"]`)?.focus();
  });
}
