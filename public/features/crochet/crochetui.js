// Crochet, a section of Activities: #crochet lists the designs, #crochet/<design id> is that design's tutorial.
// The designs are data (designs.js); stitch counts and progress are worked out in logic/crochet.js, draw.js draws a round.
// How far each person has got follows them to any phone: prefs/{person}.crochet[<design id>] →
// { version, done: { <piece>: steps }, started, updated, resting? }. `resting` = put away for now: it stops coming up on
// Grow (next move, Pick up where you left off, Pursuits) until it's picked up again or a round is ticked. Always the signed-in person's own progress, not who "For" shows.
// Only signed-in people get the whole tutorial: the demo shows a sneak peek (the first rounds), and nothing is drawn
// at all while nobody is signed in (the landing page has its own sneak peek, peek.js).
import { DESIGNS, drawing, family } from "./designs.js";
import { yarnVars, stepHtml, shapeHtml, lockHtml } from "./draw.js";
import { yarnCardHtml, shopCheckHtml } from "./yarncard.js";
import { partRows, copies, pieceKey, total, doneIn, tapRow, stepRow, versionOf, partsOf, progress, nextLabel, PEEK_ROWS } from "../../logic/crochet.js";
import { findByName, SEARCH_MIN } from "../../logic/search.js";
import { ownPrefs } from "../../shell/prefs.js";
import { confirmDelete } from "../../core/confirm.js";
import { unfold } from "../../core/collapse.js";
import { selfId } from "../../core/owner.js";
import { toast } from "../../core/toast.js";
import { ico } from "../../core/icons.js";
import { $, esc, today } from "../../core/util.js";

let guestMode = false;
const guestLooks = ["loreng-soldier", "loreng-soldier-tudung"];
let prefs = ownPrefs("crochet");
let peeking = false, signIn = () => {}, onChange = () => {}; // the demo: only a sneak peek, and how to go and sign in
let work = {};          // every design's progress, as saved
let shown = "";         // what's drawn now: "list" or "<design>/<version>"
let query = "";         // the list's search, while the app is open
const piece = {};       // which copy of a part shows ("legs" → 2), while the app is open

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function route(hash = location.hash) {
  const match = /^#crochet(?:\/([\w-]+))?$/.exec(hash);
  if (!guestMode || guestLooks.includes(match?.[1])) return match;
  return [null, guestLooks[0]];
}
const designOf = (id) => DESIGNS.find((d) => d.id === id);
const mine = (d) => work[d.id] || {};
// The size last picked; a doll not opened before starts on the size picked for its other look.
const versionId = (d) => versionOf(d, mine(d).version || family(d).map((x) => mine(x).version).find(Boolean)).id;
// What a page shows: everything, or in a sneak peek the first part's first rounds.
const partsShown = (d) => { const parts = partsOf(d, versionId(d)); return peeking ? parts.slice(0, 1) : parts; };
const rowsShown = (part) => { const rows = partRows(part); return peeking ? rows.slice(0, PEEK_ROWS) : rows; };

export function initCrochet(o = {}) {
  ({ peek: peeking = false, signIn = () => {}, onChange = () => {} } = o);
  if (o.guestPrefs) {
    guestMode = true;
    prefs = o.guestPrefs;
    work = prefs.get();
  }
  wire();
  prefs.changed(() => {
    const got = prefs.get();
    if (got === undefined || JSON.stringify(got || {}) === JSON.stringify(work)) return;
    work = structuredClone(got || {});
    refreshCrochet();
    onChange(); // Grow's next move and Pursuits follow where you are
  });
  addEventListener("hashchange", (ev) => {
    if (!route()) return;
    const was = new URL(ev.oldURL).hash, from = designOf(route(was)?.[1]), to = designOf(route()[1]);
    const look = from && to && from !== to && family(to).includes(from); // another look of the same doll: the page stays put
    if (was !== location.hash && !look) scrollTo(0, 0);
    refreshCrochet();
    if (look) $("crochet").querySelector(`[data-look="${to.id}"]`)?.focus({ preventScroll: true });
  });
}

