// The pregnancy menu: one card on the Meals page (#pgCard). Today's dishes come first and everything is done
// where it is: tick what was eaten, swap a dish, open a row for the why, shop the week in a pop-up (pregnancyshop.js).
// There is no page of its own; #meals/pregnancy (older links) opens Meals with the card.
// Menu rules are in logic/pregnancy.js, the dishes in pregnancymenu.js. Saving goes through the hooks from mealsui.js.
import { $, addDays, esc, fmt, parse, today } from "../../core/util.js";
import { canEdit, viewOnly } from "../../core/owner.js";
import { confirmDelete } from "../../core/confirm.js";
import { ico } from "../../core/icons.js";
import { SLOTS, slotAt } from "../../logic/meals.js";
import { MONTHS, WEEKS, dailyMenu, daysToGo, dueFromWeeks, guideLogId, guideWeek, menuDay, monthOf, nextDish, trimester, withSwaps } from "../../logic/pregnancy.js";
import { DISHES } from "./pregnancymenu.js";
import { initGuideShop } from "./pregnancyshop.js";

const LOG_DAYS = 374; // how far back the meal log on this phone goes
const FLASH_MS = 1800;
const OPEN_KEY = "journal-pgmenu"; // someone who isn't following keeps the card open, per device
const store = {
  get() { try { return localStorage.getItem(OPEN_KEY) === "1"; } catch (_) { return false; } },
  set(on) { try { localStorage.setItem(OPEN_KEY, on ? "1" : ""); } catch (_) {} },
};

