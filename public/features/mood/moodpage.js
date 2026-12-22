// The Mood page (#mood): Check in, then This month (default), This week or This year, each with the period before and after
// in reach; the month also has what shaped the days, moments to revisit, patterns, a look ahead and the reflections.
// All the counting is logic/moodview.js; the page only draws it. One day (#mood/day/<date>) is moodday.js.
import { MOODS } from "../../logic/mood.js";
import { titleOf } from "../../logic/diary.js";
import { parseMoodHash, moodHash, period, summary, headline, monthCells, weekDates, weekPairs, moments, themes, yearMonths, pattern, bucketOf, contextOf, ratedDates, PATTERN_DAYS, PATTERN_MIN, GROUP_MIN } from "../../logic/moodview.js";
import { face } from "../../core/face.js";
import { $, esc, fmt, today, addDays } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { swapTo, cameFrom, keepFocus, goBack } from "../diary/trail.js";
import { rowHtml } from "../diary/entryrow.js";
import { fillPhotos } from "../diary/photos.js";
import { H, own, nameOf, days, storyDays, entriesOf, entryOn, pagesOn, diaryOf, word, shortDay, longDay, one, patternFacts, quote } from "./moodstate.js";
import { renderDay, dayClick, dayInput, dayBusy, resetDay } from "./moodday.js";

let ui = { cards: () => [], reflectHtml: () => "" }, open = new Set(), pat = "exercise", compare = false, folds = false;
export function resetMoodPage() { open = new Set(); pat = "exercise"; compare = false; resetDay(); }

const TABS = [["week", "This week", "Week"], ["month", "This month", "Month"], ["year", "This year", "Year"]];
const dayLink = (d) => moodHash("day", d, today());
const who = () => (own() ? "you" : nameOf());

export function initMoodPage(o) {
  ui = o;
  const host = $("mood");
  addEventListener("hashchange", () => renderPage());
  host.addEventListener("click", (ev) => {
    const swap = ev.target.closest("a[data-swap]");
    if (swap && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) { ev.preventDefault(); swapTo(swap.getAttribute("href")); return; }
    const back = ev.target.closest("a[data-back]");
    if (back && !ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); goBack(back.getAttribute("href")); return; }
    if (dayClick(ev)) return;
    const b = ev.target.closest("[data-theme-tag], [data-pat], [data-compare], [data-ahead]"); if (!b) return;
    if (b.dataset.themeTag) { const t = b.dataset.themeTag; if (!open.delete(t)) open.add(t); }
    else if (b.dataset.pat) pat = b.dataset.pat;
    else if ("compare" in b.dataset) compare = !compare;
    else { H.seed(today(), "One thing I want to do differently is "); location.hash = "#diary/write"; return; }
    renderPage();
  });
  host.addEventListener("input", dayInput);
  host.addEventListener("toggle", (ev) => { if (ev.target.id === "mdReflect") folds = ev.target.open; }, true);
  host.addEventListener("focusout", () => setTimeout(() => { if (!dayBusy() && stale) renderPage(); }, 200));
}

let stale = false; // something changed while they were typing a note: drawn once they leave the box
export function renderPage() {
  const host = $("mood"); if (host.hidden || !H.people().length) return;
  const r = parseMoodHash(location.hash, today());
  if (r.view === "day" && dayBusy(r.date)) { stale = true; return; }
  stale = false;
  keepFocus(host, () => { host.innerHTML = r.view === "day" ? renderDay(r.date) : pageHtml(r); });
  fillPhotos(host);
}

