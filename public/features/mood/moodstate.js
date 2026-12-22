// What the mood card (moodui.js), the Mood page (moodpage.js) and a day (moodday.js) share: the hooks from app.js, the
// person's days worked out from their ratings and diary, and the one place a rating or a check-in is saved.
import { doc, setDoc } from "../../core/fs.js";
import { isMood, moodMap, dayMoods, MOODS } from "../../logic/mood.js";
import { cleanContext, contextOf, exercised, habitsKept } from "../../logic/moodview.js";
import { canEdit } from "../../core/owner.js";
import { face } from "../../core/face.js";
import { esc, today, fmt } from "../../core/util.js";

// Hooks set by initMood(). diary() = the entries allowed in lookbacks (hidden ones left out); day() = the day picked on Journal.
export const H = { db: null, people: () => [], entries: () => [], diary: () => [], me: () => null, habitFacts: () => ({}), health: () => null, day: () => today(), seed: () => {}, commit: null };

export const pid = () => H.me();
export const own = () => canEdit(pid());
export const nameOf = (id = pid()) => H.people().find((p) => p.id === id)?.name || "";
export const otherName = () => H.people().find((p) => p.id !== pid())?.name || "";
export const entriesOf = () => H.entries().filter((e) => e.person === pid());
export const entryOn = (d) => entriesOf().find((e) => e.date === d) || {};
export const diaryOf = () => H.diary().filter((e) => e.person === pid() && !e.deleted);
export const pagesOn = (d) => diaryOf().filter((x) => x.date === d).sort((a, b) => (a.created || 0) - (b.created || 0));
export const days = () => dayMoods(H.entries(), pid(), H.diary());
export const moods = () => moodMap(H.entries(), pid(), H.diary());
// A day worth a dot: something the person wrote about it (a check-in note or a diary entry that may come back).
export function storyDays() {
  const set = new Set(diaryOf().map((e) => e.date));
  for (const e of entriesOf()) if (contextOf(e).moodNote) set.add(e.date);
  return (d) => set.has(d);
}

export const word = (v) => MOODS[v].word.toLowerCase();
export const shortDay = (d) => fmt(d, { day: "numeric", month: "short" });
export const longDay = (d) => fmt(d, { weekday: "long", day: "numeric", month: "long" });
export const one = (n) => (n == null ? "–" : n.toFixed(1));
export const faces = (sel, attr, size = 38) => `<div class="mfaces dy-faces" role="group" aria-label="Pick a mood">${[1, 2, 3, 4, 5].map((v) =>
  `<button type="button" class="mface" ${attr}="${v}" aria-pressed="${sel === v}" aria-label="${MOODS[v].label}">${face(v, size)}<small aria-hidden="true">${MOODS[v].word}</small></button>`).join("")}</div>`;
// "Average 3.5 of 2 diary entries and your rating", "From your diary", or "".
export function madeOf(m) {
  const whose = own() ? "your" : "their";
  if (!m || m.n < 2) return m?.diary.length === 1 && !m.rating ? `From ${whose} diary` : "";
  const d = m.diary.length, bits = [d ? `${d} diary ${d === 1 ? "entry" : "entries"}` : "", m.rating ? `${whose} rating` : ""].filter(Boolean);
  return `Average ${m.avg.toFixed(1)} of ${bits.join(" and ")}`;
}

// What else is known about each day: exercise, habits, weigh-ins (reflections and Patterns read these).
export function dayFacts(p = pid()) {
  const out = H.habitFacts(p);
  for (const e of H.entries()) {
    if (e.person !== p) continue;
    const f = (out[e.date] ||= {});
    if (e.run || e.minutes > 0) { f.ran = true; f.km = e.run?.km; f.minutes = e.minutes; }
    if (typeof e.weight === "number") f.weighed = true;
    if (typeof e.weight === "number" || e.note || e.body) f.logged = true;
  }
  return out;
}
/** The two facts Patterns can split days by: date → true | false | null (nobody logged enough to know). */
export function patternFacts() {
  const facts = dayFacts(), p = pid(), t = today();
  return {
    exercise: (d) => { const f = facts[d] || {}, h = H.health(p, d); return exercised({ active: f.ran, restDay: h?.restDay === true, logged: f.logged || !!h || f.habitsDue > 0 }, d, t); },
    habits: (d) => habitsKept(facts[d], d, t),
  };
}

// ---------- saving: only your own days, merged so weight, run and the day's note stay as they are ----------
const ready = (d) => pid() && own() && d <= today();
const write = (d, body, ok) => H.commit(() => setDoc(doc(H.db, "entries", `${pid()}_${d}`), { person: pid(), date: d, ...body }, { merge: true }), ok);
export async function rate(d, v) {
  if (!ready(d) || !isMood(v) || entryOn(d).mood === v) return; // the same face again writes nothing
  await write(d, { mood: v, moodAt: Date.now() }, `${MOODS[v].label} saved.`);
}
/** The check-in's tags and note. Cleared ones are saved as empty, so clearing reaches the other phone too. */
export async function saveContext(d, tags, note) {
  if (!ready(d)) return;
  const next = cleanContext(tags, note), was = contextOf(entryOn(d));
  if (JSON.stringify(next) === JSON.stringify(was)) return;
  await write(d, { ...next, moodAt: Date.now() }, next.moodTags.length || next.moodNote ? "Check-in saved." : "Tags and note cleared.");
}
export const quote = (s, max = 140) => { const t = String(s).replace(/\s+/g, " ").trim(); return esc(t.length > max ? `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : t); };
