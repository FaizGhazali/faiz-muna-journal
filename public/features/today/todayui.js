// Today (decision 02, handoff docs/implementation-handoffs/02-today): the app-wide page at #today that answers "What
// deserves my attention now?" for the signed-in person. Not Grow's Today (#grow), not a sixth wheel slot.
// One priority (logic/today.js choosePriority) with Later · 1 hour and Dismiss today, the next Calendar plans, two
// shortcuts, up to three favourite cards and a short household line; My Today (opening page, shortcuts, cards) is edited
// in place and saved to the person's own prefs. Everything is read through hooks from app.js; nothing here writes to
// another journal: bills are ticked in Ledger by the person, from the bill's own row.
import { $, esc, today, addDays, parse } from "../../core/util.js";
import { bedroomHtml } from "../grow/bedroom.js";
import { spot } from "../../core/spots.js";
import { ico } from "../../core/icons.js";
import { toast } from "../../core/toast.js";
import { handOff } from "../../core/returnto.js";
import { rm } from "../../logic/ledger.js";
import { greeting } from "../../logic/grow.js";
import { move } from "../../logic/board.js";
import { featureById, canUse } from "../../logic/discovery.js";
import {
  eventCandidates, planCandidates, goalCandidate, optionalCandidates, choosePriority, suppress, cleanHidden, nextExpiry,
  cleanToday, checkToday, upcoming, sharedUpdates, OPENINGS, OPENING_NAMES, SHORTCUTS, SHORTCUT_NAMES, FAVOURITES,
  FAVOURITE_NAMES, FAV_MAX,
} from "../../logic/today.js";
import { todayCard, cleanDismissed, anniversary, newMilestone, cleanRetention } from "../../logic/retention.js";
import { titleOf, preview } from "../../logic/diary.js";

let H = null; // hooks from app.js
let gen = 0, queued = false, stale = true, ticker = null, expiry = null;
let edit = null; // My Today draft while it's open: { opening, shortcuts, favourites, base, busy, msg, conflict }
let memHidden = {}; // set-aside keys when this phone's storage can't be used
const SHORT = { // where each shortcut goes, and the Show me how feature that says whether it can be used now
  ledger: { href: "#ledger", feature: "spend", spot: "ledger" }, stocky: { href: "#stocky", feature: "stocky", spot: "stocky" },
  meals: { href: "#meals", feature: "meal", spot: "meals" }, diary: { href: "#diary", feature: "diary", spot: "diary" },
  weight: { href: "#grow", feature: null, spot: "weight" },
};
const FAV = { habits: { href: "#habits", spot: "weight" }, stocky: { href: "#stocky", spot: "stocky" }, meals: { href: "#meals", spot: "meals" }, ledger: { href: "#ledger", spot: "ledger" } };
const SLOT_NAMES = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snack" };

// ---------- lifecycle ----------
export function initToday(hooks) {
  H = hooks;
  const host = $("today"); if (!host) return;
  host.addEventListener("click", onClick);
  host.addEventListener("change", onChange);
  H.wireInsight?.(host); // the one contextual Insights card (features/insights/insightsui.js) handles its own taps
  host.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && edit && !edit.busy) { ev.preventDefault(); cancelEdit(); } });
  // After the page switch (showView runs on the same event): leaving drops an unsaved My Today draft (nothing typed in it).
  addEventListener("hashchange", () => { if (location.hash !== "#today" && edit && !edit.busy) edit = null; setTimeout(refreshToday, 0); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshToday(); });
  // The date line and "in 30 minutes" move on; a set-aside item comes back; midnight starts a new day.
  ticker = setInterval(() => { if (shown()) refreshToday(); }, 30000);
}
// Called by app.js whenever a source changes (bills, Calendar, activities, Running, Stocky, prefs). Coalesced into one
// draw (a timer, not a frame: frames stop in a background tab), and only while the page shows; otherwise it's drawn
// fresh when it next opens.
export function refreshToday() {
  stale = true;
  if (!shown() || queued) return;
  queued = true;
  const my = gen;
  setTimeout(() => { queued = false; if (my === gen && shown()) render(); }, 0);
}
// Signed out: nothing of the last person stays (draft, timers, set-aside memory).
export function stopToday() { gen++; edit = null; memHidden = {}; memDismissed = {}; clearTimeout(expiry); expiry = null; stale = true; const h = $("today"); if (h) h.innerHTML = ""; }
// From Settings: open My Today on the Today page.
export function openMyToday() {
  if (location.hash !== "#today") location.hash = "#today";
  setTimeout(() => { startEdit(); render(); $("tdOpening")?.focus(); }, 80);
}
const shown = () => !!$("today") && !$("today").hidden;

