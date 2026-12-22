// One day on the Mood page (#mood/day/<date>): the personal rating, the check-in's tags and note, that day's entries and
// what else was logged. The face saves at once; tags and note wait for Done, and are kept on this device until then.
import { MOODS, isMood } from "../../logic/mood.js";
import { CONTEXT, NOTE_MAX, contextOf, moodHash } from "../../logic/moodview.js";
import { viewOnly } from "../../core/owner.js";
import { $, esc, today, addDays } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { face } from "../../core/face.js";
import { rowHtml } from "../diary/entryrow.js";
import { cameFrom } from "../diary/trail.js";
import { H, pid, own, otherName, days, entryOn, pagesOn, longDay, faces, madeOf, dayFacts, rate, saveContext, one } from "./moodstate.js";
import { renderPage } from "./moodpage.js";

// The open check-in: { pid, date, tags, note, edit (open though something's saved), typed }. Unsaved ones are kept per day.
let f = null, saving = false;
const key = (d, who = pid()) => `journal-mood-draft-${who}-${d}`;
const kept = (d) => { try { return JSON.parse(sessionStorage.getItem(key(d)) || "null"); } catch (_) { return null; } };
const keep = () => { try { sessionStorage.setItem(key(f.date, f.pid), JSON.stringify({ tags: f.tags, note: f.note })); } catch (_) {} };
const drop = (d) => { try { sessionStorage.removeItem(key(d)); } catch (_) {} };
export const resetDay = () => { f = null; };
/** Typing a note right now (on this day): a redraw would take the caret away. */
export const dayBusy = (d = f?.date) => !!f && f.pid === pid() && f.date === d && document.activeElement?.id === "mdNote";

function form(d) {
  if (f && f.pid === pid() && f.date === d) { if (!f.typed) Object.assign(f, saved(d)); return f; }
  const draft = kept(d);
  f = { pid: pid(), date: d, ...saved(d), ...(draft || {}), typed: !!draft, edit: !!draft };
  return f;
}
const saved = (d) => { const c = contextOf(entryOn(d)); return { tags: c.moodTags, note: c.moodNote }; };

export function renderDay(d) {
  const t = today(), m = days()[d], e = entryOn(d), ctx = contextOf(e), has = !!(ctx.moodTags.length || ctx.moodNote), pages = pagesOn(d), mine = own(), x = mine ? form(d) : null;
  const back = /^#mood(\/|$)/.test(cameFrom()) && !cameFrom().startsWith("#mood/day") ? cameFrom() : moodHash("month", d, t);
  const inDiary = cameFrom() === "#diary" || cameFrom() === "#", where = inDiary ? "Journal" : /year/.test(back) ? "year" : /week/.test(back) ? "week" : "month";
  const editing = mine && (x.edit || !has);
  return `<a class="dy-back" href="${esc(inDiary ? "#diary" : back)}" data-back><span aria-hidden="true">←</span> Back to ${where}</a>
    <section class="dy-card2 mo-daycard" aria-labelledby="mdDayT"><div class="dy-sechead"><h2 id="mdDayT">${esc(longDay(d))}${d.slice(0, 4) === t.slice(0, 4) ? "" : ` ${d.slice(0, 4)}`}</h2>${d === t ? `<span class="note">Today</span>` : `<a class="dy-link" href="${moodHash("day", t, t)}" data-swap>Today <span aria-hidden="true">→</span></a>`}</div>
      ${mine ? faces(m?.rating ?? null, "data-rate") : `<div class="mnow">${face(m?.rating ?? null, 40)}<strong${m?.rating ? "" : ' class="unrated"'}>${m?.rating ? MOODS[m.rating].label : "No personal rating"}</strong></div>`}
      ${madeOf(m) ? `<p class="note">The day counts as ${one(m.avg)}. ${esc(madeOf(m))}.</p>` : ""}
      ${editing ? `<div class="mo-form"><p id="mdTagsT">What shaped the day? <small>Optional</small></p><div class="mo-dates" role="group" aria-labelledby="mdTagsT">${CONTEXT.map((c) => `<button type="button" class="mo-chip" data-ctx="${c}" aria-pressed="${x.tags.includes(c)}">${c}</button>`).join("")}</div>
          <label for="mdNote">A note <small>Optional</small></label><textarea id="mdNote" rows="3" maxlength="${NOTE_MAX}" placeholder="What would you like to remember?">${esc(x.note)}</textarea>
          ${otherName() ? `<p class="note">${esc(otherName())} can see these too. Only you can change them.</p>` : ""}
          <p class="dy-err" id="mdMsg" role="alert"></p>
          <div class="actions"><button type="button" class="primary" data-ctxsave>Done</button>${has ? `<button type="button" data-ctxcancel>Cancel</button>` : ""}</div></div>`
        : has ? `<div class="mo-saved">${ctx.moodTags.length ? `<p class="note">${esc(ctx.moodTags.join(" · "))}</p>` : ""}${ctx.moodNote ? `<p class="mo-note">${esc(ctx.moodNote).replace(/\n/g, "<br>")}</p>` : ""}${mine ? `<button type="button" class="dy-link" data-ctxedit>Edit reflection</button>` : ""}</div>` : ""}
      ${mine ? "" : viewOnly(pid(), "mood")}</section>
    ${pages.length ? `<section class="dy-rows" aria-label="Entries that day">${pages.map((p) => rowHtml(p)).join("")}</section>` : ""}
    ${mine ? `<button type="button" class="dy-link" data-writeday="${d}">${ico("pen")} ${pages.length ? "Write another entry" : "Write an entry for this day"}</button>` : ""}
    ${factsHtml(d, e)}
    <nav class="mo-steps" aria-label="Other days"><a class="btn" href="${moodHash("day", addDays(d, -1), t)}" data-swap data-step="prev">‹ Previous day</a>${d < t ? `<a class="btn" href="${moodHash("day", addDays(d, 1), t)}" data-swap data-step="next">Next day ›</a>` : `<span class="btn" aria-disabled="true">Next day ›</span>`}</nav>`;
}

