// "Show me how": a searchable list of how-tos (#guide), and walkthroughs that dim the screen, light up the one
// thing to tap and point at it with a dotted arrow. A walkthrough is a list of steps (WEIGH, FUEL, HABITS, BASELINE below). Each step names
// the part to light up (spot), what the arrow points at (point, else spot), and when it is finished:
// done() for something the person does, or a Next button. If the person wanders off (lost() stays true for
// LOST_MS), the walkthrough goes back to the step named by backTo. Nothing is saved except what the person
// saves themselves; the walkthrough only watches the page.
// The how-tos themselves (titles, words, where each one lives, who can use it) are the feature catalogue in
// logic/discovery.js, shared with the header Search (shell/discovery.js). This file keeps only the steps and handlers.
// A step with `at` (a page address) belongs to a walkthrough that moves between pages (FUEL): it can go back a step
// (Previous returns to that page), Stop returns to where the guide was opened, and a part that can't be found on the
// page ends it gently (MISSING_MS) instead of leaving the screen dimmed.
import { unfold } from "../core/collapse.js";
import { $, esc } from "../core/util.js";
import { ico } from "../core/icons.js";
import { toast } from "../core/toast.js";
import { handOff, hasReturn } from "../core/returnto.js";
import { canWidget, offerWidget } from "./widget.js";
import { FEATURES, canUse, searchFeatures, featureById, JOURNAL_NAMES } from "../logic/discovery.js";
import { FUEL_PAGE } from "../logic/fuel.js";

const LOST_MS = 600;
const MISSING_MS = 2500; // a part to tap that isn't on the page this long ends the walkthrough
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const wheelOpen = () => $("wheel").classList.contains("open");
const onWeight = () => !$("home").hidden; // Grow's Health page, where the entry form lives
const inGrow = () => !$("growHead").hidden;
const healthTab = () => document.querySelector('#growNav a[data-tab="health"]');
const weightSlot = () => document.querySelector('#wheelRing .wslot[data-j="weight"]');
const form = () => $("formPanel");
const typedWeight = () => { const v = Number($("weight").value); return $("weight").value.trim() !== "" && v >= 30 && v <= 250; };

const WEIGH = [
  // Grow is also a link at the top now (21 Dec 2026): reaching it that way counts too, and step 2 then finishes itself.
  { title: "Open the journal menu", text: "Tap the round button in the corner. It holds all your journals.", spot: () => $("wheelBtn"), round: true, tap: "Tap here", done: () => wheelOpen() || inGrow() },
  { title: "Pick Grow", text: "These are your journals. Tap Grow.", spot: weightSlot, round: true, tap: "Tap here",
    done: () => !wheelOpen() && inGrow(), lost: () => !wheelOpen() && !inGrow(), backTo: 0 },
  { title: "Open Health", text: "Your weight lives under Health. Tap it.", spot: healthTab, tap: "Tap here",
    done: onWeight, lost: () => !inGrow(), backTo: 0 },
  { title: "Find today's entry", text: "Scroll down. We'll stop at the card where your weight goes.", scroll: true, spot: form,
    enter: () => unfold(form()),
    done: () => { const r = form().getBoundingClientRect(); return r.height > 0 && (r.top < innerHeight * 0.55 || scrollY + innerHeight >= document.documentElement.scrollHeight - 4); },
    lost: () => !onWeight(), backTo: 0 },
  { title: "Here it is", text: "Everything for one day goes on this card. Let's fill it in.", spot: form, next: "Next",
    enter: () => setTimeout(() => scrollTo({ top: form().getBoundingClientRect().top + scrollY - 20, behavior: reduced() ? "auto" : "smooth" }), 350), lost: () => !onWeight(), backTo: 0 },
  { title: "Who is it for?", text: "Tap your name.", spot: form, point: () => $("who"), tap: "Tap your name", next: "Next", lost: () => !onWeight(), backTo: 0 },
  { title: "Which day?", text: "It starts on today. Tap it only if you're writing an earlier day.", spot: form, point: () => $("date"), tap: "Today", next: "Next", lost: () => !onWeight(), backTo: 0 },
  { title: "Type your weight", text: "In kilograms, like 68.4.", spot: form, point: () => $("weight"), tap: "Type here",
    next: "Next", ready: typedWeight, wait: "Type a weight first", lost: () => !onWeight(), backTo: 0 },
  { title: "Save it", text: "Tap Save entry. Runs and notes can wait for another day.", spot: form, point: () => $("save"), tap: "Tap here",
    enter: () => { $("formMsg").textContent = ""; }, done: () => /^(Saved|Updated)/.test($("formMsg").textContent), lost: () => !onWeight(), backTo: 0 },
];

