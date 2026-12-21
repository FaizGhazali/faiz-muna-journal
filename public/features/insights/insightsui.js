// Insights (decision 05, handoff docs/implementation-handoffs/05-insights): Dearly's Weekly reflection (#dyWeek, inside the
// daily check-in under the hero) and the one-line contextual cards on Grow's Baseline, Ledger and Today.
// - Everything is worked out from the journals' own records through hooks from app.js (logic/insights.js); nothing
//   derived is stored. Each card says its dates, how it was counted, what's missing and opens the records behind it.
// - The signed-in person's own week only (selfId). On the other person's Dearly page only a share they addressed to you.
// - Writes: only your own prefs/{you}.insights (muted cards, one optional share) through saveInsights (a transaction),
//   and a plan through the Calendar's own editor (explicit Save). Mood's reflection card (#reflectCard) stays separate.
import { $, esc, fmt, today, addDays } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { toast } from "../../core/toast.js";
import { confirmDelete } from "../../core/confirm.js";
import { handOff, hasReturn } from "../../core/returnto.js";
import { rm } from "../../logic/ledger.js";
import { patternsHtml } from "../grow/bedroom.js";
import { sleepText } from "../../logic/baseline.js";
import {
  editions, latestSunday, buildWeek, beforePayday, contextFindings, rankContext, noteSeen, pruneKeys, shareChoices,
  buildShare, cleanInsights, cleanShare, sameShare, CATEGORY_NAMES, MIN_NIGHTS,
} from "../../logic/insights.js";

let H = null;
let gen = 0, queued = false;
let sel = null; // the Sunday picked in the archive (null = the latest), in memory only
let openCat = null; // the card whose "How we calculated this" is open
let draft = null; // sharing: { picks: [], step: "choose" | "preview", preview, base, busy, msg }
let muteDraft = null; // { muted: [] } while "Cards elsewhere" is open
let planned = {}; // Sunday → the plan saved from it this session (Edit your plan opens it by id)
let mem = {}; // dismissed / seen keys when this phone's storage can't be used

const SRC_NAME = { health: "health records", workouts: "workouts", ledger: "spending", meals: "meals", diary: "Dearly entries" };
const SRC_OF = { sleep: "health", progress: "workouts", money: "ledger", food: "meals", memory: "diary" };
const CHAPTER = { sleep: "Grow", progress: "Grow", money: "Ledger", food: "Meals", memory: "Dearly" };
const KIND = { run: ["run", "runs"], runwalk: ["run-walk", "run-walks"], walk: ["walk", "walks"] };
const SLOT = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snack" };
// "13 Dec", "13–19 Dec 2026", "27 Dec 2026 – 2 Jan 2027": day first whatever the phone's language, like the rest of Dearly.
const mon = (d) => fmt(d, { month: "short" });
const short = (d) => `${Number(d.slice(8, 10))} ${mon(d)}`;
const range = (a, b) => (a.slice(0, 4) !== b.slice(0, 4) ? `${short(a)} ${a.slice(0, 4)} – ${short(b)} ${b.slice(0, 4)}`
  : a.slice(0, 7) !== b.slice(0, 7) ? `${short(a)} – ${short(b)} ${b.slice(0, 4)}` : `${Number(a.slice(8, 10))}–${short(b)} ${b.slice(0, 4)}`);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const shownEl = (id) => { const el = $(id); return !!el && !!el.offsetParent; };

// ---------- lifecycle ----------
/** hooks: self(), viewed(), nameOf(pid), household() → [ids], sources() → the signed-in person's own readers,
 *  loadedFrom(), payday(), prefs() → insightsPrefs(), docs() → profileDocs(), save(change, opts), openHealth(date, btn),
 *  openMeals(pid, date, back), plan({ id, date, btn, done }), retry(source) */