// Draws the page that's open; a tutorial already on screen is only brought up to date, so nothing jumps.
export function refreshCrochet() {
  const r = route();
  if (!r || (!guestMode && !selfId())) return; // nobody signed in: no tutorial in the page
  const d = designOf(r[1]);
  if (r[1] && !d) { location.replace("#crochet"); return; }
  const want = d ? `${d.id}/${versionId(d)}` : "list";
  if (d && shown === want) { paintAll(d); return; }
  shown = want;
  $("crochet").innerHTML = d ? pageHtml(d) : listHtml();
  if (d) paintAll(d);
}

// ---------- for Grow (Today's next move, Pursuits) ----------
// The signed-in person's designs in progress (started, not finished), the one worked on most recently first:
// [{ id, name, version, next, pct, updated, art }]. `art` is the design's own finished drawing, for the card.
// null while the saved progress is still loading.
export function crochetResume() {
  if (guestMode || peeking || !selfId()) return [];
  if (prefs.get() === undefined) return null;
  return DESIGNS.map((d) => {
    const v = versionOf(d, versionId(d)), p = progress(d, v.id, mine(d).done);
    if (!p.started || !p.next || mine(d).resting) return null;
    return { id: d.id, name: d.name, version: v.name, next: nextLabel(p.next), pct: p.pct, updated: mine(d).updated || 0,
      art: `<span class="cr-art" style="${yarnVars(d)}" aria-hidden="true">${drawing(d, "finished", { version: v.id, plain: true })}</span>` };
  }).filter(Boolean).sort((a, b) => b.updated - a.updated);
}

// Rest a design (decided 16 Dec 2026: an unfinished one kept coming up on Today with no way to put it away) or pick it
// up again. Its ticks stay; only Grow stops offering it. From the tutorial, the next move's ⋯ and Grow's cards.
export function restCrochet(id, on = true, quiet = false) {
  const d = designOf(id);
  if (!d || prefs.get() === undefined || !!mine(d).resting === on) return;
  save(d, { resting: on });
  refreshCrochet(); onChange();
  if (!quiet) toast(on ? `${d.name} is resting. It won't come up on Today until you pick it up again.` : `${d.name} is back on Today.`,
    { action: { label: "Undo", run: () => restCrochet(id, !on, true) } });
}

// ---------- the designs ----------
const NAV = `<nav class="chips sk-nav" aria-label="Pursuits pages"><a class="chip" href="#activities" aria-pressed="false">${ico("check")} My list</a><a class="chip" href="#crochet" aria-pressed="true">${ico("yarn")} Crochet</a><a class="chip" href="#mastery" aria-pressed="false">${ico("star")} Mastery</a><a class="chip" href="/chess.html">${ico("chess")} Chess</a></nav>`; // Pursuits' own pages (the Grow tabs are above)

function cardHtml(d) {
  const p = progress(d, versionId(d), mine(d).done), v = versionOf(d, versionId(d));
  const tag = peeking ? `${ico("lock")} Sneak peek` : !p.started ? "Not started" : !p.next ? "Finished" : `${mine(d).resting ? "Resting · " : ""}${p.pct}% · ${v.name}`;
  return `<li><a class="cr-card" href="#crochet/${d.id}" style="${yarnVars(d)}">
    <span class="cr-thumb" aria-hidden="true">${drawing(d, "finished", { version: v.id, plain: true })}</span>
    <span class="cr-txt"><b>${esc(d.name)}</b><span>${esc(d.blurb)}</span>
      <span class="cr-meta">${esc(d.level)} · ${d.versions.map((x) => esc(x.name.toLowerCase())).join(" or ")}</span>
      <span class="gtag${p.started && !peeking ? " on" : ""}">${tag}</span></span></a></li>`;
}
function resultsHtml() {
  const { hits, close } = findByName(DESIGNS, query);
  if (hits.length) return `<ul class="glist">${hits.map(cardHtml).join("")}</ul>`;
  return `<p class="note">Nothing called "${esc(query.trim())}".</p>${close.length ? `<p class="note">Did you mean ${close.map((d) => `<a href="#crochet/${d.id}">${esc(d.name)}</a>`).join(", ")}?</p>` : ""}`;
}
function listHtml() {
  return `${NAV}<section class="panel cr-list" id="crochetList" aria-labelledby="crTitle">
    <p class="eyebrow">Crochet</p>
    <h2 id="crTitle">Designs to make</h2>
    <p class="note">${peeking ? "Pick one for a sneak peek. The whole tutorial opens when you sign in." : "Pick one to see the whole tutorial. Tick each round as you go and it remembers your place, on any phone."}</p>
    ${DESIGNS.length >= SEARCH_MIN ? `<input type="search" id="crSearch" class="gsearch" placeholder="Search ${DESIGNS.length} designs" aria-label="Search designs" autocomplete="off" enterkeyhint="search" value="${esc(query)}">` : ""}
    <div id="crResults">${resultsHtml()}</div>
  </section>`;
}

