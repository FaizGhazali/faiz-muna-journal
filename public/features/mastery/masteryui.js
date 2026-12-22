// Mastery, a section of Grow → Pursuits (built 20 Dec 2026): #mastery lists the universes, #mastery/<id> is one universe:
// rank and XP, what's up next, each step's items with a tick, rating and note, badges, and your own items added to a step.
// Two kinds of universe: the guide's own (data in code, universes.js, never changed here) and the ones the family makes in
// the app (worlds.js, masteryWorlds, shared by both: "Make a universe", then its steps and what's in them, typed one at a
// time or pasted as a list). XP, ranks and badges are worked out in logic/mastery.js. Progress is always the signed-in
// person's own and follows them to any phone: prefs/{person}.mastery. The other person's rank shows as one line.
import { UNIVERSES } from "./universes.js";
import { initWorlds, startWorlds, stopWorlds, worlds, worldsState, createWorld, saveWorld, removeWorld } from "./worlds.js";
import { summary, tracksOf, stateOf, withState, withRating, withNote, cleanItem, cleanWorld, cleanStep, stepsFromLines, parseList,
  kindLabel, xpOf, hoursText, ranksOf, newId, moveIn, itemCount,
  KINDS, STATE_LABEL, RANK_AT, DEFAULT_RANKS, TINTS, EXTRAS_MAX, TITLE_MAX, NOTE_MAX, NAME_MAX, TAGLINE_MAX, BLURB_MAX,
  STEP_MAX, INTRO_MAX, BADGE_MAX, RANK_MAX, STEPS_MAX, ITEMS_MAX, PASTE_MAX } from "../../logic/mastery.js";
import { findByName, SEARCH_MIN } from "../../logic/search.js";
import { ownPrefs, profileDocs, onPrefs } from "../../shell/prefs.js";
import { confirmDelete } from "../../core/confirm.js";
import { selfId } from "../../core/owner.js";
import { toast } from "../../core/toast.js";
import { ico } from "../../core/icons.js";
import { $, esc, today } from "../../core/util.js";

const prefs = ownPrefs("mastery");
let work = {};             // every universe's progress, as saved
let nameOf = () => "";
let query = "";            // the list's search, while the app is open
const open = new Set();    // items opened to their details, while the app is open
let adding = "";           // the step whose add form is open
let pasting = "";          // the step whose add form is in "Paste a list" mode
let editing = "";          // the item being changed
let making = false;        // the list's "Make a universe" form is open
let worldEdit = false;     // the open made universe's own fields are being changed
let stepEdit = "";         // the step being changed ("new" = a step being added)
let pending = false;       // a redraw held back while someone is typing
let openNext = "";        // a step to open, ready for a pasted list, once a new universe's page shows

const route = (hash = location.hash) => /^#mastery(?:\/([\w-]+))?$/.exec(hash);
const all = () => [...worlds(), ...UNIVERSES];
const universeOf = (id) => all().find((u) => u.id === id);
const mine = (u) => work[u.id] || null;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const root = () => $("mastery");
const closeForms = () => { adding = pasting = editing = stepEdit = ""; making = worldEdit = false; };
const a = (n) => (/^[AEIOU]/.test(n) ? "an" : "a");

export function initMastery(o = {}) {
  nameOf = o.nameOf || nameOf;
  initWorlds({ db: o.db, commit: o.commit, me: o.me || selfId, onChange: () => refreshMastery() });
  wire();
  prefs.changed(() => {
    const got = prefs.get();
    if (got === undefined || JSON.stringify(got || {}) === JSON.stringify(work)) return;
    work = structuredClone(got || {});
    refreshMastery();
  });
  onPrefs(() => { if (route()?.[1]) paintPartner(); }); // the other person's rank
  addEventListener("hashchange", (ev) => {
    if (!route()) return;
    if (new URL(ev.oldURL).hash !== location.hash) scrollTo(0, 0);
    closeForms();
    if (openNext) { adding = pasting = openNext; openNext = ""; }
    refreshMastery(true);
  });
}
export function stopMastery() { stopWorlds(); work = {}; open.clear(); closeForms(); }

/** Draws the page that's open. A form with typing in it is never wiped by a change from another phone. */
export function refreshMastery(force = false) {
  const r = route();
  if (!r || !selfId()) return;
  startWorlds();
  const u = universeOf(r[1]);
  if (r[1] && !u) {
    if (worldsState() === "loading" || worldsState() === "idle") { root().innerHTML = `${NAV}<section class="panel"><p class="note">Opening this universe…</p></section>`; return; }
    if (root().querySelector(".ms-page")) toast("That universe was deleted.", { kind: "info" }); // from the other phone
    location.replace("#mastery"); return;
  }
  if (!force && root().querySelector("form[data-dirty]")) { pending = true; return; }
  pending = false;
  root().innerHTML = u ? pageHtml(u) : listHtml();
  if (u) paintPartner();
}

// ---------- art: the guide's universes draw their own; a made one gets its initial and step numbers ----------
const artOf = (u) => u.art?.() || `<svg viewBox="0 0 120 120" class="ms-emblem"><circle cx="60" cy="60" r="56" class="ms-ring"/><circle cx="60" cy="60" r="40" class="ms-fill"/><text x="60" y="61" class="ms-initial" text-anchor="middle" dominant-baseline="central">${esc([...u.name.trim()][0]?.toUpperCase() || "?")}</text></svg>`;
const stepArt = (u, t) => u.trackArt?.[t.id]?.() || `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="20" class="ms-fill"/><text x="32" y="33" class="ms-initial ms-num" text-anchor="middle" dominant-baseline="central">${u.tracks.findIndex((x) => x.id === t.id) + 1}</text></svg>`;

// ---------- the list ----------
const NAV = `<nav class="chips sk-nav" aria-label="Pursuits pages"><a class="chip" href="#activities" aria-pressed="false">${ico("check")} My list</a><a class="chip" href="#crochet" aria-pressed="false">${ico("yarn")} Crochet</a><a class="chip" href="#mastery" aria-pressed="true">${ico("star")} Mastery</a><a class="chip" href="/chess.html">${ico("chess")} Chess</a></nav>`;
const tint = (u) => `--u: var(${u.tint || "--accent"})`;