export function initInsights(hooks) {
  H = hooks;
  const host = $("dyWeek");
  if (host) {
    host.addEventListener("click", onClick);
    host.addEventListener("change", onChange);
    host.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      if (draft && !draft.busy) { ev.preventDefault(); draft = null; paint(); host.querySelector('[data-ins="share"]')?.focus(); }
      else if (muteDraft) { ev.preventDefault(); muteDraft = null; paint(); host.querySelector('[data-ins="mute"]')?.focus(); }
      else if (openCat) { ev.preventDefault(); const c = openCat; openCat = null; paint(); host.querySelector(`[data-ins="how"][data-cat="${c}"]`)?.focus(); }
    });
  }
  for (const id of ["ledgerInsight"]) $(id)?.addEventListener("click", ctxClick);
  addEventListener("hashchange", () => setTimeout(refreshInsights, 0));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshInsights(); }); // a new day, back from the background
}
/** Any source, the prefs or the For switch changed: redraw what's on screen (coalesced). */
export function refreshInsights() {
  if (!H || queued) return;
  queued = true;
  const my = gen;
  setTimeout(() => { queued = false; if (my === gen) { paint(); paintLedger(); } }, 0);
}
/** Signed out or a different person: nothing of the last one stays. */
export function stopInsights() {
  gen++; sel = null; openCat = null; draft = null; muteDraft = null; planned = {}; mem = {};
  for (const id of ["dyWeek", "ledgerInsight"]) { const el = $(id); if (el) el.innerHTML = ""; }
}

// ---------- the week ----------
function weekFor(sunday) {
  const self = H.self();
  return self ? buildWeek({ self, sunday, today: today(), sources: H.sources() }) : null;
}
const saved = () => cleanInsights(H.prefs().raw, { owner: H.self(), household: H.household() });

function paint() {
  const host = $("dyWeek");
  if (!host || !H?.self() || !shownEl("dyCheck")) return;
  const self = H.self(), viewed = H.viewed();
  if (viewed && viewed !== self) { host.innerHTML = partnerHtml(viewed); return; }
  const t = today(), list = editions(t, H.loadedFrom());
  if (sel && !list.includes(sel)) sel = null;
  const sunday = sel || list[0] || latestSunday(t);
  const w = weekFor(sunday);
  if (!w) { host.innerHTML = ""; return; }
  const keep = document.activeElement && host.contains(document.activeElement) ? keyOf(document.activeElement) : null;
  host.innerHTML = `<div class="wk">
    <div class="wk-head">
      <h3 id="wkTitle">Weekly reflection</h3>
      <p class="wk-dates">${esc(range(w.from, w.to))} · ${w.latest ? "the latest week" : "an earlier week"}</p>
    </div>
    ${archiveHtml(list, sunday)}
    <div class="wk-cards">${["sleep", "progress", "money", "food", "memory"].map((k) => cardHtml(w, k)).join("")}</div>
    ${w.latest ? patternsHtml(H.household(), H.nameOf) : ""}
    ${w.latest ? actionsHtml(w) : `<p class="note wk-past">An earlier week, worked out again from your records. Planning and sharing are on the latest week. <button type="button" class="link" data-ins="week" data-d="">Back to the latest week</button></p>`}
  </div>`;
  if (keep) host.querySelector(keep)?.focus({ preventScroll: true });
}
const keyOf = (el) => {
  const d = el.dataset || {};
  if (el.id) return `#${CSS.escape(el.id)}`;
  if (!d.ins) return null;
  return `[data-ins="${CSS.escape(d.ins)}"]${d.cat ? `[data-cat="${CSS.escape(d.cat)}"]` : ""}${d.d != null ? `[data-d="${CSS.escape(d.d)}"]` : ""}${d.k ? `[data-k="${CSS.escape(d.k)}"]` : ""}`;
};

function archiveHtml(list, sunday) {
  if (list.length < 2) return "";
  return `<div class="wk-arch" role="group" aria-label="Earlier weeks">${list.map((s, i) => `<button type="button" class="chip" data-ins="week" data-d="${i ? s : ""}" aria-pressed="${s === sunday}">${i ? `From ${esc(short(addDays(s, -7)))}` : "Last week"}</button>`).join("")}</div>`;
}

