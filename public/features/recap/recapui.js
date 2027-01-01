// Fitness recap (#recap, Grow → Health): a weekly and a monthly race bib to screenshot or save for an Instagram Story.
// Always the signed-in person's own; nobody else can open it (firestore.rules). The bib itself is drawn by recapart.js and
// never changes here; the rules are in logic/recap.js and saving is in recapdata.js. This file is the page around it: taps
// on the bib's boxes, the two sheets (text, photo), adding photos, full screen and Save PNG.
import RECAP from "./recapart.js";
import { initRecapData, startRecapData, stopRecapData, recapState, byKind, saveFields, savePhoto, deletePhoto, deleteAllRecaps, countAll, picture, pictureNow } from "./recapdata.js";
import { keyOf, step, viewOfRecap, placeAll, slotFor, photoDay, drag, num, MONTHS, DAYS, SLOTS, TEXT_MAX, PHOTO_LONG, PHOTO_MAX } from "../../logic/recap.js";
import { confirmDelete } from "../../core/confirm.js";
import { selfId } from "../../core/owner.js";
import { ico } from "../../core/icons.js";
import { $, esc, parse, fmt, addDays, today } from "../../core/util.js";

const TOP = 190, SEEN = 1480;             // the page shows the bib without the Story's empty top and bottom
const MODE_KEY = "journal-recap-mode";
const UPPER = ["win", "goal", "name"];     // written in capitals, like the bib
const LABEL = { num: "Week number", name: "Month", win: "Best achievement", goal: "Next goal", km: "KM", hours: "Hours", kcal: "KCAL", vkm: "KM vs last month", vhours: "Hours vs last month", vkcal: "KCAL vs last month" };

let commit, demo = false;
let kind = "week", day = today(), dayPicked = false;
let view = null, draft = null, edit = null, target = null, busy = 0, turn = 0, note = "", lost = false, daysOpen = false;
const art = {};                            // the two backgrounds, once loaded
let assets = null, opener = null;

const key = () => keyOf(kind, day);
const on = () => location.hash === "#recap" && !$("recap").hidden;
const slotName = (s) => (kind === "week" ? DAYS[s] : s === "best" ? "Best photo" : `Week ${+s + 1}`);
const range = () => {
  if (kind === "month") return fmt(key() + "-01", { month: "long", year: "numeric" });
  const a = key(), b = addDays(a, 6), f = (d) => { const x = parse(d), m = MONTHS[x.getMonth()]; return `${x.getDate()} ${m[0]}${m.slice(1).toLowerCase()}`; };
  return `${f(a)} – ${f(b)} ${b.slice(0, 4)}`;
};

export function initRecap(o) {
  ({ commit, demo = false } = o);
  try { if (localStorage.getItem(MODE_KEY) === "month") kind = "month"; } catch (_) {}
  initRecapData({ db: o.db, demo, changed: () => { if (on()) paint(); } });
  const el = $("recap");
  el.addEventListener("click", tap);
  el.addEventListener("change", (ev) => { const f = [...ev.target.files || []], many = ev.target.id === "rcMany"; ev.target.value = ""; if (f.length) many ? addMany(f) : addOne(f[0]); });
  el.addEventListener("toggle", (ev) => { if (ev.target.id === "rcDays") daysOpen = ev.target.open; }, true);
  addEventListener("hashchange", () => { shut(true); refreshRecap(); });
  addEventListener("keydown", (ev) => { if (ev.key === "Escape" && $("rcFull")) { ev.preventDefault(); shut(); } });
  addEventListener("resize", () => drawFull());
  addEventListener("popstate", () => shut(true)); // the phone's Back closes the picture, not the page
}
export function stopRecap() {
  stopRecapData(); shut(true);
  view = draft = edit = target = null; note = ""; busy = 0; day = today(); dayPicked = false; daysOpen = false;
  document.querySelectorAll("#rcText, #rcPhoto").forEach((d) => d.remove());
  if ($("recap")) $("recap").innerHTML = "";
}
/** Draws the page when it's the one open. The data and the two backgrounds load the first time it's opened. */
export function refreshRecap() {
  if (!on() || !selfId()) return;
  if (!dayPicked) day = today();
  startRecapData();
  if (!$("rcCv")) build();
  loadAssets();
  paint();
}
function loadAssets() {
  if (assets) return;
  const fonts = Promise.all(["italic 900 50px", "700 28px"].map((f) => document.fonts.load(`${f} "Barlow Condensed"`, "AZ09")));
  const pic = async (k, url) => { const r = await fetch(url); if (!r.ok) throw new Error(url); art[k] = await createImageBitmap(await r.blob()); };
  assets = Promise.all([fonts, pic("week", "/assets/recap/weekly.jpg"), pic("month", "/assets/recap/monthly.jpg")])
    .then(() => { if (on()) paint(); }, (e) => { console.error(e); assets = null; say("The bib's picture didn't load. Check your connection, then open this page again."); });
}

