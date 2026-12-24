// Paste a meal CSV: one bottom sheet of its own (on <body>, so the meal card redrawing never touches it).
// Step 1 the text, step 2 the review, then Save. The text lives in memory only; nothing is read from the
// clipboard or sent anywhere. Rules: logic/mealcsv.js (reading and saving) and logic/mealpaste.js.
import { doc, runTransaction } from "../../core/fs.js";
import { toast } from "../../core/toast.js";
import { backAction } from "../../core/returnto.js";
import { selfId } from "../../core/owner.js";
import { $, esc, parse, today } from "../../core/util.js";
import { SLOTS, total } from "../../logic/meals.js";
import { parseMeals, pastedCsv, presetsFrom, presetWrites, linkFoods, saveNewMeals } from "../../logic/mealcsv.js";
import { reviewOf, receiptText, plural } from "../../logic/mealpaste.js";
import { countText } from "../../logic/pieces.js";

const FILE_MAX = 256 * 1024;
let ctx = null, box = null, from = null;
let step = "paste", pid = null, text = "", error = "", more = false;
let review = null, receipt = null, saving = false;
// life changes on sign-out (late answers do nothing); session changes on every open and close (they leave the sheet alone).
let life = 0, session = 0, open = false;

export function initMealPaste(options) { ctx = options; }

export function openMealPaste(opener) {
  if (!ctx) return false;
  const self = selfId();
  if (!self || ctx.who() !== self) { toast("Switch For to yourself to paste your meals.", { kind: "info" }); return false; }
  if (saving) { toast("Still saving your meals…", { kind: "info" }); return false; }
  if (pid !== self) clearDraft();
  pid = self;
  if (step === "receipt") clearDraft();
  build();
  from = opener || null;
  session++;
  open = true;
  draw();
  if (!box.open) box.showModal();
  focusFirst();
  return true;
}

export function resetMealPaste() {
  life++;
  saving = false;
  from = null;
  shut();
  clearDraft();
  pid = null;
  if (box) box.firstElementChild.replaceChildren();
}

function clearDraft() { step = "paste"; text = ""; error = ""; more = false; review = null; receipt = null; }

function shut() {
  if (!open) return;
  open = false;
  session++;
  if (box.open) box.close();
  if (from?.isConnected) from.focus();
}

// Close button, backdrop, Escape: not while saving. A review that failed to save stays, so Retry writes the same docs.
function dismiss() {
  if (saving) return;
  if (step === "receipt") return finish();
  if (step === "review" && !error) step = "paste";
  if (step === "paste") error = "";
  shut();
}

function build() {
  if (box) return;
  box = document.createElement("dialog");
  box.className = "gsheet mp-sheet";
  box.id = "mealPaste";
  box.setAttribute("aria-labelledby", "mpTitle");
  box.innerHTML = `<div class="mp-in"></div>`;
  document.body.append(box);
  let downOutside = false; // a text selection dragged off the sheet is not a backdrop tap
  box.addEventListener("pointerdown", ev => { downOutside = ev.target === box; });
  box.addEventListener("click", ev => {
    if (ev.target === box) { if (downOutside) dismiss(); return; }
    const b = ev.target.closest("[data-mp]");
    if (!b) return;
    const act = b.dataset.mp;
    if (act === "close") dismiss();
    else if (act === "review") check();
    else if (act === "back") back();
    else if (act === "save") save();
    else if (act === "day") finish(b.dataset.date);
    else if (act === "done") finish();
  });
  box.addEventListener("input", ev => {
    if (ev.target.id !== "mpText") return;
    text = ev.target.value;
    if (error) { error = ""; $("mpError").textContent = ""; ev.target.removeAttribute("aria-invalid"); }
  });
  box.addEventListener("change", ev => {
    if (ev.target.id === "mpFile") readFile(ev.target);
    else if (ev.target.dataset.mpSet) review.choices[ev.target.dataset.mpSet] = ev.target.value;
    else if (ev.target.id === "mpKeep") {
      box.querySelectorAll(".mp-same").forEach(f => { f.disabled = !ev.target.checked; });
      review.keep = ev.target.checked;
      const only = box.querySelector('[data-mp="save"]');
      if (only && !review.fresh.length) only.disabled = !review.keep;
    }
  });
  box.addEventListener("toggle", ev => { if (ev.target.matches(".mp-more")) more = ev.target.open; }, true);
  box.addEventListener("cancel", ev => { ev.preventDefault(); dismiss(); });
  // Some browsers close on a second Escape whatever "cancel" says.
  box.addEventListener("close", () => { if (open && !box.open) { open = false; session++; if (from?.isConnected) from.focus(); } });
  addEventListener("hashchange", () => { if (open) { from = null; shut(); } });
}

