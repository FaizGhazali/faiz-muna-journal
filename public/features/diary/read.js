// Dearly reading view (#diary/read/<id>): one entry with its photos, older / newer, favourite and delete.
import { doc, updateDoc } from "../../core/fs.js";
import { OPENING, words, bodyText, titleOf, tagStats, showTags, neighbours, prettyDate, KEEP_DELETED_DAYS, holidayTags, hiddenHolidays, toggleHidden } from "../../logic/diary.js";
import { MOODS, isMood } from "../../logic/mood.js";
import { face } from "../../core/face.js";
import { confirmDelete } from "../../core/confirm.js";
import { $, esc } from "../../core/util.js";
import { S, mine, find, parseRoute, holsOf, wantHolidays } from "./state.js";
import { toast } from "../../core/toast.js";
import { ico } from "../../core/icons.js";
import { regionName } from "../../logic/holidays.js";
import { regionOf } from "../../shell/holidays.js";
import { canEdit, viewOnly } from "../../core/owner.js";
import { loadPhotos } from "./data.js";
import { photoBox, fillPhotos, reconnect, retry } from "./photos.js";
import { memoryState } from "../../logic/retention.js";
import { calHash } from "../../logic/calendar.js";
import { setHide } from "./chapters.js";

function paras(body) {
  return bodyText(body).split(/\n\s*\n/).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
}