function cardHtml(u) {
  const s = summary(u, mine(u));
  const tag = !s.count ? "Empty so far" : !s.started ? "Not started" : s.finished ? `${esc(s.rank.name)} · all done` : `${esc(s.rank.name)} · ${s.pct}%`;
  return `<li><a class="ms-card" href="#mastery/${esc(u.id)}" style="${tint(u)}">
    <span class="ms-cardart" aria-hidden="true">${artOf(u)}${ringSvg(s.pct)}</span>
    <span class="ms-cardtxt"><b>${esc(u.name)}</b>${u.blurb || u.tagline ? `<span>${esc(u.blurb || u.tagline)}</span>` : ""}
      <span class="ms-cardmeta">${s.count} thing${s.count === 1 ? "" : "s"} · ${u.tracks.length} step${u.tracks.length === 1 ? "" : "s"}${u.made ? ` · made by ${esc(nameOf(u.by) || "you two")}` : ""}${s.next && s.started ? ` · next: ${esc(s.next.title)}` : ""}</span>
      <span class="gtag${s.started ? " on" : ""}">${tag}</span></span></a></li>`;
}
const ringSvg = (pct) => (pct ? `<svg class="ms-ringpct" viewBox="0 0 120 120"><circle cx="60" cy="60" r="56" pathLength="100" stroke-dasharray="${pct} 100"/></svg>` : "");
function resultsHtml() {
  const { hits, close } = findByName(all(), query);
  if (hits.length) return `<ul class="glist">${hits.map(cardHtml).join("")}</ul>`;
  return `<p class="note">Nothing called "${esc(query.trim())}".</p>${close.length ? `<p class="note">Did you mean ${close.map((u) => `<a href="#mastery/${esc(u.id)}">${esc(u.name)}</a>`).join(", ")}?</p>` : ""}
    <div class="actions"><button type="button" class="mini" data-ms="make" data-name="${esc(query.trim())}">${ico("plus")} Make "${esc(query.trim())}"</button></div>`;
}
function listHtml() {
  const n = all().length;
  return `${NAV}<section class="panel ms-list" aria-labelledby="msTitle">
    <p class="eyebrow">Mastery</p>
    <h2 id="msTitle">Universes to master</h2>
    <p class="note">Work through a story world in a good order: films, series, games, comics and lore. Each one you finish earns XP and moves you up a rank. Your progress is your own, on any phone.</p>
    ${making ? worldFormHtml(null) : `<div class="actions"><button type="button" class="primary" data-ms="make">${ico("plus")} Make a universe</button></div>`}
    ${worldsState() === "failed" ? `<p class="note">The universes you made couldn't load just now. The guide's own are below.</p>` : ""}
    ${n >= SEARCH_MIN ? `<input type="search" id="msSearch" class="gsearch" placeholder="Search ${n} universes" aria-label="Search universes" autocomplete="off" enterkeyhint="search" value="${esc(query)}">` : ""}
    <div id="msResults">${resultsHtml()}</div>
  </section>`;
}

// A made universe's own fields: making one (with its first steps, one per line) or changing one.
function worldFormHtml(u, seed = "") {
  const w = u || { name: seed, tagline: "", blurb: "", tint: TINTS[(worlds().length) % TINTS.length].id, ranks: [] };
  const ranks = Array.isArray(w.ranks) && w.ranks.length === RANK_AT.length ? w.ranks : [];
  return `<form class="ms-addform ms-worldform" data-form data-world="${u ? esc(u.id) : "new"}" novalidate>
    <label for="msw-name">Name</label>
    <input type="text" id="msw-name" name="name" maxlength="${NAME_MAX}" autocomplete="off" placeholder="e.g. Dune" value="${esc(w.name)}">
    <label for="msw-tag">One line about it <span class="note">(optional)</span></label>
    <input type="text" id="msw-tag" name="tagline" maxlength="${TAGLINE_MAX}" autocomplete="off" placeholder="e.g. The spice must flow" value="${esc(w.tagline)}">
    <label for="msw-blurb">What it is <span class="note">(optional)</span></label>
    <textarea id="msw-blurb" name="blurb" rows="2" maxlength="${BLURB_MAX}" placeholder="e.g. Frank Herbert's desert planet, the books, films and series.">${esc(w.blurb)}</textarea>
    <fieldset class="ms-tints"><legend>Colour</legend>${TINTS.map((t) => `<label class="ms-tint" style="--u: var(${t.id})"><input type="radio" name="tint" value="${t.id}"${w.tint === t.id ? " checked" : ""}><span aria-hidden="true"></span><span class="sr">${t.label}</span></label>`).join("")}</fieldset>
    ${u ? "" : `<label for="msw-steps">Steps, one per line <span class="note">(you can add and change them later)</span></label>
    <textarea id="msw-steps" name="steps" rows="4" placeholder="The novels&#10;The films&#10;The series&#10;Going deeper"></textarea>`}
    <details class="ms-ranks"${ranks.length ? " open" : ""}><summary>Your own rank names <span class="note">(optional)</span></summary>
      <p class="note">Six ranks from first to last, or leave them empty for ${DEFAULT_RANKS.join(", ")}.</p>
      <div class="ms-rankgrid">${RANK_AT.map((at, i) => `<label>${at}%<input type="text" name="rank" maxlength="${RANK_MAX}" autocomplete="off" placeholder="${esc(DEFAULT_RANKS[i])}" value="${esc(ranks[i] || "")}"></label>`).join("")}</div>
    </details>
    <p class="note" data-msg role="status"></p>
    <div class="actions"><button type="submit" class="primary">${u ? "Save" : "Make it"}</button><button type="button" class="mini" data-ms="cancel">Cancel</button>
      ${u ? `<button type="button" class="mini danger" data-ms="delworld">Delete this universe</button>` : ""}</div>
  </form>`;
}

