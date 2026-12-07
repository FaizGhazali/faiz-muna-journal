// Running plan, a section of Activities (#train). Always the signed-in person's own plan, like Crochet.
// - The plan, its sessions and the family's own training types follow the person to any phone:
//   prefs/{person}.training → { plans, current, types, sessions, dismissed, updated } (shell/prefs.js).
// - Workouts are the one record of what was done: workouts/{id} (shapes in logic/training.js). A COROS run gets
//   the id {person}_{date}_{km×100}_{secs}, so saving the same pictures twice updates one workout instead of
//   adding another. A workout ticks off a session by naming it (`session`), so deleting the workout un-ticks it.
// - Everything else (week totals, missed sessions, milestones, the fitness score) is worked out when drawing.
// Pages: #train (this week), #train/s/<id>, #train/new, #train/edit/<id>, #train/w/<id>, #train/log,
// #train/import, #train/history, #train/stats, #train/types, #train/plan.
import { collection, doc, setDoc, deleteDoc, onSnapshot } from "../../core/fs.js";
import {
  typeOf, checkType, checkSession, repeatDates, weekStart, moveSession, halfPlan, findDuplicate, mergeReads, checkRead, fromRead,
  matchSession, advise, applyChanges, withEntryRuns, workoutKey, KINDS,
} from "../../logic/training.js";
import { parseCoros } from "../../logic/coros.js";
import { toSecs } from "../../logic/fitness.js";
import { runPlan, runRecord } from "../../logic/docs.js";
import { readCoros } from "../weight/coros.js"; // the same on-device reader as the weight entry form
import { available, connected, upload } from "../../shell/onedrive.js";
import { ownPrefs } from "../../shell/prefs.js";
import { confirmDelete } from "../../core/confirm.js";
import { selfId } from "../../core/owner.js";
import { toast } from "../../core/toast.js";
import { $, today, addDays } from "../../core/util.js";
import * as H from "./trainhtml.js";
import { statsHtml } from "./trainstats.js";

let db, commit, people = () => [], entries = () => [], onChange = () => {};
const prefs = ownPrefs("training");
let T = null;             // the person's training prefs (null until loaded)
let all = [], unsub = null; // every workout (both people: the read-only pages use them too)
let weekFrom = null, moving = false, typeDraft = null, starting = false;
let draft = null;         // the workout in the log / review form: { w, flags, match, dup, pics, back, title, editId }
let reading = null;       // { i, n, p } while pictures are being read
let pendingSession = null;

