// Crochet, a section of Activities: #crochet lists the designs, #crochet/<design id> is that design's tutorial.
// The designs come from the private database (designs.js); stitch counts and progress are worked out in logic/crochet.js,
// draw.js draws. How far each person has got follows them to any phone: prefs/{person}.crochet[<design id>] →
// { version, done: { <piece>: steps }, started, updated }. Always the signed-in person's own progress, not who "For" shows.
// Only signed-in people have the whole tutorial. The demo only ever has the sneak peeks (peeks.js), and nothing is drawn at
// all while nobody is signed in (the landing page shows its own sneak peeks, peek.js).
import { PEEKS } from "./peeks.js";
import { initDesigns, startDesigns, stopDesigns, designs, designsChanged, addDesigns } from "./designs.js";
import { drawing, yarnVars, stepHtml, shapeHtml, cardBody, topHtml, needHtml, partNote, glossHtml, firstRows, lockHtml, FAMILY_ONLY } from "./draw.js";
import { partRows, copies, pieceKey, total, doneIn, tapRow, stepRow, versionOf, partsOf, progress, nextLabel } from "../../logic/crochet.js";
import { rich } from "../../logic/crochetfile.js";
import { findByName, SEARCH_MIN } from "../../logic/search.js";
import { ownPrefs } from "../../shell/prefs.js";
import { confirmDelete } from "../../core/confirm.js";
import { unfold } from "../../core/collapse.js";
import { selfId } from "../../core/owner.js";
import { toast } from "../../core/toast.js";
import { ico } from "../../core/icons.js";
import { $, esc, today } from "../../core/util.js";

const prefs = ownPrefs("crochet");
let demo = false, signIn = () => {}; // the demo: sneak peeks only, and how to go and sign in
let work = {};          // every design's progress, as saved
let shown = "";         // what's drawn now: "list", or a page and what it was drawn from
let query = "";         // the list's search, while the app is open
let said = "";          // what went wrong with the last pattern file (HTML), under the button
const piece = {};       // which copy of a part shows ("legs" → 2), while the app is open
const peekPick = {};    // the version picked on a sneak peek, while the app is open

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const route = () => /^#crochet(?:\/([\w-]+))?$/.exec(location.hash);
const designOf = (id) => designs()?.find((d) => d.id === id);
const peekOf = (id) => PEEKS.find((p) => p.id === id);
const mine = (d) => work[d.id] || {};
const versionId = (d) => versionOf(d, mine(d).version).id;

export function initCrochet(o) {
  ({ demo = false, signIn = () => {} } = o);
  initDesigns(o);
  wire();
  designsChanged(refreshCrochet);
  prefs.changed(() => {
    const got = prefs.get();
    if (got === undefined || JSON.stringify(got || {}) === JSON.stringify(work)) return;
    work = structuredClone(got || {});
    refreshCrochet();
  });
  addEventListener("hashchange", (ev) => {
    if (!route()) return;
    if (new URL(ev.oldURL).hash !== location.hash) { scrollTo(0, 0); said = ""; }
    refreshCrochet();
  });
}
export function startCrochet() { if (!demo) startDesigns(); }
export function stopCrochet() { stopDesigns(); }

// Draws the page that's open; a tutorial already on screen is only brought up to date, so nothing jumps.
export function refreshCrochet() {
  const r = route();
  if (!r || !selfId()) return; // nobody signed in: no tutorial in the page
  const d = designOf(r[1]), p = d ? null : peekOf(r[1]), loading = !demo && !designs();
  if (r[1] && loading) { draw("loading", `<section class="panel">${LOADING}</section>`); return; }
  if (r[1] && !d && !p) { location.replace("#crochet"); return; }
  if (p) { draw(`peek/${p.id}/${versionOf(p, peekPick[p.id]).id}/${said}`, peekHtml(p)); return; }
  if (!d) { draw("list", listHtml(loading), true); return; }
  draw(`${d.id}/${versionId(d)}/${d.updated}`, pageHtml(d));
  paintAll(d);
}
function draw(what, html, always = false) {
  if (shown === what && !always) return;
  shown = what;
  $("crochet").innerHTML = html;
}

// ---------- the designs ----------
const NAV = `<nav class="chips sk-nav" aria-label="Activities pages"><a class="chip" href="#activities" aria-pressed="false">${ico("check")} My list</a><a class="chip" href="#crochet" aria-pressed="true">${ico("yarn")} Crochet</a></nav>`;

