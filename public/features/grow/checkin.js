// The one health check-in sheet (Baseline): opened from Grow → Health's Baseline row, Grow Today's Quick log, Dearly's
// "Today's health" row and Baseline's own dates. One native <dialog> (#ciSheet, outside every view that redraws), one
// set of handlers, one draft. It shows the day's weight, food, movement and watch total, asks only what nothing else
// records (sleep, energy, hunger, water; more under "More measurements"), and hands off to the journals' own editors for
// weight, food and workouts. Only the signed-in person's own day is editable; the other person's opens read-only.
// Never prefilled from another day. No Firestore here: reads and writes go through baselinedata.js.
import { confirmDelete } from "../../core/confirm.js";
import { toast } from "../../core/toast.js";
import { ico } from "../../core/icons.js";
import { selfId, canEdit, viewOnly } from "../../core/owner.js";
import { readBurn, BURN_MIN, BURN_MAX } from "../../logic/meals.js";
import { nightHtml } from "./bedroom.js";
import { HEALTH_FIELDS, SCALE_WORDS, readBox, sleepFrom, sleepText, healthPatch, foodSignature, okDay, emptyHealth } from "../../logic/baseline.js";
import { readDay, healthDoc, saveCheckin, clearDay, sinceOf, onBaselineChange, isPending } from "./baselinedata.js";
import { $, esc, fmt, today, addDays } from "../../core/util.js";

let people = () => [], handoffs = {};
let S = null; // the open sheet: { person, date, origin, opener, base: { doc, burn }, sig, busy, asking, field }
let afterReturn = null; // { origin, focus }: where a handoff should land focus once saved and back
const dlg = () => $("ciSheet");
const nameOf = (pid) => people().find((p) => p.id === pid)?.name || "";
const otherOf = (pid) => people().find((p) => p.id !== pid)?.name || "";
const editable = (pid) => !!selfId() && pid === selfId() && canEdit(pid);
const dayWord = (d) => (d === today() ? "today" : d === addDays(today(), -1) ? "yesterday" : fmt(d, { weekday: "short", day: "numeric", month: "short" }));
const list = (xs) => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
const FIELD_WORDS = { sleepMin: "sleep", sleepQuality: "sleep quality", energy: "energy", hunger: "hunger", waterMl: "water", restingBpm: "resting pulse", waistCm: "waist", steps: "steps",
  activeKcal: "active calories", restDay: "“No exercise”", foodCheck: "“All meals logged”", burn: "watch total" };
const FAST = ["sleepMin", "sleepQuality", "energy", "hunger", "waterMl"], MORE = ["restingBpm", "waistCm", "steps", "activeKcal"];
const EARLIEST = () => addDays(today(), -365);

/** handoffs: { weight(pid, date, back), meals(pid, date, back), workout(date, back) } — each opens that journal's own form. */
export function initCheckin(o) {
  ({ people, handoffs = {} } = o);
  const d = dlg();
  d.addEventListener("click", onClick);
  d.addEventListener("submit", (ev) => { ev.preventDefault(); save(); });
  d.addEventListener("change", onChange);
  d.addEventListener("input", (ev) => { const e = ev.target.closest("[data-f]"); if (e) showErr(e.dataset.f, ""); });
  d.addEventListener("cancel", (ev) => { ev.preventDefault(); close(); }); // Escape / back gesture: never loses typing
  onBaselineChange(liveUpdate);
  addEventListener("hashchange", () => {
    if (afterReturn && location.hash === afterReturn.origin) {
      const f = afterReturn.focus; afterReturn = null;
      setTimeout(() => { const el = f && document.getElementById(f); el?.focus({ preventScroll: false }); }, 200);
    }
  });
}

// ---------- open / close ----------
/** Opens the sheet on one person's day. `opener` = the element to give focus back to (its id is used after a handoff),
 *  `origin` = the page to come back to after a handoff (an empty hash is resolved by the caller), `field` = one to focus. */
