// A small, tested iCalendar reader for the holiday check (tools/holidays.mjs). Runs in Node only, never in the app.
// It accepts only what a public holiday feed needs and sends everything else to review instead of guessing:
// lines are unfolded, text unescaped, all-day DATE values with an exclusive DTEND read, duplicate UIDs reduced to
// the newest revision (SEQUENCE, then LAST-MODIFIED), cancellations removed. Recurrence rules, date-times and
// multi-day spans are rejected for review. HTML, empty or truncated input fails closed (throws).
export const MAX_BYTES = 2_000_000;
export const MAX_EVENTS = 5000;

export class IcsError extends Error {}

const unescape = (v) => v.replace(/\\([\\;,nN])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
const dayAfter = (d) => { const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8) + 1)); return t.toISOString().slice(0, 10).replaceAll("-", ""); };
const iso = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

export function parseIcs(text) {
  if (typeof text !== "string" || !text.trim()) throw new IcsError("empty response");
  if (text.length > MAX_BYTES) throw new IcsError("response too large");
  const t = text.replace(/^﻿/, "");
  if (/^\s*</.test(t)) throw new IcsError("got HTML, not a calendar");
  const lines = t.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  if (lines[0].trim() !== "BEGIN:VCALENDAR") throw new IcsError("not a calendar");
  if (!lines.some((l) => l.trim() === "END:VCALENDAR")) throw new IcsError("calendar is cut off");
  const byUid = new Map(), rejects = [], cancelled = new Set();
  let cur = null, count = 0;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line === "BEGIN:VEVENT") { cur = { props: {} }; continue; }
    if (line === "END:VEVENT") {
      if (!cur) throw new IcsError("unbalanced event");
      if (++count > MAX_EVENTS) throw new IcsError("too many events");
      take(cur.props, byUid, rejects, cancelled);
      cur = null; continue;
    }
    if (!cur) continue;
    const m = /^([A-Za-z-]+)((?:;[^:]*)?):(.*)$/.exec(line);
    if (!m) continue;
    const name = m[1].toUpperCase(), params = m[2].toUpperCase();
    if (!(name in cur.props)) cur.props[name] = { params, value: m[3] };
  }
  if (cur) throw new IcsError("calendar is cut off inside an event");
  for (const u of cancelled) byUid.delete(u);
  return { events: [...byUid.values()].sort((a, b) => a.date.localeCompare(b.date) || a.uid.localeCompare(b.uid)), rejects, cancelled: [...cancelled], count };
}

function take(p, byUid, rejects, cancelled) {
  const uid = p.UID?.value || "";
  const summary = unescape(p.SUMMARY?.value || "").trim();
  if (!uid) { rejects.push({ uid: "", summary, reason: "no UID" }); return; }
  if ((p.STATUS?.value || "").toUpperCase() === "CANCELLED") { cancelled.add(uid); return; }
  if (p.RRULE || p.RDATE || p.EXDATE) { rejects.push({ uid, summary, reason: "repeat rule (not supported, check by hand)" }); return; }
  const s = p.DTSTART, e = p.DTEND;
  if (!s || !/VALUE=DATE(?!-)/.test(s.params) || !/^\d{8}$/.test(s.value)) { rejects.push({ uid, summary, reason: "not an all-day date" }); return; }
  if (e && (!/VALUE=DATE(?!-)/.test(e.params) || !/^\d{8}$/.test(e.value))) { rejects.push({ uid, summary, reason: "end isn't an all-day date" }); return; }
  if (e && e.value !== dayAfter(s.value)) { rejects.push({ uid, summary, reason: "spans more than one day" }); return; }
  const ev = { uid, date: iso(s.value), summary, description: unescape(p.DESCRIPTION?.value || "").trim(),
    sequence: Number(p.SEQUENCE?.value || 0) || 0, modified: p["LAST-MODIFIED"]?.value || "" };
  const old = byUid.get(uid);
  if (!old || ev.sequence > old.sequence || (ev.sequence === old.sequence && ev.modified > old.modified)) byUid.set(uid, ev);
}