// Ledger → Spending → Fuel (decision 04; Fuel moved to the Spending tab with Ledger's tabs, 22 Dec 2026). Two steps, both on links that are already there; nothing is saved.
const SPENDING = "#ledger/spending";
const onLedger = () => location.hash === "#ledger" || location.hash === "#ledger/";
const FUEL = [
  { title: "Open Spending", text: "In Ledger, tap Spending in the row at the top.", at: "#ledger", tap: "Tap here",
    spot: () => document.querySelector(`#ledgerTabs a[href="${SPENDING}"]`),
    done: () => location.hash === SPENDING, lost: () => !onLedger() && location.hash !== SPENDING, backTo: 0 },
  { title: "Tap Fuel", text: "Fuel sorts your fill-ups into routine driving and trips.", at: SPENDING, tap: "Tap here",
    spot: () => document.querySelector(`#ledgerSpendMore a[href="${FUEL_PAGE}"]`),
    done: () => location.hash === FUEL_PAGE, lost: () => location.hash !== SPENDING, backTo: 0 },
];

// Grow → Habits (21 Dec 2026). Grow's own tab row, then the month wheel; nothing is ticked or saved by the walkthrough.
const HABITS = [
  { title: "Open Habits", text: "In Grow, tap Habits in the row under Grow's name.", at: "#grow", tap: "Tap here",
    spot: () => document.querySelector('#growNav a[data-tab="habits"]'),
    done: () => location.hash === "#habits", lost: () => location.hash !== "#grow" && location.hash !== "#habits", backTo: 0 },
  { title: "Your month wheel", text: "Each ring is one habit and each spoke a day. Tap today's square once you've done it; missed days are worked out for you.",
    at: "#habits", spot: () => document.querySelector("#hbview .hb-card"), next: "Next", lost: () => location.hash !== "#habits", backTo: 0 },
];
// Grow → Health → Baseline (21 Dec 2026). The row at the top of Health, then today's check-in button; nothing is saved.
const BASELINE = [
  { title: "Open Baseline", text: "On Health, tap the Baseline row at the top.", at: "#health", tap: "Tap here",
    spot: () => document.querySelector('#baselineRow a[href="#baseline"]'),
    done: () => location.hash === "#baseline", lost: () => location.hash !== "#health" && location.hash !== "#baseline", backTo: 0 },
  { title: "Check in for today", text: "Sleep, energy, water and more, every box optional. Check in adds today's; nothing is saved until you tap Save there.",
    at: "#baseline", spot: () => document.querySelector("#baseline .bl-head"), point: () => $("blCheck"), next: "Next", lost: () => location.hash !== "#baseline", backTo: 0 },
];

// The steps, and the finish card's words, by feature id.
const STEPS = { weigh: WEIGH, fuel: FUEL, habits: HABITS, baseline: BASELINE };
const FINISH = {
  weigh: ["Your weight is in!", "It shows on your card at the top and in your graph. Do this whenever you step on the scale."],
  fuel: ["This is Fuel", "Each fill is sorted into routine driving or a possible trip. No fills yet? Import a Setel statement from a card in Ledger."],
  habits: ["This is Habits", "Tick today's habits here or on Grow's My day. The numbers under the wheel show your streaks and which days slip."],
  baseline: ["This is your Baseline", "It fills in as you log. The first week shows what's normal for you; it's never a goal or a score."],
};
// The how-to list: the catalogue plus each one's steps. Ones with steps get a "Show me" button.
const GUIDES = FEATURES.map((f) => ({ ...f, steps: STEPS[f.id] }));
const guideOf = (id) => GUIDES.find((g) => g.id === id) || null;
/** A walkthrough a journal brings itself (Ledger's lessons, features/ledger/guide.js): its steps and finish card. Started
 *  with startTour({ id, steps, back, onFinish }); back = the page "Back to the checklist" returns to. */
