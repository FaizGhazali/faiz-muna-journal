// Running plan, a section of Activities (#train). Always the signed-in person's own plan, like Crochet.
// - The plan, its sessions and the family's own training types follow the person to any phone:
//   prefs/{person}.training → { plans, current, types, sessions, dismissed, updated } (shell/prefs.js).
// - Workouts are the one record of what was done: workouts/{id} (shapes in logic/training.js). A COROS run gets
//   the id {person}_{date}_{km×100}_{secs}, so saving the same pictures twice updates one workout instead of
//   adding another. A workout ticks off a session by naming it (`session`), so deleting the workout un-ticks it.
// - Everything else (week totals, missed sessions, milestones, the fitness score) is worked out when drawing.
// Pages: #train (this week), #train/s/<id>, #train/new, #train/edit/<id>, #train/w/<id>, #train/log,
// #train/import, #train/weeks (long runs, week by week), #train/history, #train/stats, #train/types, #train/plan.
// Smart weeks are re-filled (refillPlan in logic/training.js) whenever the plan or the workouts change.
import { collection, doc, getDoc, setDoc, deleteDoc, onSnapshot } from "../../core/fs.js";
import {
  typeOf, checkType, checkSession, repeatDates, weekStart, weekday, findDuplicate, refillPlan, weekRows, checkWeeks, handEdited, doneMap, sessionProgress, HALF_KM, mergeReads, checkRead, fromRead,
  matchSession, advise, applyChanges, withEntryRuns, workoutKey, setupOf, KINDS, weekStats, planCheck,
} from "../../logic/training.js";
import { toSecs, maxHr } from "../../logic/fitness.js";
import { weightNear, ageOn } from "../../logic/runweight.js";
import { readRunFile, FIT_ACCEPT } from "../weight/coros.js"; // the same reader as the weight entry form: the .fit file, or a picture (Gemini, else this phone)
import { dropHeld } from "../../shell/onedrive.js";
import { ownPrefs } from "../../shell/prefs.js";
import { confirmDelete } from "../../core/confirm.js";
import { selfId } from "../../core/owner.js";
import { toast } from "../../core/toast.js";
import { $, today, addDays, lastUsed, esc } from "../../core/util.js";
import * as H from "./trainhtml.js";
import { statsHtml } from "./trainstats.js";
import { scansOf, raceBody } from "../../logic/body.js";
import { initRunCharts } from "./runcharts.js";

let db, commit, people = () => [], entries = () => [], onChange = () => {}, token = null;
const prefs = ownPrefs("training");
let T = null;             // the person's training prefs (null until loaded)
let all = [], unsub = null; // every workout (both people: the read-only pages use them too)
let weekFrom = null, moving = false, typeDraft = null, starting = false;
let draft = null;         // the workout in the log / review form: { w, flags, match, dup, back, title, editId }
let reading = null;       // { i, n, p } while pictures are being read (p null = Gemini is reading)
let pendingSession = null;
let sel = null;            // the day picked on the week strip
let adding = null;         // the "Plan a session" form open under that day: what's typed so far
let calOpen = false, calMonth = null; // the calendar dropped down from the week card, and the month it shows
let wp = null, wpDrafts = {}; // the "Plan the week" page: what's typed, and other weeks' typing while switching weeks
let loaded = false, logged = false, failedLoad = false; // workouts arrived once; a workout was just saved or deleted here; the listener failed