// ---------- one universe ----------
function heroHtml(u, s) {
  const names = ranksOf(u), next = s.rank.next;
  const within = next ? Math.round(((s.pct - s.rank.at) / (next.at - s.rank.at)) * 100) : 100;
  return `<section class="panel ms-hero" id="msHero" data-card="ms-hero" aria-labelledby="msName">
    <div class="ms-herotop">
      <div class="ms-heroart" aria-hidden="true">${artOf(u)}</div>
      <div class="ms-heroinfo">
        <p class="eyebrow">Mastery${u.made ? " · made by you two" : ""}</p>
        <h2 id="msName">${esc(u.name)}</h2>
        ${u.tagline ? `<p class="note">${esc(u.tagline)}</p>` : ""}
      </div>
    </div>
    ${u.made ? (worldEdit ? worldFormHtml(u) : `<div class="actions"><button type="button" class="mini" data-ms="editworld">${ico("pen")} Edit universe</button></div>`) : ""}
    <div class="ms-rank">
      <span class="ms-medal" aria-hidden="true">${s.rank.i + 1}</span>
      <div><b>${esc(s.rank.name)}</b><span>Rank ${s.rank.i + 1} of ${names.length}</span></div>
    </div>
    <div class="ms-xp" role="img" aria-label="${s.xp} of ${s.xpMax} XP"><i style="width:${Math.max(0, Math.min(100, within))}%"></i></div>
    <p class="note">${s.xp} of ${s.xpMax} XP${next ? ` · ${s.toNext} XP to ${esc(next.name)}` : " · the highest rank there is"}</p>
    <ol class="ms-ladder" aria-label="Ranks">${names.map((n, i) => `<li class="${i < s.rank.i ? "is-past" : i === s.rank.i ? "is-now" : ""}"${i === s.rank.i ? ' aria-current="step"' : ""}><i></i><span>${esc(n)}</span><small>${RANK_AT[i]}%</small></li>`).join("")}</ol>
    <div class="ms-tiles">
      <div><b>${s.done}<small> / ${s.count - s.skipped}</small></b><span>Done</span></div>
      <div><b>${s.mins ? esc(hoursText(s.mins).replace("about ", "")) : "–"}</b><span>Time in</span></div>
      <div><b>${s.badges}<small> / ${s.steps.length}</small></b><span>Badges</span></div>
    </div>
    ${s.favourite ? `<p class="note ms-fav">${ico("heart")} Your favourite so far: <b>${esc(s.favourite.title)}</b> ${stars(mine(u).items[s.favourite.id].r)}</p>` : ""}
    <p class="note ms-partner" data-partner></p>
  </section>`;
}
const stars = (r) => `<span class="ms-stars" aria-label="${r} of 5 stars">${"★".repeat(r)}${"☆".repeat(5 - r)}</span>`;

function nextHtml(u, s) {
  if (!s.count) return `<section class="panel ms-next is-done" data-card="ms-next"><p class="eyebrow">Up next</p>
    <h2>Nothing here yet</h2><p class="note">Add what to watch, play or read to a step: one at a time, or paste a whole list at once.</p>
    ${u.tracks[0] ? `<div class="actions"><button type="button" class="primary" data-ms="paste" data-track="${esc(u.tracks[0].id)}">${ico("plus")} Add to ${esc(u.tracks[0].name)}</button></div>` : `<div class="actions"><button type="button" class="primary" data-ms="addstep">${ico("plus")} Add the first step</button></div>`}</section>`;
  if (!s.next) return `<section class="panel ms-next is-done" data-card="ms-next"><p class="eyebrow">Up next</p>
    <h2>You've seen it all</h2><p class="note">Every step is done${s.skipped ? ` (${s.skipped} skipped)` : ""}. Add something new to a step any time, and it'll show up here.</p></section>`;
  const it = s.next, st = stateOf(mine(u), it.id), track = u.tracks.find((t) => t.id === it.track);
  return `<section class="panel ms-next" data-card="ms-next" aria-labelledby="msNextT">
    <div class="ms-nextart" aria-hidden="true">${track ? stepArt(u, track) : ""}</div>
    <div class="ms-nexttxt">
      <p class="eyebrow">${st === "now" ? "You're on" : s.started ? "Up next" : "Start here"} · ${esc(track?.name || "Your own")}</p>
      <h2 id="msNextT">${esc(it.title)}${it.year ? ` <span class="ms-year">(${it.year})</span>` : ""}</h2>
      <p class="detail">${[kindLabel(it.kind), hoursText(it.mins), `+${xpOf(it)} XP`].filter(Boolean).map(esc).join(" · ")}</p>
      ${it.note ? `<p class="note">${esc(it.note)}</p>` : ""}
      ${it.tip ? `<p class="ms-tip">${ico("bulb")} ${esc(it.tip)}</p>` : ""}
      <div class="actions">
        <button type="button" class="primary" data-ms="state" data-s="done" data-id="${esc(it.id)}">${ico("check")} ${doneWord(it)}</button>
        ${st !== "now" ? `<button type="button" class="mini" data-ms="state" data-s="now" data-id="${esc(it.id)}">${ico("play")} ${nowWord(it)}</button>` : ""}
        <button type="button" class="mini" data-ms="state" data-s="skip" data-id="${esc(it.id)}">Skip it</button>
        <button type="button" class="mini" data-ms="show" data-id="${esc(it.id)}">See it in the list</button>
      </div>
    </div>
  </section>`;
}
const doneWord = (it) => ({ game: "Played it", comic: "Read it", book: "Read it", lore: "Read up on it" }[it.kind] || "Watched it");
const nowWord = (it) => ({ game: "I'm playing it", comic: "I'm reading it", book: "I'm reading it", lore: "I'm reading it" }[it.kind] || "I'm watching it");
const stateWord = (it, s) => (s === "now" ? nowWord(it).replace("I'm ", "").replace(/^\w/, (c) => c.toUpperCase()) : STATE_LABEL[s]);

function badgesHtml(u, s) {
  if (!s.steps.length) return "";
  return `<section class="panel ms-badges" data-card="ms-badges" aria-labelledby="msBadgesT">
    <h2 id="msBadgesT">Badges</h2>
    <ul class="ms-medals">${s.steps.map((t) => `<li class="${t.complete ? "is-got" : ""}">
      <span class="ms-badgeart" aria-hidden="true">${stepArt(u, u.tracks.find((x) => x.id === t.id))}</span>
      <b>${esc(t.badge)}</b><span>${t.complete ? "Earned" : t.count ? `${t.done} of ${t.count}` : "Nothing in it yet"}</span></li>`).join("")}</ul>
  </section>`;
}

const canChange = (u, it) => u.made || it.own;
function itemHtml(u, it) {
  const p = mine(u), st = stateOf(p, it.id), saved = p?.items?.[it.id] || {}, isOpen = open.has(it.id);
  const tags = [st !== "todo" && st !== "done" ? `<span class="gtag on">${esc(stateWord(it, st))}</span>` : "",
    it.optional && st === "todo" ? `<span class="gtag">Optional</span>` : "", it.own ? `<span class="gtag">Yours</span>` : "",
    st === "done" && saved.r ? stars(saved.r) : ""].join("");
  return `<li class="ms-item is-${st}${isOpen ? " is-open" : ""}" id="ms-${esc(it.id)}" data-item="${esc(it.id)}">
    <button type="button" class="ms-tick" data-ms="tick" data-id="${esc(it.id)}" aria-pressed="${st === "done"}" aria-label="${st === "done" ? `Untick ${esc(it.title)}` : `${doneWord(it)}: ${esc(it.title)}`}">${st === "done" ? ico("check") : ""}</button>
    <div class="ms-body">
      <button type="button" class="ms-head" data-ms="open" data-id="${esc(it.id)}" aria-expanded="${isOpen}">
        <b>${esc(it.title)}</b>
        <span class="ms-meta">${[it.year, kindLabel(it.kind), hoursText(it.mins), `+${xpOf(it)} XP`].filter(Boolean).map(esc).join(" · ")}</span>
        ${tags ? `<span class="ms-tags">${tags}</span>` : ""}
      </button>
      ${isOpen ? moreHtml(u, it, st, saved) : ""}
    </div>
  </li>`;
}