export function registerTour(id, steps, finish) { STEPS[id] = steps; if (finish) FINISH[id] = finish; }
/** The step on screen now (for a sheet to show its hint while it covers the walkthrough), or null. */
export const tourStep = () => (T && T.g.steps[T.i]) || null;
export const tourId = () => T?.g.id ?? null;

let hooks = { context: () => ({}), shops: () => {}, documents: () => {} };
const ctx = () => ({ ...hooks.context(), widget: canWidget() });

/** Open a feature: its page, or the pop-up / sheet it lives in. Checked again here, at the tap (D04-07).
 *  origin = where the person was (for the way back), kept if a way back is already waiting. */
export function openFeature(id, origin = location.hash) {
  const f = featureById(id);
  if (!f || !canUse(f, ctx())) { toast("That isn't available right now.", { kind: "error", ms: 4000 }); return false; }
  if (f.open === "shops") hooks.shops();
  else if (f.open === "documents") hooks.documents();
  else if (f.open === "widget") offerWidget();
  else if (f.open === "page") location.assign(f.destination);
  else if (f.open === "go") {
    if (location.hash !== f.destination) {
      if (!hasReturn() && origin && origin !== f.destination) handOff(origin);
      location.hash = f.destination;
    }
  } else openGuide(id, origin);
  return true;
}

// ---------- the list ----------
function drawList(ev) {
  $("guideList").classList.toggle("intro", !ev); // cards slide in when the page opens, not on every key typed
  const raw = $("guideSearch").value, typed = raw.trim() !== "";
  const { hits, close } = searchFeatures(raw, ctx(), GUIDES);
  // Nothing typed: walkthroughs first. Typed: best match first (an exact word first, so "petrol" is Fuel).
  const list = (hits.length ? hits : close).slice().sort((a, b) => (typed ? 0 : !!b.steps - !!a.steps));
  $("guideList").innerHTML = (!hits.length && close.length ? `<li class="gnear"><p class="note">Did you mean…</p></li>` : "") + list.map((g, i) => `<li style="--i:${i}"><button type="button" class="gcard${g.steps ? " live" : ""}" data-g="${g.id}"${g.open === "shops" ? " data-shops" : ""}>
    <span class="gico" aria-hidden="true">${ico(g.icon)}</span>
    <span class="gtxt"><b>${esc(g.title)}</b><span>${esc(g.blurb)}</span></span>
    <span class="gtag">${g.steps ? `${ico("play")} Show me · ${g.time}` : g.open === "widget" ? "Download" : g.open === "shops" ? "Open" : g.open === "go" ? "Guide · Open" : "Quick tip"}</span></button></li>`).join("");
  const empty = $("guideEmpty");
  empty.hidden = hits.length > 0;
  empty.textContent = hits.length ? "" : close.length ? "Nothing matches exactly. Pick one above, or try another word." : `Nothing for "${raw.trim()}" yet. Try minyak, makan or kalendar.`;
}

let sheetFrom = null; // the button that opened the guide, for focus on close

