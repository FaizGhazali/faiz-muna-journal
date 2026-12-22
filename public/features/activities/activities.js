// Activities, ideas inbox, daily habits and the "Your Next Move" card.
// Data lives in Firestore next to the journal entries (same login, same offline cache):
//   activities/{auto id}       one per skill, task, place, dish or habit, owned by "p1" or "p2"
//   habitDays/{person}_{date}  { owner, date, done: [habit ids], skipped: [habit ids] }, one per person per day
//   moves/{auto id}            { owner, item, type, act: done|later|another, date, hour }, what was done or passed over,
//                              so suggestions learn each person's patterns (see learn() in suggest.js)
import { spot } from "../../core/spots.js";
import {
  collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, arrayUnion, arrayRemove, query, where,
} from "../../core/fs.js";
import {
  TYPES, ALL_DAYS, DAY_NAMES, guessType, isScheduled, habitState, habitWeek, describe, firstOpenStep, scoreOf, pickNext, learn,
} from "../../logic/suggest.js";
import { journalView, DASH, DASH_LINE } from "../../core/journal.js";
import { confirmDelete } from "../../core/confirm.js";
import { canEdit, viewOnly, selfId } from "../../core/owner.js";
import { viewOf, growTab, GROW_TABS } from "../../logic/grow.js";
import { journalOfView } from "../../logic/nav.js";
import { dearlyTab } from "../../logic/diary.js";
import { handOff } from "../../core/returnto.js";
import { ico } from "../../core/icons.js";
import { trailArt } from "../grow/growart.js";
import { $, esc, iso, parse, dayNum, addDays, today, lastUsed } from "../../core/util.js";
import { rm } from "../../logic/ledger.js";
import { DUMP_KINDS, pageName } from "../../logic/braindump.js";
import { canWidget } from "../../shell/widget.js";
import { toast } from "../../core/toast.js";
import { roomForHabit, HABITS_MAX } from "../../logic/habits.js";
import { initHabits, refreshHabits } from "./habitsui.js";

const fmt = (s) => parse(s).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const safeUrl = (u) => /^https?:\/\//i.test(u || "") ? u : "";
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
};
const TABS = { inbox: "Ideas", active: "Active", paused: "Paused", done: "Done" };

let db, people, commit, exercisedToday, onChange, bills, plans, entries, diary, retention, actsCol, daysCol, movesCol, nextCol;
let acts = [], dayDocs = [], moves = [], movesReady = false, nextReady = false, unsubs = [];
let reads = { acts: "pending", days: "pending" }; // for Today (decision 02): pending, ready or failed
let me = null, tab = "inbox", typeFilter = "", editing = null, draft = null, menuFor = null; // menuFor: the row whose ⋯ menu is open
let moveMsg = "", undoFn = null, undoId = null, addTypeTouched = false, lastDay = today(), moveMenu = false; // moveMenu: the next move's ⋯ menu is open

export function initActivities(opts) {
  ({ db, people, commit, exercisedToday, onChange, bills, plans, entries, diary, retention } = opts);
  actsCol = collection(db, "activities");
  daysCol = collection(db, "habitDays");
  movesCol = collection(db, "moves");
  nextCol = collection(db, "nextMove");
  wire();
  initHabits({ data: habitData, tick: tickHabit, add: addHabit, graduate: graduateHabit, again: trackAgain, edit: editHabit, entries, diary,
    retention, retry: () => { stopActivities(); startActivities(); }, otherName: () => people().find((p) => p.id !== selfId())?.name || "" });
  // Open where you left off is decided once per sign-in by app.js (resumePage() below, logic/today.js openingFor), so a
  // page restored before anyone signs in isn't mistaken for a link they opened (decision 02).
  window.addEventListener("hashchange", showView);
  // A new day: habits start fresh and the suggestion is chosen again.
  const tick = () => { if (today() !== lastDay) { lastDay = today(); refresh(); } };
  setInterval(tick, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
}

export function startActivities() {
  const failed = (k) => () => { reads[k] = "failed"; onChange?.(); };
  unsubs.push(onSnapshot(actsCol, (snap) => { acts = snap.docs.map((d) => ({ id: d.id, ...d.data() })); reads.acts = "ready"; refresh(); }, failed("acts")));
  unsubs.push(onSnapshot(daysCol, (snap) => { dayDocs = snap.docs.map((d) => d.data()); reads.days = "ready"; refresh(); }, failed("days")));
  // Only the last 180 days are used for learning, so older history isn't downloaded.
  unsubs.push(onSnapshot(query(movesCol, where("date", ">=", addDays(today(), -180))), (snap) => { moves = snap.docs.map((d) => d.data()); movesReady = true; renderMove(); refreshHabits(); onChange?.(); }));
  // What the widget shows (see publishMoves). Read so phones keep the same pick and don't rewrite an unchanged one.
  unsubs.push(onSnapshot(nextCol, (snap) => { published = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()])); nextReady = true; renderMove(); }));
}
// The journal calls this when entries change, so "already exercised today" stays current.
export function refreshMove() { if (people().length && me) { renderMove(); renderResume(); renderLead(); } }
// Signed out or another person signing in: "For" starts again from whoever signs in (journal-me), not the last one shown.
export function resetPerson() { me = null; }
export function stopActivities() { unsubs.forEach((u) => u()); unsubs = []; movesReady = nextReady = false; published = {}; sent = {}; reads = { acts: "pending", days: "pending" }; acts = []; dayDocs = []; }

// Called once the people are known, and again on every data change.
export function refresh() {
  const ps = people();
  if (!ps.length) return;
  if (editing && $("editor")) readEditor(); // keep unsaved typing when new data arrives
  if (!ps.some((p) => p.id === me)) me = ps.some((p) => p.id === store.get("journal-me")) ? store.get("journal-me") : ps[0].id;
  $("me").innerHTML = ps.map((p) => `<input type="radio" name="me" id="me-${p.id}" value="${p.id}"${p.id === me ? " checked" : ""}><label for="me-${p.id}">${esc(p.name)}</label>`).join("");
  $("meRo").hidden = !ro(); // looking at the other person's journal: theirs to change, not yours
  $("meBox")?.classList.toggle("solo", ps.length < 2); // only one of you so far: nothing to switch between
  $("addForm").hidden = ro();
  if (!addTypeTouched && !$("addTitle").value.trim()) setAddType(lastType()); // an empty Add box starts on the last type
  showView();
  renderMove();
  renderHabits();
  renderResume();
  renderLead();
  renderList();
  refreshHabits();
  onChange?.();
}

// For the Calendar (through app.js): dated tasks, both people's (tasks are visible to both, editable by their owner).
// Only tasks with a due date; no ideas without one, habits, archived items or bills (worked out, never activities).
export const datedTasks = (from, to) => acts.filter((a) => a.type === "task" && a.status !== "archived" && a.due && a.due >= from && a.due <= to)
  .map((a) => ({ id: a.id, owner: a.owner, title: a.title, due: a.due, status: a.status }));
