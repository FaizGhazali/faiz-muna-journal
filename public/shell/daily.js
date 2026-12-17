// Quick Add (decision 03, docs/implementation-handoffs/03-daily-logging): one pop-up from any journal, opened by any
// [data-quick] button (the phone's ＋ beside the top bar, "Quick add" in the header). Three frequent actions first
// (logic/daily.js rankQuick, from the signed-in person's own last 28 days), every other one once, at most one editable
// breakfast repeat, and recent shops for an expense. Each choice opens that journal's own form (the journal stays the
// only writer); leaving the page offers the way back (core/returnto.js), never forces it. Viewing the other person:
// only the shared shopping list. Repeat dismissals are kept on this phone per person (journal-daily-<person>).
import { $, esc, today, parse } from "../core/util.js";
import { spot } from "../core/spots.js";
import { ico } from "../core/icons.js";
import { toast } from "../core/toast.js";
import { handOff, hasReturn } from "../core/returnto.js";
import { featureById, canUse } from "../logic/discovery.js";
import { areaOf } from "../logic/places.js";
import { allowedQuick, quickCounts, rankQuick, breakfastRepeat, recentMerchants, repeatHidden, dismissRepeat, noteListUse, cleanDaily } from "../logic/daily.js";

let H = null, sheet = null, opener = null, from = "", gen = 0, mem = {};
const DEST = { meal: "#meals", weigh: "#health", spend: "#ledger", list: "#stocky", run: "#train" };

/** app.js hooks: context() = { self, viewed }; data() = { meals, sets, foods, entries, txns, health, workouts };
 *  runs() = today's open planned sessions (null while loading); open = { meal, weigh, spend, list, check, run, session }. */
export function initQuickAdd(hooks) {
  H = hooks;
  document.addEventListener("click", (ev) => { const b = ev.target.closest?.("[data-quick]"); if (b) { ev.preventDefault(); openQuick(b); } });
  $("me")?.addEventListener("change", () => { if (sheet?.open) draw(); });
}
/** Sign-out or another login: nothing of the last person stays open or in memory. */
export function resetQuickAdd() { gen++; mem = {}; if (sheet?.open) sheet.close(); opener = null; }

// ---------- this phone's repeat memory (ids and dates only) ----------
const key = () => `journal-daily-${H.context().self}`;
function readStore() { try { return cleanDaily(JSON.parse(localStorage.getItem(key()) || "null")); } catch (_) { return cleanDaily(mem[key()]); } }
function writeStore(s) { mem[key()] = s; try { localStorage.setItem(key(), JSON.stringify(s)); } catch (_) {} }

function build() {
  sheet = document.createElement("dialog");
  sheet.className = "gsheet qa-sheet"; sheet.id = "qaSheet"; sheet.setAttribute("aria-labelledby", "qaTitle");
  sheet.dataset.noHandoff = ""; // choosing here is picking where to go; the way back is offered explicitly
  sheet.innerHTML = `<div class="gsin"><div id="qaBody"></div></div>`;
  document.body.append(sheet);
  sheet.addEventListener("click", (ev) => {
    if (ev.target === sheet) return sheet.close();
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.qa === "close") sheet.close();
    else if (b.dataset.qa === "later") notToday(b.dataset.k);
    else if (b.dataset.act) choose(b.dataset.act, b.dataset);
  });
  sheet.addEventListener("close", () => { if (!sheet.dataset.leaving && opener?.isConnected) opener.focus({ preventScroll: true }); delete sheet.dataset.leaving; });
}

export function openQuick(btn = document.activeElement) {
  if (!H?.context().self) { toast("Sign in first to add things."); return; }
  if (!sheet) build();
  if (sheet.open) return;
  if ([...document.querySelectorAll("dialog[open]")].length || document.querySelector(".bd-pop")) return; // never stacked over another sheet
  opener = btn; from = location.hash || "#";
  draw();
  sheet.showModal();
  sheet.querySelector(".qa-tile, .qa-row button, [data-qa=close]")?.focus();
}

