// Mastery, a section of Grow → Pursuits (built 20 Dec 2026): #mastery lists the universes, #mastery/<id> is one universe:
// rank and XP, what's up next, each step's items with a tick, rating and note, badges, and your own items added to a step.
// Universes are data (universes.js); XP, ranks and badges are worked out in logic/mastery.js. Progress is the signed-in
// person's own and follows them to any phone: prefs/{person}.mastery (shape in logic/mastery.js). The other person's
// rank shows as one line on the hero (family reads, like the rest of the journal); nobody changes anyone else's.
import { UNIVERSES } from "./universes.js";
import { summary, tracksOf, stateOf, withState, withRating, withNote, cleanItem, kindLabel, xpOf, hoursText, ranksOf,
  KINDS, STATE_LABEL, RANK_AT, EXTRAS_MAX, TITLE_MAX, NOTE_MAX } from "../../logic/mastery.js";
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
let editing = "";          // the own item being changed
let pending = false;       // a redraw held back while someone is typing

const route = (hash = location.hash) => /^#mastery(?:\/([\w-]+))?$/.exec(hash);
const universeOf = (id) => UNIVERSES.find((u) => u.id === id);
const mine = (u) => work[u.id] || null;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const root = () => $("mastery");

export function initMastery(o = {}) {
  nameOf = o.nameOf || nameOf;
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
    adding = editing = "";
    refreshMastery(true);
  });
}

/** Draws the page that's open. A form with typing in it is never wiped by a change from another phone. */
export function refreshMastery(force = false) {
  const r = route();
  if (!r || !selfId()) return;
  const u = universeOf(r[1]);
  if (r[1] && !u) { location.replace("#mastery"); return; }
  if (!force && root().querySelector("form[data-dirty]")) { pending = true; return; }
  pending = false;
  root().innerHTML = u ? pageHtml(u) : listHtml();
  if (u) paintPartner();
}

// ---------- the list ----------
const NAV = `<nav class="chips sk-nav" aria-label="Pursuits pages"><a class="chip" href="#activities" aria-pressed="false">${ico("check")} My list</a><a class="chip" href="#crochet" aria-pressed="false">${ico("yarn")} Crochet</a><a class="chip" href="#mastery" aria-pressed="true">${ico("star")} Mastery</a></nav>`;
const tint = (u) => `--u: var(${u.tint || "--accent"})`;

function cardHtml(u) {
  const s = summary(u, mine(u));
  const tag = !s.started ? "Not started" : s.finished ? `${esc(s.rank.name)} · all done` : `${esc(s.rank.name)} · ${s.pct}%`;
  return `<li><a class="ms-card" href="#mastery/${u.id}" style="${tint(u)}">
    <span class="ms-cardart" aria-hidden="true">${u.art()}${ringSvg(s.pct)}</span>
    <span class="ms-cardtxt"><b>${esc(u.name)}</b><span>${esc(u.blurb)}</span>
      <span class="ms-cardmeta">${s.count} things · ${u.tracks.length} steps${s.next && s.started ? ` · next: ${esc(s.next.title)}` : ""}</span>
      <span class="gtag${s.started ? " on" : ""}">${tag}</span></span></a></li>`;
}
const ringSvg = (pct) => (pct ? `<svg class="ms-ringpct" viewBox="0 0 120 120"><circle cx="60" cy="60" r="56" pathLength="100" stroke-dasharray="${pct} 100"/></svg>` : "");
function resultsHtml() {
  const { hits, close } = findByName(UNIVERSES, query);
  if (hits.length) return `<ul class="glist">${hits.map(cardHtml).join("")}</ul>`;
  return `<p class="note">Nothing called "${esc(query.trim())}".</p>${close.length ? `<p class="note">Did you mean ${close.map((u) => `<a href="#mastery/${u.id}">${esc(u.name)}</a>`).join(", ")}?</p>` : ""}`;
}
function listHtml() {
  return `${NAV}<section class="panel ms-list" aria-labelledby="msTitle">
    <p class="eyebrow">Mastery</p>
    <h2 id="msTitle">Universes to master</h2>
    <p class="note">Work through a story world in a good order: films, series, games, comics and lore. Each one you finish earns XP and moves you up a rank. Your progress is your own, on any phone.</p>
    ${UNIVERSES.length >= SEARCH_MIN ? `<input type="search" id="msSearch" class="gsearch" placeholder="Search ${UNIVERSES.length} universes" aria-label="Search universes" autocomplete="off" enterkeyhint="search" value="${esc(query)}">` : ""}
    <div id="msResults">${resultsHtml()}</div>
  </section>`;
}