const hostOf = (link) => { try { return new URL(link).hostname.replace(/^www\./, ""); } catch { return "link"; } };
function moreHtml(u, it, st, saved) {
  if (canChange(u, it) && editing === it.id) return `<div class="ms-more">${itemFormHtml(u, it.track, it)}</div>`;
  return `<div class="ms-more">
    ${it.note ? `<p>${esc(it.note)}</p>` : ""}
    ${it.tip ? `<p class="ms-tip">${ico("bulb")} ${esc(it.tip)}</p>` : ""}
    ${it.link ? `<p><a href="${esc(it.link)}" target="_blank" rel="noopener">Open ${esc(hostOf(it.link))} ↗</a></p>` : ""}
    <div class="chips ms-states" role="group" aria-label="Where you are with ${esc(it.title)}">${["todo", "now", "done", "skip"].map((s) =>
      `<button type="button" class="chip" data-ms="state" data-s="${s}" data-id="${esc(it.id)}" aria-pressed="${st === s}">${esc(stateWord(it, s))}</button>`).join("")}</div>
    ${st === "done" ? `<div class="ms-rate" role="group" aria-label="Your rating">${[1, 2, 3, 4, 5].map((n) =>
      `<button type="button" class="ms-star" data-ms="rate" data-r="${n}" data-id="${esc(it.id)}" aria-pressed="${(saved.r || 0) >= n}" aria-label="${n} star${n > 1 ? "s" : ""}">${(saved.r || 0) >= n ? "★" : "☆"}</button>`).join("")}
      <span class="note">${saved.r ? "Tap the same star to clear" : "How was it?"}</span></div>` : ""}
    <form class="ms-noteform" data-form data-note="${esc(it.id)}" novalidate>
      <label class="note" for="msn-${esc(it.id)}">Your note</label>
      <textarea id="msn-${esc(it.id)}" rows="2" maxlength="${NOTE_MAX}" placeholder="What stuck with you?">${esc(saved.note || "")}</textarea>
      <div class="actions"><button type="submit" class="mini">Save note</button></div>
    </form>
    ${canChange(u, it) ? `<div class="actions"><button type="button" class="mini" data-ms="edit" data-id="${esc(it.id)}">Change it</button><button type="button" class="mini danger" data-ms="delete" data-id="${esc(it.id)}">Delete it</button></div>` : ""}
  </div>`;
}

// One form for adding to a step (one thing, or a pasted list) and for changing one thing. Made universes also take a tip,
// a link and "optional"; the guide's own universes only take your own additions.
function itemFormHtml(u, track, it = null) {
  const id = it ? `e-${it.id}` : `a-${track}`, paste = !it && pasting === track, full = u.made;
  const modes = it ? "" : `<div class="chips ms-modes" role="group" aria-label="How to add">
      <button type="button" class="chip" data-ms="mode" data-track="${esc(track)}" data-paste="0" aria-pressed="${!paste}">One thing</button>
      <button type="button" class="chip" data-ms="mode" data-track="${esc(track)}" data-paste="1" aria-pressed="${paste}">Paste a list</button></div>`;
  const kinds = (sel) => KINDS.map((k) => `<option value="${k.id}"${sel === k.id ? " selected" : ""}>${k.label}</option>`).join("");
  if (paste) return `<form class="ms-addform" data-form data-additem="${esc(track)}" data-paste novalidate>
    ${modes}
    <label for="msf-p-${id}">One per line</label>
    <textarea id="msf-p-${id}" name="list" rows="6" placeholder="Dune (1965)&#10;Dune Messiah (1969)&#10;Dune: Part Two (2024)&#10;Dune: Prophecy (series)"></textarea>
    <label class="ms-pastekind">Mostly<select name="kind">${kinds("film")}</select></label>
    <p class="note">A year in brackets is picked up, like Dune (2021). Lines that say series, game, novel or comic get that kind. Up to ${PASTE_MAX} at a time.</p>
    <div class="ms-preview" data-preview aria-live="polite"></div>
    <p class="note" data-msg role="status"></p>
    <div class="actions"><button type="submit" class="primary">Add them</button><button type="button" class="mini" data-ms="cancel">Cancel</button></div>
  </form>`;
  return `<form class="ms-addform" data-form data-additem="${esc(track)}"${it ? ` data-edit="${esc(it.id)}"` : ""} novalidate>
    ${modes}
    <label for="msf-t-${id}">${it ? "Name" : "What is it?"}</label>
    <input type="text" id="msf-t-${id}" name="title" maxlength="${TITLE_MAX}" autocomplete="off" placeholder="e.g. Dune: Part Two" value="${esc(it?.title || "")}">
    <div class="ms-addrow">
      <label>Kind<select name="kind">${kinds(it?.kind || "film")}</select></label>
      <label>Year<input type="text" name="year" inputmode="numeric" maxlength="4" placeholder="2026" value="${esc(it?.year ?? "")}"></label>
      <label>Minutes<input type="text" name="mins" inputmode="numeric" maxlength="4" placeholder="120" value="${esc(it?.mins ?? "")}"></label>
    </div>
    <label for="msf-n-${id}">Why it's here <span class="note">(optional)</span></label>
    <input type="text" id="msf-n-${id}" name="note" maxlength="${NOTE_MAX}" autocomplete="off" value="${esc(it?.note || "")}">
    ${full ? `<details class="ms-extra"${it?.tip || it?.link || it?.optional ? " open" : ""}><summary>A tip, a link, optional</summary>
      <label for="msf-tip-${id}">Tip <span class="note">(like "watch the extended cut")</span></label>
      <input type="text" id="msf-tip-${id}" name="tip" maxlength="${NOTE_MAX}" autocomplete="off" value="${esc(it?.tip || "")}">
      <label for="msf-l-${id}">Link</label>
      <input id="msf-l-${id}" name="link" type="url" inputmode="url" autocomplete="off" placeholder="https://" value="${esc(it?.link || "")}">
      <label class="ms-check"><input type="checkbox" name="optional"${it?.optional ? " checked" : ""}> Optional: fine to skip</label>
    </details>` : ""}
    <p class="note" data-msg role="status"></p>
    <div class="actions"><button type="submit" class="primary">${it ? "Save" : "Add it"}</button><button type="button" class="mini" data-ms="cancel">Cancel</button></div>
  </form>`;
}