export function openCheckin({ person, date = today(), opener = null, origin = location.hash, field = null, draft = null }) {
  if (!people().some((p) => p.id === person)) return;
  if (!okDay(date) || date > today()) date = today();
  S = { person, date, origin: origin || "#grow", opener: opener || document.activeElement, field, busy: false, asking: false };
  load();
  render();
  if (!dlg().open) dlg().showModal();
  if (draft) applyDraft(draft);
  focusStart();
}
export const checkinOpen = () => !!S && dlg().open;
// Sign-out, an account switch or the app stopping: the draft is dropped (never applied to someone else).
export function closeCheckin() { if (dlg()?.open) dlg().close(); S = null; afterReturn = null; }

function load() {
  const r = readDay(S.person, S.date);
  S.base = { doc: r.health || {}, burn: r.burn?.kcal ?? null };
  S.sig = foodSignature(r.meals);
  S.day = r;
}
async function close() {
  if (!S) return;
  if (S.asking) return;
  if (editable(S.person) && dirty()) {
    const pick = await ask("Keep this check-in?", "You've typed something that isn't saved.", ["save", "Save it"], ["discard", "Discard"], ["stay", "Keep editing"]);
    if (pick === "stay") return;
    if (pick === "save") { await save(); return; }
  }
  finish();
}
function finish(focusBack = true) {
  const opener = S?.opener;
  if (dlg().open) dlg().close();
  S = null;
  if (focusBack && opener?.isConnected) opener.focus();
}

