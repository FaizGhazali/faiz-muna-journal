// The Meals journal: its tabs (Daily log #meals, Foods & sets #mealsets, Insights #meals/insights), the Daily log, the
// Add meal sheet (pick a saved set, check the grams, add it) and Insights (calories against the range). The library is
// mealslib.js, the CSV sheet mealpaste.js, the menu pregnancyui.js, changing a logged meal mealedit.js.
// Maths lives in logic/meals.js; the data model is described there. Everything shows whoever "For" shows.
import { spot, hasSpot } from "../../core/spots.js";
import { collection, doc, setDoc, deleteDoc, writeBatch, onSnapshot, query, where } from "../../core/fs.js";
import { initMealPaste, openMealPaste, resetMealPaste } from "./mealpaste.js";
import { initLibrary, renderLibrary, editLibrary, resetLibrary, costLine } from "./mealslib.js";
import { readSetName } from "../../logic/mealslib.js";
import { initPregnancy } from "./pregnancyui.js";
import { guideStats } from "../../logic/pregnancy.js";
import { scansOf, freshLean } from "../../logic/body.js"; // a recent scale scan's fat-free mass for the resting burn
import { SLOTS, slotAt, portion, total, dayTotal, plateOf, rowFor, logItems, rankSets, soloFoods, rankFoods, fitsSlot, missingMeal, mealTime, mealOrder, daySummary, burnOf, intakeRange, canEstimate, weightOn, verdict, shadeOf, yearStats, readBurn, BURN_MIN, BURN_MAX } from "../../logic/meals.js";

import { ico } from "../../core/icons.js";
import { findByName } from "../../logic/search.js";
import { pieceOf, namedPortion, guessPiece, countOf, gramsOf } from "../../logic/pieces.js";
import { offerWidget } from "../../shell/widget.js";
import { confirmDelete } from "../../core/confirm.js";
import { toast } from "../../core/toast.js";
import { canEdit, viewOnly } from "../../core/owner.js";
import { $, esc, iso, parse, addDays, dayNum, today } from "../../core/util.js";
import { currentJournal, viewNow, pickJournal } from "../../core/journal.js";
import { journalOfView as journalOf } from "../../logic/nav.js";
import { handOff } from "../../core/returnto.js";
import { sameMealAs } from "../../logic/daily.js";
import { initMealEdit, onEditChange, editHtml, editClick, editInput, editKey, editingId, checkEdit, canEditMeal, resetEdit } from "./mealedit.js";

const num = (n) => (Math.round(n * 10) / 10).toLocaleString();

let commit, me, people, entries, stock, foodsCol, setsCol, mealsCol, burnsCol, unsubs = [];
let foods = [], sets = [], meals = [], burns = {};
// The pregnancy menu (pregnancyui.js): due dates and dish swaps from each person's prefs, and the logged guide meal
// whose grams are being typed (the meal card pops out over the page for it, then goes back).
let db, prefsCol, dues = {}, swaps = {}, prefsReady = false, mealsReady = false, foodsReady = false, setsReady = false, guide, guidePlate = null;
// For Baseline (features/grow/, through app.js): each person's first-week start from the same prefs snapshot, whether
// burns have arrived, and which snapshots failed. healthChanged() hears every meals / burns / prefs change.
let since = {}, burnsReady = false, failed = {}, healthChanged = () => {};
// Who the meals are for: always whoever "For" shows, so the header, the totals and what gets saved never disagree.
const who = () => me();
// The other person's meals show, but only they log or delete them (core/owner.js).
const ro = () => !canEdit(who());
const CAL_DAYS = 14;
let burnEdit = null; // the person whose watch burn is being typed
// The plate being put together on the card.
let date = today(), slot = slotAt(new Date().getHours()), picked = null, rows = [], naming = false, renaming = false, renameText = "", renameErr = "", cardMsg = "";
let findText = ""; // what's typed in the plate's food search (kept through redraws)
let followToday = true; // the day moves on at midnight unless another day was picked
let openRows = new Set(), flash = null; // log rows opened in place; { ids, at } = rows just added, lit up once
const FLASH_MS = 1800;
// One plate = one meal (decision 03): its id is reserved on the first Add and kept through a refused save and its Retry,
// so a retry can't log it twice; `saving` stops a double tap; `dup` = a same-grams meal already logged, waiting for
// "Add it again" (dupOk = that meal's id once they said it's a separate one).
let draftId = null, saving = false, dup = null, dupOk = null;

export function initMeals(opts) {
  ({ commit, me, people, entries } = opts);
  healthChanged = opts.healthChanged || (() => {});
  // Stocky hooks (stockyui.js, passed in by app.js): { of(foodId), list(foodId), items(), cost(set), changed() }.
  stock = { of: () => null, list: () => {}, items: () => [], cost: () => null, changed: () => {}, ...opts.stock };
  db = opts.db;
  foodsCol = collection(db, "foods");
  setsCol = collection(db, "mealSets");
  mealsCol = collection(db, "meals");
  burnsCol = collection(db, "burns");
  prefsCol = collection(db, "prefs");
  initMealEdit({ db, mealsCol, foods: () => foods, meals: () => meals });
  onEditChange(() => renderDay(true));
  guide = initPregnancy({
    state: () => ({ mode: modeNow(), pid: guidePerson(), people: people(), date, dues, swaps, meals, hasFoods: foods.length > 0, ready: prefsReady && mealsReady }),
    chooseDate: setDate, openPlate: openGuidePlate, unlogDish: deleteMeal,
    groceryState: stock.groceryState, addGroceries: stock.addGroceries,
    saveDue: (pid, due) => commit(() => setDoc(doc(prefsCol, pid), { person: pid, pregnancyDue: due, updated: Date.now() }, { merge: true }), due ? "Due date saved. The menu follows your week." : "Stopped following. Your meals are still here."),
    saveSwap: (pid, day, picks) => commit(() => setDoc(doc(prefsCol, pid), { person: pid, pregnancySwaps: { ...swaps[pid], [day]: picks }, updated: Date.now() }, { merge: true })),
    logDish: logGuideDish,
  });
  initLibrary({ commit, foodsCol, setsCol, stock, data: () => ({ foods, sets }), removed: (_, id) => { if (picked === id) pick(null); } });
  initMealPaste({ db, foodsCol, setsCol, mealsCol, people, who, data: () => ({ foods, sets, meals, ready: mealsReady && foodsReady && setsReady }), showDay });
  wire();
}
export function startMeals() {
  unsubs.push(onSnapshot(prefsCol, (s) => {
    dues = Object.fromEntries(s.docs.map((d) => [d.id, d.data().pregnancyDue || ""]));
    swaps = Object.fromEntries(s.docs.map((d) => [d.id, d.data().pregnancySwaps || {}]));
    since = Object.fromEntries(s.docs.map((d) => [d.id, d.data().baselineSince || null]));
    prefsReady = true; failed.prefs = false; guide.draw(); refreshCalories(); healthChanged();
  }));
  unsubs.push(onSnapshot(foodsCol, (s) => { foods = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byName); foodsReady = true; refreshMeals(); stock.changed(); }));
  unsubs.push(onSnapshot(setsCol, (s) => { sets = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byName); setsReady = true; refreshMeals(); stock.changed(); }));
  // A year and a bit: enough for the year strip and to learn usual portions.
  unsubs.push(onSnapshot(query(mealsCol, where("date", ">=", addDays(today(), -380))), (s) => { meals = s.docs.map((d) => ({ id: d.id, ...d.data() })); mealsReady = true; failed.meals = false; if (checkEdit()) redrawEditor = true; renderPicker(); renderDay(); guide.draw(); refreshCalories(); pasteLink(); stock.changed(); healthChanged(); }, () => { failed.meals = true; renderDay(); healthChanged(); }));
  unsubs.push(onSnapshot(query(burnsCol, where("date", ">=", addDays(today(), -380))), (s) => { burns = Object.fromEntries(s.docs.map((d) => [d.id, d.data()])); burnsReady = true; failed.burns = false; refreshCalories(); healthChanged(); }, () => { failed.burns = true; healthChanged(); }));
}
// Foods, sets and meals for Stocky (it reads them, never writes meals).
export const mealData = () => ({ foods, sets, meals });
// For Today (decision 02, through app.js): which meals one person has logged today, in day order. null until loaded.
export const mealsToday = (pid) => (mealsReady ? [...new Set(meals.filter((m) => m.person === pid && m.date === today()).map((m) => m.slot))] : null);
export function stopMeals() { unsubs.forEach((u) => u()); unsubs = []; prefsReady = mealsReady = burnsReady = foodsReady = setsReady = false; dues = {}; swaps = {}; since = {}; failed = {}; meals = []; burns = {}; resetPlate(); closeSheet(); resetEdit(); resetLibrary(); resetMealPaste(); openRows.clear(); flash = null; saving = false; date = today(); followToday = true; }

