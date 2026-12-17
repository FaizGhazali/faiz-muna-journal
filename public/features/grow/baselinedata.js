// Baseline's data (Grow → Health → Baseline): reads every source the app already keeps live through getters passed in
// by app.js, owns the one new listener (healthDays, bounded like Meals at LOOKBACK_DAYS), and writes only the sparse
// check-in day, the first-week start and (through Meals' own putBurn) the watch total. Nothing calculated is saved.
//   readDay(person, date)                 one day, every source
//   readBaseline({ person, asOf, days })  one period ending on the closed day asOf (logic/baseline.js)
// Loading, failed, cached and empty are kept apart, so an empty list never stands for "still loading".
import { collection, doc, onSnapshot, query, where, writeBatch } from "../../core/fs.js";
import { selfId, canEdit } from "../../core/owner.js";
import { withEntryRuns } from "../../logic/training.js";
import { buildDays, readBaselineFrom, lifecycle, weekStrip, soFarToday, startDate, emptyHealth, LOOKBACK_DAYS } from "../../logic/baseline.js";
import { addDays, today } from "../../core/util.js";

let db, commit, src = null, col, unsub = null;
let docs = new Map(), state = "idle", cached = false, loadedFrom = null;
const pending = new Map(); // check-in days written on this phone and not yet confirmed by the server: id → promise
const subs = new Set();
const tell = () => subs.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });

/** sources: { people(), entries(), entriesReady(), workouts(), workoutsState(), meals() → Meals' healthSource(), putBurn(batch, pid, date, kcal) } */
export function initBaselineData(o) {
  ({ db, commit } = o);
  src = o.sources;
  col = collection(db, "healthDays");
}
export const onBaselineChange = (fn) => { subs.add(fn); return () => subs.delete(fn); };
// Any source changed (entries, workouts, meals, burns, prefs, the day): whoever draws Baseline redraws.
export const baselineChanged = () => tell();

