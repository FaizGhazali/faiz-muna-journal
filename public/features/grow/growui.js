// Grow (the journal that was "Weight", decided 15 Dec 2026): "What small step can I take today?". Its pages are the
// views the app already had, under one header (index.html #growHead, switched by showView in activities.js):
//   Today    #grow        the date and a greeting, Quick log, the next move (activities.js), the personal focus line,
//                         today's habits (activities.js) and one pursuit to pick up again (activities.js)
//   Health   #health      the weight card and movement card drawn here, then the person cards, the entry form and the
//                         journal (weightui.js / entryform.js); Running (#train) and fitness detail (#fitness/…) are inside it
//   Habits   #habits      habitsui.js;  Pursuits  #activities (My list) and #crochet
// This file draws only the Today intro, the Quick log sheet, the focus line and Health's summary cards (Fitness Match
// comes from matchui.js, Body composition from bodyui.js).
// The focus line follows the signed-in person: prefs/{person}.focus through ownPrefs (shell/prefs.js).
import { ownPrefs } from "../../shell/prefs.js";
import { canEdit, selfId, viewOnly } from "../../core/owner.js";
import { handOff } from "../../core/returnto.js";
import { toast } from "../../core/toast.js";
import { ico } from "../../core/icons.js";
import { bmiOf, statusOf, range, WEEKLY_MINUTES } from "../../logic/bmi.js";
import { readCm } from "../../logic/onboarding.js";
import { PERIODS, weightTrend, trendScale, changeText, greeting, cleanFocus, FOCUS_MAX, minutesThisWeek } from "../../logic/grow.js";
import { $, esc, fmt, today, dayNum } from "../../core/util.js";
import { adviceContext } from "../../logic/bodyAdvice.js";
import { openBodyDetail } from "./bodydetail.js";
import { bodyCardHtml } from "./bodyui.js";
import { matchCardHtml, wireMatch } from "./matchui.js";

const focusPref = ownPrefs("focus");
const PERIOD_KEY = "journal-grow-period";
let people = () => [], entries = () => [], exercise = () => [], me = () => null, train = {}, calendar = () => null, checkin = null, saveHeight = null;
let editingFocus = false;
// View BMI without a height: the one missing number is asked for in place (never age, sex or a partner's).
let heightEdit = false, heightBusy = false, heightDraft = "", heightMsg = "";

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
};
const period = () => (PERIODS.includes(store.get(PERIOD_KEY, 30)) ? store.get(PERIOD_KEY, 30) : 30);
const own = () => !!me() && me() === selfId(); // looking at your own Grow (the focus line and plans are yours only)
const nameOf = (pid) => people().find((p) => p.id === pid)?.name || "";

export function initGrow(o) {
  ({ people, entries, exercise = entries, me, train = {}, calendar = () => null, checkin = null, saveHeight = null } = o);
  focusPref.changed(() => {
    if (editingFocus) return;
    const had = $("growFocus").contains(document.activeElement); // keep the keyboard where it was
    renderFocus();
    if (had) $("growFocus").querySelector("button")?.focus();
  });
  $("growIntro").addEventListener("click", (ev) => { if (ev.target.closest("[data-g=quick]")) openQuick(); });
  $("growSheet").addEventListener("click", sheetClick);
  $("growFocus").addEventListener("click", focusClick);
  $("growFocus").addEventListener("submit", (ev) => { ev.preventDefault(); saveFocus(); });
  $("growFocus").addEventListener("keydown", (ev) => { if (ev.key === "Escape" && editingFocus) { ev.preventDefault(); editingFocus = false; renderFocus(); $("growFocus").querySelector("button")?.focus(); } });
  $("healthSum").addEventListener("click", healthClick);
  $("healthSum").addEventListener("submit", (ev) => { ev.preventDefault(); submitHeight(); });
  $("healthSum").addEventListener("input", (ev) => { if (ev.target.id === "ghCm") heightDraft = ev.target.value; });
  $("healthSum").addEventListener("keydown", (ev) => { if (ev.key === "Escape" && heightEdit) { ev.preventDefault(); closeHeight(); } });
  $("healthBody").addEventListener("click", (ev) => {
    const item = ev.target.closest("[data-body]");
    if (item) {
      const pid = me(), date = today(), ready = o.workoutsState() === "ready";
      const ctx = adviceContext(pid, date, o.healthSource(), o.workoutList(), ready);
      ctx.cm = people().find(p => p.id === pid)?.cm;
      if (o.mealData) { const m = o.mealData(); ctx.ai = { meals: o.healthSource().meals, foods: m.foods, sets: m.sets, token: o.token, today: date }; }
      return openBodyDetail(entries(), pid, item.dataset.body, ready ? minutesThisWeek(exercise(), pid, date) : null, ctx);
    }
    if (ev.target.closest("[data-g=scale]")) { openEntryForm(); setTimeout(() => $("scalePick")?.focus({ preventScroll: true }), 400); }
  });
  wireMatch($("healthMatch"), () => { const p = people().find((x) => x.id === me()); if (p) $("healthMatch").innerHTML = matchCardHtml(p); });
  $("healthRun").addEventListener("click", (ev) => { const b = ev.target.closest("[data-g]"); if (b) quickAction(b.dataset.g); });
  // A new day: the date and the greeting move on with the rest of Today.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) renderIntro(); });
}

