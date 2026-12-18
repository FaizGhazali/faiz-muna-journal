// "Who I'm becoming" (decision 06, Retention): the card above the habit wheel on Grow → Habits. An optional label in your
// own words linked to one of your own habits, the last 7 or 28 days of that habit's planned days, and one action for
// today (log it, rest today, undo). Coming back after two weeks starts on today: no catch-up, no streak, no verdict.
// Draws and wires only. Counting is logic/retention.js; the tick goes through the same habit writer as the wheel
// (hooks.tick → markHabit in activities.js); the label is saved to your own prefs.retention (hooks.retention.save).
// Only ever your own: while "For" shows the other person, nothing is drawn.
import { esc, fmt } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { toast } from "../../core/toast.js";
import { DAY_NAMES } from "../../logic/suggest.js";
import { PERIODS, LABEL_MAX, cleanRetention, checkIdentity, progress, milestones } from "../../logic/retention.js";

let H = null, redraw = () => {};
let period = 28, edit = null, busy = false, who = null; // edit: { label, habitId, base, error, field, saving }
const STORE = "journal-becoming-period";
try { const p = +localStorage.getItem(STORE); if (PERIODS.includes(p)) period = p; } catch (_) {}

export function initBecoming(hooks, repaint) { H = hooks; redraw = repaint; }
// Signed out or someone else: nothing typed or open carries over.
function forPerson(pid) { if (pid !== who) { who = pid; edit = null; busy = false; } }

const day = (d) => fmt(d, { day: "numeric", month: "short" });
const daysText = (h) => (h.days?.length && h.days.length < 7 ? h.days.map((x) => DAY_NAMES[x]).join(", ") : "every day");
const verb = (t) => t.charAt(0).toLowerCase() + t.slice(1);

