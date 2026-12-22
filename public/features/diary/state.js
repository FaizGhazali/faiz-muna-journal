// Dearly's shared state: what the diary modules (dashboard, reading view, editor, writer, settings) all read.
// ES module imports can't be reassigned, so anything a module changes lives on the one `S` object.
import { PAGE } from "../../logic/diary.js";
import { canEdit } from "../../core/owner.js";
import { today } from "../../core/util.js";
import { holidaysFor } from "../../logic/holidays.js";
import { holidayFiles, regionOf, loadHolidays } from "../../shell/holidays.js";

// Per-device settings, stored as JSON (journal-ai-*, journal-paper, drafts).
export const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
  del(k) { try { localStorage.removeItem(k); } catch (_) {} },
};

export const S = {
  // Set once by initDiary().
  db: null, commit: null, people: () => [], me: () => null, getToken: async () => null, demo: false,
  // Retention (decision 06): the entries allowed in lookbacks (hidden ones left out) and your own retention settings.
  onDay: () => {}, // Journal moved to another day
  lookback: () => [], retention: { prefs: () => ({ raw: null, ready: false }), save: async () => ({}), memoryDoc: () => undefined },
  diaryCol: null, photosCol: null, styleCol: null,
  // Live data from Firestore: everyone's entries (deleted ones included, marked) and each person's style settings.
  list: [], styles: {}, ready: false,
  // Dashboard filters (kept while the app is open) and how many memories are showing.
  filt: { q: "", month: "", tag: "", hol: "", fav: false, sort: "new" },
  shown: PAGE,
  sel: null, // the day picked on Journal (null = today)
  mem: { month: "", day: null, photos: 24, tools: false }, // Memories: the calendar's month and day, photos shown, filters open
  route: "", painted: "", // the page drawn last, so the editor isn't redrawn under someone typing
  flash: null, // { id, text } shown on that entry until you leave it
  ed: null, // the entry being written or edited
  modelUi: "", // editor writer line: "" | "sizes" (picking a size) | "remove" (confirming removal) | "cloud-ask"
  aboutMsg: "", // "Saved" under About you, kept through the redraw that saving causes
};

export const pid = () => S.me();
// Looking at the other person's diary: read it, but only they can write, change or delete (core/owner.js).
export const ro = () => !canEdit(pid());
export const person = () => S.people().find((p) => p.id === pid());
export const mine = () => S.list.filter((e) => e.person === pid());
export const find = (id) => S.list.find((e) => e.id === id);
export const styleOf = (p = pid()) => S.styles[p] || { on: false };

// The day Journal is on: the one picked, never past today.
export const selDay = () => (S.sel && S.sel < today() ? S.sel : today());

// #diary (Journal), #diary/memories[/calendar|/photos], #diary/write, #diary/edit/<id>, #diary/read/<id>[/<photo id>],
// #diary/ai, #diary/chapters[/YYYY-MM]
export function parseRoute() {
  const m = location.hash.match(/^#diary\/(write|edit|read|ai|chapters|memories)(?:\/([\w-]+))?(?:\/([\w-]+))?$/);
  if (!m) return { page: "dash" };
  return { page: m[1], id: m[2] || null, sub: m[3] || null };
}

// The public holidays on an entry's day, in its writer's region (prefs/{person}.calendar.region, default Selangor).
// Worked out from the shared holiday files (shell/holidays.js); nothing is copied into the diary.
export const holsOf = (e) => holidaysFor(holidayFiles(), regionOf(e.person), e.date, e.date);
// Fetch the holiday years these entries need (a redraw follows when something new arrives).
export const wantHolidays = (list) => loadHolidays(list.map((e) => +e.date.slice(0, 4)));
