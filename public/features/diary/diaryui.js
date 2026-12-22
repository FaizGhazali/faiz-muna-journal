// Dearly, the diary journal (#diary view). Pages by hash, each in its own module under diary/:
//   #diary              dashboard.js  Journal: the week strip, the picked day, how it felt, On this day, recent entries
//   #diary/memories     memories.js   Timeline (search and filters), /calendar and /photos
//   #diary/write        editor.js     new entry;  #diary/edit/<id> edit (drafts autosave on this device)
//   #diary/read/<id>    read.js       reading view with older / newer; /<photo id> opens that photo big
//   #diary/ai           settings.js   the writer model, writing style, privacy, Recently deleted
// The writer box (device or cloud AI): diary/writer.js. Shared state: diary/state.js. Photos and deletes: diary/data.js.
// Pure logic: diary.js (entries) and writestyle.js (style profile, prompt). The model: localai.js (WebLLM, in the browser).
// Data: diary/{id} (see diary.js), diaryPhotos/{id} -> { entry, person, data, w, h }, diaryStyle/{person} -> { on, since? }.
import { collection, onSnapshot } from "../../core/fs.js";
import { $ } from "../../core/util.js";
import { PAGE } from "../../logic/diary.js";
import { S, pid, ro, parseRoute } from "./state.js";
import { onHolidays } from "../../shell/holidays.js";
import { purge } from "./data.js";
import * as dashboard from "./dashboard.js";
import * as memories from "./memories.js";
import * as read from "./read.js";
import * as editor from "./editor.js";
import * as writer from "./writer.js";
import * as settings from "./settings.js";
import * as chapters from "./chapters.js";
import { initTrail, swapTo } from "./trail.js";

const PAGES = [editor, writer, settings, dashboard, memories, read, chapters]; // each may handle clicks, input and changes
const ACTIONS = Object.assign({}, ...PAGES.map((m) => m.actions || {})); // data-dy="<name>" -> handler
let unsubs = [], onChange = () => {};

// Everyone's diary entries (deleted ones included, marked). The Mood page and reflections read moods from these.
export const diaryList = () => S.list;
// For Insights: whether the entries have arrived (an empty list before then isn't "no entries").
export const diaryState = () => (S.ready ? "ready" : "pending");
export { seedDiaryDate } from "./editor.js";
export { selDay as journalDay } from "./state.js"; // the day picked on Journal: the "How do you feel?" card follows it

export function initDiary(opts) {
  Object.assign(S, { db: opts.db, commit: opts.commit, people: opts.people, me: opts.me, getToken: opts.token || (async () => null), demo: !!opts.demo });
  if (opts.onDay) S.onDay = opts.onDay;
  if (opts.lookback) S.lookback = opts.lookback;
  if (opts.retention) S.retention = opts.retention;
  onChange = opts.onChange || onChange;
  S.diaryCol = collection(opts.db, "diary");
  S.photosCol = collection(opts.db, "diaryPhotos");
  S.styleCol = collection(opts.db, "diaryStyle");
  initTrail();
  addEventListener("hashchange", () => render());
  // The other person's diary: their own day, search and month, never what was being looked at (or typed) before.
  $("me").addEventListener("change", () => {
    editor.leaveEditor();
    S.painted = ""; S.sel = null; S.shown = PAGE; S.mem = { month: "", day: null, photos: 24, tools: false }; S.filt = { q: "", month: "", tag: "", hol: "", fav: false, sort: "new" };
    render(); S.onDay();
  });
  wire();
  settings.paper();
  // Holiday files or someone's region arrived: the memories and the reading view show holiday tags.
  onHolidays(() => { if (S.route === "memories" || S.route === "read") render(true); });
}
export function startDiary() {
  unsubs.push(onSnapshot(S.diaryCol, (s) => {
    S.list = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date || ""));
    S.ready = true; S.failed = false;
    purge();
    render(true);
    onChange();
  }));
  unsubs.push(onSnapshot(S.styleCol, (s) => { S.styles = Object.fromEntries(s.docs.map((d) => [d.id, d.data()])); if (S.route === "ai") render(true); }));
}
export function stopDiary() { unsubs.forEach((u) => u()); unsubs = []; S.ready = false; }
export const refreshDiary = () => render(true);

// Draws the page the hash asks for. `data` = called because data changed (not because the page did).
export function render(data = false) {
  const view = $("diary");
  if (!view || view.hidden || !S.people().length) return;
  let r = parseRoute();
  // The other person's diary is read-only: writing, editing and their AI settings go back to the memories.
  if (ro() && ["write", "edit", "ai"].includes(r.page)) { history.replaceState(null, "", "#diary"); r = parseRoute(); }
  const key = `${r.page}/${r.id || ""}/${pid()}`;
  // The editor is drawn once per opening, so new data never wipes what is being typed.
  if (data && (r.page === "write" || r.page === "edit") && S.painted === key && S.ed) return;
  if (S.painted !== key) { S.aboutMsg = ""; S.modelUi = ""; if (S.flash && S.flash.id !== r.id) S.flash = null; }
  S.route = r.page;
  // The mood card and the daily check-in live in index.html (mood, reflection and health draw into them); on Journal they
  // take their places on the page. They step out before any redraw, so innerHTML never takes them away.
  const fresh = S.painted !== key, parts = [$("moodCard"), $("dyCheck")].filter(Boolean);
  if (r.page !== "dash" || fresh) parts.forEach((el) => { if (view.contains(el)) view.before(el); });
  if (r.page === "dash") {
    dashboard.renderDash(fresh);
    if ($("dyHero").nextElementSibling !== parts[0]) $("dyHero").after(parts[0]);
    if ($("dyRecent").nextElementSibling !== parts[1]) $("dyRecent").after(parts[1]);
  } else if (r.page === "memories") memories.renderMemories(fresh);
  else if (r.page === "read") read.renderRead(r.id, r.sub);
  else if (r.page === "write" || r.page === "edit") editor.renderEditor(r.page === "edit" ? r.id : null);
  else if (r.page === "ai") settings.renderSettings();
  else if (r.page === "chapters") chapters.renderChapters(/^\d{4}-\d{2}$/.test(r.id || "") ? r.id : null);
  S.painted = key;
}

// One set of listeners on #diary; each page module says what it handles.
function wire() {
  const host = $("diary");
  host.addEventListener("click", async (ev) => {
    for (const m of PAGES) if (m.click?.(ev)) return;
    const swap = ev.target.closest("a[data-swap]"); // tabs and older / newer: Back leaves the page, never steps through them
    if (swap && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) { ev.preventDefault(); swapTo(swap.getAttribute("href")); return; }
    const b = ev.target.closest("[data-dy]"); if (!b) return;
    await ACTIONS[b.dataset.dy]?.(b, ev);
  });
  host.addEventListener("input", (ev) => PAGES.forEach((m) => m.input?.(ev.target)));
  host.addEventListener("keydown", (ev) => editor.keydown(ev));
  host.addEventListener("change", (ev) => PAGES.forEach((m) => m.change?.(ev.target)));
  addEventListener("hashchange", () => { const r = parseRoute(); if (r.page !== "write" && r.page !== "edit") editor.leaveEditor(); });
}