// Open the exact activity in Pursuits: "For" switches to its owner (view only if it's the other person's), the list
// opens on its tab, and the row is scrolled to and outlined. False when it's gone.
export function focusActivity(id) {
  const a = acts.find((x) => x.id === id);
  if (!a) return false;
  if (a.owner !== me && people().some((p) => p.id === a.owner)) { me = a.owner; store.set("journal-me", me); }
  tab = bucket(a); typeFilter = ""; editing = draft = null;
  if (location.hash !== "#activities") location.hash = "#activities";
  refresh();
  // The list may be drawn again as the page switches (live data, the For switch): mark the row once it has settled.
  let tries = 0;
  const mark = () => {
    const row = document.querySelector(`#list .act[data-aid="${CSS.escape(id)}"]`);
    if (!row || row.dataset.focused !== "1") { if (row) row.dataset.focused = "1"; if (tries++ < 6) { setTimeout(mark, 120); return; } }
    if (!row) return;
    row.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    row.classList.add("is-focus"); row.setAttribute("tabindex", "-1"); row.focus({ preventScroll: true });
    setTimeout(() => row.classList.remove("is-focus"), 2400);
  };
  setTimeout(mark, 60);
  return true;
}
// For Today (decision 02, through app.js): one person's own scheduled tasks, Next Move's suggestion for their goals and
// habits, and today's habit count. Read only: pickNext is pure, and nothing here remembers a pick, writes a skip or
// publishes to the widget (currentMove() would), so Today never moves Grow's next move.
export function todayActivities(p) {
  const state = Object.values(reads).includes("failed") ? "failed" : Object.values(reads).includes("pending") ? "pending" : "ready";
  if (!p || state !== "ready") return { state, tasks: [], goal: null, habits: null };
  const t = today(), own = mine(p);
  const tasks = own.filter((a) => a.type === "task" && a.status === "active" && a.due && !(a.snoozed && a.snoozed >= t)).map((a) => ({ id: a.id, title: a.title, due: a.due }));
  const goal = pickNext(own.filter((a) => !(a.type === "task" && a.due)), { ...ctxNow(p), skip: new Set(skipList(p)) });
  const due = own.filter((a) => a.type === "habit" && a.status === "active" && isScheduled(a, t)), lg = logs(p);
  const habits = { due: due.filter((a) => habitState(a, lg, t) !== "skipped").length, done: due.filter((a) => habitState(a, lg, t) === "done").length };
  return { state, tasks, goal, habits };
}
// The person picked with "For" at the top (the mood card and page follow it too).
export const currentPerson = () => me;
// True while "For" is the other person: their next move, habits and list show, but only they can change them.
const ro = () => !canEdit(me);

// One person's habits and their ticks by day, for the Calendar's Identity stamps (logic/identity.js scores them).
export const identityLog = (pid) => ({ habits: acts.filter((a) => a.owner === pid && a.type === "habit"), logs: logs(pid) });

// Habits and Next Moves per day for one person, for the mood page: { date: { habitsDone, habitsDue, habits, move } }.
// "habits" = at least half of that day's due habits were ticked.
export function habitFacts(pid) {
  const out = {}, hs = acts.filter((a) => a.owner === pid && a.type === "habit" && a.status !== "inbox");
  for (const d of dayDocs) {
    if (d.owner !== pid) continue;
    const done = (d.done || []).length;
    const due = Math.max(done, hs.filter((h) => (!h.created || h.created <= d.date) && isScheduled(h, d.date) && !(d.skipped || []).includes(h.id)).length);
    out[d.date] = { habitsDone: done, habitsDue: due, habits: due > 0 && done / due >= 0.5 };
  }
  for (const m of moves) if (m.owner === pid && m.act === "done" && m.type !== "habit") (out[m.date] ||= {}).move = true;
  return out;
}

