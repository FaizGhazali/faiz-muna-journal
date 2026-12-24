// The Foods & sets library (#mealsets, host #mealLib): one searchable list of compact rows, and one focused editor
// at a time. Foods and meal sets are shared by both people. Rules in logic/mealslib.js and logic/meals.js.
import { doc, setDoc, deleteDoc } from "../../core/fs.js";
import { SLOTS, LEARN_AFTER } from "../../logic/meals.js";
import { money, SERVES_MAX } from "../../logic/stocky.js";
import { findByName, SEARCH_MIN } from "../../logic/search.js";
import { readFoodDraft, readSetDraft } from "../../logic/mealslib.js";
import { ico } from "../../core/icons.js";
import { confirmDelete } from "../../core/confirm.js";
import { $, esc, lastUsed } from "../../core/util.js";

const PAGE = "#mealsets";
const WORD = { set: "set", food: "food" };
const num = (n) => (Math.round(n * 10) / 10).toLocaleString();

let commit, foodsCol, setsCol, stock, data, removed;
let query = "", open = new Set(), fresh = null, lit = null; // rows left open ("set:id"); fresh = the just-saved row to scroll to; lit = it, while lit up
// The open editor: { kind, id (null = new), ref (reserved once), d (the typed draft), base, pregnancyDish, saving, gone, msg }
let ed = null;

export function initLibrary(opts) {
  ({ commit, foodsCol, setsCol, data } = opts);
  stock = { items: () => [], cost: () => null, ...opts.stock };
  removed = opts.removed || (() => {});
  wire();
}
export function resetLibrary() {
  ed = null; query = ""; open = new Set(); fresh = lit = null;
  if ($("mealLib")) $("mealLib").innerHTML = "";
}
export function renderLibrary() {
  if (!shell()) return;
  if (ed) refreshEditor(); else drawList();
}

// One line saying how a set is made and what a plate costs. Ingredients with no price yet are named, never counted as free.
export function costLine(s) {
  if (s.made !== "cooked" && s.made !== "bought") return "";
  const c = stock.cost(s);
  if (s.made === "bought") return c ? `${ico("bag")} Bought · <b>${money(c.plate)}</b> a plate` : `${ico("bag")} Bought`;
  if (!c) return `${ico("cook")} Cooked · add what goes in the pot to see the cost`;
  const none = c.missing.length ? `no price yet for ${esc(c.missing.join(", "))}` : "";
  if (!c.priced) return `${ico("cook")} Cooked · ${none}`;
  return `${ico("cook")} Cooked · about <b>${money(c.plate)}</b> a plate${c.serves > 1 ? ` (${money(c.pot)} makes ${c.serves})` : ""}${none ? ` · ${none}` : ""}`;
}

const listOf = (kind) => (kind === "food" ? data().foods : data().sets);
const colOf = (kind) => (kind === "food" ? foodsCol : setsCol);

// ---------- the list ----------
// The frame is drawn once, so the search box and an open form are never replaced by live data.
function shell() {
  const host = $("mealLib");
  if (!host) return null;
  if (!host.querySelector(".ml")) host.innerHTML = `<div class="ml">
    <div class="ml-listview">
      <div class="ml-find" hidden><input type="search" class="gsearch" id="mlFind" aria-label="Find a food or set" placeholder="Find a food or set" enterkeyhint="search" autocomplete="off">
        <p class="note ml-count" role="status"></p></div>
      <div class="ml-results"></div>
    </div>
    <div class="ml-editor" hidden></div></div>`;
  return host;
}