const LOADING = `<p class="note">Opening your patterns… The first time needs the internet.</p>`;
// The family's designs, then any the journal knows of but doesn't have yet (the demo has none of them).
const everything = () => { const have = designs() || []; return [...have, ...PEEKS.filter((p) => !have.some((d) => d.id === p.id))]; };
function cardHtml(d) {
  const own = designOf(d.id), p = own && progress(d, versionId(d), mine(d).done);
  const tag = demo ? `${ico("lock")} Sneak peek` : !own ? "Not in your journal yet" : !p.started ? "Not started" : p.next ? `${p.pct}% · ${esc(versionOf(d, versionId(d)).name)}` : "Finished";
  return `<li><a class="cr-card" href="#crochet/${esc(d.id)}" style="${yarnVars(d)}">${cardBody(d, tag, own ? { on: p.started, version: versionId(d) } : {})}</a></li>`;
}
function resultsHtml() {
  const { hits, close } = findByName(everything(), query);
  if (hits.length) return `<ul class="glist">${hits.map(cardHtml).join("")}</ul>`;
  if (!query.trim()) return "";
  return `<p class="note">Nothing called "${esc(query.trim())}".</p>${close.length ? `<p class="note">Did you mean ${close.map((d) => `<a href="#crochet/${esc(d.id)}">${esc(d.name)}</a>`).join(", ")}?</p>` : ""}`;
}
function listHtml(loading) {
  const n = everything().length;
  return `${NAV}<section class="panel cr-list" id="crochetList" aria-labelledby="crTitle">
    <p class="eyebrow">Crochet</p>
    <h2 id="crTitle">Designs to make</h2>
    <p class="note">${demo ? "Pick one for a sneak peek. The whole tutorial opens when you sign in." : "Pick one to see the whole tutorial. Tick each round as you go and it remembers your place, on any phone."}</p>
    ${loading ? LOADING : `
    ${n >= SEARCH_MIN ? `<input type="search" id="crSearch" class="gsearch" placeholder="Search ${n} designs" aria-label="Search designs" autocomplete="off" enterkeyhint="search" value="${esc(query)}">` : ""}
    <div id="crResults">${resultsHtml()}</div>
    ${demo ? "" : `<div class="cr-add"><button type="button" data-cr="load">${ico("plus")} Add a design</button>
      <p class="note">From a pattern file. Loading one you already have brings it up to date and keeps your ticks.</p>${saidHtml()}</div>`}`}
  </section>`;
}
const saidHtml = () => (said ? `<div class="cr-said" role="alert">${said}</div>` : "");