const nameOf = id => ctx.people().find(p => p.id === id)?.name || "you";
function dayText(date) {
  const d = parse(date), year = d.getFullYear() === parse(today()).getFullYear() ? undefined : "numeric";
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year }).replace(",", "");
}
const head = title => `<div class="mp-head"><h2 id="mpTitle" tabindex="-1">${title}</h2>
  <button type="button" class="mp-close" data-mp="close"${saving ? " disabled" : ""}>Close</button></div>`;

function draw() {
  box.firstElementChild.innerHTML = step === "receipt" ? receiptHtml() : step === "review" ? reviewHtml() : pasteHtml();
  if (step === "paste") $("mpText").value = text;
  box.setAttribute("aria-busy", String(saving));
}

function focusFirst() {
  if (step === "paste") $("mpText").focus();
  else $("mpTitle").focus();
}

function pasteHtml() {
  return `${head("Paste meal CSV")}
    <p class="mp-for">For ${esc(nameOf(pid))}</p>
    <label for="mpText">Include the header and one row per food</label>
    <textarea id="mpText" rows="8" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off"
      aria-describedby="mpError"${error ? ' aria-invalid="true"' : ""} placeholder="date,time,meal_type,food_name,…"></textarea>
    <p class="mp-error" id="mpError" role="alert">${esc(error)}</p>
    <button type="button" class="primary mp-main" data-mp="review">Review meal</button>
    <details class="mp-more"${more ? " open" : ""}><summary>Upload a file or get a template</summary>
      <label>Choose a CSV file<input type="file" id="mpFile" accept=".csv,text/csv"></label>
      <div class="mp-links"><a class="btn" href="/meal-template.csv" download>Download template</a>
        <a class="btn" href="/meal-example.csv" download>Example CSV</a></div>
      <p>One food per row. Use YYYY-MM-DD for the date; the time can be written any usual way (13:00, 1 PM, 1:00pm, 1300). Choose breakfast, lunch, dinner or snack. Enter whole grams and nutrition for the portion eaten.</p>
      <p>Rows with the same date, time and meal type form one meal. Previous CSV imports at that time and meal type are skipped. Check manually logged meals separately.</p>
      <p>Each meal can also be saved as a meal set with its foods, so next time you can just pick it.</p>
    </details>`;
}

// The foods of a set as the pasted file names them, in the set's order.
const setFoods = s => review.entries.find(e => e.id === s.body.csvMeal).body.items.map(it => `${it.name} ${it.g} g`);