function stepFormHtml(u, t = null) {
  const i = t ? u.tracks.findIndex((x) => x.id === t.id) : -1, key = t ? t.id : "new";
  return `<form class="ms-addform ms-stepform" data-form data-step="${esc(key)}" novalidate>
    <label for="mss-n-${esc(key)}">Step name</label>
    <input type="text" id="mss-n-${esc(key)}" name="name" maxlength="${STEP_MAX}" autocomplete="off" placeholder="e.g. The novels" value="${esc(t?.name || "")}">
    <label for="mss-i-${esc(key)}">A line about it <span class="note">(optional)</span></label>
    <input type="text" id="mss-i-${esc(key)}" name="intro" maxlength="${INTRO_MAX}" autocomplete="off" placeholder="e.g. Start with the first three books." value="${esc(t?.intro || "")}">
    <label for="mss-b-${esc(key)}">Badge for finishing it <span class="note">(optional)</span></label>
    <input type="text" id="mss-b-${esc(key)}" name="badge" maxlength="${BADGE_MAX}" autocomplete="off" placeholder="e.g. Fremen" value="${esc(t && t.badge !== t.name ? t.badge : "")}">
    <p class="note" data-msg role="status"></p>
    <div class="actions"><button type="submit" class="primary">${t ? "Save" : "Add step"}</button><button type="button" class="mini" data-ms="cancel">Cancel</button>
      ${t ? `<button type="button" class="mini" data-ms="movestep" data-dir="-1" data-track="${esc(t.id)}"${i === 0 ? " disabled" : ""}>↑ Move up</button>
      <button type="button" class="mini" data-ms="movestep" data-dir="1" data-track="${esc(t.id)}"${i === u.tracks.length - 1 ? " disabled" : ""}>↓ Move down</button>
      <button type="button" class="mini danger" data-ms="delstep" data-track="${esc(t.id)}">Delete step</button>` : ""}</div>
  </form>`;
}

function trackHtml(u, t, s) {
  const step = s.steps.find((x) => x.id === t.id), i = u.tracks.findIndex((x) => x.id === t.id);
  return `<section class="panel ms-track${step.complete ? " is-done" : ""}" id="mst-${esc(t.id)}" data-card="mst-${esc(t.id)}" aria-labelledby="mstt-${esc(t.id)}">
    <div class="ms-trackhead">
      <span class="ms-trackart" aria-hidden="true">${stepArt(u, t)}</span>
      <div><p class="eyebrow">Step ${i + 1}</p><h2 id="mstt-${esc(t.id)}">${esc(t.name)}</h2></div>
      <span class="count">${step.complete ? `${ico("check")} ${esc(t.badge)}` : step.count ? `${step.done} of ${step.count}` : ""}</span>
    </div>
    ${stepEdit === t.id ? stepFormHtml(u, t) : t.intro ? `<p class="note">${esc(t.intro)}</p>` : ""}
    ${step.count ? `<div class="ms-trackbar" role="img" aria-label="${step.done} of ${step.count} done"><i style="width:${Math.round((step.done / step.count) * 100)}%"></i></div>` : ""}
    ${adding === t.id ? itemFormHtml(u, t.id) : `<div class="actions ms-addbtn"><button type="button" class="mini" data-ms="add" data-track="${esc(t.id)}">${ico("plus")} Add to this step</button>${
      u.made && stepEdit !== t.id ? `<button type="button" class="mini" data-ms="editstep" data-track="${esc(t.id)}">${ico("pen")} Edit step</button>` : ""}</div>`}
    ${t.items.length ? `<ol class="ms-items">${t.items.map((it) => itemHtml(u, { ...it, track: t.id })).join("")}</ol>` : `<p class="note ms-empty">Nothing in this step yet.</p>`}
  </section>`;
}