const RESUME = /^#(grow|health|baseline|activities|habits|train(?:\/(?:history|stats|types|plan|s\/[\w.-]+|w\/[\w.-]+))?|crochet(?:\/[\w-]+)?|mastery(?:\/[\w-]+)?|mood(?:\/(?:week|year))?|mealsets|meals\/(?:insights|pregnancy)|fitness\/[\w-]+|diary(?:\/(?:write|ai|memories(?:\/(?:calendar|photos))?|(?:edit|read)\/[\w-]+))?|stocky(?:\/(?:add|prices|plan|receipts|(?:item|receipt)\/[\w-]+))?|ledger(?:\/spend\/[\w-]+|\/analytics)?|calendar)$/;
const SPOT_OF = { meals: "meals", mealsets: "meals", diary: "diary", stocky: "stocky", ledger: "ledger" };
const CHAPTER_NAME = { meals: "Meals", grow: "Grow", dearly: "Dearly", stocky: "Stocky", ledger: "Ledger" };
// The chapter accent per journal (journalOfView in logic/nav.js says which journal a page is in; Grow's pages are "grow").
const CHAPTER_OF = { meals: "meals", weight: "grow", diary: "dearly", stocky: "stocky", ledger: "ledger" };
const VIEWS = ["today", "grow", "home", "baseline", "meals", "mealsets", "soon", "guide", "diary", "stocky", "ledger", "activities", "hbview", "crochet", "mastery", "train", "fitness", "mood", "calendar"];
// The last page on this phone, if it may be reopened ("" when none). The journal itself is kept by the wheel ("journal-type").
export const resumePage = () => { const last = store.get("journal-page", ""); return RESUME.test(last) ? last : ""; };
function showView() {
  const h = location.hash;
  if (!$("app").hidden) store.set("journal-page", RESUME.test(h) ? h : ""); // not while loading: an empty start isn't a page someone left
  // An empty address shows the journal picked on the wheel or its link (journalView in journal.js); hashes in viewOf (logic/grow.js).
  const view = viewOf(h, journalView());
  VIEWS.forEach((v) => { $(v).hidden = v !== view; });
  // Each journal has its own dashboard (DASH in journal.js): Grow's Health shows the whole person cards; Meals and Ledger
  // get the person cards with just their own part, under their own cards; a Ledger page (#ledger/…) keeps to itself.
  const dash = DASH[view] || {}, subpage = view === "ledger" && h.includes("/");
  const journal = (!subpage && dash.people) || "", slot = journal && document.querySelector(`.jslot[data-slot="${journal}"]`), people = $("people");
  if (slot && people.parentNode !== slot) slot.append(people);
  people.hidden = !journal;
  if (people.dataset.journal !== journal) { people.dataset.journal = journal; dispatchEvent(new Event("journalchange")); }
  $("jline").textContent = dash.line || DASH_LINE;
  // Each journal's own picture beside the title (core/spots.js); Grow's sits in its own header below.
  const sp = SPOT_OF[view] || "", js = $("jspot");
  if (js.dataset.spot !== sp) { js.dataset.spot = sp; js.innerHTML = spot(sp); js.hidden = !sp; }
  if (view === "hbview") refreshHabits();
  // Dearly's three tabs (not on the writing, reading and settings pages); the mood card and check-in belong to Journal.
  const dt = dearlyTab(view, h);
  $("dyTabs").hidden = !dt;
  $("dyTabs").querySelectorAll("a").forEach((a) => (a.dataset.dtab === dt ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  $("moodCard").hidden = $("dyCheck").hidden = dt !== "journal";
  // Grow's pages share one header (sprout, Grow, the For switch) and the Today · Health · Habits · Pursuits row.
  const gt = growTab(view), box = $("meBox");
  $("growHead").hidden = !gt;
  if (gt && !$("growSpot").childElementCount) $("growSpot").innerHTML = spot("weight");
  $("app").classList.toggle("in-grow", !!gt);
  // The chapter's decorative accent (--chapter in styles.css); shared views (Calendar, guides) have none.
  const chapter = CHAPTER_OF[journalOfView(view)];
  if (chapter) $("app").dataset.chapter = chapter; else delete $("app").dataset.chapter;
  $("jchap").textContent = CHAPTER_NAME[chapter] || ""; $("jchap").hidden = !chapter;
  if (!$("growNav").childElementCount) $("growNav").innerHTML = GROW_TABS.map((t) => `<a href="${t.href}" data-tab="${t.id}">${t.label}</a>`).join("");
  $("growNav").querySelectorAll("a").forEach((a) => (a.dataset.tab === gt ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  const boxHome = gt ? $("growWho") : $("navRow"); // the For switch's own line under the primary links (Grow: its header)
  if (box.parentNode !== boxHome) boxHome.append(box);
  box.hidden = ["today", "fitness", "guide", "stocky", "crochet", "mastery", "train", "calendar"].includes(view); // Today is always your own // the calendar is shared: no For // the fitness page has its own person switch; groceries are shared; crochet and the running plan are always your own
  dispatchEvent(new Event("viewchange")); // the page is on screen: a journal with its own tabs (Meals) paints them
  // The primary row's current link is shell/nav.js's (navOf in logic/nav.js), worked out from the same address.
}

// ---------- data ----------
const mine = (p = me) => acts.filter((a) => a.owner === p);
// Debt bills due within 3 days (billTasks() in moneyplan.js, from Ledger through app.js) join the Next Move
// candidates as one-time tasks. They're never saved as activities, so the list stays clean; "Paid" ticks the
// bill in Ledger and it's gone for both. Shown to whoever ticked it last, or to both when nobody has yet.
const billItems = (p) => (bills?.due() ?? []).filter((r) => !r.who || r.who === p).map((r) => ({
  id: `bill:${r.c.id}_${r.month}`, owner: p, type: "task", status: "active", title: `Pay ${r.c.name}`,
  due: r.due, minutes: 5, created: r.due, note: `${rm(r.amountSen)} for ${r.c.name}. Paid ticks it off in Ledger's bills.`, bill: r,
}));
// Grow (decided 15 Dec 2026): a session on today's running plan and a crochet design in progress join the candidates too,
// worked out from Running and Crochet (hooks from app.js), never saved as activities. They're private to the signed-in
// person (their own plan and progress), so they're never offered while "For" shows the other person. Neither has a
// Done here: a run is done by its saved workout, a crochet step by ticking it in the tutorial.
// Running and Crochet say null until their data has loaded; until then a pick isn't settled (see currentMove).
const plansReady = (p) => p !== selfId() || (plans?.run?.() !== null && plans?.craft?.() !== null);
const planItems = (p) => {
  if (!p || p !== selfId()) return [];
  const runs = (plans?.run?.() ?? []).map((r) => ({ id: `run:${r.id}`, owner: p, type: "run", status: "active", title: r.title,
    note: r.detail ? `${r.detail}.` : "", minutes: r.mins || null, created: today(), session: r.id, plan: true }));
  const craft = (plans?.craft?.() ?? []).map((c) => ({ id: `craft:${c.id}`, owner: p, type: "craft", status: "active", title: c.name,
    note: `${c.version} · next: ${c.next}.`, lastDone: c.updated ? iso(new Date(c.updated)) : today(), created: today(), design: c, plan: true }));
  return [...runs, ...craft];
};
const moveList = (p = me) => [...mine(p), ...billItems(p), ...planItems(p)];
const BILL_TAG = { label: "Bill", color: "--s8" };
const PLAN_TAGS = { run: { label: "Running", color: "--s1" }, craft: { label: "Crochet", color: "--s3" } };
const tagOf = (a) => (a.bill ? BILL_TAG : PLAN_TAGS[a.type] || TYPES[a.type]);
const BIG_ICON = { skill: "bulb", task: "check", explore: "road", cook: "cook", habit: "repeat" };
const DONE_LABEL = { skill: "Did it", habit: "Done", explore: "Been there", cook: "Cooked it", task: "Done" };
// "Paid" on a bill row in the list: ticks it in Ledger, and it leaves the list and the card.
async function payFromList(id) {
  const a = billItems(me).find((x) => x.id === id); if (!a || ro()) return;
  const { c, month } = a.bill;
  await bills.pay(c.id, month, `${c.name} ticked as paid.`);
  logMove(a, "done");
}
const logs = (p = me) => Object.fromEntries(dayDocs.filter((d) => d.owner === p).map((d) => [d.date, d]));
const strip = ({ id, ...rest }) => rest;
const update = (id, patch, ok) => commit(() => updateDoc(doc(actsCol, id), { ...patch, updated: Date.now() }), ok);
const replace = (id, body) => commit(() => setDoc(doc(actsCol, id), { ...body, updated: Date.now() }));
// Note what was done or passed over. Returns a function that takes the note back (for Undo).
function logMove(a, act) {
  if (ro()) return async () => {};
  const ref = doc(movesCol), now = new Date();
  commit(() => setDoc(ref, { owner: me, item: a.id, type: a.bill ? "bill" : a.type, act, date: iso(now), hour: now.getHours(), at: now.getTime() }));
  return () => commit(() => deleteDoc(ref));
}
function markHabit(id, state, date = today(), ok) {
  if (ro()) return Promise.resolve();
  const ref = doc(daysCol, `${me}_${date}`);
  const body = { owner: me, date, done: state === "done" ? arrayUnion(id) : arrayRemove(id), skipped: state === "skipped" ? arrayUnion(id) : arrayRemove(id), updated: Date.now() };
  return commit(() => setDoc(ref, body, { merge: true }), ok);
}
// Done on an item, from the Next Move card or a row in the Active list (ok = the toast, for the list).
// A skill stays active ("worked on it" ticks its next step) unless finish is set. Returns the line to show and an undo.
async function markDone(a, { finish = false, ok } = {}) {
  const before = strip(a), worked = a.type === "skill" && !finish;
  const msg = a.bill ? `${a.bill.c.name} is paid for this month.` : worked ? `Good work on "${a.title}".` : finish ? `"${a.title}" is finished.` : `"${a.title}" is done.`;
  let undo;
  if (a.type === "habit") { await markHabit(a.id, "done", today(), ok && msg); undo = () => markHabit(a.id, null); }
  else if (a.bill) {
    const { c, month } = a.bill;
    await bills.pay(c.id, month, `${c.name} ticked as paid.`);
    undo = () => bills.undo(c.id, month);
  } else {
    const patch = worked ? { lastDone: today() } : { status: "done", doneOn: today(), lastDone: today() };
    const step = worked && firstOpenStep(a);
    if (step) patch.steps = a.steps.map((s) => s === step ? { ...s, done: true } : s);
    await update(a.id, patch, ok && msg);
    undo = () => replace(a.id, before);
  }
  const unlog = logMove(a, "done");
  // Done from the list on what the card is showing: the card moves on, as if Done was pressed there.
  if (store.get(`journal-current-${me}`, null)?.id === a.id) clearCurrent();
  return { msg, undo: async () => { await unlog(); await undo(); } };
}

// ---------- Your Next Move ----------
const ctxNow = (p = me) => ({
  today: today(), hour: new Date().getHours(), logs: logs(p), recent: store.get(`journal-recent-${p}`, []),
  profile: learn(moves.filter((m) => m.owner === p), today()), exercised: !!exercisedToday?.(p),
});
const skipKey = (p = me) => `journal-skip-${p}`;
const skipList = (p = me) => { const s = store.get(skipKey(p), null); return s && s.date === today() ? s.ids : []; };
const setSkip = (ids, p = me) => store.set(skipKey(p), { date: today(), ids });

// Keep showing the same suggestion until it's acted on, so it doesn't jump around while data syncs.
// The pick published to nextMove is kept too, so phones agree: for the person picked with "For" this phone's own
// pick comes first (they're using it), for the other person the published one does (their phone may have moved on).
function currentMove(p = me) {
  const ctx = ctxNow(p), all = moveList(p), local = store.get(`journal-current-${p}`, null), shared = published[p];
  const settled = movesReady && plansReady(p); // a pick is kept only once everything it's chosen from has loaded
  const mineToday = local && local.date === ctx.today; // id null = acted on here today (Done / Not now / Suggest another)
  const keeps = [mineToday && local.id, !(p === me && mineToday) && shared && shared.date === ctx.today && shared.item];
  if (p !== me) keeps.reverse();
  // A bill due soon steps in front of whatever was picked earlier today (until it's paid or put off with Not now).
  const kept = keeps.find((id) => id && all.some((x) => x.id === id && x.bill));
  const bill = !kept && pickNext(billItems(p), { ...ctx, all, skip: new Set(skipList(p)) });
  if (bill) { if (settled) remember(bill.a.id, p); return bill; }
  for (const id of keeps) {
    const a = id && all.find((x) => x.id === id), s = a && scoreOf(a, { ...ctx, recent: [], all });
    if (s) return { a, ...s };
  }
  let pick = pickNext(all, { ...ctx, skip: new Set(skipList(p)) });
  if (!pick && skipList(p).length) { setSkip([], p); pick = pickNext(all, ctx); } // everything was passed over: new round
  if (pick && settled) remember(pick.a.id, p); // only settle on a pick once the history (and the plan) has loaded
  return pick;
}
function remember(id, p = me) {
  store.set(`journal-current-${p}`, { date: today(), id });
  store.set(`journal-recent-${p}`, [id, ...store.get(`journal-recent-${p}`, []).filter((x) => x !== id)].slice(0, 5));
}
const clearCurrent = () => store.set(`journal-current-${me}`, { date: today(), id: null });

// ---------- Home-screen widget feed ----------
// nextMove/{person} holds each person's current pick, so the Android widget (android/) shows what the app shows
// without copying the suggestion rules. Each phone publishes only the signed-in person's (firestore.rules lets
// nobody write the other's), so a widget refreshes when its owner opens the app. Written only when it differs from what Firestore already has (and not twice while a write is on its way).
let published = {}, sent = {}; // nextMove docs as last read, and the last body this page wrote, per person
const sameAs = (body, d) => !!d && Object.keys(body).every((k) => (d[k] ?? null) === body[k]);
function publishMoves() {
  if (!movesReady || !nextReady) return;
  for (const { id: p } of people()) {
    if (!canEdit(p)) continue;
    const m = currentMove(p), ideas = mine(p).some((a) => a.status === "inbox");
    const body = m
      ? { person: p, item: m.a.id, title: m.a.title, type: m.a.type, why: m.why || "", date: today() }
      : { person: p, item: null, title: null, type: null, why: ideas ? "Look through your ideas" : "Nothing planned. Go somewhere new.", date: today() };
    const key = JSON.stringify(body);
    if (sent[p] === key || sameAs(body, published[p])) { sent[p] = key; continue; }
    sent[p] = key;
    setDoc(doc(nextCol, p), { ...body, updated: Date.now() }).catch(() => { sent[p] = ""; }); // best effort: the widget keeps the last one
  }
}

// Android only: a quiet way back to the home-screen widget (also after it was removed).
const widgetLink = () => (!ro() && canWidget() ? `<p class="meta"><button type="button" class="link" data-widget>Put this on your home screen</button></p>` : "");

// One illustrated card (Grow's Today): a run gets the trail, a crochet design its own drawing, the rest a big line icon.
function heroArt(a) {
  const art = !a ? `<span class="g-bigicon">${ico("sprout")}</span>`
    : a.type === "run" ? `<span class="g-art g-trail">${trailArt()}</span>`
    : a.type === "craft" ? `<span class="g-art g-craft">${a.design.art}</span>`
    : `<span class="g-bigicon">${ico(a.bill ? "receipt" : BIG_ICON[a.type] || "sparkle")}</span>`;
  return `<span class="g-artbox" aria-hidden="true">${art}</span>`; // clipped to the card, so the ⋯ menu isn't
}
// The card's ⋯ menu: Not now and Suggest another (extras stay out of the way, one main action shows).
function moveMenuHtml(n, a) {
  const item = (mv, icon, label, hint) => `<button type="button" role="menuitem" data-mv="${mv}">${ico(icon)}<span><b>${label}</b><small>${hint}</small></span></button>`;
  return `<span class="act-more g-more">
    <button type="button" class="mini g-dots" data-mv="menu" aria-haspopup="menu" aria-expanded="${moveMenu}" aria-label="Next move options">⋯</button>
    ${moveMenu ? `<div class="act-menu g-menu" role="menu" aria-label="Next move options">${item("later", "clock", "Not now", "Put it aside for today.")}${n > 1 ? item("another", "repeat", "Suggest another", "Show something different.") : ""}${a?.type === "craft" ? item("rest", "moon", "Rest this design", "Stop suggesting it until you pick it up again.") : ""}</div>` : ""}
  </span>`;
}
function renderMove() {
  publishMoves();
  const m = currentMove(), el = $("next");
  const eyebrow = ro() ? `${esc(people().find((p) => p.id === me)?.name || "Their")}'s next move` : "Your next move";
  const msg = ro() ? viewOnly(me, "next move") : moveMsg ? `<p class="msg" role="status">${esc(moveMsg)}${undoFn ? ` <button type="button" class="link" data-mv="undo">Undo</button>` : ""}</p>` : `<p class="msg" role="status"></p>`;
  if (!m) {
    el.dataset.kind = "alt"; moveMenu = false;
    const ideas = mine().filter((a) => a.status === "inbox").length;
    el.innerHTML = `${heroArt(null)}<p class="eyebrow g-kicker">${ico("sparkle")} ${eyebrow}</p>
      ${ro() ? `<h2>Nothing picked right now</h2>${ideas ? `<div class="actions"><a class="btn" href="#activities" data-mv="ideas">See ideas</a></div>` : ""}`
        : ideas
        ? `<h2>Look through your ideas</h2><p class="detail">You have ${ideas} idea${ideas > 1 ? "s" : ""} waiting. Start the one that feels right.</p>
           <div class="actions"><a class="btn primary" href="#activities" data-mv="ideas">See ideas</a></div>`
        : `<h2>You're all caught up</h2><p class="detail">Nothing planned. Take a short walk, or add something you'd like to do.</p>
           <div class="actions"><a class="btn primary" href="#activities" data-mv="add">Add something</a></div>`}
      ${msg}${widgetLink()}`;
    return;
  }
  const { a, why } = m, t = tagOf(a), { detail, minutes } = describe(a), url = safeUrl(a.url);
  el.dataset.kind = a.type === "run" ? "run" : a.type === "craft" ? "craft" : "alt";
  const others = moveList().filter((x) => x.id !== a.id && scoreOf(x, { ...ctxNow(), all: moveList() })).length + 1;
  const main = a.type === "run" ? `<a class="btn primary" href="#train/s/${encodeURIComponent(a.session)}" data-mv="go-run">Log workout ${ico("next")}</a>`
    : a.type === "craft" ? `<a class="btn primary" href="#crochet/${encodeURIComponent(a.design.id)}">Continue ${ico("next")}</a>`
    : `<button type="button" class="primary" data-mv="done">${a.bill ? "Paid" : DONE_LABEL[a.type]}</button>`;
  el.innerHTML = `${heroArt(a)}<p class="eyebrow g-kicker">${ico("sparkle")} ${eyebrow}</p>
    <span class="tag" style="--c:var(${t.color})">${t.label}</span>
    <h2>${esc(a.title)}</h2>
    <p class="detail">${esc(detail)}${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Recipe</a>` : ""}</p>
    ${a.type === "craft" ? `<div class="g-prog" role="img" aria-label="${a.design.pct}% made"><span style="width:${a.design.pct}%"></span></div>` : ""}
    <p class="meta">${[minutes ? `About ${minutes} min` : "", why].filter(Boolean).map(esc).join(" · ")}</p>
    ${ro() ? "" : `<div class="actions">${main}${moveMenuHtml(others, a)}</div>`}
    ${msg}${widgetLink()}`;
}
function closeMoveMenu(focus) {
  if (!moveMenu) return;
  moveMenu = false;
  $("next").querySelector(".g-menu")?.remove();
  const b = $("next").querySelector('[data-mv="menu"]');
  b?.setAttribute("aria-expanded", "false");
  if (focus) b?.focus();
}

async function moveAction(act) {
  if (ro()) return;
  const m = currentMove();
  if (act === "undo") { const f = undoFn; undoFn = null; moveMsg = ""; if (f) await f(); if (undoId) remember(undoId); refresh(); return; }
  if (!m) return;
  const { a } = m, before = strip(a);
  moveMenu = false;
  if (act === "done" && a.plan) return; // a run or a crochet step is done where it's recorded, never from here
  if (act === "rest") { if (a.type === "craft") { moveMsg = ""; undoFn = null; clearCurrent(); plans?.rest?.(a.design.id, true); } return; } // crochet says so, with Undo
  moveMsg = ""; undoFn = null; undoId = a.id;
  if (act === "done") {
    const r = await markDone(a);
    undoFn = r.undo; moveMsg = r.msg;
    clearCurrent();
  }
  if (act === "later") {
    // Put aside for today (Grow, decided 15 Dec 2026; it used to be three days). A saved activity is snoozed through
    // today, so every phone agrees; habits, bills and plan items just step aside on this phone.
    const todayOnly = a.type === "habit" || !!a.bill || !!a.plan;
    if (todayOnly) setSkip([...skipList(), a.id]);
    else await update(a.id, { snoozed: today() });
    const unlog = logMove(a, "later");
    undoFn = todayOnly ? () => { setSkip(skipList().filter((x) => x !== a.id)); return unlog(); } : async () => { await unlog(); await replace(a.id, before); };
    moveMsg = "Okay, not now.";
    clearCurrent();
  }
  if (act === "another") {
    logMove(a, "another");
    const skip = [...skipList(), a.id];
    clearCurrent();
    if (pickNext(moveList(), { ...ctxNow(), skip: new Set(skip) })) setSkip(skip);
    else {
      // Went through everything: start a fresh round, just not with the one on screen.
      setSkip([]);
      const again = pickNext(moveList(), { ...ctxNow(), skip: new Set([a.id]) });
      if (again) remember(again.a.id);
      moveMsg = again ? "That's everything. Starting from the top." : "This is the only thing on your list right now.";
    }
  }
  refresh();
}

// ---------- Daily habits ----------
// Today's habits on Grow's Today: one tap ticks or unticks, Skip / Unskip beside each, the full tracker one tap away.
function renderHabits() {
  const d = today(), L = logs();
  const all = mine().filter((a) => a.type === "habit" && a.status === "active");
  const hs = all.filter((a) => isScheduled(a, d));
  const live = hs.filter((h) => habitState(h, L, d) !== "skipped");
  const done = live.filter((h) => habitState(h, L, d) === "done").length;
  const row = (h) => {
    const s = habitState(h, L, d), skip = s === "skipped";
    return `<li class="g-hrow${s ? ` is-${s}` : ""}">
      <label class="g-tick"><input type="checkbox" data-habit="${esc(h.id)}"${s === "done" ? " checked" : ""}${skip || ro() ? " disabled" : ""}>
        <span class="g-circle" aria-hidden="true">${ico("check")}</span><span class="g-htitle">${esc(h.title)}${skip ? " <small>skipped today</small>" : ""}</span></label>
      ${ro() || s === "done" ? "" : `<button type="button" class="link g-skip" data-hskip="${esc(h.id)}" aria-label="${skip ? "Unskip" : "Skip"} ${esc(h.title)} today">${skip ? "Unskip" : "Skip"}</button>`}
    </li>`;
  };
  $("habits").innerHTML = `<div class="hhead"><h2 class="g-h">Daily habits</h2>${live.length ? `<span class="count">${done} of ${live.length} done</span>` : ""}</div>
    ${live.length ? `<div class="g-bar" aria-hidden="true">${live.map((_, i) => `<i${i < done ? ' class="y"' : ""}></i>`).join("")}</div>` : ""}
    ${hs.length ? `<ul class="g-checks">${hs.map(row).join("")}</ul>${ro() ? viewOnly(me, "habits") : ""}`
      : all.length ? `<p class="note">Nothing scheduled today.</p>`
      : ro() ? `<p class="note">No habits yet.</p>` : `<p class="note">No habits yet. Start with one small thing, like "Drink 2.5L water".</p>`}
    <p class="g-foot"><a href="#habits">${all.length ? "View habit tracker" : ro() ? "See habits" : "Add a habit"} →</a>${live.length && done === live.length ? `<span>All done today</span>` : ""}</p>`;
}

// ---------- Grow: one pursuit to pick up again, and the Pursuits page's lead ----------
// A crochet design in progress (the signed-in person's own) or an active skill with a next step. On Today it's a compact
// row, never the same thing as the next move; on Pursuits it leads as a card. Nothing in progress = nothing shown.
function pursuit(skipId) {
  const craft = me === selfId() ? (plans?.craft?.() ?? []).find((c) => `craft:${c.id}` !== skipId) : null;
  if (craft) return { kind: "craft", c: craft };
  const skill = mine().filter((a) => a.type === "skill" && a.status === "active" && a.id !== skipId && firstOpenStep(a))
    .sort((x, y) => (y.lastDone || y.started || "").localeCompare(x.lastDone || x.started || ""))[0];
  return skill ? { kind: "skill", a: skill } : null;
}
function renderResume() {
  const el = $("growResume"); if (!el) return;
  const p = pursuit(currentMove()?.a.id);
  el.hidden = !p;
  if (!p) { el.innerHTML = ""; return; }
  const [href, icon, title, sub] = p.kind === "craft"
    ? [`#crochet/${encodeURIComponent(p.c.id)}`, "yarn", p.c.name, `Crochet · ${p.c.next}`]
    : ["#activities", "bulb", p.a.title, `Next step: ${firstOpenStep(p.a).text}`];
  el.innerHTML = `<div class="hhead"><h2 class="g-h">Pick up where you left off</h2><span class="g-links">${p.kind === "craft" ? `<button type="button" class="link" data-rest="${esc(p.c.id)}">Rest it</button>` : ""}<a class="link" href="#activities">Pursuits</a></span></div>
    <a class="g-row" href="${href}"><span class="g-chip${p.kind === "craft" ? " sage" : " butter"}" aria-hidden="true">${ico(icon)}</span>
      <span class="g-grow"><b>${esc(title)}</b><small>${esc(sub)}</small></span>${ico("next")}</a>`;
}
function renderLead() {
  const el = $("pursuitLead"); if (!el) return;
  const p = pursuit(null);
  if (!p) { el.innerHTML = ""; return; }
  if (p.kind === "craft") {
    const c = p.c;
    el.innerHTML = `<section class="panel next g-lead" data-kind="craft" aria-label="In progress"><span class="g-artbox" aria-hidden="true"><span class="g-art g-craft">${c.art}</span></span>
      <p class="eyebrow g-kicker">${ico("yarn")} Crochet in progress</p><h2>${esc(c.name)}</h2><p class="detail">${esc(c.version)} · next: ${esc(c.next)}</p>
      <div class="g-prog" role="img" aria-label="${c.pct}% made"><span style="width:${c.pct}%"></span></div>
      <div class="actions"><a class="btn primary" href="#crochet/${encodeURIComponent(c.id)}">Continue ${ico("next")}</a><button type="button" class="mini" data-rest="${esc(c.id)}">Rest it for now</button></div></section>`;
    return;
  }
  const a = p.a, n = a.steps.length, k = a.steps.filter((x) => x.done).length;
  el.innerHTML = `<section class="panel next g-lead" data-kind="alt" aria-label="In progress"><span class="g-artbox" aria-hidden="true"><span class="g-bigicon">${ico("bulb")}</span></span>
    <p class="eyebrow g-kicker">${ico("star")} Skill in progress</p><h2>${esc(a.title)}</h2><p class="detail">Next step: ${esc(firstOpenStep(a).text)}</p>
    <div class="g-prog" role="img" aria-label="${k} of ${n} steps"><span style="width:${Math.round((k / n) * 100)}%"></span></div>
    ${canEdit(a.owner) ? `<div class="actions"><button type="button" class="primary" data-act="done" data-id="${esc(a.id)}">Worked on it · ${k}/${n}</button></div>` : ""}</section>`;
}

// ---------- Activities page ----------
function bucket(a) { return a.status === "archived" ? "done" : a.status; }

function renderList() {
  const all = [...mine(), ...billItems(me)], counts = {};
  all.forEach((a) => { const b = bucket(a); counts[b] = (counts[b] || 0) + 1; });
  $("tabs").innerHTML = Object.entries(TABS).map(([k, v]) => `<button type="button" class="chip" data-tab="${k}" aria-pressed="${k === tab}">${v}${counts[k] ? ` <span>${counts[k]}</span>` : ""}</button>`).join("");
  $("typeFilter").value = typeFilter;
  let rows = all.filter((a) => bucket(a) === tab && (!typeFilter || a.type === typeFilter));
  const order = { habit: 0, task: 1, skill: 2, explore: 3, cook: 4 };
  rows.sort((a, b) => tab === "done" ? (b.updated || 0) - (a.updated || 0) : !!b.bill - !!a.bill || order[a.type] - order[b.type] || (b.updated || 0) - (a.updated || 0));
  const empty = {
    inbox: "No ideas waiting. New things you add land here first, so nothing becomes a commitment until you start it.",
    active: "Nothing active. Start something from Ideas.", paused: "Nothing paused.", done: "Nothing finished yet.",
  }[tab];
  $("list").innerHTML = (ro() ? viewOnly(me, "activities") : "") + (rows.length ? rows.map((a) => a.id === editing ? editorHtml() : rowHtml(a)).join("") : `<p class="note">${typeFilter ? "Nothing of this type here." : empty}</p>`);
}

function metaOf(a) {
  const out = [], d = today();
  if (a.type === "task" && a.due && a.status === "active") {
    const left = dayNum(a.due) - dayNum(d);
    out.push(left < 0 ? `<span class="late">Was due ${esc(fmt(a.due))}</span>` : `Due ${esc(fmt(a.due))}`);
  }
  if (a.type === "skill") {
    const n = (a.steps || []).length, k = (a.steps || []).filter((s) => s.done).length;
    if (n) out.push(`${k} of ${n} steps`);
    if (a.lastDone) out.push(`Last worked on ${esc(fmt(a.lastDone))}`);
  }
  if (a.type === "habit") {
    const days = a.days?.length && a.days.length < 7 ? a.days.map((x) => DAY_NAMES[x]).join(", ") : "Every day";
    out.push(esc(days));
    if (a.status === "active") {
      const w = habitWeek(a, logs(), d), s = habitState(a, logs(), d);
      if (w.due) out.push(`Last 7 days: ${w.done} of ${w.due}`);
      if (s) out.push(s === "done" ? "Done today" : "Skipped today");
    }
  }
  if (a.dump && DUMP_KINDS[a.dump]) { // jotted down with ✎ (shell/braindump.js), and where it came up
    const k = DUMP_KINDS[a.dump], where = pageName(a.from);
    out.push(`✎ ${k.icon} ${k.label}${where ? ` · from ${esc(where)}` : ""}`);
  }
  if (a.location) out.push(esc(a.location));
  if (a.minutes && a.type !== "habit" && !a.bill) out.push(`About ${a.minutes} min`);
  if (a.favourite) out.push("★ Favourite");
  if (a.status === "done" && a.doneOn) out.push(a.type === "habit" ? `Part of you since ${esc(fmt(a.doneOn))}` : `${{ explore: "Visited", cook: "Tried" }[a.type] || "Done"} ${esc(fmt(a.doneOn))}`);
  if (a.type === "habit" && a.status !== "inbox") out.push(`<a href="#habits">Month view →</a>`);
  if (a.status === "archived") out.push("Archived");
  if (a.snoozed && a.snoozed >= d && a.status === "active") out.push(`Resting until ${esc(fmt(addDays(a.snoozed, 1)))}`);
  return out.join(" · ");
}

// Finish it right here on the Active list, without going back to the Next Move card.
// A habit is ticked for today (or skipped); a skill can be worked on today or finished for good.
// The first one is the row's main button; the rest go behind ⋯ (moreHtml).
function doneBtns(a, b) {
  if (a.type === "habit") {
    if (!isScheduled(a, today())) return [b("graduate", "Part of me now")];
    const s = habitState(a, logs(), today());
    const main = s === "done" ? [b("undone", "Untick today")] : s === "skipped" ? [b("unskip", "Unskip")] : [b("done", "Done today", "go"), b("skip", "Skip today")];
    return [...main, b("graduate", "Part of me now")];
  }
  if (a.type === "skill") return [b("done", "Worked on it", "go"), b("finish", "Finished")];
  return [b("done", DONE_LABEL[a.type], "go")];
}

// One button on show per row (decided 7 Dec 2026: a row of five pills was too cluttered);
// with three or more, everything after the first sits in a small ⋯ menu that opens in place.
function moreHtml(btns, id) {
  if (btns.length < 3) return btns.join("");
  const open = menuFor === id;
  return `${btns[0]}<span class="act-more">
    <button type="button" class="mini" data-act="more" data-id="${esc(id)}" aria-expanded="${open}" aria-label="More options">⋯</button>
    ${open ? `<div class="act-menu" role="menu">${btns.slice(1).join("")}</div>` : ""}
  </span>`;
}

function closeMenu() {
  menuFor = null;
  document.querySelectorAll("#list .act-menu").forEach((m) => m.remove());
  document.querySelectorAll('#list [data-act="more"]').forEach((x) => x.setAttribute("aria-expanded", "false"));
}

function rowHtml(a) {
  const t = tagOf(a), id = esc(a.id), b = (act, label, cls = "") => `<button type="button" class="mini ${cls}" data-act="${act}" data-id="${id}">${label}</button>`;
  let list = []; // the other person's: nothing to press
  if (!canEdit(a.owner)) list = [];
  else if (a.bill) list = [b("bill-paid", "Paid", "go")]; // a due bill: only paying it makes sense here
  else if (a.status === "inbox") list = [b("start", "Start", "go"), b("edit", "Edit"), b("archive", "Archive")];
  else if (a.status === "active") list = [...doneBtns(a, b), b("edit", "Edit"), b("pause", "Pause")];
  else if (a.status === "paused") list = [b("resume", "Resume", "go"), b("edit", "Edit")];
  else list = [b(a.status === "archived" ? "restore-idea" : "resume", a.status === "archived" ? "Back to ideas" : a.type === "habit" ? "Track again" : "Do again"), b("del", "Delete")];
  const btns = moreHtml(list, a.id), url = safeUrl(a.url), meta = metaOf(a);
  return `<div class="act" data-aid="${id}">
    <div class="act-main">
      <span class="tag" style="--c:var(${t.color})">${t.label}</span>
      <div class="act-title">${esc(a.title)}${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Recipe</a>` : ""}</div>
      ${meta ? `<div class="act-meta">${meta}</div>` : ""}
      ${a.note ? `<p class="act-note">${esc(a.note)}</p>` : ""}
    </div>
    <div class="btns">${btns}</div>
  </div>`;
}

function typeOptions(sel) { return Object.entries(TYPES).map(([k, v]) => `<option value="${k}"${k === sel ? " selected" : ""}>${v.label}</option>`).join(""); }

function editorHtml() {
  const a = draft, f = (id, label, input) => `<label for="ed-${id}">${label}${input}</label>`;
  const typeFields = {
    task: f("due", "Due date <small>optional</small>", `<input type="date" id="ed-due" value="${esc(a.due || "")}">`),
    skill: `<div class="lbl"><span>Steps and milestones <small>optional, small and doable</small></span>
      <ul class="steps">${(a.steps || []).map((s, i) => `<li><label class="inline"><input type="checkbox" data-step="${i}"${s.done ? " checked" : ""}><span>${esc(s.text)}</span></label><button type="button" class="mini" data-act="step-del" data-i="${i}" aria-label="Remove step">✕</button></li>`).join("")}</ul>
      <div class="addrow"><input type="text" id="ed-step" placeholder="e.g. Edit two photos" maxlength="120"><button type="button" class="mini" data-act="step-add">Add step</button></div></div>`,
    explore: f("location", "Where <small>optional</small>", `<input type="text" id="ed-location" value="${esc(a.location || "")}" maxlength="120">`),
    cook: f("url", "Recipe link <small>optional</small>", `<input type="url" id="ed-url" value="${esc(a.url || "")}" placeholder="https://" inputmode="url">`)
      + `<label class="inline"><input type="checkbox" id="ed-fav"${a.favourite ? " checked" : ""}><span>Favourite</span></label>`,
    habit: `<div class="lbl"><span>Which days</span><div class="days">${ALL_DAYS.map((d) => `<label class="inline"><input type="checkbox" data-day="${d}"${(a.days?.length ? a.days : ALL_DAYS).includes(d) ? " checked" : ""}><span>${DAY_NAMES[d]}</span></label>`).join("")}</div></div>`,
  }[a.type];
  return `<form class="editor" id="editor" novalidate>
    ${f("title", "Title", `<input type="text" id="ed-title" value="${esc(a.title)}" maxlength="120" required>`)}
    <div class="two">
      ${f("type", "Type", `<select id="ed-type">${typeOptions(a.type)}</select>`)}
      ${a.type === "habit" ? "" : f("minutes", "Time needed, min", `<input type="number" id="ed-minutes" min="1" max="1440" inputmode="numeric" value="${a.minutes || ""}">`)}
    </div>
    ${typeFields}
    ${f("note", "Notes <small>what to do, anything to remember</small>", `<textarea id="ed-note" maxlength="1000">${esc(a.note || "")}</textarea>`)}
    <div class="actions">
      <button type="submit" class="primary">Save</button>
      <button type="button" data-act="ed-cancel">Cancel</button>
      <button type="button" class="push" data-act="del" data-id="${esc(a.id)}">Delete</button>
    </div>
    <p class="msg" id="edMsg" role="status"></p>
  </form>`;
}

// Copy what's typed in the editor into the draft, so switching type or adding a step keeps it.
function readEditor() {
  const v = (id) => $("ed-" + id)?.value.trim();
  draft.title = v("title") ?? draft.title;
  draft.type = v("type") || draft.type;
  draft.note = v("note") ?? draft.note;
  if ($("ed-minutes")) draft.minutes = Number(v("minutes")) || null;
  if ($("ed-due")) draft.due = v("due") || null;
  if ($("ed-location")) draft.location = v("location") || null;
  if ($("ed-url")) draft.url = v("url") || null;
  if ($("ed-fav")) draft.favourite = $("ed-fav").checked;
  const days = [...document.querySelectorAll("#editor [data-day]")];
  if (days.length) draft.days = days.filter((x) => x.checked).map((x) => Number(x.dataset.day));
  document.querySelectorAll("#editor [data-step]").forEach((x) => { draft.steps[Number(x.dataset.step)].done = x.checked; });
}

async function saveEditor() {
  if (ro()) return;
  readEditor();
  const msg = $("edMsg");
  if (!draft.title) { msg.textContent = "Give it a title."; return; }
  if (draft.url && !safeUrl(draft.url)) { msg.textContent = "The recipe link should start with http:// or https://."; return; }
  if (draft.type === "habit" && draft.days && !draft.days.length) { msg.textContent = "Pick at least one day, or pause the habit instead."; return; }
  const was = acts.find((x) => x.id === editing);
  if (draft.type === "habit" && draft.status === "active" && !(was?.type === "habit" && was.status === "active") && !roomForHabit(acts, me)) { msg.textContent = FULL; return; }
  // Keep only fields that mean something for this type, and drop empty ones.
  const keepFor = { task: ["due", "minutes"], skill: ["steps", "minutes", "lastDone"], explore: ["location", "minutes"], cook: ["url", "favourite", "minutes"], habit: ["days"] }[draft.type];
  const base = ["owner", "title", "type", "status", "note", "created", "doneOn", "lastDone", "snoozed", "dump", "from", "started"];
  const body = {};
  for (const k of [...base, ...keepFor]) {
    const val = draft[k];
    if (val == null || val === "" || val === false || (Array.isArray(val) && !val.length)) continue;
    if (k === "days" && val.length === 7) continue;
    body[k] = val;
  }
  const id = editing;
  editing = draft = null;
  await replace(id, body);
  renderList();
}

// The type a new activity starts on (great-ux: start from the last choice): the last one this person added.
const lastType = () => lastUsed(acts.filter((a) => a.owner === me).map((a) => ({ type: a.type, date: a.created, at: a.updated })), "type");
function setAddType(t) {
  const sel = $("addType"), blank = sel.querySelector('option[value=""]');
  if (!t && !blank) sel.insertAdjacentHTML("afterbegin", `<option value="" disabled>Pick one</option>`);
  sel.value = t || "";
}
async function addActivity(ev) {
  ev.preventDefault();
  if (ro()) return;
  const title = $("addTitle").value.trim(), type = $("addType").value;
  if (!title) { $("addMsg").textContent = "Type what you'd like to add first."; return; }
  if (!type) { $("addMsg").textContent = "Pick what kind it is: skill, task, explore, cooking or habit."; $("addType").focus(); return; }
  const ref = doc(actsCol);
  $("addTitle").value = ""; addTypeTouched = false; setAddType(lastType() || type);
  $("addMsg").textContent = `Saved "${title}" to Ideas. Start it when you're ready.`;
  tab = "inbox"; typeFilter = "";
  await commit(() => setDoc(ref, { owner: me, title, type, status: "inbox", created: today(), updated: Date.now() }), `Added "${title}" to Ideas.`);
}

async function listAction(act, id) {
  if (ro()) return;
  const a = acts.find((x) => x.id === id);
  if (act === "edit") { editing = id; draft = structuredClone(a); draft.steps ||= []; renderList(); $("ed-title")?.focus(); return; }
  if (act === "ed-cancel") { editing = draft = null; renderList(); return; }
  if (act === "step-add") { readEditor(); const t = $("ed-step").value.trim(); if (t) draft.steps.push({ text: t, done: false }); renderList(); $("ed-step")?.focus(); return; }
  if (act === "del") {
    if (editing) readEditor();
    if (!a) return;
    const steps = a.steps?.length || 0;
    const ok = await confirmDelete({ title: `Delete ${a.title}?`, yes: "Delete it",
      body: `<p>It goes from the list${steps ? `, with its ${steps} step${steps === 1 ? "" : "s"}` : ""}. What was already done stays in the history.</p>` });
    if (!ok) return;
    if (editing === id) editing = draft = null;
    await commit(() => deleteDoc(doc(actsCol, id))); return;
  }
  if (!a) return;
  if (act === "graduate") { await graduateHabit(a); return; }
  if ((act === "start" || act === "resume") && a.type === "habit" && !roomForHabit(acts, me)) { toast(FULL, { kind: "info" }); return; }
  const started = a.status === "inbox" ? { started: today() } : {};
  if (act === "start" || act === "resume") await update(id, { status: "active", snoozed: null, ...started });
  if (act === "pause") await update(id, { status: "paused" });
  if (act === "archive") await update(id, { status: "archived" });
  if (act === "restore-idea") await update(id, { status: "inbox" });
  if (act === "done" || act === "finish") { await markDone(a, { finish: act === "finish", ok: true }); refresh(); }
  if (act === "undone") await markHabit(id, null, today(), `"${a.title}" is unticked for today.`);
  if (act === "skip") await markHabit(id, "skipped");
  if (act === "unskip") await markHabit(id, null);
}

// ---------- Habits page hooks (habitsui.js): the same habits and ticks as the list and the checklist ----------
// At most HABITS_MAX habits going at once: once one is part of you ("Part of me now"), it no longer needs tracking.
const FULL = `You have ${HABITS_MAX} habits going, the most at once. When one feels like part of you, tap "Part of me now" on it to make room, or pause one.`;
const habitData = () => ({ self: selfId(), logsState: reads.days, pid: me, name: people().find((p) => p.id === me)?.name, readOnly: ro(), today: today(), acts: mine(), logs: logs(), moves: moves.filter((m) => m.owner === me) });
async function tickHabit(h, state, date) {
  if (ro()) return;
  const when = date === today() ? "today" : fmt(date);
  await markHabit(h.id, state, date, state === "done" ? `"${h.title}" done ${when}.` : state === "skipped" ? `"${h.title}" skipped ${when}.` : `"${h.title}" cleared for ${when}.`);
  if (state === "done" && date === today()) logMove(h, "done"); // ticking today teaches when it usually gets done
}
async function addHabit(title) {
  if (ro()) return;
  if (!roomForHabit(acts, me)) { toast(FULL, { kind: "info" }); return; }
  // From the Habits page it starts at once (it's on the wheel); from My list's Add box it still goes to Ideas first.
  await commit(() => setDoc(doc(actsCol), { owner: me, title, type: "habit", status: "active", created: today(), started: today(), updated: Date.now() }), `"${title}" is on the wheel.`);
}
async function graduateHabit(h) {
  if (ro()) return;
  const before = strip(h);
  await update(h.id, { status: "done", doneOn: today() });
  toast(`"${h.title}" is part of you now. Its ticks stay in the history.`, { action: { label: "Undo", run: () => replace(h.id, before) } });
}
async function trackAgain(h) {
  if (ro()) return;
  if (!roomForHabit(acts, me)) { toast(FULL, { kind: "info" }); return; }
  await update(h.id, { status: "active", doneOn: null }, `Tracking "${h.title}" again.`);
}
function editHabit(h) { // the editor lives in My list: open it there on this habit
  tab = h.status === "done" ? "done" : h.status; typeFilter = "habit"; editing = h.id; draft = structuredClone(h); draft.steps ||= [];
  renderList();
  location.hash = "#activities";
  setTimeout(() => $("ed-title")?.focus(), 0);
}

function wire() {
  $("next").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-mv]"); if (!b) return;
    if (b.dataset.mv === "ideas") { tab = "inbox"; typeFilter = ""; return; }
    if (b.dataset.mv === "add") { setTimeout(() => $("addTitle").focus(), 0); return; }
    if (b.dataset.mv === "go-run") { handOff("#grow"); return; } // the workout's save offers the way back to Today
    if (b.dataset.mv === "menu") { moveMenu = !moveMenu; renderMove(); if (moveMenu) $("next").querySelector(".g-menu button")?.focus(); return; }
    moveAction(b.dataset.mv);
  });
  $("habits").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-hskip]"); if (!b || ro()) return;
    const h = acts.find((x) => x.id === b.dataset.hskip); if (!h) return;
    const skipped = habitState(h, logs(), today()) === "skipped";
    markHabit(h.id, skipped ? null : "skipped", today(), skipped ? `"${h.title}" is back on today's list.` : `"${h.title}" skipped today.`);
  });
  $("pursuitLead").addEventListener("click", (ev) => { const b = ev.target.closest("button[data-act]"); if (b) listAction(b.dataset.act, b.dataset.id); });
  // Rest a crochet design from Today's "Pick up where you left off" or Pursuits' lead (Undo is on the toast).
  for (const id of ["growResume", "pursuitLead"]) $(id)?.addEventListener("click", (ev) => { const b = ev.target.closest("[data-rest]"); if (b) plans?.rest?.(b.dataset.rest, true); });
  $("habits").addEventListener("change", (ev) => {
    const box = ev.target.closest("[data-habit]"); if (!box) return;
    const h = acts.find((x) => x.id === box.dataset.habit);
    markHabit(box.dataset.habit, box.checked ? "done" : null);
    if (h && box.checked) logMove(h, "done"); // ticking a habit teaches when it usually gets done
  });
  $("me").addEventListener("change", (ev) => { me = ev.target.value; store.set("journal-me", me); editing = draft = null; moveMsg = ""; undoFn = null; refresh(); });
  $("addTitle").addEventListener("input", () => { if (!addTypeTouched) setAddType(guessType($("addTitle").value, lastType())); });
  $("addType").addEventListener("change", () => { addTypeTouched = true; });
  $("addForm").addEventListener("submit", addActivity);
  $("tabs").addEventListener("click", (ev) => { const b = ev.target.closest("[data-tab]"); if (!b) return; tab = b.dataset.tab; editing = draft = null; renderList(); });
  $("typeFilter").addEventListener("change", () => { typeFilter = $("typeFilter").value; renderList(); });
  $("list").addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-act]"); if (!b) return;
    if (b.dataset.act === "step-del") { readEditor(); draft.steps.splice(Number(b.dataset.i), 1); renderList(); return; }
    if (b.dataset.act === "bill-paid") { b.disabled = true; payFromList(b.dataset.id).finally(() => { b.disabled = false; }); return; }
    if (b.dataset.act === "more") { menuFor = menuFor === b.dataset.id ? null : b.dataset.id; renderList(); return; }
    closeMenu();
    listAction(b.dataset.act, b.dataset.id || editing);
  });
  // A tap anywhere else, or Escape, shuts the ⋯ menu without redrawing the list.
  document.addEventListener("click", (ev) => { if (menuFor && !ev.target.closest(".act-more")) closeMenu(); if (moveMenu && !ev.target.closest(".g-more")) closeMoveMenu(false); });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && menuFor) closeMenu(); if (ev.key === "Escape" && moveMenu) closeMoveMenu(true); });
  $("list").addEventListener("change", (ev) => { if (ev.target.id === "ed-type") { readEditor(); renderList(); } });
  $("list").addEventListener("submit", (ev) => { ev.preventDefault(); saveEditor(); });
  $("list").addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.id === "ed-step") { ev.preventDefault(); listAction("step-add"); } });
}
