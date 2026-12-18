// The "Write today's entry" form: weight, a COROS run picture (read by readRunPicture() in coros.js: Gemini, else this
// phone), a note. Only the numbers are saved (with laps and heart-rate zones when Gemini read them); the picture
// is never kept (decided 16 Dec 2026). Older entries may still link a picture in OneDrive (run.pic), kept on edit.
// One entry per person per day (entries/{person}_{date}); saving again that day fills in only what was typed.
// Also the Edit / Delete buttons in the feed (drawn by weightui.js).
import { doc, setDoc, deleteDoc } from "../../core/fs.js";
import { clock, toSecs, maxHr } from "../../logic/fitness.js";
import { ageOn } from "../../logic/runweight.js";
import { readRunFile, FIT_ACCEPT } from "./coros.js";
import { dropHeld } from "../../shell/onedrive.js";
import { toast } from "../../core/toast.js";
import { isMood } from "../../logic/mood.js";
import { r1 } from "../../logic/bmi.js";
import { reviewBody, LEVELS } from "../../logic/bodyReview.js";
import { entryBody } from "../../logic/grow.js";
import { confirmDelete } from "../../core/confirm.js";
import { canEdit } from "../../core/owner.js";
import { $, esc, parse, today, fmt } from "../../core/util.js";
import { handOff } from "../../core/returnto.js";
import { initScaleForm, showScale, readScaleBoxes, saveOffer, scaleBusy } from "./scaleform.js"; // the smart scale's report

let entriesCol, people = () => [], entries = () => [], commit, token = null;
let editingId = null; // the entry being edited, or null for a new one
let runExtra = null; // numbers from the picture that have no box in the form (cadence, power, laps, zones, ...)
let runLink = null; // run.pic of the entry being edited (an older entry whose picture is in OneDrive)

export function initEntryForm(opts) {
  ({ entriesCol, people, entries, commit, token = null } = opts);
  $("runFile").accept = `image/*,${FIT_ACCEPT}`; // a run picture or the watch's .fit file
  $("runPick").addEventListener("click", () => $("runFile").click());
  $("runRemove").addEventListener("click", () => { showRun(null); $("runMsg").textContent = ""; });
  $("runFile").addEventListener("change", readPicture);
  $("form").addEventListener("submit", save);
  $("cancelEdit").addEventListener("click", () => { resetForm(); $("formMsg").textContent = ""; });
  $("feed").addEventListener("click", feedClick);
  dropHeld("run"); // run pictures are no longer kept: any still waiting on this phone for OneDrive go
  initScaleForm({ token, people, editing: () => !!editingId });
}

// The person radio buttons, once the people are known. Each person writes only their own entries, so once
// someone is signed in it's just them and the Who row hides.
export function setPeople(all) {
  const list = all.filter((p) => canEdit(p.id));
  $("who").closest(".lbl").hidden = list.length < 2;
  $("who").innerHTML = list.map((p, i) => `<input type="radio" name="person" id="person-${p.id}" value="${p.id}"${i ? "" : " checked"}><label for="person-${p.id}">${esc(p.name)}</label>`).join("");
  resetForm();
}