function footHtml(u) {
  return `<section class="panel ms-foot" data-card="ms-foot">
    <h2>About this ${u.made ? "universe" : "guide"}</h2>
    ${u.made ? `<p class="note">Made in the app${u.by ? ` by ${esc(nameOf(u.by) || "one of you")}` : ""}. You can both change its steps and what's in them; your ticks, ratings and notes stay your own.</p>` : `<p class="note">${esc(u.credit || "")}</p>`}
    <p class="note">Skipped things don't count against you: they're left out of your XP.</p>
    <div class="actions"><button type="button" class="mini" data-ms="reset">Start ${esc(u.name)} over</button></div>
  </section>`;
}

function pageHtml(u) {
  const s = summary(u, mine(u)), tracks = tracksOf(u, mine(u));
  return `<div class="ms-page" style="${tint(u)}">
    <div class="fdtop"><a class="btn" href="#mastery">← All universes</a></div>
    ${heroHtml(u, s)}${nextHtml(u, s)}${badgesHtml(u, s)}
    ${u.made ? (stepEdit === "new" ? `<section class="panel" data-card="ms-newstep"><h2>New step</h2>${stepFormHtml(u)}</section>`
      : u.tracks.length < STEPS_MAX ? `<div class="actions ms-stepbar"><button type="button" class="mini" data-ms="addstep">${ico("plus")} Add a step</button></div>` : "") : ""}
    ${tracks.map((t) => trackHtml(u, t, s)).join("")}
    ${footHtml(u)}
  </div>`;
}

// The other person's rank, one quiet line (both people read the whole journal; only you change yours).
function paintPartner() {
  const el = root().querySelector("[data-partner]"), u = universeOf(route()?.[1]);
  if (!el || !u) return;
  const docs = profileDocs(), other = Object.keys(docs).find((id) => id !== selfId() && docs[id]?.mastery?.[u.id]);
  const s = other ? summary(u, docs[other].mastery[u.id]) : null;
  el.textContent = s?.started ? `${nameOf(other) || "The other person"} is ${a(s.rank.name)} ${s.rank.name} here (${s.pct}%).` : "";
  el.hidden = !el.textContent;
}

// ---------- your progress ----------
function save(u, prog, ok) {
  work = { ...work, [u.id]: prog };
  return prefs.save(work, ok).catch(() => {});
}
function keepFocus(sel) { root().querySelector(sel)?.focus({ preventScroll: true }); }

/** Sets an item's state and says what it earned: XP, a new badge, a new rank. Undo puts the old state back. */
function setState(u, id, s, quiet = false, focusSel = "") {
  const before = mine(u), was = stateOf(before, id);
  if (was === s) return;
  const old = summary(u, before), it = tracksOf(u, before).flatMap((t) => t.items).find((x) => x.id === id);
  const prog = withState(before, id, s, today());
  const now = summary(u, prog);
  save(u, prog);
  redraw(focusSel || `[data-ms][data-id="${CSS.escape(id)}"][data-s="${s}"], [data-ms="tick"][data-id="${CSS.escape(id)}"]`);
  if (quiet || !it) return;
  const undo = { label: "Undo", run: () => setState(u, id, was, true) };
  const badge = now.steps.find((t, i) => t.complete && !old.steps[i].complete);
  if (now.rank.i > old.rank.i) { celebrate(); toast(`Rank up! You're now ${a(now.rank.name)} ${now.rank.name}.`, { action: undo }); }
  else if (badge) { celebrate(); toast(`Badge earned: ${badge.badge}. ${badge.name} done!`, { action: undo }); }
  else if (s === "done") toast(`${it.title}: +${xpOf(it)} XP.`, { action: undo });
  else if (s === "now") toast(`${it.title} is up next on this page.`, { action: undo });
  else if (s === "skip") toast(`Skipped ${it.title}. It won't count against you.`, { action: undo });
  else toast(`${it.title} is back to not started.`, { action: undo });
}
function celebrate() {
  const h = $("msHero");
  if (!h || reduced()) return;
  h.classList.remove("ms-cheer"); void h.offsetWidth; h.classList.add("ms-cheer");
}
// Redraws the page in place (scroll stays where it is) and puts focus back on the control that was used.
// Anything typed in another form on the page (a note, an add form) is put back, so a tick never loses typing.
const formKey = (f) => ["note", "edit", "step", "world"].map((k) => f.dataset[k] && `[data-${k}="${CSS.escape(f.dataset[k])}"]`).find(Boolean)
  || `[data-additem="${CSS.escape(f.dataset.additem || "")}"]:not([data-edit])`;
function redraw(focusSel) {
  const y = scrollY, keep = [...root().querySelectorAll("form[data-dirty]")].map((f) => ({
    sel: formKey(f), vals: [...f.elements].filter((x) => x.name).map((x) => [x.name, x.type === "checkbox" || x.type === "radio" ? x.checked : x.value]),
  }));
  refreshMastery(true);
  for (const k of keep) {
    const f = root().querySelector(`form${k.sel}`);
    if (!f) continue;
    f.dataset.dirty = "1";
    const seen = {};
    k.vals.forEach(([name, v]) => {
      const list = f.querySelectorAll(`[name="${name}"]`), x = list[seen[name] = (seen[name] ?? -1) + 1];
      if (!x) return;
      if (x.type === "checkbox" || x.type === "radio") x.checked = v; else x.value = v;
    });
    paintPreview(f);
  }
  scrollTo(0, y);
  if (focusSel) keepFocus(focusSel);
}
function flash(id) {
  const row = $(id);
  row?.classList.add("lflash");
  row?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "center" });
}

// ---------- adding and changing what's in a step ----------
const stepName = (u, track) => u.tracks.find((t) => t.id === track)?.name || "this step";
const withItems = (u, track, fn) => u.tracks.map((t) => (t.id === track ? { ...t, items: fn(t.items) } : t));

function readItem(u, form) {
  const f = new FormData(form);
  return cleanItem({ title: f.get("title"), kind: f.get("kind"), year: f.get("year"), mins: f.get("mins"), note: f.get("note"),
    tip: f.get("tip"), link: f.get("link"), optional: f.get("optional") === "on", track: form.dataset.additem }, u.tracks.map((t) => t.id));
}

async function addItems(u, form) {
  const msg = form.querySelector("[data-msg]"), track = form.dataset.additem, editId = form.dataset.edit || "", at = Date.now();
  let items;
  if (form.dataset.paste !== undefined) {
    const { items: got, skipped } = parseList(form.elements.list.value, form.elements.kind.value);
    if (!got.length) { msg.textContent = "Type or paste at least one line."; form.elements.list.focus(); return; }
    if (skipped) toast(`Only the first ${PASTE_MAX} lines were added.`, { kind: "info" });
    items = got.map((x) => ({ ...x, track }));
  } else {
    const r = readItem(u, form);
    if (!r.ok) { msg.textContent = r.why; form.querySelector("[name=title]").focus(); return; }
    items = [r.item];
  }
  const label = items.length === 1 ? items[0].title : `${items.length} things`;
  let firstId;
  try {
    if (u.made) {
      if (!editId && itemCount(u.tracks) + items.length > ITEMS_MAX) { msg.textContent = `A universe holds up to ${ITEMS_MAX} things. Delete some to add more.`; return; }
      const made = items.map(({ track: _t, ...x }, i) => ({ ...x, id: editId || newId("i", at + i) }));
      firstId = made[0].id;
      await saveWorld(u.id, { tracks: withItems(u, track, (list) => (editId ? list.map((x) => (x.id === editId ? made[0] : x)) : [...list, ...made])) },
        editId ? `${label} changed.` : `${label} added to ${stepName(u, track)}.`);
    } else {
      const p = mine(u) || {}, extras = Array.isArray(p.extras) ? p.extras : [];
      if (!editId && extras.length + items.length > EXTRAS_MAX) { msg.textContent = `You can add up to ${EXTRAS_MAX} of your own here. Delete some to add more.`; return; }
      const made = items.map((x, i) => ({ ...x, id: editId || newId("own", at + i), created: at, updated: at }));
      firstId = made[0].id;
      const list = editId ? extras.map((x) => (x.id === editId ? { ...made[0], created: x.created || at } : x)) : [...extras, ...made];
      await save(u, { ...p, extras: list, started: p.started || today(), updated: at }, editId ? `${label} changed.` : `${label} added to ${stepName(u, track)}.`);
    }
  } catch { return; } // refused: the form stays as typed
  delete form.dataset.dirty;
  closeForms();
  if (items.length === 1) open.add(firstId);
  redraw();
  flash(items.length === 1 ? `ms-${firstId}` : `mst-${track}`);
}