// ---------- the page ----------
function build() {
  $("recap").innerHTML = `<section class="rc" aria-labelledby="rcTitle">
    <div class="rc-head"><h2 id="rcTitle">Fitness recap</h2>
      <div class="g-switch" role="group" aria-label="Recap"><button type="button" data-rc="week">Weekly</button><button type="button" data-rc="month">Monthly</button></div></div>
    <div class="rc-when"><button type="button" data-rc="prev" aria-label="Previous">‹</button><b id="rcWhen" aria-live="polite"></b><button type="button" data-rc="next" aria-label="Next">›</button></div>
    <div class="rc-stage"><canvas id="rcCv" width="1080" height="${SEEN}" role="img"></canvas><div id="rcHits"></div></div>
    <div class="rc-acts"><button type="button" data-rc="add">Add photos</button><button type="button" class="primary" data-rc="full">Full screen</button><button type="button" data-rc="save">Save PNG</button></div>
    <p class="note rc-msg" id="rcMsg" role="status"></p>
    <details class="rc-days" id="rcDays"><summary>Active days, bigger buttons</summary><div class="rc-grid" id="rcGrid"></div></details>
    <p class="note rc-own">${ico("eyeoff")} <span>Only you can see your recaps. They aren't in the journal's backup file.</span></p>
    <p class="rc-own"><button type="button" class="link" data-rc="wipe" id="rcWipe">Delete all my recaps</button></p>
    <input type="file" id="rcMany" accept="image/*" multiple hidden aria-label="Add photos"><input type="file" id="rcOne" accept="image/*" hidden aria-label="Choose a photo">
  </section>`;
}
function say(t) { note = t; const m = $("rcMsg"); if (m) m.textContent = t; }
const IDLE = "Tap any box to fill it. It saves to your account. In Full screen, take your screenshot, then tap to close.";