const route = () => /^#train(?:\/(\w+)(?:\/([\w.-]+))?)?$/.exec(location.hash);
const me = () => selfId();
const now = () => Date.now();
// Workouts plus runs from the weight form; such a run ticks off the one session that day it fits (worked out, not saved).
const mineAll = () => withEntryRuns(all, entries(), me(), { sessions: sessions(), custom: custom() });
const mine = () => all.filter((w) => w.person === me());               // workouts saved here only
const plan = () => T?.plans?.find((p) => p.id === T.current) || null;
const sessions = () => (T?.sessions || []).filter((s) => s.plan === T.current);
const custom = () => T?.types || [];
// The person's max heart rate (age formula, or the highest a run has seen): heart-rate zones from a .fit file use it.
const myMaxHr = () => { const p = people().find((x) => x.id === me()); return maxHr(p?.born ? ageOn(p.born, today())?.years : p?.age, mineAll()); };
const newId = (p) => `${p}-${now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
// Firestore refuses undefined; empty boxes are simply left out.
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "" && !(typeof v === "number" && Number.isNaN(v))));

export const workoutList = () => all;
// For Baseline: whether workouts have arrived yet, or failed (an empty list alone can't say which).
export const workoutsState = () => (failedLoad ? "failed" : loaded ? "ready" : "loading");

// ---------- for Grow (Today's next move, Health's running card) ----------
// Always the signed-in person's own plan: nothing here follows "For", so switching people never shows it.
// Today's planned sessions not yet done or skipped (rest days left out): [{ id, title, detail, mins }];
// null while the plan or the workouts are still loading.
export function trainToday() {
  if (!me()) return [];
  if (!T || !loaded) return null;
  const t = today(), done = doneMap(mineAll(), sessions());
  return sessions().filter((s) => s.date === t && !s.skipped && !done[s.id] && typeOf(s.type, custom()).kind !== "rest")
    .map((s) => ({ id: s.id, title: typeOf(s.type, custom()).name, detail: H.targetText(s), mins: s.mins || null, optional: !!s.optional }));
}
// The Calendar's view of the plan (the signed-in person's own only, never "For"): every planned session in [from, to]
// that isn't rest or skipped, with done = ticked off by its matched workout (the same doneMap as trainToday). null while loading.
export function trainRange(from, to) {
  if (!me()) return [];
  if (!T || !loaded) return null;
  const done = doneMap(mineAll(), sessions());
  return sessions().filter((s) => s.date >= from && s.date <= to && !s.skipped && typeOf(s.type, custom()).kind !== "rest")
    .map((s) => ({ id: s.id, date: s.date, time: s.time || "", title: typeOf(s.type, custom()).name, detail: H.targetText(s), done: !!done[s.id], optional: !!s.optional }));
}
// This week so far and the next open session, for Health: { week, next, plan } or null before the plan loads.
export function trainWeek() {
  if (!T || !me()) return null;
  const t = today(), ws = mineAll(), done = doneMap(ws, sessions());
  const next = sessions().filter((s) => s.date >= t && !s.skipped && !done[s.id] && typeOf(s.type, custom()).kind !== "rest")
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || "").localeCompare(b.time || ""))[0];
  return {
    plan: plan()?.name || "", week: weekStats(ws, sessions(), weekStart(t), t, custom()),
    next: next ? { id: next.id, date: next.date, title: typeOf(next.type, custom()).name, detail: H.targetText(next) } : null,
  };
}
// Quick log: open the workout form (by hand) or the COROS picture picker, as Running's own buttons do.
export function quickLog(date = today()) { startLog(null, date && date <= today() ? date : today()); }
// Quick Add / Day Review (decision 03): log today's planned session. Checked again here: a session already done by a
// workout opens a plain log instead, and nothing is ticked until the person types what they did and saves.
export function logSession(id) {
  const s = sessions().find((x) => x.id === id), done = doneMap(mineAll(), sessions());
  if (!me() || !s || s.skipped || done[id] || s.date > today()) return quickLog();
  startLog(id, s.date);
}
export function quickImport(kind = "fit") { pendingSession = null; $(kind === "fit" ? "trFit" : "trFile")?.click(); }

export function initTraining(o) {
  ({ db, commit, people, entries, onChange = () => {}, token = null } = o);
  dropHeld("workout"); // run pictures are no longer kept (16 Dec 2026): any still waiting on this phone go
  prefs.changed(() => {
    const got = prefs.get();
    if (got === undefined) return;
    const was = JSON.stringify(T);
    T = { plans: [], types: [], sessions: [], dismissed: [], ...(got || {}) };
    refreshTraining();
    refill();
    if (JSON.stringify(T) !== was) onChange(); // Grow's next move and Health's running card follow the plan
  });
  // Two pickers: the watch's .fit file (the main way) and run pictures. Either one takes either kind of file.
  for (const [id, accept, multiple] of [["trFit", FIT_ACCEPT, false], ["trFile", "image/*", true]]) {
    const file = document.createElement("input");
    Object.assign(file, { type: "file", accept, multiple, hidden: true, id });
    file.addEventListener("change", () => { const fs = [...file.files]; file.value = ""; if (fs.length) readFiles(fs); });
    document.body.append(file);
  }
  addEventListener("hashchange", () => { stashAdding(); calOpen = false; if (route()?.[1] !== "weekplan") { wp = null; wpDrafts = {}; } if (route()) { moving = false; if (!route()[1]?.match(/^(log|import)$/)) draft = null; scrollTo(0, 0); refreshTraining(true); } });
  wire();
  initRunCharts();
}
export function startTraining() {
  unsub = onSnapshot(collection(db, "workouts"), (snap) => {
    all = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((w) => /^\d{4}-\d{2}-\d{2}$/.test(w.date || ""));
    loaded = true; failedLoad = false;
    refreshTraining(); onChange();
    refill(logged); logged = false;
  }, () => { failedLoad = true; onChange(); });
}
export function stopTraining() { unsub?.(); unsub = null; all = []; loaded = false; failedLoad = false; }

// Draws the page that's open. A form someone is typing in isn't redrawn by live updates (`force` = a page change).
export function refreshTraining(force = false) {
  const r = route(), el = $("train");
  if (!r || !el || !me()) return;
  if (!force && el.querySelector("[data-dirty]")) return;
  el.innerHTML = H.NAV(["weeks", "history", "stats", "types", "plan"].includes(r[1]) ? r[1] : r[1] ? null : "") + pageHtml(r[1], r[2]);
}

function pageHtml(page, id) {
  if (!T) return `<section class="panel"><p class="note">Loading your plan…</p></section>`;
  const t = today(), ss = sessions(), ws = mineAll();
  if (reading) return H.workoutFormHtml({ reading });
  if ((page === "log" || page === "import") && draft) {
    const s = draft.w.session && (T.sessions || []).find((x) => x.id === draft.w.session);
    return H.workoutFormHtml({ ...draft, check: s ? planCheck(s, draft.w, custom()) : null, checkName: s ? typeOf(s.type, custom()).name : "" });
  }
  if (page === "s") {
    const s = ss.find((x) => x.id === id) || (T.sessions || []).find((x) => x.id === id), w = s && doneMap(ws)[s.id];
    return s ? H.sessionHtml({ s, custom: custom(), workouts: ws, today: t, moving, check: w ? planCheck(s, w, custom()) : null }) : gone();
  }
  if (page === "edit") { const s = (T.sessions || []).find((x) => x.id === id); return s ? H.editorHtml(s, custom(), false) : gone(); }
  if (page === "new") return H.editorHtml({ type: "runwalk", date: t, intensity: "easy" }, custom(), true);
  if (page === "w") {
    const w = mine().find((x) => x.id === id), s = w && (T.sessions || []).find((x) => x.id === w.session);
    return w ? H.workoutHtml(w, s, custom(), weightNear(entries(), me(), w.date), planCheck(s, w, custom())) : gone();
  }
  if (page === "history") return H.historyHtml(ws);
  if (page === "stats") return statsHtml({ workouts: ws, sessions: ss, custom: custom(), plan: plan(), today: t, body: plan() ? raceBody(scansOf(entries(), me()), plan().start || t, t) : null });
  if (page === "types") return H.typesHtml(custom(), typeDraft);
  if (page === "plan") return starting ? H.startHtml(T, t) : H.planHtml(T, plan());
  if (page === "weeks") return plan() ? H.weeksHtml({ plan: plan(), rows: weekRows(plan(), t), today: t, legacy: legacy().length, done: longsDone(ws) }) : H.startHtml(T, t);
  if (!plan() || starting) return H.startHtml(T, t);
  weekFrom ||= weekStart(t);
  if (page === "weekplan") {
    if (!wp?.touched || wp.from !== weekFrom) wp = wpDrafts[weekFrom] || buildWp(weekFrom);
    return H.weekPlanHtml({ wp, custom: custom(), today: t, thisWeek: weekFrom === weekStart(t) });
  }
  if (!sel || sel < weekFrom || sel > addDays(weekFrom, 6)) sel = weekFrom === weekStart(t) ? t : weekFrom;
  const rows = weekRows(plan(), t), row = rows.find((x) => x.from === weekFrom);
  const cal = calOpen ? H.calendarHtml({ month: calMonth, shown: weekFrom, sessions: ss, workouts: ws, custom: custom(), today: t, rows, race: plan().goal?.date }) : "";
  const advice = advise({ sessions: adviceable(ss), workouts: ws, today: t, custom: custom(), dismissed: T.dismissed || [] });
  return H.raceHtml(plan(), ws, t) + H.adviceHtml(advice, ss, custom()) + H.weekHtml({ from: weekFrom, sel, adding, sessions: ss, workouts: ws, custom: custom(), today: t, row, note: plan().note, links: linkOptions(ws, sel), cal, calOpen });
}
// The suggestions card only looks at long runs and the person's own days: smart days already follow fitness.
const adviceable = (ss) => ss.filter((s) => s.auto !== "day");
// Upcoming sessions left by the old fixed plan (made before 7 Dec 2026: numbered weeks, never "auto").
const legacy = () => { const d = doneMap(mine()); return sessions().filter((s) => s.week && !s.auto && s.date > today() && !d[s.id]); };
// Which weeks' long run (or race) is ticked off: { [Monday]: true }.
const longsDone = (ws) => { const d = doneMap(ws, sessions()); return Object.fromEntries(sessions().filter((s) => (s.auto === "long" || s.auto === "race") && d[s.id]).map((s) => [weekStart(s.date), true])); };
// What a session still needs once workout `w` names it: "1.8 km" / "21 min", or "" when that ticks it off.
const stillLeft = (sid, w) => { const p = sessionProgress([...mineAll().filter((x) => x.id !== w.id), { ...w, session: sid }], T.sessions || [])[sid]; return p?.left ? H.amountText(p.left, p.unit) : ""; };
const tickedText = (name, sid, w) => { const left = stillLeft(sid, w); return left ? `Added to ${name}: ${left} left before it's ticked off.` : `${name} is ticked off.`; };
// An extra workout on the picked day that could tick off one of that day's open sessions: { [workout id]: [{ id, name }] }.
function linkOptions(ws, d) {
  const out = {};
  for (const w of ws.filter((x) => x.date === d && !x.session)) {
    const opts = matchSession(w, sessions(), mine(), custom()).options.filter((s) => s.date === d);
    if (opts.length) out[w.id] = opts.map((s) => ({ id: s.id, name: typeOf(s.type, custom()).name }));
  }
  return out;
}
// Keeps what's typed in the in-place "Plan a session" form before the page is redrawn.
function stashAdding() { if (adding && $("trEditor")?.closest(".tr-addbox")) adding = readEditor(); }
const gone = () => `<section class="panel"><p class="note">That's no longer here.</p><a class="btn" href="#train">← This week</a></section>`;