// ---------- one universe ----------
function heroHtml(u, s) {
  const names = ranksOf(u), next = s.rank.next;
  const within = next ? Math.round(((s.pct - s.rank.at) / (next.at - s.rank.at)) * 100) : 100;
  return `<section class="panel ms-hero" id="msHero" data-card="ms-hero" aria-labelledby="msName">
    <div class="ms-herotop">
      <div class="ms-heroart" aria-hidden="true">${u.art()}</div>
      <div class="ms-heroinfo">
        <p class="eyebrow">Mastery</p>
        <h2 id="msName">${esc(u.name)}</h2>
        <p class="note">${esc(u.tagline)}</p>
      </div>
    </div>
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
  if (!s.next) return `<section class="panel ms-next is-done" data-card="ms-next"><p class="eyebrow">Up next</p>
    <h2>You've seen it all</h2><p class="note">Every step is done${s.skipped ? ` (${s.skipped} skipped)` : ""}. Add something new to a step any time, and it'll show up here.</p></section>`;
  const it = s.next, st = stateOf(mine(u), it.id), track = u.tracks.find((t) => t.id === it.track);
  return `<section class="panel ms-next" data-card="ms-next" aria-labelledby="msNextT">
    <div class="ms-nextart" aria-hidden="true">${u.trackArt?.[it.track]?.() || ""}</div>
    <div class="ms-nexttxt">
      <p class="eyebrow">${st === "now" ? "You're watching" : s.started ? "Up next" : "Start here"} · ${esc(track?.name || "Your own")}</p>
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
  return `<section class="panel ms-badges" data-card="ms-badges" aria-labelledby="msBadgesT">
    <h2 id="msBadgesT">Badges</h2>
    <ul class="ms-medals">${s.steps.map((t) => `<li class="${t.complete ? "is-got" : ""}">
      <span class="ms-badgeart" aria-hidden="true">${u.trackArt?.[t.id]?.() || ico("star")}</span>
      <b>${esc(t.badge)}</b><span>${t.complete ? "Earned" : `${t.done} of ${t.count}`}</span></li>`).join("")}</ul>
  </section>`;
}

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

function moreHtml(u, it, st, saved) {
  if (it.own && editing === it.id) return `<div class="ms-more">${itemFormHtml(u, it.track, it)}</div>`;
  return `<div class="ms-more">
    ${it.note ? `<p>${esc(it.note)}</p>` : ""}
    ${it.tip ? `<p class="ms-tip">${ico("bulb")} ${esc(it.tip)}</p>` : ""}
    ${it.link ? `<p><a href="${esc(it.link)}" target="_blank" rel="noopener">Open ${esc(new URL(it.link).hostname.replace(/^www\./, ""))} ↗</a></p>` : ""}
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
    ${it.own ? `<div class="actions"><button type="button" class="mini" data-ms="edit" data-id="${esc(it.id)}">Change it</button><button type="button" class="mini danger" data-ms="delete" data-id="${esc(it.id)}">Delete it</button></div>` : ""}
  </div>`;
}

// One form for a new own item (above the list it adds to) and for changing one.
function itemFormHtml(u, track, it = null) {
  const id = it ? `e-${it.id}` : `a-${track}`;
  return `<form class="ms-addform" data-form data-additem="${esc(track)}"${it ? ` data-edit="${esc(it.id)}"` : ""} novalidate>
    <label for="msf-t-${id}">${it ? "Name" : "What is it?"}</label>
    <input id="msf-t-${id}" name="title" maxlength="${TITLE_MAX}" autocomplete="off" placeholder="e.g. Alien: Isolation 2" value="${esc(it?.title || "")}">
    <div class="ms-addrow">
      <label>Kind<select name="kind">${KINDS.map((k) => `<option value="${k.id}"${(it?.kind || "film") === k.id ? " selected" : ""}>${k.label}</option>`).join("")}</select></label>
      <label>Year<input name="year" inputmode="numeric" maxlength="4" placeholder="2026" value="${esc(it?.year ?? "")}"></label>
      <label>Minutes<input name="mins" inputmode="numeric" maxlength="4" placeholder="120" value="${esc(it?.mins ?? "")}"></label>
    </div>
    <label for="msf-n-${id}">Why it's here <span class="note">(optional)</span></label>
    <input id="msf-n-${id}" name="note" maxlength="${NOTE_MAX}" autocomplete="off" value="${esc(it?.note || "")}">
    <p class="note" data-msg role="status"></p>
    <div class="actions"><button type="submit" class="primary">${it ? "Save" : "Add it"}</button><button type="button" class="mini" data-ms="cancel">Cancel</button></div>
  </form>`;
}

