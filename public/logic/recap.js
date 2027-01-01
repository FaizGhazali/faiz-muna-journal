// Fitness recap (Grow → Health → Fitness recap): the weekly and monthly race bib's rules. Pure: no DOM, no Firestore.
// Which week or month a day is in, what fills itself in (a typed value always wins), which box a photo goes in, and the
// date a camera wrote into a JPEG. Drawing is features/recap/recapart.js. Tests: tests/recap.test.mjs.
//   week doc  { kind: "week",  key: "2026-12-28" (its Monday), num?, km?, hours?, kcal?, rest?: { "0".."6": true }, ph?: { "0".."6": photo } }
//   month doc { kind: "month", key: "2027-01", name?, win?, goal?, km?, hours?, kcal?, vkm?, vhours?, vkcal?, days?: { "1".."31": bool }, ph?: { best, "0".."3": photo } }
//   photo     { at (ms it was added: also its version), z, x, y }.  A missing or null field = not typed.
import { iso, parse, addDays } from "../core/util.js";

export const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const TOTALS = ["km", "hours", "kcal"];
export const TEXT_MAX = 60; // firestore.rules allows 80
export const PHOTO_LONG = 1600, PHOTO_MAX = 700000; // longest side in px, most bytes (a database document holds 1 MiB)
export const SLOTS = { week: ["0", "1", "2", "3", "4", "5", "6"], month: ["best", "0", "1", "2", "3"] };

export const weekday = (day) => (parse(day).getDay() + 6) % 7; // 0 = Monday
export const weekKey = (day) => addDays(day, -weekday(day));
export const monthKey = (day) => day.slice(0, 7);
export const keyOf = (kind, day) => (kind === "week" ? weekKey(day) : monthKey(day));
export const monthLength = (ym) => { const [y, m] = ym.split("-").map(Number); return new Date(y, m, 0).getDate(); };
export const prevMonth = (ym) => monthKey(addDays(`${ym}-01`, -1));
/** The day `n` weeks or months on (months land on the 1st). */
export function step(kind, day, n) {
  if (kind === "week") return addDays(day, 7 * n);
  const [y, m] = day.split("-").map(Number);
  return iso(new Date(y, m - 1 + n, 1));
}
// Week 1 contains 1 January, so a week that reaches into the new year is already its week 1.
export function weekNo(monday) {
  const first = weekKey(`${addDays(monday, 6).slice(0, 4)}-01-01`);
  return Math.round((parse(monday) - parse(first)) / 6048e5) + 1;
}
export const weekOfMonth = (dayOfMonth) => Math.min(3, Math.floor((dayOfMonth - 1) / 7)); // days 1–7, 8–14, 15–21, 22 to the end

export const num = (v) => { const n = parseFloat(String(v ?? "").replace(/,/g, "")); return Number.isNaN(n) ? null : n; };
export const show = (n) => (n == null ? "" : (Math.round(n * 10) / 10).toLocaleString("en-US"));

// `weeks` and `months` are { key: doc }.
/** A month's totals from the weekly numbers: a week counts toward the month that holds its Thursday. null = none typed. */
export function sums(weeks, ym) {
  const t = { km: null, hours: null, kcal: null };
  for (const [k, w] of Object.entries(weeks)) {
    if (monthKey(addDays(k, 3)) !== ym) continue;
    for (const f of TOTALS) { const n = num(w[f]); if (n != null) t[f] = (t[f] || 0) + n; }
  }
  return t;
}
const total = (weeks, months, ym, f) => num(months[ym]?.[f]) ?? sums(weeks, ym)[f];

/** Every weekly photo taken inside this month, by day: [{ n, photo, from: { kind, key, slot } }]. */
export function fromWeeks(weeks, ym) {
  const out = [];
  for (let n = 1; n <= monthLength(ym); n++) {
    const day = `${ym}-${String(n).padStart(2, "0")}`, key = weekKey(day), slot = String(weekday(day)), photo = weeks[key]?.ph?.[slot];
    if (photo) out.push({ n, photo, from: { kind: "week", key, slot } });
  }
  return out;
}

const own = (kind, key, ph) => Object.fromEntries(Object.entries(ph || {}).filter(([, p]) => p).map(([slot, p]) => [slot, { ...p, from: { kind, key, slot } }]));