// One card: what was logged, a comparison only when it's supported, and why not when it isn't.
function cardHtml(w, k) {
  const c = w.cards[k], src = SRC_OF[k];
  const head = `<p class="wk-k">${CHAPTER[k] === CATEGORY_NAMES[k] ? esc(CHAPTER[k]) : `${esc(CHAPTER[k])} · ${esc(CATEGORY_NAMES[k])}`}</p>`;
  if (c.status === "loading") return `<article class="wk-card" data-cat="${k}">${head}<p class="wk-v muted">Loading…</p></article>`;
  if (c.status === "unavailable") return `<article class="wk-card is-off" data-cat="${k}">${head}<p class="wk-v">Couldn't reach your ${esc(SRC_NAME[src])}</p>
    <p class="note" role="status">Nothing is counted as zero. The rest of the week is fine. <button type="button" class="mini" data-ins="retry" data-k="${src}">Try again</button></p></article>`;
  const open = openCat === k;
  return `<article class="wk-card" data-cat="${k}">${head}
    <p class="wk-v">${esc(headline(c))}</p>
    <p class="note">${esc(subline(c))}</p>
    <button type="button" class="link wk-how" data-ins="how" data-cat="${k}" aria-expanded="${open}">How we calculated this</button>
    ${open ? howHtml(c, k) : ""}
  </article>`;
}
function headline(c) {
  const v = c.current;
  if (c.key === "sleep") {
    if (c.status === "empty") return "No sleep logged";
    if (c.delta == null) return `${plural(v.count, "night")} logged`;
    return c.delta === 0 ? "Same average sleep as the week before" : `${Math.abs(c.delta)} min ${c.delta > 0 ? "more" : "less"} sleep on average`;
  }
  if (c.status === "empty") return { progress: "No walks or runs logged", money: "No spending logged", food: "No meals logged", memory: "No Dearly entries" }[c.key];
  if (c.key === "progress") {
    const ks = Object.keys(v.kinds);
    const what = ks.length === 1 ? plural(v.count, ...KIND[ks[0]]) : plural(v.count, "session");
    return `${what} · ${v.value} minutes`;
  }
  if (c.key === "money") return `${rm(v.value)} logged net`;
  if (c.key === "food") return `${plural(v.count, "meal")} on ${plural(v.loggedDays, "day")}`;
  return `${plural(v.count, "entry", "entries")} to look back on`;
}
function subline(c) {
  const v = c.current;
  if (c.key === "sleep") {
    if (c.status === "empty") return "Add sleep in a health check-in to see it here.";
    const avg = `Average ${sleepText(v.value)} over ${plural(v.count, "night")}`;
    if (c.why === "sparse") return `${avg}. No comparison: it needs ${MIN_NIGHTS} nights in each week.`;
    if (c.why === "offline") return `${avg}. No comparison while showing this phone's copy.`;
    if (c.why === "saving") return `${avg}. No comparison until your change has saved.`;
    return `${avg}, ${sleepText(c.prior.value)} the week before.`;
  }
  if (c.why === "offline") return "This phone's copy. It may change when you're back online.";
  if (c.key === "progress") { const ks = Object.entries(v.kinds); return ks.length > 1 ? ks.map(([kd, n]) => plural(n, ...KIND[kd])).join(", ") : "From Running and the weight form."; }
  if (c.key === "money") return `${plural(v.count, "item")} you logged${v.refunds ? `, ${plural(v.refunds, "refund")} taken off` : ""}. Card payments aren't spending.`;
  if (c.key === "food") return v.missingDates.length ? `Nothing logged on ${list(v.missingDates.map(short))}.` : "Something logged every day.";
  return "Counted only; nothing from them is shown here.";
}
function howHtml(c, k) {
  const v = c.current;
  const days = `${esc(range(v.from, v.to))} (Sunday to Saturday, closed days only).`;
  const method = {
    sleep: `Average of the nights you logged sleep: ${v.count ? `${v.total} min ÷ ${v.count} nights = ${v.value} min` : "no nights yet"}. Compared with ${esc(range(c.prior.from, c.prior.to))}${c.prior.count ? ` (${c.prior.total} min ÷ ${c.prior.count} = ${c.prior.value} min)` : " (no nights)"} only when both weeks have ${MIN_NIGHTS}+ nights. Days without sleep stay unknown, never zero.`,
    progress: "Walks, runs and run-walks you saved, each counted once, minutes added up. Cross-training and strength aren't counted here.",
    money: "Your own spending added up, refunds taken off. Card payments and rebate credits are left out. Only what you logged.",
    food: "Each meal you logged counts once. It says what was logged, not everything eaten.",
    memory: "Your own entries dated in the week. Deleted ones don't count.",
  }[k];
  const gaps = k === "sleep" && v.missingDates.length ? `<p class="note">No sleep logged: ${esc(list(v.missingDates.map(short)))}.</p>` : "";
  const prior = k === "sleep" && c.prior.missingDates.length ? `<p class="note">The week before had none on ${esc(list(c.prior.missingDates.map(short)))}.</p>` : "";
  return `<div class="wk-detail">
    <p class="note">${days}</p>
    <p class="note">${method}</p>
    ${gaps}${prior}
    ${c.refs.length ? `<p class="wk-k">Source records</p><ul class="wk-refs">${c.refs.map((r) => `<li><button type="button" class="link" data-ins="ref" data-cat="${k}" data-k="${esc(r.id)}">${esc(refText(r))}</button></li>`).join("")}</ul>` : ""}
  </div>`;
}
function refText(r) {
  const d = short(r.date);
  if (r.kind === "health") return `${d} · Sleep ${sleepText(r.minutes)}`;
  if (r.kind === "workout") return `${d} · ${KIND[r.what]?.[0].replace(/^./, (x) => x.toUpperCase()) || "Workout"}${r.minutes != null ? ` · ${r.minutes} min` : ""}`;
  if (r.kind === "spend") return `${d} · ${r.amountSen < 0 ? `Refund −${rm(-r.amountSen)}` : rm(r.amountSen)}`;
  if (r.kind === "meal") return `${d} · ${SLOT[r.slot] || "Meal"}`;
  return `${d} · Dearly entry`;
}