function trackHtml(u, t, s) {
  const step = s.steps.find((x) => x.id === t.id), i = u.tracks.findIndex((x) => x.id === t.id);
  return `<section class="panel ms-track${step.complete ? " is-done" : ""}" id="mst-${esc(t.id)}" data-card="mst-${esc(t.id)}" aria-labelledby="mstt-${esc(t.id)}">
    <div class="ms-trackhead">
      <span class="ms-trackart" aria-hidden="true">${u.trackArt?.[t.id]?.() || ""}</span>
      <div><p class="eyebrow">Step ${i + 1}</p><h2 id="mstt-${esc(t.id)}">${esc(t.name)}</h2></div>
      <span class="count">${step.complete ? `${ico("check")} ${esc(t.badge)}` : `${step.done} of ${step.count}`}</span>
    </div>
    ${t.intro ? `<p class="note">${esc(t.intro)}</p>` : ""}
    <div class="ms-trackbar" role="img" aria-label="${step.done} of ${step.count} done"><i style="width:${step.count ? Math.round((step.done / step.count) * 100) : 0}%"></i></div>
    ${adding === t.id ? itemFormHtml(u, t.id) : `<div class="actions ms-addbtn"><button type="button" class="mini" data-ms="add" data-track="${esc(t.id)}">${ico("plus")} Add to this step</button></div>`}
    <ol class="ms-items">${t.items.map((it) => itemHtml(u, { ...it, track: t.id })).join("")}</ol>
  </section>`;
}

function footHtml(u) {
  return `<section class="panel ms-foot" data-card="ms-foot">
    <h2>About this guide</h2>
    <p class="note">${esc(u.credit || "")}</p>
    <p class="note">Skipped things don't count against you: they're left out of your XP. Your own additions earn XP like the rest.</p>
    <div class="actions"><button type="button" class="mini" data-ms="reset">Start ${esc(u.name)} over</button></div>
  </section>`;
}

function pageHtml(u) {
  const s = summary(u, mine(u)), tracks = tracksOf(u, mine(u));
  return `<div class="ms-page" style="${tint(u)}">
    <div class="fdtop"><a class="btn" href="#mastery">← All universes</a></div>
    ${heroHtml(u, s)}${nextHtml(u, s)}${badgesHtml(u, s)}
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
  el.textContent = s?.started ? `${nameOf(other) || "The other person"} is ${/^[AEIOU]/.test(s.rank.name) ? "an" : "a"} ${s.rank.name} here (${s.pct}%).` : "";
  el.hidden = !el.textContent;
}

// ---------- changes ----------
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
  if (now.rank.i > old.rank.i) { celebrate(); toast(`Rank up! You're now ${/^[AEIOU]/.test(now.rank.name) ? "an" : "a"} ${now.rank.name}.`, { action: undo }); }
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
function redraw(focusSel) {
  const y = scrollY, keep = [...root().querySelectorAll("form[data-dirty]")].map((f) => ({
    sel: f.dataset.note ? `[data-note="${CSS.escape(f.dataset.note)}"]` : f.dataset.edit ? `[data-edit="${CSS.escape(f.dataset.edit)}"]` : `[data-additem="${CSS.escape(f.dataset.additem)}"]:not([data-edit])`,
    vals: [...f.elements].filter((x) => x.name || x.tagName === "TEXTAREA").map((x) => [x.name || "", x.value]),
  }));
  refreshMastery(true);
  for (const k of keep) {
    const f = root().querySelector(`form${k.sel}`);
    if (!f) continue;
    f.dataset.dirty = "1";
    k.vals.forEach(([name, v]) => { const x = name ? f.elements[name] : f.querySelector("textarea"); if (x) x.value = v; });
  }
  scrollTo(0, y);
  if (focusSel) keepFocus(focusSel);
}

function addOwn(u, form) {
  const f = new FormData(form), editId = form.dataset.edit || "";
  const r = cleanItem({ title: f.get("title"), kind: f.get("kind"), year: f.get("year"), mins: f.get("mins"), note: f.get("note"), track: form.dataset.additem }, u.tracks.map((t) => t.id));
  const msg = form.querySelector("[data-msg]");
  if (!r.ok) { msg.textContent = r.why; form.querySelector("[name=title]").focus(); return; }
  const p = mine(u) || {}, extras = Array.isArray(p.extras) ? p.extras : [], at = Date.now();
  if (!editId && extras.length >= EXTRAS_MAX) { msg.textContent = `That's ${EXTRAS_MAX} of your own already. Delete one to add another.`; return; }
  const id = editId || `own-${at.toString(36)}`;
  const list = editId ? extras.map((x) => (x.id === editId ? { ...r.item, id, created: x.created || at, updated: at } : x)) : [...extras, { ...r.item, id, created: at, updated: at }];
  delete form.dataset.dirty;
  adding = editing = "";
  open.add(id);
  save(u, { ...p, extras: list, started: p.started || today(), updated: at }, editId ? `${r.item.title} changed.` : `${r.item.title} added to ${u.tracks.find((t) => t.id === r.item.track).name}.`);
  redraw();
  const row = $(`ms-${id}`);
  row?.classList.add("lflash");
  row?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "center" });
}