export function renderRead(id) {
  const e = find(id), host = $("diary");
  if (!e || e.deleted) {
    host.innerHTML = `<div class="fdtop"><a class="btn" href="#diary">← All memories</a></div>
      <section class="panel"><p>${S.ready ? "This entry isn't here any more. It may have been deleted." : "Opening…"}</p></section>`;
    return;
  }
  const pd = prettyDate(e.date), { older, newer } = neighbours(mine(), id), own = canEdit(e.person);
  wantHolidays([e]);
  host.innerHTML = `<div class="fdtop dy-readtop"><a class="btn" href="#diary">← All memories</a>
      <span class="dy-pager">${newer ? `<a class="btn mini" href="#diary/read/${esc(newer.id)}" aria-label="Newer entry">← Newer</a>` : ""}${older ? `<a class="btn mini" href="#diary/read/${esc(older.id)}" aria-label="Older entry">Older →</a>` : ""}</span></div>
    <article class="panel paper dy-read" aria-labelledby="dyReadDate" data-title="Diary entry">
      <header class="dy-rhead">
        <div><p class="dy-day">${esc(pd.day)}</p><h2 class="dy-date" id="dyReadDate">${esc(pd.date)}</h2></div>
        <div class="dy-rside">${isMood(e.mood) ? `<span class="dy-rmood">${face(e.mood, 30)}<small>${MOODS[e.mood].word}</small></span>` : ""}
          ${own ? `<button type="button" class="dy-favbtn" data-dy="fav" aria-pressed="${!!e.fav}" aria-label="${e.fav ? "Remove from favourites" : "Add to favourites"}">${e.fav ? "★" : "☆"}</button>` : e.fav ? `<span class="dy-favbtn" aria-label="A favourite">★</span>` : ""}</div>
      </header>
      ${e.title ? `<h3 class="dy-title">${esc(e.title)}</h3>` : ""}
      <p class="dy-dear">${esc(OPENING)}</p>
      <div class="dy-text">${paras(e.body)}</div>
      <div class="dy-photos" id="dyPhotos"></div>
      ${e.photoLabel && (e.photos || []).length ? `<p class="note dy-phlabel">Photo label: <b>${esc(e.photoLabel)}</b>, in the photos' names in OneDrive</p>` : ""}
      ${tagsHtml(e, own)}
      <p class="dy-meta">${[e.ai ? "Written with Dearly's helper, from your notes" : "", e.noStyle ? "Not used to learn your style" : "", `${words(bodyText(e.body))} words`].filter(Boolean).map(esc).join(" · ")}</p>
      ${own ? `<div class="actions" id="dyReadActs"><a class="btn" href="#diary/edit/${esc(e.id)}">Edit</a><button type="button" data-dy="del">Delete</button></div>` : viewOnly(e.person, "diary")}
      ${lookbackHtml(e, own)}
      ${S.flash?.id === id ? `<p class="note dy-flash" role="status">${esc(S.flash.text)}</p>` : ""}
    </article>
    <nav class="dy-nav" aria-label="More entries">
      ${older ? `<a href="#diary/read/${esc(older.id)}"><small>Older</small>${esc(titleOf(older))}</a>` : "<span></span>"}
      ${newer ? `<a href="#diary/read/${esc(newer.id)}" class="r"><small>Newer</small>${esc(titleOf(newer))}</a>` : "<span></span>"}
    </nav>`;
  if ((e.photos || []).length) loadPhotos(e).then((ph) => {
    const box = $("dyPhotos"); if (!box || parseRoute().id !== id) return;
    box.innerHTML = ph.map((p) => `<button type="button" class="dy-photo" data-dy="zoom" aria-label="Show photo bigger">${photoBox(p, "large")}<span class="sr">Photo from this day</span></button>`).join("");
    fillPhotos(box);
  });
}

// The writer's tags, then that day's public holidays in their region: tap one to see every entry on it; the writer can take
// one off (✕, with Undo) and put it back. Only the take-offs are saved (hideHol); the holidays themselves never are.
function tagsHtml(e, own) {
  const tags = (e.tags || []).length ? showTags(e.tags, tagStats(mine())) : [], rows = holsOf(e), hols = holidayTags(e, rows);
  const hidden = own ? hiddenHolidays(e, rows) : [];
  if (!tags.length && !hols.length && !hidden.length) return "";
  const where = regionName(regionOf(e.person));
  return `<p class="dy-tags">${tags.map((t) => `<button type="button" class="linkbtn" data-dy="tag" data-tag="${esc(t)}">#${esc(t)}</button>`).join("")}
    ${hols.map((h) => `<span class="dy-hol${h.provisional ? " is-prov" : ""}">
      <button type="button" class="linkbtn" data-dy="hol" data-hol="${esc(h.key)}" title="Public holiday in ${esc(where)}${h.provisional ? ", not yet confirmed" : ""}">${ico("calendar")}<span class="sr">Public holiday: </span>${esc(h.tag)}${h.provisional ? `<span class="sr"> (not yet confirmed)</span>` : ""}</button>
      ${own ? `<button type="button" class="dy-holx" data-dy="holoff" data-id="${esc(h.id)}" aria-label="Take the ${esc(h.tag)} tag off this entry">✕</button>` : ""}</span>`).join("")}</p>
    ${hidden.length ? `<p class="note dy-holback">Holiday tag taken off: ${hidden.map((r) => `<button type="button" class="linkbtn" data-dy="holon" data-id="${esc(r.id)}">Put ${esc(r.title)} back</button>`).join(" · ")}</p>` : ""}`;
}
async function setHidden(id, hide) {
  const eid = parseRoute().id, e = find(eid); if (!e || !canEdit(e.person)) return;
  const before = e.hideHol || [], next = toggleHidden(before, id, hide), title = holsOf(e).find((r) => r.id === id)?.title || "Holiday";
  const write = (v) => S.commit(() => updateDoc(doc(S.diaryCol, eid), { hideHol: v, updated: Date.now() }));
  e.hideHol = next; renderRead(eid);
  await write(next);
  toast(hide ? `${title} tag taken off.` : `${title} tag is back.`, { action: { label: "Undo", run: () => { const x = find(eid); if (x) { x.hideHol = before; if (parseRoute().id === eid) renderRead(eid); } write(before); } } });
}

// Revisit the day in the Calendar, and (your own) hide it from lookbacks or let it come back (decision 06). Hiding stops it
// resurfacing; the entry itself stays here, in the household backup, and readable by the family as before.
function lookbackHtml(e, own) {
  const hidden = memoryState(S.retention.memoryDoc(e.person)).hidden.has(e.id);
  return `<div class="dy-look"><a class="btn mini" href="${esc(calHash(e.date))}">${ico("calendar")} Revisit in Calendar</a>
    ${own ? `<button type="button" class="mini" data-dy="${hidden ? "unhide" : "hide"}" aria-pressed="${hidden}">${hidden ? "Show in lookbacks again" : "Hide from lookbacks"}</button>` : ""}
    ${own ? `<p class="note">${hidden ? "Hidden from On this day, chapters, Mood, the Calendar and Today." : "Hiding keeps it out of On this day, chapters, Mood, the Calendar and Today."} The entry stays in your diary and the household backup.</p>` : ""}</div>`;
}

// ---------- events (dispatched from diaryui.js) ----------
export const actions = {
  async hide() { const e = find(parseRoute().id); if (e && canEdit(e.person)) await setHide(e.id, true); },
  async unhide() { const e = find(parseRoute().id); if (e && canEdit(e.person)) await setHide(e.id, false); },
  async fav() {
    const id = parseRoute().id, e = find(id); if (!e || !canEdit(e.person)) return;
    e.fav = !e.fav; renderRead(id);
    await S.commit(() => updateDoc(doc(S.diaryCol, id), { fav: e.fav, updated: Date.now() }));
  },
  async del() {
    const id = parseRoute().id, e = find(id); if (!e || !canEdit(e.person)) return;
    const n = (e.photos || []).length;
    const ok = await confirmDelete({ title: `Delete "${titleOf(e)}"?`, yes: "Delete entry", note: `You can bring it back from Recently deleted (AI & privacy) for ${KEEP_DELETED_DAYS} days.`,
      body: `<p>The entry for ${esc(prettyDate(e.date).date)}${n ? `, with its ${n} photo${n === 1 ? "" : "s"},` : ""} moves to Recently deleted.</p>` });
    if (!ok) return;
    const { older, newer } = neighbours(mine(), id), next = older || newer;
    e.deleted = Date.now();
    S.flash = { id: next?.id || null, text: "Moved to Recently deleted. You can restore it from AI & privacy." };
    location.hash = next ? `#diary/read/${next.id}` : "#diary";
    await S.commit(() => updateDoc(doc(S.diaryCol, id), { deleted: e.deleted }));
  },
  // Bigger: the whole photo (the original from OneDrive, kept on this phone once opened); smaller again: the preview.
  zoom(b, ev) {
    if (ev?.target.closest("[data-dy=odconnect], [data-dy=odretry]")) return;
    const big = b.classList.toggle("big"), box = b.querySelector(".ph[data-ph]");
    if (box && big && box.dataset.size !== "full") { box.dataset.size = "full"; box.classList.remove("is-on"); fillPhotos(b); }
  },
  odconnect: () => reconnect(),
  odretry: () => retry($("dyPhotos")),
  holoff(b) { return setHidden(b.dataset.id, true); },
  holon(b) { return setHidden(b.dataset.id, false); },
};