function factsHtml(d, e) {
  const g = dayFacts()[d] || {}, did = [];
  if (e.run) did.push(["pulse", `Ran ${e.run.km} km${e.run.secs ? ` in ${Math.round(e.run.secs / 60)} min` : ""}${e.run.hr ? `, ${e.run.hr} bpm` : ""}`]);
  else if (e.minutes > 0) did.push(["pulse", `${e.minutes} min exercise`]);
  if (typeof e.weight === "number") did.push(["scale", `Weighed ${e.weight} kg`]);
  if (g.habitsDue) did.push(["ok", `${g.habitsDone} of ${g.habitsDue} habits`]);
  if (g.move) did.push(["next", "Did a Next Move"]);
  if (e.note) did.push(["note", e.note]);
  return did.length ? `<section class="dy-sec" aria-labelledby="mdAlso"><h3 class="dy-h2" id="mdAlso">Also logged</h3><ul class="fdid">${did.map(([i, s]) => `<li><span aria-hidden="true">${ico(i)}</span>${esc(s)}</li>`).join("")}</ul></section>` : "";
}

// ---------- events (from moodpage.js) ----------
export function dayClick(ev) {
  const b = ev.target.closest("[data-rate], [data-ctx], [data-ctxsave], [data-ctxcancel], [data-ctxedit], [data-writeday]"); if (!b) return false;
  if (b.dataset.writeday) { H.seed(b.dataset.writeday); location.hash = "#diary/write"; return true; }
  if (!own() || !f) return true;
  if (b.dataset.rate) { if (isMood(+b.dataset.rate)) rate(f.date, +b.dataset.rate).catch(() => {}); return true; }
  if (b.dataset.ctx) {
    const c = b.dataset.ctx, on = !f.tags.includes(c);
    f.tags = on ? [...f.tags, c] : f.tags.filter((x) => x !== c); f.typed = f.edit = true; keep();
    b.setAttribute("aria-pressed", on); return true;
  }
  if ("ctxedit" in b.dataset) { f.edit = true; renderPage(); $("mdNote")?.focus(); return true; }
  if ("ctxcancel" in b.dataset) { drop(f.date); f = null; renderPage(); return true; }
  done(b); return true;
}
export function dayInput(ev) { if (ev.target.id !== "mdNote" || !f) return; f.note = ev.target.value; f.typed = f.edit = true; keep(); }
async function done(b) {
  if (saving) return;
  saving = true; b.disabled = true;
  const at = f;
  if (document.activeElement?.id === "mdNote") document.activeElement.blur(); // iPhones leave the caret in the box: the saved card must be able to show
  try { await saveContext(at.date, at.tags, at.note); drop(at.date); if (f === at) f = null; renderPage(); setTimeout(() => { if (document.activeElement === document.body) $("mood").querySelector("[data-ctxedit]")?.focus({ preventScroll: true }); }, 60); }
  catch (_) { b.disabled = false; const el = $("mdMsg"); if (el) el.textContent = "Not saved. What you wrote is still here: try Done again."; }
  finally { saving = false; }
}