async function deleteItem(u, id) {
  const it = tracksOf(u, mine(u)).flatMap((t) => t.items.map((x) => ({ ...x, track: t.id }))).find((x) => x.id === id);
  if (!it) return;
  const ok = await confirmDelete({ title: `Delete ${it.title}?`, yes: "Delete it",
    body: u.made ? "<p>It comes off this step for both of you, with everyone's tick, rating and note for it.</p>" : "<p>It comes off this step, with your tick, rating and note for it. The guide's own items stay.</p>" });
  if (!ok) return;
  open.delete(id); editing = "";
  try {
    if (u.made) await saveWorld(u.id, { tracks: withItems(u, it.track, (list) => list.filter((x) => x.id !== id)) }, `${it.title} deleted.`);
    else { const p = mine(u); await save(u, { ...p, extras: p.extras.filter((x) => x.id !== id), items: { ...p.items, [id]: { s: "todo", r: 0, note: "", at: today() } }, updated: Date.now() }, `${it.title} deleted.`); }
  } catch { /* the error toast said so; nothing changed */ }
  redraw();
}

// ---------- making and changing a universe and its steps ----------
function readWorld(form) {
  const f = new FormData(form);
  return cleanWorld({ name: f.get("name"), tagline: f.get("tagline"), blurb: f.get("blurb"), tint: f.get("tint"), ranks: f.getAll("rank") });
}
async function submitWorld(form) {
  const msg = form.querySelector("[data-msg]"), r = readWorld(form);
  if (!r.ok) { msg.textContent = r.why; form.elements.name.focus(); return; }
  const isNew = form.dataset.world === "new";
  if (isNew) {
    if (all().some((u) => u.name.toLowerCase() === r.world.name.toLowerCase())) { msg.textContent = `There's already a universe called ${r.world.name}.`; return; }
    const tracks = stepsFromLines(form.elements.steps.value);
    if (!tracks.length) tracks.push(...stepsFromLines("Start here"));
    let id;
    try { id = await createWorld({ ...r.world, tracks }, `${r.world.name} is ready. Add what to watch, play or read to each step.`); } catch { return; }
    delete form.dataset.dirty;
    closeForms();
    openNext = tracks[0].id; // straight into the first step, ready for a pasted list
    location.hash = `#mastery/${id}`;
    return;
  }
  const u = universeOf(form.dataset.world);
  try { await saveWorld(u.id, r.world, `${r.world.name} saved.`); } catch { return; }
  delete form.dataset.dirty;
  worldEdit = false;
  redraw('[data-ms="editworld"]');
}

async function submitStep(u, form) {
  const f = new FormData(form), r = cleanStep({ name: f.get("name"), intro: f.get("intro"), badge: f.get("badge") }), msg = form.querySelector("[data-msg]");
  if (!r.ok) { msg.textContent = r.why; form.elements.name.focus(); return; }
  const key = form.dataset.step, id = key === "new" ? newId("s") : key;
  const tracks = key === "new" ? [...u.tracks, { id, ...r.step, items: [] }] : u.tracks.map((t) => (t.id === key ? { ...t, ...r.step } : t));
  try { await saveWorld(u.id, { tracks }, key === "new" ? `${r.step.name} added.` : `${r.step.name} saved.`); } catch { return; }
  delete form.dataset.dirty;
  closeForms();
  if (key === "new") adding = id; // add what's in it next
  redraw(key === "new" ? `[data-additem="${CSS.escape(id)}"] [name=title]` : `[data-ms="editstep"][data-track="${CSS.escape(id)}"]`);
  flash(`mst-${id}`);
}

async function moveStep(u, track, dir) {
  const i = u.tracks.findIndex((t) => t.id === track), tracks = moveIn(u.tracks, i, dir);
  if (tracks === u.tracks) return;
  try { await saveWorld(u.id, { tracks }, `${u.tracks[i].name} moved ${dir < 0 ? "up" : "down"}.`); } catch { return; }
  redraw(`[data-ms="movestep"][data-track="${CSS.escape(track)}"][data-dir="${dir}"]:not([disabled]), [data-step="${CSS.escape(track)}"] [name=name]`);
  $(`mst-${track}`)?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
}

async function deleteStep(u, track) {
  const t = u.tracks.find((x) => x.id === track);
  if (!t) return;
  const n = t.items.length;
  const ok = await confirmDelete({ title: `Delete ${t.name}?`, yes: "Delete step",
    body: `<p>${n ? `Its ${n} thing${n === 1 ? "" : "s"} go${n === 1 ? "es" : ""} too, for both of you.` : "It's empty, so nothing else goes."} The other steps stay.</p>` });
  if (!ok) return;
  try { await saveWorld(u.id, { tracks: u.tracks.filter((x) => x.id !== track) }, `${t.name} deleted.`); } catch { return; }
  closeForms();
  redraw();
}

async function deleteWorld(u) {
  const n = itemCount(u.tracks);
  const ok = await confirmDelete({ title: `Delete ${u.name}?`, yes: "Delete universe",
    body: `<p>Its ${u.tracks.length} step${u.tracks.length === 1 ? "" : "s"} and ${n} thing${n === 1 ? "" : "s"} go for both of you, and so does everyone's progress on it.</p>` });
  if (!ok) return;
  try { await removeWorld(u.id, `${u.name} deleted.`); } catch { return; }
  closeForms();
  location.replace("#mastery");
}

async function reset(u) {
  const p = mine(u);
  if (!p) return;
  const ok = await confirmDelete({ title: `Start ${u.name} over?`, yes: "Clear my progress",
    body: `<p>Every tick, rating and note here goes back to not started, and your rank back to the first. ${u.made ? "The steps and what's in them stay." : "Things you added yourself stay on their steps."}</p>` });
  if (!ok) return;
  const items = Object.fromEntries(Object.keys(p.items || {}).map((k) => [k, { s: "todo", r: 0, note: "", at: today() }]));
  open.clear();
  await save(u, { ...p, items, started: today(), updated: Date.now() }, `${u.name} is back to the start.`);
  redraw();
  scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
}

