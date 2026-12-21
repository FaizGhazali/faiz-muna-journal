// Search features (decision 04, 17 Dec 2026): one pop-up, opened by any [data-find] button (the phone's search
// shortcut beside the top bar, "Search" in the header on wider screens) or Ctrl+K / ⌘K. It searches the feature
// catalogue (logic/discovery.js) in English or Malay, never anyone's records. Each row opens the feature or its guide
// (shell/tour.js). What's typed stays in memory only: never in the address, storage, prefs, backups or logs, and it
// is cleared when someone signs out (resetDiscovery()). Opening a feature offers the way back (core/returnto.js), and
// coming back puts the page where it was scrolled.
// With nothing typed it's a directory (decided 21 Dec 2026, "Find a feature"): "Browse by journal", one closed group
// per journal (browseGroups() in logic/discovery.js: only what this person can use now, each feature once), the same
// rows inside, and a "Show me how" link to #guide. Typing replaces the groups with the ranked results at once.
import { $, esc } from "../core/util.js";
import { journalView } from "../core/journal.js";
import { ico } from "../core/icons.js";
import { spot } from "../core/spots.js";
import { searchFeatures, firstHit, browseGroups, JOURNAL_NAMES } from "../logic/discovery.js";
import { handOff, hasReturn } from "../core/returnto.js";
import { canWidget } from "./widget.js";
import { openFeature, openGuide } from "./tour.js";

let context = () => ({}), sheet = null, query = "", opener = null, back = null; // back = { hash, y }: where it was opened
let opened = new Set(); // the directory's groups opened since the search was opened (closed again on the next opening)
// The return pill uses an explicit root even if Search opened at the bare address.
const originHash = () => location.hash || "#" + journalView();
const ctx = () => ({ ...context(), widget: canWidget() });
const PICTURES = ["ledger", "meals", "diary", "stocky", "weight"]; // journals with a picture in core/spots.js

/** app.js: context() = { self, viewed }. */
export function initDiscovery({ context: c } = {}) {
  if (c) context = c;
  document.addEventListener("click", (ev) => { const b = ev.target.closest?.("[data-find]"); if (b) { ev.preventDefault(); openFind(b); } });
  addEventListener("keydown", onKey);
  $("me")?.addEventListener("change", () => { if (sheet?.open) draw(); });
  addEventListener("hashchange", () => { // back where search was opened: the page as it was scrolled
    if (!back || originHash() !== back.hash) return;
    const y = back.y; back = null;
    requestAnimationFrame(() => requestAnimationFrame(() => scrollTo({ top: y })));
  });
}

/** Sign-out or another login: nothing typed carries over. */
export function resetDiscovery() {
  query = ""; back = null; opener = null; opened = new Set();
  if (sheet?.open) sheet.close();
  if (sheet) $("fsQuery").value = "";
}

// Ctrl+K never opens over another sheet, a walkthrough, the wheel, a half-typed form, or while composing (IME).
function blocked(ev) {
  if (ev.isComposing || $("app").hidden || document.documentElement.classList.contains("touring")) return true;
  if ($("wheel")?.classList.contains("open")) return true;
  if ([...document.querySelectorAll("dialog[open]")].some((d) => d !== sheet) || document.querySelector(".bd-pop")) return true;
  const a = document.activeElement;
  return !!(a && (a.tagName === "TEXTAREA" || a.isContentEditable || a.closest?.("[data-dirty]")));
}
function onKey(ev) {
  if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.shiftKey || ev.key.toLowerCase() !== "k") return;
  if (sheet?.open) { ev.preventDefault(); $("fsQuery").focus(); $("fsQuery").select(); return; }
  if (blocked(ev)) return;
  ev.preventDefault();
  openFind(document.activeElement);
}