// ---------- saving ----------
function savePrefs(patch, ok) {
  if (!T || !me()) return Promise.resolve();
  T = { ...T, ...patch, updated: now() };
  refreshTraining(true);
  return prefs.save(T, ok);
}
const setSessions = (list, ok) => savePrefs({ sessions: [...(T.sessions || []).filter((s) => s.plan !== T.current), ...list] }, ok);
const others = () => (T.sessions || []).filter((s) => s.plan !== T.current);
// Saves a changed plan and its sessions re-filled in one go (the long-run table, the race day, days a week).
function savePlan(p, list, ok) {
  const r = refillPlan({ plan: p, sessions: list, workouts: mineAll(), today: today(), now: now(), custom: custom() });
  const fixed = r.changed.length ? { ...p, fit: { pace: r.fit.pace, tired: r.fit.tired } } : p;
  return savePrefs({ plans: T.plans.map((x) => (x.id === p.id ? fixed : x)), sessions: [...others(), ...r.sessions] }, ok);
}
// Smart weeks follow the latest runs: re-filled when the workouts or the plan change, saved only when something
// moved, with a line on the week ("Updated Tue & Thu: your recent pace got faster") and a toast after a log.
const BURST_MAX = 3, BURST_MS = 60000; let burst = []; // at most 3 automatic re-fills a minute
const andList = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} & ${xs[xs.length - 1]}` : xs[0] || "");
function refill(toastIt = false) {
  const p = plan();
  if (!T || !p || !loaded || !me() || $("train")?.querySelector("[data-dirty]")) return;
  const r = refillPlan({ plan: p, sessions: sessions(), workouts: mineAll(), today: today(), now: now(), custom: custom() });
  if (!r.changed.length) return;
  // Safety stop: refilling what was just saved must change nothing. If it keeps changing (a bug), stop saving
  // rather than writing again and again and redrawing the page forever.
  const t = now(); burst = burst.filter((x) => t - x < BURST_MS);
  if (burst.length >= BURST_MAX) { console.warn("Running: the plan kept changing on its own; stopped re-filling.", r.changed); return; }
  burst.push(t);
  const soon = r.moved.filter((d) => d < addDays(today(), 14)).map((d) => H.day(d).split(",")[0]);
  const text = r.moved.length ? `Updated ${soon.length ? andList(soon.slice(0, 4)) : "later weeks"}: ${r.why}.` : "";
  const p2 = { ...p, fit: { pace: r.fit.pace, tired: r.fit.tired }, ...(text ? { note: { text, date: today() } } : {}), updated: now() };
  savePrefs({ plans: T.plans.map((x) => (x.id === p.id ? p2 : x)), sessions: [...others(), ...r.sessions] }, toastIt && text ? text : undefined);
}

async function saveWorkout(w, { id, ok } = {}) {
  const key = workoutKey(w), wid = id || (key ? `${me()}_${key}` : newId(me()));
  const was = all.find((x) => x.id === wid);
  // `entry` names that day's weight-log doc (entries/{person}_{date}), so the two can be joined later even
  // outside the app; the weight itself is never copied, so one logged later still counts (weightNear()).
  const body = clean({ ...w, id: undefined, person: me(), key, entry: `${me()}_${w.date}`, created: was?.created || w.created || now(), updated: now() });
  await commit(() => setDoc(doc(db, "workouts", wid), body), ok);
  return wid;
}

// ---------- the log / review form ----------
function sessionOptions(w) {
  const m = matchSession(w, sessions(), mine(), custom());
  const name = (s) => typeOf(s.type, custom()).name;
  return { ...m, options: m.options.map((s) => ({ id: s.id, date: s.date, name: name(s) })) };
}
function openForm({ w, flags = {}, title, editId }) {
  const match = sessionOptions(w);
  if (pendingSession && !match.options.some((o) => o.id === pendingSession)) {
    const s = sessions().find((x) => x.id === pendingSession);
    if (s) match.options.unshift({ id: s.id, date: s.date, name: typeOf(s.type, custom()).name });
  }
  const dup = editId ? null : findDuplicate({ ...w, person: me(), key: workoutKey(w) }, mine());
  // The same run again: what was added by hand last time (feel, notes, session, an older picture link) is kept,
  // and so are laps and zones a Gemini read found when this read has none, and the training load and HR recovery
  // a picture had (a .fit file has neither).
  if (dup) for (const k of ["fatigue", "pain", "note", "session", "pic", "pics", "splits", "zones", "hrr", "load", "created"]) if (w[k] == null && dup[k] != null) w[k] = dup[k];
  if (dup?.session && !match.options.some((o) => o.id === dup.session)) { const s = (T.sessions || []).find((x) => x.id === dup.session); if (s) match.options.unshift({ id: s.id, date: s.date, name: typeOf(s.type, custom()).name }); }
  w.session = editId || dup?.session ? w.session : pendingSession || match.pick || "";
  // Sessions always offered, whatever the day or kind becomes: the one it was opened from, and the one it ticked.
  const keep = [pendingSession, dup?.session, editId ? w.session : null].filter(Boolean);
  draft = { w, flags, match, dup, keep, chose: false, editId: editId || dup?.id, title, back: pendingSession ? `#train/s/${pendingSession}` : "#train" };
  pendingSession = null;
}
// The day or the kind changed: the sessions that fit are worked out again and the picker redrawn in place.
// A session still offered stays picked; a "None" the person chose stays None; otherwise the one clear match is picked.
function repick() {
  const w = readForm(), match = sessionOptions(w);
  for (const id of draft.keep) if (!match.options.some((o) => o.id === id)) { const s = (T.sessions || []).find((x) => x.id === id); if (s) match.options.unshift({ id: s.id, date: s.date, name: typeOf(s.type, custom()).name }); }
  const still = w.session && match.options.some((o) => o.id === w.session);
  w.session = still ? w.session : draft.chose && !w.session ? "" : match.pick || "";
  draft = { ...draft, w: { ...draft.w, date: w.date, kind: w.kind, session: w.session || undefined }, match };
  $("trPick").outerHTML = H.pickHtml(match, w);
  recheck();
}
// "How it went against the plan" under the session picker, redrawn as the numbers or the picked session change.
function recheck() {
  const box = $("trCheck"); if (!box || !draft) return;
  const w = readForm(), s = w.session && (T.sessions || []).find((x) => x.id === w.session);
  box.outerHTML = H.checkBoxHtml(s ? planCheck(s, w, custom()) : null, s ? typeOf(s.type, custom()).name : "");
}
function startLog(sessionId, date) {
  pendingSession = sessionId || null;
  const s = sessions().find((x) => x.id === sessionId), t = s && typeOf(s.type, custom());
  const kind = t ? (t.kind === "rest" ? "walk" : t.kind) : "walk";
  openForm({ w: { date: s?.date && s.date <= today() ? s.date : date || today(), kind, secs: t && !KINDS[kind].moves && s.mins ? s.mins * 60 : undefined, source: "typed" }, title: "Log it" });
  location.hash === "#train/log" ? refreshTraining(true) : (location.hash = "#train/log");
}
// The watch's .fit file (exact: used alone when one is picked) or one or more pictures of one run.
async function readFiles(picked) {
  location.hash = "#train/import";
  const FIT = /\.fit$/i, files = picked.some((f) => FIT.test(f.name)) ? picked.filter((f) => FIT.test(f.name)).slice(0, 1) : picked;
  const fit = files.length === 1 && FIT.test(files[0].name);
  reading = { i: 1, n: files.length, p: 0, fit };
  refreshTraining(true);
  const reads = [], by = new Set();
  let why = null;
  try {
    for (const [i, f] of files.entries()) {
      reading = { i: i + 1, n: files.length, p: 0, fit }; refreshTraining(true);
      const r = await readRunFile(f, { token, hrMax: myMaxHr(), onProgress: (p) => {
        if ((p === null) !== (reading.p === null)) { reading.p = p; refreshTraining(true); return; } // Gemini ↔ this phone
        reading.p = p; const b = $("train").querySelector("progress"); if (b) b.value = p;
      } });
      reads.push(r.read); by.add(r.by); why ||= r.why;
      if (r.by === "fit") break; // the file has everything: other pictures add nothing
    }
  } catch (e) {
    reading = null; draft = null; location.hash = "#train";
    toast({ small: "That picture is too small to read. Share the run from the COROS app and try again.",
      "not-fit": "That isn't a .fit file or a run picture. In the COROS app, open the run, tap Share, then Export data (.fit).",
      damaged: "That .fit file is damaged or cut short. Export it again from the COROS app." }[e.message] || "Couldn't read that. Try again, or log it by hand.", { kind: "error" });
    return;
  }
  reading = null;
  const fromFile = by.has("fit"), { read, conflicts } = fromFile ? { read: reads[reads.length - 1], conflicts: [] } : mergeReads(reads);
  if (!read.km && !read.secs && !read.hr) { draft = null; location.hash = "#train"; toast(fromFile ? "That file has no run in it (no distance, time or heart rate)." : "That doesn't look like a COROS run picture. Share the run from the COROS app and try again.", { kind: "error" }); return; }
  const { workout, worked } = fromRead(read, { person: me(), date: today() }), chk = checkRead(read, today());
  if (fromFile) workout.via = "fit";
  const flags = { _missing: chk.missing.map((k) => ({ date: "the day", km: "distance", secs: "time", pace: "pace", hr: "heart rate" }[k])), _conflicts: conflicts, _worked: worked,
    _kind: read.sport ? `From the ${fromFile ? "watch" : "picture"}: change it if it's wrong.` : "Guessed from the pace: change it if it's wrong.", _by: fromFile ? "fit" : by.has("phone") ? "phone" : "gemini", _why: why ? readerWhy(why) : "" };
  if (fromFile && read.sport === "run" && workout.kind !== "run") flags._kind = "The watch says run; at this pace it's guessed as run-walk. Change it if it's wrong.";
  if (!read.date) flags.date = "Not in the picture: is it today?";
  chk.doubtful.forEach((d) => { flags[d.field] = d.why; });
  openForm({ w: workout, flags, title: "Check your run" });
  refreshTraining(true);
}
// Why Gemini wasn't used, for the line on the review: it read on this phone instead.
function readerWhy(e) {
  const s = e?.status;
  return s === 429 ? "The Gemini reader has had enough for today" : s === 401 || s === 403 ? "Gemini needs you signed in again"
    : !navigator.onLine ? "You're offline" : s === "empty" ? "Gemini couldn't find the numbers" : "Gemini couldn't be reached";
}
function readForm() {
  const v = (k) => $(`tw-${k}`)?.value.trim(), n = (k) => (v(k) ? Number(v(k).replace(",", ".")) : undefined), s = (k) => (v(k) ? toSecs(v(k)) : undefined);
  const w = { ...draft.w, date: v("date"), kind: v("kind"), km: n("km"), secs: s("secs"), pace: s("pace"), hr: n("hr"), hrMax: n("hrMax"), hrr: n("hrr"), best: s("best"), effort: s("effort"),
    load: n("load"), kcal: n("kcal"), power: n("power"), cadence: n("cadence"), note: v("note"), pain: $("tw-pain").checked || undefined,
    session: $("train").querySelector("[name=tw-session]:checked")?.value || undefined };
  if (!w.pace && w.km > 0 && w.secs > 0 && KINDS[w.kind]?.moves) w.pace = Math.round(w.secs / w.km);
  return w;
}
function checkWorkout(w) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(w.date || "")) return "Pick the day.";
  if (w.date > today()) return "That day hasn't happened yet.";
  if (w.km != null && !(w.km > 0 && w.km <= 100)) return "Distance is 0.1 to 100 km.";
  if (v0(w.secs, 60, 86400)) return "Write the time like 28:09 (at least a minute).";
  if (v0(w.hr, 40, 220)) return "Average heart rate is 40 to 220.";
  if (v0(w.hrMax, 60, 230)) return "Max heart rate is 60 to 230.";
  if (KINDS[w.kind]?.moves && !w.km && !w.secs) return "Add the distance or the time.";
  if (w.session && doneMap(mineAll().filter((x) => x.id !== draft.editId), T.sessions || [])[w.session]) return "That session is already ticked off by another workout. Pick another, or None.";
  return "";
}
const v0 = (x, lo, hi) => x != null && !(x >= lo && x <= hi);