const route = () => /^#train(?:\/(\w+)(?:\/([\w.-]+))?)?$/.exec(location.hash);
const me = () => selfId();
const now = () => Date.now();
const mineAll = () => withEntryRuns(all, entries(), me());           // workouts plus runs from the weight form
const mine = () => all.filter((w) => w.person === me());               // workouts saved here only
const plan = () => T?.plans?.find((p) => p.id === T.current) || null;
const sessions = () => (T?.sessions || []).filter((s) => s.plan === T.current);
const custom = () => T?.types || [];
const newId = (p) => `${p}-${now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
// Firestore refuses undefined; empty boxes are simply left out.
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "" && !(typeof v === "number" && Number.isNaN(v))));

export const workoutList = () => all;

export function initTraining(o) {
  ({ db, commit, people, entries, onChange = () => {} } = o);
  prefs.changed(() => {
    const got = prefs.get();
    if (got === undefined) return;
    T = { plans: [], types: [], sessions: [], dismissed: [], ...(got || {}) };
    refreshTraining();
  });
  const file = document.createElement("input");
  Object.assign(file, { type: "file", accept: "image/*", multiple: true, hidden: true, id: "trFile" });
  file.addEventListener("change", () => { const fs = [...file.files]; file.value = ""; if (fs.length) readPictures(fs); });
  document.body.append(file);
  addEventListener("hashchange", () => { if (route()) { moving = false; if (!route()[1]?.match(/^(log|import)$/)) draft = null; scrollTo(0, 0); refreshTraining(true); } });
  wire();
}
export function startTraining() {
  unsub = onSnapshot(collection(db, "workouts"), (snap) => {
    all = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((w) => /^\d{4}-\d{2}-\d{2}$/.test(w.date || ""));
    refreshTraining(); onChange();
  }, () => {});
}
export function stopTraining() { unsub?.(); unsub = null; all = []; }

// Draws the page that's open. A form someone is typing in isn't redrawn by live updates (`force` = a page change).
export function refreshTraining(force = false) {
  const r = route(), el = $("train");
  if (!r || !el || !me()) return;
  if (!force && el.querySelector("[data-dirty]")) return;
  el.innerHTML = H.NAV(["history", "stats", "types", "plan"].includes(r[1]) ? r[1] : r[1] ? null : "") + pageHtml(r[1], r[2]);
}

function pageHtml(page, id) {
  if (!T) return `<section class="panel"><p class="note">Loading your plan…</p></section>`;
  const t = today(), ss = sessions(), ws = mineAll();
  if (reading) return H.workoutFormHtml({ reading });
  if ((page === "log" || page === "import") && draft) return H.workoutFormHtml(draft);
  if (page === "s") { const s = ss.find((x) => x.id === id) || (T.sessions || []).find((x) => x.id === id); return s ? H.sessionHtml({ s, custom: custom(), workouts: ws, today: t, moving }) : gone(); }
  if (page === "edit") { const s = (T.sessions || []).find((x) => x.id === id); return s ? H.editorHtml(s, custom(), false) : gone(); }
  if (page === "new") return H.editorHtml({ type: "runwalk", date: t, intensity: "easy" }, custom(), true);
  if (page === "w") { const w = mine().find((x) => x.id === id); return w ? H.workoutHtml(w, (T.sessions || []).find((s) => s.id === w.session), custom()) : gone(); }
  if (page === "history") return H.historyHtml(ws);
  if (page === "stats") return statsHtml({ workouts: ws, sessions: ss, custom: custom(), plan: plan(), today: t });
  if (page === "types") return H.typesHtml(custom(), typeDraft);
  if (page === "plan") return starting ? H.startHtml(T, t) : H.planHtml(T, plan());
  if (!plan() || starting) return H.startHtml(T, t);
  weekFrom ||= weekStart(t);
  const advice = advise({ sessions: ss, workouts: ws, today: t, custom: custom(), dismissed: T.dismissed || [] });
  return H.raceHtml(plan(), ws, t) + H.adviceHtml(advice, ss, custom()) + H.weekHtml({ from: weekFrom, sessions: ss, workouts: ws, custom: custom(), today: t });
}
const gone = () => `<section class="panel"><p class="note">That's no longer here.</p><a class="btn" href="#train">← This week</a></section>`;

// ---------- saving ----------
function savePrefs(patch, ok) {
  if (!T || !me()) return Promise.resolve();
  T = { ...T, ...patch, updated: now() };
  refreshTraining(true);
  return prefs.save(T, ok);
}
const setSessions = (list, ok) => savePrefs({ sessions: [...(T.sessions || []).filter((s) => s.plan !== T.current), ...list] }, ok);

async function saveWorkout(w, { id, ok, pics = [] } = {}) {
  const key = workoutKey(w), wid = id || (key ? `${me()}_${key}` : newId(me()));
  const was = all.find((x) => x.id === wid);
  const body = clean({ ...w, id: undefined, person: me(), key, created: was?.created || w.created || now(), updated: now() });
  await commit(() => setDoc(doc(db, "workouts", wid), body), ok);
  if (pics.length && available() && connected()) keepPictures(wid, body, pics);
  return wid;
}
// The pictures go to OneDrive after the workout is saved (the same Runs folders as the weight form), and the
// workout keeps links. A failed upload only says so: the numbers are already safe.
async function keepPictures(id, w, files) {
  const who = people().find((p) => p.id === me())?.name || "";
  toast("Keeping the pictures in OneDrive…");
  try {
    const links = [];
    for (const file of files) {
      const plan = runPlan({ date: w.date, person: who, run: w, file }), item = await upload(file, plan.path);
      if (!links.length) await upload(new Blob([JSON.stringify(runRecord({ date: w.date, person: who, personId: me(), run: w, picture: item.name }), null, 2)], { type: "application/json" }), `${plan.folder}/${item.name.replace(/\.[^.]+$/, "")}.json`);
      links.push({ id: item.id, name: item.name, path: item.path, folder: plan.folder, type: plan.type, size: item.size, url: item.url, at: now() });
    }
    const [pic, ...more] = links;
    await commit(() => setDoc(doc(db, "workouts", id), clean({ pic, pics: more.length ? more : undefined, updated: now() }), { merge: true }), "Pictures kept in OneDrive.");
  } catch (e) { toast(e.connect ? "Saved. OneDrive needs you to connect again, so the pictures weren't kept." : `Saved, but the pictures didn't upload. ${e.message || ""}`, { kind: "error" }); }
}

