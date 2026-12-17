// Search features (decision 04, 17 Dec 2026): one pop-up, opened by any [data-find] button (the phone's search
// shortcut beside the top bar, "Search" in the header on wider screens) or Ctrl+K / ⌘K. It searches the feature
// catalogue (logic/discovery.js) in English or Malay, never anyone's records. Each row opens the feature or its guide
// (shell/tour.js). What's typed stays in memory only: never in the address, storage, prefs, backups or logs, and it
// is cleared when someone signs out (resetDiscovery()). Opening a feature offers the way back (core/returnto.js), and
// coming back puts the page where it was scrolled.
import { $, esc } from "../core/util.js";
import { ico } from "../core/icons.js";
import { spot } from "../core/spots.js";
import { searchFeatures, firstHit, JOURNAL_NAMES } from "../logic/discovery.js";
import { canWidget } from "./widget.js";
import { openFeature, openGuide } from "./tour.js";

let context = () => ({}), sheet = null, query = "", opener = null, back = null; // back = { hash, y }: where it was opened
const ctx = () => ({ ...context(), widget: canWidget() });
const PICTURES = ["ledger", "meals", "diary", "stocky", "weight"]; // journals with a picture in core/spots.js

/** app.js: context() = { self, viewed }. */
export function initDiscovery({ context: c } = {}) {
  if (c) context = c;
  document.addEventListener("click", (ev) => { const b = ev.target.closest?.("[data-find]"); if (b) { ev.preventDefault(); openFind(b); } });
  addEventListener("keydown", onKey);
  $("me")?.addEventListener("change", () => { if (sheet?.open) draw(); });
  addEventListener("hashchange", () => { // back where search was opened: the page as it was scrolled
    if (!back || location.hash !== back.hash) return;
    const y = back.y; back = null;
    requestAnimationFrame(() => requestAnimationFrame(() => scrollTo({ top: y })));
  });
}

/** Sign-out or another login: nothing typed carries over. */
export function resetDiscovery() {
  query = ""; back = null; opener = null;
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
    <div class="fs-head"><h3 id="fsTitle">Search features</h3><button type="button" class="mini" data-fs="close">Close</button></div>
    <label class="fs-lab" for="fsQuery">English or Malay</label>
    <input type="search" id="fsQuery" class="gsearch" placeholder="Try minyak, petrol, berat…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" aria-describedby="fsCount" aria-controls="fsList">
    <p class="note fs-count" id="fsCount" role="status" aria-live="polite"></p>
    <ul class="fs-list" id="fsList"></ul>
    <button type="button" class="fs-clear" data-fs="clear" hidden>Clear search</button>
  </div>`;
  document.body.append(sheet);
  const input = $("fsQuery");
  input.addEventListener("input", () => { query = input.value; draw(); });
  input.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" || ev.isComposing) return;
    ev.preventDefault();
    const f = firstHit(query, ctx()); // a typo never opens anything by itself
    if (f) choose(f.id, "open"); else $("fsCount").textContent = query.trim() ? "Pick one from the list, or try another word." : "Type what you're looking for.";
  });
  // Escape clears what's typed first, then closes.
  sheet.addEventListener("cancel", (ev) => { if (input.value) { ev.preventDefault(); input.value = query = ""; draw(); input.focus(); } });
  sheet.addEventListener("close", () => { if (!sheet.dataset.leaving && opener?.isConnected) opener.focus({ preventScroll: true }); delete sheet.dataset.leaving; });
  sheet.addEventListener("click", (ev) => {
    if (ev.target === sheet) return sheet.close(); // tap outside
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.fs === "close") sheet.close();
    else if (b.dataset.fs === "clear") { input.value = query = ""; draw(); input.focus(); }
    else if (b.dataset.open) choose(b.dataset.open, "open");
    else if (b.dataset.guide) choose(b.dataset.guide, "guide");
  });
}

export function openFind(from = document.activeElement) {
  if (!sheet) build();
  if (sheet.open) return $("fsQuery").focus();
  opener = from;
  back = { hash: location.hash, y: scrollY };
  const input = $("fsQuery");
  input.value = query; // what was typed last time, in this tab's memory
  draw();
  sheet.showModal();
  input.focus(); input.select();
}

function row(f) {
  const pic = PICTURES.includes(f.journal) ? spot(f.journal, "fs-spot") : `<span class="fs-ico" aria-hidden="true">${ico(f.icon)}</span>`;
  const main = f.open ? `Open ${f.title}` : `How to: ${f.title}`;
  return `<li class="fs-row"><button type="button" class="fs-open" data-open="${esc(f.id)}" aria-label="${esc(main)}, ${esc(JOURNAL_NAMES[f.journal])}">${pic}
      <span class="fs-txt"><b>${esc(f.title)}</b><small>${esc(JOURNAL_NAMES[f.journal])}${f.open ? "" : " · tip"}</small></span></button>
    ${f.open ? `<button type="button" class="mini fs-guide" data-guide="${esc(f.id)}" aria-label="Guide for ${esc(f.title)}">Guide</button>` : ""}</li>`;
}

function draw() {
  const { hits, close } = searchFeatures(query, ctx()), typed = query.trim() !== "";
  const list = hits.length ? hits : close;
  $("fsList").innerHTML = list.map(row).join(""); // only the list is redrawn, so the box keeps focus while typing
  const c = ctx(), yours = !list.length && typed && c.self && c.viewed !== c.self && searchFeatures(query, { ...c, viewed: c.self }).hits.length;
  $("fsCount").textContent = !typed ? `${hits.length} things you can find` : hits.length ? `${hits.length} found` : close.length ? "Did you mean…"
    : yours ? "That's for your own journal. Switch For to yourself to find it." : `Nothing found for "${query.trim()}". Try minyak, makan or kalendar.`;
  sheet.querySelector("[data-fs=clear]").hidden = !typed || hits.length > 0;
}

// Close the search, then open the feature or its guide (checked again at the tap, in tour.js).
function choose(id, how) {
  const from = back?.hash ?? location.hash;
  sheet.dataset.leaving = "1";
  sheet.close();
  if (how === "guide") openGuide(id, from, opener);
  else if (!openFeature(id, from)) { delete sheet.dataset.leaving; openFind(opener); }
  else if (location.hash === from) back = null; // a pop-up over this page (Shops, the widget): nothing to restore
}