// ---------- one tutorial ----------
const stateOf = (r, now) => (now >= r.end ? "done" : now >= r.at ? "now" : "todo");
function rowHtml(d, part, copy, r, i, now) {
  const s = stateOf(r, now), data = `data-part="${part.id}" data-copy="${copy}" data-i="${i}"`;
  const name = r.do ? r.label.replace("–", " to ") : "this step";
  const count = r.do && r.n > 1 && s === "now" ? `<span class="cr-count" role="group" aria-label="Rounds done">
      <button type="button" data-cr="less" ${data} aria-label="One round less"${now <= r.at ? " disabled" : ""}>−</button>
      <b aria-live="polite">${now - r.at} of ${r.n}</b>
      <button type="button" class="primary" data-cr="more" ${data} aria-label="One more round done">+ 1 round</button></span>` : "";
  return `<li class="cr-row is-${s}">
    <button type="button" class="cr-tick" data-cr="tick" ${data} aria-pressed="${s === "done"}" aria-label="${s === "done" ? `Untick ${name}` : `Done with ${name}`}">${s === "done" ? ico("check") : ""}</button>
    <div class="cr-step">${stepHtml(d, r, { copy, version: versionId(d) })}${count}</div></li>`;
}

function partHtml(d, part) {
  const art = part.art ? drawing(d, part.art, { version: versionId(d) }) : "";
  return `<section class="panel cr-part" id="cr-${part.id}" data-partcard="${part.id}" aria-labelledby="crp-${part.id}">
    <div class="cr-phead"><div><h2 id="crp-${part.id}">${esc(part.name)}</h2>
      <p class="note">${[copies(part) > 1 ? `Make ${copies(part)}` : "", part.hook ? `${part.hook} hook` : ""].filter(Boolean).join(" · ")}</p></div>
      <span class="count" data-partcount></span></div>
    <div class="cr-intro"><p>${part.intro}</p>${part.jobs ? "" : shapeHtml(part, d)}</div>
    ${art ? `<figure class="cr-fig">${art}</figure>` : ""}
    <div data-pieces></div>
    <ol class="cr-rows" data-rows></ol>
    ${peeking ? lockHtml(d, versionId(d), `<button type="button" class="primary" data-cr="signin">Sign in to see it all</button>`) : part.after ? `<p class="note">${part.after}</p>` : ""}
  </section>`;
}

// Another look of the same doll (male, female): its own tutorial and ticks. Right under the picture, which is the same
// height for every look, so the chips stay under the finger when you go back and forth. Not on the guest page (loreng.js),
// which opens one design only.
const availableLooks = (d) => family(d).filter(x => !guestMode || guestLooks.includes(x.id));
const looksHtml = (d) => (availableLooks(d).length < 2 ? "" : `<div class="chips cr-looks" role="group" aria-label="Which one">${availableLooks(d).map((x) => `<button type="button" class="chip" data-cr="look" data-look="${x.id}" aria-pressed="${x === d}">${esc(x.look)}</button>`).join("")}</div>`);
const only = (list, v) => list.filter((x) => !x.only || x.only === v.id);
const topHtml = (d, v) => `<section class="panel cr-top" id="cr-top" aria-labelledby="crName">
    <div class="cr-pic">${drawing(d, "finished", { version: v.id })}${looksHtml(d)}</div>
    <div class="cr-about">
      <p class="eyebrow">${peeking ? "Crochet tutorial · sneak peek" : "Crochet tutorial"}</p>
      <h2 id="crName">${esc(d.name)}</h2>
      <p>${esc(d.blurb)}</p>
      <div class="chips" role="group" aria-label="${d.pick || "Version"}">${d.versions.map((x) => `<button type="button" class="chip" data-cr="version" data-v="${x.id}" aria-pressed="${x.id === v.id}">${esc(x.name)}</button>`).join("")}</div>
      <dl class="cr-facts"><div><dt>Level</dt><dd>${esc(d.level)}</dd></div><div><dt>Size</dt><dd>${esc(v.size)}</dd></div><div><dt>Time</dt><dd>${esc(v.time)}</dd></div></dl>
      <div data-hero></div>
    </div>
  </section>`;
