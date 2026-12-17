// Calendar (#calendar, #calendar/<YYYY-MM-DD>; built 16 Dec 2026): "What's on this day?" in one glance, shared by both
// people. A view beside Dashboard, never a wheel journal: it doesn't change journal-type, the picked journal or Grow's tabs.
// It owns only calendarEvents (plans typed here). Everything else is read through hooks from app.js and opened in its own
// journal: Ledger bills (Paid / Undo through Ledger's own payBill / undoPayBill), Running sessions (#train/s/<id>), Pursuits
// tasks (focusActivity), Dearly (read / write for the signed-in person), and Malaysian public holidays from the reviewed
// same-origin files (public/data/holidays/, made by tools/holidays.mjs). Pure rules: logic/calendar.js, logic/holidays.js.
import { collection, doc, setDoc, deleteDoc, onSnapshot, query, where } from "../../core/fs.js";
import { $, esc, today, addDays, fmt } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { selfId } from "../../core/owner.js";
import { confirmDelete } from "../../core/confirm.js";
import { toast } from "../../core/toast.js";
import { ownPrefs } from "../../shell/prefs.js";
import { loadHolidays as fetchHolidays, onHolidays, holidayManifest, holidayFiles, holidayFile, holidayStale } from "../../shell/holidays.js";
import {
  parseCalHash, calHash, isCalHash, isDate, shiftMonth, monthGrid, monthKey, eventItems, indexItems, agenda, mergeById,
  checkEvent, mayEdit, overlapsWith, repeatText, endFor, LINKS, SOURCES, MAX, DAYS, MONTHS, weekday, ownerText,
} from "../../logic/calendar.js";
import { REGIONS, DEFAULT_REGION, isRegion, regionName, holidaysFor, holidayItems, coverage, coverageText, yearsIn, nextHoliday } from "../../logic/holidays.js";
import { calScene, stampArt, crossArt } from "./calart.js";
import { identityDay, dayKind, identityMonth, livedText, crossOf, KINDS, LABEL } from "../../logic/identity.js";
import { handOff } from "../../core/returnto.js";

