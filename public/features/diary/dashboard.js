// Dearly dashboard (#diary): welcome and stats, On this day, and the memories list (search, month, tag,
// favourites, order, "Show more").
import { PAGE, words, bodyText, titleOf, preview, live, diaryStats, onThisDay, tagsOf, filterEntries, tagStats, showTags, looksLike, holidayTags, holidayStats,
  prettyDate, ago, lineFor, greeting } from "../../logic/diary.js";
import { MOODS, isMood } from "../../logic/mood.js";
import { face } from "../../core/face.js";
import { $, esc, today, tagKey } from "../../core/util.js";
import { S, store, person, mine, pid, ro, holsOf, wantHolidays } from "./state.js";
import { viewOnly } from "../../core/owner.js";
import { draftKey } from "./editor.js";
import { suggestions } from "./settings.js";
import { ico } from "../../core/icons.js";
import { coverHtml, fillPhotos } from "./photos.js";

export function renderDash(fresh) {
  const host = $("diary"), filt = S.filt;
  if (fresh || !$("dyList")) {
    host.innerHTML = `<section class="panel paper dy-hero" id="dyHero" aria-label="Today" data-title="Dearly"></section>
      <section class="panel paper dy-otd" id="dyOtd" aria-labelledby="dyOtdTitle" hidden></section>
      <section class="panel dy-mem" aria-labelledby="dyMemTitle" data-title="Your memories">
        <div class="dy-memhead"><h2 id="dyMemTitle">${ro() ? "Memories" : "Your memories"}</h2><span class="dy-memlinks"><a class="btn mini" href="#diary/chapters">${ico("book")} Chapters</a>${ro() ? "" : `<a class="btn mini" href="#diary/ai">${ico("sparkle")} AI &amp; privacy<span class="dy-badge" id="dyBadge" hidden></span></a>`}</span></div>
        <div class="dy-tools" id="dyTools">
          <input type="search" id="dyQ" class="gsearch" placeholder="Search your diary" aria-label="Search your diary" autocomplete="off" enterkeyhint="search" value="${esc(filt.q)}">
          <div class="dy-filters">
            <label class="inline">Month <input type="month" id="dyMonth" value="${esc(filt.month)}" max="${today().slice(0, 7)}"></label>
            <select id="dyTag" aria-label="Tag"></select>
            <button type="button" class="chip" id="dyFav" aria-pressed="${filt.fav}">★ Favourites</button>
            <select id="dySort" aria-label="Order"><option value="new"${filt.sort === "new" ? " selected" : ""}>Newest first</option><option value="old"${filt.sort === "old" ? " selected" : ""}>Oldest first</option></select>
          </div>
        </div>
        <div id="dyList" class="dy-list" aria-live="polite"></div>
      </section>`;
  }
  paintHero(); paintOtd(); paintList();
}