// The shop checklist's ticks, per device and per design (journal-cr-yarncheck → { <design id>: [check indices] }).
const SHOP_KEY = "journal-cr-yarncheck";
const shopAll = () => { try { return JSON.parse(localStorage.getItem(SHOP_KEY)) || {}; } catch { return {}; } };
const shopTicks = (d) => shopAll()[d.id] || [];
const needHtml = (d, v) => `<section class="panel cr-need" id="cr-need" aria-labelledby="crNeed">
    <h2 id="crNeed">What you need</h2>
    ${yarnCardHtml(d, v, shopTicks(d))}
    <ul class="cr-tools">${only(d.tools, v).map((t) => `<li>${t.text}</li>`).join("")}</ul>
    <h3>Gauge</h3><p class="note">${d.gauge}</p>
  </section>`;
const howHtml = (d, v) => `<section class="panel cr-how" id="cr-how" aria-labelledby="crHow">
    <h2 id="crHow">Before you start</h2>
    <ul class="cr-basics">${d.basics.map((b) => `<li>${b}</li>`).join("")}</ul>
    <details><summary>Stitches and short forms</summary><p class="note">${esc(d.terms)}</p>
      <dl class="cr-gloss">${only(d.stitches, v).map((s) => `<div><dt>${esc(s.k)}</dt><dd><b>${esc(s.name)}.</b> ${s.how}</dd></div>`).join("")}</dl></details>
  </section>`;
const fixHtml = (d) => `<section class="panel cr-fix" id="cr-fix" aria-labelledby="crFix">
    <h2 id="crFix">If something looks off</h2>
    ${d.fixes.map((f) => `<details><summary>${esc(f.q)}</summary><p>${f.a}</p></details>`).join("")}
    <p class="note">${esc(d.care)}</p>
    <p class="note">${esc(d.credit)}</p>
    <div class="actions"><button type="button" class="mini" data-cr="reset">Start this design over</button></div>
  </section>`;

function pageHtml(d) {
  const v = versionOf(d, versionId(d));
  return `<div class="cr-page" style="${yarnVars(d)}">
  ${guestMode ? "" : `<div class="fdtop"><a class="btn" href="#crochet">← All designs</a></div>`}
  ${topHtml(d, v)}${needHtml(d, v)}${peeking ? "" : howHtml(d, v)}
  ${partsShown(d).map((p) => partHtml(d, p)).join("")}
  ${peeking ? "" : fixHtml(d)}</div>`;
}

// Progress, in place: the top card, then each part's list. Run after drawing and after every tick.
function paintAll(d) { paintHero(d); partsShown(d).forEach((p) => paintPart(d, p)); }