const SRC = { event: "Plans", holiday: "Holidays", grow: "Grow", ledger: "Ledger", stocky: "Stocky" };
const SRC_ONE = { event: "Plan", holiday: "Holiday", running: "Running", pursuits: "Pursuits", ledger: "Bill", stocky: "Stocky" };
const DOT = { event: "--s1", holiday: "--s4", grow: "--s2", ledger: "--s8", stocky: "--s3" };
const HIDDEN_KEY = "journal-cal-hidden", MODE_KEY = "journal-cal-mode", REGION_KEY = "journal-cal-region", DRAFT_KEY = "journal-cal-draft";
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
};
const session = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch (_) { return null; } },
  set(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
};
const rm = (sen) => `RM${(sen / 100).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const longDate = (d) => fmt(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const shortDate = (d) => fmt(d, { weekday: "short", day: "numeric", month: "short" });

let H = null; // hooks from app.js
let col, unsubs = [], gen = 0, events = [], eventsReady = false, subFrom = "";
// For Today (decision 02): pending until both reads answered, cache = only this phone's copy so far, failed = a read was refused.
let evState = "pending";
let sel = today(), manual = false, lastToday = today(), mode = store.get(MODE_KEY, "month"), hidden = store.get(HIDDEN_KEY, []);
let region = store.get(REGION_KEY, DEFAULT_REGION), prefs = null;
let sheet = null, sheetMode = null, draft = null, editingId = null, baseUpdated = 0, saving = false, opener = null, flashKey = "";
// A new plan keeps one id from opening to saved, so a retry after a slow or lost answer writes the same doc (never two);
// onSaved hears the saved id when the editor was opened from elsewhere (Weekly Reflection's Plan next week).
let newId = null, onSaved = null;
let jumpOpen = false, regionOpen = false;

// ---------- lifecycle ----------
export function initCalendar(hooks) {
  H = hooks;
  const host = $("calendar");
  if (!host) return; // a guest page without the calendar
  col = collection(H.db, "calendarEvents");
  sheet = $("calSheet");
  prefs = ownPrefs("calendar");
  prefs.changed(() => { const p = prefs.get(); if (p && isRegion(p.region) && p.region !== region) { region = p.region; store.set(REGION_KEY, region); render(); } });
  host.addEventListener("click", onClick);
  host.addEventListener("keydown", onGridKey);
  host.addEventListener("change", onChange);
  sheet.addEventListener("click", onSheetClick);
  sheet.addEventListener("input", onSheetInput);
  sheet.addEventListener("change", onSheetInput);
  sheet.addEventListener("submit", (ev) => { ev.preventDefault(); save(); });
  sheet.addEventListener("cancel", (ev) => { ev.preventDefault(); dismiss(); }); // Escape / Android back
  addEventListener("hashchange", onHash);
  // A new day: today moves on; a day picked by hand stays picked.
  const tick = () => { const t = today(); if (t !== lastToday) { if (!manual || sel === lastToday) sel = t; lastToday = t; if (shown()) render(); } };
  setInterval(tick, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { tick(); if (shown()) loadHolidays(true); } });
  onHolidays(() => { if (shown()) render(); });
  loadHolidays();
}
export function startCalendar() {
  if (!col) return;
  gen++; subscribe();
}
export function stopCalendar() {
  gen++;
  unsubs.forEach((u) => u()); unsubs = []; subFrom = "";
  events = []; eventsReady = false; evState = "pending"; draft = null; editingId = null; saving = false;
  session.set(DRAFT_KEY, null);
  if (sheet?.open) sheet.close();
}
export function refreshCalendar() { if (shown()) render(); else paintShortcut(); }
// The next thing within two weeks, for Grow's Today (one line, or null).
export function calendarNext() {
  const t = today(), to = addDays(t, 14), idx = buildIndex(t, to);
  for (let d = t; d <= to; d = addDays(d, 1)) {
    const it = (idx.get(d) || []).find((x) => x.source === "event" || x.source === "holiday");
    if (it) return { date: d, title: it.title };
  }
  return null;
}

// For Today (through app.js): the Calendar's own plans over [from, to] as projection items (repeats expanded), and how
// sure that is. Holidays, bills and runs aren't included: Today has its own cards for those.
export const todayEvents = (from, to) => ({ state: evState, items: evState === "pending" || evState === "failed" ? [] : eventItems(events, from, to), events });
// Try the reads again (Today's Retry): the same two listeners, never a second copy.
export function retryCalendar() { if (!col) return; unsubs.forEach((u) => u()); unsubs = []; subFrom = ""; evState = "pending"; subscribe(); }

const shown = () => !$("calendar")?.hidden;
function subscribe() {
  // From the first visible day, but never later than today: browsing a later month mustn't hide today's plans from Today.
  const g = monthGrid(monthKey(sel)), from = g.from < today() ? g.from : today();
  if (from === subFrom && unsubs.length) return;
  unsubs.forEach((u) => u()); unsubs = []; subFrom = from;
  const my = gen, parts = { range: null, repeat: null }, cached = { range: true, repeat: true };
  const take = (k) => (snap) => {
    if (my !== gen) return; // a late answer after sign-out or a newer window
    parts[k] = snap.docs.map((d) => ({ id: d.id, ...d.data() })); cached[k] = !!snap.metadata?.fromCache;
    if (parts.range && parts.repeat) { events = mergeById(parts.range, parts.repeat); eventsReady = true; evState = cached.range || cached.repeat ? "cache" : "ready"; onEvents(); }
  };
  const fail = () => { if (my !== gen) return; evState = "failed"; H.changed?.(); };
  // Bounded reads: plans that end on or after the first visible day (long ones started earlier included), plus repeating
  // ones (a short list: each series is one doc). Single-field filters, so no composite index is needed.
  const meta = { includeMetadataChanges: true };
  unsubs.push(onSnapshot(query(col, where("endDate", ">=", from)), meta, take("range"), fail));
  unsubs.push(onSnapshot(query(col, where("repeat", "in", ["weekly", "monthly", "yearly"])), meta, take("repeat"), fail));
}
function onEvents() {
  if (sheet?.open && editingId) remoteCheck();
  if (shown()) render(); else paintShortcut();
  H.changed?.();
}

// ---------- routing ----------
function onHash() {
  if (sheet?.open && !isCalHash(location.hash)) { keepDraft(); sheet.close(); } // leaving: the typing is kept, not lost
  if (!isCalHash(location.hash)) return;
  const r = parseCalHash(location.hash, today());
  if (!r.ok) history.replaceState(null, "", calHash(r.date));
  if (r.date !== sel) { sel = r.date; manual = r.date !== today(); }
  subscribe();
  render();
}
// A picked day changes the address in place, so Back leaves the calendar instead of stepping through every tap.
function pick(d, { focus = false } = {}) {
  if (!isDate(d)) return;
  sel = d; manual = d !== today();
  history.replaceState(null, "", calHash(d));
  subscribe();
  render();
  if (focus) $("calendar").querySelector(`[data-d="${d}"]`)?.focus();
  else $("calDayTitle")?.focus({ preventScroll: true });
}

// ---------- holidays ----------
// Holiday files are shared with Dearly (shell/holidays.js): the grid's years plus this year and next.
async function loadHolidays(fresh = false) {
  const g = monthGrid(monthKey(sel));
  await fetchHolidays([...yearsIn(g.from, g.to), +today().slice(0, 4), +today().slice(0, 4) + 1], { fresh });
}
const files = holidayFiles;

// ---------- the projection ----------
function buildIndex(from, to) {
  const items = [...eventItems(events, from, to), ...holidayItems(holidaysFor(files(), region, from, to), region)];
  for (const b of H.bills?.(from, to) || []) items.push({
    key: `ledger:${b.key}`, source: "ledger", sourceId: b.key, date: b.due, endDate: b.due, start: "", end: "", title: b.c.name,
    subtitle: `${rm(b.amountSen)} · ${b.paid ? "Paid" : "Due"}`, owner: "both", status: b.paid ? "paid" : "due", actionKey: "bill", bill: b,
  });
  const runs = H.runs?.(from, to);
  for (const r of runs || []) items.push({
    key: `running:${r.id}`, source: "running", sourceId: r.id, date: r.date, endDate: r.date, start: r.time || "", end: "",
    title: r.title, subtitle: [r.detail, r.done ? "Done" : "", r.optional ? "Optional" : ""].filter(Boolean).join(" · "), owner: selfId(), status: r.done ? "done" : "", actionKey: "run",
  });
  for (const t of H.tasks?.(from, to) || []) items.push({
    key: `pursuits:${t.id}`, source: "pursuits", sourceId: t.id, date: t.due, endDate: t.due, start: "", end: "", title: t.title,
    subtitle: `${H.nameOf(t.owner) || ""}${t.status === "done" ? " · Done" : ""}`, owner: t.owner, status: t.status, actionKey: "task",
  });
  return indexItems(items, from, to);
}
// A plan linked to Stocky counts as Stocky for the filters, so "Stocky" isn't an empty chip.
const srcOf = (it) => (it.source === "event" && it.ev?.link?.journal === "stocky" ? "stocky" : it.source === "running" || it.source === "pursuits" ? "grow" : it.source);
const hiddenFor = (list) => (list || []).filter((it) => hidden.includes(srcOf(it)));
const shownFor = (list) => (list || []).filter((it) => !hidden.includes(srcOf(it)));

// ---------- Identity days ----------
// The signed-in person's own habit ticks only (never the other person's, never mixed), scored per day by logic/identity.js.
const idLog = () => { const me = selfId(); return me && H.identity ? H.identity(me) : null; };
function identityOf(log, d, t) {
  const day = log ? identityDay(log.habits, log.logs, d, t) : { done: 0, due: 0, score: null, habits: 0 };
  return { ...day, kind: dayKind(day, d, t) };
}

// ---------- drawing ----------
function render() {
  const host = $("calendar");
  if (!host || !H) return;
  // Opening straight on #calendar/<date> (a reload, a link): the address picks the day. Picks write the address, so they agree.
  const r = isCalHash(location.hash) ? parseCalHash(location.hash, today()) : null;
  if (r && r.date !== sel) { sel = r.date; manual = r.date !== today(); subscribe(); }
  const t = today(), month = monthKey(sel), g = monthGrid(month), idx = buildIndex(g.from, g.to);
  const year = +sel.slice(0, 4), cov = coverage(holidayManifest(), holidayFile(year), year);
  host.innerHTML = `<div class="cal">
    ${barHtml(g, month, t)}
    ${legendHtml()}
    <div class="cal-main">
      <section class="panel cal-board" aria-label="${mode === "agenda" ? "Agenda" : "Month"}" data-card="calboard">
        ${mode === "agenda" ? agendaHtml(idx, g) : gridHtml(g, idx, t)}
        ${reflectHtml(month, t)}
      </section>
      <div class="cal-side">
        <section class="panel cal-day" aria-labelledby="calDayTitle" data-card="calday">${dayHtml(sel, idx.get(sel) || [], t, cov, year)}</section>
        <section class="panel cal-next" aria-label="Public holidays" data-card="calnext">${nextHtml(t)}</section>
      </div>
    </div>
  </div>`;
  if (flashKey) { host.querySelector(`[data-key="${CSS.escape(flashKey)}"]`)?.classList.add("is-flash"); flashKey = ""; }
  paintShortcut();
}

function barHtml(g, month, t) {
  const [y, m] = month.split("-").map(Number);
  return `<div class="cal-bar">
    <div class="cal-row">
      <div class="cal-monthwrap">
        <button type="button" class="cal-month" data-c="jump" aria-expanded="${jumpOpen}" aria-controls="calJumpBox"><span class="cal-mname">${MONTHS[m - 1]}</span> <span class="cal-y">${y}</span> ${ico("calendar")}</button>
        <div class="cal-jump" id="calJumpBox" ${jumpOpen ? "" : "hidden"}><label>Go to a date <input type="date" id="calJump" value="${sel}"></label><button type="button" class="mini" data-c="go">Go</button></div>
      </div>
      <div class="cal-nav">
        <button type="button" class="cal-arrow" data-c="prev" aria-label="Previous month">‹</button>
        <button type="button" class="cal-today" data-c="today" ${sel === t ? 'aria-current="date"' : ""}>Today</button>
        <button type="button" class="cal-arrow" data-c="next" aria-label="Next month">›</button>
      </div>
    </div>
    <div class="cal-row">
      <div class="cal-mode" role="group" aria-label="Show">
        <button type="button" data-c="mode" data-v="month" aria-pressed="${mode === "month"}">Month</button>
        <button type="button" data-c="mode" data-v="agenda" aria-pressed="${mode === "agenda"}">Agenda</button>
      </div>
      <button type="button" class="primary cal-add" data-c="add">${ico("plus")} Add event</button>
    </div>
  </div>`;
}
// The legend is the filter: every source named in words with its dot; a tap hides or shows it.
function legendHtml() {
  return `<div class="cal-legend" role="group" aria-label="Show on the calendar">
    ${SOURCES.map((s) => `<button type="button" class="chip cal-src" data-c="src" data-v="${s}" aria-pressed="${!hidden.includes(s)}"><i class="cal-dot" style="--c:var(${DOT[s]})"></i>${SRC[s]}</button>`).join("")}
    ${hidden.length ? `<button type="button" class="link" data-c="showall">Show all</button>` : ""}
  </div>`;
}
function gridHtml(g, idx, t) {
  const log = idLog();
  const head = DAYS.map((d) => `<span class="cal-wd" aria-hidden="true"><b>${d.slice(0, 3)}</b><i>${d.slice(0, 1)}</i></span>`).join("");
  const cells = g.weeks.flat().map((d) => {
    const list = idx.get(d) || [], vis = shownFor(list), out = d.slice(0, 7) !== g.month;
    const dots = [...new Set(vis.map(srcOf))].sort((a, b) => SOURCES.indexOf(a) - SOURCES.indexOf(b)).slice(0, 4);
    const titles = vis.slice(0, 2).map((it) => `<span class="cal-t" style="--c:var(${DOT[srcOf(it)]})">${esc(it.title)}</span>`).join("");
    const more = vis.length > 2 ? `<span class="cal-more">+${vis.length - 2} more</span>` : "";
    const holiday = vis.find((it) => it.source === "holiday");
    // A passed day is crossed out in red (time only, not how it went); its Identity stamp sits above the cross.
    const past = d < t, id = !out && past ? identityOf(log, d, t) : null, kind = id && KINDS.includes(id.kind) ? id.kind : "";
    const label = `${longDate(d)}${d === t ? ", today" : ""}${past ? ", day passed" : ""}${kind ? `, ${LABEL[kind]}${id.due ? ` ${id.score}%` : ""}` : ""}${holiday ? `, ${holiday.title}` : ""}, ${vis.length ? `${vis.length} ${vis.length === 1 ? "item" : "items"}` : "nothing on"}`;
    return `<button type="button" class="cal-d${out ? " is-out" : ""}${d === t ? " is-today" : ""}${past ? " is-past" : ""}${kind ? ` is-${kind}` : ""}${holiday ? " is-hol" : ""}" data-c="day" data-d="${d}"
      aria-label="${esc(label)}" aria-pressed="${d === sel}" tabindex="${d === sel ? 0 : -1}">
      ${past ? `<span class="cal-x" aria-hidden="true">${crossArt(crossOf(d))}</span>` : ""}
      ${kind && kind !== "normal" ? `<span class="cal-stamp" aria-hidden="true">${stampArt(kind)}</span>` : ""}
      <span class="cal-n">${+d.slice(8)}</span>
      <span class="cal-dots" aria-hidden="true">${dots.map((s) => `<i class="cal-dot" style="--c:var(${DOT[s]})"></i>`).join("")}</span>
      <span class="cal-ts" aria-hidden="true">${titles}${more}</span>
    </button>`;
  }).join("");
  return `<div class="cal-grid" role="group" aria-label="${esc(MONTHS[+g.month.slice(5) - 1])} ${g.month.slice(0, 4)}. Arrow keys move between days.">${head}${cells}</div>`;
}
function agendaHtml(idx, g) {
  const days = agenda(new Map([...idx].map(([d, l]) => [d, l.map((it) => ({ ...it, source: srcOf(it) }))])), g.first, g.last, hidden);
  if (!eventsReady) return `<p class="note">Loading the month…</p>`;
  if (!days.length) return `<p class="note">${hidden.length ? "Nothing to show with these filters. " : `Nothing planned in ${MONTHS[+g.month.slice(5) - 1]} yet.`}</p>`;
  return `<ol class="cal-agenda">${days.map(({ date, items }) => `<li><button type="button" class="cal-ah" data-c="day" data-d="${date}" aria-pressed="${date === sel}">${esc(shortDate(date))}</button>
    <ul>${items.map((it) => `<li class="cal-ai"><i class="cal-dot" style="--c:var(${DOT[it.source]})"></i><span class="cal-src-t">${esc(SRC_ONE[it.source] || SRC[it.source])}</span> ${esc(it.title)}${it.start ? ` <small>${esc(it.start)}</small>` : ""}</li>`).join("")}</ul></li>`).join("")}</ol>`;
}

function timeText(it) {
  if (!it.start && it.source !== "event" && it.source !== "holiday") return "";
  if (!it.start) return it.endDate && it.endDate !== it.date && it.source === "event" ? `All day · until ${shortDate(it.endDate)}` : "All day";
  return `${it.start}${it.end ? `–${it.end}` : ""} Malaysia time`;
}
function dayHtml(d, list, t, cov, year) {
  const vis = shownFor(list), off = hiddenFor(list);
  const rows = vis.map((it) => itemHtml(it)).join("");
  const covNote = cov === "missing" || cov === "partial" ? coverageText(cov, year, region) : cov === "loading" ? "Loading holidays…" : "";
  const stale = holidayStale(year) ? " Holidays are from the last copy on this phone." : "";
  let empty = "";
  if (!vis.length) {
    if (!eventsReady) empty = `<p class="note" role="status">Loading this day…</p>`;
    else if (off.length) empty = `<p class="note">${off.length} ${off.length === 1 ? "thing is" : "things are"} hidden by the filters. <button type="button" class="link" data-c="showall">Show all</button></p>`;
    else empty = `<p class="note">Nothing on this day${cov === "missing" ? "" : ", and no public holiday"}.</p>`;
  } else if (off.length) empty = `<p class="note">${off.length} more hidden by the filters. <button type="button" class="link" data-c="showall">Show all</button></p>`;
  return `<div class="cal-dhead">
      <div><p class="eyebrow">${d === t ? "Today" : DAYS[weekday(d)]}</p><h2 id="calDayTitle" tabindex="-1">${esc(fmt(d, { day: "numeric", month: "long", year: "numeric" }))}</h2></div>
      <button type="button" class="mini" data-c="add">${ico("plus")} Add event</button>
    </div>
    ${identityHtml(d, t)}
    ${rows ? `<ul class="cal-items" aria-live="polite">${rows}</ul>` : ""}
    ${empty}
    ${dearlyHtml(d, t)}
    ${covNote || stale ? `<p class="note cal-cov">${esc(covNote + stale)}</p>` : ""}`;
}
function itemHtml(it) {
  const s = srcOf(it), who = it.source === "event" ? (it.owner === "both" ? "Both of you" : `${H.nameOf(it.owner) || "One of you"}'s`) : "";
  let acts = "";
  if (it.source === "event") acts = `<button type="button" class="mini" data-c="open" data-id="${esc(it.sourceId)}">Details</button>`;
  else if (it.source === "holiday") acts = `<button type="button" class="mini" data-c="plan" data-d="${it.date}">Plan this day</button>`;
  else if (it.source === "ledger") acts = it.bill.paid
    ? `<button type="button" class="mini" data-c="undo" data-k="${esc(it.sourceId)}">Undo paid</button><a class="btn mini" href="#ledger">Open Ledger</a>`
    : `<button type="button" class="mini go" data-c="pay" data-k="${esc(it.sourceId)}">Mark paid</button><a class="btn mini" href="#ledger">Open Ledger</a>`;
  else if (it.source === "running") acts = `<a class="btn mini" href="#train/s/${encodeURIComponent(it.sourceId)}">Open session</a>`;
  else if (it.source === "pursuits") acts = `<button type="button" class="mini" data-c="task" data-id="${esc(it.sourceId)}">Open in Pursuits</button>`;
  return `<li class="cal-item${it.status === "done" || it.status === "paid" ? " is-done" : ""}" data-key="${esc(it.key)}" style="--c:var(${DOT[s]})">
    <div class="cal-ibody">
      <p class="cal-ilabel"><span class="cal-src-t">${esc(SRC_ONE[it.source] || SRC[s])}</span>${who ? ` · ${esc(who)}` : ""}${it.ev?.repeat && it.ev.repeat !== "none" ? ` · repeats ${esc(it.ev.repeat)}` : ""}</p>
      <p class="cal-ititle">${esc(it.title)}</p>
      <p class="cal-imeta">${esc([timeText(it), it.subtitle].filter(Boolean).join(" · "))}</p>
    </div>
    <div class="cal-iacts">${acts}</div>
  </li>`;
}
// The picked day's Identity score: the stamp, its word, the exact percent and a bar; today in progress; never a guessed 0.
function identityHtml(d, t) {
  const log = idLog();
  if (!log || d > t) return "";
  const { score, kind, done, due, habits } = identityOf(log, d, t), has = Number.isFinite(score);
  const word = kind === "today" ? "In progress" : LABEL[kind];
  const of = `${done} of ${due} ${due === 1 ? "habit" : "habits"}`;
  const sub = !has ? (habits ? "No habits were due that day" : "No habits going then, so nothing to score") : kind === "today" ? `${of} done today, so far` : `${of} done that day`;
  return `<div class="cal-id is-${kind}">
    <span class="cal-idart" aria-hidden="true">${stampArt(KINDS.includes(kind) ? kind : "normal")}</span>
    <div class="cal-idbody">
      <p class="cal-ilabel"><span class="cal-src-t">Identity</span> · just you</p>
      <p class="cal-idword"><strong>${esc(word)}</strong>${has ? ` <b>${score}%</b>` : ""}</p>
      <p class="cal-imeta">${esc(sub)}</p>
      ${has ? `<div class="cal-idbar" role="img" aria-label="${score}% of the habits done"><i style="width:${score}%"></i></div>` : ""}
    </div>
    <a class="btn mini" href="#habits">Habits</a>
  </div>`;
}
// Under the month: how the finished days went (today, later days and unrecorded days left out), what the pictures mean,
// and how much of the month is lived.
function reflectHtml(month, t) {
  const log = idLog(), m = identityMonth(log?.habits || [], log?.logs || {}, month, t);
  const counts = log ? `<div class="cal-counts">${KINDS.map((k) => `<div><span class="cal-cstamp" aria-hidden="true">${stampArt(k)}</span><b>${m.counts[k]}</b> ${LABEL[k]}</div>`).join("")}</div>` : "";
  return `<div class="cal-reflect">
    ${counts}
    <p class="cal-lived">${esc(livedText(m))}</p>
    <p class="cal-key"><span><i class="cal-keyx" aria-hidden="true">${crossArt(1)}</i>Day passed</span>${log ? " · Your habits: over 60% sunny, 30–60% cloudy, under 30% rain, none due plain" : ""}</p>
  </div>`;
}
// Dearly: only the signed-in person's own memories, by title (never the words or photos), and a way to write one.
function dearlyHtml(d, t) {
  const me = selfId();
  if (!me || d > t) return "";
  const mine = (H.diary?.() || []).filter((e) => e.person === me && e.date === d && !e.deleted);
  return `<div class="cal-dearly"><p class="cal-ilabel"><span class="cal-src-t">Dearly</span> · just you</p>
    ${mine.map((e) => `<a class="btn mini" href="#diary/read/${encodeURIComponent(e.id)}">Read “${esc(e.title || "your memory")}”</a>`).join("")}
    <button type="button" class="mini" data-c="write" data-d="${d}">${ico("pen")} Write in Dearly</button></div>`;
}
function nextHtml(t) {
  const next = nextHoliday(files(), region, t), y = +t.slice(0, 4);
  const list = holidaysFor(files(), region, `${y}-01-01`, `${y}-12-31`);
  const away = next ? Math.round((Date.parse(next.date) - Date.parse(t)) / 864e5) : 0;
  return `<div class="cal-art" aria-hidden="true">${calScene()}</div>
    <p class="eyebrow">Next public holiday · ${esc(regionName(region))}</p>
    ${next ? `<h3 class="cal-hname">${esc(next.title)}</h3><p class="note">${esc(longDate(next.date))} · ${away === 0 ? "today" : away === 1 ? "tomorrow" : `in ${away} days`}${next.status === "provisional" ? " · not yet confirmed" : ""}</p>
      <button type="button" class="mini" data-c="day" data-d="${next.date}">See that day</button>`
      : `<p class="note">${holidayManifest() === undefined ? "Loading holidays…" : holidayManifest() === null ? "Holiday data isn't available right now." : "No holiday data after this yet."}</p>`}
    <div class="cal-region">
      <button type="button" class="link" data-c="region" aria-expanded="${regionOpen}" aria-controls="calRegionBox">Holidays for ${esc(regionName(region))} · Change</button>
      <div id="calRegionBox" ${regionOpen ? "" : "hidden"}><label>State or territory <select id="calRegion">${REGIONS.map((r) => `<option value="${r.code}"${r.code === region ? " selected" : ""}>${esc(r.name)}</option>`).join("")}</select></label>
      <p class="note">Your own setting. It changes only which holidays show, never a plan or the other person's choice.</p></div>
    </div>
    ${list.length ? `<details class="cal-year"><summary>All ${y} holidays in ${esc(regionName(region))} (${list.length})</summary>
      <ul>${list.map((r) => `<li><button type="button" class="link" data-c="day" data-d="${r.date}">${esc(shortDate(r.date))}</button> ${esc(r.title)}${r.status === "provisional" ? ' <small class="note">to be confirmed</small>' : ""}</li>`).join("")}</ul></details>` : ""}`;
}