async function submitWorkout() {
  const w = readForm(), err = checkWorkout(w), msg = $("trWMsg");
  if (err) { msg.textContent = err; return; }
  const left = w.session ? stillLeft(w.session, { ...w, id: draft.editId || "new" }) : "";
  const ok = draft.editId ? "Workout updated." : !w.session ? "Saved." : left ? `Saved. ${left} left before that session is ticked off.` : "Saved, and that session is ticked off.";
  const { editId } = draft;
  // A typed workout keeps its own id; a COROS one is keyed by its numbers, so it can't be added twice.
  const id = editId || (w.source === "coros" ? undefined : newId(me()));
  logged = true;
  try { const wid = await saveWorkout(w, { id, ok }); draft = null; location.hash = `#train/w/${wid}`; /* the save toast offers the way back when another page sent them */ } catch (_) { /* the form stays as typed */ }
}

// ---------- taps ----------
const ACTIONS = {
  import(b) { pendingSession = b.dataset.session || null; $(b.dataset.via === "picture" ? "trFile" : "trFit").click(); },
  log(b) { stashAdding(); startLog(b.dataset.session, b.dataset.date); },
  pick(b) { stashAdding(); sel = b.dataset.date; if (adding) adding.date = sel; refreshTraining(true); },
  add() {
    const own = sessions().filter((s) => !s.auto);
    adding = { type: lastUsed(own, "type") || "runwalk", date: sel, intensity: "easy" };
    refreshTraining(true); $("tr-type")?.focus();
  },
  "add-cancel"() { adding = null; refreshTraining(true); },
  // "Was this your Easy run-walk?": the extra workout ticks off that session, with Undo.
  async link(b) {
    const w = mineAll().find((x) => x.id === b.dataset.w), s = sessions().find((x) => x.id === b.dataset.s);
    if (!w || !s) return;
    if (doneMap(mineAll(), T.sessions || [])[s.id]) { toast("That session is already ticked off by another workout.", { kind: "error" }); return; }
    const name = typeOf(s.type, custom()).name;
    logged = true;
    if (w.source === "entry") { // a run from the weight form: saved as a workout (same numbers, picture link kept), naming the session
      const { id, person, ...run } = w, wid = await saveWorkout({ ...run, source: run.source === "entry" ? "coros" : run.source, session: s.id }).catch(() => null);
      if (wid) toast(tickedText(name, s.id, { ...w, session: s.id }), { action: { label: "Undo", run: () => { logged = true; commit(() => deleteDoc(doc(db, "workouts", wid)), "Back to extra."); } } });
      return;
    }
    await commit(() => setDoc(doc(db, "workouts", w.id), { session: s.id, updated: now() }, { merge: true }));
    toast(tickedText(name, s.id, { ...w, session: s.id }), { action: { label: "Undo", run: () => { const { id, session, ...rest } = w; logged = true; commit(() => setDoc(doc(db, "workouts", w.id), clean({ ...rest, updated: now() })), "Back to extra."); } } });
  },
  feel(b) { draft.w.fatigue = Number(b.dataset.v); b.parentNode.querySelectorAll("[data-tr=feel]").forEach((x) => x.setAttribute("aria-pressed", x === b)); b.closest("form").dataset.dirty = "1"; },
  cal() { stashAdding(); calOpen = !calOpen; calMonth = `${weekFrom.slice(0, 7)}-01`; refreshTraining(true); },
  "cal-month"(b) {
    stashAdding();
    const [y, m] = calMonth.split("-").map(Number), n = y * 12 + m - 1 + Number(b.dataset.step);
    calMonth = `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}-01`;
    refreshTraining(true);
  },
  "cal-pick"(b) { stashAdding(); sel = b.dataset.date; weekFrom = weekStart(sel); calOpen = false; if (adding) adding.date = sel; refreshTraining(true); },
  week(b) {
    stashAdding();
    const st = Number(b.dataset.step); weekFrom = st ? addDays(weekFrom, 7 * st) : weekStart(today());
    sel = weekFrom === weekStart(today()) ? today() : weekFrom; if (adding) adding.date = sel;
    refreshTraining(true);
  },
  move() { moving = true; refreshTraining(true); $("tr-moveto")?.focus(); },
  "move-cancel"() { moving = false; refreshTraining(true); },
  skip(b) { const s = T.sessions.find((x) => x.id === b.dataset.id); setSessions(sessions().map((x) => (x === s ? clean({ ...x, skipped: !s.skipped || undefined, updated: now() }) : x)), s.skipped ? "Back in the plan." : "Skipped. No need to make it up."); },
  async "del-session"(b) {
    const s = T.sessions.find((x) => x.id === b.dataset.id);
    const body = s.auto === "day" ? "<p>That day becomes a rest day, and the app won't put a session there again. A workout already saved for it stays in your history.</p>"
      : s.auto === "long" ? "<p>The long run leaves the plan and its distance is cleared from your long-run table. A workout already saved for it stays in your history.</p>"
      : "<p>The session leaves the plan. A workout already saved for it stays in your history.</p>";
    if (!(await confirmDelete({ title: `Delete ${typeOf(s.type, custom()).name} on ${H.day(s.date)}?`, body }))) return;
    if (s.auto === "day") await setSessions(sessions().map((x) => (x.id === s.id ? { id: s.id, plan: s.plan, type: "rest", date: s.date, cleared: true, optional: true, created: s.created || now(), updated: now() } : x)), "Deleted. That day is a rest day now.");
    else if (s.auto === "long") await savePlan(withRow(plan(), weekStart(s.date), { km: undefined, pace: undefined }), sessions().filter((x) => x.id !== s.id), "Long run deleted.");
    else await setSessions(sessions().filter((x) => x.id !== s.id), "Session deleted.");
    location.hash = "#train";
  },
  "edit-workout"() { const w = mine().find((x) => x.id === route()[2]); pendingSession = null; openForm({ w: { ...w }, title: "Change this workout", editId: w.id }); draft.back = `#train/w/${w.id}`; location.hash = "#train/log"; },
  async "del-workout"() {
    const w = mine().find((x) => x.id === route()[2]);
    if (!(await confirmDelete({ title: `Delete this ${KINDS[w.kind]?.name.toLowerCase() || "workout"} on ${H.day(w.date)}?`, body: `<p>It leaves your history and totals${w.session ? ", and its planned session is no longer ticked off" : ""}.${w.pic ? " The pictures stay in OneDrive." : ""}</p>` }))) return;
    logged = true;
    await commit(() => deleteDoc(doc(db, "workouts", w.id)), "Workout deleted.");
    location.hash = "#train/history";
  },
  "advice-yes"(b) {
    const a = advise({ sessions: sessions(), workouts: mineAll(), today: today(), custom: custom(), dismissed: T.dismissed || [] }).find((x) => x.key === b.dataset.key); if (!a) return;
    const before = sessions();
    const longs = a.changes.map((c) => [before.find((s) => s.id === c.id), c]).filter(([s, c]) => s?.auto === "long" && c.patch.km);
    const p = longs.reduce((pl, [s, c]) => withRow(pl, weekStart(s.date), { km: c.patch.km }), plan());
    (longs.length ? savePlan(p, applyChanges(before, a.changes, now())) : setSessions(applyChanges(before, a.changes, now()))).then(() => toast("Plan changed.", { action: { label: "Undo", run: () => setSessions(before, "Back as it was.") } }));
  },
  "advice-no"(b) { savePrefs({ dismissed: [...(T.dismissed || []), b.dataset.key].slice(-100) }, "OK, the plan stays as it is."); },
  "wk-mode"(b) { b.parentNode.querySelectorAll("[data-tr=wk-mode]").forEach((x) => x.setAttribute("aria-pressed", x === b)); b.closest("form").dataset.dirty = "1"; },
  async "legacy-clear"() {
    const old = legacy();
    if (!(await confirmDelete({ title: `Clear ${old.length} upcoming sessions from the old plan?`, body: "<p>They were made by the old fixed half-marathon plan. Sessions you've done, and your workouts, stay. Your long runs take their place.</p>" }))) return;
    const gone = new Set(old.map((s) => s.id));
    savePlan(plan(), sessions().filter((s) => !gone.has(s.id)), "Old plan cleared.");
  },
  "plan-new"() { starting = true; location.hash = "#train"; refreshTraining(true); },
  "plan-use"(b) { savePrefs({ current: b.dataset.id, plans: T.plans.map((p) => (p.id === b.dataset.id ? { ...p, status: "active" } : p)) }, "Switched plans."); },
  "plan-archive"(b) { const p = T.plans.find((x) => x.id === b.dataset.id), on = p.status !== "archived"; savePrefs({ plans: T.plans.map((x) => (x === p ? { ...x, status: on ? "archived" : "active", updated: now() } : x)), current: on && T.current === p.id ? null : T.current }, on ? "Plan archived." : "Plan back."); },
  async "plan-del"(b) {
    const p = T.plans.find((x) => x.id === b.dataset.id), n = (T.sessions || []).filter((s) => s.plan === p.id).length;
    if (!(await confirmDelete({ title: `Delete "${p.name}"?`, body: `<p>Its ${n} planned sessions go too. Workouts you saved stay in your history.</p>` }))) return;
    savePrefs({ plans: T.plans.filter((x) => x !== p), sessions: (T.sessions || []).filter((s) => s.plan !== p.id), current: T.current === p.id ? null : T.current }, "Plan deleted.");
  },
  "type-new"() { typeDraft = { kind: "run", intensity: "easy" }; refreshTraining(true); $("tt-name")?.focus(); },
  "type-edit"(b) { typeDraft = { ...custom().find((t) => t.id === b.dataset.id) }; refreshTraining(true); $("tt-name")?.focus(); },
  "type-copy"(b) { const t = typeOf(b.dataset.id, custom()); typeDraft = { ...t, id: undefined, custom: undefined, archived: undefined, name: `${t.name} (mine)` }; refreshTraining(true); $("tt-name")?.select(); },
  "type-cancel"() { typeDraft = null; refreshTraining(true); },
  "type-archive"(b) { const t = custom().find((x) => x.id === b.dataset.id); savePrefs({ types: custom().map((x) => (x === t ? clean({ ...x, archived: !t.archived || undefined, updated: now() }) : x)) }, t.archived ? `${t.name} is back.` : `${t.name} archived. Old sessions keep it.`); },
  async "type-del"(b) {
    const t = custom().find((x) => x.id === b.dataset.id), used = (T.sessions || []).filter((s) => s.type === t.id).length;
    if (!(await confirmDelete({ title: `Delete "${t.name}"?`, body: used ? `<p>${used} sessions use it. They stay, shown as "Training". Archiving keeps the name instead.</p>` : "" }))) return;
    savePrefs({ types: custom().filter((x) => x !== t) }, `${t.name} deleted.`);
  },
};

