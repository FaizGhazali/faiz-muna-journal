// Day Review (decision 03): one pop-up from Dearly's daily check-in and from Today, always the signed-in person's own
// day. It shows what's already logged (meals with the same Edit as Meals, weight, exercise, the health check-in, own
// spending), at most two optional questions, and Finish. Finishing writes nothing: no daily record, no "All meals
// logged", no missed-day flag, no zero. A source that couldn't be read says so (and can be tried again); a quiet day
// with every source read is just a quiet day. Records keep their own ids; each one is changed in its own journal.
import { $, esc, today, parse } from "../core/util.js";
import { toast } from "../core/toast.js";
import { handOff, hasReturn } from "../core/returnto.js";
import { reviewDay, reviewPrompts } from "../logic/daily.js";
import { rm } from "../logic/ledger.js";
import { total } from "../logic/meals.js";

let H = null, sheet = null, S = null; // S = { day, skipped, opener, origin } while open (or waiting to reopen)
let reshape = false; // the meal editor changed shape (opened, slot, conflict): draw it fresh
let resume = null; // { day, hash, at }: a detour from the review; coming back to `hash` reopens it once
const RESUME_MS = 60 * 60 * 1000;
const SLOT = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snack" };

/** app.js hooks: self(), read(pid, day) → { meals, health }, ready() → availability, entries(), workouts(), txns(),
 *  txnsState(), healthDays(), runs(); edit = Meals' editor (mealedit.js); open = { meal, weigh, spend, check, run, session }; retry(source). */
export function initDayReview(hooks) {
  H = hooks;
  document.addEventListener("click", (ev) => { const b = ev.target.closest?.("[data-review]"); if (b) { ev.preventDefault(); openDayReview(b); } });
  H.edit.onEditChange(() => { if (sheet?.open) { reshape = true; draw(); } });
  addEventListener("hashchange", () => {
    if (!resume || Date.now() - resume.at > RESUME_MS || (location.hash || "#") !== resume.hash) return;
    const day = resume.day; resume = null;
    setTimeout(() => openDayReview(null, day), 250);
  });
  $("me")?.addEventListener("change", paintButtons);
  addEventListener("hashchange", paintButtons);
}
/** Anything the journals changed: redraw an open review (an open meal edit keeps its own element). */
export function refreshDayReview() { if (sheet?.open) draw(); paintButtons(); }
/** Sign-out or another login: closed, nothing remembered. */
export function resetDayReview() { resume = null; S = null; if (sheet?.open) sheet.close(); }
/** Dearly's button shows only while For is you (Day Review is always your own). */
export function paintButtons() {
  const self = H?.self(), viewed = H?.viewed?.();
  document.querySelectorAll("[data-review-own]").forEach((b) => { b.hidden = !self || (viewed && viewed !== self); });
}

function build() {
  sheet = document.createElement("dialog");
  sheet.className = "gsheet dr-sheet"; sheet.id = "drSheet"; sheet.setAttribute("aria-labelledby", "drTitle");
  sheet.dataset.noHandoff = "";
  sheet.innerHTML = `<div class="gsin"><div id="drBody"></div></div>`;
  document.body.append(sheet);
  const body = () => $("drBody");
  sheet.addEventListener("click", (ev) => {
    if (ev.target === sheet) { if (!H.edit.editingId("review")) sheet.close(); return; }
    if (H.edit.editClick(ev)) return;
    const b = ev.target.closest("button"); if (!b) return;
    const a = b.dataset.dr;
    if (a === "close" || a === "finish") finish(a === "finish");
    else if (a === "skip") { S.skipped.push(b.dataset.k); draw(); body().querySelector("[data-dr=finish]")?.focus(); }
    else if (a === "retry") { H.retry(b.dataset.src); draw(); }
    else if (a) go(a, b.dataset);
  });
  sheet.addEventListener("input", (ev) => H.edit.editInput(ev));
  sheet.addEventListener("change", (ev) => H.edit.editInput(ev));
  sheet.addEventListener("keydown", (ev) => H.edit.editKey(ev));
  sheet.addEventListener("cancel", (ev) => { if (H.edit.editingId("review")) ev.preventDefault(); }); // Escape closes the meal edit first
  sheet.addEventListener("close", () => { if (!sheet.dataset.leaving && S?.opener?.isConnected) S.opener.focus({ preventScroll: true }); delete sheet.dataset.leaving; });
}