// What the bib shows now: the saved recap, with anything still being typed on top.
function current() {
  const months = byKind("month"), weeks = byKind("week"), src = kind === "week" ? weeks : months, k = key();
  if (draft && draft.key === k) src[k] = { ...src[k], [draft.id]: draft.value || null };
  return viewOfRecap(kind, weeks, months, k);
}
async function paint() {
  const t = ++turn, ready = recapState() === "ready";
  view = current(); lost = false;
  const list = Object.values(view.photos);
  list.forEach((p) => { p.img = pictureNow(p); });
  frame(ready); draw();
  const missing = list.filter((p) => !p.img);
  if (missing.length) {
    await Promise.all(missing.map(async (p) => { const img = await picture(p); if (img) p.img = img; else p.lost = true; }));
    if (t !== turn) return;
    lost = missing.some((p) => !p.img) && !demo;
    frame(ready); draw();
  }
}
function frame(ready) {
  const el = $("recap"); if (!$("rcCv")) return;
  el.querySelector("[data-rc=week]").setAttribute("aria-pressed", kind === "week");
  el.querySelector("[data-rc=month]").setAttribute("aria-pressed", kind === "month");
  $("rcWhen").textContent = range();
  $("rcCv").setAttribute("aria-label", `${kind === "week" ? `Weekly recap, week ${view.num}` : `Monthly recap, ${view.name}`}: ${["km", "hours", "kcal"].map((f) => `${view[f] || "no"} ${LABEL[f]}`).join(", ")}`);
  el.querySelectorAll("[data-rc=add], [data-rc=full], [data-rc=save]").forEach((b) => { b.disabled = !ready || (b.dataset.rc === "add" ? !!busy : !art[kind]); });
  $("rcWipe").hidden = !countAll().recaps;
  const st = recapState();
  $("rcMsg").innerHTML = st === "failed" ? `Your recaps couldn't be loaded. <button type="button" class="link" data-rc="retry">Try again</button>`
    : st !== "ready" ? "Loading your recaps…" : lost ? `Some photos couldn't be loaded. Check your connection. <button type="button" class="link" data-rc="again">Try again</button>` : esc(note || IDLE);
  hits(ready);
  $("rcDays").hidden = kind !== "month"; $("rcDays").open = daysOpen;
  const grid = $("rcGrid"), n = view.length || 0;
  if (grid.childElementCount !== n) grid.innerHTML = Array.from({ length: n }, (_, i) => `<button type="button" data-day="${i + 1}">${i + 1}</button>`).join("");
  grid.querySelectorAll("button").forEach((b) => { b.disabled = !ready; b.setAttribute("aria-label", `Active day ${b.dataset.day}`); b.setAttribute("aria-pressed", view.days.has(+b.dataset.day)); });
}
function draw() {
  if (art[kind] && $("rcCv")) RECAP.draw($("rcCv").getContext("2d"), kind, view, art[kind], { top: -TOP, height: SEEN + TOP, hints: true });
  drawFull(); paintCrop();
}
// Invisible buttons over the bib's own boxes. Rows and days take the gap around them too, so they're easier to hit.
function hits(ready) {
  const box = $("rcHits"), sig = `${kind}:${view.length || 0}`, k = RECAP[kind];
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig;
    const at = (b, padX, padY) => `left:${(b.x - padX) / 10.8}%;top:${(b.y - padY - TOP) / (SEEN / 100)}%;width:${(b.w + 2 * padX) / 10.8}%;height:${(b.h + 2 * padY) / (SEEN / 100)}%`;
    box.innerHTML = k.photos.map((b) => `<button type="button" data-slot="${b.id}" style="${at(b, 0, 0)}"></button>`).join("")
      + k.text.map((b) => `<button type="button" data-text="${b.id}" aria-label="${LABEL[b.id]}" style="${at(b, 0, ["num", "name", "win", "goal"].includes(b.id) ? 0 : 6)}"></button>`).join("")
      + (kind === "month" ? Array.from({ length: view.length }, (_, i) => `<button type="button" data-day="${i + 1}" style="${at(k.day(i + 1), 2.5, 2.5)}"></button>`).join("") : "");
  }
  box.querySelectorAll("button").forEach((b) => {
    b.disabled = !ready;
    const { slot, day: n } = b.dataset;
    if (slot != null) b.setAttribute("aria-label", `${slotName(slot)}: ${view.photos[slot] ? "change the photo" : view.rest?.[slot] ? "rest day" : "add a photo"}`);
    if (n) { b.setAttribute("aria-label", `Active day ${n}`); b.setAttribute("aria-pressed", view.days.has(+n)); }
  });
}

function tap(ev) {
  const b = ev.target.closest("button"); if (!b) return;
  const { rc, slot, text, day: n } = b.dataset;
  if (slot != null) return openPhoto(slot, b);
  if (text) return openText(text, b);
  if (n) return void save({ [`days.${n}`]: !view.days.has(+n) });
  if (rc === "week" || rc === "month") { kind = rc; try { localStorage.setItem(MODE_KEY, rc); } catch (_) {} note = ""; return paint(); }
  if (rc === "prev" || rc === "next") { day = step(kind, day, rc === "next" ? 1 : -1); dayPicked = true; note = ""; return paint(); }
  if (rc === "add") return $("rcMany").click();
  if (rc === "full") return full(b);
  if (rc === "save") return savePng(b);
  if (rc === "wipe") return wipe();
  if (rc === "again") return paint();
  if (rc === "retry") { stopRecapData(); startRecapData(); return paint(); }
}
// Saves fields of the recap on screen. A refused save says so (commit's toast) and the bib goes back to what's saved.
async function save(patch, ok, where = { kind, key: key() }) {
  try { await commit(() => saveFields(where.kind, where.key, patch), ok); return true; } catch (_) { paint(); return false; }
}

// ---------- sheets ----------
function sheet(id, html, saveIt) {
  $(id)?.remove();
  const d = document.createElement("dialog");
  d.id = id; d.className = "gsheet rc-sheet"; d.setAttribute("aria-labelledby", `${id}T`); d.dataset.noMotion = "";
  d.innerHTML = html;
  document.body.append(d);
  d.addEventListener("click", (ev) => { if (ev.target === d) saveIt(); }); // a tap outside keeps what was done
  return d;
}
const closeSheet = (d) => { d.close(); d.remove(); opener?.isConnected && opener.focus({ preventScroll: true }); opener = null; };