function build() {
  sheet = document.createElement("dialog");
  sheet.className = "gsheet fsheet"; sheet.id = "findSheet"; sheet.setAttribute("aria-labelledby", "fsTitle");
  sheet.innerHTML = `<div class="gsin">
    <div class="fs-head"><h3 id="fsTitle">Find a feature</h3><button type="button" class="mini" data-fs="close">Close</button></div>
    <label class="fs-lab" for="fsQuery">English or Malay</label>
    <div class="fs-query"><input type="search" id="fsQuery" class="gsearch" placeholder="Try minyak, petrol, berat…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" aria-describedby="fsCount" aria-controls="fsList">
    <button type="button" class="mini fs-clear" data-fs="clear" aria-label="Clear search" hidden>Clear</button></div>
    <p class="note fs-count" id="fsCount" role="status" aria-live="polite"></p>
    <div class="fs-browse" id="fsBrowse" hidden><h4 id="fsBrowseTitle">Browse by journal</h4><button type="button" class="link fs-how" data-fs="guide">Show me how</button></div>
    <ul class="fs-list" id="fsList"></ul>
  </div>`;
  document.body.append(sheet);
  // The keyboard can shrink the visible area without changing the layout viewport.
  window.visualViewport?.addEventListener("resize", fitSearch);
  window.visualViewport?.addEventListener("scroll", fitSearch);
  addEventListener("resize", fitSearch);
  $("fsList").addEventListener("click", (ev) => {
    const summary = ev.target.closest("summary");
    if (!summary) return;
    requestAnimationFrame(() => {
      if (sheet.open && summary.parentElement?.open) {
        const list = $("fsList");
        list.scrollTop += summary.getBoundingClientRect().top - list.getBoundingClientRect().top;
      }
    });
  });
  // Which groups are open, kept while the search is open, so a redraw (For switched, a feature now allowed) keeps them.
  sheet.addEventListener("toggle", (ev) => { const g = ev.target.dataset?.group; if (g) ev.target.open ? opened.add(g) : opened.delete(g); }, true);
  const input = $("fsQuery");
  input.addEventListener("input", () => { query = input.value; draw(); });
  input.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" || ev.isComposing) return;
    ev.preventDefault();
    if (!query.trim()) return; // nothing typed: Enter does nothing (the directory is there to browse)
    const f = firstHit(query, ctx()); // a typo never opens anything by itself
    if (f) choose(f.id, "open"); else $("fsCount").textContent = "Pick one from the list, or try another word.";
  });
  // Escape clears what's typed first, then closes.
  sheet.addEventListener("cancel", (ev) => { if (input.value) { ev.preventDefault(); input.value = query = ""; draw(); input.focus(); } });
  sheet.addEventListener("close", () => {
    if (!sheet.dataset.leaving) {
      back = null;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    }
    delete sheet.dataset.leaving;
  });
  sheet.addEventListener("click", (ev) => {
    if (ev.target === sheet) return sheet.close(); // tap outside
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.fs === "close") sheet.close();
    else if (b.dataset.fs === "clear") { input.value = query = ""; draw(); input.focus(); }
    else if (b.dataset.fs === "guide") showMeHow();
    else if (b.dataset.open) choose(b.dataset.open, "open");
    else if (b.dataset.guide) choose(b.dataset.guide, "guide");
  });
}

function fitSearch() {
  if (!sheet?.open) return;
  const viewport = window.visualViewport;
  const height = viewport?.height || innerHeight;
  sheet.classList.toggle("compact", height < 520 || height < innerHeight - 100);
  sheet.style.setProperty("--find-height", height + "px");
  sheet.style.setProperty("--find-top", (viewport?.offsetTop || 0) + 8 + "px");
}

export function openFind(from = document.activeElement) {
  if (!sheet) build();
  if (sheet.open) return $("fsQuery").focus();
  opener = from;
  back = { hash: originHash(), y: scrollY };
  opened = new Set(); // the directory starts with every group closed
  const input = $("fsQuery");
  input.value = query; // what was typed last time, in this tab's memory
  draw();
  sheet.showModal();
  fitSearch();
  input.focus(); input.select();
}