function reviewHtml() {
  const { entries, fresh, skipped, plan } = review;
  const isNew = new Set(fresh.map(e => e.id));
  const nPre = plan.foods.length + plan.sets.length;
  const meals = entries.map(({ id, time, body }) => {
    const t = total(body.items);
    return `<li class="mp-meal${isNew.has(id) ? "" : " is-in"}">
      <p class="mp-when"><b>${esc(dayText(body.date))} · ${esc(time)} · ${SLOTS[body.slot]}</b>${isNew.has(id) ? "" : ' <span class="mp-in-tag">Already in</span>'}</p>
      <ul>${body.items.map(it => `<li><span>${esc(it.name)} ${it.count ? "· " + esc(countText(it.count.n, it.count)) + " · " : ""}${it.g} g</span>
        <small>${Math.round(it.kcal)} kcal · ${it.carb} g carbs · ${it.protein} g protein · ${it.fat} g fat</small></li>`).join("")}</ul>
      ${body.items.length > 1 ? `<p class="mp-sum">Total ${t.kcal} kcal · ${t.carb} g carbs · ${t.protein} g protein · ${t.fat} g fat</p>` : ""}
    </li>`;
  }).join("");
  const brandNew = plan.sets.filter(s => !s.was);
  const counted = [brandNew.length && plural(brandNew.length, "meal set"), plan.foods.length && plural(plan.foods.length, "new food")].filter(Boolean).join(" and ");
  const names = [...brandNew, ...plan.foods].map(x => esc(x.body.name));
  const keep = nPre ? `<label class="mp-keep"><input type="checkbox" id="mpKeep"${review.keep ? " checked" : ""}${saving ? " disabled" : ""}>
      <span>Save for next time${counted ? ": " + counted : ""}<small>${[...new Set(names)].join(" · ")}</small></span></label>` : "";
  const same = plan.sets.filter(s => s.was).map(s => {
    const now = review.choices[s.id] || "update";
    const opt = (v, title, sub) => `<label class="mp-keep"><input type="radio" name="mpSet-${s.id}" data-mp-set="${s.id}" value="${v}"${now === v ? " checked" : ""}>
      <span>${title}<small>${sub}</small></span></label>`;
    return `<fieldset class="mp-same"${saving || !review.keep ? " disabled" : ""}>
      <legend>You saved a set from this meal before: ${esc(s.was.name)}</legend>
      ${opt("update", "Update that set", "It gets these foods: " + setFoods(s).map(esc).join(", "))}
      ${opt("keep", "Keep it as it is", "Your meal is logged, the set doesn't change")}
      ${opt("new", "Save as a new set", "For when it's a different meal")}</fieldset>`;
  }).join("");
  const label = saving ? "Saving…" : fresh.length ? `Save ${plural(fresh.length, "meal")}` : "Save meal sets";
  return `${head("Review meals")}
    <p class="mp-for">For ${esc(nameOf(pid))} · ${fresh.length} new · ${skipped.length} already in your log</p>
    <ul class="mp-meals">${meals}</ul>
    ${keep}
    ${same}
    ${plan.reused.length ? `<p class="mp-note">Already in your meal sets, so not saved again: ${plan.reused.map(esc).join(" · ")}.</p>` : ""}
    ${plan.bad.length ? `<p class="mp-note">Not saved as foods (numbers too high per 100 g): ${plan.bad.map(esc).join(", ")}.</p>` : ""}
    ${!fresh.length && !nPre ? '<p class="mp-note">Nothing to save: these meals are already in your log.</p>' : ""}
    <p class="mp-error" role="alert">${esc(error)}</p>
    <div class="mp-actions">
      ${fresh.length || nPre ? `<button type="button" class="primary" data-mp="save"${saving || (!fresh.length && !review.keep) ? " disabled" : ""}>${label}</button>` : ""}
      <button type="button" data-mp="back"${saving ? " disabled" : ""}>Back</button>
    </div>`;
}

function receiptHtml() {
  return `${head("Saved")}
    <p class="mp-for" role="status">${esc(receipt.text)}</p>
    <div class="mp-days">${receipt.days.map(d => `<button type="button" data-mp="day" data-date="${d.date}">${esc(dayText(d.date))} · ${plural(d.count, "meal")}</button>`).join("")}</div>
    <button type="button" class="primary mp-main" data-mp="done">Done</button>`;
}

function refuse(message) {
  error = message;
  draw();
  $("mpText").focus();
}