// ---------- set aside (this phone, per person) ----------
const hideKey = () => `journal-today-hide-${H.self()}`;
function readHidden() {
  const now = Date.now();
  try { const v = localStorage.getItem(hideKey()); return cleanHidden(v ? JSON.parse(v) : memHidden, now); } catch (_) { return cleanHidden(memHidden, now); }
}
function writeHidden(map) { memHidden = map; try { localStorage.setItem(hideKey(), JSON.stringify(map)); } catch (_) {} }

// ---------- what's known ----------
// Every source and how sure it is: ready (the database's answer), cache (this phone's copy), pending, failed.
function gather() {
  const self = H.self(), day = today(), now = Date.now();
  const bills = H.bills(day);
  const cal = H.events(day, addDays(day, 14));
  const acts = H.activities(self);
  const runs = H.runs(); // null while the plan loads
  const toBuy = H.listCount(); // null while the list loads
  const states = { bills: bills.state, calendar: cal.state, activities: acts.state, running: runs === null ? "pending" : "ready" };
  const candidates = [
    ...bills.candidates,
    ...eventCandidates(cal.items, self, now),
    ...planCandidates({ runs: runs || [], tasks: acts.tasks }, day),
    ...goalCandidate(acts.goal, day),
    ...optionalCandidates({ toBuy: toBuy || 0 }, day),
  ];
  return { self, day, now, states, candidates, cal, acts, toBuy, bills };
}
const overall = (states) => {
  const v = Object.values(states);
  return v.includes("failed") ? "failed" : v.includes("pending") ? "pending" : v.includes("cache") ? "cache" : "ready";
};
const NAMES = { bills: "bills", calendar: "Calendar", activities: "plans", running: "running plan" };

// ---------- drawing ----------
function render() {
  const host = $("today"); if (!host || !H?.self()) return;
  stale = false;
  const g = gather(), hidden = readHidden();
  const pick = choosePriority(g.candidates, { now: g.now, hidden });
  clearTimeout(expiry);
  const back = nextExpiry(hidden, g.now);
  if (back) expiry = setTimeout(refreshToday, Math.max(1000, back - Date.now() + 200));
  const prefs = cleanToday(H.prefs().raw);
  const keepFocus = document.activeElement && host.contains(document.activeElement) ? focusKey(document.activeElement) : null;
  host.innerHTML = `<section class="panel td-page" data-card="today">
    ${headHtml(g)}
    ${edit ? editHtml() : `
    ${focusHtml(g, pick)}
    ${calendarHtml(g)}
    ${shortcutsHtml(prefs)}
    ${bedroomHtml()}
    ${reviewHtml()}
    ${documentsHtml()}
    ${favouritesHtml(prefs, g)}
    ${sharedHtml(g)}
    ${H.insight?.() || ""}
    ${memoryHtml()}
    <p class="td-foot"><a href="#grow" class="td-link">${ico("sprout")} Grow · My day: health, habits &amp; hobbies</a></p>`}
  </section>`;
  if (keepFocus) host.querySelector(keepFocus)?.focus({ preventScroll: true });
}
const focusKey = (el) => (el.id ? `#${CSS.escape(el.id)}` : el.dataset.td ? `[data-td="${CSS.escape(el.dataset.td)}"]${el.dataset.k ? `[data-k="${CSS.escape(el.dataset.k)}"]` : ""}` : null);

