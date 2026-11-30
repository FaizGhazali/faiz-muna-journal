// Crochet, a section of Activities: #crochet lists the designs, #crochet/<design id> is that design's tutorial.
// The designs are data (designs.js); stitch counts and progress are worked out in logic/crochet.js. How far each person
// has got follows them to any phone: prefs/{person}.crochet[<design id>] → { version, done: { <piece>: steps }, started, updated }.
// Always the signed-in person's own progress, not who "For" shows.
import { DESIGNS, drawing } from "./designs.js";
import { partRows, copies, pieceKey, total, doneIn, tapRow, stepRow, versionOf, partsOf, progress, nextLabel, colours } from "../../logic/crochet.js";
import { findByName, SEARCH_MIN } from "../../logic/search.js";
import { ownPrefs } from "../../shell/prefs.js";
import { confirmDelete } from "../../core/confirm.js";
import { unfold } from "../../core/collapse.js";
import { toast } from "../../core/toast.js";
import { ico } from "../../core/icons.js";
import { $, esc, today } from "../../core/util.js";

const SHAPE_MIN = 8; // a flat piece with a few rounds (the eyes) has no shape worth drawing
const prefs = ownPrefs("crochet");
let work = {};          // every design's progress, as saved
let shown = "";         // what's drawn now: "list" or "<design>/<version>"
let query = "";         // the list's search, while the app is open
const piece = {};       // which copy of a part shows ("legs" → 2), while the app is open

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const route = () => /^#crochet(?:\/([\w-]+))?$/.exec(location.hash);
const designOf = (id) => DESIGNS.find((d) => d.id === id);
const mine = (d) => work[d.id] || {};
const versionId = (d) => versionOf(d, mine(d).version).id;
const yarnVars = (d) => d.yarns.map((y) => `--y-${y.id}:${y.hex}`).join(";");
const yarnOf = (d, id) => d.yarns.find((y) => y.id === id);
const swatch = (y) => `<i class="cr-dot" style="--c:${y.hex}" aria-hidden="true"></i>`;

export function initCrochet() {
  wire();
  prefs.changed(() => {
    const got = prefs.get();
    if (got === undefined || JSON.stringify(got || {}) === JSON.stringify(work)) return;
    work = structuredClone(got || {});
    refreshCrochet();
  });
  addEventListener("hashchange", (ev) => {
    if (!route()) return;
    if (new URL(ev.oldURL).hash !== location.hash) scrollTo(0, 0);
    refreshCrochet();
  });
}

// Draws the page that's open; a tutorial already on screen is only brought up to date, so nothing jumps.
export function refreshCrochet() {
  const r = route();
  if (!r) return;
  const d = designOf(r[1]);
  if (r[1] && !d) { location.replace("#crochet"); return; }
  const want = d ? `${d.id}/${versionId(d)}` : "list";
  if (d && shown === want) { paintAll(d); return; }
  shown = want;
  $("crochet").innerHTML = d ? pageHtml(d) : listHtml();
  if (d) paintAll(d);
}

// ---------- the designs ----------
const NAV = `<nav class="chips sk-nav" aria-label="Activities pages"><a class="chip" href="#activities" aria-pressed="false">${ico("check")} My list</a><a class="chip" href="#crochet" aria-pressed="true">${ico("yarn")} Crochet</a></nav>`;