function check() {
  const data = ctx.data();
  if (!data.ready) return refuse("Your meals are still loading. Try Review again in a moment.");
  let entries;
  try { entries = parseMeals(pastedCsv(text), pid, today()); }
  catch (e) { return refuse(e.message); }
  const { fresh, skipped, days } = reviewOf(entries, data.meals.map(m => m.id));
  // Preset ids are made once, here, so a retry writes the same docs.
  const plan = presetsFrom(entries, data.foods, data.sets, () => doc(ctx.foodsCol).id, Date.now(), data.meals.map(m => m.id));
  review = { entries, fresh, skipped, days, plan, keep: true, choices: {} };
  step = "review";
  error = "";
  draw();
  box.scrollTop = box.firstElementChild.scrollTop = 0;
  $("mpTitle").focus();
}

function back() {
  if (saving) return;
  step = "paste";
  error = "";
  draw();
  $("mpText").focus();
}

async function readFile(input) {
  const file = input.files[0];
  if (!file) return;
  input.value = "";
  const mine = session;
  if (file.size > FILE_MAX) return refuse("Choose a CSV up to 256 KB.");
  let read;
  try { read = await file.text(); }
  catch { if (mine === session) refuse("Couldn't read that file. Try again."); return; }
  if (mine !== session || step !== "paste") return;
  text = read;
  draw();
  check();
}

async function save() {
  if (saving || step !== "review") return;
  const { entries, fresh, plan, days, keep } = review, lib = presetWrites(plan, review.choices);
  if (selfId() !== pid || ctx.who() !== pid) {
    step = "paste";
    shut();
    toast("For changed, so nothing was saved. Switch back to yourself and paste again.", { kind: "info" });
    return;
  }
  if (!navigator.onLine) {
    error = "Importing needs a connection. Your text is kept; Add meal still works offline.";
    draw();
    return;
  }
  const born = life, mine = session, owner = pid;
  saving = true;
  error = "";
  draw();
  $("mpTitle").focus();
  let n;
  try {
    const extra = keep ? [...plan.foods.map(f => ({ ref: doc(ctx.foodsCol, f.id), body: f.body })),
      ...lib.sets.map(s => ({ ref: doc(ctx.setsCol, s.id), body: s.body }))] : [];
    const meals = keep ? linkFoods(fresh, plan.foodOf) : fresh;
    n = await runTransaction(ctx.db, tx => saveNewMeals(tx, meals, id => doc(ctx.mealsCol, id), extra));
  } catch (e) {
    if (born !== life) return;
    console.error("Meal import failed", e);
    saving = false;
    error = e?.code === "permission-denied" ? "That wasn't allowed, so nothing was saved. Reload the app and try again."
      : "Couldn't confirm the save. Check your connection and try again. Meals already saved will be skipped.";
    if (mine === session) { draw(); box.querySelector('[data-mp="save"]')?.focus(); }
    else toast("Those meals didn't save. Your text is kept: open Paste CSV to try again.", { kind: "error" });
    return;
  }
  if (born !== life) return;
  saving = false;
  const message = receiptText({ saved: n, skipped: entries.length - n,
    kcal: n === fresh.length ? days.reduce((sum, d) => sum + d.kcal, 0) : 0, // another phone got in first: the total is unknown
    sets: keep ? lib.added : 0, updated: keep ? lib.updated : 0, foods: keep ? plan.foods.length : 0 });
  // Closed meanwhile, or now showing someone else: say what happened, don't move the page.
  const stay = mine !== session || ctx.who() !== owner;
  if (!stay && n && days.length > 1) {
    receipt = { text: message, days };
    step = "receipt";
    text = "";
    review = null;
    draw();
    $("mpTitle").focus();
    return;
  }
  if (mine === session) shut();
  clearDraft();
  if (!stay && n) ctx.showDay(days[0].date, days[0].ids);
  say(message);
}

// Leaving the several-days receipt: on a day button go there, otherwise just close.
function finish(date) {
  const done = receipt;
  if (!done) return;
  const day = done.days.find(d => d.date === date);
  const stillMine = ctx.who() === pid;
  shut();
  clearDraft();
  if (day && stillMine) ctx.showDay(day.date, day.ids);
  say(done.text);
}

function say(message) {
  const action = backAction();
  toast(message, action ? { action } : undefined);
}