function headHtml(g) {
  const d = new Date(g.now), name = H.name() || "";
  const date = d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `<header class="td-head">
    <p class="td-date">${esc(date)} · ${esc(time)}</p>
    <h2 id="tdTitle" tabindex="-1">${edit ? "My Today" : `${greeting(d.getHours())}${name ? `, ${esc(name)}` : ""}`}</h2>
  </header>`;
}

// The one priority, or why there isn't one. A quiet day is said only when every source has answered.
function focusHtml(g, pick) {
  const state = overall(g.states), failed = Object.entries(g.states).filter(([, s]) => s === "failed").map(([k]) => NAMES[k]);
  const notes = [];
  if (failed.length) notes.push(`<div class="td-band" role="status">Couldn't check your ${esc(list(failed))}. What's below may be missing something. <button type="button" class="mini" data-td="retry">Try again</button></div>`);
  else if (state === "cache") notes.push(`<p class="note td-note">${ico("wifi")} Offline: showing what this phone last saw.</p>`);
  if (!pick) {
    if (state === "pending") return `<div class="td-focus is-empty" aria-busy="true"><p class="note">Checking your bills and plans…</p></div>`;
    const why = state === "ready" ? "Nothing needs your attention right now." : state === "cache" ? "Nothing in what this phone has. It'll check again when you're back online." : "Nothing found in what could be checked.";
    return `${notes.join("")}<div class="td-focus is-empty" role="status"><p class="td-quiet">${why}</p></div>`;
  }
  const v = view(pick);
  return `${notes.join("")}<div class="td-focus" data-kind="${esc(pick.kind)}" aria-labelledby="tdPick">
    ${v.spot ? `<span class="td-art" aria-hidden="true">${spot(v.spot)}</span>` : ""}
    <p class="td-eyebrow">${esc(v.eyebrow)}</p>
    <h3 id="tdPick">${esc(pick.title)}</h3>
    ${v.sub ? `<p class="td-sub">${esc(v.sub)}</p>` : ""}
    <button type="button" class="primary td-go" data-td="go" data-k="${esc(pick.key)}">${esc(v.action)}</button>
    <div class="td-later">
      <button type="button" data-td="later" data-k="${esc(pick.key)}">Later · 1 hour</button>
      <button type="button" data-td="dismiss" data-k="${esc(pick.key)}">Dismiss today</button>
    </div>
  </div>`;
}
const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const short = (d) => parse(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const timeText = (t) => { const [h, m] = t.split(":").map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); };
function view(p) {
  if (p.kind === "bill") return { spot: "ledger", eyebrow: p.overdue ? `Overdue · ${short(p.due)}` : "Due today", action: "Review in Ledger",
    sub: `${rm(p.amountSen)} · Shared bill${p.pending ? " · Marked paid on this phone, waiting to sync" : ""}` };
  if (p.kind === "event") return { spot: "", eyebrow: p.mins <= 1 ? "Starting now" : `In ${p.mins} minutes`, action: "Open Calendar", sub: `${timeText(p.start)} · Malaysia time` };
  if (p.kind === "run") return { spot: "weight", eyebrow: "Planned for today", action: "Open the session", sub: p.detail || "Your running plan" };
  if (p.kind === "task") return { spot: "weight", eyebrow: p.overdue ? `Overdue · ${short(p.due)}` : "Due today", action: "Open My list", sub: "A task on your list" };
  if (p.kind === "habit") return { spot: "weight", eyebrow: "Your habit today", action: "Open Habits", sub: p.why || "" };
  if (p.kind === "goal") return { spot: "weight", eyebrow: "Your next step", action: "Open My list", sub: p.why || "" };
  return { spot: "stocky", eyebrow: "Optional", action: "Open the shopping list", sub: `${p.count} ${p.count === 1 ? "thing" : "things"} to pick up` };
}