// Plan next week, sharing, and which cards may appear elsewhere (own, this week's page only).
function actionsHtml(w) {
  const other = H.household().find((p) => p !== H.self()), oname = other ? H.nameOf(other) || "the other person" : null;
  const s = saved(), pid = planned[w.sunday];
  return `<div class="wk-actions">
    <div class="btns">
      <button type="button" class="mini" data-ins="plan">${ico("calendar")} ${pid ? "Edit your plan" : "Plan next week"}</button>
      ${other ? `<button type="button" class="mini" data-ins="share" aria-expanded="${!!draft}">Choose what to share</button>` : ""}
      <button type="button" class="mini" data-ins="mute" aria-expanded="${!!muteDraft}">Cards elsewhere</button>
    </div>
    ${pid ? `<p class="note">Your plan is in the Calendar, where ${esc(oname || "both of you")} can see it too. Edit it here or there.</p>` : ""}
    ${s.share ? `<p class="wk-shared" role="status">Shared with ${esc(H.nameOf(s.share.recipient) || "them")}: week ending ${esc(short(addDays(s.share.sunday, -1)))} · ${esc(shareText(s.share))}. <button type="button" class="link" data-ins="unshare">Stop sharing</button></p>` : ""}
    ${draft && other ? shareHtml(w, other, oname, s.share) : ""}
    ${muteDraft ? muteHtml() : ""}
  </div>`;
}
const shareText = (sh) => [sh.walks && `Exercise: ${plural(sh.walks.count, "session")} · ${sh.walks.minutes} min`, sh.meals && `Meals: ${plural(sh.meals.count, "meal")} on ${plural(sh.meals.loggedDays, "day")}`].filter(Boolean).join(" · ");