async function deleteOwn(u, id) {
  const p = mine(u), it = p?.extras?.find((x) => x.id === id);
  if (!it) return;
  const ok = await confirmDelete({ title: `Delete ${it.title}?`, yes: "Delete it", body: "<p>It comes off this step, with your tick, rating and note for it. The guide's own items stay.</p>" });
  if (!ok) return;
  open.delete(id); editing = "";
  await save(u, { ...p, extras: p.extras.filter((x) => x.id !== id), items: { ...p.items, [id]: { s: "todo", r: 0, note: "", at: today() } }, updated: Date.now() }, `${it.title} deleted.`);
  redraw();
}

async function reset(u) {
  const p = mine(u);
  if (!p) return;
  const ok = await confirmDelete({ title: `Start ${u.name} over?`, yes: "Clear my progress",
    body: "<p>Every tick, rating and note here goes back to not started, and your rank back to the first. Things you added yourself stay on their steps.</p>" });
  if (!ok) return;
  const items = Object.fromEntries(Object.keys(p.items || {}).map((k) => [k, { s: "todo", r: 0, note: "", at: today() }]));
  open.clear();
  await save(u, { ...p, items, started: today(), updated: Date.now() }, `${u.name} is back to the start.`);
  redraw();
  scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
}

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
    const row = $(`ms-${id}`);
    row?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "center" });
    row?.classList.add("lflash");
    row?.querySelector("[data-ms='open']")?.focus({ preventScroll: true });
  },
  add(u, b) { adding = b.dataset.track; editing = ""; redraw(`[data-additem="${CSS.escape(adding)}"] [name=title]`); },
  edit(u, b) { editing = b.dataset.id; adding = ""; redraw(`[data-edit="${CSS.escape(editing)}"] [name=title]`); },
  cancel(u, b) {
    const form = b.closest("form"), back = form?.dataset.edit ? `[data-ms="edit"][data-id="${CSS.escape(form.dataset.edit)}"]` : `[data-ms="add"][data-track="${CSS.escape(form?.dataset.additem || "")}"]`;
    adding = editing = "";
    redraw(back);
  },
  delete(u, b) { deleteOwn(u, b.dataset.id); },
  reset(u) { reset(u); },
};

function wire() {
  const el = root();
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-ms]"), u = universeOf(route()?.[1]);
    if (!b || !u) return;
    if (prefs.get() === undefined && b.dataset.ms !== "open" && b.dataset.ms !== "show") { toast("Still loading your progress…", { kind: "info" }); return; } // a tap now would write over what's saved
    ACTIONS[b.dataset.ms]?.(u, b);
  });
  el.addEventListener("submit", (ev) => {
    const form = ev.target, u = universeOf(route()?.[1]);
    if (!u) return;
    ev.preventDefault();
    if (prefs.get() === undefined) return;
    if (form.dataset.additem) { addOwn(u, form); return; }
    if (form.dataset.note) {
      const id = form.dataset.note, text = form.querySelector("textarea").value, it = tracksOf(u, mine(u)).flatMap((t) => t.items).find((x) => x.id === id);
      delete form.dataset.dirty;
      save(u, withNote(mine(u), id, text), text.trim() ? `Note saved for ${it?.title || "it"}.` : "Note cleared.");
      redraw(`[data-note="${CSS.escape(id)}"] button[type=submit]`);
    }
  });
  el.addEventListener("input", (ev) => {
    if (ev.target.id === "msSearch") { query = ev.target.value; $("msResults").innerHTML = resultsHtml(); return; }
    const form = ev.target.closest("form[data-form]");
    if (form) form.dataset.dirty = "1"; // a change from another phone waits until this is saved or cancelled
  });
  el.addEventListener("keydown", (ev) => {
    if (ev.target.id === "msSearch") {
      if (ev.key === "Enter") ev.target.blur();
      if (ev.key === "Escape") { query = ev.target.value = ""; $("msResults").innerHTML = resultsHtml(); }
      return;
    }
    if (ev.key === "Escape" && ev.target.closest("form[data-additem]:not([data-dirty])")) ev.target.closest("form").querySelector('[data-ms="cancel"]')?.click();
  });
  el.addEventListener("focusout", () => { setTimeout(() => { if (pending && !el.querySelector("form[data-dirty]")) refreshMastery(); }, 0); });
}