/** The guide for one feature, in the shared guide sheet (from Show me how or the header Search's Guide button). */
export function openGuide(id, origin = location.hash, opener = document.activeElement) {
  const g = guideOf(id);
  if (!g || !canUse(g, ctx())) { toast("That isn't available right now.", { kind: "error", ms: 4000 }); return; }
  const sheet = $("guideSheet"), canOpen = ["go", "shops", "documents", "page"].includes(g.open);
  sheetFrom = opener;
  sheet.innerHTML = `<form method="dialog" class="gsin">
    <div class="gshead"><span class="gico big" aria-hidden="true">${ico(g.icon)}</span>
      <div><p class="eyebrow">${g.steps ? `Walkthrough · about ${g.time}` : g.open === "go" ? `Guide · ${esc(JOURNAL_NAMES[g.journal])}` : "Quick tip"}</p><h3 id="gsTitle">${esc(g.title)}</h3></div></div>
    <p>${esc(g.about || g.blurb)}</p>
    ${g.need ? `<p class="gneed">${ico("ok")} <span>${esc(g.need)}</span></p>` : ""}
    ${g.learn ? `<ol class="glearn">${g.learn.map((l) => `<li>${esc(l)}</li>`).join("")}</ol>` : ""}
    <div class="actions">${g.steps ? `<button value="start" class="primary">${g.steps[0].at ? "Walk me through it" : "Start walkthrough"}</button>` : ""}${canOpen ? `<button value="open"${g.steps ? "" : ` class="primary"`}>Open ${esc(g.open === "shops" ? "Shops" : g.open === "documents" ? "Documents" : g.title)}</button>` : ""}<button value="close"${g.steps || canOpen ? "" : ` class="primary"`}>${g.steps || canOpen ? "Not now" : "OK"}</button></div>
  </form>`;
  sheet.returnValue = "";
  sheet.onclose = () => {
    const v = sheet.returnValue;
    if (v === "start") setTimeout(() => startTour(g, origin), 150);
    else if (v === "open") openFeature(g.id, origin);
    else if (sheetFrom?.isConnected) sheetFrom.focus({ preventScroll: true });
  };
  sheet.showModal();
  sheet.querySelector(".primary").focus();
}
const openSheet = (g) => openGuide(g.id, location.hash);

// ---------- the walkthrough ----------
let T = null; // { g, i, lostSince, raf }
let ui = null;

function build() {
  const root = document.createElement("div");
  root.className = "tour"; root.id = "tour"; root.hidden = true;
  root.innerHTML = `<div class="tblock"></div><div class="tspot"></div><div class="tring"></div>
    <svg class="tarrow" aria-hidden="true"><defs><marker id="tHead" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs><path class="tline" marker-end="url(#tHead)"/></svg>
    <span class="ttap" aria-hidden="true"></span>
    <div class="tbubble" role="dialog" aria-modal="false" aria-labelledby="tTitle">
      <div class="tdots" aria-hidden="true"></div>
      <p class="tcount"></p>
      <h3 id="tTitle"></h3>
      <p class="ttext" aria-live="polite"></p>
      <div class="tswipe" aria-hidden="true"><i></i></div>
      <div class="tact"><button type="button" class="tstop">Stop</button><button type="button" class="tprev" hidden>Previous</button><button type="button" class="primary tnext"></button></div>
    </div>`;
  $("app").append(root);
  const q = (s) => root.querySelector(s);
  ui = { root, block: q(".tblock"), spot: q(".tspot"), ring: q(".tring"), svg: q(".tarrow"), line: q(".tline"), tap: q(".ttap"), bubble: q(".tbubble"),
    dots: q(".tdots"), count: q(".tcount"), title: q("#tTitle"), text: q(".ttext"), swipe: q(".tswipe"), act: q(".tact"), stop: q(".tstop"), prev: q(".tprev"), next: q(".tnext") };
  ui.stop.addEventListener("click", () => stopTour());
  ui.prev.addEventListener("click", () => {
    if (!T || T.i <= 0 || T.i >= T.g.steps.length) return;
    const s = T.g.steps[T.i - 1];
    if (s.at && location.hash !== s.at) location.hash = s.at;
    go(T.i - 1);
  });
  ui.next.addEventListener("click", () => {
    if (!T) return;
    if (T.i >= T.g.steps.length) { const go = ui.next.dataset.go, back = T.g.back; endTour(); if (go === "back" && back) location.hash = back; else if (go === "guide") { location.hash = "#guide"; scrollTo({ top: 0 }); } return; }
    const s = T.g.steps[T.i];
    if (!s.ready || s.ready()) go(T.i + 1);
  });
  // Escape stops the walkthrough, except while the wheel is open: there it only closes the wheel.
  // (T.wheel is the wheel as of the last frame, because the wheel may already have closed itself by now.)
  // A sheet (dialog) open over the walkthrough takes Escape for itself.
  addEventListener("keydown", (ev) => { if (T && ev.key === "Escape" && !T.wheel && !wheelOpen() && !document.querySelector("dialog[open]")) stopTour(); });
}