// ---------- drawing ----------
function render() {
  const { person, date } = S, own = editable(person), r = S.day, doc = S.base.doc;
  const other = otherOf(person);
  dlg().innerHTML = `<form class="ci" novalidate data-form>
    <div class="g-sheethead"><div><h2 id="ciTitle">${own ? "Health check-in" : `${esc(nameOf(person))}'s health`}</h2>
      <p class="note">${esc(nameOf(person))} · ${esc(fmt(date, { weekday: "long", day: "numeric", month: "long", year: date.slice(0, 4) === today().slice(0, 4) ? undefined : "numeric" }))}</p></div>
      <button type="button" class="mini" data-ci="close" aria-label="Close">✕</button></div>
    <div class="ci-body">
      ${own ? `<label class="ci-date">Day<input type="date" name="date" value="${esc(date)}" min="${esc(EARLIEST())}" max="${esc(today())}"></label>
        <p class="note ci-who">${ico("eye")} ${other ? `${esc(other)} can see these too.` : ""} Only you can change them.</p>`
        : viewOnly(person, "health check-in")}
      <div class="ci-ask" id="ciAsk" hidden></div>
      <section class="ci-logged" aria-label="Already logged">${loggedHtml(r, own)}</section>
      ${own ? editHtml(doc, r) : readHtml(doc, r)}
    </div>
    ${own ? `<div class="ci-foot"><p class="msg" id="ciMsg" role="status"></p>
      <div class="actions"><button type="submit" class="primary" id="ciSave">Save</button><button type="button" data-ci="close">Cancel</button></div>
      ${!emptyHealth(doc) ? `<button type="button" class="link ci-clearall" data-ci="clear-day">Clear health check-in for ${esc(dayWord(date))}</button>` : ""}</div>` : ""}
  </form>`;
}
function loggedHtml(r, own) {
  const d = r.day, rows = [];
  const w = d?.weight, f = d?.food, m = d?.move;
  const row = (icon, label, value, act, actLabel) => `<div class="ci-lrow"><span class="g-chip" aria-hidden="true">${ico(icon)}</span><span class="g-grow"><b>${label}</b><small>${value}</small></span>${own && act ? `<button type="button" class="mini" data-ci="${act}">${actLabel}</button>` : ""}</div>`;
  rows.push(row("scale", "Weight", w != null ? `${w.toFixed(1)} kg` : "Not logged", "go-weight", w != null ? "Change" : "Weight"));
  const food = !f ? "Not logged" : `${f.meals} ${f.meals === 1 ? "meal" : "meals"}${f.quantified ? ` · ${f.kcal.toLocaleString()} kcal` : ""}${f.unweighed ? " · some without grams" : ""}${f.confirmed ? " · all logged" : ""}`;
  rows.push(row("bowl", "Food", esc(food), "go-meals", "Add food"));
  const move = !m ? "Nothing logged" : m.rest ? "Rest day" : `${m.sessions} ${m.sessions === 1 ? "session" : "sessions"}${m.runKm ? ` · ${m.runKm} km running` : ""}${m.secs ? ` · ${Math.round(m.secs / 60)} min` : ""}${m.partial ? " · some without a time" : ""}`;
  rows.push(row("pulse", "Movement", esc(move), S.person === selfId() ? "go-workout" : "", "Workout"));
  return rows.join("");
}
const val = (doc, k) => (typeof doc[k] === "number" && Number.isFinite(doc[k]) ? doc[k] : null);
function scaleHtml(k, v) {
  const words = SCALE_WORDS[k], f = HEALTH_FIELDS[k];
  return `<fieldset class="ci-scale" data-f="${k}"><legend>${f.label} <small>${esc(words[0])} → ${esc(words[4])}</small></legend>
    <div class="ci-pick">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="${k}" value="${n}"${v === n ? " checked" : ""}><span><b>${n}</b><small>${esc(words[n - 1])}</small></span></label>`).join("")}</div>
    <button type="button" class="link ci-unset" data-ci="unset" data-k="${k}"${v == null ? " hidden" : ""}>Clear ${f.label.toLowerCase()}</button>
    <p class="ci-err" id="ciErr-${k}" role="alert"></p></fieldset>`;
}
function numHtml(k, v, hint = "") {
  const f = HEALTH_FIELDS[k];
  return `<label data-f="${k}">${f.label}, ${f.unit}${hint ? ` <small>${hint}</small>` : ""}
    <input type="number" name="${k}" inputmode="${f.whole ? "numeric" : "decimal"}" min="${f.above ?? f.min}" max="${f.max}" step="${f.whole ? 1 : 0.1}" value="${v ?? ""}" autocomplete="off"></label>
    <p class="ci-err" id="ciErr-${k}" role="alert"></p>`;
}
function editHtml(doc, r) {
  const sleep = val(doc, "sleepMin"), lastWaist = lastWaistBefore();
  const m = r.day?.move, f = r.day?.food;
  const moreOpen = MORE.some((k) => val(doc, k) != null) || S.base.burn != null || MORE.includes(S.field) || S.field === "burn";
  return `
    <div class="ci-fast">
      <fieldset class="ci-sleep" data-f="sleepMin"><legend>Sleep <small>last night, ending ${esc(dayWord(S.date))}</small></legend>
        <div class="ci-hm"><label>Hours<input type="number" name="sleepH" inputmode="numeric" min="0" max="24" step="1" value="${sleep == null ? "" : Math.floor(sleep / 60)}" autocomplete="off"></label>
        <label>Minutes<input type="number" name="sleepM" inputmode="numeric" min="0" max="59" step="1" value="${sleep == null ? "" : sleep % 60}" autocomplete="off"></label></div>
        <p class="ci-err" id="ciErr-sleepMin" role="alert"></p></fieldset>
      ${scaleHtml("sleepQuality", val(doc, "sleepQuality"))}
      ${nightHtml(S.date)}
      ${scaleHtml("energy", val(doc, "energy"))}
      ${scaleHtml("hunger", val(doc, "hunger"))}
      <div class="ci-water" data-f="waterMl"><label>Water, mL <small>the day's total</small><input type="number" name="waterMl" inputmode="numeric" min="0" max="${HEALTH_FIELDS.waterMl.max}" step="1" value="${val(doc, "waterMl") ?? ""}" autocomplete="off"></label>
        <button type="button" class="mini" data-ci="water">+250 mL</button><p class="ci-err" id="ciErr-waterMl" role="alert"></p></div>
    </div>
    <div class="ci-checks">
      ${f ? `<label class="ci-tick"><input type="checkbox" name="foodCheck"${f.confirmed ? " checked" : ""}> <span>All meals logged for ${esc(dayWord(S.date))}${f.stale ? ` <small>Meals changed since you said so. Tick again if it's everything.</small>` : f.unweighed ? ` <small>A meal has no grams yet, so the day can't count as complete.</small>` : ""}</span></label>` : ""}
      ${!m?.sessions ? `<label class="ci-tick"><input type="checkbox" name="restDay"${doc.restDay === true ? " checked" : ""}> <span>No exercise this day <small>A workout logged later replaces it.</small></span></label>`
        : doc.restDay === true ? `<p class="note">A workout on this day replaces “No exercise”.</p>` : ""}
    </div>
    <details class="ci-more"${moreOpen ? " open" : ""}><summary>More measurements</summary>
      ${numHtml("restingBpm", val(doc, "restingBpm"), "on waking")}
      ${numHtml("waistCm", val(doc, "waistCm"), lastWaist ? `weekly, optional · last ${lastWaist.waistCm} cm on ${esc(fmt(lastWaist.date, { day: "numeric", month: "short" }))}` : "weekly, optional")}
      ${numHtml("steps", val(doc, "steps"))}
      ${numHtml("activeKcal", val(doc, "activeKcal"), "from a watch")}
      <label data-f="burn">Watch total, kcal <small>the whole day's burn, ${BURN_MIN}–${BURN_MAX}; still an estimate</small>
        <input type="number" name="burn" inputmode="numeric" min="${BURN_MIN}" max="${BURN_MAX}" step="1" value="${S.base.burn ?? ""}" autocomplete="off"></label>
      <p class="ci-err" id="ciErr-burn" role="alert"></p>
    </details>`;
}
function readHtml(doc, r) {
  const rows = [...FAST, ...MORE].filter((k) => val(doc, k) != null).map((k) => `<div><dt>${HEALTH_FIELDS[k].label}</dt><dd>${esc(shown(k, doc[k]))}</dd></div>`);
  if (S.base.burn != null) rows.push(`<div><dt>Watch total</dt><dd>${S.base.burn.toLocaleString()} kcal</dd></div>`);
  if (doc.restDay === true && !r.day?.move?.sessions) rows.push(`<div><dt>Exercise</dt><dd>Rest day</dd></div>`);
  return nightHtml(S.date) + (rows.length ? `<dl class="g-kv ci-read">${rows.join("")}</dl>` : `<p class="note">Nothing checked in for this day.</p>`);
}
export function shown(k, v) {
  if (v == null) return "";
  if (k === "sleepMin") return sleepText(v);
  if (SCALE_WORDS[k]) return `${v} · ${SCALE_WORDS[k][v - 1]}`;
  return `${Number(v).toLocaleString()} ${HEALTH_FIELDS[k].unit}`;
}
function lastWaistBefore() {
  // Only an earlier day's reading, as a reminder beside the box: never copied into it.
  let best = null;
  for (let d = addDays(S.date, -1), i = 0; i < 60; d = addDays(d, -1), i++) { const h = healthDoc(S.person, d); if (h && typeof h.waistCm === "number") { best = { date: d, waistCm: h.waistCm }; break; } }
  return best;
}
function focusStart() {
  const form = dlg().querySelector("form");
  const map = { sleepMin: "sleepH", burn: "burn" };
  const name = S.field ? map[S.field] || S.field : null;
  const el = (name && form.querySelector(`[name="${name}"]`)) || form.querySelector('[name="sleepH"]') || dlg().querySelector("[data-ci=close]");
  el?.focus();
}