function shareHtml(w, other, oname, current) {
  const ch = shareChoices(w), d = draft;
  const box = (k, label) => `<label class="wk-tick"><input type="checkbox" data-pick="${k}" ${d.picks.includes(k) ? "checked" : ""} ${ch[k] ? "" : "disabled"}><span>${esc(label)}${ch[k] ? "" : " (not available right now)"}</span></label>`;
  if (d.step === "preview") {
    return `<div class="wk-share" data-form role="group" aria-labelledby="wkShareT">
      <p class="wk-k" id="wkShareT">Preview for ${esc(oname)}</p>
      <p>${esc(oname)} will see, on their Dearly page: <strong>week ${esc(range(w.from, w.to))} · ${esc(shareText(d.preview))}</strong>. No records, diary, spending or sleep.</p>
      ${current ? `<p class="note">This replaces what you shared before.</p>` : ""}
      <p class="note">It isn't private storage: you can already open each other's journals. A copy ${esc(oname)}'s phone has already shown can't be taken back.</p>
      ${d.msg ? `<p class="wk-err" role="alert">${esc(d.msg)}</p>` : ""}
      <div class="btns"><button type="button" class="primary" data-ins="confirm" ${d.busy ? "disabled" : ""}>${d.busy ? "Sharing…" : `Share with ${esc(oname)}`}</button>
      <button type="button" data-ins="edit" ${d.busy ? "disabled" : ""}>Edit selection</button><button type="button" data-ins="cancel" ${d.busy ? "disabled" : ""}>Cancel</button></div>
    </div>`;
  }
  return `<div class="wk-share" data-form role="group" aria-labelledby="wkShareT">
    <p class="wk-k" id="wkShareT">Choose what to share with ${esc(oname)}</p>
    <p class="note">Only the totals you tick, for the latest week. Nothing is ticked for you.</p>
    ${box("walks", ch.walks ? `Exercise: ${plural(ch.walks.count, "session")} · ${ch.walks.minutes} min` : "Exercise totals")}
    ${box("meals", ch.meals ? `Meals: ${plural(ch.meals.count, "meal")} on ${plural(ch.meals.loggedDays, "day")}` : "Meal totals")}
    ${d.msg ? `<p class="wk-err" role="alert">${esc(d.msg)}</p>` : ""}
    <div class="btns"><button type="button" class="primary" data-ins="preview">Preview</button><button type="button" data-ins="cancel">Cancel</button></div>
  </div>`;
}
function muteHtml() {
  const names = { sleep: "Sleep changes (Grow, Today)", bills: "Before payday (Ledger, Today)" };
  return `<div class="wk-share" data-form role="group" aria-labelledby="wkMuteT">
    <p class="wk-k" id="wkMuteT">Cards elsewhere in the app</p>
    <p class="note">Small cards that point here from Grow, Ledger and Today. This page always stays whole, and a share stays until you stop it.</p>
    ${["sleep", "bills"].map((k) => `<label class="wk-tick"><input type="checkbox" data-mute="${k}" ${muteDraft.muted.includes(k) ? "" : "checked"}><span>${esc(names[k])}</span></label>`).join("")}
    ${muteDraft.msg ? `<p class="wk-err" role="alert">${esc(muteDraft.msg)}</p>` : ""}
    <div class="btns"><button type="button" class="primary" data-ins="mutesave" ${muteDraft.busy ? "disabled" : ""}>${muteDraft.busy ? "Saving…" : "Save"}</button><button type="button" data-ins="mutecancel">Cancel</button></div>
  </div>`;
}

