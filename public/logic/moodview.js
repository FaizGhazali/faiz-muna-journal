// The Mood page's rules (#mood, built 22 Dec 2026): which period is on show, what it adds up to, what goes with it.
// Pure: no Firebase, no DOM. Tests in tests/moodview.test.mjs.
// `days` everywhere = dayMoods() from mood.js: { date: { avg, rating, diary: [], n } }, one combined rating per date.
// Period averages use each day's exact mean; colours and "most often" use the day's rounded face (bucketOf).
import { iso, parse, addDays, pad } from "../core/util.js";
import { mondayOf, yearGrid } from "./mood.js";
import { isDate } from "./calendar.js";

export const VIEWS = ["week", "month", "year"];
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export const bucketOf = (avg) => (avg == null ? null : Math.min(5, Math.max(1, Math.round(avg))));

// ---------- addresses ----------
// #mood (this month) · #mood/week|month|year[/YYYY-MM-DD] · #mood/day/YYYY-MM-DD. The date is any day inside the period,
// so it stays in context when the view changes. A date that isn't real or hasn't come yet falls back to today.
export function parseMoodHash(hash, today) {
  const m = /^#mood\/(week|month|year|day)(?:\/(\d{4}-\d{2}-\d{2}))?$/.exec(hash || "");
  const date = m?.[2] && isDate(m[2]) && m[2] <= today ? m[2] : today;
  return { view: m ? m[1] : "month", date };
}
export function moodHash(view, date, today) {
  if (view === "day") return `#mood/day/${date}`;
  if (period(view, date, today).current) return view === "month" ? "#mood" : `#mood/${view}`;
  return `#mood/${view}/${date}`;
}

// ---------- the period around a date ----------
// { from, to (whole period), end (to, or today inside it), prev, next (a date in the period before / after, null once it
//   would start after today), current }. prev / next keep the day of the month where it exists.
export function period(view, date, today) {
  const d = parse(date), y = d.getFullYear(), m = d.getMonth();
  const at = (yy, mm) => iso(new Date(yy, mm, Math.min(d.getDate(), new Date(yy, mm + 1, 0).getDate())));
  let from, to, prev, next;
  if (view === "week") { from = mondayOf(date); to = addDays(from, 6); prev = addDays(date, -7); next = addDays(date, 7); }
  else if (view === "year") { from = `${y}-01-01`; to = `${y}-12-31`; prev = at(y - 1, m); next = at(y + 1, m); }
  else { from = iso(new Date(y, m, 1)); to = iso(new Date(y, m + 1, 0)); prev = at(y, m - 1); next = at(y, m + 1); }
  const current = from <= today && today <= to;
  return { view, from, to, end: to < today ? to : today, prev, next: to >= today ? null : next > today ? today : next, current };
}

export const ratedDates = (days, from, to) => Object.keys(days).filter((d) => d >= from && d <= to && days[d].avg != null).sort();

// ---------- summary ----------
// counts[1..5] of days by face, mean of the exact daily means, top = the most frequent face(s), highest first.
export function summary(days, from, to) {
  const dates = ratedDates(days, from, to), counts = [0, 0, 0, 0, 0, 0];
  for (const d of dates) counts[bucketOf(days[d].avg)]++;
  const most = Math.max(...counts);
  return { rated: dates.length, dates, counts, mean: mean(dates.map((d) => days[d].avg)), top: most ? [5, 4, 3, 2, 1].filter((v) => counts[v] === most) : [] };
}
// The headline in words. who = "you" or a name; word(v) = the mood's word; day(date) = how a date is shown.
export function headline(sum, { who = "you", word, day }) {
  if (!sum.rated) return { title: "No check-ins yet", mood: null };
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  if (sum.rated === 1) return { title: `${cap(word(sum.top[0]))} on ${day(sum.dates[0])}`, mood: sum.top[0] };
  if (sum.top.length === 1) return { title: `Most often, ${who} felt ${word(sum.top[0])}`, mood: sum.top[0] };
  if (sum.top.length === 2) return { title: `${cap(word(sum.top[0]))} and ${word(sum.top[1])} tied for most frequent`, mood: null };
  return { title: who === "you" ? "Your moods were mixed" : `${who}'s moods were mixed`, mood: null };
}

// ---------- month ----------
// Monday-first cells: null before the 1st, then { date, day, avg, mood, future, today, story }. story(date) = a dot.
export function monthCells(days, date, today, story = () => false) {
  const { from, to } = period("month", date, today), out = Array((parse(from).getDay() + 6) % 7).fill(null);
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, day: +d.slice(8), avg: days[d]?.avg ?? null, mood: bucketOf(days[d]?.avg ?? null), future: d > today, today: d === today, story: d <= today && !!story(d) });
  return out;
}

