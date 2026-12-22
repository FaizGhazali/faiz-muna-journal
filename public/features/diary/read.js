// Dearly reading view (#diary/read/<id>): one entry with its photos, older / newer, favourite and delete.
import { doc, updateDoc } from "../../core/fs.js";
import { words, bodyText, titleOf, tagStats, showTags, neighbours, prettyDate, KEEP_DELETED_DAYS, holidayTags, hiddenHolidays, toggleHidden } from "../../logic/diary.js";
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
import { goBack, swapTo } from "./trail.js";

function paras(body) {
  return bodyText(body).split(/\n\s*\n/).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
}

const back = `<a class="dy-back" href="#diary" data-dy="back"><span aria-hidden="true">←</span> Back</a>`;

export function renderRead(id, photo = null) {
  const e = find(id), host = $("diary");
  if (!e || e.deleted) {
    host.innerHTML = `<div class="dy-top">${back}</div>
      <section class="panel"><p>${S.ready ? "This entry isn't here any more. It may have been deleted." : "Opening…"}</p></section>`;
    return;
  }
  const pd = prettyDate(e.date), { older, newer } = neighbours(mine(), id), own = canEdit(e.person);
  wantHolidays([e]);
  const fav = own ? `<button type="button" class="dy-act" data-dy="fav" aria-pressed="${!!e.fav}"><span aria-hidden="true">${e.fav ? "♥" : "♡"}</span> Favourite</button>` : e.fav ? `<span class="dy-act is-on"><span aria-hidden="true">♥</span> Favourite</span>` : "";
  host.innerHTML = `<div class="dy-top">${back}<span class="dy-topacts">${fav}${own ? `<a class="dy-act" href="#diary/edit/${esc(e.id)}">Edit</a>` : ""}</span></div>
    ${S.flash?.id === id ? `<p class="note dy-flash" role="status">${esc(S.flash.text)}</p>` : ""}
    <article class="dy-read" aria-labelledby="dyReadTitle">
      <p class="dy-eyebrow">${esc(e.title ? `${pd.day} ${pd.date}` : pd.day)}</p>
      <h2 class="dy-title" id="dyReadTitle">${esc(e.title || pd.date)}</h2>
      ${isMood(e.mood) ? `<p class="dy-rmood">${face(e.mood, 26)} ${MOODS[e.mood].word}</p>` : ""}
      ${tagsHtml(e, own)}
      <div class="dy-photos" id="dyPhotos"></div>
      <div class="dy-text">${paras(e.body)}</div>
      ${e.photoLabel && (e.photos || []).length ? `<p class="note dy-phlabel">Photo label: <b>${esc(e.photoLabel)}</b>, in the photos' names in OneDrive</p>` : ""}
      <p class="dy-meta">${[e.ai ? "Written with Dearly's helper, from your notes" : "", e.noStyle ? "Not used to learn your style" : "", `${words(bodyText(e.body))} words`].filter(Boolean).map(esc).join(" · ")}</p>
      ${own ? "" : viewOnly(e.person, "diary")}
    </article>
    <nav class="dy-nav" aria-label="More entries">
      ${older ? `<a href="#diary/read/${esc(older.id)}" data-swap><small>← Older</small>${esc(titleOf(older))}</a>` : "<span></span>"}
      ${newer ? `<a href="#diary/read/${esc(newer.id)}" data-swap class="r"><small>Newer →</small>${esc(titleOf(newer))}</a>` : "<span></span>"}
    </nav>
    ${lookbackHtml(e, own)}`;
  if ((e.photos || []).length) loadPhotos(e).then((ph) => {
    const box = $("dyPhotos"); if (!box || parseRoute().id !== id) return;
    box.innerHTML = ph.map((p) => `<button type="button" class="dy-photo" data-dy="zoom" aria-label="Show photo bigger">${photoBox(p, "large")}<span class="sr">Photo from this day</span></button>`).join("");
    fillPhotos(box);
    // Opened from the gallery: that photo, big, once.
    const at = photo && ph.findIndex((p) => p.id === photo), btn = at >= 0 && at !== null ? box.children[at] : null;
    if (btn && opened !== location.hash) { opened = location.hash; actions.zoom(btn); requestAnimationFrame(() => btn.scrollIntoView({ block: "center" })); }
  });
}
let opened = ""; // the gallery address already opened big, so a redraw doesn't do it again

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
    ${own ? `<p class="note">${hidden ? "Hidden from On this day, chapters, Mood, the Calendar and Today." : "Hiding keeps it out of On this day, chapters, Mood, the Calendar and Today."} The entry stays in your diary and the household backup.</p>
      <button type="button" class="mini danger" data-dy="del">Delete entry</button>` : ""}</div>`;
}

// ---------- events (dispatched from diaryui.js) ----------
export const actions = {
  back(b, ev) { ev.preventDefault(); goBack(b.getAttribute("href")); },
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
    swapTo(next ? `#diary/read/${next.id}` : "#diary"); // Back never returns to the deleted one
    await S.commit(() => updateDoc(doc(S.diaryCol, id), { deleted: e.deleted }), "Moved to Recently deleted. You can restore it from AI & privacy.");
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