function drawList() {
  const host = shell(); if (!host) return;
  const { foods, sets } = data();
  const find = host.querySelector(".ml-find"), input = $("mlFind"), box = host.querySelector(".ml-results");
  const searchable = foods.length + sets.length >= SEARCH_MIN;
  find.hidden = !searchable;
  if (!searchable) query = "";
  if (input.value !== query) input.value = query;
  const q = query.trim();
  const s = findByName(sets, q), f = findByName(foods, q);
  const count = host.querySelector(".ml-count");
  const counted = q ? `${s.hits.length + f.hits.length} of ${sets.length + foods.length} · <button type="button" class="ml-link" data-act="clear">Clear search</button>` : "";
  if (count.innerHTML !== counted) count.innerHTML = counted;

  const had = box.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  if (q && !s.hits.length && !f.hits.length) {
    const close = [...s.close, ...f.close].slice(0, 3);
    box.innerHTML = `<div class="ml-none"><p>Nothing called “${esc(q)}”.</p>
      ${close.length ? `<p class="ml-mean">Did you mean ${close.map((x) => `<button type="button" class="chip" data-act="mean" data-name="${esc(x.name)}">${esc(x.name)}</button>`).join("")}</p>` : ""}
      <div class="ml-offer"><button type="button" data-act="new" data-kind="food" data-name="${esc(q)}">+ New food “${esc(q)}”</button>
      ${foods.length ? `<button type="button" data-act="new" data-kind="set" data-name="${esc(q)}">+ New set “${esc(q)}”</button>` : ""}</div></div>`;
  } else {
    const section = (kind, title, hits, all, help) => (q && !hits.length ? "" : `<section class="ml-sec">
      <div class="ml-head"><h2>${title}</h2>${kind === "set" && !foods.length ? "" : `<button type="button" data-act="new" data-kind="${kind}" data-key="new:${kind}">+ New ${WORD[kind]}</button>`}</div>
      ${!all.length ? `<p class="note">${help}</p>` : ""}
      <ul class="ml-list">${hits.map((x) => rowHtml(kind, x)).join("")}</ul></section>`);
    box.innerHTML = section("set", "Meal sets", s.hits, sets, foods.length ? "A set is a plate you eat often." : "Add a food first, then put foods together into a set.")
      + section("food", `Foods <small>per 100 g</small>`, f.hits, foods, "Add the foods you usually eat, with the numbers for 100 g.");
  }
  if (had) box.querySelector(`[data-key="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
  if (fresh) {
    const row = box.querySelector(`[data-key="${CSS.escape(fresh)}"]`);
    if (row && location.hash === PAGE) { // waits until the saved item is in the list
      lit = fresh; fresh = null;
      row.closest("li").classList.add("lflash");
      setTimeout(() => { lit = null; }, 1800); // a redraw meanwhile (the save echoing back) keeps it lit
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }
}

function rowHtml(kind, x) {
  const key = `${kind}:${x.id}`, on = open.has(key), id = esc(x.id);
  const slots = (x.slots || []).filter((k) => SLOTS[k]).map((k) => SLOTS[k]).join(", ") || "Any meal";
  return `<li class="ml-item${lit === key ? " lflash" : ""}"><button type="button" class="ml-row" data-act="toggle" data-key="${esc(key)}" aria-expanded="${on}">
      <span class="ml-text"><b>${esc(x.name)}</b><small>${kind === "set" ? esc(slots) : `${esc(x.kcal)} kcal`}</small></span><span class="ml-chev" aria-hidden="true">›</span></button>
    ${on ? `<div class="ml-detail">${kind === "set" ? setDetail(x) : `<p>Carbs ${num(x.carb || 0)} g · Protein ${num(x.protein || 0)} g · Fat ${num(x.fat || 0)} g</p>`}
      <div class="ml-btns"><button type="button" data-act="edit" data-kind="${kind}" data-id="${id}" data-key="edit:${id}">Edit</button><button type="button" data-act="del" data-kind="${kind}" data-id="${id}" data-key="del:${id}">Delete</button></div></div>` : ""}</li>`;
}
function setDetail(s) {
  const lines = (s.items || []).map((x) => ({ f: data().foods.find((f) => f.id === x.food), g: x.g })).filter((x) => x.f);
  return `${lines.length ? `<ul class="ml-foods">${lines.map((x) => `<li><span>${esc(x.f.name)}</span><span>${esc(x.g)} g</span></li>`).join("")}</ul>` : "<p>No foods</p>"}
    ${s.made ? `<p class="ml-cost">${costLine(s)}</p>` : ""}`;
}

// ---------- the editor ----------
export async function editLibrary(kind, id = null, name = "") {
  if (!shell()) return;
  if (ed) {
    const same = ed.kind === kind && ed.id === id;
    if (same || ed.saving || (dirty() && !(await askDiscard()))) { focusSoon("input[name=name]"); return; }
  }
  const x = id ? listOf(kind).find((i) => i.id === id) : null;
  if (id && !x) return;
  let d;
  if (kind === "food") {
    d = Object.fromEntries(["name", "kcal", "carb", "protein", "fat"].map((k) => [k, String(x?.[k] ?? "")]));
    d.pieceG = String(x?.piece?.g ?? ""); d.pieceName = x?.piece?.one || "";
    if (!x) d.name = name;
  } else {
    d = {
      name: x?.name || name,
      slots: [...(x?.slots || [])],
      rows: x?.items?.length ? x.items.map((r) => ({ ...r })) : [{ food: "", g: 100 }],
      made: x ? x.made || "" : lastUsed(data().sets, "made") || "", // a new set starts on the last set's (great-ux)
      ingredients: (x?.ingredients || []).map((r) => ({ ...r })),
      serves: x?.serves ?? "", price: x?.price ?? "",
    };
    if (!x && d.made === "cooked") d.ingredients.push({ item: "", qty: "" });
  }
  ed = { kind, id: id || null, ref: id ? doc(colOf(kind), id) : doc(colOf(kind)), d, pregnancyDish: x?.pregnancyDish, saving: false, gone: false, msg: "" };
  drawEditor();
  read();
  ed.base = JSON.stringify(ed.d);
  const host = $("mealLib");
  host.querySelector(".ml-listview").hidden = true;
  host.querySelector(".ml-editor").hidden = false;
  focusSoon("input[name=name]", true);
}

// A moment later, so it also works when the tap that opened the editor is still changing the page.
function focusSoon(sel, top = false) {
  setTimeout(() => {
    const host = $("mealLib"), el = host?.querySelector(sel);
    if (!el || location.hash !== PAGE) return;
    el.focus({ preventScroll: true });
    if (top) host.scrollIntoView({ block: "start" });
  }, 60);
}

const title = () => `${ed.id ? "Edit" : "New"} ${WORD[ed.kind]}`;

function drawEditor() {
  const box = $("mealLib").querySelector(".ml-editor");
  box.innerHTML = `<nav class="ml-crumbs" aria-label="Breadcrumb"><ol>
      <li><a href="#meals" data-act="to-meals">Meals</a></li>
      <li><button type="button" class="ml-link" data-act="cancel">Foods &amp; sets</button></li>
      <li aria-current="page">${title()}</li></ol></nav>
    <form class="mform ml-form" data-form="${ed.kind}" novalidate>
      ${ed.kind === "food" ? foodFields() : setFields()}
      <div class="ml-gone" role="alert"></div>
      <p class="note ml-msg" role="status">${esc(ed.msg)}</p>
      <div class="actions"><button type="submit" class="primary">${ed.id ? "Save changes" : ed.kind === "food" ? "Add food" : "Save set"}</button><button type="button" data-act="cancel">Cancel</button></div>
    </form>`;
  if (ed.base) box.querySelector("form").toggleAttribute("data-dirty", dirty()); // after drawing: rows line up again
  showState();
}

// Deleted on the other phone, or a save on its way: shown without redrawing the fields.
function showState() {
  const box = $("mealLib").querySelector(".ml-editor"), gone = box.querySelector(".ml-gone");
  const html = ed.gone ? `<p>This ${WORD[ed.kind]} was deleted on the other phone.</p><div class="ml-btns"><button type="button" data-act="as-new">Save as a new ${WORD[ed.kind]}</button><button type="button" data-act="close">Close</button></div>` : "";
  if (gone.innerHTML !== html) gone.innerHTML = html;
  box.querySelectorAll("button").forEach((b) => { b.disabled = ed.saving; });
  if (ed.gone) box.querySelector("[type=submit]").disabled = true;
}

function say(msg) {
  ed.msg = msg;
  const el = $("mealLib").querySelector(".ml-msg");
  if (el) el.textContent = msg;
}

function foodFields() {
  const d = ed.d, n = (k, label, max, step = "") => `<label>${label}<input type="number" name="${k}" inputmode="decimal" min="0" max="${max}"${step} value="${esc(d[k])}"></label>`;
  return `<label>Food<input type="text" name="name" maxlength="60" value="${esc(d.name)}" placeholder="Ikan patin goreng"></label>
    <p class="note">Numbers per 100 g, from the pack or a nutrition website. Any portion is worked out from them.</p>
    <div class="four">${n("kcal", "kcal", 900)}${n("carb", "Carbs g", 100, ' step="0.1"')}${n("protein", "Protein g", 100, ' step="0.1"')}${n("fat", "Fat g", 100, ' step="0.1"')}</div>
    <fieldset class="ml-piece"><legend>Count it in pieces <small>(optional)</small></legend>
      <div class="two"><label>One<input type="text" name="pieceName" maxlength="20" value="${esc(d.pieceName)}" placeholder="piece, bar, slice, keping"></label>${n("pieceG", "weighs (g)", 1000, ' step="0.1"')}</div>
      <small class="note">Then the plate counts it, like 3 bars, and works out the grams. Leave the grams empty to weigh it in grams.</small></fieldset>`;
}

const options = (list, picked, empty) => `<option value="">${empty}</option>` + list.map((x) => `<option value="${esc(x.id)}"${x.id === picked ? " selected" : ""}>${esc(x.name)}</option>`).join("");
const unitOf = (id) => stock.items().find((x) => x.id === id)?.unit || "g";

function setFields() {
  const d = ed.d;
  return `<label>Set name<input type="text" name="name" maxlength="60" value="${esc(d.name)}" placeholder="Nasi + patin + sayur"></label>
    <fieldset class="slotpick"><legend>Eaten at</legend><div class="chips">${Object.entries(SLOTS).map(([k, v]) => `<label class="chip"><input type="checkbox" name="slots" value="${k}"${d.slots.includes(k) ? " checked" : ""}> ${v}</label>`).join("")}</div>
      <small class="note">It's offered only at these meals. Leave all empty for any meal.</small></fieldset>
    ${ed.pregnancyDish ? '<p class="note">From the pregnancy menu. Its grams fill in when you mark the dish eaten.</p>' : ""}
    ${d.rows.map((r, i) => `<div class="srow">
      <select data-srow="${i}" aria-label="Food ${i + 1}">${options(data().foods, r.food, "Pick a food")}</select>
      <label class="inline"><input type="number" data-sg="${i}" min="1" max="3000" inputmode="numeric" value="${esc(r.g)}" aria-label="Grams"> g</label>
      <button type="button" class="mini" data-act="srow-drop" data-i="${i}" aria-label="Remove food ${i + 1}">✕</button></div>`).join("")}
    <button type="button" class="mini" data-act="srow-add">+ Another food</button>
    <p class="note">The grams are a starting point: after you weigh a food ${LEARN_AFTER} times, your usual amount is filled in.</p>
    <fieldset class="madepick"><legend>Made</legend>
      <div class="seg">${[["cooked", `${ico("cook")} Cooked`], ["bought", `${ico("bag")} Bought`]].map(([k, v]) => `<input type="radio" name="made" id="made-${k}" value="${k}"${d.made === k ? " checked" : ""}><label for="made-${k}">${v}</label>`).join("")}</div>
      <div class="ml-made">${madeHtml()}</div>
    </fieldset>`;
}
// Cooked: what goes in the whole pot, picked from the Price book, and how many plates it makes. Bought: a price.
function madeHtml() {
  const d = ed.d;
  if (d.made === "bought") return `<label class="inline mserves">One plate costs RM <input type="number" name="price" min="0" max="1000" step="0.1" inputmode="decimal" value="${esc(d.price)}" placeholder="8.50" aria-label="Price of one plate"></label>
    <small class="note">Bought outside, so no ingredients to look up.</small>`;
  if (d.made !== "cooked") return `<small class="note">Cooked at home or bought outside? Pick one to see what a plate costs.</small>`;
  const items = stock.items();
  if (!items.length) return `<p class="note" data-nostock>Nothing in the Price book yet. <a href="#stocky/add" data-back-here>Add the ingredients in Stocky</a> first, then pick them here.</p>`;
  return `<small class="note">What goes in the whole pot, from the Price book.</small>
    ${d.ingredients.map((r, i) => `<div class="srow">
      <select data-irow="${i}" aria-label="Ingredient ${i + 1}">${options(items, r.item, "Pick an ingredient")}</select>
      <label class="inline"><input type="number" data-iq="${i}" min="0" step="any" inputmode="decimal" value="${esc(r.qty)}" aria-label="How much"> <span data-unit="${i}">${esc(unitOf(r.item))}</span></label>
      <button type="button" class="mini" data-act="irow-drop" data-i="${i}" aria-label="Remove ingredient ${i + 1}">✕</button></div>`).join("")}
    <button type="button" class="mini" data-act="irow-add">+ Another ingredient</button>
    <label class="inline mserves">Makes <input type="number" name="serves" min="1" max="${SERVES_MAX}" inputmode="numeric" value="${esc(d.serves)}" placeholder="1" aria-label="How many plates"> plates</label>`;
}

// Copy what's typed into the draft. Parts not on screen (the other "Made" choice) keep what they had.
function read() {
  const form = $("mealLib").querySelector(".ml-form"); if (!form) return;
  const val = (sel, was) => form.querySelector(sel)?.value ?? was;
  const d = ed.d;
  if (ed.kind === "food") { for (const k of Object.keys(d)) d[k] = val(`input[name="${k}"]`, d[k]); return; }
  d.name = val('input[name="name"]', d.name);
  d.slots = [...form.querySelectorAll('input[name="slots"]:checked')].map((b) => b.value);
  d.rows = d.rows.map((r, i) => ({ food: val(`[data-srow="${i}"]`, r.food), g: val(`[data-sg="${i}"]`, r.g) }));
  d.ingredients = d.ingredients.map((r, i) => ({ item: val(`[data-irow="${i}"]`, r.item), qty: val(`[data-iq="${i}"]`, r.qty) }));
  d.made = val('input[name="made"]:checked', d.made);
  d.serves = val('input[name="serves"]', d.serves);
  d.price = val('input[name="price"]', d.price);
}
function dirty() {
  read();
  // Compared as text: a saved 150 and a typed "150" are the same.
  const flat = (x) => JSON.stringify(x, (_, v) => (typeof v === "number" ? String(v) : v));
  return flat(ed.d) !== flat(JSON.parse(ed.base));
}

// Live data while the editor is open: only the pick lists and the deleted notice change, never what's typed.
function refreshEditor() {
  const box = $("mealLib").querySelector(".ml-editor");
  if (ed.kind === "set") {
    const relist = (sel, list, empty) => box.querySelectorAll(sel).forEach((el) => {
      const html = options(list, el.value, empty);
      const names = [empty, ...list.map((x) => x.name)].join("\n");
      if ([...el.options].map((o) => o.textContent).join("\n") !== names) el.innerHTML = html;
    });
    relist("[data-srow]", data().foods, "Pick a food");
    relist("[data-irow]", stock.items(), "Pick an ingredient");
    // Back from adding the first ingredients in Stocky: the pickers replace the "nothing yet" line.
    if (box.querySelector("[data-nostock]") && stock.items().length) {
      if (!ed.d.ingredients.length) ed.d.ingredients.push({ item: "", qty: "" });
      box.querySelector(".ml-made").innerHTML = madeHtml();
    }
  }
  ed.gone = !!ed.id && !ed.saving && !listOf(ed.kind).some((x) => x.id === ed.id);
  showState();
}

const askDiscard = () => confirmDelete({ title: "Discard these changes?", yes: "Discard", body: "<p>What you typed here isn't saved.</p>" });

// Back to the list, on the row the editor came from (or the "+ New" button).
function close(focus = true) {
  const was = ed; ed = null;
  const host = $("mealLib");
  host.querySelector(".ml-editor").hidden = true;
  host.querySelector(".ml-editor").innerHTML = "";
  host.querySelector(".ml-listview").hidden = false;
  drawList();
  if (!focus) return;
  const key = was.id ? `${was.kind}:${was.id}` : `new:${was.kind}`;
  host.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus();
}
// Leaving through the breadcrumb, Cancel or Escape.
async function leave(to) {
  const was = ed;
  if (!was || was.saving) return;
  if (dirty() && !(await askDiscard())) return;
  if (ed !== was) return;
  close(!to);
  if (to) location.hash = to;
}

async function save() {
  const e = ed;
  if (!e || e.saving) return;
  read();
  if (e.id && !listOf(e.kind).some((x) => x.id === e.id)) { e.gone = true; showState(); return; }
  const out = e.kind === "food" ? readFoodDraft(e.d, data().foods, e.ref.id) : readSetDraft(e.d, data().sets, e.ref.id, e.pregnancyDish);
  if (out.error) { say(out.error); return; }
  const { fields } = out, now = Date.now();
  // The name a CSV gave it (and the meal a set came from), so importing again still finds it after an edit.
  const was = e.id && listOf(e.kind).find((x) => x.id === e.id);
  for (const k of ["csvName", "csvMeal"]) if (was?.[k]) fields[k] = was[k];
  e.created = e.created || listOf(e.kind).find((x) => x.id === e.id)?.created || now;
  e.saving = true; say("Saving…"); showState();
  const ok = e.kind === "set" ? `Saved "${fields.name}".` : e.id ? `Saved ${fields.name}.` : `Added ${fields.name}.`;
  try {
    await commit(() => setDoc(e.ref, { ...fields, created: e.created, updated: now }), ok);
  } catch (_) {
    if (ed !== e) return;
    e.saving = false; say("Not saved. What you typed is still here, so you can try again."); refreshEditor();
    return;
  }
  if (ed !== e) return; // signed out meanwhile
  if (!findByName([fields], query).hits.length) query = ""; // the saved item must be visible
  fresh = `${e.kind}:${e.ref.id}`;
  open.add(fresh);
  close(false);
}

async function remove(kind, id) {
  const x = listOf(kind).find((i) => i.id === id); if (!x) return;
  const inSets = kind === "food" ? data().sets.filter((s) => (s.items || []).some((r) => r.food === id)) : [];
  const ok = await confirmDelete({ title: kind === "food" ? `Delete the food ${x.name}?` : `Delete the meal set ${x.name}?`, yes: kind === "food" ? "Delete food" : "Delete set",
    body: kind === "food"
      ? `<p>Meals already logged keep their numbers.${inSets.length ? ` It's in ${inSets.length} meal set${inSets.length === 1 ? "" : "s"} (${esc(inSets.map((s) => s.name).join(", "))}), which will skip it.` : ""}</p>`
      : `<p>Meals already logged from it stay.</p>` });
  if (!ok) return;
  // Focus moves to a neighbouring row (or the "+ New" button), not to the top of the page.
  const rows = [...$("mealLib").querySelectorAll(".ml-row")].map((b) => b.dataset.key), at = rows.indexOf(`${kind}:${id}`);
  const next = rows[at + 1] || rows[at - 1] || `new:${kind}`;
  open.delete(`${kind}:${id}`);
  removed(kind, id);
  const done = commit(() => deleteDoc(doc(colOf(kind), id)), kind === "food" ? `Deleted ${x.name}. Meals you already logged keep their numbers.` : `Deleted "${x.name}".`);
  drawList();
  $("mealLib").querySelector(`[data-key="${CSS.escape(next)}"]`)?.focus({ preventScroll: true });
  try { await done; } catch (_) { /* commit already said so; the row comes back with the data */ }
}

// ---------- events ----------
function wire() {
  const host = $("mealLib"); if (!host) return;
  host.addEventListener("click", (ev) => {
    const b = ev.target.closest("button, a[data-act]"); if (!b || b.type === "submit") return;
    const { act, kind, id, key, name } = b.dataset, i = +b.dataset.i;
    if (act === "toggle") { open.has(key) ? open.delete(key) : open.add(key); drawList(); }
    else if (act === "new") editLibrary(kind, null, name || "");
    else if (act === "edit") editLibrary(kind, id);
    else if (act === "del") remove(kind, id);
    else if (act === "clear") { query = ""; drawList(); $("mlFind").focus(); }
    else if (act === "mean") { query = name; drawList(); $("mlFind").focus(); }
    else if (!ed) return;
    else if (act === "cancel") leave();
    else if (act === "close") close();
    else if (act === "to-meals") {
      if (ev.button || ev.ctrlKey || ev.metaKey || ev.shiftKey) return; // a new tab keeps this one as it is
      if (ed.saving) return;
      ev.preventDefault(); // closing removes the link, so the move is made here
      leave("#meals");
    } else if (act === "as-new") {
      ed.id = null; ed.ref = doc(colOf(ed.kind)); ed.created = 0; ed.gone = false;
      read(); drawEditor(); save();
    } else if (/^[si]row-/.test(act)) {
      read();
      const food = act.startsWith("srow"), list = food ? ed.d.rows : ed.d.ingredients, add = act.endsWith("add");
      if (add) list.push(food ? { food: "", g: 100 } : { item: "", qty: "" }); else list.splice(i, 1);
      drawEditor();
      const at = add ? list.length - 1 : Math.min(i, list.length - 1);
      (host.querySelector(`[data-${food ? "s" : "i"}row="${at}"]`) || host.querySelector(`[data-act="${food ? "s" : "i"}row-add"]`))?.focus();
    }
  });
  host.addEventListener("submit", (ev) => { ev.preventDefault(); save(); });
  host.addEventListener("input", (ev) => {
    if (ev.target.id === "mlFind") { query = ev.target.value; drawList(); return; }
    if (!ed) return;
    ed.msg && say("");
    ev.target.form?.toggleAttribute("data-dirty", dirty());
  });
  host.addEventListener("change", (ev) => {
    const t = ev.target;
    if (!ed || !t.form) return;
    read();
    if (t.name === "made") {
      if (ed.d.made === "cooked" && !ed.d.ingredients.length) ed.d.ingredients.push({ item: "", qty: "" });
      host.querySelector(".ml-made").innerHTML = madeHtml();
    }
    if (t.dataset.irow !== undefined) host.querySelector(`[data-unit="${t.dataset.irow}"]`).textContent = unitOf(t.value);
    t.form.toggleAttribute("data-dirty", dirty());
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !ed || ev.defaultPrevented || location.hash !== PAGE || document.querySelector("dialog[open]")) return;
    ev.preventDefault();
    leave();
  });
  // Coming back (say from Stocky): the pick lists catch up, the typing stays.
  addEventListener("hashchange", () => { if (location.hash === PAGE) renderLibrary(); });
}
