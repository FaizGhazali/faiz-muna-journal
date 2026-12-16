// Identity days (the Calendar's stamps; built 16 Dec 2026 from calendar-preview.html). A day's Identity score is how much
// of that day's habit checklist (the habits of the Habits tab: "who I'm becoming") was ticked: done out of due, worked out
// from the same habitDays ticks and dayState() as the habit wheel. Nothing new is stored and there's no second formula.
// Pure: no DOM, no Firestore.
import { dayState, monthDays } from "./habits.js";

export const KINDS = ["success", "gloomy", "failed", "normal"]; // the four a finished day can get
export const LABEL = { success: "Success", gloomy: "Gloomy", failed: "Failed", normal: "Normal", unrecorded: "Unrecorded", today: "In progress", future: "Upcoming" };

// Done / due for one person's habits on one day, as a whole percent; null when nothing was due (nothing to score).
// Skipped, off days and days before a habit started don't count; today's untick habits count as due (in progress).
export function identityScore(habits, logs, date, today) {
  if (date > today) return null;
  let done = 0, due = 0;
  for (const h of habits || []) {
    const s = dayState(h, logs || {}, date, today);
    if (s === "done") { done++; due++; } else if (s === "missed" || s === "open") due++;
  }
  return due ? Math.round((done / due) * 100) : null;
}

// The table from the brief: over 60 = Success, 30–60 = Gloomy, over 0 and under 30 = Failed, exactly 0 = Normal,
// missing = Unrecorded. Classed on the whole percent that's shown, so the words and the number always agree.
export function classifyScore(score) {
  if (!Number.isFinite(score) || score < 0 || score > 100) return "unrecorded";
  if (score === 0) return "normal";
  if (score > 60) return "success";
  if (score >= 30) return "gloomy";
  return "failed";
}

// A calendar day: only finished days get a final kind; today is "today" (in progress), later days "future".
export function dayKind(score, date, today) {
  if (date > today) return "future";
  if (date === today) return "today";
  return classifyScore(score);
}

// A month in Identity days: how many finished days of that month got each kind (today, later days and unrecorded days
// left out), plus days lived (before today) and still unwritten (today on).
export function identityMonth(habits, logs, month, today) {
  const counts = { success: 0, gloomy: 0, failed: 0, normal: 0 }, days = monthDays(month);
  for (const d of days) {
    if (d >= today) continue;
    const k = classifyScore(identityScore(habits, logs, d, today));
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