function cardHtml(d) {
  const p = progress(d, versionId(d), mine(d).done), v = versionOf(d, versionId(d));
  const tag = !p.started ? "Not started" : p.next ? `${p.pct}% · ${v.name}` : "Finished";
  return `<li><a class="cr-card" href="#crochet/${d.id}" style="${yarnVars(d)}">
    <span class="cr-thumb" aria-hidden="true">${drawing(d, "finished", { version: v.id })}</span>
    <span class="cr-txt"><b>${esc(d.name)}</b><span>${esc(d.blurb)}</span>
      <span class="cr-meta">${esc(d.level)} · ${d.versions.map((x) => esc(x.name.toLowerCase())).join(" or ")}</span>
      <span class="gtag${p.started ? " on" : ""}">${tag}</span></span></a></li>`;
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
    <p class="note">Pick one to see the whole tutorial. Tick each round as you go and it remembers your place, on any phone.</p>
    ${DESIGNS.length >= SEARCH_MIN ? `<input type="search" id="crSearch" class="gsearch" placeholder="Search ${DESIGNS.length} designs" aria-label="Search designs" autocomplete="off" enterkeyhint="search" value="${esc(query)}">` : ""}
    <div id="crResults">${resultsHtml()}</div>
  </section>`;
}

// ---------- one tutorial ----------
// A written round for people: × for x, a dot before each yarn name, and "2 sc" or a short "(3 sc, inc)" never split over two lines.
function roundHtml(d, text) {
  return esc(text).replace(/ x (\d+)/g, "\u00a0×\u00a0$1").replace(/(\d|ch|sl) (?=sc|hdc|dc|st\b|\d)/g, "$1\u00a0").replace(/\([^()]{1,18}\)/g, (g) => g.replaceAll(" ", "\u00a0")).replace(/(^|, )([a-z]+): /g, (_, pre, c) => {
    const y = yarnOf(d, c);
    return y ? `${pre}<span class="cr-yarn">${swatch(y)}\u00a0${esc(y.name.toLowerCase())}</span> ` : _;
  });
}

const stateOf = (r, now) => (now >= r.end ? "done" : now >= r.at ? "now" : "todo");
function rowHtml(d, part, copy, r, i, now) {
  const s = stateOf(r, now), data = `data-part="${part.id}" data-copy="${copy}" data-i="${i}"`;
  const name = r.do ? r.label.replace("–", " to ") : "this step";
  const text = Array.isArray(r.text) ? r.text[copy - 1] : r.text;
  const count = r.do && r.n > 1 && s === "now" ? `<span class="cr-count" role="group" aria-label="Rounds done">
      <button type="button" data-cr="less" ${data} aria-label="One round less"${now <= r.at ? " disabled" : ""}>−</button>
      <b aria-live="polite">${now - r.at} of ${r.n}</b>
      <button type="button" class="primary" data-cr="more" ${data} aria-label="One more round done">+ 1 round</button></span>` : "";
  return `<li class="cr-row is-${s}">
    <button type="button" class="cr-tick" data-cr="tick" ${data} aria-pressed="${s === "done"}" aria-label="${s === "done" ? `Untick ${name}` : `Done with ${name}`}">${s === "done" ? ico("check") : ""}</button>
    <div class="cr-step">${r.do
      ? `<p class="cr-head"><b class="cr-r">${r.label}</b>${r.changed && yarnOf(d, r.yarn) ? `<span class="cr-use">${swatch(yarnOf(d, r.yarn))} ${esc(yarnOf(d, r.yarn).name)}</span>` : ""}</p>
         ${r.lead ? `<p class="cr-lead-in">${r.lead}</p>` : ""}<p class="cr-do">${roundHtml(d, r.do)} <span class="cr-st">[${r.st}]</span></p>`
      : `<p class="cr-job">${text}</p>`}
      ${r.note ? `<p class="cr-note">${r.note}</p>` : ""}${r.art ? `<figure class="cr-fig">${drawing(d, r.art)}</figure>` : ""}${count}</div></li>`;
}

// The shape a piece comes out as: one bar per round, as wide as its stitches, in its yarn.
function shapeHtml(part, d) {
  const rounds = partRows(part).filter((r) => r.do).flatMap((r) => Array.from({ length: r.n }, () => ({ st: r.st, parts: colours(r, r.yarn, r.have) })));
  if (rounds.length < SHAPE_MIN) return "";
  const max = Math.max(...rounds.map((r) => r.st)), h = 5, bars = rounds.map((r, i) => {
    let x = 50 - (r.st / max) * 46;
    return r.parts.map((c) => { const w = (c.n / max) * 92, b = `<rect x="${x.toFixed(2)}" y="${i * h}" width="${w.toFixed(2)}" height="${h - 0.8}" rx="1" fill="${yarnOf(d, c.yarn)?.hex}"/>`; x += w; return b; }).join("");
  }).join("");
  // Magic rings sit at the top, except for pieces that grow from the floor up.
  const up = ["legs", "body"].includes(part.id) ? ` transform="matrix(1 0 0 -1 0 ${rounds.length * h})"` : "";
  return `<svg class="cr-shape" viewBox="0 0 100 ${rounds.length * h}" role="img" aria-label="Its shape: ${rounds.length} rounds, ${max} stitches at the widest"><g${up}>${bars}</g></svg>`;
}

function partHtml(d, part) {
  return `<section class="panel cr-part" id="cr-${part.id}" data-partcard="${part.id}" aria-labelledby="crp-${part.id}">
    <div class="cr-phead"><div><h2 id="crp-${part.id}">${esc(part.name)}</h2>
      <p class="note">${[copies(part) > 1 ? `Make ${copies(part)}` : "", part.hook ? `${part.hook} hook` : ""].filter(Boolean).join(" · ")}</p></div>
      <span class="count" data-partcount></span></div>
    <div class="cr-intro"><p>${part.intro}</p>${part.jobs ? "" : shapeHtml(part, d)}</div>
    ${part.art ? `<figure class="cr-fig">${drawing(d, part.art)}</figure>` : ""}
    <div data-pieces></div>
    <ol class="cr-rows" data-rows></ol>
    ${part.after ? `<p class="note">${part.after}</p>` : ""}
  </section>`;
}

function pageHtml(d) {
  const v = versionOf(d, versionId(d)), only = (list) => list.filter((x) => !x.only || x.only === v.id);
  return `<div class="cr-page" style="${yarnVars(d)}">
  <div class="fdtop"><a class="btn" href="#crochet">← All designs</a></div>
  <section class="panel cr-top" id="cr-top" aria-labelledby="crName">
    <div class="cr-pic">${drawing(d, "finished", { version: v.id })}</div>
    <div class="cr-about">
      <p class="eyebrow">Crochet tutorial</p>
      <h2 id="crName">${esc(d.name)}</h2>
      <p>${esc(d.blurb)}</p>
      <div class="chips" role="group" aria-label="Version">${d.versions.map((x) => `<button type="button" class="chip" data-cr="version" data-v="${x.id}" aria-pressed="${x.id === v.id}">${esc(x.name)}</button>`).join("")}</div>
      <dl class="cr-facts"><div><dt>Level</dt><dd>${esc(d.level)}</dd></div><div><dt>Size</dt><dd>${esc(v.size)}</dd></div><div><dt>Time</dt><dd>${esc(v.time)}</dd></div></dl>
      <div data-hero></div>
    </div>
  </section>
  <section class="panel cr-need" id="cr-need" aria-labelledby="crNeed">
    <h2 id="crNeed">What you need</h2>
    <ul class="cr-yarns">${d.yarns.filter((y) => y.need[v.id]).map((y) => `<li>${swatch(y)}<b>${esc(y.name)}</b><span>${esc(y.need[v.id])}</span></li>`).join("")}</ul>
    <p class="note">${esc(d.yarnNote)}</p>
    <ul class="cr-tools">${only(d.tools).map((t) => `<li>${t.text}</li>`).join("")}</ul>
    <h3>Gauge</h3><p class="note">${d.gauge}</p>
  </section>
  <section class="panel cr-how" id="cr-how" aria-labelledby="crHow">
    <h2 id="crHow">Before you start</h2>
    <ul class="cr-basics">${d.basics.map((b) => `<li>${b}</li>`).join("")}</ul>
    <details><summary>Stitches and short forms</summary><p class="note">${esc(d.terms)}</p>
      <dl class="cr-gloss">${only(d.stitches).map((s) => `<div><dt>${esc(s.k)}</dt><dd><b>${esc(s.name)}.</b> ${s.how}</dd></div>`).join("")}</dl></details>
  </section>
  ${partsOf(d, v.id).map((p) => partHtml(d, p)).join("")}
  <section class="panel cr-fix" id="cr-fix" aria-labelledby="crFix">
    <h2 id="crFix">If something looks off</h2>
    ${d.fixes.map((f) => `<details><summary>${esc(f.q)}</summary><p>${f.a}</p></details>`).join("")}
    <p class="note">${esc(d.care)}</p>
    <p class="note">${esc(d.credit)}</p>
    <div class="actions"><button type="button" class="mini" data-cr="reset">Start this design over</button></div>
  </section></div>`;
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
  version(d, b) { if (b.dataset.v !== versionId(d)) { save(d, { version: b.dataset.v }); refreshCrochet(); $("crochet").querySelector(`[data-v="${b.dataset.v}"]`)?.focus({ preventScroll: true }); } },
  go(d) { goNext(d); },
  piece(d, b) { piece[b.dataset.part] = Number(b.dataset.copy); paintPart(d, d.parts.find((p) => p.id === b.dataset.part)); refocus(b); },
  async reset(d) {
    const ok = await confirmDelete({ title: `Start ${d.name} over?`, yes: "Clear my ticks", body: "<p>Every round you ticked goes back to not done, in all its versions. The tutorial stays.</p>" });
    if (!ok) return;
    const done = Object.fromEntries(Object.keys(mine(d).done || {}).map((k) => [k, 0]));
    Object.keys(piece).forEach((k) => delete piece[k]);
    await save(d, { done, started: today() }, `${d.name} is back to the first round.`);
    paintAll(d);
  },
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
    const b = ev.target.closest("[data-cr]"), d = designOf(route()?.[1]);
    if (!b || !d || (b.dataset.cr !== "go" && prefs.get() === undefined)) return; // not loaded yet: a tick would write over what's saved
    if (ACTIONS[b.dataset.cr]) ACTIONS[b.dataset.cr](d, b); else rowAction(d, b);
  });
  el.addEventListener("input", (ev) => { if (ev.target.id === "crSearch") { query = ev.target.value; $("crResults").innerHTML = resultsHtml(); } });
  el.addEventListener("keydown", (ev) => {
    if (ev.target.id !== "crSearch") return;
    if (ev.key === "Enter") ev.target.blur();
    if (ev.key === "Escape") { query = ev.target.value = ""; $("crResults").innerHTML = resultsHtml(); }
  });
}