// The other person's Dearly page: only a valid share addressed to you (never their records).
function partnerHtml(pid) {
  const self = H.self(), name = H.nameOf(pid) || "They";
  const sh = cleanShare(H.docs()[pid]?.insights?.share, { owner: pid, household: H.household() });
  const mine = sh && sh.recipient === self ? sh : null;
  return `<div class="wk"><div class="wk-head"><h3>Weekly reflection</h3></div>
    ${mine ? `<p class="wk-v">${esc(name)} shared their week ${esc(range(addDays(mine.sunday, -7), addDays(mine.sunday, -1)))}</p><p>${esc(shareText(mine))}</p>`
    : `<p class="note">${esc(name)} hasn't shared a week with you. Your own weekly reflection is on your page.</p>`}
  </div>`;
}

// ---------- taps ----------
async function onClick(ev) {
  const b = ev.target.closest("[data-ins]"); if (!b) return;
  const a = b.dataset.ins, w = weekFor(sel || editions(today(), H.loadedFrom())[0] || latestSunday(today()));
  if (a === "week") { sel = b.dataset.d || null; openCat = null; draft = null; paint(); $("dyWeek").querySelector('[aria-pressed="true"]')?.focus(); return; }
  if (a === "how") { openCat = openCat === b.dataset.cat ? null : b.dataset.cat; paint(); return; }
  if (a === "retry") { H.retry(b.dataset.k); toast(`Trying your ${SRC_NAME[b.dataset.k]} again…`, { kind: "info" }); return; }
  if (a === "ref") { openRef(b, w); return; }
  if (a === "plan") { planNext(w, b); return; }
  if (a === "share") { draft = draft ? null : { picks: [], step: "choose" }; muteDraft = null; paint(); $("dyWeek").querySelector("[data-pick]:not([disabled])")?.focus(); return; }
  if (a === "cancel") { draft = null; paint(); $("dyWeek").querySelector('[data-ins="share"]')?.focus(); return; }
  if (a === "preview") { preview(w); return; }
  if (a === "edit") { draft.step = "choose"; draft.msg = ""; paint(); return; }
  if (a === "confirm") { confirmShare(); return; }
  if (a === "unshare") { stopSharing(b); return; }
  if (a === "mute") { muteDraft = muteDraft ? null : { muted: [...saved().muted] }; draft = null; paint(); return; }
  if (a === "mutecancel") { muteDraft = null; paint(); $("dyWeek").querySelector('[data-ins="mute"]')?.focus(); return; }
  if (a === "mutesave") saveMuted();
}
function onChange(ev) {
  const t = ev.target;
  if (t.dataset.pick && draft) { const k = t.dataset.pick; draft.picks = t.checked ? [...new Set([...draft.picks, k])] : draft.picks.filter((x) => x !== k); draft.msg = ""; }
  if (t.dataset.mute && muteDraft) { const k = t.dataset.mute; muteDraft.muted = t.checked ? muteDraft.muted.filter((x) => x !== k) : [...new Set([...muteDraft.muted, k])]; }
}

// A source record: checked again against the latest data, then opened where it lives (the way back is offered there).
function openRef(b, w) {
  const c = w?.cards[b.dataset.cat], r = c?.refs.find((x) => x.id === b.dataset.k);
  if (!r) { toast("That record isn't there any more (changed or deleted). The week is updated.", { kind: "info" }); paint(); return; }
  const leave = (hash) => { if (!hasReturn()) handOff("#diary", "Weekly reflection"); location.hash = hash; };
  if (r.kind === "health") H.openHealth(r.date, b);
  else if (r.kind === "workout") leave(r.id.startsWith("entry:") ? "#health" : `#train/w/${encodeURIComponent(r.id)}`);
  else if (r.kind === "meal") H.openMeals(H.self(), r.date, hasReturn() ? null : "#diary");
  else if (r.kind === "spend") leave("#ledger/spend/all");
  else if (r.kind === "diary") location.hash = `#diary/read/${encodeURIComponent(r.id)}`;
}

function planNext(w, btn) {
  const id = planned[w.sunday] || null, sunday = w.sunday;
  const monday = addDays(sunday, 1), t = today(); // midweek that Monday has passed: today at the earliest
  H.plan({ id, date: monday < t ? t : monday, btn, done: (saved) => { planned[sunday] = saved; paint(); } });
}