// ---------- the draft ----------
function readDraft() {
  const form = dlg().querySelector("form"), v = (n) => form.elements[n]?.value ?? "";
  const scale = (n) => { const c = form.querySelector(`input[name="${n}"]:checked`); return c ? Number(c.value) : null; };
  const health = { sleepMin: sleepFrom(v("sleepH"), v("sleepM")), sleepQuality: scale("sleepQuality"), energy: scale("energy"), hunger: scale("hunger") };
  for (const k of ["waterMl", ...MORE]) health[k] = readBox(k, v(k));
  if (form.elements.restDay) health.restDay = form.elements.restDay.checked;
  if (form.elements.foodCheck) {
    const on = form.elements.foodCheck.checked, saved = S.base.doc.foodCheck ?? null;
    // Unticked over a stale or unconfirmable check isn't a clear: it just stays as it was until ticked again.
    health.foodCheck = on ? S.sig : saved && saved !== S.sig ? saved : null;
  }
  const bs = v("burn").trim();
  const burn = bs === "" ? { kcal: null } : readBurn(bs);
  return { health, burn, burnText: bs };
}
function dirty() {
  if (!S || !dlg().querySelector("form [name=sleepH]")) return false;
  const d = readDraft(), p = healthPatch(S.base.doc, d.health);
  return Object.keys(p.changes).length > 0 || Object.keys(p.errors).length > 0 || burnChanged(d);
}
const burnChanged = (d) => (d.burn.error ? true : (d.burn.kcal ?? null) !== (S.base.burn ?? null));
function applyDraft(dr) {
  const form = dlg().querySelector("form"); if (!form) return;
  for (const [k, v] of Object.entries(dr)) {
    const el = form.elements[k];
    if (!el) continue;
    if (el instanceof RadioNodeList) { [...el].forEach((r) => { r.checked = String(r.value) === String(v); }); syncUnset(k); }
    else if (el.type === "checkbox") el.checked = !!v;
    else el.value = v;
  }
}
// What's typed, as raw box values (for "Try again" after a late failure).
function rawDraft() {
  const form = dlg().querySelector("form"), out = {};
  for (const el of form.elements) {
    if (!el.name || el.name === "date") continue;
    if (el.type === "radio") { if (el.checked) out[el.name] = el.value; else if (!(el.name in out)) out[el.name] = ""; }
    else if (el.type === "checkbox") out[el.name] = el.checked;
    else out[el.name] = el.value;
  }
  return out;
}
function showErr(k, text) { const e = $(`ciErr-${k}`); if (e) e.textContent = text; }
const syncUnset = (k) => { const b = dlg().querySelector(`[data-ci="unset"][data-k="${k}"]`); if (b) b.hidden = !dlg().querySelector(`input[name="${k}"]:checked`); };