// ---------- plan the whole week on one page ----------
// The week as a draft: long run from the long-run table, then every session but the long run / race as a row.
function buildWp(from) {
  const p = plan(), r = weekRows(p, today()).find((x) => x.from === from) || { from, mode: "smart", longDay: setupOf(p).longDay };
  const done = doneMap(mineAll(), sessions()), to = addDays(from, 6);
  const rows = sessions().filter((s) => s.date >= from && s.date <= to && s.auto !== "long" && s.auto !== "race" && !s.cleared)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.created || 0) - (b.created || 0))
    .map((s) => ({ key: s.id, id: s.id, date: s.date, type: s.type, km: s.km, mins: s.mins, pace: s.pace, intervals: s.intervals, done: !!done[s.id] }));
  return { from, mode: r.mode, km: r.km, pace: r.pace, longDay: r.longDay, race: r.race, rows };
}
// What the page shows as typed (pace -1 = not readable).
function readWp() {
  const el = $("trWeekPlan"); if (!el || !wp) return wp;
  const pace = (t) => (t ? toSecs(t) || -1 : undefined), num = (x) => (x === "" ? undefined : x);
  const rows = wp.rows.map((r) => {
    const li = el.querySelector(`[data-key="${CSS.escape(r.key)}"]`), f = (k) => li?.querySelector(`[data-f=${k}]`)?.value.trim() ?? "";
    return li ? { ...r, type: f("type"), km: num(f("km")), mins: num(f("mins")), pace: pace(f("pace")) } : r;
  });
  const v = (id) => $(id)?.value.trim() ?? "";
  wp = { ...wp, rows, touched: true, mode: el.querySelector("[data-tr=wp-mode][aria-pressed=true]")?.dataset.v || wp.mode,
    ...(wp.race ? {} : { km: num(v("wp-km")), pace: pace(v("wp-pace")), longDay: Number(v("wp-day")) }) };
  return wp;
}
const dayName = (d) => H.day(d).split(",")[0];
const WEEKPLAN = {
  "wp-add"(b) {
    readWp();
    const key = newId("n");
    wp.rows.push({ key, date: b.dataset.date, type: lastUsed(sessions().filter((s) => !s.auto), "type") || "" });
    refreshTraining(true);
    $("trWeekPlan").querySelector(`[data-key="${key}"] select`)?.focus();
  },
  "wp-remove"(b) {
    readWp();
    const r = wp.rows.find((x) => x.key === b.dataset.key);
    wp.rows = r.id ? wp.rows.map((x) => (x === r ? { ...x, remove: !x.remove } : x)) : wp.rows.filter((x) => x !== r); // a new row just goes
    refreshTraining(true);
  },
  "wp-mode"(b) { readWp(); wp.mode = b.dataset.v; refreshTraining(true); },
  "wp-week"(b) { readWp(); wpDrafts[wp.from] = wp; weekFrom = addDays(wp.from, 7 * Number(b.dataset.step)); wp = null; refreshTraining(true); },
  "wp-copy"() {
    readWp();
    const prev = addDays(wp.from, -7), had = (d, t) => wp.rows.some((r) => r.date === d && r.type === t && !r.remove);
    const src = sessions().filter((s) => s.date >= prev && s.date < wp.from && s.auto !== "long" && s.auto !== "race" && !s.cleared && !had(addDays(s.date, 7), s.type));
    if (!src.length) { toast("Nothing to copy from last week."); return; }
    wp.rows.push(...src.map((s) => ({ key: newId("n"), date: addDays(s.date, 7), type: s.type, km: s.km, mins: s.mins, pace: s.pace, intervals: s.intervals })));
    refreshTraining(true);
    toast(`Copied ${src.length} session${src.length > 1 ? "s" : ""} from last week. Check them, then save.`);
  },
};
async function saveWeekPlan() {
  const w = readWp(), msg = $("trWpMsg"), p0 = plan(), t = now();
  let p = p0;
  if (!w.race) {
    if (w.pace === -1) { msg.textContent = "Long run: write the pace like 11:30."; return; }
    const { weeks, error } = checkWeeks([{ from: w.from, mode: w.mode, km: w.km, pace: w.pace, longDay: w.longDay }]);
    if (error) { msg.textContent = error.replace(/^Week of [\d-]+: /, "Long run: "); return; }
    const r = weeks[0];
    p = withRow(p0, w.from, { mode: r.mode, km: r.km, pace: r.pace, longDay: r.longDay === setupOf(p0).longDay ? undefined : r.longDay });
  } else p = withRow(p0, w.from, { mode: w.mode });
  let list = sessions();
  const gone = [];
  for (const r of w.rows) {
    if (r.done) continue;
    if (r.remove) { gone.push(r); continue; }
    if (!r.type) { if (r.km || r.mins || r.pace) { msg.textContent = `${dayName(r.date)}: pick the kind of training.`; return; } continue; }
    if (r.pace === -1) { msg.textContent = `${dayName(r.date)}: write the pace like 11:30.`; return; }
    const was = r.id ? list.find((x) => x.id === r.id) : null;
    const raw = { ...(was || { id: newId("s"), plan: T.current, date: r.date, intensity: typeOf(r.type, custom()).intensity || "easy", intervals: r.intervals, created: t }), type: r.type, km: r.km, mins: r.mins, pace: r.pace, updated: t };
    const { session, error } = checkSession(raw);
    if (error) { msg.textContent = `${dayName(r.date)}: ${error}`; return; }
    const same = was && was.type === session.type && was.km === session.km && was.mins === session.mins && was.pace === session.pace;
    if (same) continue;
    const s = was ? handEdited(clean(session), t) : clean(session);
    list = was ? list.map((x) => (x.id === was.id ? s : x)) : [...list, s];
  }
  if (gone.length) {
    const names = gone.map((r) => `${dayName(r.date)}: ${typeOf(r.type, custom()).name}`);
    if (!(await confirmDelete({ title: `Remove ${gone.length} session${gone.length > 1 ? "s" : ""} from the plan?`, body: `<ul>${names.map((n) => `<li>${esc(n)}</li>`).join("")}</ul><p>Workouts you already saved stay in your history.</p>` }))) return;
    const ids = new Set(gone.map((r) => r.id));
    // A suggested day that's removed stays as a rest day, so the app doesn't put a session there again.
    list = list.flatMap((x) => (!ids.has(x.id) ? [x] : x.auto === "day" ? [{ id: x.id, plan: x.plan, type: "rest", date: x.date, cleared: true, optional: true, created: x.created || t, updated: t }] : []));
  }
  delete $("trWeekPlan").dataset.dirty;
  delete wpDrafts[w.from]; wp = null;
  weekFrom = w.from;
  await savePlan(p, list, "Week saved.");
  location.hash = "#train";
}