// The phone's date shortcut beside the top bar (shell/topbar.js puts the link there): today's day number.
function paintShortcut() {
  const a = $("calShort"); if (!a) return;
  const n = String(+today().slice(8));
  if (a.dataset.n !== n) { a.dataset.n = n; a.querySelector("b").textContent = n; }
}

// ---------- taps ----------
function onClick(ev) {
  const b = ev.target.closest("[data-c]"); if (!b) return;
  const c = b.dataset.c;
  if (c === "day") pick(b.dataset.d, { focus: b.classList.contains("cal-d") });
  else if (c === "prev" || c === "next") { const d = shiftMonth(sel, c === "prev" ? -1 : 1); pick(d); loadHolidays(); }
  else if (c === "today") { manual = false; pick(today()); }
  else if (c === "jump") { jumpOpen = !jumpOpen; render(); if (jumpOpen) { const i = $("calJump"); i?.focus(); try { i?.showPicker?.(); } catch (_) {} } }
  else if (c === "go") { const v = $("calJump")?.value; jumpOpen = false; if (isDate(v)) { pick(v); loadHolidays(); } else render(); }
  else if (c === "mode") { mode = b.dataset.v; store.set(MODE_KEY, mode); render(); }
  else if (c === "src") { const s = b.dataset.v; hidden = hidden.includes(s) ? hidden.filter((x) => x !== s) : [...hidden, s]; store.set(HIDDEN_KEY, hidden); render(); $("calendar").querySelector(`[data-c="src"][data-v="${s}"]`)?.focus(); }
  else if (c === "showall") { hidden = []; store.set(HIDDEN_KEY, hidden); render(); }
  else if (c === "add" || c === "plan") openEditor(null, b.dataset.d || sel, b);
  else if (c === "open") openDetail(b.dataset.id, b);
  else if (c === "pay" || c === "undo") payToggle(b.dataset.k, c === "pay");
  else if (c === "task") { if (!H.focusTask?.(b.dataset.id)) toast("That task isn't there any more.", { kind: "info" }); }
  else if (c === "write") { H.forSelf?.(); H.seedDiary?.(b.dataset.d); handOff(); location.hash = "#diary/write"; }
  else if (c === "region") { regionOpen = !regionOpen; render(); if (regionOpen) $("calRegion")?.focus(); }
}
function onChange(ev) {
  if (ev.target.id === "calRegion" && isRegion(ev.target.value)) {
    region = ev.target.value; store.set(REGION_KEY, region);
    if (selfId()) prefs.save({ region }, `Holidays now for ${regionName(region)}.`);
    render(); $("calRegion")?.focus();
  }
  if (ev.target.id === "calJump" && isDate(ev.target.value)) { jumpOpen = false; pick(ev.target.value); loadHolidays(); }
}
// Arrow keys move the picked day; Home / End the week; Page Up / Down the month.
function onGridKey(ev) {
  if (!ev.target.classList?.contains("cal-d")) return;
  const d = ev.target.dataset.d, k = ev.key;
  const to = k === "ArrowLeft" ? addDays(d, -1) : k === "ArrowRight" ? addDays(d, 1) : k === "ArrowUp" ? addDays(d, -7) : k === "ArrowDown" ? addDays(d, 7)
    : k === "Home" ? addDays(d, -weekday(d)) : k === "End" ? addDays(d, 6 - weekday(d)) : k === "PageUp" ? shiftMonth(d, -1) : k === "PageDown" ? shiftMonth(d, 1) : null;
  if (!to) return;
  ev.preventDefault();
  pick(to, { focus: true });
}
async function payToggle(key, pay) {
  const b = (H.bills?.(addDays(sel, -40), addDays(sel, 40)) || []).find((x) => x.key === key);
  if (!b) return;
  if (pay) {
    try { await H.payBill(b.c.id, b.month, ""); } catch (_) { return; }
    flashKey = `ledger:${key}`;
    toast(`${b.c.name} marked paid.`, { action: { label: "Undo", run: () => H.undoPayBill(b.c.id, b.month) } });
  } else {
    const ok = await confirmDelete({ title: `Undo paid for ${b.c.name}?`, yes: "Undo paid", body: `<p>The tick for ${esc(b.c.name)} this month goes, in Ledger too. The bill stays.</p>` });
    if (ok) { await H.undoPayBill(b.c.id, b.month); toast(`${b.c.name} is due again.`); }
  }
}