function paintHero() {
  const p = person(), t = today(), st = diaryStats(mine(), t), pd = prettyDate(t), draft = store.get(draftKey(null), null);
  const has = draft && words(bodyText(draft.body)) + words(draft.notes) > 0;
  $("dyHero").innerHTML = `<p class="dy-day">${esc(pd.day)}</p>
    <h2 class="dy-greet">${ro() ? `${esc(p.name)}'s diary` : `${esc(greeting(new Date().getHours()))}, ${esc(p.name)}`}</h2>
    <p class="dy-date">${esc(pd.date)}</p>
    ${ro() ? "" : `<p class="dy-line">${esc(lineFor(t))}</p>`}
    ${ro() ? viewOnly(pid(), "diary") : `<div class="actions"><a class="btn primary dy-go" href="#diary/write">${has ? `${ico("pen")} Continue your draft` : `${ico("pen")} Write today's diary`}</a></div>`}
    ${st.total ? `<dl class="dy-stats">
      <div><dt>Entries</dt><dd>${st.total}</dd></div>
      <div><dt>Day streak</dt><dd>${st.streak}</dd></div>
      <div><dt>This month</dt><dd>${st.month}</dd></div>
      <div><dt>Last written</dt><dd>${st.last ? esc(ago(st.last, t)) : "–"}</dd></div>
    </dl>` : ""}`;
  const badge = $("dyBadge"), n = suggestions().length;
  if (badge) { badge.hidden = !n; badge.textContent = n; badge.setAttribute("aria-label", `${n} ${n === 1 ? "suggestion" : "suggestions"} for About you`); }
}

function paintOtd() {
  // Lookbacks leave out what the writer hid (decision 06): S.lookback(), not the raw list.
  const host = $("dyOtd"), items = onThisDay(S.lookback().filter((e) => e.person === pid()), today());
  host.hidden = !items.length;
  if (!items.length) { host.innerHTML = ""; return; }
  const yr = +today().slice(0, 4);
  host.innerHTML = `<h2 id="dyOtdTitle">On this day</h2>
    <div class="dy-otdlist">${items.slice(0, 3).map((e) => `<a class="dy-otditem" href="#diary/read/${esc(e.id)}">
      <small>${yr - +e.date.slice(0, 4) === 1 ? "A year ago" : `${yr - +e.date.slice(0, 4)} years ago`}</small>
      <b>${esc(titleOf(e))}</b><span>${esc(preview(e, 110))}</span></a>`).join("")}</div>`;
}

function paintList() {
  const host = $("dyList"); if (!host) return;
  const filt = S.filt, tags = tagsOf(mine()), hols = holidayStats(mine(), holsOf);
  wantHolidays(mine());
  // One picker for both: the writer's own tags, then the public holidays their entries fall on.
  $("dyTag").innerHTML = `<option value="">All tags</option>${tags.map((t) => `<option value="${esc(t)}"${filt.tag && tagKey(t) === tagKey(filt.tag) ? " selected" : ""}>#${esc(t)}</option>`).join("")}
    ${hols.length ? `<optgroup label="Public holidays">${hols.map((h) => `<option value="hol:${esc(h.key)}"${filt.hol === h.key ? " selected" : ""}>${esc(h.tag)} (${h.n})</option>`).join("")}</optgroup>` : ""}`;
  $("dyTag").hidden = !tags.length && !hols.length;
  if (!S.ready) { host.innerHTML = `<p class="note">Opening your diary…</p>`; return; }
  if (!live(mine()).length) {
    $("dyTools").hidden = true;
    host.innerHTML = `<div class="dy-empty"><p class="dy-emptyicon" aria-hidden="true">${ico("book")}</p>
      ${ro() ? `<h3>Nothing written yet</h3>` : `<h3>Your diary is waiting</h3>
      <p class="note">No need for full sentences. Jot a few words about your day, in English, Malay or both, and Dearly can turn them into an entry that sounds like you. Or write it all yourself.</p>
      <a class="btn primary" href="#diary/write">Write your first entry</a>`}</div>`;
    return;
  }
  $("dyTools").hidden = false;
  const found = filterEntries(mine(), filt, holsOf), some = found.slice(0, S.shown), left = found.length - some.length;
  const filtered = filt.q || filt.month || filt.tag || filt.hol || filt.fav;
  host.innerHTML = found.length ? `${filtered ? `<p class="note">${found.length} ${found.length === 1 ? "entry" : "entries"} found. <button type="button" class="linkbtn" data-dy="clear">Clear</button></p>` : ""}
    ${some.map(cardHtml).join("")}
    ${left > 0 ? `<button type="button" class="dy-more" data-dy="more">Show more (${left} left)</button>` : ""}`
    : `<div class="dy-empty"><p>Nothing matches.</p>${meant(filt.q)}<button type="button" data-dy="clear">Clear search and filters</button></div>`;
  fillPhotos(host); // covers: this phone's copy, else OneDrive's preview, the blur until then
}

// "mkan" found nothing, but there's a #makan tag: offer it.
function meant(q) {
  const k = tagKey(q); if (!k) return "";
  const hit = tagStats(mine()).filter((s) => looksLike(k, s.key)).slice(0, 3);
  return hit.length ? `<p class="dy-sugrow dy-meant">Did you mean ${hit.map((s) => `<button type="button" class="dy-sugtag same" data-dy="tag" data-tag="${esc(s.tag)}">#${esc(s.tag)}</button>`).join("")}</p>` : "";
}

function cardHtml(e) {
  const pd = prettyDate(e.date);
  return `<a class="dy-card" href="#diary/read/${esc(e.id)}">
    <div class="dy-cdate"><b>${+e.date.slice(8)}</b><small>${esc(new Date(e.date + "T12:00").toLocaleDateString(undefined, { month: "short" }))}</small><small>${e.date.slice(0, 4)}</small></div>
    <div class="dy-cbody"><h3>${e.fav ? '<span class="dy-star" aria-label="Favourite">★</span> ' : ""}${esc(titleOf(e))}</h3>
      <p>${esc(preview(e))}</p>
      ${tagsHtml(e)}
      <span class="sr">${esc(pd.day)}, ${esc(pd.date)}</span></div>
    ${e.cover || e.coverPhoto ? coverHtml(e) : isMood(e.mood) ? `<span class="dy-cmood" title="${MOODS[e.mood].label}">${face(e.mood, 30)}</span>` : ""}
  </a>`;
}

// The writer's tags, then the day's public holidays (worked out, see holidayTags() in logic/diary.js).
function tagsHtml(e) {
  const own = (e.tags || []).length ? showTags(e.tags, tagStats(mine())) : [], hols = holidayTags(e, holsOf(e));
  if (!own.length && !hols.length) return "";
  return `<p class="dy-tags">${own.map((t) => `<span>#${esc(t)}</span>`).join("")}${hols.map((h) => holChip(h)).join("")}</p>`;
}
// A public holiday tag: a sky chip with the calendar icon; dashed while the date isn't confirmed yet.
export const holChip = (h, inner = "") => `<span class="dy-hol${h.provisional ? " is-prov" : ""}" title="Public holiday${h.provisional ? ", not yet confirmed" : ""}">${ico("calendar")}<span class="sr">Public holiday: </span>${esc(h.tag)}${h.provisional ? `<span class="sr"> (not yet confirmed)</span>` : ""}${inner}</span>`;

// ---------- events (dispatched from diaryui.js) ----------
const refilter = () => { S.shown = PAGE; paintList(); };

export function click(ev) {
  const d = ev.target.closest("#dyFav");
  if (!d) return false;
  S.filt.fav = !S.filt.fav; d.setAttribute("aria-pressed", S.filt.fav); refilter();
  return true;
}

export const actions = {
  more() { S.shown += PAGE; paintList(); },
  clear() { Object.assign(S.filt, { q: "", month: "", tag: "", hol: "", fav: false }); S.shown = PAGE; renderDash(true); },
  // A tag tapped anywhere (reading view, "Did you mean") shows the memories with that tag.
  tag(b) { Object.assign(S.filt, { q: "", month: "", fav: false, hol: "", tag: b.dataset.tag }); S.shown = PAGE; location.hash = "#diary"; },
  // A holiday tapped in the reading view: every entry on that holiday (any year).
  hol(b) { Object.assign(S.filt, { q: "", month: "", fav: false, tag: "", hol: b.dataset.hol }); S.shown = PAGE; location.hash = "#diary"; },
};

export function input(t) {
  if (t.id === "dyQ") { S.filt.q = t.value; refilter(); }
}

export function change(t) {
  if (t.id === "dyMonth") { S.filt.month = t.value; refilter(); }
  if (t.id === "dyTag") { const hol = t.value.startsWith("hol:"); S.filt.tag = hol ? "" : t.value; S.filt.hol = hol ? t.value.slice(4) : ""; refilter(); }
  if (t.id === "dySort") { S.filt.sort = t.value; paintList(); }
}