// `state()`: { people, pid, date, dues, swaps, meals, ready, hasFoods } where pid is whose menu it is (mealsui.js).
export function initPregnancy({ state, chooseDate, saveDue, saveSwap, logDish, unlogDish, openPlate, groceryState, addGroceries }) {
  const card = $("pgCard"), invite = $("pgInvite");
  let sel = today(), browse = 1, openRow = "", dueForm = false, info = new Set(), shown = store.get(), flash = null;
  const pending = new Set();
  const menuOn = (date) => {
    const { pid, dues, swaps } = state(), { week, day } = menuDay(dues[pid], date, browse);
    return withSwaps(dailyMenu(DISHES, week, day), DISHES, swaps[pid]?.[date]);
  };
  const shop = initGuideShop({ groceryState, addGroceries, menuOn });

  const logged = (pid, date, dish) => state().meals.find((m) => m.id === guideLogId(pid, date, dish));
  const longDay = (d) => (d === today() ? "Today" : d === addDays(today(), 1) ? "Tomorrow" : d === addDays(today(), -1) ? "Yesterday" : fmt(d, { weekday: "long", day: "numeric", month: "short" }));

  function draw() {
    const { pid, people, dues, ready } = state(), person = people.find((p) => p.id === pid);
    if (!person) return;
    const due = dues[pid] || "";
    card.hidden = !ready || !(due || shown);
    invite.hidden = !ready || !card.hidden;
    if (card.hidden || card.querySelector("form[data-dirty]")) return; // never redraw over a date being typed
    const focus = card.contains(document.activeElement) ? document.activeElement.dataset.pgFocus : null;
    const week = guideWeek(due, sel, browse), own = canEdit(pid);
    card.dataset.title = due ? `${person.name}'s menu · week ${week.week}` : "Pregnancy menu";
    card.innerHTML = `${topHtml(person, due, week.week, own)}
      ${dueForm && own ? dueHtml(due) : ""}
      ${own ? "" : viewOnly(pid, "menu")}
      ${weekHtml(pid, due, week)}
      ${dayHtml(pid, own)}
      <button type="button" class="primary pg-shopbtn" data-pg="shop" data-pg-focus="shop">${ico("cart")} Shop for the week</button>
      ${infoHtml(week.week)}`;
    if (focus) card.querySelector(`[data-pg-focus="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  }

  function topHtml(person, due, week, own) {
    const left = due ? daysToGo(due, today()) : null;
    const line = !due ? "Browsing" : left > 0 ? `${left} day${left === 1 ? "" : "s"} to go` : "Any day now";
    return `<header class="pg-top">
      <div class="pg-ring" style="--p:${Math.round((week / WEEKS) * 100)}%" aria-hidden="true"><span><b>${week}</b><small>week</small></span></div>
      <div><p class="eyebrow">Trimester ${trimester(week)} · ${line}</p>
        <h2 id="pgTitle">${due ? `${esc(person.name)}'s menu` : "Pregnancy menu"}</h2>
        <div class="pg-links">${own ? `<button type="button" class="mini" data-pg="due" data-pg-focus="due" aria-expanded="${dueForm}">${due ? `Due ${esc(fmt(due, { day: "numeric", month: "short", year: "numeric" }))} ✎` : "Set due date"}</button>` : due ? `<span class="note">Due ${esc(fmt(due, { day: "numeric", month: "short", year: "numeric" }))}</span>` : ""}
          ${due ? "" : `<button type="button" class="mini" data-pg="hide">Hide</button>`}</div></div>
    </header>`;
  }
  const dueHtml = (due) => `<form class="mform pg-due" data-form="pgdue" novalidate>
    <div class="two"><label>Due date<input type="date" name="due" value="${esc(due)}" min="${addDays(today(), -28)}" max="${addDays(today(), 280)}"></label>
      <label>or weeks along<input type="number" name="weeks" inputmode="numeric" min="0" max="40" placeholder="9"></label></div>
    <p class="note" data-pg-say role="status">The menu follows your week and calorie targets pause. You both see it.</p>
    <div class="actions"><button type="submit" class="primary">Save</button><button type="button" data-pg="due">Cancel</button>${due ? `<button type="button" class="mini pg-stop" data-pg="stop">Stop following</button>` : ""}</div>
  </form>`;

  function weekHtml(pid, due, w) {
    const first = w.days[0].date, last = w.days[6].date, t = today();
    const here = t >= first && t <= last && (due || browse === w.week);
    // Following: the arrows move through real weeks. Browsing: through the menu's weeks, on this week's days.
    return `<div class="pg-week"><button type="button" class="mini" data-pg="week" data-step="-1" data-pg-focus="prev" aria-label="Week before"${w.week <= 1 ? " disabled" : ""}>‹</button>
        <b>Week ${w.week}</b><small>${esc(fmt(first, { day: "numeric", month: "short" }))} – ${esc(fmt(last, { day: "numeric", month: "short" }))}</small>
        ${here && sel === t ? "" : due || sel !== t ? `<button type="button" class="mini" data-pg="today" data-pg-focus="today">Today</button>` : ""}
        <button type="button" class="mini" data-pg="week" data-step="1" data-pg-focus="next" aria-label="Week after"${w.week >= WEEKS ? " disabled" : ""}>›</button></div>
      <div class="pg-days" role="group" aria-label="Day">${w.days.map(({ date }) => {
        const menu = menuOn(date), n = menu.filter((d) => logged(pid, date, d)).length;
        return `<button type="button" data-pg="day" data-date="${date}" data-pg-focus="d${date}" class="${date === t ? "is-today" : ""}" aria-pressed="${date === sel}" aria-label="${esc(longDay(date))}, ${n} of ${menu.length} eaten">
          <small>${esc(parse(date).toLocaleDateString(undefined, { weekday: "narrow" }))}</small><b>${parse(date).getDate()}</b><i style="--n:${Math.round((n / menu.length) * 100)}%"></i></button>`;
      }).join("")}</div>`;
  }

  function dayHtml(pid, own) {
    const menu = menuOn(sel), n = menu.filter((d) => logged(pid, sel, d)).length;
    const loggable = own && sel <= today() && sel >= addDays(today(), -LOG_DAYS);
    const next = sel === today() && own ? menu.find((d) => !logged(pid, sel, d) && order(d.key) >= order(slotNow(menu))) : null;
    return `<div class="pg-dayhead"><h3>${esc(longDay(sel))}</h3><span class="note">${n === menu.length ? "All done" : n ? `${n} of ${menu.length} eaten` : sel > today() ? "Coming up" : "Tap the circle once eaten"}</span></div>
      <ul class="pg-list">${menu.map((d) => rowHtml(pid, d, { own, loggable, now: next?.key === d.key })).join("")}</ul>`;
  }
  const ORDER = ["breakfast", "snack1", "lunch", "snack2", "dinner", "snack3"];
  const order = (key) => ORDER.indexOf(key);
  // Which row it's time for: the main meals by the clock (slotAt), a snack counting from the meal before it.
  function slotNow(menu) {
    const s = slotAt(new Date().getHours());
    return s === "snack" ? (new Date().getHours() < 12 ? "snack1" : menu.some((d) => d.key === "snack2") && new Date().getHours() < 18 ? "snack2" : "dinner") : s;
  }
  function rowHtml(pid, d, { own, loggable, now }) {
    const m = logged(pid, sel, d), open = openRow === d.key, busy = pending.has(guideLogId(pid, sel, d));
    const { hasFoods } = state(), grams = m?.items?.length;
    const glow = flash && flash.key === d.key && flash.date === sel && Date.now() - flash.at < FLASH_MS;
    return `<li class="pg-row${m ? " is-done" : ""}${now ? " is-now" : ""}${open ? " is-open" : ""}${glow ? " is-flash" : ""}"${glow ? ` style="animation-delay:-${Date.now() - flash.at}ms"` : ""}>
      <button type="button" class="pg-tick" data-pg="eat" data-key="${d.key}" data-pg-focus="t${d.key}" aria-pressed="${!!m}" aria-label="${m ? "Eaten" : "Mark as eaten"}: ${esc(d.name)}"${(loggable || (m && own)) && !busy ? "" : " disabled"}>${ico("check")}</button>
      <button type="button" class="pg-name" data-pg="open" data-key="${d.key}" data-pg-focus="o${d.key}" aria-expanded="${open}">
        <small>${esc(d.moment || SLOTS[d.slot])}${now ? ` <i>Next</i>` : ""}${d.swapped ? " · your pick" : ""}</small><b>${esc(d.name)}</b></button>
      ${m || !own ? "" : `<button type="button" class="pg-swap" data-pg="swap" data-key="${d.key}" data-pg-focus="s${d.key}" aria-label="Swap ${esc(d.name)} for something else" title="Something else">${ico("repeat")}</button>`}
      ${open ? `<div class="pg-more"><p>${esc(d.why)}</p><p><b>How:</b> ${esc(d.serve)}</p>
        <div class="actions">${m && own && hasFoods ? `<button type="button" class="mini" data-pg="grams" data-key="${d.key}">${grams ? "Change grams" : "Add grams"}</button>` : ""}
          <button type="button" class="mini" data-pg="buy" data-key="${d.key}">${ico("cart")} Shop for this</button></div></div>` : ""}
    </li>`;
  }

  function infoHtml(week) {
    const month = MONTHS[monthOf(week)];
    const part = (key, title, body) => `<details class="pg-info" data-pg-info="${key}"${info.has(key) ? " open" : ""}><summary>${title}</summary>${body}</details>`;
    return `<div class="pg-infos">
      ${part("focus", `${ico("sparkle")} ${esc(month.title)}`, `<p>${esc(month.why)}</p><p>${esc(month.tip)}</p>`)}
      ${part("safe", `${ico("shield")} Food safety and feeling sick`, `<p>Cook eggs until firm, and meat and fish all the way through. Choose pasteurised dairy, wash fresh produce, and skip high-mercury fish such as shark and swordfish. Avoid alcohol.</p>
        <p>If you keep vomiting and can't keep fluids down, contact your clinic or hospital promptly.</p>`)}
      ${part("how", `${ico("help")} Using this menu`, `<p>They're ideas: swap anything, any day. For main meals aim for a quarter plate of rice or grains, a quarter protein, and half vegetables and fruit. Drink water, and adjust portions to your appetite and your clinic's advice.</p>
        <p>Take folic acid and other supplements as your clinic advises. With gestational diabetes, anaemia or a prescribed diet, ask them how to adapt it.</p>
        <p class="note">Sources: <a href="https://hq.moh.gov.my/nutrition/wp-content/uploads/2024/08/01.Buku-MDGM-web_02.08.2024.pdf" target="_blank" rel="noopener">Ministry of Health Malaysia</a>, NHS on
          <a href="https://www.nhs.uk/pregnancy/keeping-well/foods-to-avoid/" target="_blank" rel="noopener">food safety</a>,
          <a href="https://www.nhs.uk/pregnancy/common-symptoms/vomiting-and-morning-sickness/" target="_blank" rel="noopener">sickness</a> and
          <a href="https://www.nhs.uk/pregnancy/common-symptoms/indigestion-and-heartburn/" target="_blank" rel="noopener">heartburn</a>.</p>`)}
    </div>`;
  }

  // ---------- what taps do ----------
  function show(date) {
    sel = date; openRow = "";
    const { date: logDate } = state();
    if (date <= today() && date >= addDays(today(), -LOG_DAYS) && date !== logDate) chooseDate(date); // the meals logged below follow
    draw();
  }
  async function eat(key) {
    const { pid } = state(), dish = menuOn(sel).find((d) => d.key === key);
    if (!dish || !canEdit(pid)) return;
    const id = guideLogId(pid, sel, dish), m = logged(pid, sel, dish);
    if (pending.has(id)) return;
    pending.add(id);
    try {
      if (m) await unlogDish(m);
      else { const at = menuDay(state().dues[pid], sel, browse); await logDish({ id, pid, dish, date: sel, ...at }); }
    } catch (_) { /* the save helper already said so */ } finally { pending.delete(id); draw(); }
  }
  async function swap(key) {
    const { pid, dues, swaps } = state(); if (!canEdit(pid)) return;
    const { week, day } = menuDay(dues[pid], sel, browse), menu = dailyMenu(DISHES, week, day), picks = swaps[pid]?.[sel] || {};
    const d = nextDish(DISHES, menu, picks, key); if (!d) return;
    flash = { key, date: sel, at: Date.now() };
    await saveSwap(pid, sel, { ...picks, [key]: d.id });
  }

  card.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-pg]"); if (!b) return;
    const act = b.dataset.pg, key = b.dataset.key, { pid, dues, date } = state(), due = dues[pid];
    if (act === "day") show(b.dataset.date);
    if (act === "today") { if (!due) browse = 1; show(today()); }
    if (act === "week") {
      const step = Number(b.dataset.step);
      if (guideWeek(due, sel, browse).following) show(addDays(sel, step * 7));
      else if (due) show(addDays(due, -1)); // past the due date: back into week 40
      else { browse = Math.max(1, Math.min(WEEKS, browse + step)); openRow = ""; draw(); }
    }
    if (act === "open") { openRow = openRow === key ? "" : key; draw(); }
    if (act === "eat") eat(key);
    if (act === "swap") swap(key);
    if (act === "grams") { const d = menuOn(sel).find((x) => x.key === key), m = d && logged(pid, sel, d); if (m) openPlate(m); }
    if (act === "buy") shop.openDish(menuOn(sel).find((d) => d.key === key));
    if (act === "shop") {
      // This week's remaining days and the week after, starting from the week on screen.
      const start = sel < today() ? today() : sel, days = guideWeek(due, start, browse).days.map((d) => d.date);
      shop.openWeeks([days.filter((d) => d >= today()), days.map((d) => addDays(d, 7))]);
    }
    if (act === "due") { dueForm = !dueForm; card.querySelector("form")?.removeAttribute("data-dirty"); draw(); }
    if (act === "hide") { shown = false; store.set(false); draw(); invite.focus(); }
    if (act === "stop" && await confirmDelete({ title: "Stop following this pregnancy?", yes: "Stop following", note: "You can set a due date again any time.",
      body: "<p>The menu closes and calorie targets come back. Meals already logged stay.</p>" })) {
      dueForm = false; card.querySelector("form")?.removeAttribute("data-dirty");
      await saveDue(pid, "");
    }
    if (act === "today" || act === "week") card.querySelector(`[data-pg="day"][aria-pressed="true"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  card.addEventListener("input", (ev) => {
    const f = ev.target.closest("form"); if (!f) return;
    f.dataset.dirty = "1";
    const el = f.elements, w = el.weeks.valueAsNumber;
    if (ev.target === el.due) el.weeks.value = "";
    if (ev.target === el.weeks && w >= 0 && w <= WEEKS) el.due.value = dueFromWeeks(Math.round(w), today());
  });
  card.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = ev.target, el = f.elements, { pid } = state();
    if (!canEdit(pid)) return;
    if (!el.due.value || !el.due.validity.valid) { f.querySelector("[data-pg-say]").textContent = "Pick a due date in the next 40 weeks, or type how many weeks along (0 to 40)."; return; }
    const save = f.querySelector("[type=submit]"); save.disabled = true;
    try { sel = today(); await saveDue(pid, el.due.value); dueForm = false; f.removeAttribute("data-dirty"); draw(); } catch (_) { save.disabled = false; }
  });
  card.addEventListener("toggle", (ev) => { const k = ev.target.dataset?.pgInfo; if (k) ev.target.open ? info.add(k) : info.delete(k); }, true); // "toggle" doesn't bubble
  function reveal() { shown = true; store.set(true); draw(); card.scrollIntoView({ block: "start", behavior: "smooth" }); }
  invite.addEventListener("click", reveal);
  const fromLink = () => { if (location.hash === "#meals/pregnancy" && state().ready) { history.replaceState(history.state, "", "#meals"); reveal(); } };
  addEventListener("hashchange", fromLink);

  return {
    draw() { fromLink(); draw(); },
    // The Day on the meal card changed: the menu follows it.
    follow(date) { if (date !== sel) { sel = date; openRow = ""; draw(); } },
    open: reveal,
  };
}
