// Mood on Dearly's Journal: "How do you feel?" for the picked day (#moodCard) and the reflection in Health and
// reflections (#reflectCard). The Mood page (#mood) is moodpage.js, one of its days moodday.js, shared bits moodstate.js.
// Each person rates their own day (1 to 5), saved as `mood` on entries/{person}_{date}. A mood picked on a diary entry
// counts too: the day's mood is the average of every mood given that day (dayMoods in logic/mood.js).
import { isMood } from "../../logic/mood.js";
import { reflections, pickReflection } from "../../logic/reflect.js";
import { moodHash } from "../../logic/moodview.js";
import { face } from "../../core/face.js";
import { viewOnly } from "../../core/owner.js";
import { $, esc, today } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { keepFocus } from "../diary/trail.js";
import { H, pid, own, days, moods, diaryOf, dayFacts, faces, madeOf, entryOn, rate } from "./moodstate.js";
import { initMoodPage, renderPage, resetMoodPage } from "./moodpage.js";

let lastPid = null, skip = 0;

export function initMood(opts) {
  Object.assign(H, opts);
  $("reflectCard").addEventListener("click", (ev) => { if (ev.target.closest("[data-another]")) { skip++; renderReflect(); $("reflectCard").querySelector("[data-another]")?.focus(); } });
  $("moodCard").addEventListener("click", (ev) => { const b = ev.target.closest("[data-mood]"); if (b) rate(H.day(), +b.dataset.mood).catch(() => {}); });
  initMoodPage({ cards, reflectHtml });
}

// Called when entries, diary, habits, the picked day or the selected person change.
export function refreshMood() {
  if (!H.people().length || !pid()) return;
  if (pid() !== lastPid) { lastPid = pid(); skip = 0; resetMoodPage(); }
  keepFocus($("moodCard"), renderCard);
  renderReflect();
  renderPage();
}

function renderCard() {
  const d = H.day(), t = today(), m = days()[d], entry = entryOn(d), more = !!(entry.moodNote || entry.moodTags?.length);
  $("moodCard").innerHTML = `<div class="dy-sechead"><h2>${d === t ? (own() ? "How do you feel?" : "Today's mood") : own() ? "How did you feel?" : "That day's mood"}</h2><a class="dy-link" href="#mood">Trends <span aria-hidden="true">→</span></a></div>
    ${own() ? faces(m?.rating ?? null, "data-mood") : `<div class="mnow">${face(m ? Math.round(m.avg) : null, 40)}<strong${m ? "" : ' class="unrated"'}>${m ? m.avg.toFixed(1) + " / 5" : "Not rated"}</strong></div>${viewOnly(pid(), "mood")}`}
    ${madeOf(m) || (own() && (m || more)) ? `<p class="dy-moodfoot">${madeOf(m) ? `<span>${esc(madeOf(m))}</span>` : ""}${own() && (m || more) ? `<a class="dy-link" href="${moodHash("day", d, t)}">${more ? "See your check-in" : "Add tags or a note"}</a>` : ""}</p>` : ""}`;
}

// The reflection cards for this person, from logic/reflect.js.
const cards = () => reflections({ map: moods(), diary: diaryOf(), facts: dayFacts(), today: today() });
const ICON = { comfort: "heart", past: "story", bright: "sun", trend: "trend", pattern: "search", streak: "pen", month: "calendar", empty: "sprout" };
function reflectHtml(c, h = "h4") {
  const go = [c.entry ? `<a class="dy-link" href="#diary/read/${esc(c.entry)}">Read entry</a>` : "", c.date ? `<a class="dy-link" href="#mood/day/${esc(c.date)}">See the day</a>` : ""].join("");
  return `<article class="rcard" style="--rc:${isMood(c.mood) ? `var(--m${c.mood})` : "var(--line)"}">
    <div class="rhead"><span class="ricon" aria-hidden="true">${ico(ICON[c.kind] || "thought")}</span><${h} class="rtitle">${esc(c.title)}</${h}>${isMood(c.mood) ? face(c.mood, 22) : ""}</div>
    <p class="rtext">${esc(c.text)}</p>${go ? `<div class="rgos">${go}</div>` : ""}</article>`;
}
function renderReflect() {
  // Journal shows On this day itself, right above: not twice.
  const all = cards().filter((x) => !(x.kind === "past" && x.entry && x.date?.slice(5) === today().slice(5))), c = pickReflection(all, today(), pid(), skip);
  $("reflectCard").innerHTML = `<div class="hhead"><p class="eyebrow">Reflect</p>${all.length > 1 ? `<button type="button" class="mini" data-another>Another</button>` : ""}</div>
    ${c ? reflectHtml(c, "h3") : ""}`;
}