function calendarHtml(g) {
  const head = `<div class="td-sechead"><h3>Calendar</h3><a class="mini td-all" href="#calendar">See all</a></div>`;
  if (g.cal.state === "pending") return `<section class="td-sec">${head}<p class="note">Loading…</p></section>`;
  if (g.cal.state === "failed") return `<section class="td-sec">${head}<p class="note">The Calendar couldn't be read just now.</p></section>`;
  const rows = upcoming(g.cal.items, g.self, g.now);
  const when = (it) => `${it.shown === g.day ? "Today" : it.shown === addDays(g.day, 1) ? "Tomorrow" : parse(it.shown).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · ${it.start ? timeText(it.start) : "All day"}`;
  return `<section class="td-sec">${head}${rows.length ? `<ul class="td-rows">${rows.map((it) => `<li><a href="#calendar/${esc(it.shown)}"><small>${esc(when(it))}</small><b>${esc(it.title)}</b></a></li>`).join("")}</ul>`
    : `<p class="note">No plans in the next two weeks.</p>`}</section>`;
}

function shortcutsHtml(prefs) {
  const ctx = { self: H.self(), viewed: H.self() };
  const items = prefs.shortcuts.filter((k) => { const s = SHORT[k]; return s && (!s.feature || canUse(featureById(s.feature), ctx)); });
  if (!items.length) return "";
  return `<section class="td-sec"><div class="td-sechead"><h3>Shortcuts</h3></div><div class="td-shorts">${items.map((k) =>
    `<a class="td-short" href="${SHORT[k].href}">${spot(SHORT[k].spot, "td-spot")}<span>${esc(SHORTCUT_NAMES[k])}</span></a>`).join("")}</div></section>`;
}

// Documents kept and not sorted yet (features/documents/): the same kind of row.
function documentsHtml() {
  const d = H.documents?.(); if (!d) return "";
  return `<section class="td-sec"><button type="button" class="td-review" data-documents><span><b>${d.n ? `${d.n === 1 ? "1 document" : `${d.n} documents`} to sort` : "Documents"}</b><small>Save any file to your OneDrive now, and choose where it goes later.</small></span><span class="td-chev" aria-hidden="true">›</span></button></section>`;
}
// Day Review (decision 03, shell/dayreview.js): its own row, never one of the two shortcuts.
function reviewHtml() {
  if (!H.review) return "";
  return `<section class="td-sec"><button type="button" class="td-review" data-review><span><b>Review your day</b><small>Meals, weight, exercise and spending so far. Change anything; finishing saves nothing.</small></span><span class="td-chev" aria-hidden="true">›</span></button></section>`;
}
function favouritesHtml(prefs, g) {
  const head = `<div class="td-sechead"><h3>Favourites</h3><button type="button" class="mini" data-td="arrange">Arrange</button></div>`;
  if (!prefs.favourites.length) return `<section class="td-sec">${head}<p class="note">No cards. Arrange adds up to ${FAV_MAX}.</p></section>`;
  return `<section class="td-sec">${head}<div class="td-favs">${prefs.favourites.map((k) =>
    `<a class="td-fav" href="${FAV[k].href}">${spot(FAV[k].spot, "td-spot")}<span><b>${esc(FAVOURITE_NAMES[k])}</b><small>${esc(favLine(k, g))}</small></span><span class="td-chev" aria-hidden="true">›</span></a>`).join("")}</div></section>`;
}
// One plain line per card, from what's loaded; never a made-up zero while something is still loading.
function favLine(k, g) {
  if (k === "habits") { const h = g.acts.habits; return !h ? "Open Habits" : !h.due ? "No habits due today" : `${h.done} of ${h.due} done today`; }
  if (k === "stocky") return g.toBuy == null ? "Open the list" : g.toBuy ? `${g.toBuy} to buy` : "Nothing on the list";
  if (k === "meals") { const s = H.meals(g.self); return s == null ? "Open Meals" : s.length ? `${list(s.map((x) => SLOT_NAMES[x] || x))} logged` : "Nothing logged yet today"; }
  if (k === "ledger") { const l = H.spendLeft(); return !l ? "Open Ledger" : l.freeSen < 0 ? `${rm(-l.freeSen, { whole: true })} over this pay month` : `${rm(l.freeSen, { whole: true })} left this pay month${l.estimate ? " (estimate)" : ""}`; }
  return "";
}