/** What the weekly bib shows. photos[slot].from = the recap the photo is kept on (where a crop is saved). */
export function weekView(weeks, key) {
  const s = weeks[key] || {}, out = { photos: own("week", key, s.ph), rest: s.rest || {}, num: s.num || weekNo(key) };
  for (const f of TOTALS) out[f] = show(num(s[f]));
  return out;
}
/** What the monthly bib shows: typed values first, else worked out from the weekly recaps. */
export function monthView(weeks, months, ym) {
  const s = months[ym] || {}, auto = fromWeeks(weeks, ym), photos = {};
  for (let i = 0; i < 4; i++) { const a = auto.find((x) => weekOfMonth(x.n) === i); if (a) photos[i] = { ...a.photo, from: a.from }; }
  Object.assign(photos, own("month", ym, s.ph));
  const days = new Set(auto.map((a) => a.n));
  for (const [n, on] of Object.entries(s.days || {})) if (on === true) days.add(+n); else if (on === false) days.delete(+n);
  const out = { photos, days, length: monthLength(ym), name: s.name || MONTHS[+ym.slice(5) - 1], win: s.win || "", goal: s.goal || "" };
  for (const f of TOTALS) {
    const a = total(weeks, months, ym, f), b = total(weeks, months, prevMonth(ym), f);
    out[f] = s[f] || show(a);
    out[`v${f}`] = s[`v${f}`] || (a != null && b != null ? (a >= b ? "+" : "−") + show(Math.abs(a - b)) : "");
  }
  return out;
}
export const viewOfRecap = (kind, weeks, months, key) => (kind === "week" ? weekView(weeks, key) : monthView(weeks, months, key));

/** The box a photo taken on `day` belongs in on this recap, or null when it's from another week or month (or undated). */
export function slotFor(kind, key, day) {
  if (!day || keyOf(kind, day) !== key) return null;
  return String(kind === "week" ? weekday(day) : weekOfMonth(+day.slice(8)));
}
/** Where many photos go: dated ones take their own box first, then the rest fill the empty boxes in order.
 *  days = each photo's date or null, taken = boxes already filled. → a box per photo, null = no room. */
export function placeAll(kind, key, days, taken) {
  const used = new Set(taken), out = days.map(() => null);
  days.forEach((d, i) => { const s = slotFor(kind, key, d); if (s != null && !used.has(s)) { used.add(s); out[i] = s; } });
  out.forEach((s, i) => { if (s != null) return; const free = SLOTS[kind].find((x) => !used.has(x)); if (free != null) { used.add(free); out[i] = free; } });
  return out;
}

/** The day a camera wrote into a JPEG (EXIF DateTimeOriginal) as YYYY-MM-DD, or null. `buf` = the file's first 128 KB. */
export function photoDay(buf) {
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return null;
    for (let o = 2; v.getUint8(o) === 0xff; o += 2 + v.getUint16(o + 2)) {
      if (v.getUint16(o) !== 0xffe1 || v.getUint32(o + 4) !== 0x45786966) continue; // APP1 is also used for XMP: only "Exif"
      const t = o + 10, le = v.getUint16(t) === 0x4949;
      const u2 = (p) => v.getUint16(t + p, le), u4 = (p) => v.getUint32(t + p, le);
      const find = (d, tag) => { for (let i = 0; i < u2(d); i++) if (u2(d + 2 + i * 12) === tag) return u4(d + 10 + i * 12); return null; };
      const exif = find(u4(4), 0x8769), at = exif && find(exif, 0x9003);
      if (!at) return null;
      let s = "";
      for (let i = 0; i < 10; i++) s += String.fromCharCode(v.getUint8(t + at + i));
      const [y, m, d] = s.split(":").map(Number), date = new Date(y, m - 1, d);
      return y > 1990 && date.getMonth() === m - 1 && date.getDate() === d ? iso(date) : null;
    }
  } catch (_) { /* not a photo we can read a date from */ }
  return null;
}

// Dragging a photo inside its box: how far the crop moves (0–1), or the same place when there's nothing to spare.
export function drag(v, moved, full, view) {
  const room = full - view;
  return room < 1 ? v : Math.min(1, Math.max(0, v - moved / room));
}