/** The card's HTML, or "" when there's nothing to show (the other person's view, settings still loading). */
export function becomingHtml(d) {
  forPerson(d.self);
  if (!H || !d.self || d.pid !== d.self || d.readOnly) return "";
  const rp = H.retention.prefs();
  if (!rp.ready || rp.who !== d.self) return "";
  const r = cleanRetention(rp.raw), own = d.acts.filter((a) => a.type === "habit" && a.owner === d.self);
  const going = own.filter((a) => a.status === "active");
  if (edit) return shell(editHtml(going, r));
  if (!r.identity) return shell(`<div class="rt-intro"><div><p class="eyebrow">Who I'm becoming</p>
      <h2>Give a habit a meaning in your own words</h2>
      <p class="note">Optional. You can keep using Habits just as it is.</p></div>
      ${going.length ? `<button type="button" class="primary" data-rt="edit">Choose an identity</button>` : `<p class="note">Add a habit below first, then link it here.</p>`}</div>`, " is-intro");
  const h = own.find((a) => a.id === r.identity.habitId);
  if (!h || h.status !== "active") return shell(`<p class="eyebrow">Who I'm becoming</p><h2>${esc(r.identity.label)}</h2>
    <p class="note">${h ? `"${esc(h.title)}" isn't going right now.` : "Its habit isn't here any more."} Your earlier logs stay in your journal.</p>
    <div class="btns"><button type="button" class="primary" data-rt="edit">Link another habit</button></div>`);
  return shell(mainHtml(d, r, h));
}
const shell = (inner, cls = "") => `<section class="panel rt-card${cls}" data-card="becoming" data-title="Who I'm becoming" aria-labelledby="rtTitle">${inner}</section>`;

function mainHtml(d, r, h) {
  const head = `<p class="eyebrow">Who I'm becoming</p><h2 id="rtTitle">${esc(r.identity.label)}</h2>`;
  if (d.logsState === "failed") return `${head}<p class="note">History isn't available right now. Your logs are unchanged.</p>
    <div class="btns"><button type="button" data-rt="retry">Try again</button><button type="button" class="mini" data-rt="edit">Edit identity</button></div>`;
  if (d.logsState !== "ready") return `${head}<p class="note" role="status">Opening your history…</p>`;
  const p = progress(h, d.logs, d.today, period), m = milestones(h, d.logs, d.today, true);
  return `${head}
    <p class="rt-habit">${esc(h.title)} <small>· ${esc(daysText(h))}</small></p>
    ${todayHtml(h, p)}
    <div class="g-switch rt-period" role="group" aria-label="Period">${PERIODS.map((k) => `<button type="button" data-rt="period" data-k="${k}" aria-pressed="${k === period}">${k} days</button>`).join("")}</div>
    <p class="rt-range">${esc(day(p.from))} – ${esc(fmt(p.to, { day: "numeric", month: "short", year: "numeric" }))}</p>
    ${p.planned ? `<p class="rt-big"><b>${p.logged} of ${p.planned}</b> planned days logged</p>` : `<p class="rt-big"><b>Nothing planned</b> in these days</p>`}
    ${stripHtml(p)}
    <p class="rt-key"><span><i class="is-hit"></i>Logged</span><span><i class="is-planned"></i>Planned</span><span><i class="is-rest"></i>Rest</span></p>
    <details class="rt-more"><summary>How we calculated this</summary>${proofHtml(h, p)}</details>
    <details class="rt-more"><summary>Milestones</summary>${marksHtml(m)}</details>
    <div class="btns rt-foot"><button type="button" class="mini" data-rt="edit">Edit identity</button></div>`;
}

// One action for today: log it, or rest; once done, undo. A day off the plan offers a log that's kept as an extra.
function todayHtml(h, p) {
  const dis = busy ? " disabled" : "";
  if (p.today === "done") return `<div class="rt-today is-done" role="status"><span>${ico("check")} Logged today</span><button type="button" class="mini" data-rt="clear"${dis}>Undo</button></div>`;
  if (p.today === "rest") return `<div class="rt-today is-rest" role="status"><span>Rest day · nothing planned today</span><button type="button" class="mini" data-rt="clear"${dis}>Undo rest</button></div>`;
  if (p.today === "off") return `<div class="rt-today"><span class="note">No ${esc(verb(h.title))} planned today.</span><button type="button" class="mini" data-rt="log"${dis}>Log it anyway</button></div>`;
  return `<div class="btns rt-act"><button type="button" class="primary" data-rt="log"${dis}>Log ${esc(verb(h.title))}</button><button type="button" data-rt="rest"${dis}>Rest today</button></div>`;
}

const WORD = { hit: "logged", planned: "planned, no log", today: "today, not logged yet", rest: "rest day", extra: "logged on a day off the plan", off: "not a planned day" };
function stripHtml(p) {
  return `<ol class="rt-strip${p.days.length > 7 ? " is-long" : ""}" aria-label="${p.logged} of ${p.planned} planned days logged">${p.days.map((x) =>
    `<li class="is-${x.state}" title="${esc(`${day(x.date)}: ${WORD[x.state]}`)}"><span class="sr">${esc(`${day(x.date)}: ${WORD[x.state]}`)}</span>${p.days.length <= 7 ? `<small aria-hidden="true">${esc(fmt(x.date, { weekday: "narrow" }))}</small>` : ""}</li>`).join("")}</ol>`;
}

function proofHtml(h, p) {
  const rows = p.days.filter((x) => ["hit", "planned", "today", "rest"].includes(x.state));
  return `<p class="note">Each planned day counts once. Rest days are left out. A day without a log isn't counted against you; it just wasn't logged.</p>
    ${rows.length ? `<ul class="rt-proof">${rows.map((x) => `<li><b>${esc(fmt(x.date, { weekday: "short", day: "numeric", month: "short" }))}</b><span>${x.state === "hit" ? "Logged" : x.state === "rest" ? "Rest" : x.state === "today" ? "Today" : "No log"}</span></li>`).join("")}</ul>` : ""}
    <p class="rt-sum">${p.logged} of ${p.planned} planned${p.rest ? ` · ${p.rest} rest ${p.rest === 1 ? "day" : "days"}` : ""}${p.extra ? ` · ${p.extra} extra ${p.extra === 1 ? "log" : "logs"} on days off the plan (kept in your journal, not counted)` : ""}</p>
    <p class="note">Planned days use the habit's days as they are now (${esc(daysText(h))}). If you changed its days, earlier weeks are counted by the new ones.</p>`;
}

function marksHtml(m) {
  if (!m?.first) return `<p class="note">No milestones yet. They come from this habit's own logs.</p>`;
  return `<ul class="rt-marks"><li><b>First logged</b><span>${esc(fmt(m.first, { day: "numeric", month: "short", year: "numeric" }))}</span></li>
    ${m.best ? `<li><b>Most logged in seven days</b><span>${m.best.count} · ${esc(day(m.best.from))} – ${esc(fmt(m.best.to, { day: "numeric", month: "short", year: "numeric" }))}</span></li>` : ""}</ul>
    <p class="note">From this habit's recorded history. ${m.dates.length} ${m.dates.length === 1 ? "day" : "days"} logged in all.</p>`;
}

function editHtml(going, r) {
  const e = edit, other = H.otherName?.();
  return `<form class="rt-form" data-form novalidate data-dirty="${e.dirty ? "1" : ""}">
    <p class="eyebrow">Who I'm becoming</p><h2 id="rtTitle">${r.identity ? "Edit identity" : "Choose an identity"}</h2>
    <label class="field">I'm becoming<input type="text" id="rtLabel" maxlength="${LABEL_MAX}" autocomplete="off" placeholder="Someone who gets outdoors" value="${esc(e.label)}"${e.field === "label" ? ' aria-invalid="true"' : ""} aria-describedby="rtErr"></label>
    <label class="field">Habit<select id="rtHabit"${e.field === "habit" ? ' aria-invalid="true"' : ""}>
      <option value="">Pick one</option>${going.map((h) => `<option value="${esc(h.id)}"${h.id === e.habitId ? " selected" : ""}>${esc(h.title)} (${esc(daysText(h))})</option>`).join("")}</select></label>
    <p class="note">Uses this habit's own history; nothing is moved or copied.${other ? ` ${esc(other)} can read this too. Only you can change it.` : ""}</p>
    <p class="rt-err" id="rtErr" role="alert">${esc(e.error || "")}</p>
    <div class="btns"><button type="submit" class="primary"${e.saving ? " disabled" : ""}>${e.saving ? "Saving…" : e.error && e.retry ? "Try again" : "Save"}</button>
      <button type="button" data-rt="cancel"${e.saving ? " disabled" : ""}>Cancel</button>
      ${r.identity && !e.saving ? `<button type="button" class="mini" data-rt="unset">Stop using it</button>` : ""}</div>
  </form>`;
}

// ---------- taps ----------
const focus = (sel) => setTimeout(() => document.querySelector(sel)?.focus(), 0);
export async function becomingClick(ev, d) {
  const b = ev.target.closest("[data-rt]"); if (!b || !H) return false;
  const act = b.dataset.rt, r = cleanRetention(H.retention.prefs().raw);
  if (act === "period") { period = +b.dataset.k; try { localStorage.setItem(STORE, period); } catch (_) {} redraw(); focus(`[data-rt="period"][data-k="${period}"]`); return true; }
  if (act === "edit") { edit = { label: r.identity?.label || "", habitId: r.identity?.habitId || "", base: r.identity, error: "", field: "", saving: false }; redraw(); focus("#rtLabel"); return true; }
  if (act === "cancel") { edit = null; redraw(); focus('[data-rt="edit"]'); return true; }
  if (act === "retry") { H.retry?.(); return true; }
  if (act === "unset") { await save(null); return true; }
  if (d.readOnly || d.pid !== d.self || busy) return true;
  const h = d.acts.find((a) => a.id === r.identity?.habitId && a.owner === d.self);
  if (!h) return true;
  const state = act === "log" ? "done" : act === "rest" ? "skipped" : null;
  busy = true; redraw();
  try { await H.tick(h, state, d.today); } catch (_) { /* the toast said so; the read-back below shows what's saved */ }
  busy = false; redraw();
  focus(state ? '[data-rt="clear"]' : '[data-rt="log"]');
  return true;
}
export function becomingInput(t) {
  if (!edit) return;
  if (t.id === "rtLabel") { edit.label = t.value; edit.dirty = true; }
  if (t.id === "rtHabit") { edit.habitId = t.value; edit.dirty = true; }
  t.closest("form")?.setAttribute("data-dirty", "1");
}
export function becomingKey(ev) {
  if (ev.key === "Escape" && edit && !edit.saving && ev.target.closest?.(".rt-form")) { ev.preventDefault(); edit = null; redraw(); focus('[data-rt="edit"]'); return true; }
  return false;
}
export async function becomingSubmit(ev, d) {
  if (!ev.target.closest(".rt-form") || !edit || edit.saving) return false;
  ev.preventDefault();
  const h = d.acts.find((a) => a.id === edit.habitId);
  const res = checkIdentity(edit.label, h, d.self);
  if (res.error) { Object.assign(edit, { error: res.error, field: res.field, retry: false }); redraw(); focus(res.field === "label" ? "#rtLabel" : "#rtHabit"); return true; }
  await save(res.identity);
  return true;
}
async function save(identity) {
  const base = edit ? edit.base ?? null : cleanRetention(H.retention.prefs().raw).identity;
  const me = who;
  if (edit) { edit.saving = true; edit.error = ""; redraw(); }
  try {
    const out = await H.retention.save({ identity }, { base });
    if (me !== who) return; // someone else signed in meanwhile
    if (out.conflict !== undefined) {
      if (edit) Object.assign(edit, { saving: false, base: out.conflict, retry: false, field: "", error: `It was changed on another phone${out.conflict ? ` to "${out.conflict.label}"` : ""}. Save again to use yours.` });
      redraw(); return;
    }
    edit = null; redraw();
    toast(identity ? "Identity saved." : "Identity taken off. Your habit and its logs stay.");
    focus('[data-rt="edit"]');
  } catch (e) {
    if (me !== who) return;
    if (edit) Object.assign(edit, { saving: false, retry: true, field: "", error: e?.message === "offline" ? "You're offline. Your words are kept here; try again when you're back online." : "Couldn't save. Your words are kept here." });
    else toast("Couldn't save. Try again.", { kind: "error" });
    redraw();
  }
}
