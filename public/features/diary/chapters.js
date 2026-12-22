// Dearly's chapters (decision 06, Retention): #diary/chapters = Year in Review (each year's months with a count, the
// current year marked "so far"), #diary/chapters/YYYY-MM = that month's chapter, and, for your own diary, "Reminders and
// hidden memories" (the optional Today card, and the dates you hid from lookbacks, each opening the original).
// Built from the lookback list (hidden entries left out, logic/retention.js); nothing is copied or stored. Weekly
// reflection (decision 05) stays its own card on the dashboard.
import { esc, fmt, today } from "../../core/util.js";
import { titleOf, preview, prettyDate } from "../../logic/diary.js";
import { chapters, chapterOf, cleanRetention, memoryState } from "../../logic/retention.js";
import { toast } from "../../core/toast.js";
import { $ } from "../../core/util.js";
import { S, pid, ro, person } from "./state.js";

const monthName = (m, year = true) => fmt(`${m}-01`, { month: "long", ...(year ? { year: "numeric" } : {}) });
const mineVisible = () => S.lookback().filter((e) => e.person === pid());

export function renderChapters(month) {
  const host = $("diary"), t = today(), who = person()?.name || "";
  const state = memoryState(S.retention.memoryDoc(pid()));
  const top = `<div class="fdtop"><a class="dy-back" href="${month ? "#diary/chapters" : "#diary"}" data-dy="back"><span aria-hidden="true">←</span> Back</a></div>`;
  if (!S.ready || !state.known) { host.innerHTML = `${top}<section class="panel paper"><p class="note" role="status">${S.ready ? "Checking which memories can be shown…" : "Opening…"}</p></section>`; return; }
  if (month) {
    const ch = chapterOf(mineVisible(), month, t);
    host.innerHTML = `${top}<section class="panel paper dy-chapter" aria-labelledby="dyChTitle" data-title="Chapter">
      <p class="eyebrow">Dearly · chapter</p><h2 id="dyChTitle">${esc(monthName(month))}</h2>
      ${ch ? `<p class="note">${ch.count} ${ch.count === 1 ? "memory" : "memories"}${month === t.slice(0, 7) ? ", so far this month" : ""}.</p>
        <div class="dy-otdlist">${ch.entries.map((e) => `<a class="dy-otditem" href="#diary/read/${esc(e.id)}"><small>${esc(prettyDate(e.date).date)}</small><b>${esc(titleOf(e))}</b><span>${esc(preview(e, 110))}</span></a>`).join("")}</div>`
        : `<p class="note">No memories to show for this month.</p>`}
    </section>`;
    return;
  }
  const ys = chapters(mineVisible(), t);
  host.innerHTML = `${top}<section class="panel paper dy-years" aria-labelledby="dyYrTitle" data-title="Year in Review">
      <p class="eyebrow">Dearly</p><h2 id="dyYrTitle">${ro() ? `${esc(who)}'s life in chapters` : "Your life in chapters"}</h2>
      ${ys.length ? ys.map((y) => `<div class="dy-year"><h3>${esc(y.year)}${y.partial ? " so far" : ""}</h3>
        <p class="note">${y.partial ? `Through ${esc(fmt(t, { day: "numeric", month: "long" }))} · ` : ""}${y.count} ${y.count === 1 ? "memory" : "memories"} · only months with memories show</p>
        <ul class="dy-months">${y.months.map((m) => `<li><a href="#diary/chapters/${esc(m.month)}"><b>${esc(monthName(m.month, false))}</b><span>${m.count} ${m.count === 1 ? "memory" : "memories"}</span></a></li>`).join("")}</ul></div>`).join("")
        : `<p class="note">${ro() ? "No memories to show." : "No chapters yet. Each month you write in becomes one."}</p>`}
    </section>
    ${ro() ? "" : settingsHtml(state)}`;
}

// Your own: the optional Today card, and the memories you hid (dates only), each opening the original to read or show again.
function settingsHtml(state) {
  const rp = S.retention.prefs(), r = cleanRetention(rp.raw);
  const hidden = S.list.filter((e) => e.person === pid() && !e.deleted && state.hidden.has(e.id)).sort((a, b) => b.date.localeCompare(a.date));
  return `<section class="panel dy-hidset" aria-labelledby="dyHidTitle" data-title="Reminders and hidden memories">
    <h2 id="dyHidTitle">Reminders and hidden memories</h2>
    <h3>On Today</h3>
    <p class="note">One optional card on Today: a memory from this day in an earlier year, or a habit milestone. No notifications, nothing to catch up on.</p>
    <button type="button" class="chip" data-dy="remind" aria-pressed="${r.reminders}"${rp.ready ? "" : " disabled"}>${r.reminders ? "On: memories and milestones on Today" : "Off: turn on memories and milestones"}</button>
    <h3>Hidden memories</h3>
    <p class="note">Hidden memories don't come back in On this day, chapters, Mood, the Calendar or Today. They stay in your diary and the household backup${S.people().length > 1 ? `, and ${esc(S.people().find((p) => p.id !== pid())?.name || "the other person")} can still read them there` : ""}.</p>
    ${hidden.length ? `<ul class="dy-hidlist">${hidden.map((e) => `<li><a href="#diary/read/${esc(e.id)}">${esc(prettyDate(e.date).date)}</a></li>`).join("")}</ul>` : `<p class="note">None hidden.</p>`}
  </section>`;
}

// ---------- hide from lookbacks (from the reading view) and the reminders switch ----------
const busy = new Set();
export async function setHide(id, hide) {
  if (busy.has(id)) return;
  busy.add(id);
  try {
    const out = await S.retention.save(hide ? { hide: id } : { unhide: id });
    if (out.saved) toast(hide ? "Hidden from lookbacks. It's still here in your diary." : "It can come back in lookbacks again.",
      hide ? { action: { label: "Undo", run: () => setHide(id, false) } } : {});
  } catch (e) {
    toast(hide ? "Couldn't save that. It stays hidden on this phone for now." : "Couldn't save that. It stays hidden for now.",
      { kind: "error", action: { label: "Try again", run: () => setHide(id, hide) } });
  } finally { busy.delete(id); }
}
export const actions = {
  async remind(b) {
    const on = b.getAttribute("aria-pressed") !== "true";
    b.disabled = true;
    try { await S.retention.save({ reminders: on }); toast(on ? "Memories and milestones can show on Today." : "Today won't show memories or milestones."); }
    catch (_) { toast("Couldn't save that. Try again.", { kind: "error" }); b.disabled = false; }
  },
};