// ---------- taking in a pattern file ----------
// The file box lives outside the page, so a redraw while the phone's file list is open never loses the answer.
let box = null;
function pickFile() {
  if (!box) {
    box = Object.assign(document.createElement("input"), { type: "file", accept: ".json,application/json", hidden: true });
    document.body.append(box);
    box.addEventListener("change", () => { const f = box.files[0]; if (f) takeIn(f); });
  }
  box.value = "";
  box.click();
}
export async function takeIn(file) {
  document.querySelectorAll("#crochet [data-cr=load]").forEach((b) => { b.disabled = true; });
  let names = [], problems = [];
  try { ({ names, problems } = await addDesigns(file)); } catch (_) { problems = ["That didn't save. Check your connection and load the file again."]; }
  said = problems.length ? `<p><b>Nothing was added.</b></p><ul>${problems.slice(0, 6).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
  shown = "";
  refreshCrochet();
  if (names.length) toast(`${names.join(" and ")} ${names.length > 1 ? "are" : "is"} in your journal.`);
}

// ---------- a sneak peek: the demo, or a design that isn't in the journal yet ----------
function peekHtml(p) {
  const v = versionOf(p, peekPick[p.id]);
  const how = demo
    ? { title: "Sign in to see the whole tutorial", buttons: `<button type="button" class="primary" data-cr="signin">Sign in to see it all</button>`, note: FAMILY_ONLY }
    : { title: "This pattern isn't in your journal yet", buttons: `<button type="button" class="primary" data-cr="load">Load its pattern file</button>${saidHtml()}`, note: "Load it once and it's on both your phones." };
  return `<div class="cr-page" style="${yarnVars(p)}">
  <div class="fdtop"><a class="btn" href="#crochet">← All designs</a></div>
  ${topHtml(p, v, "Crochet tutorial · sneak peek")}
  ${needHtml(p, v)}
  <section class="panel cr-part" id="cr-first" aria-labelledby="crFirst">
    <div class="cr-phead"><div><h2 id="crFirst">${esc(v.first.name)}</h2>${partNote(v.first)}</div></div>
    <p>${rich(v.first.intro)}</p>
    ${firstRows(p, v)}
    ${lockHtml(v, how)}
  </section></div>`;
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
  const art = part.art ? drawing(d, part.art, versionId(d)) : "";
  return `<section class="panel cr-part" id="cr-${part.id}" data-partcard="${part.id}" aria-labelledby="crp-${part.id}">
    <div class="cr-phead"><div><h2 id="crp-${part.id}">${esc(part.name)}</h2>${partNote(part)}</div>
      <span class="count" data-partcount></span></div>
    <div class="cr-intro"><p>${rich(part.intro)}</p>${part.jobs ? "" : shapeHtml(part, d)}</div>
    ${art ? `<figure class="cr-fig">${art}</figure>` : ""}
    <div data-pieces></div>
    <ol class="cr-rows" data-rows></ol>
    ${part.after ? `<p class="note">${rich(part.after)}</p>` : ""}
  </section>`;
}

const howHtml = (d, v) => `<section class="panel cr-how" id="cr-how" aria-labelledby="crHow">
    <h2 id="crHow">Before you start</h2>
    <ul class="cr-basics">${d.basics.map((b) => `<li>${rich(b)}</li>`).join("")}</ul>
    <details><summary>Stitches and short forms</summary><p class="note">${esc(d.terms)}</p>
      <dl class="cr-gloss">${glossHtml(d, v)}</dl></details>
  </section>`;
const fixHtml = (d) => `<section class="panel cr-fix" id="cr-fix" aria-labelledby="crFix">
    <h2 id="crFix">If something looks off</h2>
    ${d.fixes.map((f) => `<details><summary>${esc(f.q)}</summary><p>${rich(f.a)}</p></details>`).join("")}
    <p class="note">${esc(d.care)}</p>
    <p class="note">${esc(d.credit)}</p>
    <div class="actions"><button type="button" class="mini" data-cr="reset">Start this design over</button></div>
  </section>`;

function pageHtml(d) {
  const v = versionOf(d, versionId(d));
  return `<div class="cr-page" style="${yarnVars(d)}">
  <div class="fdtop"><a class="btn" href="#crochet">← All designs</a></div>
  ${topHtml(d, v, "Crochet tutorial")}${needHtml(d, v)}${howHtml(d, v)}
  ${partsOf(d, v.id).map((p) => partHtml(d, p)).join("")}
  ${fixHtml(d)}</div>`;
}

// Progress, in place: the top card, then each part's list. Run after drawing and after every tick.
function paintAll(d) { paintHero(d); partsOf(d, versionId(d)).forEach((p) => paintPart(d, p)); }

function paintHero(d) {
  const el = $("crochet").querySelector("[data-hero]");
  if (!el) return;
  const p = progress(d, versionId(d), mine(d).done);
  // Only the part you're on (or any you've begun) lights up its next row.
  for (const part of partsOf(d, versionId(d))) {
    const begun = Array.from({ length: copies(part) }, (_, i) => doneIn(part, i + 1, mine(d).done)).some(Boolean);
    $(`cr-${part.id}`)?.classList.toggle("is-live", begun || p.next?.part === part);
  }
  el.innerHTML = `<div class="cr-bar" role="img" aria-label="${p.pct}% done"><i style="width:${p.pct}%"></i></div>
    <p class="note">${!p.next ? "All done. It's finished!" : p.started ? `${p.pct}% done · next is ${esc(nextLabel(p.next))}` : "Not started yet."}</p>
    ${p.next ? `<div class="actions"><button type="button" class="primary" data-cr="go">${p.started ? "Continue" : "Start with the first round"}</button></div>` : ""}`;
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
  card.querySelector("[data-rows]").innerHTML = partRows(part).map((r, i) => rowHtml(d, part, copy, r, i, now)).join("");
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
  save(d, { version: versionId(d), done: { ...mine(d).done, [pieceKey(part, copy)]: to } });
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
  version(d, b) { if (b.dataset.v !== versionId(d)) { save(d, { version: b.dataset.v }); refreshCrochet(); focusVersion(b.dataset.v); } },
  go(d) { goNext(d); },
  piece(d, b) { piece[b.dataset.part] = Number(b.dataset.copy); paintPart(d, d.parts.find((p) => p.id === b.dataset.part)); refocus(b); },
  async reset(d) {
    const ok = await confirmDelete({ title: `Start ${d.name} over?`, yes: "Clear my ticks", body: `<p>Every round you ticked goes back to not done, in every ${esc((d.pick || "version").toLowerCase())}. The tutorial stays.</p>` });
    if (!ok) return;
    const done = Object.fromEntries(Object.keys(mine(d).done || {}).map((k) => [k, 0]));
    Object.keys(piece).forEach((k) => delete piece[k]);
    await save(d, { done, started: today() }, `${d.name} is back to the first round.`);
    paintAll(d);
  },
};
const focusVersion = (v) => $("crochet").querySelector(`[data-v="${v}"]`)?.focus({ preventScroll: true });
// On the list and on sneak peeks: nothing here saves progress.
const PEEK_ACTIONS = {
  load() { pickFile(); },
  signin(p) { signIn(p.id); },
  version(p, b) { peekPick[p.id] = b.dataset.v; refreshCrochet(); focusVersion(b.dataset.v); },
};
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
    const b = ev.target.closest("[data-cr]"), id = route()?.[1], d = designOf(id);
    if (!b) return;
    if (!d) { PEEK_ACTIONS[b.dataset.cr]?.(peekOf(id), b); return; }
    if (b.dataset.cr !== "go" && prefs.get() === undefined) return; // not loaded yet: a tick would write over what's saved
    if (ACTIONS[b.dataset.cr]) ACTIONS[b.dataset.cr](d, b); else rowAction(d, b);
  });
  el.addEventListener("input", (ev) => { if (ev.target.id === "crSearch") { query = ev.target.value; $("crResults").innerHTML = resultsHtml(); } });
  el.addEventListener("keydown", (ev) => {
    if (ev.target.id !== "crSearch") return;
    if (ev.key === "Enter") ev.target.blur();
    if (ev.key === "Escape") { query = ev.target.value = ""; $("crResults").innerHTML = resultsHtml(); }
  });
}