function openText(id, from) {
  opener = from;
  const k = key(), where = { kind, key: k }, saved = byKind(kind)[k]?.[id] ?? "";
  const number = ["km", "hours", "kcal", "num"].includes(id);
  const hint = kind === "week" ? (id === "num" ? "Filled in by date. Type to change it." : "") : id[0] === "v" ? "Worked out from last month. Type to replace it."
    : number ? "Added up from your weekly recaps. Type to replace it." : "";
  const holder = id === "win" ? "Longest run: 8 km" : id === "goal" ? "Run 5 km nonstop" : String(view[id] || "0");
  let done = false;
  const finish = async (keep) => {
    if (done) return;
    const v = draft?.value ?? "";
    if (keep && number && v && num(v) == null) { $("rcTextN").textContent = "Type a number, like 12.5."; return; }
    done = true;
    closeSheet(d);
    if (keep && v !== saved) { const ok = save({ [id]: v || null }, null, where); draft = null; await ok; }
    draft = null; paint();
  };
  const d = sheet("rcText", `<form class="gsin" novalidate><h2 id="rcTextT">${LABEL[id]}</h2>
    <label>${kind === "week" && id !== "num" ? "This week" : LABEL[id]}<input type="text" id="rcTextV" maxlength="${TEXT_MAX}" autocomplete="off" inputmode="${number ? "decimal" : "text"}" enterkeyhint="done" placeholder="${esc(holder)}" value="${esc(saved)}"></label>
    <p class="note" id="rcTextN" role="status">${hint}</p>
    <div class="actions"><button type="submit" class="primary">Done</button><button type="button" data-x>Cancel</button></div></form>`, () => finish(true));
  draft = { key: k, id, value: saved };
  d.querySelector("form").addEventListener("submit", (ev) => { ev.preventDefault(); finish(true); });
  d.querySelector("[data-x]").addEventListener("click", () => finish(false));
  d.addEventListener("cancel", (ev) => { ev.preventDefault(); finish(false); });
  $("rcTextV").addEventListener("input", (ev) => { const v = ev.target.value.trim(); draft.value = UPPER.includes(id) ? v.toUpperCase() : v; $("rcTextN").textContent = hint; paint(); });
  d.showModal(); $("rcTextV").focus(); $("rcTextV").select();
}