export function startTour(g, origin = location.hash) {
  if (!ui) build();
  const moves = !!g.steps[0].at; // a walkthrough between pages starts on its first page
  if (moves) { if (location.hash !== g.steps[0].at) location.hash = g.steps[0].at; }
  else if (location.hash === "#guide") { location.hash = ""; }
  T = { g, i: -1, lostSince: 0, missingSince: 0, origin: moves ? origin : null };
  document.documentElement.classList.add("touring");
  ui.root.hidden = false;
  ui.dots.innerHTML = g.steps.map(() => "<i></i>").join("");
  go(0);
  cancelAnimationFrame(T.raf);
  const loop = () => { if (!T) return; frame(); T.raf = requestAnimationFrame(loop); };
  T.raf = requestAnimationFrame(loop);
}

// Stop: a walkthrough between pages goes back to where its guide was opened, with the guide open again.
function stopTour() {
  if (!T) return;
  const { g, origin, i } = T, done = i >= g.steps.length;
  endTour();
  if (g.back) { if (!done && location.hash !== g.back) location.hash = g.back; return; } // a Ledger lesson goes back to its checklist
  if (origin && !done) backToGuide(g, origin);
}
function backToGuide(g, origin) {
  if (location.hash !== origin) location.hash = origin;
  setTimeout(() => openGuide(g.id, origin, null), 200);
}

function endTour() {
  if (!T) return;
  cancelAnimationFrame(T.raf);
  T = null;
  dispatchEvent(new CustomEvent("tourend"));
  document.documentElement.classList.remove("touring");
  ui.root.classList.remove("show", "light", "finish", "pop");
  ui.root.hidden = true;
}

function go(i) {
  T.i = i; T.lostSince = 0; T.missingSince = 0;
  const steps = T.g.steps;
  if (i >= steps.length) return finish();
  const s = steps[i];
  s.enter?.();
  dispatchEvent(new CustomEvent("tourstep")); // a page that shows the step's hint (Ledger's sheets) updates it
  ui.root.classList.toggle("light", !!s.scroll);
  ui.root.classList.remove("finish");
  ui.count.textContent = `Step ${i + 1} of ${steps.length}`;
  [...ui.dots.children].forEach((d, k) => d.className = k < i ? "on" : k === i ? "now" : "");
  ui.title.textContent = s.title;
  ui.text.textContent = s.text;
  ui.swipe.hidden = !s.scroll;
  ui.next.hidden = !s.next;
  ui.next.dataset.go = "";
  ui.tap.textContent = s.tap || "";
  ui.stop.textContent = "Stop";
  ui.prev.hidden = !(i > 0 && steps[i - 1].at);
  // Replay the little "pop" so each new step catches the eye.
  ui.bubble.classList.remove("pop"); void ui.bubble.offsetWidth; ui.bubble.classList.add("pop");
}

function finish() {
  ui.root.classList.remove("light");
  ui.root.classList.add("finish");
  [...ui.dots.children].forEach((d) => d.className = "on");
  ui.count.textContent = "All done";
  const [title, text] = FINISH[T.g.id] || ["All done", ""];
  T.g.onFinish?.();
  ui.title.textContent = title;
  ui.text.textContent = text;
  ui.prev.hidden = true;
  ui.swipe.hidden = true;
  ui.next.hidden = false;
  ui.next.textContent = T.g.back ? "Back to the checklist" : "More how-tos";
  ui.next.dataset.go = T.g.back ? "back" : "guide";
  ui.stop.textContent = "Look around";
  ui.bubble.classList.remove("pop"); void ui.bubble.offsetWidth; ui.bubble.classList.add("pop");
  ui.next.focus({ preventScroll: true });
}