// ---------- the run boxes. Paces and time are typed as 9:29 and 40:37. ----------
const RUN_NUMS = ["km", "hr", "hrMax", "hrr", "load"], RUN_TIMES = ["secs", "pace", "effort"];
function showRun(run) {
  $("runFields").hidden = !run;
  $("runPick").textContent = run ? "Use another file or picture" : "Add run file or picture";
  runExtra = null; runLink = run?.pic ?? null;
  cloudLine();
  if (!run) return;
  RUN_NUMS.forEach((k) => { $("run-" + k).value = run[k] ?? ""; });
  // A .fit file never has these two: say so in the empty box, so it doesn't look like a failed read.
  ["hrr", "load"].forEach((k) => { $("run-" + k).placeholder = run.via === "fit" && run[k] == null ? "Not in the file" : ""; });
  RUN_TIMES.forEach((k) => { $("run-" + k).value = run[k] ? clock(run[k]) : ""; });
  // Kept as read (no box for them). A .fit file's charts and route stay with Running's workouts, not here.
  runExtra = Object.fromEntries(EXTRA.map((k) => [k, run[k]]));
}
const EXTRA = ["cadence", "cadenceMax", "steps", "stride", "power", "powerMax", "ground", "vo", "vratio", "kcal", "best", "top", "hrMin", "ascent", "descent", "temp", "splits", "zones", "zoneMax", "time", "device", "via"];
// An older entry's picture kept in OneDrive, linked under the picture button (new pictures aren't kept).
function cloudLine() {
  const el = $("runCloud");
  el.hidden = !runLink?.url;
  el.innerHTML = runLink?.url ? `This run's picture is in your OneDrive: <a href="${esc(runLink.url)}" target="_blank" rel="noopener">${esc(runLink.name)}</a>` : "";
}
// Returns { run } from the boxes, or { error } with what to fix.
function readRun() {
  const run = { source: "coros" }, lim = { km: [0.1, 100], hr: [60, 220], hrMax: [100, 220], hrr: [1, 120], load: [1, 2000] };
  for (const k of RUN_NUMS) {
    const v = $("run-" + k).value.trim(); if (v === "") continue;
    const n = Number(v);
    if (!(n >= lim[k][0] && n <= lim[k][1])) return { error: `Check the run's ${$("run-" + k).labels[0].firstChild.textContent.toLowerCase()}.` };
    run[k] = k === "km" ? Math.round(n * 100) / 100 : Math.round(n);
  }
  for (const k of RUN_TIMES) {
    const v = $("run-" + k).value.trim(); if (v === "") continue;
    const n = toSecs(v);
    if (!n) return { error: k === "secs" ? "Write the run time like 40:37." : "Write the pace like 9:29." };
    run[k] = n;
  }
  if (!run.km || !run.secs || !run.hr) return { error: "The run needs a distance, a time and an average heart rate." };
  Object.entries(runExtra || {}).forEach(([k, v]) => { if (typeof v === "number" || (typeof v === "string" && v) || (Array.isArray(v) && v.length)) run[k] = v; });
  return { run };
}
// The person's max heart rate (age, or the highest their runs have seen): heart-rate zones from a .fit file use it.
function personMaxHr() {
  const pid = selectedPerson(), p = people().find((x) => x.id === pid);
  return maxHr(p?.born ? ageOn(p.born, today())?.years : p?.age, entries().filter((e) => e.person === pid && e.run).map((e) => e.run));
}
// The watch's .fit file (exact, read here) or a COROS run picture (Gemini, else this phone).
async function readPicture() {
  const file = $("runFile").files[0], msg = $("runMsg"), bar = $("runBar");
  if (!file) return;
  msg.textContent = "Reading it…";
  bar.hidden = false; bar.removeAttribute("value"); $("runPick").disabled = true;
  try {
    const { read, by } = await readRunFile(file, { token, hrMax: personMaxHr(), onProgress: (v) => {
      if (v === null) { bar.removeAttribute("value"); msg.textContent = "Gemini is reading the picture…"; }
      else { bar.value = v; msg.textContent = "Reading the picture on this phone. This can take a minute…"; }
    } });
    if (!read.km && !read.secs && !read.hr) { msg.textContent = by === "fit" ? "That file has no run in it." : "That doesn't look like a COROS run picture. Share the run from the COROS app and try again."; return; }
    const { date, sport, series, route, elapsed, ...run } = read;
    if (by === "fit") run.via = "fit";
    showRun(run); // a new read: an older picture's OneDrive link no longer goes with these numbers
    if (date && date <= today() && !editingId) $("date").value = date;
    const missing = !run.km || !run.secs || !run.hr;
    msg.textContent = by === "fit" ? `Done: read from your watch's file, so the numbers are exact${run.splits ? `, with ${run.splits.length} laps` : ""}. Training load and HR recovery aren't in the file. The file isn't kept.`
      : `${missing ? "Some numbers couldn't be read. Fill them in below" : "Done. Check the numbers below"}, then save.${by === "phone" ? " (Read on this phone: check them closely.)" : ""} The picture isn't kept.`;
  } catch (e) {
    msg.textContent = e.message === "small" ? "That picture is too small to read. Use the full picture shared from the COROS app."
      : e.message === "not-fit" ? "That isn't a .fit file or a run picture. In the COROS app, open the run, tap Share, then Export data (.fit)."
      : e.message === "damaged" ? "That .fit file is damaged or cut short. Export it again from the COROS app."
      : navigator.onLine ? "That couldn't be read. Try again." : "The picture reader needs the internet the first time. Try again when you're online.";
  } finally { $("runFile").value = ""; bar.hidden = true; $("runPick").disabled = false; } // the file is let go here
}