// A box with a photo opens the crop (drag, zoom), one without goes to the photo picker (on the weekly bib: or a rest day).
// A month's box borrowed from a weekly recap is cropped there, where the photo is kept.
function openPhoto(slot, from) {
  const k = key(), p = view.photos[slot], rest = !!view.rest?.[slot], own = p && p.from.kind === kind;
  target = { kind, key: k, slot };
  if (!p && kind === "month") return $("rcOne").click();
  opener = from;
  const box = RECAP[kind].photos.find((b) => b.id === slot);
  edit = p ? { slot, key: k, z: p.z || 1, x: p.x ?? 0.5, y: p.y ?? 0.4 } : null;
  const finish = (keep) => {
    const e = edit; closeSheet(d);
    if (keep && e && p.img && (e.z !== (p.z || 1) || e.x !== p.x || e.y !== p.y)) {
      Object.assign(p, { z: e.z, x: e.x, y: e.y }); // shown at once; the saved copy follows
      save({ [`ph.${p.from.slot}`]: { at: p.at, z: e.z, x: e.x, y: e.y } }, null, p.from);
    }
    edit = null; draw();
  };
  const d = sheet("rcPhoto", `<div class="gsin"><h2 id="rcPhotoT">${slotName(slot)}</h2>
    ${p ? (p.img ? `<canvas id="rcCrop" width="${box.w * 2}" height="${box.h * 2}" role="img" aria-label="Your photo in its box"></canvas><p class="note">Drag the photo to choose what shows.${own ? "" : " It's from your weekly recap, so it changes there too."}</p>
      <label>Zoom<input type="range" id="rcZoom" min="1" max="4" step=".01" value="${edit.z}"></label>` : `<p class="note">${demo ? "The demo doesn't keep photos after a reload. Choose it again." : "This photo hasn't loaded yet. Check your connection."}</p>`) : ""}
    <div class="actions rc-two">${p ? "" : `<button type="button" class="primary" data-a="pick">Choose photo</button><button type="button" data-a="rest">${rest ? "Undo rest day" : "Rest day"}</button>`}
      ${p ? `<button type="button" data-a="pick">${own ? "Replace" : "Use another"}</button>${own ? `<button type="button" class="danger" data-a="del">Remove</button>` : ""}` : ""}
      <button type="button" data-a="no">Cancel</button>${p ? `<button type="button" class="primary" data-a="ok">Done</button>` : ""}</div></div>`, () => finish(true));
  d.addEventListener("cancel", (ev) => { ev.preventDefault(); finish(false); });
  d.addEventListener("click", async (ev) => {
    const a = ev.target.closest("[data-a]")?.dataset.a; if (!a) return;
    if (a === "ok" || a === "no") return finish(a === "ok");
    if (a === "pick") { finish(false); return $("rcOne").click(); }
    if (a === "rest") { finish(false); return void save({ [`rest.${slot}`]: rest ? null : true }, null, { kind: "week", key: k }); }
    if (!(await confirmDelete({ title: `Remove ${slotName(slot)}${slotName(slot).endsWith("photo") ? "" : "'s photo"}?`, body: `<p>The photo is deleted from your account${kind === "week" ? ", and from the month it was helping to fill" : ""}. The one in your phone's gallery stays.</p>`, yes: "Remove it" }))) return;
    finish(false);
    try { await commit(() => deletePhoto(kind, k, slot), "Photo removed."); } catch (_) { /* commit said so */ }
  });
  const c = d.querySelector("canvas");
  if (c) {
    let grab = null;
    $("rcZoom").addEventListener("input", (ev) => { edit.z = +ev.target.value; paintCrop(); });
    c.addEventListener("pointerdown", (ev) => { grab = [ev.clientX, ev.clientY]; c.setPointerCapture(ev.pointerId); });
    c.addEventListener("pointermove", (ev) => {
      if (!grab || !edit) return;
      const r = c.width / c.clientWidth, s = Math.max(c.width / p.img.width, c.height / p.img.height) * edit.z;
      edit.x = drag(edit.x, (ev.clientX - grab[0]) * r, p.img.width * s, c.width);
      edit.y = drag(edit.y, (ev.clientY - grab[1]) * r, p.img.height * s, c.height);
      grab = [ev.clientX, ev.clientY]; paintCrop();
    });
    c.addEventListener("pointerup", () => { grab = null; }); c.addEventListener("pointercancel", () => { grab = null; });
    edit.img = p.img;
  }
  d.showModal(); paintCrop();
}
function paintCrop() {
  const c = $("rcCrop"); if (!c || !edit?.img) return;
  const g = c.getContext("2d"); g.clearRect(0, 0, c.width, c.height);
  RECAP.photo(g, edit, { x: 0, y: 0, w: c.width, h: c.height });
}

// ---------- adding photos ----------
async function decode(file) {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (_) { /* some phones only open it as a page picture */ }
  const url = URL.createObjectURL(file), img = new Image();
  try { img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 10000); }
}
// The photo as it's saved: longest side 1600 px, JPEG, small enough for one database document.
async function prepare(file) {
  const src = await decode(file), sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height, k = Math.min(1, PHOTO_LONG / Math.max(sw, sh));
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height); src.close?.();
  let blob;
  for (const q of [0.88, 0.8, 0.7, 0.6, 0.45, 0.3]) { blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", q)); if (blob && blob.size <= PHOTO_MAX) break; }
  if (!blob || blob.size > PHOTO_MAX) throw new Error("too big");
  return { bytes: new Uint8Array(await blob.arrayBuffer()), img: await createImageBitmap(blob), w: c.width, h: c.height };
}
const BAD = "That photo could not be opened. Try a JPG or PNG.", MOVE = "Tap a photo to move or zoom it.";
const WAITING = "Kept on this phone. Still saving to your account…";
async function addOne(file) {
  const to = target; if (!to) return;
  const who = selfId();
  busy++; say("Adding photo…"); paint();
  let p = null;
  try { p = await prepare(file); } catch (_) { say(BAD); }
  if (who !== selfId()) return;
  if (p) try { await commit(() => savePhoto(to.kind, to.key, to.slot, p), "Photo saved.", { waiting: WAITING }); say(`Added. ${MOVE}`); } catch (_) { say("That photo wasn't saved. Try adding it again."); }
  busy = Math.max(0, busy - 1); paint();
}
async function addMany(files) {
  const to = { kind, key: key() }, who = selfId(), plural = (n) => `${n} photo${n > 1 ? "s" : ""}`;
  busy++; say(`Adding ${plural(files.length)}…`); paint();
  const ready = []; let bad = 0;
  const days = await Promise.all(files.map(async (f) => photoDay(await f.slice(0, 131072).arrayBuffer().catch(() => new ArrayBuffer(0)))));
  // Opened one at a time (phones run out of memory otherwise), so one that can't be opened never takes a box.
  const taken = Object.entries(byKind(to.kind)[to.key]?.ph || {}).filter(([, p]) => p).map(([s]) => s);
  const room = SLOTS[to.kind].length - taken.length; let over = 0;
  const fits = (i) => (slotFor(to.kind, to.key, days[i]) != null ? 0 : 1); // photos dated in this recap go first
  const order = files.map((_, i) => i).sort((a, b) => fits(a) - fits(b) || a - b);
  for (const i of order) {
    if (ready.length >= room) { over++; continue; }
    try { ready.push({ i, p: await prepare(files[i]) }); } catch (_) { bad++; }
    if (who !== selfId()) return;
  }
  const slots = placeAll(to.kind, to.key, ready.map((r) => days[r.i]), taken);
  const left = [over && `${over} left out, all boxes are full.`, bad && `${bad} could not be opened. Try a JPG or PNG.`];
  try {
    if (ready.length) await commit(() => Promise.all(ready.map((r, n) => savePhoto(to.kind, to.key, slots[n], r.p))), `${plural(ready.length)} saved.`, { waiting: WAITING });
    say([`${ready.length} added.`, ...left, ready.length && MOVE].filter(Boolean).join(" "));
  } catch (_) { say(["Some photos weren't saved. Try adding them again.", ...left].filter(Boolean).join(" ")); }
  busy = Math.max(0, busy - 1); paint();
}