function pageHtml({ view, date }) {
  const t = today(), p = period(view, date, t), D = days(), s = summary(D, p.from, p.end), story = storyDays();
  // Drilled in from the year: a way back to it, on the page as well as in the browser.
  const from = /^#mood\/year/.test(cameFrom()) && view !== "year" ? parseMoodHash(cameFrom(), t).date.slice(0, 4) : "";
  const title = view === "year" ? date.slice(0, 4) : view === "month" ? fmt(p.from, { month: "long", year: "numeric" }) : `${shortDay(p.from)} – ${fmt(p.to, { day: "numeric", month: "short", year: "numeric" })}`;
  const step = (d, label, arrow) => (d ? `<a class="mo-step" href="${moodHash(view, d, t)}" data-swap data-step="${label}" aria-label="${label} ${view}">${arrow}</a>` : `<span class="mo-step" aria-hidden="true">${arrow}</span>`);
  return `${from ? `<a class="dy-back" href="${esc(cameFrom())}" data-back><span aria-hidden="true">←</span> Back to ${from}</a>` : ""}
    <div class="mo-head"><h2 class="dy-h1">${own() ? "Mood" : `${esc(nameOf())}'s mood`}</h2>${own() ? `<a class="btn" href="${dayLink(t)}">${ico("pen")} Check in</a>` : ""}</div>
    <nav class="mo-tabs" aria-label="Period">${TABS.map(([v, now, name]) => `<a href="${moodHash(v, date, t)}" data-swap data-view="${v}"${v === view ? ` aria-current="page"` : ""}>${p.current ? now : name}</a>`).join("")}</nav>
    <div class="mo-period">${step(p.prev, "Previous", "‹")}<h3 aria-live="polite">${esc(title)}</h3>${step(p.next, "Next", "›")}</div>
    ${p.current ? "" : `<a class="dy-link mo-now" href="${moodHash(view, t, t)}" data-swap>Back to today</a>`}
    ${sumHtml(s)}
    ${view === "month" ? monthHtml(D, p, date, t, story, s) : view === "week" ? weekHtml(D, p, date, t, story) : yearHtml(D, date, t)}`;
}

function sumHtml(s) {
  const h = headline(s, { who: who(), word, day: shortDay });
  const line = !s.rated ? (own() ? "Tap a day and pick a face to start." : "Nothing rated in this period.") : s.rated === 1 ? "One check-in so far"
    : `${s.top.length < 3 ? `${s.counts[s.top[0]]}${s.top.length === 2 ? " each" : ""} of ` : ""}${s.rated} rated days · ${one(s.mean)} / 5 average`;
  return `<section class="mo-sum" aria-label="Summary">${face(h.mood, 48)}<div><strong>${esc(h.title)}</strong><p>${esc(line)}</p></div></section>`;
}
const legend = () => `<ul class="mo-legend">${[1, 2, 3, 4, 5].map((v) => `<li><i style="background:var(--m${v})"></i>${MOODS[v].word}</li>`).join("")}</ul>`;

// ---------- month ----------
function monthHtml(D, p, date, t, story, s) {
  const cells = monthCells(D, date, t, story), mon = weekDates(t);
  return `<section class="dy-card2 mo-month" aria-label="Calendar"><div class="mo-grid">${mon.map((d) => `<span class="mo-wd" aria-hidden="true">${esc(fmt(d, { weekday: "short" }).slice(0, 2))}</span>`).join("")}
      ${cells.map((c) => !c ? "<span></span>" : c.future ? `<span class="mo-day is-future">${c.day}</span>`
        : `<a class="mo-day${c.mood ? ` m${c.mood}` : ""}${c.today ? " is-today" : ""}" href="${dayLink(c.date)}"${c.today ? ` aria-current="date"` : ""} aria-label="${esc(longDay(c.date))}: ${c.mood ? MOODS[c.mood].word : "not rated"}${c.story ? ", has a note or entry" : ""}">${c.day}${c.story ? "<i></i>" : ""}</a>`).join("")}</div>
      ${legend()}<p class="note">Tap a day to explore · A dot marks a note or entry</p></section>
    ${themesHtml(D, p)}${momentsHtml(D, p, story)}
    ${p.current ? patternsHtml(D, t) + aheadHtml() + reflectionsHtml() : ""}`;
}

function themesHtml(D, p) {
  const list = themes(D, entriesOf(), p.from, p.end);
  const say = (x) => [x.good && `${x.good} good or great`, x.okay && `${x.okay} okay`, x.low && `${x.low} low or hard`].filter(Boolean).join(" · ");
  return `<section class="dy-sec" aria-labelledby="mdThT"><h3 class="dy-h2" id="mdThT">What shaped ${own() ? "your" : "these"} days?</h3><div class="dy-card2">
    ${list.length ? `<p class="note">From check-in tags. Tap one for its dates.</p>${list.map((x) => { const on = open.has(x.tag); return `<div class="mo-theme"><button type="button" data-theme-tag="${esc(x.tag)}" aria-expanded="${on}"><b>${esc(x.tag)} <span aria-hidden="true">${on ? "−" : "+"}</span></b><small>${x.dates.length} days</small><span>${say(x)}</span></button>
        ${on ? `<div class="mo-dates">${dateChips(D, x.dates)}</div>` : ""}</div>`; }).join("")}`
      : `<p class="note">${own() ? "Add tags like Family or Work when you check in. A tag on two or more rated days shows here." : "No tag is on two or more rated days here."}</p>`}</div></section>`;
}
const dateChips = (D, list) => list.map((d) => `<a class="mo-chip" href="${dayLink(d)}">${esc(shortDay(d))} · ${MOODS[bucketOf(D[d].avg)].word}</a>`).join("");

// A bright and a harder day, in the person's own words when there are any: the check-in note, else the entry's title.
function momentsHtml(D, p, story) {
  const m = moments(D, p.from, p.end, story); if (!m.high) return "";
  const card = (x, high) => { const v = bucketOf(x.avg), note = contextOf(entryOn(x.date)).moodNote, page = pagesOn(x.date)[0], tags = contextOf(entryOn(x.date)).moodTags;
    return `<a class="dy-card2 mo-moment" href="${dayLink(x.date)}"><span class="dy-eyebrow">${high ? (v >= 4 ? "A bright spot" : "Highest rating") : v <= 2 ? "A harder day" : "Lowest rating"}</span>
      <span class="mo-mrow">${face(v, 24)}<b>${esc(shortDay(x.date))} · ${MOODS[v].word} <span aria-hidden="true">→</span></b></span>
      ${note ? `<q>${quote(note)}</q>` : page ? `<q>${quote(titleOf(page))}</q>` : tags.length ? `<span class="note">${esc(tags.join(", "))}</span>` : ""}</a>`; };
  return `<section class="dy-sec" aria-labelledby="mdMoT"><h3 class="dy-h2" id="mdMoT">Moments to revisit</h3><div class="mo-moments">${card(m.high, true)}${card(m.low, false)}</div></section>`;
}

// ---------- patterns ----------
const PAT = { exercise: { tab: "Exercise", yes: "Exercise logged", no: "No exercise logged", up: "days with exercise logged", need: "exercise" },
  habits: { tab: "Habits", yes: "Most habits done", no: "Fewer habits done", up: "days with most habits done", need: "habits" } };
function patternsHtml(D, t) {
  const x = PAT[pat], r = pattern(D, patternFacts()[pat], t), You = own() ? "You" : nameOf();
  const left = r.unknown ? ` ${r.unknown} rated ${r.unknown === 1 ? "day is" : "days are"} left out: not enough was logged to tell.` : "";
  const bar = (label, g, cls) => `<div class="mo-bar"><p><span>${label} · ${g.n} ${g.n === 1 ? "day" : "days"}</span><b>${one(g.mean)} / 5</b></p><i class="${cls}" style="--w:${((g.mean || 0) / 5) * 100}%"></i></div>`;
  const dates = (label, g) => `<h4>${label}</h4><div class="mo-dates">${dateChips(D, g.dates)}</div>`;
  return `<section class="dy-sec" aria-labelledby="mdPaT"><h3 class="dy-h2" id="mdPaT">Patterns</h3>
    <div class="dy-seg" role="group" aria-label="Compare by">${Object.entries(PAT).map(([k, v]) => `<button type="button" data-pat="${k}" aria-pressed="${k === pat}">${v.tab}</button>`).join("")}</div>
    <div class="dy-card2 mo-pat"><p class="dy-eyebrow">Last ${PATTERN_DAYS} days · ${r.rated} rated ${r.rated === 1 ? "day" : "days"}</p>
      ${r.enough ? `<h4 class="mo-say">${r.close ? `${own() ? "Your" : "The"} ratings were close across both groups.` : `${esc(You)} rated ${r.diff > 0 ? x.up : pat === "habits" ? "days with fewer habits done" : "days without exercise logged"} higher.`}</h4>
          ${bar(x.yes, r.yes, "a")}${bar(x.no, r.no, "b")}
          <p class="note">These days may differ in other ways, too.${left}</p>
          <button type="button" class="dy-link" data-compare aria-expanded="${compare}">${compare ? "Hide days" : "Compare days"} <span aria-hidden="true">${compare ? "↑" : "↓"}</span></button>
          ${compare ? dates(x.yes, r.yes) + dates(x.no, r.no) : ""}`
        : `<h4 class="mo-say">Not enough to compare yet</h4>
          <p class="note">It needs ${PATTERN_MIN} rated days with ${x.need} known, and at least ${GROUP_MIN} on each side. So far: ${r.yes.n} with “${x.yes.toLowerCase()}”, ${r.no.n} with “${x.no.toLowerCase()}”.${left}</p>`}</div></section>`;
}
const aheadHtml = () => (own() ? `<section class="mo-ahead"><p class="dy-eyebrow">Looking ahead</p><h3>What would you like to do differently?</h3><button type="button" class="dy-link" data-ahead>${ico("pen")} Write a thought</button></section>` : "");
function reflectionsHtml() {
  const list = ui.cards();
  return list.length ? `<details class="mo-more" id="mdReflect"${folds ? " open" : ""}><summary>More reflections (${list.length})</summary><div class="rlist">${list.map((c) => ui.reflectHtml(c)).join("")}</div></details>` : "";
}

// ---------- week ----------
function weekHtml(D, p, date, t, story) {
  const c = weekPairs(D, date), prev = addDays(p.from, -7), names = c.pairs.map((x) => fmt(x.date, { weekday: "short" }));
  const hasPrev = ratedDates(D, prev, addDays(prev, 6)).length;
  const cmp = c.pairs.length ? `<p>${esc(names.join(", "))}, rated in both weeks:</p>
      <dl class="mo-cmp"><div><dt>${p.current ? "This week" : "That week"}</dt><dd>${one(c.now)}</dd></div><div><dt>Week before</dt><dd>${one(c.before)}</dd></div></dl>
      ${c.few ? `<p class="note">Too few matched days to call a trend.</p>` : ""}`
    : `<p class="note">No weekday is rated in both weeks, so there's nothing fair to compare.</p>`;
  return `<section class="dy-card2 mo-week" aria-label="Each day"><ol>${weekDates(date).map((d) => { const m = D[d], v = m ? bucketOf(m.avg) : null, name = fmt(d, { weekday: "short" });
      const inner = `<span class="mo-col">${v ? `${face(v, 26)}<i style="height:${(m.avg / 5) * 100}%;background:var(--m${v})"></i>` : `<i class="none"></i>`}</span><b>${esc(name)}</b><small>${+d.slice(8)}</small>`;
      return `<li>${d > t ? `<span class="mo-wday is-future">${inner}</span>` : `<a class="mo-wday${d === t ? " is-today" : ""}" href="${dayLink(d)}" aria-label="${esc(longDay(d))}: ${v ? `${MOODS[v].word}, ${one(m.avg)} of 5` : "not rated"}">${inner}</a>`}</li>`; }).join("")}</ol></section>
    <section class="dy-card2 mo-vs" aria-labelledby="mdVsT"><h3 class="dy-h2" id="mdVsT">Compared with ${p.current ? "last week" : "the week before"}</h3>${cmp}
      ${hasPrev ? `<a class="dy-link" href="${moodHash("week", prev, t)}">Explore ${p.current ? "last week" : "the week before"} <span aria-hidden="true">→</span></a>` : ""}</section>
    ${momentsHtml(D, p, story)}`;
}