// ---------- for Baseline (features/grow/baselinedata.js, through app.js): read only, plus the watch-total writer ----------
// Meals stays the only writer of meals and burns. `since(pid)`: undefined while prefs load, null when never started.
// `pregnancy(pid, from, to)`: "loading" until prefs and meals are in, "yes" while the menu's guard applies, else "no".
export function healthSource() {
  return {
    meals, burns: Object.values(burns),
    ready: { meals: mealsReady, burns: burnsReady, prefs: prefsReady },
    failed: { ...failed },
    since: (pid) => (prefsReady ? since[pid] ?? null : undefined),
    pregnancy: (pid, from, to) => (!prefsReady || !mealsReady ? "loading"
      : dues[pid] || meals.some((m) => m.person === pid && m.pregnancyDish && m.date >= from && m.date <= to) ? "yes" : "no"),
  };
}
// The day's watch total as one more write in someone else's batch (the check-in saves it with its own fields):
// kcal = a number already checked by readBurn (the card's own rule) to save, or null to remove it.
export function putBurn(batch, pid, day, kcal) {
  const ref = doc(burnsCol, `${pid}_${day}`);
  if (kcal == null) { batch.delete(ref); return; }
  batch.set(ref, { person: pid, date: day, kcal: Math.round(kcal), at: Date.now() });
}
// Opens the Add meal sheet on someone's own day, coming back to `back` once a meal is logged. A plate already being put
// together for another person or day is kept: the sheet just opens, and says so.
// `pre` = { slot, set }: Quick Add's breakfast repeat, a starting plate the person checks before Add (only on an empty
// plate: a plate already started, even for the same day, is never replaced).
export function openMealsFor(pid, day, back, pre = null) {
  const busy = (rows.length || guidePlate || saving) && (who() !== pid || date !== day || pre);
  if (!busy) {
    if (who() !== pid) chooseMealPerson(pid);
    setDate(day);
    if (pre && SLOTS[pre.slot]) { slot = pre.slot; renderCard(); if (sets.some((x) => x.id === pre.set)) pick(pre.set); }
  }
  if (back) handOff(back);
  location.hash = "#meals";
  setTimeout(() => {
    if (viewNow() !== "meals") return; // they went somewhere else meanwhile
    openSheet();
    if (busy) toast("Finish or clear the plate you started first.", { kind: "error" });
  }, 120);
  return !busy;
}
const byName = (a, b) => String(a.name).localeCompare(String(b.name));

export function refreshMeals() {
  if (!$("mealCard") || !people().length) return;
  // Drop plate rows whose food was deleted.
  rows = rows.filter((r) => foods.some((f) => f.id === r.food)).map((r) => ({ ...r, per100: foods.find((f) => f.id === r.food) }));
  paintTabs();
  // Grams being typed keep their box: only the numbers around it change.
  if ($("mealPlate")?.contains(document.activeElement)) { renderPicker(); updateTotals(); } else renderCard();
  renderDay();
  renderLibrary();
  guide.draw();
  refreshCalories();
  pasteLink();
}