// ---------- week ----------
export const weekDates = (date) => Array.from({ length: 7 }, (_, i) => addDays(mondayOf(date), i));
// This week against the one before, only on weekdays rated in both. few = fewer than 3 pairs, too few to call a trend.
export const PAIRS_MIN = 3;
export function weekPairs(days, date) {
  const pairs = weekDates(date).map((d) => ({ date: d, before: addDays(d, -7) })).filter((p) => days[p.date]?.avg != null && days[p.before]?.avg != null);
  return { pairs, now: mean(pairs.map((p) => days[p.date].avg)), before: mean(pairs.map((p) => days[p.before].avg)), few: pairs.length < PAIRS_MIN };
}

// ---------- moments: the highest and the lowest rated day ----------
// Only when they really differ. Among equal days one with something written wins, then the latest.
export function moments(days, from, to, story = () => false) {
  const dates = ratedDates(days, from, to);
  const pick = (dir) => dates.slice().sort((a, b) => dir * (days[b].avg - days[a].avg) || (story(b) ? 1 : 0) - (story(a) ? 1 : 0) || b.localeCompare(a))[0];
  const high = pick(1), low = pick(-1);
  if (!high || days[high].avg === days[low].avg) return { high: null, low: null };
  return { high: { date: high, avg: days[high].avg }, low: { date: low, avg: days[low].avg } };
}

// ---------- check-in context (entries.moodTags / moodNote) ----------
export const CONTEXT = ["Family", "Work", "Rest", "Friends", "Outdoors", "Health", "Time alone", "Other"];
export const NOTE_MAX = 500;
/** What a check-in saves beside the rating: known tags once each in their usual order, and the note, trimmed. */
export function cleanContext(tags, note) {
  const have = new Set(Array.isArray(tags) ? tags : []);
  return { moodTags: CONTEXT.filter((t) => have.has(t)), moodNote: String(note || "").trim().slice(0, NOTE_MAX) };
}
export const contextOf = (entry) => cleanContext(entry?.moodTags, entry?.moodNote);

// Check-in tags on two or more rated dates in the period, most used first, with how those days were rated.
export const THEME_MIN = 2;
export function themes(days, entries, from, to) {
  const by = new Map();
  for (const e of entries) {
    if (e.date < from || e.date > to || days[e.date]?.avg == null) continue;
    for (const tag of contextOf(e).moodTags) by.set(tag, (by.get(tag) || new Set()).add(e.date));
  }
  return [...by].map(([tag, set]) => {
    const dates = [...set].sort().reverse(), n = { good: 0, okay: 0, low: 0 };
    for (const d of dates) { const v = bucketOf(days[d].avg); n[v >= 4 ? "good" : v === 3 ? "okay" : "low"]++; }
    return { tag, dates, ...n };
  }).filter((t) => t.dates.length >= THEME_MIN).sort((a, b) => b.dates.length - a.dates.length || CONTEXT.indexOf(a.tag) - CONTEXT.indexOf(b.tag));
}

// ---------- year ----------
// Twelve months: { month: "YYYY-MM", date (what its link opens), pad (blank cells before the 1st), cells, rated, mean, future }.
export function yearMonths(days, year, today) {
  return yearGrid({}, year, today).map((cells, m) => {
    const month = `${year}-${pad(m + 1)}`, from = `${month}-01`, to = cells[cells.length - 1].date, s = summary(days, from, to);
    return { month, date: to < today ? to : from <= today ? today : from, pad: (parse(from).getDay() + 6) % 7, future: from > today, rated: s.rated, mean: s.mean,
      cells: cells.map((c) => ({ ...c, mood: bucketOf(days[c.date]?.avg ?? null) })) };
  });
}

// ---------- patterns ----------
// The last 28 days, split by one fact. fact(date) = true | false | null, null = nobody logged enough to know, so it's left out.
export const PATTERN_DAYS = 28, PATTERN_MIN = 14, GROUP_MIN = 3, CLOSE = 0.5;
export function pattern(days, fact, today) {
  const rated = ratedDates(days, addDays(today, 1 - PATTERN_DAYS), today), yes = [], no = [];
  for (const d of rated) { const f = fact(d); if (f === true) yes.push(d); else if (f === false) no.push(d); }
  const side = (ds) => ({ n: ds.length, mean: mean(ds.map((d) => days[d].avg)), dates: ds.slice().reverse() });
  const known = yes.length + no.length, enough = known >= PATTERN_MIN && yes.length >= GROUP_MIN && no.length >= GROUP_MIN;
  const a = side(yes), b = side(no), diff = enough ? a.mean - b.mean : null;
  return { rated: rated.length, known, unknown: rated.length - known, yes: a, no: b, enough, diff, close: enough && Math.abs(diff) < CLOSE };
}
/** Whether someone exercised: yes when it's logged; no only when that day has other things logged (or a rest day was
 *  ticked), so an empty day is unknown. Today isn't over, so "not yet" is unknown too. */
export function exercised({ active, restDay, logged }, date, today) {
  if (active) return true;
  return date < today && (restDay || logged) ? false : null;
}
/** Most of the day's habits done; unknown when none were due or nothing was ever ticked or skipped that day. */
export function habitsKept({ habitsDue, habits } = {}, date, today) {
  if (!habitsDue) return null;
  return habits ? true : date < today ? false : null;
}