// Everything Grow draws here, whenever people, entries, the plan or "For" change.
export function refreshGrow() {
  if (!people().length) return;
  renderIntro();
  if (!editingFocus) renderFocus();
  renderHealth();
}

// ---------- Today ----------
function renderIntro() {
  const d = today(), name = nameOf(me());
  const next = calendar(), nextLine = next ? `<a class="g-next" href="#calendar/${esc(next.date)}">${next.date === d ? "Today" : "Next"}: ${esc(next.title)}${next.date === d ? "" : ` · ${esc(fmt(next.date, { weekday: "short", day: "numeric", month: "short" }))}`}</a>` : "";
  $("growIntro").innerHTML = `<div><p class="eyebrow"><a class="g-date" href="#calendar/${esc(d)}" aria-label="${esc(fmt(d, { weekday: "long", day: "numeric", month: "long" }))}: open the calendar">${esc(fmt(d, { weekday: "long", day: "numeric", month: "long" }))} ${ico("calendar")}</a></p>
      <h2 class="g-hi">${own() ? `${greeting(new Date().getHours())}, ${esc(name)}.` : `${esc(name)}'s day`}</h2>${nextLine}</div>
    ${canEdit(me()) ? `<button type="button" class="g-pill" data-g="quick" aria-haspopup="dialog">${ico("plus")} Quick log</button>` : ""}`;
}

// The optional line in your own words ("I'm becoming a runner."). Blank is fine and never asked for again.
function renderFocus() {
  const el = $("growFocus"); if (!el) return;
  if (!own()) { el.innerHTML = ""; return; }
  const f = focusPref.get();
  if (editingFocus) {
    el.innerHTML = `<form class="g-focusform" data-form novalidate>
      <label for="growFocusText">Your focus, in your own words <small>optional</small></label>
      <input type="text" id="growFocusText" maxlength="${FOCUS_MAX}" autocomplete="off" placeholder="I'm becoming a runner." value="${esc(f || "")}">
      <div class="actions"><button type="submit" class="primary">Save</button>${f ? `<button type="button" data-g="focus-clear">Clear it</button>` : ""}<button type="button" data-g="focus-cancel">Cancel</button></div>
    </form>`;
    return;
  }
  el.innerHTML = `<button type="button" class="g-ident${f ? " on" : ""}" data-g="focus-edit" aria-label="${f ? `Your focus: ${esc(f)}. Change it` : "Add a personal focus"}">
    <span>${f ? `“${esc(f)}”` : "Add a personal focus"}</span>${ico("pen")}</button>`;
}
function focusClick(ev) {
  const b = ev.target.closest("[data-g]"); if (!b || !own()) return;
  const act = b.dataset.g;
  if (act === "focus-edit") { editingFocus = true; renderFocus(); $("growFocusText")?.focus(); return; }
  if (act === "focus-cancel") { editingFocus = false; renderFocus(); $("growFocus").querySelector("button")?.focus(); return; }
  if (act === "focus-clear") {
    const before = focusPref.get() || "";
    editingFocus = false;
    focusPref.save("").then(() => toast("Focus cleared.", { action: { label: "Undo", run: () => focusPref.save(before, "Focus back.") } }));
    renderFocus();
  }
}
async function saveFocus() {
  const v = cleanFocus($("growFocusText")?.value);
  try { await focusPref.save(v, v ? "Focus saved." : "Focus cleared."); } catch (_) { return; } // the form stays as typed
  editingFocus = false;
  renderFocus();
  $("growFocus").querySelector("button")?.focus();
}

// ---------- Quick log: the app's own forms, coming back to Today once saved ----------
const QUICK = [
  ["weight", "scale", "Weight or note", "A weigh-in, or a line about your day", "sky"],
  ["health", "heart", "Health check-in", "Sleep, energy, hunger and water", "sage"],
  ["workout", "pulse", "Workout", "A run, walk or strength session", "sage"],
  ["fit", "file", "Run file (.fit)", "Every number from your watch, exact", "butter"],
  ["coros", "camera", "COROS picture", "Read a run from your watch's picture", ""],
  ["habit", "repeat", "Habit", "Tick today's or start a new one", ""],
  ["idea", "bulb", "Idea", "Into your Ideas, until you start it", "blush"],
];
function openQuick() {
  const d = $("growSheet");
  d.innerHTML = `<div class="g-sheethead"><h2 id="growSheetTitle">Quick log</h2><button type="button" class="mini" data-g="close" aria-label="Close">✕</button></div>
    <div class="g-sheetbody">${QUICK.filter(([id]) => id !== "health" || (checkin && own())).map(([id, icon, label, hint, tint]) => `<button type="button" class="g-row" data-g="${id}"><span class="g-chip ${tint}" aria-hidden="true">${ico(icon)}</span><span class="g-grow"><b>${label}</b><small>${hint}</small></span>${ico("next")}</button>`).join("")}</div>`;
  d.showModal();
  d.querySelector("[data-g=weight]")?.focus();
}
function sheetClick(ev) {
  const d = $("growSheet");
  if (ev.target === d) { d.close(); return; } // a tap on the dimmed space around the sheet
  const b = ev.target.closest("[data-g]"); if (!b) return;
  d.close();
  if (b.dataset.g !== "close") quickAction(b.dataset.g, "#grow");
}
// Opens one of the app's own forms. `back` = the way back offered after saving (Today), if any.
function quickAction(act, back) {
  if (act === "weight") { if (back) handOff(back); openEntryForm(); return; }
  if (act === "health") { checkin?.($("growIntro").querySelector("[data-g=quick]")); return; } // Baseline's one check-in sheet
  if (act === "workout") { if (back) handOff(back); train.log?.(); return; }
  if (act === "fit" || act === "coros") { if (back) handOff(back); train.import?.(act === "fit" ? "fit" : "picture"); return; }
  if (act === "habit") { if (back) handOff(back); location.hash = "#habits"; setTimeout(() => $("hbNew")?.focus(), 120); return; }
  if (act === "idea") { if (back) handOff(back); location.hash = "#activities"; setTimeout(() => { $("addTitle")?.scrollIntoView({ block: "center" }); $("addTitle")?.focus(); }, 120); }
}
// The entry form on Health: go there, bring it into view and start on the weight box.
function openEntryForm() {
  const go = () => { $("formPanel").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); $("weight").focus({ preventScroll: true }); };
  if (location.hash === "#health") go(); else { location.hash = "#health"; setTimeout(go, 120); }
}

// ---------- Health: weight first, then movement ----------
// Dots sit on their real day across the whole period (gaps between weigh-ins show), against a whole-kg scale
// (`trendScale()`), with the first and latest weights written on.
function sparkline(points, from, to) {
  if (points.length < 2) return `<p class="note g-flat">Two or more weigh-ins in this period draw your trend.</p>`;
  const L = 6, R = 258, T = 12, B = 84, { lo, hi, ticks } = trendScale(points.map((p) => p.weight));
  const d0 = dayNum(from), days = Math.max(1, dayNum(to) - d0), n = points.length;
  const X = (date) => L + ((dayNum(date) - d0) / days) * (R - L), Y = (w) => T + ((hi - w) / (hi - lo)) * (B - T);
  const xy = points.map((p) => [X(p.date), Y(p.weight)]);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const day = (d) => fmt(d, { day: "numeric", month: "short" });
  const label = points.map((p) => `${day(p.date)} ${p.weight.toFixed(1)} kg`).join(", ");
  const tag = ([x, y], w, last) => `<text class="g-val${last ? " now" : ""}" x="${x.toFixed(1)}" y="${(y - 8).toFixed(1)}" text-anchor="${x < L + 20 ? "start" : x > R - 20 ? "end" : "middle"}">${w.toFixed(1)}</text>`;
  return `<svg class="g-spark" viewBox="0 0 300 108" role="img" aria-label="Weigh-ins: ${esc(label)}">
    ${ticks.map((t) => `<path d="M${L} ${Y(t).toFixed(1)}H${R}" class="g-axis"/><text x="${R + 8}" y="${(Y(t) + 4).toFixed(1)}">${t} kg</text>`).join("")}
    <path d="${line}" class="g-ln"/>
    ${xy.map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i === n - 1 ? 4.5 : n > 24 ? 1.8 : 3}" class="g-pt"/>`).join("")}
    ${tag(xy[0], points[0].weight, false)}${tag(xy[n - 1], points[n - 1].weight, true)}
    <text x="${L}" y="104">${esc(day(from))}</text><text x="${R}" y="104" text-anchor="end">Today</text></svg>`;
}
function renderHealth() {
  const pid = me(), p = people().find((x) => x.id === pid);
  if (!p) return;
  if (pid !== selfId()) heightEdit = false; // the height form is only ever your own
  const days = period(), t = weightTrend(entries(), pid, days, today()), w = t.latest?.weight;
  const r = range(p), b = w == null ? null : bmiOf(p, w), s = b == null ? null : statusOf(b), mine = canEdit(pid);
  const goal = w == null || !r ? "" : w > r.hi ? `${(w - r.hi).toFixed(1)} kg above the normal range (up to ${r.hi.toFixed(1)} kg)`
    : w < r.lo ? `${(r.lo - w).toFixed(1)} kg under the normal range (from ${r.lo.toFixed(1)} kg)` : `In the normal range, ${r.lo.toFixed(1)} to ${r.hi.toFixed(1)} kg`;
  const when = t.latest ? (t.ago === 0 ? "today" : t.ago === 1 ? "yesterday" : fmt(t.latest.date, { day: "numeric", month: "short" })) : "";
  const bmiBtn = mine && saveHeight && !heightEdit ? `<button type="button" class="link" data-g="bmi">View BMI</button>` : "";
  const bmiCell = b != null ? `${b.toFixed(1)}${s ? ` <span class="pill" style="--c:var(${s.c})">${s.t}</span>` : ""}` : mine ? bmiBtn || "–" : "–";
  const cmCell = r ? `${esc(p.cm)} cm${mine && saveHeight && !heightEdit ? ` <button type="button" class="link" data-g="height">Edit</button>` : ""}` : mine ? "Not added" : "–";
  $("healthSum").innerHTML = `<div class="hhead"><h2 class="g-h">${own() ? "Your weight" : `${esc(p.name)}'s weight`}</h2>
      ${mine ? `<button type="button" class="g-pill" data-g="log">${ico("plus")} Log entry</button>` : ""}</div>
    ${w == null ? `<p class="note">No weigh-ins yet.${mine ? " Log one to start the trend." : ""}</p>${mine && !r && saveHeight ? `<p class="note">BMI needs your weight and height. ${bmiBtn}</p>` : ""}` : `
    <p class="g-big">${w.toFixed(1)} <span>kg</span></p>
    <p class="note">Last weighed ${esc(when)}${t.change != null ? ` · <b class="ink">${esc(changeText(t.change, days))}</b>` : ""}</p>
    <div class="g-switch" role="group" aria-label="Trend period">${PERIODS.map((d) => `<button type="button" data-period="${d}" aria-pressed="${d === days}">${d} days</button>`).join("")}</div>
    ${sparkline(t.points, t.from, today())}
    <dl class="g-kv"><div><dt>BMI</dt><dd>${bmiCell}</dd></div><div><dt>Height</dt><dd>${cmCell}</dd></div>${goal ? `<div><dt>Goal</dt><dd>${esc(goal)}</dd></div>` : ""}</dl>`}
    ${heightEdit ? heightForm(p) : ""}
    ${r ? `<p class="g-foot"><button type="button" class="link" data-g="detail">BMI scale, goal and longer charts ↓</button></p>` : `<p class="g-foot"><button type="button" class="link" data-g="detail">Longer charts ↓</button></p>`}`;
  renderRun(p);
  const bodyHtml = bodyCardHtml(entries(), p, { mine: canEdit(pid) }); // the smart scale's latest reading (bodyui.js)
  $("healthBody").hidden = !bodyHtml;
  $("healthBody").innerHTML = bodyHtml;
  $("healthMatch").innerHTML = matchCardHtml(p); // today's animal from the last 28 days of runs (matchui.js)
}
// Height, asked alone, in place on Health. Cancel or Escape saves nothing.
function heightForm(p) {
  return `<form class="g-height" data-form novalidate aria-labelledby="ghTitle">
    <p class="g-h" id="ghTitle">${typeof p.cm === "number" ? "Change your height" : "Your height, for BMI"}</p>
    <p class="note">Only you can change it. ${esc(otherName() || "The other person")} can see it too.</p>
    <label for="ghCm">Height in cm<input id="ghCm" type="number" inputmode="numeric" min="100" max="250" step="1" value="${esc(heightDraft)}" aria-describedby="ghMsg"${heightMsg ? ' aria-invalid="true"' : ""}></label>
    <p class="note err" id="ghMsg" role="alert">${esc(heightMsg)}</p>
    <div class="actions"><button type="submit" class="primary"${heightBusy ? " disabled" : ""}>${heightBusy ? "Saving…" : "Save height"}</button><button type="button" data-g="hcancel"${heightBusy ? " disabled" : ""}>Cancel</button></div>
  </form>`;
}
const otherName = () => people().find((x) => x.id !== selfId())?.name || "";
function openHeight() {
  const p = people().find((x) => x.id === selfId());
  heightEdit = true; heightMsg = ""; heightDraft = typeof p?.cm === "number" ? String(p.cm) : "";
  renderHealth();
  $("ghCm")?.focus();
}
function closeHeight() {
  if (heightBusy) return;
  heightEdit = false; heightMsg = ""; heightDraft = "";
  renderHealth();
  $("healthSum").querySelector("[data-g=bmi], [data-g=height]")?.focus();
}
async function submitHeight() {
  if (heightBusy || !saveHeight) return;
  const v = readCm(heightDraft);
  if (v.error) { heightMsg = v.error; renderHealth(); $("ghCm")?.focus(); return; }
  heightBusy = true; heightMsg = ""; renderHealth();
  try {
    await saveHeight(v.cm);
    heightBusy = false; heightEdit = false; heightDraft = "";
    renderHealth();
    toast("Height saved. Your BMI is up to date.");
    $("healthSum").querySelector(".g-kv")?.classList.add("lflash");
  } catch (_) {
    heightBusy = false; heightMsg = "That didn't save. Your height is still here: try again.";
    renderHealth(); $("ghCm")?.focus();
  }
}
function healthClick(ev) {
  const per = ev.target.closest("[data-period]");
  if (per) { store.set(PERIOD_KEY, Number(per.dataset.period)); renderHealth(); $("healthSum").querySelector(`[data-period="${per.dataset.period}"]`)?.focus(); return; }
  const b = ev.target.closest("[data-g]"); if (!b) return;
  if (b.dataset.g === "log") { openEntryForm(); return; }
  if (b.dataset.g === "bmi") {
    // BMI needs a weight first: the usual entry form (the way back is offered there), then this button again.
    if (weightTrend(entries(), me(), period(), today()).latest?.weight == null) { openEntryForm(); return; }
    openHeight(); return;
  }
  if (b.dataset.g === "height") { openHeight(); return; }
  if (b.dataset.g === "hcancel") { closeHeight(); return; }
  if (b.dataset.g === "detail") { $("people").scrollIntoView({ block: "start" }); $("people").querySelector("h2")?.setAttribute("tabindex", "-1"); $("people").querySelector("h2")?.focus({ preventScroll: true }); }
}
// Movement: this week's minutes for whoever "For" shows; the running plan only for your own (it's private).
function renderRun(p) {
  const mins = minutesThisWeek(exercise(), p.id, today());
  const minsLine = `<p class="g-big">${mins} <span>of ${WEEKLY_MINUTES} min this week</span></p>
    <div class="g-prog" role="img" aria-label="${mins} of ${WEEKLY_MINUTES} exercise minutes this week"><span style="width:${Math.min(100, Math.round((mins / WEEKLY_MINUTES) * 100))}%"></span></div>`;
  const fitness = `<a class="g-row" href="#fitness/${encodeURIComponent(p.id)}"><span class="g-chip" aria-hidden="true">${ico("chart")}</span><span class="g-grow"><b>Fitness detail</b><small>Weight vs pace and distance, pace and distance over time</small></span>${ico("next")}</a>`;
  if (!own()) {
    $("healthRun").innerHTML = `<div class="hhead"><h2 class="g-h">${esc(p.name)}'s movement</h2></div>${minsLine}${fitness}
      <p class="note">Running plans stay with each of you.</p>${viewOnly(p.id, "entries")}`;
    return;
  }
  const tw = train.week?.(), n = tw?.next, wk = tw?.week;
  const nextRow = n ? `<a class="g-row" href="#train/s/${encodeURIComponent(n.id)}"><span class="g-chip sage" aria-hidden="true">${ico("pulse")}</span><span class="g-grow"><b>${esc(n.title)}${n.date === today() ? " · today" : ` · ${esc(fmt(n.date, { weekday: "short", day: "numeric", month: "short" }))}`}</b><small>${esc(n.detail || tw.plan || "Next session")}</small></span>${ico("next")}</a>` : "";
  $("healthRun").innerHTML = `<div class="hhead"><h2 class="g-h">Your movement</h2><a class="link" href="#train">Running plan</a></div>${minsLine}
    ${wk && wk.planned ? `<p class="note">${wk.done} of ${wk.planned} planned sessions done${wk.km ? ` · ${Math.round(wk.km * 10) / 10} km` : ""}</p>` : ""}
    ${nextRow}${tw && !tw.plan ? `<a class="g-row" href="#train/plan"><span class="g-chip sage" aria-hidden="true">${ico("road")}</span><span class="g-grow"><b>Start a running plan</b><small>Your long runs, week by week, up to race day</small></span>${ico("next")}</a>` : ""}
    <div class="actions"><button type="button" class="mini" data-g="workout">${ico("plus")} Workout</button><button type="button" class="mini" data-g="fit">${ico("file")} Run file</button><button type="button" class="mini" data-g="coros">${ico("camera")} Picture</button><a class="mini btn" href="#train/stats">Progress</a><a class="mini btn" href="#train/history">History</a></div>
    <a class="g-row" href="#recap"><span class="g-chip butter" aria-hidden="true">${ico("camera")}</span><span class="g-grow"><b>Fitness recap</b><small>Your week or month as a race bib, to post as a Story</small></span>${ico("next")}</a>
    ${fitness}`;
}
