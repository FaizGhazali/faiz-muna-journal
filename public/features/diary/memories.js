// Dearly's Memories (#diary/memories): Timeline (search, favourites, tag, month, order), /calendar (which days were
// written on; not the app's own Calendar) and /photos (every photo, each linked to its entry).
import { PAGE, live, tagsOf, filterEntries, tagStats, looksLike, holidayStats, byDate, gallery } from "../../logic/diary.js";
import { monthGrid, shiftMonth } from "../../logic/calendar.js";
import { $, esc, fmt, today, tagKey } from "../../core/util.js";
import { S, person, mine, ro, holsOf, wantHolidays, parseRoute, find } from "./state.js";
import { ico } from "../../core/icons.js";
import { photoBox, fillPhotos } from "./photos.js";
import { loadPhotos } from "./data.js";
import { rowHtml } from "./entryrow.js";
import { keepFocus } from "./trail.js";

const TABS = [["", "Timeline"], ["calendar", "Calendar"], ["photos", "Photos"]];
const PHOTOS = 24; // photos shown at a time
export const memTab = () => { const id = parseRoute().id; return id === "calendar" || id === "photos" ? id : ""; };

export function renderMemories(fresh) {
  const host = $("diary"), tab = memTab();
  if (fresh || !$("dyMemBody")) {
    host.innerHTML = `<h2 class="dy-h1">${ro() ? `${esc(person()?.name || "")}'s memories` : "Memories"}</h2>
      <nav class="dy-seg" aria-label="How to look">${TABS.map(([id, label]) => `<a href="#diary/memories${id ? `/${id}` : ""}" data-swap${id === tab ? ` aria-current="page"` : ""}>${label}</a>`).join("")}</nav>
      ${tab === "" ? toolsHtml() : ""}<div id="dyMemBody"></div>`;
  }
  // Someone typing in the search box keeps it: only the results are redrawn.
  if (tab === "") { paintTools(); paintList(); } else if (tab === "calendar") paintCalendar(); else paintPhotos();
}

// ---------- Timeline ----------
function toolsHtml() {
  const f = S.filt;
  return `<div class="dy-tools" id="dyTools">
      <label class="dy-search">${ico("search")}<span class="sr">Search entries or tags</span><input type="search" id="dyQ" placeholder="Search entries or tags" autocomplete="off" enterkeyhint="search" value="${esc(f.q)}"></label>
      <div class="dy-filters"><button type="button" class="chip" id="dyFav" aria-pressed="${f.fav}"><span aria-hidden="true">♥</span> Favourites</button>
        <button type="button" class="chip" id="dyFilt" aria-expanded="${S.mem.tools}" aria-controls="dyFiltBox">${ico("sliders")} <span id="dyFiltN">Filters</span></button></div>
      <div class="dy-filtbox" id="dyFiltBox"${S.mem.tools ? "" : " hidden"}>
        <label>Tag<select id="dyTag"></select></label>
        <label>Month<input type="month" id="dyMonth" value="${esc(f.month)}" max="${today().slice(0, 7)}"></label>
        <label>Order<select id="dySort"><option value="new"${f.sort === "new" ? " selected" : ""}>Newest first</option><option value="old"${f.sort === "old" ? " selected" : ""}>Oldest first</option></select></label>
      </div></div>`;
}
function paintTools() {
  const f = S.filt, tags = tagsOf(mine()), hols = holidayStats(mine(), holsOf);
  wantHolidays(mine());
  $("dyTools").hidden = S.ready && !live(mine()).length;
  // One picker for both: the writer's own tags, then the public holidays their entries fall on.
  const html = `<option value="">All tags</option>${tags.map((t) => `<option value="${esc(t)}"${f.tag && tagKey(t) === tagKey(f.tag) ? " selected" : ""}>#${esc(t)}</option>`).join("")}
    ${hols.length ? `<optgroup label="Public holidays">${hols.map((h) => `<option value="hol:${esc(h.key)}"${f.hol === h.key ? " selected" : ""}>${esc(h.tag)} (${h.n})</option>`).join("")}</optgroup>` : ""}`;
  if ($("dyTag") !== document.activeElement) $("dyTag").innerHTML = html;
  const n = [f.tag || f.hol, f.month, f.sort === "old"].filter(Boolean).length;
  $("dyFiltN").textContent = n ? `Filters (${n})` : "Filters";
  $("dyFav").setAttribute("aria-pressed", f.fav);
}

function paintList() {
  const host = $("dyMemBody"), f = S.filt;
  if (!S.ready) { host.innerHTML = `<p class="note">Opening ${ro() ? "the" : "your"} diary…</p>`; return; }
  if (!live(mine()).length) { host.innerHTML = emptyHtml("Entries you write are kept here."); return; }
  const found = filterEntries(mine(), f, holsOf), some = found.slice(0, S.shown), left = found.length - some.length;
  const filtered = f.q || f.month || f.tag || f.hol || f.fav;
  const what = [f.q && `“${f.q}”`, f.fav && "favourites", f.tag && `#${f.tag}`, f.hol && (holidayStats(mine(), holsOf).find((h) => h.key === f.hol)?.tag || "a holiday"), f.month && fmt(`${f.month}-01`, { month: "long", year: "numeric" })].filter(Boolean).join(", ");
  keepFocus(host, () => {
    host.innerHTML = found.length ? `${filtered ? `<p class="note" role="status">${found.length} ${found.length === 1 ? "entry" : "entries"} for ${esc(what)}. <button type="button" class="dy-link" data-dy="clear">Clear</button></p>` : ""}
      <div class="dy-rows">${some.map((e) => rowHtml(e, { tags: true })).join("")}</div>
      ${left > 0 ? `<button type="button" class="dy-more" data-dy="more">Show more (${left} left)</button>` : ""}`
      : `<div class="dy-empty"><p>Nothing matches ${esc(what)}.</p>${meant(f.q)}<button type="button" data-dy="clear">Clear search and filters</button></div>`;
  });
  fillPhotos(host); // covers: this phone's copy, else OneDrive's preview, the blur until then
}
// "mkan" found nothing, but there's a #makan tag: offer it.
function meant(q) {
  const k = tagKey(q); if (!k) return "";
  const hit = tagStats(mine()).filter((s) => looksLike(k, s.key)).slice(0, 3);
  return hit.length ? `<p class="dy-sugrow dy-meant">Did you mean ${hit.map((s) => `<button type="button" class="dy-sugtag same" data-dy="tag" data-tag="${esc(s.tag)}">#${esc(s.tag)}</button>`).join("")}</p>` : "";
}
const emptyHtml = (text) => `<div class="dy-empty"><p class="dy-emptyicon" aria-hidden="true">${ico("book")}</p><h3>Nothing here yet</h3>${ro() ? "" : `<p class="note">${esc(text)}</p><button type="button" class="primary" data-dy="writeday" data-d="${today()}">${ico("pen")} Write an entry</button>`}</div>`;

// ---------- Calendar: the days written on ----------
function paintCalendar() {
  const host = $("dyMemBody"), t = today(), month = S.mem.month || t.slice(0, 7), by = byDate(mine()), g = monthGrid(month);
  const day = S.mem.day?.startsWith(month) ? S.mem.day : null, here = day ? by.get(day) || [] : [], n = g.weeks.flat().filter((d) => d.startsWith(month) && by.has(d)).length;
  const name = (d) => fmt(d, { weekday: "long", day: "numeric", month: "long" });
  keepFocus(host, () => {
    host.innerHTML = `<section class="dy-card2 dy-cal" aria-labelledby="dyCalT">
      <div class="dy-calhead"><button type="button" class="dy-link" data-dy="calgo" data-n="-1"><span aria-hidden="true">‹</span> Prev<span class="sr">ious month</span></button><h3 id="dyCalT" aria-live="polite">${esc(fmt(g.first, { month: "long", year: "numeric" }))}</h3>
        <button type="button" class="dy-link" data-dy="calgo" data-n="1"${month >= t.slice(0, 7) ? " disabled" : ""}>Next<span class="sr"> month</span> <span aria-hidden="true">›</span></button></div>
      <div class="dy-calgrid">${g.weeks[0].map((d) => `<span class="dy-wd" aria-hidden="true">${esc(fmt(d, { weekday: "narrow" }))}</span>`).join("")}
        ${g.weeks.flat().map((d) => !d.startsWith(month) ? "<span></span>" : `<button type="button" data-dy="calday" data-d="${d}" aria-pressed="${d === day}"${d === t ? ` aria-current="date"` : ""}${d > t ? " disabled" : ""} aria-label="${esc(name(d))}${by.has(d) ? `, ${by.get(d).length} ${by.get(d).length === 1 ? "entry" : "entries"}` : ""}">${+d.slice(8)}<i class="${by.has(d) ? "on" : ""}" aria-hidden="true"></i></button>`).join("")}</div>
      <p class="note dy-calkey"><i class="on" aria-hidden="true"></i> Entry saved · ${n ? (ro() ? "Tap a day to see it." : "Pick an empty day to write.") : ro() ? "Nothing written this month." : "Nothing written this month. Pick a day to write."}</p></section>
      <div id="dyCalDay" aria-live="polite">${!day ? "" : `<div class="dy-sechead"><h3>${esc(name(day))}</h3></div>
        ${here.length ? `<div class="dy-rows">${here.map((e) => rowHtml(e)).join("")}</div>` : `<p class="note">Nothing written this day.</p>`}
        ${ro() ? "" : `<button type="button" class="${here.length ? "" : "primary"}" data-dy="writeday" data-d="${day}">${ico("pen")} ${here.length ? "Write another" : "Write about this day"}</button>`}`}</div>`;
  });
  fillPhotos(host);
}

// ---------- Photos ----------
// Each tile keeps its square from the start; an entry's photos are looked up when its tile nears the screen (loadPhotos
// keeps them), so the page never waits for a picture.
let watcher = null;
function paintPhotos() {
  const host = $("dyMemBody"), all = gallery(mine()), some = all.slice(0, S.mem.photos), left = all.length - some.length;
  const key = some.map((p) => p.id).join() + left;
  if (!S.ready) { host.innerHTML = `<p class="note">Opening ${ro() ? "the" : "your"} diary…</p>`; return; }
  if (!all.length) { delete host.dataset.key; host.innerHTML = emptyHtml("Photos you add to an entry show here."); return; }
  if (host.dataset.key === key) return; // nothing new: pictures already loaded stay put
  host.dataset.key = key;
  host.innerHTML = `<p class="note">${all.length} ${all.length === 1 ? "photo" : "photos"}, newest first. Tap one to open its entry.</p>
    <div class="dy-gallery">${some.map((p) => `<a href="#diary/read/${esc(p.entry)}/${esc(p.id)}" data-entry="${esc(p.entry)}" data-photo="${esc(p.id)}" aria-label="Photo ${p.n > 1 ? `${p.i} of ${p.n} ` : ""}from ${esc(fmt(p.date, { day: "numeric", month: "long", year: "numeric" }))}"></a>`).join("")}</div>
    ${left > 0 ? `<button type="button" class="dy-more" data-dy="morephotos">Show more (${left} left)</button>` : ""}`;
  watcher?.disconnect();
  watcher = new IntersectionObserver((hits) => hits.forEach((h) => { if (h.isIntersecting) { watcher.unobserve(h.target); fillTile(h.target); } }), { rootMargin: "300px" });
  host.querySelectorAll("[data-photo]").forEach((a) => watcher.observe(a));
}
async function fillTile(a) {
  const e = find(a.dataset.entry); if (!e) return;
  const p = (await loadPhotos(e)).find((x) => x.id === a.dataset.photo);
  if (!a.isConnected) return;
  if (!p) { a.innerHTML = `<span class="dy-nophoto">${navigator.onLine ? "Photo isn't here" : "Shows once you're online"}</span>`; return; }
  a.innerHTML = photoBox(p, "thumb", "is-thumb") + (p.pending && !p.item ? `<span class="dy-nophoto">On its way</span>` : "");
  await fillPhotos(a);
  if (!a.querySelector(".ph.is-on, .ph-blur, .dy-nophoto")) a.insertAdjacentHTML("beforeend", `<span class="dy-nophoto">Open the entry to load it</span>`);
}

// ---------- events (dispatched from diaryui.js) ----------
const refilter = () => { S.shown = PAGE; paintTools(); paintList(); };
export function click(ev) {
  if (!$("dyTools")) return false;
  if (ev.target.closest("#dyFav")) { S.filt.fav = !S.filt.fav; refilter(); return true; }
  if (ev.target.closest("#dyFilt")) { S.mem.tools = !S.mem.tools; $("dyFiltBox").hidden = !S.mem.tools; $("dyFilt").setAttribute("aria-expanded", S.mem.tools); return true; }
  return false;
}
const only = (f) => { Object.assign(S.filt, { q: "", month: "", tag: "", hol: "", fav: false }, f); S.shown = PAGE; };
const toList = () => { if (location.hash === "#diary/memories") renderMemories(true); else location.hash = "#diary/memories"; };
export const actions = {
  more() { S.shown += PAGE; paintList(); },
  morephotos() { const n = S.mem.photos; S.mem.photos += PHOTOS; paintPhotos(); $("dyMemBody").querySelectorAll("[data-photo]")[n]?.focus({ preventScroll: true }); },
  clear() { only({}); renderMemories(true); $("dyQ")?.focus({ preventScroll: true }); },
  // A tag tapped anywhere (reading view, "Did you mean") shows the memories with that tag.
  tag(b) { only({ tag: b.dataset.tag }); toList(); },
  // A holiday tapped in the reading view: every entry on that holiday (any year).
  hol(b) { only({ hol: b.dataset.hol }); toList(); },
  calgo(b) { S.mem.month = shiftMonth(`${S.mem.month || today().slice(0, 7)}-01`, +b.dataset.n).slice(0, 7); S.mem.day = null; paintCalendar(); },
  calday(b) {
    S.mem.day = b.dataset.d; S.mem.month = b.dataset.d.slice(0, 7); paintCalendar();
    $("dyCalDay").scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  },
};
export function input(t) { if (t.id === "dyQ") { S.filt.q = t.value; refilter(); } }
export function change(t) {
  if (t.id === "dyMonth") { S.filt.month = t.value; refilter(); }
  if (t.id === "dyTag") { const hol = t.value.startsWith("hol:"); S.filt.tag = hol ? "" : t.value; S.filt.hol = hol ? t.value.slice(4) : ""; refilter(); }
  if (t.id === "dySort") { S.filt.sort = t.value; refilter(); }
}
