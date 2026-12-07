// Habit tracker (the Habits section of Activities, #habits): the month wheel and its analytics.
// Pure rules only: habits are `activities` docs with type "habit", logs are { "YYYY-MM-DD": { done: [ids], skipped: [ids] } }
// for one person (habitDays). Nothing here is stored; everything is worked out when drawing.
import { addDays, parse, pad } from "../core/util.js";
import { isScheduled } from "./suggest.js";

export const HABITS_MAX = 6;    // habits going at once (and rings on the wheel): once one is part of you, it makes room
export const SLIP_MIN_DUE = 3;  // a weekday needs this many due days before it can be called the one that slips
export const SLIP_GAP = 0.25;   // ...and must be this far below the habit's own rate
export const GOES_MIN = 3;      // "goes with your good days" needs this many days on each side
export const HOUR_MIN = 3;      // ticks needed before saying when you usually do it
export const TREND_MONTHS = 6;
export const LOOK_BACK = 84;    // days used for "which days slip" and "goes with" (12 weeks)
// Chart slots (checked palette in styles.css), one per ring: the six that are easy to tell apart (--s6 green and
// --s8 red sit too close to --s3 and --s2). Not in spectrum order on purpose.
export const HABIT_COLORS = ["--s1", "--s2", "--s3", "--s5", "--s7", "--s4"];

export const isHabit = (a) => a.type === "habit";
export const habitStart = (h) => h.started || h.created || "";
// Finished habits ("part of me now") stop on the day they were finished.
const habitEnd = (h) => (h.status === "done" || h.status === "archived") && h.doneOn ? h.doneOn : "";
export const activeHabits = (acts, owner) => acts.filter((a) => a.owner === owner && isHabit(a) && a.status === "active");
export const roomForHabit = (acts, owner) => activeHabits(acts, owner).length < HABITS_MAX;