// ---------- new / edit ----------
function selectedPerson() { return document.querySelector("input[name=person]:checked")?.value; }
export function resetForm() {
  editingId = null;
  $("form").reset();
  showRun(null);
  $("runMsg").textContent = "";
  showScale(null);
  $("scaleMsg").textContent = "";
  $("date").value = today();
  try { const last = localStorage.getItem("journal-person"); if (last && $("person-" + last)) $("person-" + last).checked = true; } catch (_) {}
  $("formTitle").textContent = "Write today's entry";
  $("save").textContent = "Save entry";
  $("cancelEdit").hidden = true;
}
function startEdit(id) {
  const e = entries().find((x) => x.id === id); if (!e || !canEdit(e.person)) return;
  editingId = id;
  $("person-" + e.person).checked = true;
  $("date").value = e.date;
  $("weight").value = typeof e.weight === "number" ? e.weight : "";
  showRun(e.run || null);
  $("runMsg").textContent = "";
  showScale(e.body || null);
  $("scaleMsg").textContent = "";
  $("note").value = e.note || "";
  $("formTitle").textContent = "Edit entry";
  $("save").textContent = "Save changes";
  $("cancelEdit").hidden = false;
  $("formMsg").textContent = "";
  $("formPanel").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function confirmMeasurements(issues) {
  const dialog = document.createElement("dialog");
  dialog.className = "gsheet body-review";
  dialog.setAttribute("aria-labelledby", "review-title");
  dialog.innerHTML = `<form method="dialog" class="gsin">
    <h2 id="review-title">Check your measurements</h2>
    <p>Check the date, decimal point and units. These flags help catch entry errors. They don’t diagnose health problems.</p>
    <ul>${issues.map(i => `<li><b class="body-flag flag-${i.level}">${LEVELS[i.level]}</b> ${esc(i.text)}</li>`).join("")}</ul>
    <div class="actions"><button class="primary" autofocus value="edit">Correct entry</button>
    <button class="mini" value="confirm">Confirm anyway</button></div></form>`;
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.addEventListener("click", ev => { if (ev.target === dialog) dialog.close(); });
    dialog.addEventListener("close", () => {
      const confirmed = dialog.returnValue === "confirm";
      dialog.remove();
      if (!confirmed) {
        const k = issues[0].focus;
        const el = k === "weight" ? $("weight") : $("sc-"+k) || $("sc-"+k+"-kg") || $("weight");
        const fold = el.closest("details");
        if (fold) fold.open = true;
        el.focus();
      }
      resolve(confirmed);
    }, { once:true });
    dialog.showModal();
  });
}