// What the session form holds, as typed (pace -1 = not readable). Also keeps the form when the page redraws.
function readEditor() {
  const v = (k) => $(`tr-${k}`)?.value.trim() || "", paceText = v("pace"), pace = paceText ? toSecs(paceText) || -1 : null;
  const iv = { run: v("ivrun"), walk: v("ivwalk"), reps: v("ivreps") };
  return { type: v("type"), date: v("date"), time: v("time"), km: v("km"), mins: v("mins"), pace, zone: v("zone"), intervals: iv.run || iv.walk || iv.reps ? iv : undefined,
    intensity: v("intensity"), note: v("note"), optional: $("tr-optional")?.checked || undefined,
    rep: [...$("train").querySelectorAll("[data-rep]:checked")].map((x) => Number(x.dataset.rep)), until: v("until") };
}

// A new plan: the race and how the weeks are shaped. Its long runs are typed next, on #train/weeks.
function newPlan({ event, race, km, days, longDay }) {
  const id = newId("pl"), t = now(), name = `${event || "Running"} plan`;
  const goal = clean({ event: event || undefined, km: km || HALF_KM, date: race || undefined });
  starting = false; weekFrom = null;
  savePrefs({ plans: [...(T.plans || []).map((p) => (p.id === T.current ? { ...p, status: "archived" } : p)), { id, name, goal, start: today(), setup: { days, longDay }, weeks: [], status: "active", created: t, updated: t }], current: id },
    "Plan made. Now type your long runs, week by week.");
  location.hash = "#train/weeks";
}
// The plan with one week's row changed (km / pace undefined = cleared).
function withRow(p, from, patch) {
  const rows = weekRows(p, today()), r = { ...(rows.find((x) => x.from === from) || { from, mode: "smart" }), ...patch };
  for (const k of Object.keys(r)) if (r[k] === undefined) delete r[k];
  delete r.race;
  return { ...p, weeks: [...(p.weeks || []).filter((w) => w.from !== from), r].sort((x, y) => x.from.localeCompare(y.from)), updated: now() };
}
// A session changed by hand: a smart day becomes the person's own; a long run moved within its week moves the
// table's day, and one moved to another week stops being that week's long run.
function changedByHand(old, next) {
  if (old.auto !== "long") return { p: plan(), s: handEdited(next, now()) };
  if (weekStart(next.date) !== weekStart(old.date)) { const { auto, ...own } = next; return { p: withRow(plan(), weekStart(old.date), { km: undefined, pace: undefined }), s: own }; }
  return { p: withRow(plan(), weekStart(old.date), { km: next.km, pace: next.pace, longDay: weekday(next.date) }), s: next };
}