function row(f) {
  const pic = PICTURES.includes(f.journal) ? spot(f.journal, "fs-spot") : `<span class="fs-ico" aria-hidden="true">${ico(f.icon)}</span>`;
  const main = f.open ? `Open ${f.title}` : `How to: ${f.title}`;
  return `<li class="fs-row"><button type="button" class="fs-open" data-open="${esc(f.id)}" aria-label="${esc(main)}, ${esc(JOURNAL_NAMES[f.journal])}">${pic}
      <span class="fs-txt"><b>${esc(f.title)}</b><small>${esc(JOURNAL_NAMES[f.journal])}${f.open ? "" : " · tip"}</small></span></button>
    ${f.open ? `<button type="button" class="mini fs-guide" data-guide="${esc(f.id)}" aria-label="Guide for ${esc(f.title)}">Guide</button>` : ""}</li>`;
}

// One journal's group in the directory: a native disclosure (closed until tapped) holding the usual rows.
function group(g) {
  const pic = PICTURES.includes(g.journal) ? spot(g.journal, "fs-spot") : `<span class="fs-ico" aria-hidden="true">${ico(g.journal === "calendar" ? "calendar" : "sliders")}</span>`;
  const n = g.features.length;
  return `<li class="fs-group"><details data-group="${esc(g.journal)}"${opened.has(g.journal) ? " open" : ""}>
    <summary>${pic}<span class="fs-txt"><b>${esc(g.name)}</b><small>${esc(g.hint)}</small></span><span class="fs-n" aria-label="${n} ${n === 1 ? "feature" : "features"}">${n}</span></summary>
    <ul class="fs-sub">${g.features.map(row).join("")}</ul></details></li>`;
}

function draw() {
  $("fsList").scrollTop = 0;
  const typed = query.trim() !== "", c = ctx();
  $("fsBrowse").hidden = typed;
  sheet.querySelector("[data-fs=clear]").hidden = !query; // Clear for anything typed, even with matches
  if (!typed) { // the directory: only the list is redrawn, so the box keeps focus
    const groups = browseGroups(c), n = groups.reduce((t, g) => t + g.features.length, 0);
    $("fsList").setAttribute("aria-labelledby", "fsBrowseTitle");
    $("fsList").innerHTML = groups.map(group).join("");
    $("fsCount").textContent = n ? `${n} features in ${groups.length} groups` : "Nothing to find right now.";
    return;
  }
  const { hits, close } = searchFeatures(query, c);
  const list = hits.length ? hits : close;
  $("fsList").removeAttribute("aria-labelledby");
  $("fsList").innerHTML = list.map(row).join(""); // only the list is redrawn, so the box keeps focus while typing
  const yours = !list.length && c.self && c.viewed !== c.self && searchFeatures(query, { ...c, viewed: c.self }).hits.length;
  $("fsCount").textContent = hits.length ? `${hits.length} found` : close.length ? "Did you mean…"
    : yours ? "That's for your own journal. Switch For to yourself to find it." : `Nothing found for "${query.trim()}". Try minyak, makan or kalendar.`;
}

// "Show me how": close the search first, then the how-to list (#guide), offering the way back to where search was opened.
function showMeHow() {
  const from = back?.hash ?? location.hash;
  sheet.dataset.leaving = "1";
  sheet.close();
  if (location.hash === "#guide") { back = null; $("guideSearch")?.focus(); return; }
  if (!hasReturn() && from !== "#guide") handOff(from);
  location.hash = "#guide";
  scrollTo({ top: 0 });
}

// Close the search, then open the feature or its guide (checked again at the tap, in tour.js).
function choose(id, how) {
  const from = back?.hash ?? location.hash;
  sheet.dataset.leaving = "1";
  sheet.close();
  if (how === "guide") openGuide(id, from, opener);
  else if (!openFeature(id, from)) { delete sheet.dataset.leaving; openFind(opener); }
  else if (originHash() === from) back = null; // a pop-up over this page (Shops, the widget): nothing to restore
}