async function save(ev) {
  ev.preventDefault();
  if ($("save").disabled) return;
  const all = entries(), msg = $("formMsg"), person = selectedPerson(), date = $("date").value;
  const ws = $("weight").value.trim(), note = $("note").value.trim();
  const weight = ws === "" ? null : r1(Number(ws));
  const typed = $("runFields").hidden ? {} : readRun();
  if (!person || !canEdit(person)) { msg.textContent = "You can only write your own entries."; return; }
  if (!date) { msg.textContent = "Pick a date for this entry."; return; }
  if ($("weight").validity.badInput || (weight !== null && !(Number(ws) >= 30 && Number(ws) <= 250))) { msg.textContent = "Enter a weight between 30 and 250 kg."; return; }
  if (typed.error) { msg.textContent = typed.error; return; }
  const scale = readScaleBoxes(weight);
  if (scale.error) { msg.textContent = scale.error; return; }
  const id = `${person}_${date}`, existing = all.find((e) => e.id === id), wasEditing = editingId;
  // A new entry on a day that already has one fills in only what was typed, so nothing written earlier is lost;
  // the mood (rated on its own card) and anything else on the day always stay (entryBody in logic/grow.js).
  const was = wasEditing ? all.find((e) => e.id === wasEditing) || {} : existing || {};
  if (typed.run && was.run?.pic && runLink) typed.run.pic = was.run.pic; // an older picture link: the boxes don't hold it, so carry it over
  const body = entryBody({ person, date, was, typed: { weight: weight ?? undefined, run: typed.run, body: scale.body, note }, editing: !!wasEditing, now: Date.now() });
  if (!body) { msg.textContent = "Add a weight, a run, a scale report or a note first."; return; }
  if (body.mood != null && !isMood(body.mood)) delete body.mood;
  $("save").disabled = true;
  const profile = people().find(p => p.id === person);
  const issues = reviewBody(body, all, { saving:true, original:was, cm:scale.profile?.cm ?? profile?.cm });
  if (issues.length) {
    const confirmed = await confirmMeasurements(issues);
    if (!confirmed || !canEdit(person) || selectedPerson() !== person || $("date").value !== date || wasEditing !== editingId) {
      $("save").disabled = false;
      msg.textContent = "Nothing saved. Check your entry and save again.";
      return;
    }
  }
  const who = profile.name;
  const done = `${existing || wasEditing ? "Updated" : "Saved"} ${who}'s entry for ${fmt(date, { day: "numeric", month: "short" })}.`;
  try { await commit(() => setDoc(doc(entriesCol, id), body), done); } catch (_) { $("save").disabled = false; return; }
  if (wasEditing && wasEditing !== id) await commit(() => deleteDoc(doc(entriesCol, wasEditing)));
  const profiled = await saveOffer(scale.profile); // height / sex from the report, only when ticked (your own profile)
  if (profiled === false) toast("Your entry saved, but your profile couldn't be updated. Change it in Settings, My profile.", { kind: "error" });
  try { localStorage.setItem("journal-person", person); } catch (_) {}
  resetForm();
  msg.textContent = done;
  $("save").disabled = false;
}

// Opens the form on Health for one person's day (their own), coming back to `back` once saved (Baseline's check-in).
// An entry already being typed or edited is never replaced: the form just comes into view and says so. Saving a new
// entry on a day that has one fills in only what was typed (entryBody), so the day's mood and the rest stay.
export function openEntryFor(person, date, back) {
  const busy = !!editingId || !!$("weight").value.trim() || !!$("note").value.trim() || !$("runFields").hidden || scaleBusy();
  if (!busy && canEdit(person) && $("person-" + person)) { resetForm(); $("person-" + person).checked = true; $("date").value = date && date <= today() ? date : today(); }
  if (back) handOff(back);
  const go = () => {
    $("formPanel").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    $("weight").focus({ preventScroll: true });
    if (busy) $("formMsg").textContent = "Finish or cancel the entry you started, then add this one.";
  };
  if (location.hash === "#health") go(); else { location.hash = "#health"; setTimeout(go, 120); }
  return !busy;
}

// ---------- Edit / Delete in the feed ----------
async function feedClick(ev) {
  const b = ev.target.closest("button[data-act]"); if (!b) return;
  const act = b.dataset.act, id = b.dataset.id;
  if (act === "edit") startEdit(id);
  if (act === "del") {
    const e = entries().find((x) => x.id === id); if (!e || !canEdit(e.person)) return;
    const p = people().find((x) => x.id === e.person);
    const what = [typeof e.weight === "number" && "weight", (e.run || typeof e.minutes === "number") && "exercise", e.body && "scale reading", e.mood && "mood", e.note && "note"].filter(Boolean);
    const ok = await confirmDelete({ title: `Delete ${p ? `${p.name}'s` : "this"} entry for ${parse(e.date).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}?`, yes: "Delete entry",
      body: what.length ? `<p>The day's ${esc(what.join(", ").replace(/, ([^,]*)$/, " and $1"))} go${what.length === 1 ? "es" : ""} with it.</p>` : "" });
    if (!ok) return;
    if (editingId === id) resetForm();
    await commit(() => deleteDoc(doc(entriesCol, id)));
  }
}