const px = (n) => `${Math.round(n)}px`;

// Runs every frame while a walkthrough is on: things move (scrolling, the wheel flying open, the keyboard),
// so the light, the arrow and the bubble follow them.
function frame() {
  const steps = T.g.steps, s = steps[T.i];
  T.wheel = wheelOpen();
  // A sheet open over the page (a form a step asked for) covers the walkthrough: step aside until it closes, still
  // watching for the step's own success (a saved record), so it moves on by itself.
  const covered = !!document.querySelector("dialog[open]");
  if (ui.root.hidden !== covered) ui.root.hidden = covered;
  if (covered) { if (s?.done?.()) go(T.i + 1); return; }
  if (!s) return place(null, null, null);
  if (s.done?.()) return go(T.i + 1);
  if (s.lost?.()) {
    T.lostSince ||= performance.now();
    if (performance.now() - T.lostSince > LOST_MS) return go(s.backTo ?? Math.max(0, T.i - 1));
  } else T.lostSince = 0;
  if (s.next) {
    const ok = !s.ready || s.ready();
    ui.next.disabled = !ok;
    const label = ok ? (T.i === steps.length - 1 ? "Finish" : s.next) : s.wait;
    if (ui.next.textContent !== label) ui.next.textContent = label;
  }
  const spotEl = s.spot?.(), pointEl = (s.point || s.spot)?.();
  if (s.at && !(spotEl?.getBoundingClientRect().width > 0)) { // the part to tap isn't here (moved, hidden, or not drawn)
    T.missingSince ||= performance.now();
    if (performance.now() - T.missingSince > MISSING_MS) {
      const { g, origin } = T;
      endTour();
      toast(s.missing || `Couldn't find "${s.title.replace(/^(Open|Tap) /, "")}" on this screen, so the walkthrough stopped.`, { kind: "error", ms: 7000 });
      if (origin) backToGuide(g, origin);
      return;
    }
  } else {
    T.missingSince = 0;
    if (s.at && T.shown !== T.i) { // once per step: bring the part to tap to the middle of the screen
      T.shown = T.i;
      const r = spotEl.getBoundingClientRect();
      if (r.top < 90 || r.bottom > innerHeight - 160) spotEl.scrollIntoView({ block: "center", behavior: reduced() ? "auto" : "smooth" });
    }
  }
  place(spotEl, s, s.scroll ? null : pointEl);
}