function preview(w) {
  const other = H.household().find((p) => p !== H.self());
  const s = buildShare({ self: H.self(), recipient: other, household: H.household(), week: w, picks: draft.picks });
  if (s.error) { draft.msg = { none: "Tick at least one total to share.", recipient: "There's nobody to share with yet.", stale: "Those totals aren't ready right now. Try again in a moment." }[s.error]; paint(); return; }
  draft = { ...draft, step: "preview", preview: s, base: saved().share, msg: "" };
  paint();
  $("dyWeek").querySelector('[data-ins="confirm"]')?.focus();
}
async function confirmShare() {
  if (!draft || draft.busy) return;
  const my = gen, self = H.self(), other = H.household().find((p) => p !== self);
  // Checked again now: the numbers, the recipient and who's signed in.
  const now = buildShare({ self, recipient: other, household: H.household(), week: weekFor(latestSunday(today())), picks: draft.picks });
  if (now.error || now.recipient !== draft.preview.recipient) { draft.msg = "Something changed. Check the selection again."; draft.step = "choose"; paint(); return; }
  if (!sameShare(now, draft.preview)) { draft.preview = now; draft.msg = "Your numbers changed since the preview. Check them again."; paint(); return; }
  draft.busy = true; draft.msg = ""; paint();
  try {
    const r = await H.save({ share: { ...now, at: Date.now() } }, { base: draft.base ?? null });
    if (my !== gen) return;
    if (r?.conflict !== undefined) { draft = { ...draft, busy: false, base: r.conflict, msg: "Your share was changed on another phone. Check this preview again." }; paint(); return; }
    const name = H.nameOf(other) || "them";
    draft = null; paint();
    toast(`Shared with ${name}.`);
  } catch (e) {
    if (my !== gen) return;
    draft.busy = false;
    draft.msg = e?.message === "offline" ? "You're offline. Sharing needs a connection; your choice is kept." : "Couldn't share. Nothing changed; your choice is kept. Try again.";
    paint();
  }
}
async function stopSharing(btn) {
  const sh = saved().share; if (!sh) return;
  const name = H.nameOf(sh.recipient) || "them", my = gen;
  const ok = await confirmDelete({ title: `Stop sharing with ${name}?`, yes: "Stop sharing",
    body: `<p>${esc(name)}'s page stops showing these totals. Your records stay where they are.</p>`,
    note: `A copy ${name}'s phone has already shown can't be taken back.` });
  if (!ok || my !== gen) { btn?.focus(); return; }
  try {
    const r = await H.save({ share: null }, { base: sh });
    if (my !== gen) return;
    if (r?.conflict !== undefined) { toast("Your share was changed on another phone. Have a look and try again.", { kind: "info" }); paint(); return; }
    toast(`Stopped sharing with ${name}.`);
  } catch (e) {
    toast(e?.message === "offline" ? "You're offline. Stopping needs a connection; it's still shared." : "Couldn't stop sharing. It's still shared; try again.", { kind: "error" });
  }
  paint();
}
async function saveMuted() {
  if (!muteDraft || muteDraft.busy) return;
  const my = gen;
  muteDraft.busy = true; muteDraft.msg = ""; paint();
  try {
    await H.save({ muted: muteDraft.muted });
    if (my !== gen) return;
    muteDraft = null; toast("Saved."); paint(); paintLedger();
    $("dyWeek").querySelector('[data-ins="mute"]')?.focus();
  } catch (e) {
    if (my !== gen) return;
    muteDraft.busy = false; muteDraft.msg = e?.message === "offline" ? "You're offline. Your choice is kept; save when you're back." : "Couldn't save. Your choice is kept; try again.";
    paint();
  }
}

// ---------- contextual cards (Grow's Baseline, Ledger, Today) ----------
const storeKey = () => `journal-insight-${H.self()}`;
function readStore() {
  let v = mem;
  try { const s = localStorage.getItem(storeKey()); if (s) v = JSON.parse(s); } catch (_) {}
  const t = today();
  return { dismissed: pruneKeys(v?.dismissed, t), seen: pruneKeys(v?.seen, t) };
}
function writeStore(v) { mem = v; try { localStorage.setItem(storeKey(), JSON.stringify(v)); } catch (_) {} }