// Another phone or another journal changed this day while the sheet is open: refresh what's shown and every box the
// person hasn't touched; what they typed stays, and Save warns about the same field.
function liveUpdate() {
  if (!S || !dlg().open || S.busy) return;
  const was = S.base, draft = editable(S.person) ? readDraft() : null;
  load();
  const logged = dlg().querySelector(".ci-logged"); if (logged) logged.innerHTML = loggedHtml(S.day, editable(S.person));
  if (!draft) { render(); return; } // read only: nothing typed to keep
  const form = dlg().querySelector("form"), now = S.base.doc;
  const untouched = (k) => (draft.health[k] ?? null) === (val(was.doc, k) ?? null);
  for (const k of ["waterMl", ...MORE]) if (untouched(k) && val(was.doc, k) !== val(now, k) && form.elements[k]) form.elements[k].value = val(now, k) ?? "";
  if (untouched("sleepMin") && val(was.doc, "sleepMin") !== val(now, "sleepMin")) { const s = val(now, "sleepMin"); form.elements.sleepH.value = s == null ? "" : Math.floor(s / 60); form.elements.sleepM.value = s == null ? "" : s % 60; }
  for (const k of Object.keys(SCALE_WORDS)) if (untouched(k) && val(was.doc, k) !== val(now, k)) { [...form.elements[k]].forEach((r) => { r.checked = Number(r.value) === val(now, k); }); syncUnset(k); }
  if ((draft.burn.kcal ?? null) === (was.burn ?? null) && !draft.burn.error && was.burn !== S.base.burn && form.elements.burn) form.elements.burn.value = S.base.burn ?? "";
  // The conflict check compares against what the person saw when they opened it.
  S.base = { ...S.base, doc: was.doc, burn: was.burn, live: { doc: now, burn: S.base.burn } };
}