export function startBaselineData() {
  stopBaselineData();
  state = "loading";
  loadedFrom = addDays(today(), -LOOKBACK_DAYS);
  unsub = onSnapshot(query(col, where("date", ">=", loadedFrom)), (s) => {
    docs = new Map(s.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
    state = "ready"; cached = !!s.metadata?.fromCache;
    tell();
  }, (e) => { console.error("healthDays", e); state = "failed"; tell(); });
}
export function stopBaselineData() {
  unsub?.(); unsub = null;
  docs = new Map(); state = "idle"; cached = false; pending.clear();
  tell();
}

// ---------- reading ----------
const meals = () => src.meals();
const profileOf = (pid) => src.people().find((p) => p.id === pid) || null;
const healthList = () => [...docs.values()];
export const healthDays = () => healthList(); // Quick Add counts and Day Review prompts (the signed-in person's own are filtered there)
export const healthDoc = (pid, date) => docs.get(`${pid}_${date}`) || null;
export const isPending = (pid, date) => pending.has(`${pid}_${date}`);
// For Insights: one person's joined days (the same map Baseline reads) and the dates with a check-in still saving.
export const healthMap = (pid) => dayMap(pid);
export const pendingDates = (pid) => [...pending.keys()].filter((k) => k.startsWith(`${pid}_`)).map((k) => k.slice(pid.length + 1));
export const healthLoadedFrom = () => loadedFrom;

/** Per source: "ready" | "loading" | "failed" (health may also be "cached": shown from this phone's copy). */
export function availability() {
  const m = meals();
  const of = (ready, failed) => (failed ? "failed" : ready ? "ready" : "loading");
  return {
    entries: src.entriesReady() ? "ready" : "loading",
    workouts: src.workoutsState(),
    meals: of(m.ready.meals, m.failed.meals),
    burns: of(m.ready.burns, m.failed.burns),
    prefs: of(m.ready.prefs, m.failed.prefs),
    health: state === "ready" && cached ? "cached" : state === "idle" ? "loading" : state,
  };
}
// Every source ready enough to draw numbers (a failed source leaves its own metrics unavailable, not the rest).
export const settled = (a = availability()) => Object.values(a).every((v) => v !== "loading");

// All days with records for one person (withEntryRuns once, then the pure join).
function dayMap(pid) {
  const m = meals(), entries = src.entries();
  return buildDays({ person: pid, entries, joined: withEntryRuns(src.workouts(), entries, pid), meals: m.meals, burns: m.burns, health: healthList() });
}
export const sinceOf = (pid) => meals().since(pid); // undefined while loading, null when never started

export function readDay(pid, date) {
  const map = dayMap(pid);
  return { day: map.get(date) || null, health: healthDoc(pid, date), burn: meals().burns.find((b) => b.person === pid && b.date === date) || null,
    meals: meals().meals.filter((m) => m.person === pid && m.date === date) };
}
export function readBaseline({ person, asOf, days, map = dayMap(person) }) {
  const t = today(), from = addDays(asOf, 1 - days);
  return readBaselineFrom({ dayMap: map, person, asOf, days, today: t, since: sinceOf(person), profile: profileOf(person),
    pregnancy: meals().pregnancy(person, from, asOf), loadedFrom, availability: availability() });
}
/** Everything the page and the rows need, from one join: the lifecycle, the first-week strip, today so far, and the
 *  default period's results (or the chosen period when `pick` = { days, asOf }). */
export function view(person, pick = null) {
  const t = today(), map = dayMap(person), since = sinceOf(person), life = lifecycle(since, t);
  const win = pick ? { days: pick.days, to: pick.asOf } : life.window;
  return {
    today: t, since, life, map, loadedFrom,
    strip: life.stage === "week1" ? weekStrip(map, since, t) : null,
    soFar: soFarToday(map, t),
    result: win ? readBaseline({ person, asOf: win.to, days: win.days, map }) : null,
    availability: availability(),
  };
}

// ---------- writing (the signed-in person's own day only) ----------
const mayWrite = (pid) => !!selfId() && pid === selfId() && canEdit(pid);
/** Saves the touched fields of one day in one batch: the check-in fields (merge, nulls clear), the watch total through
 *  Meals (burn: number = save, null = remove, undefined = untouched) and, when absence of a start is known, the first-week
 *  start. Resolves { queued } once saved or handed to the offline queue; `onLate(e)` hears a rejection that comes later.
 *  Rejects at once on a failure (the caller keeps the draft). */
export async function saveCheckin({ person, date, changes, burn, ok, onSynced = () => {}, onLate = () => {} }) {
  if (!mayWrite(person)) throw new Error("not-yours");
  const id = `${person}_${date}`, now = Date.now(), had = docs.get(id);
  const batch = writeBatch(db);
  const real = Object.values(changes).some((v) => v != null);
  let writes = 0;
  if (Object.keys(changes).length && (real || (had && !emptyHealth(had)))) {
    batch.set(doc(col, id), { person, date, updated: now, ...(had?.created ? {} : { created: now }), ...changes }, { merge: true });
    writes++;
  }
  if (burn !== undefined) { src.putBurn(batch, person, date, burn); writes++; }
  const start = real && sinceOf(person) === null ? startDate(null, today()) : null;
  if (start) batch.set(doc(db, "prefs", person), { person, baselineSince: start, updated: now }, { merge: true });
  if (!writes) return { queued: false, nothing: true };
  let settledYet = false, late = false;
  const p = batch.commit();
  pending.set(id, p);
  p.then(() => { settledYet = true; pending.delete(id); onSynced(); tell(); }, (e) => { settledYet = true; pending.delete(id); if (late) onLate(e); tell(); });
  await commit(() => p, ok); // rejects within 2.5 s on an immediate failure
  late = !settledYet;
  return { queued: !settledYet, started: !!start };
}
// Removes the whole check-in day (only the supplemental fields: weight, meals, workouts, burns and mood stay).
export async function clearDay(person, date) {
  if (!mayWrite(person)) throw new Error("not-yours");
  const batch = writeBatch(db);
  batch.delete(doc(col, `${person}_${date}`));
  await commit(() => batch.commit(), "Health check-in cleared. Weight, meals, workouts and mood are untouched.");
}
// "Start my first week": saved once, never moved by later visits, edits or backfills.
export async function startWeek(person) {
  if (!mayWrite(person)) throw new Error("not-yours");
  const known = sinceOf(person);
  if (known === undefined) throw new Error("loading");
  const d = startDate(known, today());
  if (!d) return false;
  const batch = writeBatch(db);
  batch.set(doc(db, "prefs", person), { person, baselineSince: d, updated: Date.now() }, { merge: true });
  await commit(() => batch.commit(), "Your first week starts today. Everything you log counts.");
  return true;
}