// "YYYY-MM" helpers
export const monthOf = (date) => date.slice(0, 7);
export const shiftMonth = (month, n) => { const [y, m] = month.split("-").map(Number), d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
export function monthDays(month) {
  const [y, m] = month.split("-").map(Number), n = new Date(y, m, 0).getDate();
  return Array.from({ length: n }, (_, i) => `${month}-${pad(i + 1)}`);
}
const ticked = (logs, date, id, kind) => !!logs[date]?.[kind]?.includes(id);

// One cell of the wheel: done / skip / missed / open (today, not ticked yet) / off (not that habit's day,
// before it started, after it was finished, or paused) / future.
export function dayState(h, logs, date, today) {
  if (date > today) return "future";
  if (ticked(logs, date, h.id, "done")) return "done";
  if (ticked(logs, date, h.id, "skipped")) return "skip";
  const start = habitStart(h), end = habitEnd(h);
  if ((start && date < start) || (end && date > end) || h.status === "paused" || h.status === "inbox" || !isScheduled(h, date)) return "off";
  return date === today ? "open" : "missed";
}

// The habits on one month's wheel: going in that month, or ticked in it. At most HABITS_MAX
// (active ones first, then the most ticked), in the order they were started.
export function monthHabits(habits, logs, month, today) {
  const days = monthDays(month), last = days[days.length - 1];
  const ticks = (h) => days.filter((d) => ticked(logs, d, h.id, "done")).length;
  const going = (h) => h.status === "active" && habitStart(h) <= last;
  let shown = habits.filter((h) => isHabit(h) && (going(h) || ticks(h) > 0));
  const extra = Math.max(0, shown.length - HABITS_MAX);
  if (extra) shown = [...shown].sort((a, b) => (b.status === "active") - (a.status === "active") || ticks(b) - ticks(a)).slice(0, HABITS_MAX);
  shown.sort((a, b) => habitStart(a).localeCompare(habitStart(b)) || String(a.id).localeCompare(String(b.id)));
  return { shown, extra };
}

// A colour per habit that stays put: from its id, the next free slot when two collide (earliest started first).
export function habitColors(habits) {
  const out = {}, used = new Set();
  const order = [...habits].sort((a, b) => habitStart(a).localeCompare(habitStart(b)) || String(a.id).localeCompare(String(b.id)));
  for (const h of order) {
    let i = [...String(h.id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % HABIT_COLORS.length;
    for (let k = 0; k < HABIT_COLORS.length && used.has(i); k++) i = (i + 1) % HABIT_COLORS.length;
    used.add(i); out[h.id] = HABIT_COLORS[i];
  }
  return out;
}

const range = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };

// Done out of due between two dates (skipped, off and today-not-yet don't count against you).
export function rate(h, logs, from, to, today) {
  let done = 0, due = 0;
  for (const d of range(from, to < today ? to : today)) {
    const s = dayState(h, logs, d, today);
    if (s === "done") { done++; due++; } else if (s === "missed") due++;
  }
  return { done, due, pct: due ? done / due : null };
}

// Streaks of done days. Off, skipped and today-not-yet days don't break one; a missed day does.
// `now` = the streak still running at the end of the range.
export function streaks(h, logs, from, to, today) {
  let run = 0, best = 0;
  for (const d of range(from, to < today ? to : today)) {
    const s = dayState(h, logs, d, today);
    if (s === "done") best = Math.max(best, ++run); else if (s === "missed") run = 0;
  }
  return { best, now: run };
}

// The month in numbers: each habit's done / due / streaks, all of them together, and last month for comparison.
export function monthSummary(shown, logs, month, today) {
  const days = monthDays(month), from = days[0], to = days[days.length - 1];
  const rows = shown.map((h) => ({ id: h.id, title: h.title, ...rate(h, logs, from, to, today), ...streaks(h, logs, from, to, today) }));
  const sum = (rs) => { const done = rs.reduce((n, r) => n + r.done, 0), due = rs.reduce((n, r) => n + r.due, 0); return { done, due, pct: due ? done / due : null }; };
  const prevDays = monthDays(shiftMonth(month, -1));
  const prev = sum(shown.map((h) => rate(h, logs, prevDays[0], prevDays[prevDays.length - 1], today)));
  const best = rows.reduce((b, r) => (r.best > (b?.best || 0) ? r : b), null);
  return { rows, total: sum(rows), prev, best };
}

// Done / due per weekday (0 = Sunday, as Date.getDay()).
export function weekdayRates(h, logs, from, to, today) {
  const out = Array.from({ length: 7 }, () => ({ done: 0, due: 0 }));
  for (const d of range(from, to < today ? to : today)) {
    const s = dayState(h, logs, d, today), w = out[parse(d).getDay()];
    if (s === "done") { w.done++; w.due++; } else if (s === "missed") w.due++;
  }
  return out;
}

// The one weekday that slips most for any habit, worth a tip: { id, day, done, due } or null.
export function slipDay(habits, logs, from, to, today) {
  let worst = null;
  for (const h of habits) {
    const all = rate(h, logs, from, to, today);
    if (all.pct == null) continue;
    weekdayRates(h, logs, from, to, today).forEach((w, day) => {
      if (w.due < SLIP_MIN_DUE) return;
      const p = w.done / w.due, gap = all.pct - p;
      if (gap >= SLIP_GAP && (!worst || gap > worst.gap)) worst = { id: h.id, day, done: w.done, due: w.due, gap };
    });
  }
  return worst;
}

// Each of the last n months up to `month`: { month, pct } (pct null when nothing was due).
export function monthTrend(h, logs, month, today, n = TREND_MONTHS) {
  return Array.from({ length: n }, (_, i) => {
    const m = shiftMonth(month, i - n + 1), days = monthDays(m);
    return { month: m, pct: rate(h, logs, days[0], days[days.length - 1], today).pct };
  });
}

// Days the habit was done vs missed, against something else known per day (`facts`: { date: number | boolean },
// e.g. the mood 1–5 or "exercised"). Average on each side, or null without GOES_MIN days on both.
export function goesWith(h, logs, facts, from, to, today) {
  const yes = [], no = [];
  for (const d of range(from, to < today ? to : today)) {
    if (facts[d] == null) continue;
    const s = dayState(h, logs, d, today), v = Number(facts[d]);
    if (s === "done") yes.push(v); else if (s === "missed") no.push(v);
  }
  if (yes.length < GOES_MIN || no.length < GOES_MIN) return null;
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return { with: avg(yes), without: avg(no), nWith: yes.length, nWithout: no.length };
}

// The hour it usually gets ticked (median of the habit's "done" moves), or null with fewer than HOUR_MIN.
export function usualHour(moves, id) {
  const hs = moves.filter((m) => m.item === id && m.act === "done" && Number.isInteger(m.hour)).map((m) => m.hour).sort((a, b) => a - b);
  return hs.length < HOUR_MIN ? null : hs[Math.floor((hs.length - 1) / 2)];
}

// A tap on a square of the wheel: empty → done → skipped → empty.
export const nextTick = (state) => (state === "done" ? "skipped" : state === "skip" ? null : "done");
// Squares that can be tapped: up to today, from the day it started, up to the day it became part of you.
// A habit's off days can still be ticked (done anyway counts); paused or unstarted ones can't.
export function canTick(h, date, today) {
  const start = habitStart(h), end = habitEnd(h);
  return date <= today && (!start || date >= start) && (!end || date <= end) && h.status !== "inbox" && h.status !== "paused";
}
