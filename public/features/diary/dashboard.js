// Dearly's Journal (#diary): the week strip, the picked day's card, how it felt (#moodCard, drawn by moodui.js), On this
// day, recent entries, then the quieter things (check-in, stats, chapters, AI & privacy).
import { titleOf, preview, live, diaryStats, onThisDay, byDate, weekStrip, pickDraft, hasDraft, ago } from "../../logic/diary.js";
import { $, esc, fmt, today } from "../../core/util.js";
import { S, person, mine, pid, ro, selDay } from "./state.js";
import { viewOnly } from "../../core/owner.js";
import { drafts, seedDiaryDate } from "./editor.js";
import { suggestions } from "./settings.js";
import { ico } from "../../core/icons.js";
import { coverHtml, fillPhotos } from "./photos.js";
import { bookArt } from "./bookart.js";
import { rowHtml, shortDate, favMark } from "./entryrow.js";
import { keepFocus } from "./trail.js";

const RECENT = 3;

export function renderDash(fresh) {
  const host = $("diary");
  if (fresh || !$("dyHero")) {
    host.innerHTML = `<nav class="dy-week" id="dyStrip" aria-label="Pick a day"></nav>
      <section class="dy-hero" id="dyHero" aria-label="The picked day" data-nofold></section>
      <section id="dyOtd" class="dy-sec" aria-labelledby="dyOtdTitle" hidden></section>
      <section id="dyRecent" class="dy-sec" aria-labelledby="dyRecTitle"></section>
      <section id="dyMore" class="dy-sec" aria-label="More in Dearly"></section>`;
  }
  keepFocus(host, () => { paintStrip(); paintHero(); paintOtd(); paintRecent(); paintMore(); });
  fillPhotos(host);
}

function paintStrip() {
  const sel = selDay(), t = today();
  $("dyStrip").innerHTML = `${weekStrip(mine(), sel).map((d) => `<button type="button" data-dy="day" data-d="${d.date}" aria-pressed="${d.date === sel}"${d.date === t ? ` aria-current="date"` : ""}
      aria-label="${esc(fmt(d.date, { weekday: "long", day: "numeric", month: "long" }))}${d.date === t ? ", today" : ""}${d.n ? `, ${d.n} ${d.n === 1 ? "entry" : "entries"}` : ""}">
      <small>${esc(fmt(d.date, { weekday: "short" }))}</small><b>${+d.date.slice(8)}</b><i class="${d.n ? "on" : ""}" aria-hidden="true"></i></button>`).join("")}`;
}

// The picked day: nothing written = write; one entry = read it; more = the list. Another one can always be written.
function paintHero() {
  const sel = selDay(), t = today(), here = byDate(mine()).get(sel) || [], name = person()?.name || "";
  const { current, aside } = pickDraft(...drafts(), sel), other = aside.filter(hasDraft);
  const write = (label, cls) => ro() ? "" : `<button type="button" class="${cls}" data-dy="writeday">${ico("pen")} ${current ? "Continue your draft" : label}</button>`;
  const ask = sel === t ? (ro() ? `${name}'s diary` : `How was your day, ${name}?`) : ro() ? "Nothing written this day" : "What do you remember?";
  const one = here[0];
  $("dyHero").innerHTML = `<div class="dy-herotext">
      <p class="dy-eyebrow">${esc(fmt(sel, { weekday: "long", day: "numeric", month: "long" }))}${sel === t ? "" : ` <button type="button" class="dy-link" data-dy="today">Back to today</button>`}</p>
      ${!S.ready ? `<h2>${esc(ask)}</h2><p class="note" role="status">Opening ${ro() ? "the" : "your"} diary…</p>`
        : here.length === 1 ? `<h2>${esc(titleOf(one))}</h2><p class="dy-heroprev">${esc(preview(one, 90))}</p>`
        : here.length ? `<h2>${here.length} entries</h2>` : `<h2>${esc(ask)}</h2>`}
      ${!S.ready || here.length ? "" : write("Write an entry", "primary")}</div>
    ${bookArt()}
    ${here.length > 1 ? `<ul class="dy-herolist">${here.map((e) => `<li><a href="#diary/read/${esc(e.id)}">${esc(titleOf(e))}</a></li>`).join("")}</ul>` : ""}
    ${here.length ? `<div class="dy-heroacts">${here.length === 1 ? `<a class="btn primary" href="#diary/read/${esc(one.id)}">Read entry</a>` : ""}${write("Write another", here.length === 1 ? "" : "primary")}</div>` : ""}
    ${ro() ? viewOnly(pid(), "diary") : ""}
    ${other.length && !ro() ? `<p class="dy-aside">Unfinished: ${other.map((d) => `<button type="button" class="dy-link" data-dy="resume" data-d="${esc(d.date)}">${esc(shortDate(d.date))}</button>`).join("")}</p>` : ""}`;
}