function place(spotEl, s, pointEl) {
  const vv = visualViewport, vTop = vv ? vv.offsetTop : 0, vH = vv ? vv.height : innerHeight, W = innerWidth;
  const r = spotEl?.getBoundingClientRect();
  const has = r && r.width > 0;
  // The lit-up hole and the dimmed rest.
  if (has) {
    const pad = s.round ? 6 : 10;
    const x1 = r.left - pad, y1 = r.top - pad, x2 = r.right + pad, y2 = r.bottom + pad;
    Object.assign(ui.spot.style, { transform: `translate(${px(x1)}, ${px(y1)})`, width: px(x2 - x1), height: px(y2 - y1), borderRadius: s.round ? "999px" : "18px" });
    ui.spot.hidden = false;
    ui.block.style.clipPath = s.scroll ? "none"
      : `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${px(x1)} ${px(y1)}, ${px(x2)} ${px(y1)}, ${px(x2)} ${px(y2)}, ${px(x1)} ${px(y2)}, ${px(x1)} ${px(y1)})`;
  } else {
    ui.spot.hidden = !s; // between steps keep the last light; the finish card dims everything
    ui.block.style.clipPath = "none";
  }
  ui.block.classList.toggle("pass", !!s?.scroll);
  // The ring around the field the arrow points at (when that's smaller than the lit part).
  const p = pointEl?.getBoundingClientRect();
  const ringOn = !!(p && p.width && s?.point);
  ui.ring.hidden = !ringOn;
  if (ringOn) Object.assign(ui.ring.style, { transform: `translate(${px(p.left - 5)}, ${px(p.top - 5)})`, width: px(p.width + 10), height: px(p.height + 10) });

  // The bubble sits above or below the target, wherever there is more room on screen.
  const b = ui.bubble, bh = b.offsetHeight, bw = Math.min(420, W - 32), left = (W - bw) / 2;
  let top;
  if (!s) top = vTop + (vH - bh) / 2;
  else if (s.scroll) top = vTop + vH - bh - 16;
  else {
    const t = p && p.width ? p : r;
    const above = t ? t.top - vTop : 0, below = t ? vTop + vH - t.bottom : vH;
    top = below >= above ? Math.max(vTop + 12, Math.min(vTop + vH - bh - 16, (t ? t.bottom : 0) + 40)) : Math.max(vTop + 12, Math.min(vTop + vH - bh - 16, t.top - bh - 40));
    // A field inside a lit card, or a big target with no room beside it: dock against the far edge of the
    // screen so the card stays readable, and let the arrow make the trip.
    if (t && (s.point || (top < t.bottom && top + bh > t.top))) top = t.top + t.height / 2 > vTop + vH / 2 ? vTop + 12 : vTop + vH - bh - 16;
  }
  Object.assign(b.style, { transform: `translate(${px(left)}, ${px(top)})`, width: px(bw) });

  // The dotted arrow from the bubble to the target, with the "Tap here" label riding on it.
  const showArrow = !!(p && p.width && s && !s.scroll && (s.tap || s.point));
  ui.svg.style.display = showArrow ? "" : "none";
  ui.tap.hidden = !showArrow || !s.tap;
  if (!showArrow) return;
  const down = p.top + p.height / 2 > top + bh / 2; // target is below the bubble
  const sy = down ? top + bh + 4 : top - 4;
  const ex = p.left + p.width / 2, ey = down ? p.top - 10 : p.bottom + 10;
  if (down ? ey - sy < 24 : sy - ey < 24) { ui.svg.style.display = "none"; ui.tap.hidden = true; return; }
  const sx = Math.max(left + 36, Math.min(left + bw - 36, ex + (ex > W / 2 ? -70 : 70)));
  const cx = (sx + ex) / 2 + (ex > sx ? -40 : 40), cy = (sy + ey) / 2;
  ui.line.setAttribute("d", `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`);
  const mx = 0.25 * sx + 0.5 * cx + 0.25 * ex, my = 0.25 * sy + 0.5 * cy + 0.25 * ey;
  ui.tap.style.transform = `translate(${px(Math.max(8, Math.min(W - ui.tap.offsetWidth - 8, mx + (ex > sx ? -ui.tap.offsetWidth - 10 : 10))))}, ${px(my - 14)})`;
}

/** app.js: context() = { self, viewed } (who is signed in, whose journal "For" shows); shops() opens the Shops pop-up. */
export function initGuides(h = {}) {
  hooks = { ...hooks, ...h };
  $("guideSearch").addEventListener("input", drawList);
  $("guideSearch").addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") { ev.preventDefault(); $("guideList").querySelector(".gcard")?.click(); }
  });
  $("guideList").addEventListener("click", (ev) => {
    const g = guideOf(ev.target.closest(".gcard")?.dataset.g);
    if (!g || !canUse(g, ctx())) { if (g) drawList(); return; } // "For" changed since the list was drawn
    if (g.open === "widget") offerWidget(); // the widget sheet has its own steps and the download button
    else if (g.open === "shops") return; // its card has [data-shops], which opens the Shops pop-up
    else openSheet(g);
  });
  $("guideSheet").addEventListener("click", (ev) => { if (ev.target === $("guideSheet")) $("guideSheet").close(); }); // tap outside closes
  drawList();
  addEventListener("hashchange", () => { if (location.hash === "#guide") drawList(); });
  $("me")?.addEventListener("change", () => { if (location.hash === "#guide") drawList(true); }); // the other person's view hides personal how-tos
  // Who's signed in is known only after startup: draw again whenever the page is shown (a cold open on #guide too).
  new MutationObserver(() => { if (!$("guide").hidden) drawList(); }).observe($("guide"), { attributes: true, attributeFilter: ["hidden"] });
}