// The pasted list, as it will be added (live under the box).
function paintPreview(form) {
  const box = form?.querySelector("[data-preview]");
  if (!box) return;
  const { items, skipped } = parseList(form.elements.list.value, form.elements.kind.value);
  box.innerHTML = !items.length ? "" : `<p class="note">${items.length} to add${skipped ? ` (the first ${PASTE_MAX}; ${skipped} more left out)` : ""}:</p>
    <ol>${items.slice(0, 12).map((x) => `<li><b>${esc(x.title)}</b> <span class="note">${[x.year, kindLabel(x.kind)].filter(Boolean).map(esc).join(" · ")}</span></li>`).join("")}${items.length > 12 ? `<li class="note">…and ${items.length - 12} more</li>` : ""}</ol>`;
}

// Taps that change your progress wait for it to load (they'd write over it); the rest work at once.
const NEEDS_PROGRESS = ["tick", "state", "rate", "reset"];
const ACTIONS = {
  tick(u, b) { setState(u, b.dataset.id, stateOf(mine(u), b.dataset.id) === "done" ? "todo" : "done"); },
  state(u, b) { setState(u, b.dataset.id, b.dataset.s, false, b.closest(".ms-next") ? ".ms-next button, .ms-next h2" : ""); }, // from Up next: stay on the card, now showing the next one
  rate(u, b) { save(u, withRating(mine(u), b.dataset.id, Number(b.dataset.r))); redraw(`[data-ms="rate"][data-id="${CSS.escape(b.dataset.id)}"][data-r="${b.dataset.r}"]`); },
  open(u, b) {
    const id = b.dataset.id;
    if (open.has(id)) open.delete(id); else open.add(id);
    if (editing === id) editing = "";
    redraw(`[data-ms="open"][data-id="${CSS.escape(id)}"]`);
  },
  show(u, b) {
    const id = b.dataset.id;
    open.add(id); redraw();
    flash(`ms-${id}`);
    $(`ms-${id}`)?.querySelector("[data-ms='open']")?.focus({ preventScroll: true });
  },
  add(u, b) { closeForms(); adding = b.dataset.track; redraw(`[data-additem="${CSS.escape(adding)}"] [name=title]`); },
  paste(u, b) { closeForms(); adding = pasting = b.dataset.track; redraw(`[data-additem="${CSS.escape(adding)}"] [name=list]`); $(`mst-${adding}`)?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" }); },
  mode(u, b) { pasting = b.dataset.paste === "1" ? b.dataset.track : ""; redraw(`[data-ms="mode"][data-track="${CSS.escape(b.dataset.track)}"][data-paste="${b.dataset.paste}"]`); },
  edit(u, b) { closeForms(); editing = b.dataset.id; redraw(`[data-edit="${CSS.escape(editing)}"] [name=title]`); },
  cancel(u, b) {
    const f = b.closest("form"), d = f?.dataset || {};
    const back = d.edit ? `[data-ms="edit"][data-id="${CSS.escape(d.edit)}"]` : d.step && d.step !== "new" ? `[data-ms="editstep"][data-track="${CSS.escape(d.step)}"]`
      : d.step ? '[data-ms="addstep"]' : d.world ? '[data-ms="editworld"], [data-ms="make"]' : `[data-ms="add"][data-track="${CSS.escape(d.additem || "")}"]`;
    closeForms();
    redraw(back);
  },
  delete(u, b) { deleteItem(u, b.dataset.id); },
  reset(u) { reset(u); },
  editworld() { closeForms(); worldEdit = true; redraw("[data-world] [name=name]"); },
  delworld(u) { deleteWorld(u); },
  addstep() { closeForms(); stepEdit = "new"; redraw('[data-step="new"] [name=name]'); },
  editstep(u, b) { closeForms(); stepEdit = b.dataset.track; redraw(`[data-step="${CSS.escape(stepEdit)}"] [name=name]`); },
  movestep(u, b) { moveStep(u, b.dataset.track, Number(b.dataset.dir)); },
  delstep(u, b) { deleteStep(u, b.dataset.track); },
};

function wire() {
  const el = root();
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-ms]");
    if (!b) return;
    if (b.dataset.ms === "make") { closeForms(); making = true; redraw(); const n = el.querySelector('[data-world="new"] [name=name]'); if (n) { n.value = b.dataset.name || ""; n.focus(); } return; }
    if (b.dataset.ms === "cancel" && b.closest('[data-world="new"]')) { closeForms(); redraw('[data-ms="make"]'); return; }
    const u = universeOf(route()?.[1]);
    if (!u) return;
    if (NEEDS_PROGRESS.includes(b.dataset.ms) && prefs.get() === undefined) { toast("Still loading your progress…", { kind: "info" }); return; }
    ACTIONS[b.dataset.ms]?.(u, b);
  });
  el.addEventListener("submit", (ev) => {
    const form = ev.target;
    ev.preventDefault();
    if (form.dataset.world === "new") { submitWorld(form); return; }
    const u = universeOf(route()?.[1]);
    if (!u) return;
    if (form.dataset.world) { submitWorld(form); return; }
    if (form.dataset.step) { submitStep(u, form); return; }
    if (form.dataset.additem) { if (!u.made && prefs.get() === undefined) return; addItems(u, form); return; }
    if (form.dataset.note) {
      if (prefs.get() === undefined) return;
      const id = form.dataset.note, text = form.querySelector("textarea").value, it = tracksOf(u, mine(u)).flatMap((t) => t.items).find((x) => x.id === id);
      delete form.dataset.dirty;
      save(u, withNote(mine(u), id, text), text.trim() ? `Note saved for ${it?.title || "it"}.` : "Note cleared.");
      redraw(`[data-note="${CSS.escape(id)}"] button[type=submit]`);
    }
  });
  const typed = (ev) => {
    if (ev.target.id === "msSearch") { query = ev.target.value; $("msResults").innerHTML = resultsHtml(); return; }
    const form = ev.target.closest("form[data-form]");
    if (!form) return;
    form.dataset.dirty = "1"; // a change from another phone waits until this is saved or cancelled
    if (form.dataset.paste !== undefined) paintPreview(form);
  };
  el.addEventListener("input", typed);
  el.addEventListener("change", typed);
  el.addEventListener("keydown", (ev) => {
    if (ev.target.id === "msSearch") {
      if (ev.key === "Enter") ev.target.blur();
      if (ev.key === "Escape") { query = ev.target.value = ""; $("msResults").innerHTML = resultsHtml(); }
      return;
    }
    if (ev.key === "Escape" && ev.target.closest("form[data-form]:not([data-dirty]):not([data-note])")) ev.target.closest("form").querySelector('[data-ms="cancel"]')?.click();
  });
  el.addEventListener("focusout", () => { setTimeout(() => { if (pending && !el.querySelector("form[data-dirty]")) refreshMastery(); }, 0); });
}