// ---------- the tabs ----------
// Which part of Meals the address shows: "log" | "insights" | "menu" (the pregnancy menu, reached from Insights).
const modeOf = (h) => (h === "#meals/insights" ? "insights" : h === "#meals/pregnancy" ? "menu" : "log");
const modeNow = () => modeOf(location.hash);
function paintTabs() {
  const view = viewNow(), mode = modeNow(), nav = $("mealTabs");
  nav.hidden = view !== "meals" && view !== "mealsets";
  const on = view === "mealsets" ? "sets" : mode === "log" ? "log" : "insights";
  nav.querySelectorAll("a").forEach((a) => (a.dataset.mtab === on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  $("mealLog").hidden = mode !== "log";
  $("mealInsights").hidden = mode !== "insights";
}
// #meals/paste (Search): the Daily log with the CSV sheet open. The address goes back to #meals so Back and a reload don't reopen it.
function pasteLink() {
  if (location.hash !== "#meals/paste" || !mealsReady || !people().length || $("app").hidden) return;
  history.replaceState(history.state, "", "#meals");
  setTimeout(() => openMealPaste($("mealPasteGo")), 0); // after this address change is done: it closes any open sheet
}

// Show someone's meals: "For" itself moves, so the whole page (and the header) is theirs.
function chooseMealPerson(id) { if (id !== who()) $(`me-${id}`)?.click(); }
function personChanged() {
  resetPlate(); closeSheet(); burnEdit = null; openRows.clear();
  renderCard(); renderDay(); refreshCalories(); guide.draw();
}

// ---------- the pregnancy menu ----------
// Whose menu shows: the person picked, else whoever is following a pregnancy, so it's there for both of you.
const guidePerson = () => (dues[who()] ? who() : people().find((p) => dues[p.id])?.id ?? who());
// One tap. A dish whose grams were remembered (its guide set) is logged with them; otherwise grams can come later.
async function logGuideDish({ id, pid, dish, date: day, week, day: menuDay }) {
  const set = sets.find((s) => s.pregnancyDish === dish.id);
  const items = set ? logItems(plateOf(set, foods, meals, pid)) : [];
  await commit(() => setDoc(doc(mealsCol, id), { person: pid, date: day, slot: dish.slot, name: dish.name, pregnancyDish: dish.id, menuWeek: week, menuDay, at: Date.now(),
    ...(items.length ? { items, set: set.id } : {}) }));
  toast(`Eaten: ${dish.name}.${items.length ? ` ${total(items).kcal} kcal.` : ""}`, { action: { label: "Undo", run: () => commit(() => deleteDoc(doc(mealsCol, id)), "Not eaten after all.") } });
}
// Type the grams of a logged guide dish, in the Add meal sheet with only its plate.
function openGuidePlate(m) {
  chooseMealPerson(m.person);
  slot = m.slot;
  const set = sets.find((s) => s.pregnancyDish === m.pregnancyDish);
  pick(set?.id || "");
  if (m.items?.length) rows = m.items.map((x) => ({ ...x, per100: foods.find((f) => f.id === x.food) })).filter((r) => r.per100);
  guidePlate = { id: m.id, name: m.name, dish: m.pregnancyDish, remember: true };
  renderCard();
  openSheet();
}
function endGuide() { if (guidePlate) { guidePlate = null; renderCard(); } }
async function saveGuidePlate(items) {
  const draft = guidePlate, batch = writeBatch(db), now = Date.now(), old = sets.find((s) => s.pregnancyDish === draft.dish);
  const setRef = doc(setsCol, old?.id || "guide_" + draft.dish);
  batch.update(doc(mealsCol, draft.id), { items, set: draft.remember ? setRef.id : old?.id || null, updated: now }); // a portion correction is a new revision ("All meals logged" goes stale)
  if (draft.remember) batch.set(setRef, { name: old?.name || draft.name, items: items.map((x) => ({ food: x.food, g: x.g })), slots: old?.slots || [slot],
    pregnancyDish: draft.dish, created: old?.created || now, updated: now }, { merge: true });
  await commit(() => batch.commit(), `${draft.name}: ${total(items).kcal} kcal.${draft.remember ? " Remembered for next time." : ""}`);
  if (guidePlate === draft) { pick(null); closeSheet(); }
}

// ---------- the Add meal sheet ----------
// #mealSheet holds the card. Closing it keeps a plate that was started (the button then says "Continue meal").
function openSheet() {
  const sheet = $("mealSheet");
  if (!sheet.open) sheet.showModal();
  (sheet.querySelector(guidePlate ? ".grams input" : rows.length ? "[data-act=log]:not([disabled])" : "[data-slot][aria-pressed=true]") || $("mealSheetX")).focus({ preventScroll: true });
}
function closeSheet() { if ($("mealSheet").open) $("mealSheet").close(); }
// "Add meal", or the missing meal's own row. A plate already started is never replaced.
function addMeal(want) {
  if (ro()) return;
  if (!rows.length && !saving && !guidePlate) {
    slot = want || (date === today() ? slotAt(new Date().getHours()) : missingMeal(mineOn(date).map((m) => m.slot), { isToday: false }) || "snack");
    cardMsg = "";
    renderCard();
  }
  openSheet();
}
function resetPlate() { findText = ""; guidePlate = null; picked = null; rows = []; naming = false; renaming = false; renameErr = ""; cardMsg = ""; draftId = null; dup = dupOk = null; }
function renderCard() {
  const day = date === today() ? "Today" : parse(date).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  $("mealTitle").textContent = guidePlate ? guidePlate.name : "Add a meal";
  $("mealCard").innerHTML = ro() ? viewOnly(who(), "meals") : `${guidePlate ? "" : `
    <label class="md-when">Day<input type="date" id="sheetDate" value="${esc(date)}" max="${today()}" aria-label="Day, now ${esc(day)}"></label>
    <div class="chips meal-slots" role="group" aria-label="Which meal">${Object.entries(SLOTS).map(([k, v]) => `<button type="button" class="chip" data-slot="${k}" aria-pressed="${k === slot}">${v}</button>`).join("")}</div>`}
    <div id="mealPlate"></div>
    ${guidePlate ? "" : `<div id="mealPicker"></div>`}
    <p class="note" id="mealMsg" role="status">${esc(cardMsg)}</p>
    ${guidePlate ? "" : `<a class="md-lib" href="#mealsets">Foods & sets →</a>`}`;
  renderPicker();
  renderPlate();
}

function renderPicker() {
  const host = $("mealPicker"); if (!host || ro()) return;
  if (!foods.length) {
    host.innerHTML = `<a class="btn primary" href="#mealsets" data-act="go-lib">Add your first food</a>`;
    return;
  }
  if (rows.length || !sets.length) { host.innerHTML = ""; return; }
  const ranked = rankSets(sets, meals, who());
  const ordered = [...ranked.filter((s) => fitsSlot(s, slot)), ...ranked.filter((s) => !fitsSlot(s, slot))];
  const q = findText.trim();
  const matches = q ? findByName(ordered, q).hits : ordered;
  const available = new Set(foods.map((f) => f.id));
  const setButton = (s) => {
    const n = (s.items || []).filter((it) => available.has(it.food)).length;
    return `<button type="button" data-set="${esc(s.id)}"${n ? "" : " disabled"}>
      <span class="meal-symbol">${ico("bowl", { label: "Meal set" })}</span><span>${esc(s.name)}</span>
      <small>${n} ${n === 1 ? "item" : "items"}</small><span aria-hidden="true">›</span></button>`;
  };
  const limit = q ? FIND_SHOWN : 2;
  const open = host.querySelector("details")?.open;
  host.innerHTML = matches.slice(0, limit).map(setButton).join("") +
    (matches.length > limit ? `<details${open ? " open" : ""}><summary>More sets (${matches.length - limit})</summary>
      ${matches.slice(limit).map(setButton).join("")}</details>` : "");
}

function renderPlate() {
  const host = $("mealPlate"); if (!host) return;
  if (!foods.length && !rows.length && !guidePlate) { host.innerHTML = ""; return; }
  const left = foods.filter((f) => !rows.some((r) => r.food === f.id));
  const t = total(rows.map((r) => portion(r.per100, r.g || 0)));
  host.innerHTML = `${guidePlate ? `<p class="note">Put what was on the plate. Skip anything you don't weigh.</p>` : setHead()}<div class="plate">
    ${rows.map((r, i) => `<div class="prow">
      <div class="pname">${esc(r.name)}<small id="pg-${i}">${rowNote(r)}</small>${pieceOffer(r, i)}</div>
      ${gramsBox(r, i)}
      <b class="pk" id="pk-${i}">${portion(r.per100, r.g || 0).kcal}</b>
      <button type="button" class="mini" data-act="drop" data-i="${i}" aria-label="Take ${esc(r.name)} off the plate">✕</button>
    </div>`).join("")}
    ${stockHtml()}
    <div class="mfind"><label class="meal-search">${ico("search")}<input type="search" id="mealFind" value="${esc(findText)}" placeholder="${rows.length ? "Add another food" : guidePlate || !sets.length ? "Search foods" : "Search foods & sets"}" aria-label="Search foods to add" autocomplete="off" enterkeyhint="done"></label>
      <div id="mealFindList" class="mfindlist" role="group" aria-label="Foods">${findHtml(left)}</div></div>
    ${rows.length || guidePlate ? `
    <div class="mtot" id="mealTot">${totHtml(t)}</div>
    <p class="note mcost" id="mealCost">${plateCost()}</p>
    ${naming ? `<div class="addrow1"><input type="text" id="setName" maxlength="60" placeholder="Name, like Nasi + patin + sayur" aria-label="Set name"><button type="button" data-act="save-set" class="primary">Save set</button><button type="button" data-act="name-no">Cancel</button></div>` : ""}
    ${guidePlate ? `<label class="sk-check"><input type="checkbox" id="guideKeep"${guidePlate.remember ? " checked" : ""}> Remember these grams, so next time is one tap</label>` : ""}
    ${dup ? `<div class="mdup" role="alert"><p>${esc(dup.name)} is already in ${esc(SLOTS[dup.slot].toLowerCase())} with the same grams. Was this another one?</p>
      <div class="btns"><button type="button" data-act="dup-yes">Yes, add it again</button><button type="button" data-act="dup-no">No, keep just the one</button></div></div>` : ""}
    <div class="actions">
      <button type="button" class="primary" data-act="log"${rows.length && !saving ? "" : " disabled"}>${saving ? "Saving…" : guidePlate ? "Save grams" : "Add to " + SLOTS[slot].toLowerCase()}</button>
      ${rows.length && changed() && !naming && !guidePlate ? `<button type="button" data-act="name">Save as a set</button>` : ""}
      <button type="button" data-act="clear">${guidePlate ? "Cancel" : "Clear"}</button>
    </div>` : ""}</div>`;
}
// The picked set's name above its plate, with Rename in place (while the plate is still that set).
function setHead() {
  const s = sets.find((x) => x.id === picked);
  if (!s || changed()) return "";
  if (renaming) return `<div class="addrow1 mrename"><input type="text" id="setRename" maxlength="60" value="${esc(renameText)}" aria-label="New name for ${esc(s.name)}" enterkeyhint="done">
    <button type="button" data-act="rename-save" class="primary"${renaming === "saving" ? " disabled" : ""}>${renaming === "saving" ? "Saving…" : "Save name"}</button><button type="button" data-act="rename-no">Cancel</button></div>${renameErr ? `<p class="note mrename-err" role="alert">${esc(renameErr)}</p>` : ""}`;
  return `<div class="msethead"><span class="meal-symbol">${ico("bowl", { label: "Meal set" })}</span><b>${esc(s.name)}</b>
    <button type="button" class="mini" data-act="rename" aria-label="Rename ${esc(s.name)}">✎ Rename</button></div>`;
}
async function renameSet() {
  const s = sets.find((x) => x.id === picked), el = $("setRename");
  if (!s || !el || renaming === "saving") return;
  const out = readSetName(el.value, sets, s.id);
  if (out.error) { renameErr = out.error; renderPlate(); $("setRename")?.focus(); return; }
  renameErr = "";
  if (out.name === s.name) { renaming = false; renderPlate(); return; }
  renameText = out.name; renaming = "saving"; renderPlate();
  try { await commit(() => setDoc(doc(setsCol, s.id), { name: out.name, updated: Date.now() }, { merge: true }), `Renamed to "${out.name}". Meals already logged keep their old name.`); }
  catch (_) { if (renaming !== "saving") return; renameErr = "The name didn't save. It's still here: try again."; renaming = true; renderPlate(); $("setRename")?.focus(); return; }
  if (renaming !== "saving") return; // the plate moved on meanwhile
  s.name = out.name; renaming = false;
  renderPicker(); renderPlate();
  $("mealPlate").querySelector("[data-act=rename]")?.focus({ preventScroll: true });
}

// Freeze the base when the food is picked so changing grams never redefines 1×.
function withPortion(row, set) {
  const saved = set?.items?.find((it) => it.food === row.food)?.g;
  let base = saved;
  if (!base) {
    const weights = new Set(sets.flatMap((s) => (s.items || []).filter((it) => it.food === row.food && it.g > 0).map((it) => it.g)));
    if (weights.size === 1) base = [...weights][0];
    else if (!weights.size && row.n) {
      // Later logs can be multiples. Keep the first measured serving as the reference.
      const first = meals.filter((m) => m.person === who() && m.items?.some((it) => it.food === row.food && it.g > 0))
        .sort((a, b) => (a.at || 0) - (b.at || 0))[0];
      base = first?.items.find((it) => it.food === row.food)?.g;
    }
  }
  const portion = namedPortion(row.per100, base);
  if (portion) {
    row.multiplier = portion;
    row.g = saved || portion.start || portion.g;
  }
  return row;
}
const rowUnit = (r) => pieceOf(foods.find((f) => f.id === r.food) || r.per100) || r.multiplier;
const rowPiece = (r) => r.grams ? null : rowUnit(r);
function rowNote(r) {
  const p = rowPiece(r), pf = rowUnit(r);
  const swap = pf ? `${p ? " · " : ""}<button type="button" class="linkbtn" data-act="unit" data-i="${rows.indexOf(r)}">${p ? "Use grams" : pf.measured ? "Use ×" : `Count in ${esc(pf.many)}`}</button>` : "";
  return (p ? `${r.g} g` : "") + swap;
}
function unitName(r, p) {
  return (countOf(r.g, p) === 1 ? p.one : p.many).split(" ").at(-1);
}
function gramsBox(r, i) {
  const p = rowPiece(r), unit = !p ? "g" : p.measured ? "×" : unitName(r, p);
  return p
    ? `<div class="grams"><button type="button" class="mini" data-step="-1" data-i="${i}" aria-label="One ${esc(p.one)} less">−</button><input type="number" inputmode="decimal" min="0" max="${Math.floor(3000 / p.g)}" step="0.5" value="${countOf(r.g, p)}" data-i="${i}" data-pc="1" aria-label="${esc(r.name)}, ${esc(p.many)}"><span id="pu-${i}">${esc(unit)}</span><button type="button" class="mini" data-step="1" data-i="${i}" aria-label="One ${esc(p.one)} more">+</button></div>`
    : `<div class="grams"><button type="button" class="mini" data-step="-10" data-i="${i}" aria-label="10 g less">−</button><input type="number" inputmode="numeric" min="0" max="3000" value="${r.g}" data-i="${i}" aria-label="${esc(r.name)}, grams"><span>g</span><button type="button" class="mini" data-step="10" data-i="${i}" aria-label="10 g more">+</button></div>`;
}
// A food without a piece that was logged as a count ("… (3 small bars)") offers to count in pieces from now on.
function pieceOffer(r, i) {
  if (r.multiplier) return "";
  const f = foods.find((x) => x.id === r.food);
  const g = f && guessPiece(f, meals);
  return g ? `<span class="pc-offer">Count it in ${esc(g.many)}? 1 ${esc(g.one)} = ${g.g} g <button type="button" class="mini" data-act="use-piece" data-i="${i}">Use ${esc(g.many.split(" ").at(-1))}</button></span>` : "";
}
async function usePiece(i) {
  const r = rows[i], f = foods.find((x) => x.id === r?.food), p = f && guessPiece(f, meals);
  if (!p) return;
  try { await commit(() => setDoc(doc(foodsCol, f.id), { piece: p, updated: Date.now() }, { merge: true }), `${f.name} now counts in ${p.many}. Change it in Foods & sets.`); }
  catch (_) { return; }
  r.per100 = { ...r.per100, piece: p }; r.grams = false; renderPlate();
}

// The food search's results: nothing typed = three shortcuts on an empty plate; else name matches, then "Did you mean",
// then a way to make the food. Each result is a button that adds the food to the plate.
const FIND_SHOWN = 6;
function findHtml(left) {
  const q = findText.trim(), btn = (f) => `<button type="button" class="chip" data-addfood="${esc(f.id)}">
    <span class="meal-symbol">${ico("plate", { label: "Single food" })}</span><span>${esc(f.name)}</span>${ico("plus")}</button>`;
  if (!q) {
    if (rows.length) return "";
    const solo = soloFoods(meals, who(), slot, left, sets);
    const frequent = rankFoods(left, meals, who()).filter((f) => !solo.some((x) => x.id === f.id));
    return [...solo, ...frequent].slice(0, 3).map(btn).join("");
  }
  const { hits, close } = findByName(left, q);
  if (hits.length) return hits.slice(0, FIND_SHOWN).map(btn).join("") + (hits.length > FIND_SHOWN ? `<span class="note">Keep typing to see the other ${hits.length - FIND_SHOWN}</span>` : "");
  if (!rows.length && !guidePlate && findByName(sets, q).hits.length) return "";
  const onPlate = rows.some((r) => findByName([{ name: r.name }], q).hits.length);
  return `${close.length ? `<span class="note">Did you mean</span>${close.map(btn).join("")}` : `<span class="note">${onPlate ? "That's already on the plate." : `No food called “${esc(q)}” yet.`}</span>`}
    ${onPlate ? "" : `<button type="button" class="mini" data-act="new-food">+ Make “${esc(q)}”</button>`}`;
}
function paintFind() {
  const el = $("mealFindList"); if (el) el.innerHTML = findHtml(foods.filter((f) => !rows.some((r) => r.food === f.id)));
}
function addFood(id) {
  const f = foods.find((x) => x.id === id); if (!f || rows.some((r) => r.food === id)) return;
  if (picked === null) picked = "";
  rows.push(withPortion(rowFor(f, meals, who()))); findText = "";
  renderPicker(); renderPlate();
  $("mealPlate").querySelector("[data-act=log]")?.focus({ preventScroll: true });
}
// A food that isn't in the library yet: make it in Foods & sets with the typed name, with the way back here.
// Closing the sheet keeps the plate ("Continue meal").
function newFood(name) {
  closeSheet(); handOff();
  const open = () => editLibrary("food", null, name);
  if (location.hash === "#mealsets") { open(); return; }
  addEventListener("hashchange", () => setTimeout(open), { once: true });
  location.hash = "#mealsets";
}
// Foods on the plate that Stocky says are low or out at home.
function stockHtml() {
  const low = rows.map((r) => ({ food: r.food, s: stock.of(r.food) })).filter(({ s }) => s && ["low", "out"].includes(s.status));
  if (!low.length) return "";
  const line = (s) => (s.status === "out" ? `Probably out of <b>${esc(s.name)}</b>` : `Low on <b>${esc(s.name)}</b>${s.daysLeft != null ? `, about ${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} left` : ""}`);
  return `<div class="mstock">${low.map(({ food, s }) => `<p><span>${ico("cart")} ${line(s)}</span>
    ${s.listed ? `<span class="note">On the list</span>` : `<button type="button" class="mini" data-act="stock-list" data-food="${esc(food)}">Add to list</button>`}</p>`).join("")}</div>`;
}
const totHtml = (t) => `<div><b>${t.kcal}</b><small>kcal</small></div><div><b>${num(t.carb)}</b><small>carbs g</small></div><div><b>${num(t.protein)}</b><small>protein g</small></div><div><b>${num(t.fat)}</b><small>fat g</small></div>`;
// What the picked set costs a plate (from the Price book), while the plate is still that set.
function plateCost() {
  const s = sets.find((x) => x.id === picked);
  return s && !changed() ? costLine(s) : "";
}
// Prices in Stocky changed: update the costs shown, but never redraw a set form someone is filling in.
export function refreshMealCost() {
  const el = $("mealCost"); if (el) el.innerHTML = plateCost();
  renderLibrary();
}
// True when the foods on the plate aren't the picked set's.
function changed() {
  const s = sets.find((x) => x.id === picked);
  if (!s) return true;
  const a = (s.items || []).map((x) => x.food).filter((id) => foods.some((f) => f.id === id)).sort().join(), b = rows.map((r) => r.food).sort().join();
  return a !== b;
}
function updateTotals() {
  rows.forEach((r, i) => {
    const el = $("pk-" + i); if (el) el.textContent = portion(r.per100, r.g || 0).kcal;
    const unit = $("pu-" + i), p = rowPiece(r);
    if (unit && p && !p.measured) unit.textContent = unitName(r, p);
    const note = $("pg-" + i); if (note && rowPiece(r)) note.innerHTML = rowNote(r); // the grams a count makes
  });
  const el = $("mealTot"); if (el) el.innerHTML = totHtml(total(rows.map((r) => portion(r.per100, r.g || 0))));
}

function pick(id) {
  endGuide();
  picked = id; naming = false; renaming = false; renameErr = ""; cardMsg = ""; draftId = null; dup = dupOk = null; findText = "";
  const s = sets.find((x) => x.id === id);
  rows = s ? plateOf(s, foods, meals, who()).map((r) => withPortion(r, s)) : [];
  renderPicker(); renderPlate(); setMsg("");
}
function setMsg(t) { cardMsg = t; const el = $("mealMsg"); if (el) el.textContent = t; }

async function logMeal() {
  if (ro() || saving) return;
  const items = logItems(rows);
  if (!items.length) { setMsg("Put the grams in for at least one food."); return; }
  if (rows.some((r) => !(r.g >= 0 && r.g <= 3000))) { setMsg("Grams go from 0 to 3000."); return; }
  if (guidePlate) { await saveGuidePlate(items); return; }
  const s = sets.find((x) => x.id === picked) && !changed() ? sets.find((x) => x.id === picked) : null;
  const name = (s ? s.name : items.map((x) => x.name).join(" + ")).slice(0, 80);
  const body = { person: who(), date, slot, name, items, at: Date.now() };
  if (s) body.set = s.id;
  const kcal = total(items).kcal, where = SLOTS[slot].toLowerCase(), day = date === today() ? "" : ` on ${parse(date).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  // Saved: the sheet closes on the day it was added to, with the new row lit up. The toast (commit) says what was added.
  const done = (id) => { resetPlate(); renderCard(); closeSheet(); showDay(body.date, [id]); };
  // An earlier try whose answer was lost may have saved it already: that's a success, never a second meal.
  if (draftId && meals.some((m) => m.id === draftId)) { toast(`Added to ${where}${day}: ${kcal} kcal.`); done(draftId); return; }
  const twin = sameMealAs(meals, body, draftId);
  if (twin && dupOk !== twin.id) { dup = twin; renderPlate(); $("mealCard").querySelector("[data-act=dup-no]")?.focus(); return; }
  dup = null;
  draftId ||= doc(mealsCol).id;
  const ref = doc(mealsCol, draftId), kept = { picked, rows, slot, date, who: who(), naming: false };
  saving = true; renderPlate(); paintAdd();
  let settled = false, late = false;
  const p = (async () => setDoc(ref, body))(); // a write refused at once is a failed save too, never a stuck "Saving…"
  p.then(() => { settled = true; }, (e) => { settled = true; if (late) lateRefusal(e, kept); });
  try { await commit(() => p, `Added to ${where}${day}: ${kcal} kcal.`); }
  catch (_) { saving = false; if (who() !== kept.who) return; renderPlate(); paintAdd(); setMsg("That didn't save. Your plate is still here: try again."); return; } // same id on Retry
  saving = false;
  late = !settled; // still on its way (offline or slow): shown from this phone, sent when it can be
  if (who() !== kept.who || draftId !== ref.id) { paintAdd(); return; } // signed out, or "For" moved on, while it was saving
  done(ref.id);
}
// A queued meal refused later (rules, sign-out): put the plate back if nothing else was started, and say so.
function lateRefusal(e, kept) {
  console.error("Meal refused later", e);
  if (!rows.length && !guidePlate && who() === kept.who) { ({ picked, rows, slot } = kept); if (date !== kept.date) setDate(kept.date); renderCard(); paintAdd(); }
  setMsg("A meal you added didn't save after all. It's back on the plate: try again.");
  toast("A meal didn't save after all. It's back on the plate in Meals.", { kind: "error", action: { label: "Open it", run: () => { location.hash = "#meals"; setTimeout(openSheet, 120); } } });
}

async function saveSetFromPlate() {
  const name = $("setName").value.trim();
  if (!name) { setMsg("Give the set a name."); return; }
  if (sets.some((s) => s.name.toLowerCase() === name.toLowerCase())) { setMsg("There's already a set with that name."); return; }
  const ref = doc(setsCol);
  naming = false;
  await commit(() => setDoc(ref, { name, items: rows.map((r) => ({ food: r.food, g: Math.round(r.g) || 100 })), slots: [slot], created: Date.now(), updated: Date.now() }), `Saved "${name}" as a meal set.`); // offered at this meal; change it on the sets page
  picked = ref.id;
  renderPicker(); renderPlate();
  setMsg(`Saved "${name}". Next time it's one tap.`);
}

// ---------- the day ----------
let redrawEditor = true;
const mineOn = (d) => meals.filter((m) => m.person === who() && m.date === d);
const SLOT_ICON = { breakfast: "sun", lunch: "bowl", dinner: "moon", snack: "plate" };
const clock = (d) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
function renderDay(shape = false) {
  const host = $("mealDay"); if (!host || !who()) return;
  if (shape) redrawEditor = true;
  const old = host.querySelector("[data-medit]"), active = host.contains(document.activeElement) ? document.activeElement : null;
  const focus = old?.contains(active) ? active : null, key = !focus && active?.dataset.k; // a live update never drops the keyboard's place
  old?.remove();
  const mine = mealOrder(mineOn(date)), edit = editingId("day");
  renderSum(mine);
  if (!mealsReady) { host.innerHTML = `<div class="md-loghead"><h2>Meal log</h2></div><p class="note" role="status">${failed.meals ? "Your meals couldn't be read. Check the connection and open Meals again." : "Loading meals…"}</p>`; return; }
  const glow = flash && Date.now() - flash.at < FLASH_MS ? flash : null;
  const miss = ro() ? null : missingMeal(mine.map((m) => m.slot), { isToday: date === today(), hour: new Date().getHours() });
  host.innerHTML = `<div class="md-loghead"><h2>Meal log</h2><small>${mine.length ? `${mine.length} meal${mine.length === 1 ? "" : "s"}` : ""}</small></div>
    ${mine.length ? "" : `<p class="note">Nothing logged ${date === today() ? "yet today" : "for this day"}.</p>`}
    <ul class="md-list">${mine.map((m) => (edit === m.id ? `<li class="md-editing"><div data-medit-slot="${esc(m.id)}"></div></li>` : rowHtml(m, glow))).join("")}
    ${edit && !meals.some((m) => m.id === edit) ? `<li class="md-editing"><div data-medit-slot="${esc(edit)}"></div></li>` : ""}
    ${miss ? `<li class="md-row"><button type="button" class="md-head" data-add="${miss}" data-k="add"><i class="md-ico is-${miss}">${ico(SLOT_ICON[miss])}</i><span><b>${SLOTS[miss]}</b><small>Add a meal</small></span><i class="md-plus">${ico("plus")}</i></button></li>` : ""}</ul>`;
  placeEditor(host, old, focus);
  if (key) host.querySelector(`[data-k="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
// One logged meal: its slot, name, time and calories; opened in place for the portions, Edit and Delete.
function rowHtml(m, glow) {
  const open = openRows.has(m.id), at = mealTime(m, iso), grams = !!m.items?.length, id = esc(m.id), own = canEdit(m.person);
  const t = total(m.items || []), lit = glow?.ids.includes(m.id);
  return `<li class="md-row${open ? " is-open" : ""}${lit ? " lflash" : ""}"${lit ? ` style="animation-delay:-${Date.now() - glow.at}ms"` : ""} data-mrow="${id}">
    <button type="button" class="md-head" data-open="${id}" data-k="o${id}" aria-expanded="${open}" aria-controls="md-${id}">
      <i class="md-ico is-${esc(m.slot)}">${ico(SLOT_ICON[m.slot] || "plate")}</i>
      <span><b>${esc(SLOTS[m.slot] || "Meal")}</b><small>${esc(m.name)}${at ? ` · ${esc(clock(at))}` : ""}</small></span>
      <strong>${grams ? `${t.kcal.toLocaleString()} kcal` : "No grams"}</strong><i class="md-chev" aria-hidden="true">›</i></button>
    <div class="md-more" id="md-${id}"${open ? "" : " hidden"}>
      ${grams ? `<ul>${m.items.map((x) => `<li><span>${esc(x.name)}</span><span>${esc(x.g)} g</span><span>${esc(x.kcal)} kcal</span></li>`).join("")}</ul>
      <p class="note">Protein ${num(t.protein)} g · carbs ${num(t.carb)} g · fat ${num(t.fat)} g</p>` : `<p class="note">Eaten, without grams, so it isn't in the totals.</p>`}
      ${own ? `<div class="btns">${m.pregnancyDish && !grams && foods.length ? `<button type="button" data-portions="${id}" data-k="p${id}">Add grams</button>` : ""}
        ${canEditMeal(m) ? `<button type="button" data-me-open="${id}" data-host="day" data-k="e${id}">Edit</button>` : ""}
        <button type="button" data-ask-meal="${id}" data-k="d${id}">Delete</button></div>` : ""}
    </div></li>`;
}
// The meal being changed keeps its own element through redraws (live updates never wipe what's typed); it's drawn
// fresh only when the editor itself changed shape (opened, a slot picked, a food taken off, a conflict).
function placeEditor(host, old, focus) {
  const slotEl = host.querySelector("[data-medit-slot]"); if (!slotEl) return;
  if (old && old.dataset.medit === slotEl.dataset.meditSlot && !redrawEditor) { slotEl.replaceWith(old); focus?.focus({ preventScroll: true }); }
  else slotEl.outerHTML = editHtml();
  redrawEditor = false;
}

// The day's name, the lavender summary and the two buttons. The page's own elements (index.html) stay put and only their
// words change, so a live update never takes the focus off an arrow or a button.
function renderSum(mine) {
  const { t, n, left } = daySummary(mine), isToday = date === today(), say = (v) => (t ? `${num(v)} g` : "–");
  const day = parse(date).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  $("mealDayName").textContent = isToday ? `Today · ${day}` : day;
  const pick = $("mealDate"); pick.max = today(); if (document.activeElement !== pick || pick.value !== date) pick.value = date;
  $("mealNext").disabled = isToday;
  $("sumLabel").textContent = isToday ? "Calories so far" : "Calories";
  $("sumKcal").textContent = t ? t.kcal.toLocaleString() : "–";
  $("sumP").textContent = say(t?.protein); $("sumC").textContent = say(t?.carb); $("sumF").textContent = say(t?.fat);
  $("sumLeft").textContent = left ? `${left} of ${n} meals ${left === 1 ? "has" : "have"} no grams, so ${left === 1 ? "it isn't" : "they aren't"} counted here.` : "";
  $("mealRo").innerHTML = ro() ? viewOnly(who(), "meals") : "";
  $("mealGo").hidden = ro();
  paintAdd();
}
function paintAdd() { $("mealAddText").textContent = rows.length && !guidePlate ? (saving ? "Saving…" : "Continue meal") : "Add meal"; }

async function deleteMeal(m) {
  const day = esc(parse(m.date).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" }));
  const ok = await confirmDelete({ title: `Delete ${m.name} from ${SLOTS[m.slot]?.toLowerCase() || "this meal"}?`, yes: "Delete meal",
    body: m.pregnancyDish && !m.items?.length ? `<p>It's marked as not eaten on ${day}.</p>` : `<p>${total(m.items || []).kcal} kcal${(m.items || []).length ? ` (${esc(m.items.map((x) => x.name).join(", "))})` : ""} comes off ${day}.</p>` });
  if (ok) await commit(() => deleteDoc(doc(mealsCol, m.id)));
}

// ---------- events ----------
function wire() {
  const card = $("mealCard");
  card.addEventListener("click", (ev) => {
    if (ev.target.closest("[data-act=go-lib]")) { editLibrary("food"); return; }
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.slot) { slot = b.dataset.slot; card.querySelectorAll("[data-slot]").forEach((x) => x.setAttribute("aria-pressed", x === b)); renderPicker(); renderPlate(); return; }
    if (b.dataset.set && !rows.length && !guidePlate) { pick(b.dataset.set); return; }
    if (b.dataset.addfood) { addFood(b.dataset.addfood); return; }
    if (b.dataset.act === "new-food") { newFood(findText.trim()); return; }
    if (b.dataset.step) {
      const r = rows[+b.dataset.i], p = rowPiece(r), inp = card.querySelector(`input[data-i="${b.dataset.i}"]`);
      if (p) { const n = Math.max(0, Math.round((countOf(r.g, p) + Number(b.dataset.step)) * 10) / 10); r.g = gramsOf(n, p); if (inp) inp.value = n; }
      else { r.g = Math.max(0, Math.round((Number(r.g) || 0) + Number(b.dataset.step))); if (inp) inp.value = r.g; }
      updateTotals(); return;
    }
    if (b.dataset.act === "unit") { const r = rows[+b.dataset.i]; r.grams = !r.grams; renderPlate(); card.querySelector(`input[data-i="${b.dataset.i}"]`)?.focus(); return; }
    if (b.dataset.act === "use-piece") { usePiece(+b.dataset.i); return; }
    const act = b.dataset.act;
    if (act === "drop") { rows.splice(+b.dataset.i, 1); if (!rows.length && !guidePlate) pick(null); else renderPlate(); }
    if (act === "clear") { const guided = !!guidePlate; pick(null); if (guided) closeSheet(); }
    if (act === "dup-yes") { dupOk = dup?.id; dup = null; logMeal(); }
    if (act === "dup-no") { pick(null); setMsg("Kept the one already logged. Nothing new was added."); }
    if (act === "log") logMeal();
    if (act === "name") { naming = true; renderPlate(); $("setName")?.focus(); }
    if (act === "name-no") { naming = false; renderPlate(); }
    if (act === "save-set") saveSetFromPlate();
    if (act === "rename") { renaming = true; renameText = sets.find((x) => x.id === picked)?.name || ""; renameErr = ""; renderPlate(); const i = $("setRename"); if (i) { i.focus(); i.select(); } }
    if (act === "rename-no") { renaming = false; renameErr = ""; renderPlate(); $("mealPlate").querySelector("[data-act=rename]")?.focus({ preventScroll: true }); }
    if (act === "rename-save") renameSet();
    if (act === "stock-list") { b.replaceWith(Object.assign(document.createElement("span"), { className: "note", textContent: "On the list" })); stock.list(b.dataset.food); }
  });
  card.addEventListener("input", (ev) => {
    if (ev.target.id === "mealFind") { findText = ev.target.value; paintFind(); renderPicker(); return; }
    if (ev.target.id === "setRename") { renameText = ev.target.value; if (renameErr) { renameErr = ""; card.querySelector(".mrename-err")?.remove(); } return; }
    if (guidePlate) guidePlate.touched = true; // tapping outside keeps it open
    if (dup || dupOk) { dup = dupOk = null; const d = card.querySelector(".mdup"); if (d) d.remove(); } // changed grams: ask again next time
    const i = ev.target.dataset.i;
    if (i !== undefined && ev.target.type === "number") {
      const r = rows[+i], p = ev.target.dataset.pc && rowPiece(r);
      r.g = p ? gramsOf(ev.target.value, p) : Number(ev.target.value) || 0; updateTotals();
    }
  });
  card.addEventListener("change", (ev) => {
    if (ev.target.id === "guideKeep" && guidePlate) guidePlate.remember = ev.target.checked;
    if (ev.target.id === "sheetDate") { setDate(ev.target.value); ev.target.value = date; }
  });
  card.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && ev.target.id === "setName") { ev.preventDefault(); saveSetFromPlate(); }
    if (ev.key === "Enter" && ev.target.id === "setRename") { ev.preventDefault(); renameSet(); }
    if (ev.key === "Escape" && ev.target.id === "setRename") { ev.preventDefault(); ev.stopPropagation(); renaming = false; renameErr = ""; renderPlate(); $("mealPlate").querySelector("[data-act=rename]")?.focus({ preventScroll: true }); }
    // Enter in the food search adds the first match (never a "Did you mean" guess).
    if (ev.key === "Enter" && ev.target.id === "mealFind") {
      ev.preventDefault();
      const q = findText.trim(); if (!q) return;
      const hit = findByName(foods.filter((f) => !rows.some((r) => r.food === f.id)), q).hits[0];
      if (hit) addFood(hit.id);
    }
  });
  const sheet = $("mealSheet");
  sheet.addEventListener("click", (ev) => { if (ev.target === sheet && !guidePlate?.touched) closeSheet(); }); // tapping outside never drops typed grams
  sheet.addEventListener("close", () => {
    if (guidePlate) pick(null);
    paintAdd();
    if (document.activeElement === document.body && !$("mealLog").hidden) $("mealAdd").focus({ preventScroll: true }); // the row it opened from was redrawn
  });
  $("sumSpot").innerHTML = spot("meals");
  $("mealSheetX").addEventListener("click", closeSheet);
  const moved = () => { paintTabs(); guide.draw(); refreshCalories(); pasteLink(); };
  addEventListener("viewchange", moved); // fired by showView (activities.js) once the page is on screen
  addEventListener("hashchange", closeSheet);
  // Past midnight on an open app: today's log is the new day, unless another day was picked or a plate is started.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && followToday && date !== today() && !rows.length) setDate(today()); });

  $("mealPrev").addEventListener("click", () => setDate(addDays(date, -1)));
  $("mealNext").addEventListener("click", () => { setDate(addDays(date, 1)); if ($("mealNext").disabled) $("mealPrev").focus(); });
  $("mealDate").addEventListener("change", (ev) => { setDate(ev.target.value); ev.target.value = date; });
  $("mealDate").addEventListener("click", (ev) => { try { ev.target.showPicker(); } catch (_) {} }); // the whole label opens the calendar, not only its icon
  $("mealAdd").addEventListener("click", () => addMeal());
  $("mealPasteGo").addEventListener("click", (ev) => openMealPaste(ev.currentTarget));

  $("mealDay").addEventListener("input", editInput);
  $("mealDay").addEventListener("change", editInput);
  $("mealDay").addEventListener("keydown", editKey);
  $("mealDay").addEventListener("click", async (ev) => {
    if (editClick(ev)) return;
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.add) { addMeal(b.dataset.add); return; }
    if (b.dataset.open) { const id = b.dataset.open; openRows.has(id) ? openRows.delete(id) : openRows.add(id); renderDay(); return; }
    if (b.dataset.portions) {
      const m = meals.find((x) => x.id === b.dataset.portions);
      if (m?.pregnancyDish && canEdit(m.person)) openGuidePlate(m);
      return;
    }
    if (b.dataset.askMeal) { const m = meals.find((x) => x.id === b.dataset.askMeal); if (m && canEdit(m.person)) await deleteMeal(m); }
  });

  // A new person picked with "For": start a fresh plate for them.
  $("me").addEventListener("change", personChanged);
  wireCalories();
}
function setDate(d) {
  if (d !== date && guidePlate) pick(null);
  date = d && d <= today() ? d : today();
  followToday = date === today();
  burnEdit = null;
  const inp = $("sheetDate"); if (inp) inp.value = date;
  renderDay(); refreshCalories(); guide.follow(date);
}
// After a save: the day it went to, with the new rows lit up (they may arrive a moment later).
function showDay(d, ids = []) {
  flash = { ids, at: Date.now() };
  if (d !== date) setDate(d); else renderDay();
  setTimeout(() => $("mealDay").querySelector(".lflash")?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 60);
}

