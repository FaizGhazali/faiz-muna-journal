// First run for one person (onboarding, handoff 01): their name, then one optional place to start. Nothing about the
// other person, no health numbers, no starting weight: those come later, where they're used. Saves only the signed-in
// person's own prefs/{id} (profile.name + interest) through the `save` hook (shell/prefs.js saveProfile), and waits for
// the database's real answer before the journal opens. A refused save keeps the name and choice and offers Retry.
import { $, esc } from "../core/util.js";
import { spot } from "../core/spots.js";
import { cleanName, cleanInterest, NAME_MAX } from "../logic/onboarding.js";

// The five journals (wheel ids), in the order offered. Money first: the commonest first job is "where did lunch go".
export const STARTS = [
// `intro` is the one line shown on arrival there (a toast, never a tour).
  { id: "ledger", name: "Ledger", line: "Spending, bills and cards", intro: "Add your card or a cash wallet first, then what you spent." },
  { id: "meals", name: "Meals", line: "What you eat", intro: "Pick a meal and add what was on the plate." },
  { id: "weight", name: "Grow", line: "Weight, habits and running", intro: "My day shows your next step; Health is where weight and BMI go." },
  { id: "diary", name: "Dearly", line: "Your diary", intro: "Write a few lines about today. Both of you can read it; only you can change it." },
  { id: "stocky", name: "Stocky", line: "Groceries at home", intro: "Add what's at home, and what to buy goes on the list." },
];

let h = { save: null, done: null };
// What's been typed and picked: kept through Back, a refused save and redraws; cleared on sign-out (resetSetup).
let st = fresh();
function fresh() { return { step: "name", name: "", pick: null, busy: false, msg: "", retry: false, conflict: null }; }

export function initSetup(hooks) {
  h = { ...h, ...hooks };
  const form = $("setupForm");
  form.addEventListener("submit", (ev) => { ev.preventDefault(); if (st.step === "name") toInterest(); else submit(st.pick); });
  form.addEventListener("input", (ev) => { if (ev.target.id === "suName") { st.name = ev.target.value; if (st.msg) { st.msg = ""; paintMsg(); } } });
  form.addEventListener("click", onClick);
  form.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && st.step === "interest" && !st.busy) { ev.preventDefault(); back(); } });
}

// Show the first step (app.js calls it once the person is confirmed to have no name yet).
export function buildSetup() {
  if (st.busy) return;
  paint();
  focusFirst();
}
// Signed out or another person: forget the draft so nothing carries over.
export function resetSetup() { st = fresh(); }
export const setupBusy = () => st.busy;

function onClick(ev) {
  const b = ev.target.closest("button[data-su]"); if (!b || st.busy) return;
  const a = b.dataset.su;
  if (a === "pick") { st.pick = st.pick === b.dataset.id ? null : b.dataset.id; st.msg = ""; st.retry = false; paint(); $("setupForm").querySelector(`[data-id="${b.dataset.id}"]`)?.focus(); }
  if (a === "back") back();
  if (a === "skip") submit(null);
  if (a === "keep") { st.name = st.conflict; st.conflict = null; submit(st.pick, { force: true }); }
  if (a === "replace") { st.conflict = null; submit(st.pick, { force: true }); }
}

function toInterest() {
  const name = cleanName(st.name);
  if (!name) { st.msg = "Type the name you'd like the journal to use."; paintMsg(); $("suName")?.setAttribute("aria-invalid", "true"); $("suName")?.focus(); return; }
  st.name = name; st.step = "interest"; st.msg = ""; st.retry = false;
  paint();
  focusFirst();
}
function back() { st.step = "name"; st.msg = ""; st.retry = false; st.conflict = null; paint(); focusFirst(); }

// Save the name and the choice together (Skip = no choice). Both buttons are locked while it's on its way.
async function submit(pick, { force = false } = {}) {
  if (st.busy || !h.save) return;
  const name = cleanName(st.name);
  if (!name) { back(); return; }
  st.busy = true; st.msg = ""; paint();
  let res;
  try { res = await h.save({ profile: { name }, interest: cleanInterest(pick) }, { guardName: !force }); }
  catch (e) {
    st.busy = false; st.retry = true;
    st.msg = e?.code === "permission-denied" ? "That wasn't allowed, so nothing was saved. Reload the app, then try again." : "That didn't save. Your name and choice are still here.";
    paint(); $("setupForm").querySelector("[data-retry]")?.focus();
    return;
  }
  st.busy = false;
  if (res?.conflict) { st.conflict = res.conflict; paint(); $("setupForm").querySelector("[data-su=keep]")?.focus(); return; }
  const out = { name, interest: cleanInterest(pick) };
  st = fresh();
  try { h.done?.(out); } catch (e) { console.error("Opening the journal after setup failed", e); }
}

function focusFirst() {
  requestAnimationFrame(() => {
    if (st.step === "name") $("suName")?.focus();
    else ($("setupForm").querySelector('[data-su=pick][aria-pressed="true"]') || $("setupForm").querySelector("[data-su=pick]"))?.focus();
  });
}
function paintMsg() { const m = $("suMsg"); if (m) m.textContent = st.msg; }

function paint() {
  const body = $("setupBody"), busy = st.busy ? " disabled" : "";
  if (st.step === "name") {
    body.innerHTML = `<div class="su-art" aria-hidden="true">${STARTS.map((s) => spot(s.id)).join("")}</div>
      <h1 id="suTitle">What should we call you?</h1>
      <p class="note">Just your name to begin. The other person adds theirs when they sign in with their own password.</p>
      <label for="suName">Your name<input id="suName" type="text" autocomplete="given-name" maxlength="${NAME_MAX}" value="${esc(st.name)}" aria-describedby="suMsg"></label>
      <p class="note err" id="suMsg" role="alert">${esc(st.msg)}</p>
      <div class="actions"><button type="submit" class="primary">Continue</button></div>`;
    return;
  }
  const picked = STARTS.find((s) => s.id === st.pick);
  const main = st.retry ? "Retry" : picked ? `Open ${picked.name}` : "Continue";
  body.innerHTML = `<h1 id="suTitle">Where shall we start, ${esc(cleanName(st.name))}?</h1>
    <p class="note">Pick one if you like, or skip. Every journal stays open to you from the round button, and you can change this later in Settings.</p>
    <div class="su-picks" role="group" aria-labelledby="suTitle">${STARTS.map((s) => `<button type="button" class="su-pick" data-su="pick" data-id="${s.id}" aria-pressed="${s.id === st.pick}"${busy}>
      <span class="su-spot" aria-hidden="true">${spot(s.id)}</span><span class="su-txt"><b>${esc(s.name)}</b><small>${esc(s.line)}</small></span></button>`).join("")}</div>
    ${st.conflict ? `<div class="su-clash" role="alert"><p>This account is already called <b>${esc(st.conflict)}</b> on another phone.</p>
      <div class="actions"><button type="button" class="primary" data-su="keep">Keep ${esc(st.conflict)}</button><button type="button" data-su="replace">Use ${esc(cleanName(st.name))}</button></div></div>` : ""}
    <p class="note err" id="suMsg" role="alert">${esc(st.msg)}</p>
    <div class="actions">
      <button type="submit" class="primary"${st.retry ? " data-retry" : ""}${busy || (!picked && !st.retry) ? " disabled" : ""}>${st.busy ? "Saving…" : esc(main)}</button>
      <button type="button" data-su="skip"${busy}>Skip</button>
      <button type="button" class="link" data-su="back"${busy}>Back</button>
    </div>`;
}