const SUBMIT = {
  trStartForm() {
    const event = $("tr-event").value.trim(), race = $("tr-race").value, km = Number($("tr-km").value);
    if (race && race <= today()) { $("trStartMsg").textContent = "The race day should be after today."; return; }
    if (!(km >= 1 && km <= 100)) { $("trStartMsg").textContent = "Distance is 1 to 100 km."; return; }
    newPlan({ event, race, km, days: Number($("tr-days").value), longDay: Number($("tr-longday").value) });
  },
  trMove() {
    const d = $("tr-moveto").value; if (!d) return; moving = false;
    const old = sessions().find((x) => x.id === route()[2]), { p, s } = changedByHand(old, { ...old, date: d, updated: now() });
    savePlan(p, sessions().map((x) => (x.id === old.id ? s : x)), `Moved to ${H.day(d)}.`);
  },
  trEditor() {
    const [, page, id] = route(), was = page === "edit" ? T.sessions.find((x) => x.id === id) : {};
    const typed = readEditor(), { rep, until, ...fields } = typed;
    if (fields.pace === -1) { $("trEdMsg").textContent = "Write the pace like 11:30."; return; }
    const raw = { ...was, ...fields, id: was.id || newId("s"), plan: T.current, created: was.created || now(), updated: now() };
    const { session, error } = checkSession(raw);
    if (error) { $("trEdMsg").textContent = error; return; }
    if (page === "edit") { const { p, s } = changedByHand(was, clean(session)); savePlan(p, sessions().map((x) => (x.id === id ? s : x)), "Session changed.").then(() => { location.hash = `#train/s/${id}`; }); return; }
    const dates = rep.length ? repeatDates(session.date, rep, until) : [session.date];
    const made = dates.map((d, i) => clean({ ...session, id: `${session.id}${i ? `-${i}` : ""}`, date: d }));
    weekFrom = weekStart(session.date); sel = session.date; adding = null;
    setSessions([...sessions(), ...made], made.length > 1 ? `${made.length} sessions added.` : `Added for ${H.day(session.date)}.`).then(() => { location.hash = "#train"; });
  },
  trWorkout() { submitWorkout(); },
  trWeekPlan() { saveWeekPlan(); },
  trWeeksForm() {
    const el = $("train"), msg = $("trWeeksMsg"), p = plan(), rows = weekRows(p, today());
    const typed = rows.map((r) => {
      const li = el.querySelector(`[data-wk="${r.from}"]`), f = (k) => li?.querySelector(`[data-f=${k}]`);
      if (!li || li.classList.contains("is-past")) return r;
      const mode = li.querySelector("[data-tr=wk-mode][aria-pressed=true]")?.dataset.v || r.mode;
      if (!f("km")) return { ...r, mode };
      const paceText = f("pace").value.trim(), pace = paceText ? toSecs(paceText) : null;
      return { from: r.from, mode, km: f("km").value.trim().replace(",", "."), pace: paceText && !pace ? -1 : pace, longDay: Number(f("day").value) };
    });
    const bad = typed.find((r) => r.pace === -1);
    if (bad) { msg.textContent = `Week of ${H.day(bad.from)}: write the pace like 11:30.`; return; }
    const { weeks, error } = checkWeeks(typed);
    if (error) { msg.textContent = error; return; }
    const setup = { days: Number($("tw-days").value), longDay: Number($("tw-longday").value) };
    const keep = (p.weeks || []).filter((w) => !rows.some((r) => r.from === w.from)); // weeks outside the race window now
    delete el.querySelector("form").dataset.dirty;
    savePlan({ ...p, setup, weeks: [...keep, ...weeks.map((w) => (w.longDay === setup.longDay ? (({ longDay, ...x }) => x)(w) : w))], updated: now() }, sessions(), "Long runs saved. Intelligent weeks are filled in.");
  },
  trType() {
    const { type, error } = checkType({ ...typeDraft, name: $("tt-name").value, kind: $("tt-kind").value, intensity: $("tt-intensity").value, zone: $("tt-zone").value, about: $("tt-about").value }, custom());
    if (error) { $("ttMsg").textContent = error; return; }
    const old = custom().find((x) => x.id === typeDraft.id), t = clean({ ...old, ...type, id: old?.id || newId("t"), created: old?.created || now(), updated: now() });
    typeDraft = null;
    savePrefs({ types: old ? custom().map((x) => (x === old ? t : x)) : [...custom(), t] }, old ? `${t.name} saved.` : `${t.name} added. Pick it when you add a session.`);
  },
  trPlanForm() {
    const p = plan(), v = (k) => $(`tp-${k}`).value.trim(), km = Number(v("km"));
    if (!(km >= 1 && km <= 100)) { $("tpMsg").textContent = "Distance is 1 to 100 km."; return; }
    if (v("cutoff") && !toSecs(v("cutoff"))) { $("tpMsg").textContent = "Write the cut-off like 3:30:00."; return; }
    const goal = clean({ event: v("event"), date: v("date"), km, cutoff: v("cutoff") });
    savePlan({ ...p, name: v("name") || p.name, goal, updated: now() }, sessions(), "Plan saved.");
  },
};