// ---------- asking in place (never a second dialog over the first) ----------
function ask(title, text, ...choices) {
  return new Promise((resolve) => {
    const box = $("ciAsk"); if (!box) { resolve("stay"); return; }
    S.asking = true;
    box.hidden = false;
    box.innerHTML = `<p><b>${esc(title)}</b> ${esc(text)}</p><div class="actions">${choices.map(([v, label], i) => `<button type="button" class="${i === choices.length - 1 ? "primary" : ""}" data-ask="${v}">${esc(label)}</button>`).join("")}</div>`;
    box.scrollIntoView({ block: "nearest" });
    box.querySelector("[data-ask]:last-child")?.focus();
    const done = (v) => { box.hidden = true; box.innerHTML = ""; S && (S.asking = false); box.removeEventListener("click", onc); dlg().removeEventListener("cancel", onx, true); resolve(v); };
    const onc = (ev) => { const b = ev.target.closest("[data-ask]"); if (b) { ev.stopPropagation(); done(b.dataset.ask); } };
    const onx = (e) => { e.preventDefault(); e.stopImmediatePropagation(); done("stay"); }; // Escape answers "stay", nothing else
    box.addEventListener("click", onc);
    dlg().addEventListener("cancel", onx, { capture: true, once: true });
  });
}
// Before leaving this day (another date or a journal's own form): save, discard or stay.
async function leaveOk() {
  if (!editable(S.person) || !dirty()) return true;
  const pick = await ask("Save this check-in first?", "You've typed something that isn't saved.", ["save", "Save and continue"], ["discard", "Discard"], ["stay", "Stay"]);
  if (pick === "stay") return false;
  if (pick === "save") return await save({ keepOpen: true });
  return true;
}

// ---------- taps ----------
async function onClick(ev) {
  if (!S) return;
  if (ev.target === dlg()) { close(); return; } // the dimmed space around the sheet
  const b = ev.target.closest("[data-ci]"); if (!b || S.asking) return;
  const act = b.dataset.ci, form = dlg().querySelector("form");
  if (act === "close") { close(); return; }
  if (act === "water") { const el = form.elements.waterMl; el.value = (readBox("waterMl", el.value) || 0) + 250; showErr("waterMl", ""); el.focus(); return; }
  if (act === "unset") { const k = b.dataset.k; [...form.elements[k]].forEach((r) => { r.checked = false; }); syncUnset(k); form.querySelector(`input[name="${k}"]`)?.focus(); return; }
  if (act === "clear-day") { clearWholeDay(); return; }
  if (act.startsWith("go-")) { handOff(act.slice(3)); }
}
async function onChange(ev) {
  if (!S) return;
  const t = ev.target;
  if (t.type === "radio") { syncUnset(t.name); showErr(t.name, ""); }
  if (t.name === "date") {
    const d = t.value;
    if (!okDay(d) || d > today() || d < EARLIEST()) { t.value = S.date; toast("Pick a day up to today.", { kind: "error" }); return; }
    if (d === S.date) return;
    if (!(await leaveOk())) { t.value = S.date; return; }
    const keep = { opener: S.opener, origin: S.origin };
    openCheckin({ person: S.person, date: d, ...keep });
  }
}
// Weight, food and workouts belong to their own journals: close the sheet (asking first if typed), open that form on the
// same person and day, and come back here (the page it was opened from) once it's saved.
async function handOff(what) {
  if (!editable(S.person)) return;
  if (!(await leaveOk())) return;
  const { person, date, origin } = S, focus = S.opener?.id || null;
  finish(false);
  afterReturn = { origin, focus };
  if (what === "weight") handoffs.weight?.(person, date, origin);
  if (what === "meals") handoffs.meals?.(person, date, origin);
  if (what === "workout") handoffs.workout?.(date, origin);
}

