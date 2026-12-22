// One diary entry as a row: its face, date, title, first lines, tags and cover. Used by Journal, Memories and Mood.
import { titleOf, preview, tagStats, showTags, holidayTags } from "../../logic/diary.js";
import { MOODS, isMood } from "../../logic/mood.js";
import { face } from "../../core/face.js";
import { esc, fmt } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { holsOf, mine } from "./state.js";
import { coverHtml } from "./photos.js";

export const shortDate = (d) => fmt(d, { day: "numeric", month: "short", year: "numeric" });
export const favMark = (e) => (e.fav ? ` <span class="dy-heart"><span aria-hidden="true">♥</span><span class="sr">Favourite</span></span>` : "");
// A public holiday tag: a sky chip with the calendar icon; dashed while the date isn't confirmed yet.
export const holChip = (h) => `<span class="dy-hol${h.provisional ? " is-prov" : ""}" title="Public holiday${h.provisional ? ", not yet confirmed" : ""}">${ico("calendar")}<span class="sr">Public holiday: </span>${esc(h.tag)}${h.provisional ? `<span class="sr"> (not yet confirmed)</span>` : ""}</span>`;

// The writer's tags, then the day's public holidays (worked out, see holidayTags() in logic/diary.js).
function tagsHtml(e) {
  const own = (e.tags || []).length ? showTags(e.tags, tagStats(mine())) : [], hols = holidayTags(e, holsOf(e));
  return own.length || hols.length ? `<p class="dy-tags">${own.map((t) => `<span>#${esc(t)}</span>`).join("")}${hols.map(holChip).join("")}</p>` : "";
}
export const rowHtml = (e, { tags = false } = {}) => `<a class="dy-row" href="#diary/read/${esc(e.id)}">
    <span class="dy-rface">${isMood(e.mood) ? `${face(e.mood, 32)}<span class="sr">${MOODS[e.mood].label}</span>` : `<span class="dy-noface" aria-hidden="true">${ico("book")}</span>`}</span>
    <span class="dy-rtext"><small>${esc(shortDate(e.date))}${favMark(e)}</small><b>${esc(titleOf(e))}</b><span class="dy-rprev">${esc(preview(e, 120))}</span>${tags ? tagsHtml(e) : ""}</span>
    ${e.cover || e.coverPhoto ? coverHtml(e) : ""}</a>`;