function paintHero(d) {
  const el = $("crochet").querySelector("[data-hero]");
  if (!el) return;
  const p = progress(d, versionId(d), mine(d).done);
  // Only the part you're on (or any you've begun) lights up its next row.
  for (const part of partsShown(d)) {
    const begun = Array.from({ length: copies(part) }, (_, i) => doneIn(part, i + 1, mine(d).done)).some(Boolean);
    $(`cr-${part.id}`)?.classList.toggle("is-live", begun || p.next?.part === part);
  }
  el.innerHTML = peeking
    ? `<p class="note">${ico("lock")} This is a sneak peek. Sign in to see the whole tutorial.</p>
    <div class="actions"><button type="button" class="primary" data-cr="signin">Sign in</button></div>`
    : `<div class="cr-bar" role="img" aria-label="${p.pct}% done"><i style="width:${p.pct}%"></i></div>
    <p class="note">${!p.next ? "All done. It's finished!" : p.started ? `${p.pct}% done · next is ${esc(nextLabel(p.next))}` : "Not started yet."}</p>
    ${p.next && p.started && mine(d).resting ? `<p class="note">${ico("moon")} Resting. It won't come up on Today until you pick it up again.</p>` : ""}
    ${p.next ? `<div class="actions"><button type="button" class="primary" data-cr="go">${p.started ? "Continue" : "Start with the first round"}</button>${
      p.started ? (mine(d).resting ? `<button type="button" class="mini" data-cr="wake">Pick it up again</button>` : `<button type="button" class="mini" data-cr="rest">Rest it for now</button>`) : ""}</div>` : ""}`;
}

function paintPart(d, part) {
  const card = $(`cr-${part.id}`);
  if (!card) return;
  const n = copies(part), copy = Math.min(n, piece[part.id] || 1), done = mine(d).done, now = doneIn(part, copy, done);
  const all = total(part) * n, got = Array.from({ length: n }, (_, i) => doneIn(part, i + 1, done)).reduce((a, b) => a + b, 0);
  card.querySelector("[data-partcount]").textContent = got >= all ? "Done" : got ? `${got} of ${all} steps` : "";
  card.classList.toggle("is-done", got >= all);
  card.querySelector("[data-pieces]").innerHTML = n === 1 ? "" : `<div class="chips cr-pieces" role="group" aria-label="Which one">${Array.from({ length: n }, (_, i) => {
    const full = doneIn(part, i + 1, done) >= total(part);
    return `<button type="button" class="chip" data-cr="piece" data-part="${part.id}" data-copy="${i + 1}" aria-pressed="${i + 1 === copy}">${esc(part.copies?.[i] || `No. ${i + 1}`)}${full ? ` ${ico("check")}` : ""}</button>`;
  }).join("")}</div>`;
  card.querySelector("[data-rows]").innerHTML = rowsShown(part).map((r, i) => rowHtml(d, part, copy, r, i, now)).join("");
}

// ---------- ticking ----------
// Keeps the button that was tapped focused when its list is redrawn (keyboard and screen readers).
function refocus(b) {
  const { cr, part, copy, i } = b.dataset;
  const q = (act) => $("crochet").querySelector(`[data-cr="${act}"][data-part="${part}"]${copy ? `[data-copy="${copy}"]` : ""}${i ? `[data-i="${i}"]` : ""}`);
  (q(cr) || q("tick"))?.focus({ preventScroll: true });
}
function save(d, patch, ok) {
  const was = mine(d);
  work = { ...work, [d.id]: { started: today(), ...was, ...patch, updated: Date.now() } };
  return prefs.save(work, ok).catch(() => {});
}
// `jump` = it wasn't the next step that was tapped, so say what happened and offer the old place back (a stray tap
// must never lose where you were).
function setDone(d, part, copy, to, jump = "") {
  const was = doneIn(part, copy, mine(d).done), all = total(part), n = copies(part);
  if (to === was) return;
  const undo = { label: "Undo", run: () => setDone(d, part, copy, was) };
  const woke = !!mine(d).resting; // working on it = not resting any more
  save(d, { version: versionId(d), done: { ...mine(d).done, [pieceKey(part, copy)]: to }, ...(woke ? { resting: false } : {}) });
  if (woke) onChange();
  if (jump && to < all) toast(jump, { kind: "info", action: undo });
  if (to === all) {
    const left = Array.from({ length: n }, (_, i) => i + 1).find((c) => doneIn(part, c, mine(d).done) < all);
    const next = progress(d, versionId(d), mine(d).done).next;
    if (n > 1 && left) piece[part.id] = left; // on to the second one
    toast(!next ? `${d.name} is finished!` : n > 1 && left ? `${part.copies?.[copy - 1] || part.name} done. Now the other one.` : `${part.name} done. Next: ${next.part.name.toLowerCase()}.`, jump ? { action: undo } : {});
  }
  paintHero(d);
  paintPart(d, part);
}

function goNext(d) {
  const { next } = progress(d, versionId(d), mine(d).done);
  if (!next) return;
  piece[next.part.id] = next.copy;
  paintPart(d, next.part);
  const card = $(`cr-${next.part.id}`), row = card?.querySelector(".is-now");
  unfold(card);
  // From the very top of a part, show its intro too; further in, the row itself in the middle of the screen.
  (next.now === 0 ? card : row || card)?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: next.now === 0 ? "start" : "center" });
}

const ACTIONS = {
  yarncheck(d, b) {
    const i = Number(b.dataset.i), was = shopTicks(d), now = was.includes(i) ? was.filter((x) => x !== i) : [...was, i];
    localStorage.setItem(SHOP_KEY, JSON.stringify({ ...shopAll(), [d.id]: now }));
    $("crochet").querySelector("[data-yarncheck]").innerHTML = shopCheckHtml(d.yarnGuide, now);
    $("crochet").querySelector(`[data-cr="yarncheck"][data-i="${i}"]`)?.focus({ preventScroll: true });
    if (now.length === d.yarnGuide.checks.length && now.length > was.length) toast("All checked. Happy shopping!");
  },
  signin(d) { signIn(d.id); },
  version(d, b) { if (b.dataset.v !== versionId(d)) { save(d, { version: b.dataset.v }); refreshCrochet(); $("crochet").querySelector(`[data-v="${b.dataset.v}"]`)?.focus({ preventScroll: true }); } },
  look(d, b) { if (b.dataset.look !== d.id) location.replace(`#crochet/${b.dataset.look}`); }, // replace: Back still goes to the list
  go(d) { goNext(d); },
  rest(d) { restCrochet(d.id, true); $("crochet").querySelector('[data-cr="wake"]')?.focus({ preventScroll: true }); },
  wake(d) { restCrochet(d.id, false); $("crochet").querySelector('[data-cr="rest"]')?.focus({ preventScroll: true }); },
  piece(d, b) { piece[b.dataset.part] = Number(b.dataset.copy); paintPart(d, d.parts.find((p) => p.id === b.dataset.part)); refocus(b); },
  async reset(d) {
    const ok = await confirmDelete({ title: `Start ${d.name} over?`, yes: "Clear my ticks", body: `<p>Every round you ticked goes back to not done, in every ${(d.pick || "version").toLowerCase()}. The tutorial stays.</p>` });
    if (!ok) return;
    const done = Object.fromEntries(Object.keys(mine(d).done || {}).map((k) => [k, 0]));
    Object.keys(piece).forEach((k) => delete piece[k]);
    await save(d, { done, started: today() }, `${d.name} is back to the first round.`);
    paintAll(d);
  },
};
const NEEDS_NOTHING = ["go", "look", "signin", "yarncheck"]; // these save nothing, so they work before the saved progress has loaded
function rowAction(d, b) {
  const part = d.parts.find((p) => p.id === b.dataset.part), copy = Number(b.dataset.copy), r = partRows(part)[Number(b.dataset.i)], now = doneIn(part, copy, mine(d).done);
  const act = b.dataset.cr, to = act === "tick" ? tapRow(r, now) : stepRow(r, now, act === "more" ? 1 : -1);
  const step = r.do ? r.label : "that step";
  const jump = act !== "tick" || stateOf(r, now) === "now" ? "" : to < now ? `Back to before ${step}.` : `Everything up to ${step} is ticked.`;
  setDone(d, part, copy, to, jump);
  refocus(b);
}

function wire() {
  const el = $("crochet");
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-cr]"), d = designOf(route()?.[1]);
    if (!b || !d || (!NEEDS_NOTHING.includes(b.dataset.cr) && prefs.get() === undefined)) return; // not loaded yet: a tick would write over what's saved
    if (ACTIONS[b.dataset.cr]) ACTIONS[b.dataset.cr](d, b); else rowAction(d, b);
  });
  el.addEventListener("input", (ev) => { if (ev.target.id === "crSearch") { query = ev.target.value; $("crResults").innerHTML = resultsHtml(); } });
  el.addEventListener("keydown", (ev) => {
    if (ev.target.id !== "crSearch") return;
    if (ev.key === "Enter") ev.target.blur();
    if (ev.key === "Escape") { query = ev.target.value = ""; $("crResults").innerHTML = resultsHtml(); }
  });
}