// ---------- the log / review form ----------
function sessionOptions(w) {
  const m = matchSession(w, sessions(), mine(), custom());
  const name = (s) => typeOf(s.type, custom()).name;
  return { ...m, options: m.options.map((s) => ({ id: s.id, date: s.date, name: name(s) })) };
}
function openForm({ w, flags = {}, pics = [], title, editId }) {
  const match = sessionOptions(w);
  if (pendingSession && !match.options.some((o) => o.id === pendingSession)) {
    const s = sessions().find((x) => x.id === pendingSession);
    if (s) match.options.unshift({ id: s.id, date: s.date, name: typeOf(s.type, custom()).name });
  }
  const dup = editId ? null : findDuplicate({ ...w, person: me(), key: workoutKey(w) }, mine());
  // The same run again: what was added by hand last time (feel, notes, session, pictures) is kept.
  if (dup) for (const k of ["fatigue", "pain", "note", "session", "pic", "pics", "created"]) if (w[k] == null && dup[k] != null) w[k] = dup[k];
  if (dup?.session && !match.options.some((o) => o.id === dup.session)) { const s = (T.sessions || []).find((x) => x.id === dup.session); if (s) match.options.unshift({ id: s.id, date: s.date, name: typeOf(s.type, custom()).name }); }
  w.session = editId || dup?.session ? w.session : pendingSession || match.pick || "";
  draft = { w, flags, match, dup, pics, editId: editId || dup?.id, title, back: pendingSession ? `#train/s/${pendingSession}` : "#train" };
  pendingSession = null;
}
function startLog(sessionId) {
  pendingSession = sessionId || null;
  const s = sessions().find((x) => x.id === sessionId), t = s && typeOf(s.type, custom());
  const kind = t ? (t.kind === "rest" ? "walk" : t.kind) : "walk";
  openForm({ w: { date: s?.date && s.date <= today() ? s.date : today(), kind, secs: t && !KINDS[kind].moves && s.mins ? s.mins * 60 : undefined, source: "typed" }, title: "Log it" });
  location.hash === "#train/log" ? refreshTraining(true) : (location.hash = "#train/log");
}
async function readPictures(files) {
  location.hash = "#train/import";
  reading = { i: 1, n: files.length, p: 0 };
  refreshTraining(true);
  const reads = [];
  try {
    for (const [i, f] of files.entries()) {
      reading = { i: i + 1, n: files.length, p: 0 }; refreshTraining(true);
      reads.push(parseCoros(await readCoros(f, (p) => { reading.p = p; const b = $("train").querySelector("progress"); if (b) b.value = p; })));
    }
  } catch (e) {
    reading = null; draft = null; location.hash = "#train";
    toast(e.message === "small" ? "That picture is too small to read. Share the run from the COROS app and try again." : "Couldn't read that picture. Try again, or log it by hand.", { kind: "error" });
    return;
  }
  reading = null;
  const { read, conflicts } = mergeReads(reads);
  if (!read.km && !read.secs && !read.hr) { draft = null; location.hash = "#train"; toast("That doesn't look like a COROS run picture. Share the run from the COROS app and try again.", { kind: "error" }); return; }
  const { workout, worked } = fromRead(read, { person: me(), date: today() }), chk = checkRead(read, today());
  const flags = { _missing: chk.missing.map((k) => ({ date: "the day", km: "distance", secs: "time", pace: "pace", hr: "heart rate" }[k])), _conflicts: conflicts, _worked: worked, _kind: "Guessed from the pace: change it if it's wrong." };
  if (!read.date) flags.date = "Not in the picture: is it today?";
  chk.doubtful.forEach((d) => { flags[d.field] = d.why; });
  openForm({ w: workout, flags, pics: files, title: "Check your run" });
  refreshTraining(true);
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
  if (w.session && all.some((x) => x.session === w.session && x.id !== draft.editId)) return "That session is already ticked off by another workout. Pick another, or None.";
  return "";
}
const v0 = (x, lo, hi) => x != null && !(x >= lo && x <= hi);

