// Identity days (the Calendar's stamps; built 16 Dec 2026 from calendar-preview.html). A day's Identity score is how much
// of that day's habit checklist (the habits of the Habits tab: "who I'm becoming") was ticked: done out of due, worked out
// from the same habitDays ticks and dayState() as the habit wheel. Nothing new is stored and there's no second formula.
// Pure: no DOM, no Firestore.
import { dayState, monthDays, monthHabits, monthOf, habitStart } from "./habits.js";

export const KINDS = ["success", "gloomy", "failed", "normal"]; // the four a finished day can get
export const LABEL = { success: "Success", gloomy: "Gloomy", failed: "Failed", normal: "Normal", unrecorded: "Unrecorded", today: "In progress", future: "Upcoming" };

// One day for one person: done / due over the same habits the month's wheel shows (monthHabits: going that month or
// ticked in it, so old archived or paused habits never count), from the same ticks and dayState() as the wheel.
// Skipped, off days and days before a habit started aren't due; today's unticked habits are (in progress).
// score = whole percent, or null when nothing was due. `habits` = how many of the wheel's habits had started by that day.
export function identityDay(habits, logs, date, today) {
  if (date > today) return { done: 0, due: 0, score: null, habits: 0 };
  const { shown } = monthHabits(habits || [], logs || {}, monthOf(date), today);
  let done = 0, due = 0;
  for (const h of shown) {
    const s = dayState(h, logs || {}, date, today);
    if (s === "done") { done++; due++; } else if (s === "missed" || s === "open") due++;
  }
  const going = shown.filter((h) => !habitStart(h) || habitStart(h) <= date).length;
  return { done, due, score: due ? Math.round((done / due) * 100) : null, habits: going };
}
export const identityScore = (habits, logs, date, today) => identityDay(habits, logs, date, today).score;

// A score as a kind (decided 16 Dec 2026, Faiz: a day with habits due and none ticked is Failed, not Normal):
// over 60 = Success, 30-60 = Gloomy, under 30 (0 included) = Failed. Classed on the whole percent shown.
export function classifyScore(score) {
  if (!Number.isFinite(score) || score < 0 || score > 100) return "unrecorded";
  if (score > 60) return "success";
  if (score >= 30) return "gloomy";
  return "failed";
}
// A finished day's kind: scored, or Normal when habits were going but none was due that day (a day off, all skipped),
// or Unrecorded when there were no habits at all. Today is "today" (in progress), later days "future".
export function dayKind(day, date, today) {
  if (date > today) return "future";
  if (date === today) return "today";
  if (day.due) return classifyScore(day.score);
  return day.habits ? "normal" : "unrecorded";
}

// A month in Identity days: how many finished days of that month got each kind (today, later days and unrecorded days
// left out; Normal = habits going but none due), plus days lived (before today) and still unwritten (today on).
export function identityMonth(habits, logs, month, today) {
  const counts = { success: 0, gloomy: 0, failed: 0, normal: 0 }, days = monthDays(month);
  for (const d of days) {
    if (d >= today) continue;
    const k = dayKind(identityDay(habits, logs, d, today), d, today);
    if (k in counts) counts[k]++;
  }
  const lived = days.filter((d) => d < today).length;
  return { counts, lived, unwritten: days.length - lived, total: days.length };
}

// "15 days lived. 16 days still unwritten." for the month shown.
export function livedText({ lived, unwritten, total }) {
  const n = (x) => `${x} ${x === 1 ? "day" : "days"}`;
  if (!unwritten) return `All ${total} days lived.`;
  if (!lived) return `All ${total} days still unwritten.`;
  return `${n(lived)} lived. ${n(unwritten)} still unwritten.`;
}

// Which of the hand-drawn crosses a day gets: fixed by the date, so a refresh draws the same one.
export function crossOf(date, n = 6) {
  const t = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 864e5;
  return 1 + (((t % n) + n) % n);
}