// ---------- saving ----------
async function save({ keepOpen = false, force = false } = {}) {
  if (!S || S.busy || !editable(S.person)) return false;
  const d = readDraft(), base = S.base, live = base.live || { doc: base.doc, burn: base.burn };
  const { changes, clears, errors } = healthPatch(base.doc, d.health);
  ["sleepMin", ...Object.keys(HEALTH_FIELDS)].forEach((k) => showErr(k, errors[k] || ""));
  if (d.burn.error) { errors.burn = d.burn.error; showErr("burn", d.burn.error); } else showErr("burn", "");
  const firstErr = Object.keys(errors)[0];
  if (firstErr) {
    const el = dlg().querySelector(`[data-f="${firstErr}"] input`);
    el?.closest("details")?.setAttribute("open", "");
    el?.focus();
    say("Check the highlighted box.");
    return false;
  }
  const burn = burnChanged(d) ? d.burn.kcal : undefined;
  const touched = [...Object.keys(changes), ...(burn !== undefined ? ["burn"] : [])];
  if (!touched.length) { say("Nothing new to save yet. Add one thing, or Cancel."); return false; }
  // Same field changed elsewhere since this opened: say so before replacing it.
  const clash = touched.filter((k) => (k === "burn" ? (live.burn ?? null) !== (base.burn ?? null) : (live.doc[k] ?? null) !== (base.doc[k] ?? null)));
  if (clash.length && !force) {
    const pick = await ask("Changed on another phone", `${list(clash.map((k) => FIELD_WORDS[k]))} ${clash.length === 1 ? "was" : "were"} saved somewhere else since you opened this.`, ["theirs", "Use the saved one"], ["mine", "Save mine"]);
    if (pick === "theirs") { const keep = { opener: S.opener, origin: S.origin }; openCheckin({ person: S.person, date: S.date, ...keep }); return false; }
    if (pick !== "mine") return false;
  }
  const cleared = [...clears, ...(burn === null ? ["burn"] : [])];
  if (cleared.length) {
    const ok = await confirmDelete({ title: `Clear ${list(cleared.map((k) => FIELD_WORDS[k]))} for ${dayWord(S.date)}?`, yes: "Clear",
      body: `<p>Only ${esc(list(cleared.map((k) => FIELD_WORDS[k])))} ${cleared.length === 1 ? "goes" : "go"}. Everything else on the day stays.</p>` });
    if (!ok) return false;
  }
  const words = touched.filter((k) => !cleared.includes(k)).map((k) => FIELD_WORDS[k]);
  const starting = sinceOf(S.person) === null && Object.values(changes).some((v) => v != null);
  const msg = `${words.length ? `Saved ${list(words)}` : `Cleared ${list(cleared.map((k) => FIELD_WORDS[k]))}`} for ${dayWord(S.date)}.${starting ? " Your first week starts today." : ""}`;
  const snap = { person: S.person, date: S.date, origin: S.origin, opener: S.opener, raw: rawDraft() };
  S.busy = true; setSaving(true);
  try {
    await saveCheckin({ person: snap.person, date: snap.date, changes, burn, ok: msg,
      onLate: () => toast("That check-in didn't reach the journal.", { kind: "error", action: { label: "Try again", run: () => openCheckin({ ...snap, draft: snap.raw }) } }) });
  } catch (_) {
    if (S) { S.busy = false; setSaving(false); say("That didn't save. Your check-in is still here: try again."); }
    return false;
  }
  if (S) S.busy = false;
  if (!keepOpen) finish();
  return true;
}
function setSaving(on) { const b = $("ciSave"); if (b) { b.disabled = on; b.textContent = on ? "Saving…" : "Save"; } }
function say(t) { const m = $("ciMsg"); if (m) m.textContent = t; }

async function clearWholeDay() {
  const doc = S.base.doc, fields = [...FAST, ...MORE].filter((k) => val(doc, k) != null).map((k) => FIELD_WORDS[k]);
  if (doc.restDay === true) fields.push(FIELD_WORDS.restDay);
  if (doc.foodCheck) fields.push(FIELD_WORDS.foodCheck);
  if (dirty()) {
    const pick = await ask("Clear the whole day?", "What you've typed here isn't saved and goes too.", ["go", "Carry on"], ["stay", "Stay"]);
    if (pick !== "go") return;
  }
  const ok = await confirmDelete({ title: `Clear ${nameOf(S.person)}'s health check-in for ${dayWord(S.date)}?`, yes: "Clear check-in",
    body: `<p>This clears ${esc(list(fields) || "the check-in")}. Weight, meals, workouts, the watch total and mood stay as they are.</p>` });
  if (!ok) return;
  try { await clearDay(S.person, S.date); } catch (_) { return; }
  finish();
}
export { isPending };