// ---------- calories vs your range ----------
// The range comes from BMI: eat a bit under your burn when over 25, about the same when normal, a bit over when under 18.5.
// Days with nothing logged are skipped, never counted as zero: logging is optional.
function dayInfo(p, d) {
  // A day with guide meals is never scored against non-pregnancy BMI targets.
  if (meals.some((m) => m.person === p.id && m.date === d && m.pregnancyDish)) return null;
  const kg = weightOn(entries(), p.id, d);
  if (kg == null) return null;
  const run = entries().find((e) => e.person === p.id && e.date === d && e.run)?.run;
  const scans = scansFor(p.id), lean = freshLean(scans, d), scan = lean && scans.find((s) => s.date === lean.date);
  const b = burnOf(p, kg, { runKcal: run?.kcal || 0, measured: burns[`${p.id}_${d}`]?.kcal, lean });
  const range = intakeRange(p, kg, b.kcal, { bmi: scan?.body.bmi ?? null });
  if (!range) return null; // no height, age or sex yet: no range is invented (the meal log itself still works)
  const eaten = dayTotal(meals.filter((m) => m.person === p.id && m.date === d)).kcal;
  return { d, kg, burn: b, range, eaten, v: verdict(eaten, range) };
}
// Each person's scans, worked out once per entries list (the year strip asks for 371 days).
let scanMemo = { list: null, by: {} };
function scansFor(pid) {
  const list = entries();
  if (scanMemo.list !== list) scanMemo = { list, by: {} };
  return (scanMemo.by[pid] ||= scansOf(list, pid));
}
// The Calories part of each person's card (the "mealsSlot-<id>" box under their weight). The day shown is the meal card's day.
export function refreshCalories() {
  if (!people().length || viewNow() !== "meals" || modeNow() !== "insights") return; // only drawn while Insights is on screen
  people().forEach((p) => {
    const slot = $("mealsSlot-" + p.id); if (!slot) return;
    const pregnancy = Boolean(dues[p.id]) || meals.some((m) => m.person === p.id && m.date === date && m.pregnancyDish);
    slot.closest(".person")?.toggleAttribute("data-pregnancy-meals", pregnancy || !prefsReady || !mealsReady);
    slot.innerHTML = calHtml(p, pregnancy);
    const el = $("calChart-" + p.id); if (el) drawCal(el, calDays(p));
    const yr = $("calYear-" + p.id); if (yr) yr.scrollLeft = yr.scrollWidth; // start at this week, like GitHub
  });
}
// "14 days" or "Year", kept per phone.
let calView = (() => { try { return localStorage.getItem("journal-calview") === "year" ? "year" : "14"; } catch (_) { return "14"; } })();
const YEAR_WEEKS = 53;
// GitHub-style strip: one column per week (Monday at the top), the last 53 weeks up to today.
function yearHtml(p) {
  const t = today(), first = addDays(t, -((parse(t).getDay() + 6) % 7) - (YEAR_WEEKS - 1) * 7);
  const days = [];
  for (let d = first; d <= t; d = addDays(d, 1)) days.push({ d, x: dayInfo(p, d) });
  // Today isn't over, so it isn't counted in the tiles yet.
  const st = yearStats(days.filter((y) => y.x && y.d !== t).map((y) => y.x));
  const cs = 12, gap = 3, L = 26, T = 16, W = L + YEAR_WEEKS * (cs + gap), H = T + 7 * (cs + gap);
  let svg = "", lastM = -1;
  ["Mon", "", "Wed", "", "Fri", "", ""].forEach((l, i) => { if (l) svg += `<text x="0" y="${T + i * (cs + gap) + 10}">${l}</text>`; });
  days.forEach((y, i) => {
    const col = Math.floor(i / 7), row = i % 7, X = L + col * (cs + gap), Y = T + row * (cs + gap), m = parse(y.d).getMonth();
    if (row === 0 && m !== lastM) { if (col < YEAR_WEEKS - 1) svg += `<text x="${X}" y="11">${esc(parse(y.d).toLocaleDateString(undefined, { month: "short" }))}</text>`; lastM = m; }
    const shade = y.x ? (y.d === t && y.x.v === "under" ? "sofar" : shadeOf(y.x.eaten, y.x.range)) : "none";
    const tip = `${parse(y.d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}: ${y.x?.eaten ? `${y.x.eaten} kcal, range ${y.x.range.lo} to ${y.x.range.hi}` : "not logged"}`;
    svg += `<rect class="ysq ${shade}${y.d === date ? " sel" : ""}" data-day="${y.d}" x="${X}" y="${Y}" width="${cs}" height="${cs}" rx="3"><title>${esc(tip)}</title></rect>`;
  });
  return `<div class="tiles caltiles"><div class="tile"><b>${st.logged}</b>days logged</div><div class="tile"><b>${st.logged ? st.inPct + "%" : "–"}</b>in range</div><div class="tile"><b>${st.logged ? st.avg.toLocaleString() : "–"}</b>avg kcal</div><div class="tile"><b>${st.best}</b>best streak</div></div>
    <div class="calyear" id="calYear-${p.id}"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(p.name)}'s calories each day for the past year">${svg}</svg></div>
    <div class="callegend yleg"><span>Under</span><i class="ysq farunder"></i><i class="ysq under"></i><i class="ysq in"></i><i class="ysq over"></i><i class="ysq farover"></i><span>Over</span><span class="gapl"><i class="ysq none"></i>Not logged</span></div>
    <p class="week">Tap a day to open it. Days you skip stay grey and never break your streak.</p>`;
}
const calDays = (p) => Array.from({ length: CAL_DAYS }, (_, i) => dayInfo(p, addDays(today(), i - CAL_DAYS + 1))).filter(Boolean);
function calHtml(p, pregnancy) {
  if (!prefsReady || !mealsReady) return '<p class="note">Loading meal history…</p>';
  if (pregnancy) {
    const stats = guideStats(meals, p.id, date);
    return `<h3 class="ptitle">Pregnancy menu</h3><p>${stats.meals ? `<b>${stats.meals}</b> menu meals on <b>${stats.days}</b> of the last 7 days.` : "No menu meals in the last 7 days."}</p><p class="note">Calorie targets are paused. Your clinic can advise on how much you need.</p><button type="button" class="mini" data-guide-person="${esc(p.id)}">Open the menu →</button>`;
  }
  const now = dayInfo(p, date);
  const head = `<div class="calhead"><h3 class="ptitle">Calories</h3><div class="chips" role="group" aria-label="Show">${[["14", "14 days"], ["year", "Year"]].map(([k, v]) => `<button type="button" class="chip" data-calview="${k}" aria-pressed="${calView === k}">${v}</button>`).join("")}</div></div>`;
  if (!now) {
    if (!canEstimate(p)) {
      const miss = [typeof p.cm === "number" ? "" : "height", typeof p.age === "number" ? "" : "age", p.sex === "Male" || p.sex === "Female" ? "" : "sex"].filter(Boolean);
      const what = miss.join(", ").replace(/, ([^,]*)$/, " and $1") + (weightOn(entries(), p.id, date) == null ? ", plus a weigh-in" : "");
      return `${head}<p class="note">${canEdit(p.id) ? `A calorie range needs your ${esc(what)}. Your meals are logged either way. <button type="button" class="link" data-settings>Add in Settings</button>` : `${esc(p.name)} hasn't added what a calorie range needs.`}</p>`;
    }
    return `${head}<p class="note">Add a weigh-in to see a calorie range.</p>`;
  }
  const days = calDays(p), logged = days.filter((x) => x.eaten), inRange = logged.filter((x) => x.v === "in").length;
  const avg = logged.length ? Math.round(logged.reduce((a, x) => a + x.eaten, 0) / logged.length) : 0;
  const goalWord = { lose: "a little under the burn, to lose about 0.5 kg a week", keep: "close to the burn, to stay where you are", gain: "a little over the burn, to gain slowly" }[now.range.goal];
  const label = date === today() ? "today" : parse(date).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const measured = now.burn.measured, editing = burnEdit === p.id;
  // Today isn't over, so being under the range is just "to go", not a mark against you.
  const pill = date === today() && now.v === "under" ? ["--line", `${(now.range.lo - now.eaten).toLocaleString()} kcal to go`]
    : { in: ["--good", "In range"], under: ["--under", "Under"], over: ["--over", "Over"] }[now.v];
  return `${head}
    <div class="calnow">
      <div class="stat"><small>Eaten ${esc(label)}</small><b>${now.eaten.toLocaleString()}</b><i>kcal</i></div>
      <div class="stat"><small>Range</small><b class="rng">${now.range.lo.toLocaleString()}–${now.range.hi.toLocaleString()}</b><i>kcal</i></div>
      ${pill ? `<span class="pill" style="--c:var(${pill[0]})">${pill[1]}</span>` : ""}
      <button type="button" class="link md-seeday" data-cal="log">See ${date === today() ? "today's" : `${esc(label)}'s`} meals →</button>
    </div>
    ${calView === "year" ? yearHtml(p) : `<div class="chart calchart" id="calChart-${p.id}"></div>
    <p class="week">${logged.length ? `Logged ${logged.length} of the last ${days.length} days, ${inRange} in range. Average ${avg.toLocaleString()} kcal on days logged.` : "No meals logged in the last two weeks."} Skipped days are simply left out.</p>`}
    <div class="burn">
      ${editing
        ? `<div class="addrow1"><input type="number" id="burnIn" inputmode="numeric" min="${BURN_MIN}" max="${BURN_MAX}" placeholder="${now.burn.kcal}" value="${measured ? now.burn.kcal : ""}" aria-label="${esc(p.name)}, calories burned ${esc(label)}"><button type="button" class="primary" data-cal="save">Save</button><button type="button" data-cal="cancel">Cancel</button></div>
           <p class="note" id="burnMsg">The day's total burn from a watch or machine, active plus resting.</p>`
        : `<p class="note">Burn ${esc(label)}: <b class="ink">${now.burn.kcal.toLocaleString()} kcal</b> ${measured ? "from the watch" : now.burn.scan ? `estimated from your scale's fat-free mass (scan on ${esc(parse(now.burn.scan).toLocaleDateString(undefined, { day: "numeric", month: "short" }))}) and runs` : "estimated from weight, height, age and runs"}. The range aims ${goalWord}.</p>
           ${canEdit(p.id) ? `<div class="actions"><button type="button" class="mini" data-cal="edit">${measured ? "Change burn" : "Enter burn from watch"}</button>${measured ? `<button type="button" class="mini" data-cal="clear">Use the estimate</button>` : ""}</div>` : ""}`}
    </div>
  `;
}
// Bars of what was eaten on each day's shaded range. Tap a day to open it in the meal card.
function drawCal(host, days) {
  const W = host.clientWidth || 320, H = 160, m = { l: 34, r: 4, t: 12, b: 22 };
  const top = Math.max(...days.flatMap((x) => [x.range.hi, x.eaten])) * 1.1, step = top > 3000 ? 1000 : 500;
  const yMax = Math.ceil(top / step) * step, Y = (v) => m.t + (1 - v / yMax) * (H - m.t - m.b);
  const bw = (W - m.l - m.r) / CAL_DAYS, X = (i) => m.l + i * bw, first = dayNum(today()) - CAL_DAYS + 1;
  let g = "";
  for (let v = 0; v <= yMax; v += step) g += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${m.l - 5}" y="${Y(v) + 4}" text-anchor="end">${v ? `${v / 1000}k` : 0}</text>`;
  const bars = days.map((x) => {
    const i = dayNum(x.d) - first, cx = X(i) + bw / 2;
    const band = `<rect class="calband" x="${X(i) + 1}" width="${bw - 2}" y="${Y(x.range.hi)}" height="${Y(x.range.lo) - Y(x.range.hi)}"/>`;
    const bar = x.eaten
      ? `<rect class="calbar ${x.d === today() && x.v === "under" ? "sofar" : x.v}" x="${cx - bw * 0.28}" width="${bw * 0.56}" y="${Y(x.eaten)}" height="${Y(0) - Y(x.eaten)}" rx="3"/>`
      : `<circle class="calgap" cx="${cx}" cy="${Y(0) - 4}" r="2"/>`;
    const tip = `${parse(x.d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}: ${x.eaten ? `${x.eaten} kcal eaten` : "not logged"}, range ${x.range.lo} to ${x.range.hi}`;
    return `<g class="calday${x.d === date ? " sel" : ""}" data-day="${x.d}"><rect class="calhit" x="${X(i)}" width="${bw}" y="0" height="${H}"/>${band}${bar}<text x="${cx}" y="${H - 6}" text-anchor="middle">${parse(x.d).getDate()}</text><title>${esc(tip)}</title></g>`;
  }).join("");
  host.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Calories eaten each day for the last ${CAL_DAYS} days against the range">${g}${bars}</svg>
    <div class="callegend"><span><i class="calkey band"></i>Range</span><span><i class="calkey in"></i>In range</span><span><i class="calkey under"></i>Under</span><span><i class="calkey over"></i>Over</span></div>`;
}
function wireCalories() {
  const host = $("people"); // the calories sit inside each person's card
  addEventListener("journalchange", () => refreshCalories()); // drawn at the right width once shown
  host.addEventListener("click", async (ev) => {
    const card = ev.target.closest('.pextra[data-journal="meals"]'); if (!card) return;
    if (ev.target.closest("[data-guide-person]")) { if (card.dataset.pid !== who()) chooseMealPerson(card.dataset.pid); guide.open(); return; }
    const pid = card.dataset.pid, day = ev.target.closest("[data-day]");
    if (day) { // open that person's day in the meal card
      if (pid !== who()) chooseMealPerson(pid);
      setDate(day.dataset.day); return;
    }
    const v = ev.target.closest("[data-calview]");
    if (v) { calView = v.dataset.calview; try { localStorage.setItem("journal-calview", calView); } catch (_) {} refreshCalories(); return; }
    const b = ev.target.closest("[data-cal]"); if (!b) return;
    if (b.dataset.cal === "log") { if (pid !== who()) chooseMealPerson(pid); location.hash = "#meals"; scrollTo({ top: 0 }); return; }
    if (!canEdit(pid)) return;
    const act = b.dataset.cal, id = `${pid}_${date}`;
    if (act === "edit") { burnEdit = pid; refreshCalories(); $("burnIn")?.focus(); }
    if (act === "cancel") { burnEdit = null; refreshCalories(); }
    if (act === "clear") {
      const ok = await confirmDelete({ title: "Use the estimate instead?", yes: "Remove watch burn",
        body: `<p>The burn you typed from the watch${burns[id]?.kcal ? ` (${Number(burns[id].kcal).toLocaleString()} kcal)` : ""} is removed, and the day uses the estimate from weight, height, age and runs.</p>` });
      if (!ok) return;
      delete burns[id]; refreshCalories(); await commit(() => deleteDoc(doc(burnsCol, id)));
    }
    if (act === "save") saveBurn(pid);
  });
  host.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.id === "burnIn") { ev.preventDefault(); saveBurn(burnEdit); } });
  let lastW = 0;
  new ResizeObserver(() => { if (!burnEdit && host.clientWidth !== lastW) { lastW = host.clientWidth; refreshCalories(); } }).observe(host);
}
async function saveBurn(pid) {
  const r = readBurn($("burnIn").value), id = `${pid}_${date}`;
  if (r.error) { $("burnMsg").textContent = r.error; return; }
  const body = { person: pid, date, kcal: r.kcal, at: Date.now() };
  burns[id] = body; burnEdit = null; refreshCalories();
  await commit(() => setDoc(doc(burnsCol, id), body), `Saved ${body.kcal.toLocaleString()} kcal burned.`);
}

// ---------- journal wheel ----------
// Tap the round button, then tap a journal. (Holding it and sliding to one, then letting go, also works.)
// Which wheel journal a view belongs to (null for shared views such as the Calendar or guides): journalOfView in
// logic/nav.js, the same table the primary links use.
export const JOURNALS = [
  { id: "meals", name: "Meals", icon: "plate" },
  { id: "weight", name: "Grow", icon: "sprout" }, // was Weight: the id stays so saved picks keep working
  { id: "diary", name: "Dearly", icon: "book" },
  { id: "stocky", name: "Stocky", icon: "cart" },
  { id: "ledger", name: "Ledger", icon: "card" },
];
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
};
// How many times the "More lives here" tip shows before it stops by itself (journal-tip-more: count, or "off").
const TIP_VIEWS = 5, TIP_KEY = "journal-tip-more";

// Open the journal picker from code (the first run's Skip), over whatever page is showing.
let wheelOpener = null;
export const openWheel = () => wheelOpener?.();
export function initWheel() {
  const fab = $("wheelBtn"), wheel = $("wheel"), ring = $("wheelRing"), hub = $("wheelHub");
  const R = () => Math.min(120, innerWidth / 2 - 50);
  ring.innerHTML = JOURNALS.map((j, i) => `<button type="button" class="wslot${j.soon ? " soon" : ""}" data-j="${j.id}" style="--i:${i}"><span aria-hidden="true">${ico(j.icon)}</span>${esc(j.name)}</button>`).join("");
  const slots = [...ring.querySelectorAll(".wslot")];
  let open = false, hot = null, dragging = false, startX = 0, startY = 0, openedAt = 0, liftedAt = 0;
  // On a phone the browser sends a click where the finger lifted, and by then the open wheel covers that spot.
  // Without this, that click lands on the dark backdrop and shuts the wheel the moment it opens.
  const ghost = () => dragging || performance.now() - Math.max(openedAt, liftedAt) < 400;

  // The journal on screen (a Grow tab, a deep link, the Calendar's handoffs), else the last one picked on the wheel.
  // Only the wheel's look follows the page; the saved pick (journal-type) changes only when someone picks on the wheel.
  const current = () => (location.hash === "#soon" ? null : journalOf(viewNow()) || currentJournal());
  const paintFab = () => { const j = JOURNALS.find((x) => x.id === current()); fab.firstElementChild.innerHTML = ico(j ? j.icon : "plus"); fab.setAttribute("aria-label", `Switch journal. Now: ${j ? j.name : "empty slot"}`); };
  const place = () => {
    const r = R();
    ring.style.setProperty("--wr", `${r}px`); // the wheel's paper sheet is drawn around the slots (styles.css)
    slots.forEach((s, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / slots.length;
      s.style.setProperty("--x", `${Math.round(Math.cos(a) * r)}px`);
      s.style.setProperty("--y", `${Math.round(Math.sin(a) * r)}px`);
      s.classList.toggle("on", s.dataset.j === current());
    });
  };
  const setHot = (s) => {
    hot = s;
    slots.forEach((x) => x.classList.toggle("hot", x === s));
    const j = s && JOURNALS.find((x) => x.id === s.dataset.j);
    // The journal's picture (core/spots.js) above its name while a slot is pointed at.
    hub.innerHTML = j ? `${spot(j.id)}<span>${esc(j.name)}</span>` : "Pick a journal";
    hub.classList.toggle("has-spot", !!j && hasSpot(j.id));
  };
  // The ⋯ button in the top corner opens a short menu of extras. A cloud tip points at it until it has
  // been seen TIP_VIEWS times, "Don't show again" is ticked, or ⋯ is used. Nobody has to tick anything.
  const more = $("wheelMore"), menu = $("wheelMenu"), tip = $("wheelTip");
  const tipSeen = () => { const v = store.get(TIP_KEY, "0"); return v === "off" ? Infinity : Number(v) || 0; };
  const setMenu = (on) => { menu.hidden = !on; more.setAttribute("aria-expanded", String(on)); };
  const showTip = () => { $("tipNever").checked = false; tip.hidden = false; wheel.classList.add("hint"); };
  const hideTip = () => { wheel.classList.remove("hint"); tip.hidden = true; };
  const tipDone = () => { store.set(TIP_KEY, "off"); hideTip(); };
  function show() {
    if (open) return;
    open = true; openedAt = performance.now(); place(); setHot(null);
    setMenu(false); hideTip();
    // A walkthrough is pointing at something else, so the tip stays out of its way.
    if (tipSeen() < TIP_VIEWS && !document.documentElement.classList.contains("touring")) { store.set(TIP_KEY, String(tipSeen() + 1)); showTip(); }
    wheel.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => wheel.classList.add("open")));
  }
  function hide() {
    if (!open) return;
    open = false; dragging = false;
    setMenu(false);
    wheel.classList.remove("open");
    setTimeout(() => { if (!open) wheel.hidden = true; }, 220);
    fab.focus({ preventScroll: true });
  }
  function choose(id) {
    const j = JOURNALS.find((x) => x.id === id);
    hide();
    if (!j) return;
    if (j.soon) { location.hash = "#soon"; scrollTo({ top: 0 }); }
    else pickJournal(j.id); // the same destination contract as the primary links (core/journal.js): its root, saved, Back kept
    paintFab();
  }
  // Which slot the finger points at: the direction from the middle of the wheel, like a game's weapon wheel.
  // Uses the slots' resting places, so it works while they are still flying out.
  function aim(x, y) {
    const b = ring.getBoundingClientRect(), dx = x - b.left, dy = y - b.top;
    if (Math.hypot(dx, dy) < 40) return setHot(null);
    const turn = (Math.atan2(dy, dx) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI);
    setHot(slots[Math.round(turn / ((2 * Math.PI) / slots.length)) % slots.length]);
  }

  fab.addEventListener("pointerdown", (ev) => {
    if (ev.button > 0) return;
    ev.preventDefault();
    dragging = true; startX = ev.clientX; startY = ev.clientY;
    show();
  });
  addEventListener("pointermove", (ev) => { if (dragging && open && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 12) aim(ev.clientX, ev.clientY); });
  addEventListener("pointerup", (ev) => {
    if (!dragging) return;
    dragging = false; liftedAt = performance.now();
    // A slide that ends pointing at a journal picks it; a plain tap leaves the wheel open.
    if (Math.hypot(ev.clientX - startX, ev.clientY - startY) <= 12) return;
    aim(ev.clientX, ev.clientY);
    if (hot) choose(hot.dataset.j);
  });
  addEventListener("pointercancel", () => { if (dragging) liftedAt = performance.now(); dragging = false; });
  // A mouse over a slot, or the keyboard on one, shows it in the hub too (its picture and name).
  ring.addEventListener("pointerover", (ev) => { const s = ev.target.closest(".wslot"); if (s && !dragging && ev.pointerType === "mouse") setHot(s); });
  ring.addEventListener("focusin", (ev) => { const s = ev.target.closest(".wslot"); if (s && !dragging) setHot(s); });
  fab.addEventListener("contextmenu",(ev) => ev.preventDefault()); // long press on Android
  fab.addEventListener("click", (ev) => { if (ev.detail === 0) { show(); slots[0].focus(); } }); // keyboard
  wheelOpener = () => { show(); slots[0].focus({ preventScroll: true }); };
  ring.addEventListener("click", (ev) => { const s = ev.target.closest(".wslot"); if (s && !(ev.detail && ghost())) choose(s.dataset.j); });
  wheel.addEventListener("click", (ev) => {
    if ((ev.target === wheel || ev.target === hub) && !(ev.detail && ghost())) { if (!menu.hidden) setMenu(false); else hide(); }
  });
  more.addEventListener("click", () => { tipDone(); setMenu(menu.hidden); });
  $("tipOk").addEventListener("click", () => { if ($("tipNever").checked) tipDone(); else hideTip(); });
  menu.addEventListener("click", (ev) => {
    const go = ev.target.closest("[data-go]")?.dataset.go;
    if (!go) return;
    if (go === "tips") { store.set(TIP_KEY, "0"); setMenu(false); showTip(); return; }
    hide();
    if (go === "widget") { offerWidget(); return; }
    if (go === "shops") return; // its [data-shops] opens the Shops pop-up (features/shops/shopsui.js)
    if (go === "documents") return; // its [data-documents] opens the Documents pop-up (features/documents/)
    if (go === "settings") return; // its [data-settings] opens the Settings pop-up (shell/settings.js)
    location.hash = `#${go}`;
    scrollTo({ top: 0 });
  });
  $("guideBack").addEventListener("click", () => { location.hash = ""; scrollTo({ top: 0 }); });
  addEventListener("keydown", (ev) => { if (open && ev.key === "Escape") hide(); });
  addEventListener("hashchange", paintFab);
  $("soonBack").addEventListener("click", () => choose(currentJournal()));
  paintFab();
}