// ---------- full screen and saving the picture ----------
// It covers the page and never asks for the browser's own full screen: Chrome then lays "To exit full screen…" over the
// bib and a site can't switch that off. The clock stays instead, on the track's dark colour. Nothing is written on the picture.
function full(from) {
  if (!view || !art[kind] || $("rcFull")) return;
  const f = document.createElement("button");
  f.type = "button"; f.id = "rcFull"; f.className = "rc-full"; f.setAttribute("aria-label", "Close full screen");
  f.innerHTML = `<canvas width="1080" height="1920"></canvas>`;
  f.addEventListener("click", () => shut());
  document.body.append(f); document.documentElement.classList.add("rc-lock");
  opener = from; $("app").inert = true;
  f.focus({ preventScroll: true }); drawFull();
  const bar = document.createElement("meta"); // first in <head> wins over the page's own colour
  bar.name = "theme-color"; bar.content = "#1d1d1f"; bar.id = "rcBar"; document.head.prepend(bar);
  history.pushState({ rcFull: true }, "");
}
function drawFull() {
  const c = $("rcFull")?.querySelector("canvas"); if (!c || !view || !art[kind]) return;
  const h = Math.round(Math.min(2520, Math.max(1920, (1080 * innerHeight) / innerWidth))); // the track grows to fill tall phones
  c.height = h;
  RECAP.draw(c.getContext("2d"), kind, view, art[kind], { top: (h - 1920) / 2, height: h });
}
function shut(gone = false) { // gone: Back or a new address already left the step full() added
  const f = $("rcFull"); if (!f) return;
  f.remove(); $("rcBar")?.remove(); document.documentElement.classList.remove("rc-lock"); $("app").inert = false;
  if (!gone && history.state?.rcFull) history.back();
  opener?.isConnected && opener.focus({ preventScroll: true }); opener = null;
}
async function savePng(btn) {
  btn.disabled = true;
  try {
    const c = document.createElement("canvas"); c.width = 1080; c.height = 1920;
    RECAP.draw(c.getContext("2d"), kind, view, art[kind]);
    const blob = await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("png"))), "image/png"));
    const name = `fitness-${kind}-${key()}.png`, file = new File([blob], name, { type: "image/png" });
    // A phone's share sheet can put it straight in Instagram or Photos; a computer just downloads it.
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    say("Saved to your downloads.");
  } catch (_) { say("Not saved. You can still use Full screen and take a screenshot."); }
  finally { btn.disabled = false; }
}

async function wipe() {
  const n = countAll(), s = (x, w) => `${x} ${w}${x === 1 ? "" : "s"}`;
  if (!(await confirmDelete({ title: "Delete all your recaps?", body: `<p>${s(n.recaps, "recap")} and ${s(n.photos, "photo")} are deleted from your account, on every phone. Photos in your gallery and pictures you already saved stay.</p>`, yes: "Delete them all" }))) return;
  try { await commit(() => deleteAllRecaps(), "All your recaps are deleted.", { waiting: "Deleting…" }); note = ""; } catch (_) { /* commit said so */ }
}