function paintOtd() {
  // Lookbacks leave out what the writer hid (decision 06): S.lookback(), not the raw list.
  const host = $("dyOtd"), sel = selDay(), items = onThisDay(S.lookback().filter((e) => e.person === pid()), sel).slice(0, 3);
  host.hidden = !items.length;
  host.innerHTML = !items.length ? "" : `<h2 id="dyOtdTitle">On this day</h2>
    <div class="dy-card2">${items.map((e) => { const n = +sel.slice(0, 4) - +e.date.slice(0, 4); return `<a class="dy-otditem" href="#diary/read/${esc(e.id)}">
      ${e.cover || e.coverPhoto ? `<span class="dy-print">${coverHtml(e)}</span>` : ""}
      <span class="dy-rtext"><small>${n} ${n === 1 ? "year" : "years"} ago · ${esc(shortDate(e.date))}${favMark(e)}</small><b>${esc(titleOf(e))}</b><span class="dy-rprev">${esc(preview(e, 110))}</span></span></a>`; }).join("")}</div>`;
}

function paintRecent() {
  // The picked day's own entries are already in the card above.
  const all = live(mine()), list = [...byDate(mine()).values()].flat().filter((e) => e.date !== selDay()).slice(0, RECENT);
  const host = $("dyRecent");
  if (!S.ready) { host.innerHTML = ""; return; }
  host.innerHTML = all.length ? `<div class="dy-sechead"><h2 id="dyRecTitle">Recent entries</h2><a class="dy-link" href="#diary/memories">View all <span aria-hidden="true">→</span></a></div>
    ${list.length ? `<div class="dy-rows">${list.map((e) => rowHtml(e)).join("")}</div>` : `<p class="note">Earlier entries show here.</p>`}`
    : ro() ? `<p class="note" id="dyRecTitle">Nothing written yet.</p>`
    : `<h2 id="dyRecTitle">Your diary is waiting</h2><p class="note">No need for full sentences. A few words about your day, in English, Malay or both, is plenty.</p>`;
}

// Counting and settings: below the writing, never above it.
function paintMore() {
  const t = today(), st = diaryStats(mine(), t), n = ro() ? 0 : suggestions().length;
  $("dyMore").innerHTML = `${st.total ? `<dl class="dy-stats">
      <div><dt>Entries</dt><dd>${st.total}</dd></div><div><dt>Day streak</dt><dd>${st.streak}</dd></div>
      <div><dt>This month</dt><dd>${st.month}</dd></div><div><dt>Last written</dt><dd>${st.last ? esc(ago(st.last, t)) : "–"}</dd></div></dl>` : ""}
    <div class="dy-memlinks"><a class="btn" href="#diary/chapters">${ico("book")} Chapters</a>${ro() ? "" : `<a class="btn" href="#diary/ai">${ico("sparkle")} AI &amp; privacy${n ? `<span class="dy-badge" aria-label="${n} ${n === 1 ? "suggestion" : "suggestions"} for About you">${n}</span>` : ""}</a>`}</div>`;
}

// ---------- events (dispatched from diaryui.js) ----------
const pick = (d) => { S.sel = d && d < today() ? d : null; renderDash(); S.onDay(); };
export const actions = {
  day(b) { pick(b.dataset.d); $("dyStrip").querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true }); },
  today() { pick(null); $("dyStrip").querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true }); },
  // Write on the picked day: that day's unfinished entry comes back, another day's is set aside (editor.js), never lost.
  writeday(b) { seedDiaryDate(b.dataset.d || selDay()); location.hash = "#diary/write"; },
  resume(b) { seedDiaryDate(b.dataset.d); location.hash = "#diary/write"; },
};