// ---------- year ----------
function yearHtml(D, date, t) {
  const months = yearMonths(D, +date.slice(0, 4), t), rated = months.filter((m) => m.rated), name = (m, long) => fmt(`${m.month}-01`, { month: long ? "long" : "short" });
  const favs = diaryOf().filter((e) => e.fav && e.date.startsWith(date.slice(0, 4))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  return `<section class="dy-card2 mo-year" aria-label="Year in pixels"><div class="mo-months">${months.map((m) => {
      const inner = `<b>${esc(name(m))}</b><span class="mo-px" aria-hidden="true">${"<i></i>".repeat(m.pad).replaceAll("<i>", '<i class="pad">')}${m.cells.map((c) => `<i${c.mood ? ` style="background:var(--m${c.mood})"` : c.future ? ` class="fut"` : ""}></i>`).join("")}</span>`;
      return m.future ? `<span class="mo-mini is-future">${inner}</span>` : `<a class="mo-mini" href="${moodHash("month", m.date, t)}" aria-label="${esc(name(m, true))}: ${m.rated ? `${m.rated} rated ${m.rated === 1 ? "day" : "days"}, average ${one(m.mean)}` : "nothing rated"}">${inner}</a>`; }).join("")}</div>${legend()}</section>
    <section class="dy-sec" aria-labelledby="mdAvT"><h3 class="dy-h2" id="mdAvT">Monthly averages</h3><div class="dy-card2">
      ${rated.length ? `<div class="mo-avgs">${rated.map((m) => `<a href="${moodHash("month", m.date, t)}" data-avg="${m.month}"><span>${esc(name(m))}</span><span class="mo-track"><i style="--w:${(m.mean / 5) * 100}%;background:var(--m${bucketOf(m.mean)})"></i></span><b>${one(m.mean)}</b><small>${m.rated} ${m.rated === 1 ? "day" : "days"}</small></a>`).join("")}</div>
        <p class="note">Out of 5. Months with nothing rated are left out.</p>` : `<p class="note">No rated days in ${date.slice(0, 4)} yet.</p>`}</div></section>
    ${favs.length ? `<section class="dy-sec" aria-labelledby="mdFaT"><h3 class="dy-h2" id="mdFaT">Favourite memories</h3><div class="dy-rows">${favs.map((e) => rowHtml(e)).join("")}</div></section>` : ""}`;
}