function finding(surface) {
  const self = H?.self();
  if (!self || H.viewed() !== self) return null; // your own only, never while looking at the other person
  const t = today(), week = weekFor(latestSunday(t));
  const payday = beforePayday({ ...H.payday(), today: t });
  const st = readStore();
  let f = rankContext(contextFindings({ self, week, payday }), { surface, muted: saved().muted, dismissed: st.dismissed, seen: st.seen, quiet: surface !== "ledger" });
  if (f && surface === "today" && f.category === "bills" && f.payday.rows.some((r) => r.due === t)) f = null; // Today's priority already has it
  if (f && surface !== "ledger") writeStore({ ...st, seen: noteSeen(st.seen, f, t) });
  return f;
}
/** The card's HTML for a surface ("today", "grow", "ledger"), or "". Taps go through ctxClick. */
export function contextCard(surface) {
  const f = finding(surface);
  if (!f) return "";
  if (f.category === "bills") {
    const p = f.payday;
    return `<aside class="ins-ctx" data-key="${esc(f.key)}" aria-labelledby="insT-${surface}">
      <p class="wk-k" id="insT-${surface}">Before payday · projection</p>
      <p class="wk-v">${esc(rm(p.totalSen))} still to pay by ${esc(short(p.to))}</p>
      <p class="note">${esc(p.rows.map((r) => `${r.name} ${short(r.due)} ${rm(r.amountSen)}`).join(" · "))}. Unpaid bills from today; payday ${esc(short(p.payday))} isn't counted. Mark them paid in Ledger.</p>
      <div class="btns">${surface === "ledger" ? `<button type="button" class="mini" data-insc="bills">See bills</button>` : `<a class="mini" href="#ledger" data-insc="go">Open Ledger</a>`}
      <button type="button" class="mini" data-insc="dismiss">Dismiss</button></div>
    </aside>`;
  }
  const s = f.sleep, w = f.week;
  return `<aside class="ins-ctx" data-key="${esc(f.key)}" aria-labelledby="insT-${surface}">
    <p class="wk-k" id="insT-${surface}">Last week · Sleep</p>
    <p class="wk-v">${Math.abs(s.delta)} min ${s.delta > 0 ? "more" : "less"} sleep on average</p>
    <p class="note">${esc(range(w.from, w.to))}: ${plural(s.current.count, "night")} logged, against ${plural(s.prior.count, "night")} the week before.</p>
    <div class="btns"><button type="button" class="mini" data-insc="why">How we worked it out</button><button type="button" class="mini" data-insc="dismiss">Dismiss</button></div>
  </aside>`;
}
/** One listener per host that shows contextual cards. */
export function wireContext(host) { host?.addEventListener("click", ctxClick); }
function ctxClick(ev) {
  const b = ev.target.closest("[data-insc]"); if (!b) return;
  const card = b.closest("[data-key]"), key = card?.dataset.key;
  const a = b.dataset.insc;
  if (a === "dismiss" && key) {
    const st = readStore();
    writeStore({ ...st, dismissed: { ...st.dismissed, [key]: 1 } });
    card.remove();
    toast("Dismissed here and on your other pages. The weekly reflection still has it.", { action: { label: "Undo", run: () => { const s2 = readStore(); delete s2.dismissed[key]; writeStore(s2); refreshInsights(); H.repaint?.(); } } });
    return;
  }
  if (a === "why") { sel = null; openCat = "sleep"; if (!hasReturn()) handOff(); location.hash = "#diary"; setTimeout(() => $("dyWeek")?.scrollIntoView({ block: "start" }), 150); return; }
  if (a === "bills") { const el = document.querySelector('#ledgerPlan [data-card="bills"]'); el?.scrollIntoView({ block: "center" }); el?.querySelector("button")?.focus({ preventScroll: true }); return; }
  if (a === "go" && !hasReturn()) handOff();
}
// Ledger's card sits above the board (full width), only on Ledger's own dashboard.
function paintLedger() {
  const el = $("ledgerInsight");
  if (!el || !H?.self()) return;
  if (location.hash !== "#ledger" && !(location.hash === "" || location.hash === "#")) { el.innerHTML = ""; return; }
  el.innerHTML = $("ledger")?.hidden ? "" : contextCard("ledger");
}