export function openDayReview(opener = document.activeElement, day = today()) {
  if (!H?.self()) return;
  if (!sheet) build();
  if (sheet.open) return;
  if ([...document.querySelectorAll("dialog[open]")].length) return; // never over another sheet
  S = { day: day <= today() ? day : today(), skipped: [], opener, origin: location.hash || "#" };
  draw();
  sheet.showModal();
  $("drTitle")?.focus();
}

function finish(done) {
  if (H.edit.editingId("review")) { toast("Save or cancel the meal you're changing first.", { kind: "error" }); return; }
  sheet.close();
  if (done) toast("Review done. Anything you didn't fill in is left as it was.");
}

// ---------- drawing ----------
const stateOf = (s) => (s === "failed" ? "failed" : s === "loading" ? "loading" : s === "cached" ? "cached" : "ready");
function draw() {
  if (!S) return;
  const self = H.self(), day = S.day, a = H.ready(), r = H.read(self, day);
  const txnState = H.txnsState();
  const review = reviewDay({ self, day, meals: r.meals, entries: H.entries(), workouts: H.workouts(), health: r.health, txns: H.txns() });
  const prompts = reviewPrompts({ day, review, healthDays: H.healthDays(), self, runs: day === today() ? H.runs() : [], ready: a, skipped: S.skipped });
  const label = day === today() ? "Today" : parse(day).toLocaleDateString(undefined, { weekday: "long" });
  const date = parse(day).toLocaleDateString(undefined, { day: "numeric", month: "long" });
  const editing = H.edit.editingId("review");
  const old = $("drBody").querySelector("[data-medit]"), focus = old?.contains(document.activeElement) ? document.activeElement : null;
  old?.remove();
  $("drBody").innerHTML = `<div class="fs-head"><h3 id="drTitle" tabindex="-1">Day review</h3><button type="button" class="mini" data-dr="close">Close</button></div>
    <p class="note">${esc(label)}, ${esc(date)} · only your own records. Finishing saves nothing, so skip anything you like.</p>
    ${prompts.length ? `<div class="dr-asks">${prompts.map(promptHtml).join("")}</div>` : ""}
    ${section("Meals", "meals", a.meals, review.meals.length ? `${review.kcal} kcal${review.unweighed ? " · some without grams" : ""}` : "", mealsHtml(review, editing), "Add a meal", "meal")}
    ${section("Weight", "weight", a.entries, "", review.weight ? `<p class="dr-line"><b>${review.weight} kg</b></p>` : empty("No weight today."), review.weight ? "" : "Log weight", "weigh")}
    ${section("Exercise", "workouts", a.workouts, "", exerciseHtml(review), "Add a workout", "run")}
    ${section("Health check-in", "health", a.health, "", healthHtml(review.health), review.health ? "Change check-in" : "Check in", "check")}
    ${section("Spending", "spend", stateOf(txnState), review.spend.length ? rm(review.spendSen) : "", spendHtml(review), "Add spending", "spend")}
    <div class="actions dr-end"><button type="button" class="primary" data-dr="finish">Finish review</button></div>`;
  const slot = $("drBody").querySelector("[data-medit-slot]");
  if (slot) {
    if (old && old.dataset.medit === slot.dataset.meditSlot && !reshape) { slot.replaceWith(old); focus?.focus({ preventScroll: true }); }
    else slot.outerHTML = H.edit.editHtml();
  }
  reshape = false;
}
const empty = (t) => `<p class="note dr-empty">${t}</p>`;
function section(title, src, state, sum, html, add, act) {
  const st = stateOf(state);
  const inner = st === "failed" ? `<p class="dr-warn" role="status">Couldn't read your ${title.toLowerCase()} just now, so it isn't shown. That doesn't mean there's nothing. <button type="button" class="mini" data-dr="retry" data-src="${src}">Try again</button></p>`
    : st === "loading" ? `<p class="note" aria-busy="true">Loading…</p>`
    : `${st === "cached" ? `<p class="note">Offline: what this phone last saw.</p>` : ""}${html}`;
  return `<section class="dr-sec" aria-label="${esc(title)}"><div class="dr-head"><h4>${esc(title)}</h4>${sum && st !== "failed" && st !== "loading" ? `<span class="dr-sum">${esc(sum)}</span>` : ""}</div>
    ${inner}${add && st !== "failed" ? `<button type="button" class="mini dr-add" data-dr="${act}">${esc(add)}</button>` : ""}</section>`;
}
function mealsHtml(review, editing) {
  // A meal being changed that's gone (deleted on another phone) keeps its editor, which says so, until it's closed.
  const lost = editing && !review.meals.some((m) => m.id === editing) ? `<div data-medit-slot="${esc(editing)}"></div>` : "";
  if (!review.meals.length) return empty("No meals logged.") + lost;
  return `<ul class="dr-rows">${review.meals.map((m) => editing === m.id ? `<li><div data-medit-slot="${esc(m.id)}"></div></li>`
    : `<li class="dr-row" data-mrow="${esc(m.id)}"><span><b>${esc(SLOT[m.slot] || m.slot)} · ${esc(m.name)}</b><small>${esc((m.items || []).map((x) => `${x.name} ${x.g} g`).join(" · ") || "No grams yet")}</small></span>
      <span class="dr-k">${m.items?.length ? `${total(m.items).kcal} kcal` : ""}</span>
      ${H.edit.canEditMeal(m) ? `<button type="button" class="mini" data-me-open="${esc(m.id)}" data-host="review" aria-label="Edit ${esc(m.name)}">Edit</button>` : ""}</li>`).join("")}</ul>${lost}`;
}
function exerciseHtml(review) {
  const rows = review.workouts.map((w) => `${w.km ? `${w.km} km ` : ""}${{ run: "run", runwalk: "run-walk", walk: "walk", cross: "cross training", strength: "strength" }[w.kind] || "workout"}${w.secs ? ` · ${Math.round(w.secs / 60)} min` : ""}`);
  if (review.entryRun) rows.push(`${review.entryRun.km ? `${review.entryRun.km} km ` : ""}run (from the weight form)`);
  return rows.length ? `<ul class="dr-rows">${rows.map((t) => `<li class="dr-row"><span><b>${esc(t)}</b></span></li>`).join("")}</ul>` : empty("No workout logged.");
}
function healthHtml(h) {
  if (!h) return empty("No check-in today.");
  const bits = [];
  if (h.sleepMin != null) bits.push(`Sleep ${Math.floor(h.sleepMin / 60)} h ${h.sleepMin % 60} m`);
  if (h.sleepQuality != null) bits.push(`Sleep quality ${h.sleepQuality}/5`);
  if (h.energy != null) bits.push(`Energy ${h.energy}/5`);
  if (h.hunger != null) bits.push(`Hunger ${h.hunger}/5`);
  if (h.waterMl != null) bits.push(`Water ${h.waterMl} mL`);
  if (h.steps != null) bits.push(`${h.steps} steps`);
  if (h.restDay) bits.push("No exercise this day");
  return `<p class="dr-line">${esc(bits.join(" · ") || "Checked in")}</p>`;
}
function spendHtml(review) {
  if (!review.spend.length) return empty("No spending of yours today.");
  return `<ul class="dr-rows">${review.spend.map((t) => `<li class="dr-row"><span><b>${esc(t.merchant || t.raw || "Spending")}</b>${t.source && t.source !== "manual" ? `<small>From an import · change it in Ledger</small>` : ""}</span><span class="dr-k">${rm(t.amountSen)}</span></li>`).join("")}</ul>`;
}
function promptHtml(p) {
  const text = p.kind === "check" ? "You've been checking in lately. A quick one for today?" : `Planned for today: ${esc(p.session.title)}. Did you do it?`;
  const go = p.kind === "check" ? `<button type="button" class="primary" data-dr="check">Check in</button>` : `<button type="button" class="primary" data-dr="run" data-session="${esc(p.session.id)}">Log what I did</button>`;
  return `<div class="dr-ask" role="group"><p>${text}</p><div class="btns">${go}<button type="button" data-dr="skip" data-k="${esc(p.key)}">Skip</button></div></div>`;
}

// ---------- leaving to add something (the review comes back when you do) ----------
function go(act, data) {
  if (H.edit.editingId("review")) { toast("Save or cancel the meal you're changing first.", { kind: "error" }); return; }
  const self = H.self(), day = S.day, origin = S.origin, O = H.open, opener = S.opener;
  sheet.dataset.leaving = "1";
  sheet.close();
  if (act === "check") { // a sheet on this page: when it closes, the review opens again
    O.check({ person: self, date: day, opener, origin });
    const ci = $("ciSheet");
    ci?.addEventListener("close", () => setTimeout(() => { if (location.hash === origin || (location.hash || "#") === origin) openDayReview(opener, day); }, 150), { once: true });
    return;
  }
  resume = { day, hash: origin, at: Date.now() };
  const back = hasReturn() ? null : origin;
  if (act === "meal") return void O.meal(self, day, back);
  if (act === "weigh") return void O.weigh(self, day, back);
  if (back) handOff(back);
  if (act === "spend") O.spend({});
  if (act === "run") data.session ? O.session(data.session) : O.run(day);
}