// The calendar pop-up closes on a tap outside it or Escape, without redrawing the page (so typing stays).
function closeCal() {
  if (!calOpen) return;
  calOpen = false; $("trCal")?.remove();
  $("train").querySelector("[data-tr=cal]")?.setAttribute("aria-expanded", "false");
}
function wire() {
  const el = $("train");
  document.addEventListener("click", (ev) => { if (calOpen && !ev.target.closest("#trCal, [data-tr=cal]")) closeCal(); });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && calOpen) { closeCal(); el.querySelector("[data-tr=cal]")?.focus(); } });
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-tr]");
    if (!b || !T || !me()) return;
    ev.preventDefault();
    (ACTIONS[b.dataset.tr] || WEEKPLAN[b.dataset.tr])?.(b);
  });
  el.addEventListener("submit", (ev) => { ev.preventDefault(); if (T && me()) SUBMIT[ev.target.id]?.(); });
  el.addEventListener("input", (ev) => {
    const f = ev.target.closest("form"); if (f) f.dataset.dirty = "1";
    if (draft && /^tw-(km|secs|pace)$/.test(ev.target.id)) recheck();
  });
  el.addEventListener("change", (ev) => {
    if (!draft || !$("trPick")) return;
    if (ev.target.name === "tw-session") { draft.chose = true; recheck(); }
    if (ev.target.id === "tw-kind" || ev.target.id === "tw-date") repick();
  });
}