// ---------- the plan sheet: details, add, edit ----------
const evById = (id) => events.find((e) => e.id === id);
function openSheet(btn) { opener = btn || document.activeElement; if (!sheet.open) sheet.showModal(); }
function closeSheet() {
  onSaved = null; newId = null;
  sheetMode = null; editingId = null; draft = null; saving = false;
  if (sheet.open) sheet.close();
  if (opener?.isConnected) opener.focus(); else $("calDayTitle")?.focus();
}
function openDetail(id, btn) {
  const e = evById(id);
  if (!e) { toast("That plan isn't there any more.", { kind: "info" }); return; }
  sheetMode = "detail"; editingId = id;
  const me = selfId(), can = mayEdit(e, me), link = e.link?.journal;
  sheet.innerHTML = `<div class="gsin cal-sheet">
    <p class="eyebrow">${esc(e.owner === "both" ? "Both of you" : ownerText(e.owner, H.nameOf))}</p>
    <h2 id="calSheetTitle"></h2>
    <p class="cal-imeta">${esc(longDate(e.date))}${e.endDate && e.endDate !== e.date ? ` to ${esc(longDate(e.endDate))}` : ""}</p>
    <p class="cal-imeta">${esc(e.start ? `${e.start}–${e.end} Malaysia time` : "All day")}${e.repeat !== "none" ? ` · ${esc(repeatText(e.repeat, e.date))}` : ""}</p>
    ${e.place ? `<p class="cal-imeta">${ico("road")} <span data-t="place"></span></p>` : ""}
    ${e.note ? `<p class="cal-note" data-t="note"></p>` : ""}
    ${link ? (LINKS[link] ? `<button type="button" class="mini" data-s="link" data-v="${link}">${ico("next")} Open ${esc(LINKS[link].label)}</button>`
      : `<p class="note">This link isn't available any more.${can ? ` <button type="button" class="link" data-s="unlink">Unlink it</button>` : ""}</p>`) : ""}
    ${can ? "" : `<p class="viewonly" role="note">${ico("eye")} ${esc(H.nameOf(e.owner) || "They")}'s own plan. You can see it; only ${esc(H.nameOf(e.owner) || "they")} can change it.</p>`}
    <div class="actions">${can ? `<button type="button" class="primary" data-s="edit">Edit</button><button type="button" class="danger" data-s="delete">Delete${e.repeat !== "none" ? " series" : ""}</button>` : ""}<button type="button" data-s="close">Close</button></div>
  </div>`;
  sheet.querySelector("#calSheetTitle").textContent = e.title; // textContent: whatever was typed
  sheet.querySelector('[data-t="place"]') && (sheet.querySelector('[data-t="place"]').textContent = e.place);
  sheet.querySelector('[data-t="note"]') && (sheet.querySelector('[data-t="note"]').textContent = e.note);
  openSheet(btn);
}
function blankDraft(date) {
  return { title: "", date, endDate: date, multi: false, allDay: true, start: "", end: "", owner: "both", repeat: "none", place: "", note: "", link: "", more: false };
}
// From another page (Dearly's Weekly Reflection): the same editor over that page, explicit Save only, nothing saved by
// opening it. `id` = edit that saved plan; `done(id)` hears the saved plan's id.
export function openPlan({ id = null, date = null, btn = null, done = null } = {}) {
  if (!sheet) return;
  openEditor(id, date, btn);
  onSaved = sheetMode === "edit" ? done : null;
}
function openEditor(id, date, btn) {
  onSaved = null;
  const me = selfId();
  if (!me) { toast("Sign in to add plans.", { kind: "info" }); return; }
  const e = id ? evById(id) : null;
  if (id && (!e || !mayEdit(e, me))) { toast("Only its owner can change this plan.", { kind: "info" }); return; }
  sheetMode = "edit"; editingId = id || null; baseUpdated = e?.updated || 0; newId = null;
  const kept = session.get(DRAFT_KEY);
  let restored = false;
  if (e && kept?.person === me && kept.id === id && kept.draft) { draft = kept.draft; restored = true; }
  else if (e) draft = { title: e.title, date: e.date, endDate: e.endDate, multi: e.endDate !== e.date, allDay: !e.start, start: e.start, end: e.end, owner: e.owner,
    repeat: e.repeat, place: e.place, note: e.note, link: e.link?.journal || "", more: !!(e.place || e.note || e.link) };
  else if (!e && kept && kept.person === me && !kept.id && kept.draft?.title) { draft = kept.draft; restored = true; }
  else draft = blankDraft(isDate(date) ? date : sel);
  paintEditor(restored);
  openSheet(btn);
  const f = sheet.querySelector("#calTitle"); f?.focus(); if (f && !restored) f.select();
}
function paintEditor(restored = false) {
  const d = draft, me = selfId(), e = editingId ? evById(editingId) : null, myName = H.nameOf(me) || "Me";
  const ownerLocked = !!e;
  sheet.innerHTML = `<form class="gsin cal-sheet cal-form" data-form novalidate>
    <h2 id="calSheetTitle">${e ? "Edit plan" : "Add a plan"}</h2>
    ${restored ? `<p class="note" role="status">Your unsaved plan is back.</p>` : ""}
    <p class="cal-remote note" id="calRemote" role="alert" hidden></p>
    <label>Name<input id="calTitle" name="title" maxlength="${MAX.title}" autocomplete="off" enterkeyhint="done" required value="${esc(d.title)}"></label>
    <p class="cal-err" data-err="title"></p>
    <label>Day<input type="date" id="calDate" name="date" value="${esc(d.date)}" required></label>
    <p class="cal-err" data-err="date"></p>
    <div class="cal-toggles">
      <label class="cal-switch"><input type="checkbox" name="allDay" ${d.allDay || d.multi ? "checked" : ""} ${d.multi ? "disabled" : ""}><span>All day</span></label>
      <label class="cal-switch"><input type="checkbox" name="multi" ${d.multi ? "checked" : ""} ${d.repeat !== "none" ? "disabled" : ""}><span>More than one day</span></label>
    </div>
    <div class="cal-times" ${d.allDay || d.multi ? "hidden" : ""}>
      <label>Starts<input type="time" name="start" value="${esc(d.start)}"></label>
      <label>Ends<input type="time" name="end" value="${esc(d.end)}"></label>
      <p class="note">Malaysia time</p>
    </div>
    <p class="cal-err" data-err="start"></p><p class="cal-err" data-err="end"></p>
    <div class="cal-ends" ${d.multi ? "" : "hidden"}><label>Last day (included)<input type="date" name="endDate" value="${esc(d.endDate)}"></label></div>
    <p class="cal-err" data-err="endDate"></p>
    <fieldset class="cal-for"><legend>For</legend>
      ${ownerLocked ? `<p class="note">${esc(d.owner === "both" ? "Both of you · either can change it" : ownerText(d.owner, H.nameOf))}</p>`
        : `<div class="seg"><input type="radio" name="owner" id="calOwnBoth" value="both" ${d.owner === "both" ? "checked" : ""}><label for="calOwnBoth">Both of us</label>
        <input type="radio" name="owner" id="calOwnMe" value="${esc(me)}" ${d.owner === me ? "checked" : ""}><label for="calOwnMe">Just ${esc(myName)}</label></div>
        <p class="note" id="calOwnHint">${d.owner === "both" ? "Both of you can see it; either of you can change it." : "Both of you can see it; only you can change it."}</p>`}
    </fieldset>
    <label>Repeat<select name="repeat" ${d.multi ? "disabled" : ""}>
      ${[["none", "Never"], ["weekly", "Every week"], ["monthly", "Every month"], ["yearly", "Every year"]].map(([v, l]) => `<option value="${v}"${d.repeat === v ? " selected" : ""}>${l}</option>`).join("")}
    </select></label>
    <p class="note" id="calRepeatText">${esc(repeatNote(d))}</p>
    <p class="cal-err" data-err="repeat"></p>
    <details class="cal-moreform" ${d.more ? "open" : ""}><summary>Place, link and notes</summary>
      <label>Place<input name="place" maxlength="${MAX.place}" value="${esc(d.place)}" autocomplete="off"></label>
      <p class="cal-err" data-err="place"></p>
      <label>Link to<select name="link"><option value="">Nothing</option>${Object.entries(LINKS).map(([k, v]) => `<option value="${k}"${d.link === k ? " selected" : ""}>${esc(v.label)}</option>`).join("")}</select></label>
      <p class="cal-err" data-err="link"></p>
      <label>Notes<textarea name="note" rows="3" maxlength="${MAX.note}">${esc(d.note)}</textarea></label>
      <p class="cal-err" data-err="note"></p>
    </details>
    <p class="note cal-overlap" id="calOverlap" role="status"></p>
    <p class="cal-err" data-err="form" data-err-owner></p>
    <div class="actions cal-actions"><button type="submit" class="primary" id="calSave">Save</button><button type="button" data-s="cancel">Cancel</button></div>
  </form>`;
  paintOverlap();
}
const repeatNote = (d) => (d.repeat === "none" ? "" : `${repeatText(d.repeat, d.date)} Changing or deleting it changes every repeat.`);
function readForm() {
  const f = sheet.querySelector("form"); if (!f || !draft) return;
  const v = (n) => f.elements[n]?.value ?? "";
  Object.assign(draft, { title: v("title"), date: v("date"), place: v("place"), note: v("note"), link: v("link"), repeat: v("repeat") || draft.repeat,
    multi: !!f.elements.multi?.checked, allDay: !!f.elements.allDay?.checked, start: v("start"), end: v("end"), endDate: v("endDate") || draft.endDate,
    more: !!f.querySelector("details")?.open });
  if (f.elements.owner) draft.owner = [...f.querySelectorAll('[name="owner"]')].find((x) => x.checked)?.value || draft.owner;
}
function onSheetInput(ev) {
  if (sheetMode !== "edit") return;
  const f = sheet.querySelector("form"); if (!f) return;
  f.dataset.dirty = "1";
  const before = { ...draft };
  readForm();
  const n = ev.target.name;
  if (n === "allDay" && !draft.allDay && !draft.start) { // choosing a time: a sensible hour to start from
    const h = new Date().getHours(), s = draft.date === today() && h < 23 ? `${String(h + 1).padStart(2, "0")}:00` : "09:00";
    draft.start = s; draft.end = endFor(s); f.elements.start.value = s; f.elements.end.value = draft.end;
  }
  if (n === "start" && isTimeOk(draft.start) && (!draft.end || draft.end <= before.start || draft.end <= draft.start)) { draft.end = endFor(draft.start); f.elements.end.value = draft.end; }
  if (n === "multi") {
    if (draft.multi && (!draft.endDate || draft.endDate < draft.date)) { draft.endDate = draft.date; f.elements.endDate.value = draft.date; }
    f.elements.allDay.checked = draft.multi || draft.allDay; f.elements.allDay.disabled = draft.multi; f.elements.repeat.disabled = draft.multi;
  }
  if (n === "repeat") f.elements.multi.disabled = draft.repeat !== "none";
  if (n === "owner" && $("calOwnHint")) $("calOwnHint").textContent = draft.owner === "both" ? "Both of you can see it; either of you can change it." : "Both of you can see it; only you can change it.";
  sheet.querySelector(".cal-times").hidden = draft.allDay || draft.multi;
  sheet.querySelector(".cal-ends").hidden = !draft.multi;
  $("calRepeatText").textContent = repeatNote(draft);
  keepDraft();
  paintOverlap();
}
const isTimeOk = (t) => /^\d{2}:\d{2}$/.test(t || "");
function paintOverlap() {
  const el = $("calOverlap"); if (!el || !draft) return;
  const me = selfId(), owner = editingId ? evById(editingId)?.owner || draft.owner : draft.owner;
  const hits = !draft.allDay && !draft.multi && isTimeOk(draft.start) && isTimeOk(draft.end) && isDate(draft.date)
    ? overlapsWith({ id: editingId, start: draft.start, end: draft.end, owner: owner || me }, events, draft.date) : [];
  el.textContent = hits.length ? `Heads up: this overlaps ${hits.map((h) => `“${h.title}” (${h.start}–${h.end})`).join(", ")}. You can still save it.` : "";
}
// The typing survives leaving the page (Back, a link, the wheel): it comes back the next time this plan (or a new one) opens.
function keepDraft() { if (draft && sheetMode === "edit") session.set(DRAFT_KEY, { person: selfId(), id: editingId, draft }); }
async function dismiss() {
  if (sheetMode === "edit" && sheet.querySelector("form")?.dataset.dirty) {
    const ok = await confirmDelete({ title: "Discard this plan?", yes: "Discard", body: "<p>What you typed here isn't saved yet.</p>", note: "Keep goes back to it." });
    if (!ok) { sheet.querySelector("#calTitle")?.focus(); return; }
    session.set(DRAFT_KEY, null);
  }
  closeSheet();
}
function showErrors(errors) {
  sheet.querySelectorAll(".cal-err").forEach((p) => { p.textContent = errors?.[p.dataset.err] || ""; });
  const first = errors && Object.keys(errors)[0];
  if (first) (sheet.querySelector(`[name="${first}"]`) || sheet.querySelector("#calTitle"))?.focus();
}
async function save({ asNew = false } = {}) {
  if (saving || sheetMode !== "edit") return; // a double tap saves once
  readForm();
  const me = selfId(), old = editingId && !asNew ? evById(editingId) : null;
  if (editingId && !asNew && !old) { remoteCheck(); return; }
  const { errors, doc: body } = checkEvent({ ...draft, link: draft.link || null }, { self: me, old, now: Date.now() });
  showErrors(errors);
  if (errors) return;
  saving = true; $("calSave").disabled = true;
  if (!old && !newId) newId = doc(col).id;
  const ref = doc(H.db, "calendarEvents", old ? editingId : newId);
  try {
    await H.commit(() => setDoc(ref, body), old ? "Plan updated." : "Plan saved.");
  } catch (_) { saving = false; if ($("calSave")) $("calSave").disabled = false; keepDraft(); return; } // the draft stays as typed
  session.set(DRAFT_KEY, null);
  newId = null;
  const done = onSaved; onSaved = null;
  done?.(ref.id);
  const shownNow = hidden.includes(body.link?.journal === "stocky" ? "stocky" : "event");
  if (shownNow) { hidden = hidden.filter((s) => s !== "event" && s !== "stocky"); store.set(HIDDEN_KEY, hidden); toast("Saved. Plans are showing again so you can see it."); }
  flashKey = `event:${ref.id}:${body.date}`;
  sel = body.date; manual = body.date !== today();
  if (isCalHash(location.hash)) history.replaceState(null, "", calHash(sel)); // opened from another page: it stays put
  closeSheet();
  subscribe(); render();
}
// Someone changed or deleted the plan on the other phone while it's being edited: keep the typing, offer a way on.
function remoteCheck() {
  const el = $("calRemote"); if (!el || sheetMode !== "edit" || !editingId) return;
  const e = evById(editingId);
  if (!e) { el.hidden = false; el.innerHTML = `This plan was deleted on the other phone. Your typing is kept. <button type="button" class="link" data-s="asnew">Save it as a new plan</button>`; return; }
  if (e.updated !== baseUpdated) { el.hidden = false; el.innerHTML = `This plan was just changed on the other phone. <button type="button" class="link" data-s="reload">Show their version</button> or <button type="button" class="link" data-s="asnew">save yours as a new plan</button>.`; }
}
async function onSheetClick(ev) {
  if (ev.target === sheet) { dismiss(); return; } // the dimmed backdrop
  const b = ev.target.closest("[data-s]"); if (!b) return;
  const s = b.dataset.s, e = editingId ? evById(editingId) : null;
  if (s === "close") closeSheet();
  else if (s === "cancel") dismiss();
  else if (s === "edit") openEditor(editingId, null, opener);
  else if (s === "reload") { if (e) openEditor(e.id, null, opener); }
  else if (s === "asnew") { readForm(); const d = { ...draft }; editingId = null; baseUpdated = 0; draft = { ...d, owner: d.owner === "both" || d.owner === selfId() ? d.owner : "both" }; paintEditor(); sheet.querySelector("form").dataset.dirty = "1"; save({ asNew: true }); }
  else if (s === "link") { const j = b.dataset.v; if (LINKS[j]) { closeSheet(); H.openLink?.(j, sel); handOff(); location.hash = LINKS[j].hash; } }
  else if (s === "unlink" && e && mayEdit(e, selfId())) {
    const { errors, doc: body } = checkEvent({ ...e, multi: e.endDate !== e.date, allDay: !e.start, link: null }, { self: selfId(), old: e, now: Date.now() });
    if (!errors) { await H.commit(() => setDoc(doc(H.db, "calendarEvents", e.id), body), "Link removed. The plan stays."); openDetail(e.id, opener); }
  } else if (s === "delete" && e) {
    const series = e.repeat !== "none";
    const ok = await confirmDelete({
      title: `Delete “${e.title}”?`, yes: series ? "Delete every repeat" : "Delete plan",
      body: `<p>${series ? `This deletes the whole series (${esc(repeatText(e.repeat, e.date))}), every past and future repeat.` : `The plan on ${esc(longDate(e.date))} goes for both of you.`}${e.link ? ` What it links to in ${esc(LINKS[e.link.journal]?.label || "the journal")} stays as it is.` : ""}</p>`,
    });
    if (!ok) return;
    try { await H.commit(() => deleteDoc(doc(H.db, "calendarEvents", e.id)), series ? "Series deleted." : "Plan deleted."); } catch (_) { return; }
    closeSheet(); render();
  }
}