async function submitWorkout() {
  const w = readForm(), err = checkWorkout(w), msg = $("trWMsg");
  if (err) { msg.textContent = err; return; }
  const ok = draft.editId ? "Workout updated." : w.session ? "Saved, and that session is ticked off." : "Saved.";
  const { pics, editId } = draft;
  // A typed workout keeps its own id; a COROS one is keyed by its numbers, so it can't be added twice.
  const id = editId || (w.source === "coros" ? undefined : newId(me()));
  try { const wid = await saveWorkout(w, { id, ok, pics }); draft = null; location.hash = `#train/w/${wid}`; } catch (_) { /* the form stays as typed */ }
}

// ---------- taps ----------
const ACTIONS = {
  import(b) { pendingSession = b.dataset.session || null; $("trFile").click(); },
  log(b) { startLog(b.dataset.session); },
  feel(b) { draft.w.fatigue = Number(b.dataset.v); b.parentNode.querySelectorAll("[data-tr=feel]").forEach((x) => x.setAttribute("aria-pressed", x === b)); b.closest("form").dataset.dirty = "1"; },
  week(b) { const st = Number(b.dataset.step); weekFrom = st ? addDays(weekFrom, 7 * st) : weekStart(today()); refreshTraining(true); },
  move() { moving = true; refreshTraining(true); $("tr-moveto")?.focus(); },
  "move-cancel"() { moving = false; refreshTraining(true); },
  skip(b) { const s = T.sessions.find((x) => x.id === b.dataset.id); setSessions(sessions().map((x) => (x === s ? clean({ ...x, skipped: !s.skipped || undefined, updated: now() }) : x)), s.skipped ? "Back in the plan." : "Skipped. No need to make it up."); },
  async "del-session"(b) {
    const s = T.sessions.find((x) => x.id === b.dataset.id);
    if (!(await confirmDelete({ title: `Delete ${typeOf(s.type, custom()).name} on ${H.day(s.date)}?`, body: "<p>The session leaves the plan. A workout already saved for it stays in your history.</p>" }))) return;
    await setSessions(sessions().filter((x) => x.id !== s.id), "Session deleted.");
    location.hash = "#train";
  },
  "edit-workout"() { const w = mine().find((x) => x.id === route()[2]); pendingSession = null; openForm({ w: { ...w }, title: "Change this workout", editId: w.id }); draft.back = `#train/w/${w.id}`; location.hash = "#train/log"; },
  async "del-workout"() {
    const w = mine().find((x) => x.id === route()[2]);
    if (!(await confirmDelete({ title: `Delete this ${KINDS[w.kind]?.name.toLowerCase() || "workout"} on ${H.day(w.date)}?`, body: `<p>It leaves your history and totals${w.session ? ", and its planned session is no longer ticked off" : ""}.${w.pic ? " The pictures stay in OneDrive." : ""}</p>` }))) return;
    await commit(() => deleteDoc(doc(db, "workouts", w.id)), "Workout deleted.");
    location.hash = "#train/history";
  },
  "advice-yes"(b) {
    const a = advise({ sessions: sessions(), workouts: mineAll(), today: today(), custom: custom(), dismissed: T.dismissed || [] }).find((x) => x.key === b.dataset.key); if (!a) return;
    const before = sessions();
    setSessions(applyChanges(before, a.changes, now())).then(() => toast("Plan changed.", { action: { label: "Undo", run: () => setSessions(before, "Back as it was.") } }));
  },
  "advice-no"(b) { savePrefs({ dismissed: [...(T.dismissed || []), b.dataset.key].slice(-100) }, "OK, the plan stays as it is."); },
  "empty-plan"() { newPlan(false); },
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

function newPlan(template, { event, race, from } = {}) {
  const id = newId("pl"), t = now(), name = template ? `${event || "Half marathon"} plan` : "My plan";
  const goal = clean({ event: event || undefined, km: 21.1, date: race || undefined });
  const ss = template ? halfPlan({ plan: id, start: from || today(), race: race || undefined, now: t }) : [];
  starting = false; weekFrom = null;
  savePrefs({ plans: [...(T.plans || []).map((p) => (p.id === T.current ? { ...p, status: "archived" } : p)), { id, name, goal, status: "active", created: t, updated: t }], current: id, sessions: [...(T.sessions || []), ...ss] },
    template ? `Plan ready: ${ss.length} sessions. Move or change any of them.` : "Empty plan ready. Add your first session.");
  location.hash = "#train";
}

const SUBMIT = {
  trStartForm() {
    const event = $("tr-event").value.trim(), race = $("tr-race").value, from = $("tr-from").value || today();
    if (race && race <= from) { $("trStartMsg").textContent = "The race day should be after the start."; return; }
    newPlan(true, { event, race, from });
  },
  trMove() { const d = $("tr-moveto").value; if (!d) return; moving = false; setSessions(moveSession(sessions(), route()[2], d, now()), `Moved to ${H.day(d)}.`); },
  trEditor() {
    const [, page, id] = route(), v = (k) => $(`tr-${k}`).value.trim(), was = page === "edit" ? T.sessions.find((x) => x.id === id) : {};
    const pace = v("pace") ? toSecs(v("pace")) : null;
    if (v("pace") && !pace) { $("trEdMsg").textContent = "Write the pace like 11:30."; return; }
    const raw = { ...was, id: was.id || newId("s"), plan: T.current, type: v("type"), date: v("date"), time: v("time"), km: v("km"), mins: v("mins"), pace, zone: v("zone"),
      intervals: { run: v("ivrun"), walk: v("ivwalk"), reps: v("ivreps") }, intensity: v("intensity"), note: v("note"), optional: $("tr-optional").checked || undefined, created: was.created || now(), updated: now() };
    if (!raw.intervals.run && !raw.intervals.walk && !raw.intervals.reps) delete raw.intervals;
    const { session, error } = checkSession(raw);
    if (error) { $("trEdMsg").textContent = error; return; }
    if (page === "edit") { setSessions(sessions().map((x) => (x.id === id ? clean(session) : x)), "Session changed.").then(() => { location.hash = `#train/s/${id}`; }); return; }
    const days = [...$("train").querySelectorAll("[data-rep]:checked")].map((x) => Number(x.dataset.rep));
    const dates = days.length ? repeatDates(session.date, days, v("until")) : [session.date];
    const made = dates.map((d, i) => clean({ ...session, id: `${session.id}${i ? `-${i}` : ""}`, date: d }));
    weekFrom = weekStart(session.date);
    setSessions([...sessions(), ...made], made.length > 1 ? `${made.length} sessions added.` : `Added for ${H.day(session.date)}.`).then(() => { location.hash = "#train"; });
  },
  trWorkout() { submitWorkout(); },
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
    savePrefs({ plans: T.plans.map((x) => (x === p ? { ...x, name: v("name") || x.name, goal, updated: now() } : x)) }, "Plan saved.");
  },
};

function wire() {
  const el = $("train");
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-tr]");
    if (!b || !T || !me()) return;
    ev.preventDefault();
    ACTIONS[b.dataset.tr]?.(b);
  });
  el.addEventListener("submit", (ev) => { ev.preventDefault(); if (T && me()) SUBMIT[ev.target.id]?.(); });
  el.addEventListener("input", (ev) => { const f = ev.target.closest("form"); if (f) f.dataset.dirty = "1"; });
}