const can = (ctx) => (id) => canUse(featureById(id), ctx);
function draw() {
  const ctx = H.context(), self = ctx.self, day = today(), body = $("qaBody");
  const allowed = allowedQuick({ self, viewed: ctx.viewed, can: can(ctx) });
  const partner = !!ctx.viewed && ctx.viewed !== self;
  const d = H.data(), store = readStore();
  const { top, rest, cold } = rankQuick(allowed, partner ? {} : quickCounts({ self, day, ...d, listUses: store.list }));
  const repeat = partner || !allowed.some((a) => a.id === "meal") ? null : breakfastRepeat({ self, day, meals: d.meals, sets: d.sets, foods: d.foods });
  const showRepeat = repeat && !repeatHidden(store, repeat.key, day);
  const shops = !partner && allowed.some((a) => a.id === "spend") ? recentMerchants({ self, day, txns: d.txns }) : [];
  const runs = !partner && allowed.some((a) => a.id === "run") ? H.runs() || [] : [];
  const date = parse(day).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
  body.innerHTML = `<div class="fs-head"><h3 id="qaTitle">Quick add</h3><button type="button" class="mini" data-qa="close">Close</button></div>
    <p class="note qa-when">${esc(date)} · it opens the journal's own form, nothing saves until you do</p>
    ${partner ? `<p class="qa-band">You're looking at ${esc(H.name(ctx.viewed))}'s journal, so only the shared shopping list is here. Switch For to yourself for the rest.</p>` : ""}
    ${showRepeat ? `<div class="qa-repeat" role="group" aria-labelledby="qaRep">
      <p class="c-eyebrow">From your last mornings</p>
      <p id="qaRep"><b>Breakfast again: ${esc(repeat.set.name)}</b> <span class="note">about ${repeat.kcal} kcal · ${esc(repeat.rows.map((r) => `${r.name} ${r.g} g`).join(", "))}</span></p>
      <div class="btns"><button type="button" class="primary" data-act="meal" data-pre="${esc(repeat.set.id)}">Review breakfast</button><button type="button" data-qa="later" data-k="${esc(repeat.key)}">Not today</button></div></div>` : ""}
    ${top.length ? `<p class="qa-lab">${cold ? "Shortcuts" : "Your usual"}</p><div class="qa-tiles">${top.map(tile).join("")}</div>` : ""}
    ${shops.length ? `<div class="qa-again" role="group" aria-label="Spend again at"><span class="note">Spent at lately:</span>${shops.map((s) => `<button type="button" class="chip" data-act="spend" data-where="${esc(s)}">${esc(s)}</button>`).join("")}</div>` : ""}
    ${runs.length ? `<div class="qa-row"><button type="button" data-act="run" data-session="${esc(runs[0].id)}">${ico("pulse")}<span><b>Log today's ${esc(runs[0].title.toLowerCase())}</b><small>Planned for today · you type what you did</small></span></button></div>` : ""}
    ${rest.length ? `<p class="qa-lab">More</p><ul class="qa-list">${rest.map((a) => `<li class="qa-row"><button type="button" data-act="${a.id}">${spot(a.spot, "qa-spot")}<span><b>${esc(a.title)}</b><small>${esc(a.sub)}</small></span></button></li>`).join("")}</ul>` : ""}
    ${!allowed.length ? `<p class="note">Nothing to add from here right now.</p>` : ""}`;
}
const tile = (a) => `<button type="button" class="qa-tile" data-act="${a.id}">${spot(a.spot, "qa-spot")}<b>${esc(a.title)}</b><small>${esc(a.sub)}</small></button>`;

function notToday(k) {
  writeStore(dismissRepeat(readStore(), k, today()));
  toast("Not today. Meal is still here whenever you want it.");
  draw();
  sheet.querySelector(".qa-tile")?.focus();
}

// The way back for a choice that leaves this page: the earlier one wins (a detour keeps the first page's offer).
const backFor = (dest) => (hasReturn() || areaOf(from) === areaOf(dest) ? null : from);

function choose(id, data = {}) {
  const ctx = H.context(), self = ctx.self, my = gen;
  // Checked again at the tap: the person, For or the plan may have changed while the sheet was open.
  if (!self || !allowedQuick({ self, viewed: ctx.viewed, can: can(ctx) }).some((a) => a.id === id)) { toast("That isn't available just now."); draw(); return; }
  const day = today(), O = H.open;
  sheet.dataset.leaving = "1";
  sheet.close();
  if (my !== gen) return;
  if (id === "meal") return void O.meal(self, day, backFor(DEST.meal), data.pre ? { slot: "breakfast", set: data.pre } : null);
  if (id === "weigh") return void O.weigh(self, day, backFor(DEST.weigh));
  if (id === "check") return void O.check({ person: self, date: day, opener, origin: from });
  const back = backFor(DEST[id]);
  if (back) handOff(back);
  if (id === "spend") O.spend({ where: data.where || "" });
  if (id === "list") { writeStore(noteListUse(readStore(), day)); O.list(); }
  if (id === "run") data.session ? O.session(data.session) : O.run(day);
}