function sharedHtml(g) {
  const f = H.billFacts();
  const rows = sharedUpdates({ paid: f.paid, commitments: f.commitments, events: g.cal.events || [], day: g.day, nameOf: H.nameOf, self: g.self });
  if (!rows.length) return "";
  return `<section class="td-sec"><div class="td-sechead"><h3>Shared updates</h3></div><ul class="td-shared">${rows.map((r) => `<li>${esc(r.text)}</li>`).join("")}</ul></section>`;
}

// ---------- My Today ----------
function startEdit() {
  const raw = H.prefs().raw, t = cleanToday(raw);
  edit = { ...t, favourites: [...t.favourites], shortcuts: [...t.shortcuts], base: raw ?? null, busy: false, msg: "", conflict: undefined };
}
function editHtml() {
  const d = edit, dis = d.busy ? " disabled" : "";
  const opt = (names, keys, v) => keys.map((k) => `<option value="${k}"${k === v ? " selected" : ""}>${esc(names[k])}</option>`).join("");
  const conflict = d.conflict !== undefined ? `<div class="td-band" role="alert">Your Today was changed on another phone since you opened this.
      <span class="td-btns"><button type="button" class="mini" data-td="theirs">Use the saved one</button><button type="button" class="mini primary" data-td="mine">Keep mine</button></span></div>` : "";
  return `<div class="td-edit" data-form="today">
    <p class="note">Only your own Today changes. ${esc(H.otherName() || "The other person")}'s stays as it is.</p>
    ${conflict}
    <label for="tdOpening">Open the app on<select id="tdOpening"${dis}>${opt(OPENING_NAMES, OPENINGS, d.opening)}</select></label>
    <fieldset class="td-fs"><legend>Shortcuts</legend>
      ${[0, 1].map((i) => `<label for="tdShort${i}">Shortcut ${i + 1}<select id="tdShort${i}" data-i="${i}"${dis}${d.msg && d.field === "shortcuts" ? ` aria-invalid="true" aria-describedby="tdErr"` : ""}>${opt(SHORTCUT_NAMES, SHORTCUTS, d.shortcuts[i])}</select></label>`).join("")}
    </fieldset>
    <fieldset class="td-fs"><legend>Favourites · ${d.favourites.length} of ${FAV_MAX}</legend>
      ${d.favourites.length ? `<ol class="td-order">${d.favourites.map((k, i) => `<li><b>${esc(FAVOURITE_NAMES[k])}</b><span class="td-btns">
        <button type="button" class="mini" data-td="up" data-k="${k}"${i === 0 ? " disabled" : dis} aria-label="Move ${esc(FAVOURITE_NAMES[k])} up">↑ Up</button>
        <button type="button" class="mini" data-td="down" data-k="${k}"${i === d.favourites.length - 1 ? " disabled" : dis} aria-label="Move ${esc(FAVOURITE_NAMES[k])} down">↓ Down</button>
        <button type="button" class="mini" data-td="remove" data-k="${k}"${dis} aria-label="Remove ${esc(FAVOURITE_NAMES[k])}">Remove</button></span></li>`).join("")}</ol>` : `<p class="note">No cards.</p>`}
      ${d.favourites.length < FAV_MAX ? `<div class="td-btns td-add">${FAVOURITES.filter((k) => !d.favourites.includes(k)).map((k) => `<button type="button" class="mini" data-td="add" data-k="${k}"${dis}>＋ ${esc(FAVOURITE_NAMES[k])}</button>`).join("")}</div>`
        : `<p class="note">That's ${FAV_MAX}: remove one to add another.</p>`}
    </fieldset>
    <p class="note err" id="tdErr" role="alert">${esc(d.msg)}</p>
    <div class="actions"><button type="button" class="primary" data-td="save"${dis}>${d.busy ? "Saving…" : "Save my Today"}</button><button type="button" data-td="cancel"${dis}>Cancel</button></div>
  </div>`;
}
function cancelEdit() { edit = null; render(); $("today")?.querySelector('[data-td="arrange"]')?.focus(); }
async function saveEdit(force = false) {
  if (!edit || edit.busy) return;
  const r = checkToday(edit);
  if (!r.ok) { edit.msg = r.error; edit.field = r.field; render(); $(r.field === "shortcuts" ? "tdShort1" : "tdOpening")?.focus(); return; }
  edit.busy = true; edit.msg = ""; edit.field = ""; render();
  const my = gen;
  try {
    const out = await H.save(r.value, { base: force ? H.prefs().raw ?? null : edit.base });
    if (my !== gen || !edit) return;
    if (out?.conflict !== undefined) { edit.busy = false; edit.conflict = out.conflict; render(); return; }
    edit = null; render();
    $("tdTitle")?.focus();
    toast(out?.already ? "Your Today was already saved like this." : "Your Today is saved. Any phone you sign in on uses it.");
  } catch (e) {
    if (my !== gen || !edit) return;
    edit.busy = false;
    edit.msg = e?.code === "permission-denied" ? "That wasn't allowed, so it didn't save. Reload the app and try again." : "That didn't save. Your choices are still here: try again.";
    render(); $("today")?.querySelector('[data-td="save"]')?.focus();
  }
}

// ---------- taps ----------
function onChange(ev) {
  if (!edit) return;
  const t = ev.target;
  if (t.id === "tdOpening") edit.opening = t.value;
  if (t.dataset.i != null) { edit.shortcuts[Number(t.dataset.i)] = t.value; if (edit.field === "shortcuts") { edit.msg = ""; edit.field = ""; render(); t.focus(); } }
  $("today").querySelector("[data-form]")?.setAttribute("data-dirty", "1");
}
function onClick(ev) {
  const b = ev.target.closest("[data-td]"); if (!b || b.disabled) return;
  const a = b.dataset.td, k = b.dataset.k;
  if (a === "go") { go(k); return; }
  if (a === "later" || a === "dismiss") { setAside(k, a); return; }
  if (a === "retry") { H.retry(); toast("Checking again…"); refreshToday(); return; }
  if (a === "rtdismiss") { dismissMemory(k); return; }
  if (a === "arrange") { startEdit(); render(); $("tdOpening")?.focus(); return; }
  if (!edit) return;
  if (a === "cancel") { cancelEdit(); return; }
  if (a === "save") { saveEdit(); return; }
  if (a === "mine") { edit.conflict = undefined; saveEdit(true); return; }
  if (a === "theirs") { const t = cleanToday(edit.conflict); edit = { ...edit, ...t, base: H.prefs().raw ?? null, conflict: undefined, msg: "" }; render(); toast("Showing the saved one. Change it or Cancel."); return; }
  if (a === "up" || a === "down") {
    const rows = move(edit.favourites.map((id) => ({ id })), k, a === "up" ? -1 : 1);
    edit.favourites = rows.map((x) => x.id); render();
    // Keep the keyboard on the card that moved: the same button, or the other one at the end of the list.
    const host = $("today"), mine = host.querySelector(`[data-td="${a}"][data-k="${k}"]`);
    (mine && !mine.disabled ? mine : host.querySelector(`[data-td="${a === "up" ? "down" : "up"}"][data-k="${k}"]`))?.focus();
    return;
  }
  if (a === "remove") { edit.favourites = edit.favourites.filter((x) => x !== k); render(); $("today").querySelector('[data-td="add"]')?.focus(); return; }
  if (a === "add" && edit.favourites.length < FAV_MAX && FAVOURITES.includes(k) && !edit.favourites.includes(k)) { edit.favourites.push(k); render(); $("today").querySelector(`[data-td="remove"][data-k="${k}"]`)?.focus(); }
}

// ---------- one optional memory or milestone (decision 06) ----------
// Only with reminders on (prefs.retention.reminders, off until the person turns it on), only from the lookback list (hidden
// memories never), only the signed-in person's own; below everything else on the page. Dismiss = gone for today on this
// phone; nothing missed is queued. Grow Today is separate.
const rtKey = () => `journal-retention-dismiss-${H.self()}`;
let memDismissed = {};
function readDismissed(day) { try { const v = localStorage.getItem(rtKey()); return cleanDismissed(v ? JSON.parse(v) : memDismissed, day); } catch (_) { return cleanDismissed(memDismissed, day); } }
function memoryCard() {
  const self = H.self(), rp = H.retention?.prefs?.();
  if (!self || !rp?.ready || rp.who !== self) return null;
  const r = cleanRetention(rp.raw), day = today();
  if (!r.reminders) return null;
  const memory = anniversary(H.retention.diary().filter((e) => e.person === self), day);
  const id = H.retention.identity(self), habit = r.identity ? id.habits.find((h) => h.id === r.identity.habitId && h.status === "active") : null;
  const milestone = habit ? newMilestone(habit, id.logs, day, H.retention.complete()) : null;
  return todayCard({ reminders: true, self, today: day, memory, milestone, habit, dismissed: readDismissed(day) });
}
function memoryHtml() {
  const c = memoryCard(); if (!c) return "";
  const yrs = c.entry ? +today().slice(0, 4) - +c.entry.date.slice(0, 4) : 0;
  const body = c.kind === "anniversary"
    ? `<p class="eyebrow">${yrs === 1 ? "One year ago" : `${yrs} years ago`}</p><h3>${esc(titleOf(c.entry))}</h3><p class="note">${esc(preview(c.entry, 110))}</p><a class="btn" href="#diary/read/${esc(c.entry.id)}">Read it</a>`
    : `<p class="eyebrow">${esc(c.habit.title)}</p><h3>${c.kind === "first" ? "First one logged today" : `${c.milestone.count} logged in seven days, your most yet`}</h3><a class="btn" href="#habits">See it in Habits</a>`;
  return `<section class="td-sec td-memory" aria-label="${c.kind === "anniversary" ? "A memory" : "A milestone"}">${body}<button type="button" class="mini" data-td="rtdismiss" data-k="${esc(c.key)}">Dismiss for today</button></section>`;
}
function dismissMemory(key) {
  const day = today(), map = { ...readDismissed(day), [key]: day };
  memDismissed = map; try { localStorage.setItem(rtKey(), JSON.stringify(map)); } catch (_) {}
  render();
  toast("Dismissed for today.", { action: { label: "Undo", run: () => { const m = readDismissed(today()); delete m[key]; memDismissed = m; try { localStorage.setItem(rtKey(), JSON.stringify(m)); } catch (_) {} render(); } } });
}

// Open the priority's own page, offering the way back to Today. A bill opens on its row in Ledger's Bills this month;
// nothing is written (the person taps Paid there).
function go(key) {
  const g = gather(), pick = g.candidates.find((c) => c.key === key);
  if (!pick) { refreshToday(); return; }
  handOff("#today", "Today");
  location.hash = pick.destination;
  if (pick.kind === "bill") H.reviewBill(pick.bill, pick.month);
}
function setAside(key, kind) {
  const was = readHidden(), now = Date.now();
  writeHidden(suppress(was, key, kind, now));
  const until = readHidden()[key];
  render();
  $("today")?.querySelector(".td-focus h3, .td-focus .td-quiet")?.setAttribute("tabindex", "-1");
  $("today")?.querySelector(".td-focus h3, .td-focus .td-quiet")?.focus();
  const text = kind === "later" ? `Set aside until ${new Date(until).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}.` : "Dismissed for today. Nothing else changed.";
  toast(text, { action: { label: "Undo", run: () => { const m = readHidden(); delete m[key]; writeHidden(m); render(); } } });
}
