import { $, addDays, esc, fmt, today } from "../../core/util.js";
import { canEdit, viewOnly } from "../../core/owner.js";
import { SLOTS } from "../../logic/meals.js";
import { MONTHS, calendarDay, dailyMenu, guideLogId, guideStats, monthOf } from "../../logic/pregnancy.js";
import { DISHES } from "./pregnancymenu.js";

import { initGuideCart } from "./pregnancycart.js";
export function initPregnancy({ state, choosePerson, chooseDate, saveDue, logDish, openPlate, openSet, addGroceries }) {
  const host = $("pregnancy");
  let week = 1, day = 1, lastContext = "", lastDue = "", pending = new Set();
  const menu = () => dailyMenu(DISHES, week, day);
  initGuideCart({ state, currentWeek: () => week, addGroceries });
  const put = (id, html) => { const el = $(id); if (el._markup !== html) { el.innerHTML = html; el._markup = html; } };
  const options = (from, to, selected, label) => Array.from({ length: to - from + 1 }, (_, i) => {
    const n = from + i;
    return `<option value="${n}"${n === selected ? " selected" : ""}>${label} ${n}</option>`;
  }).join("");

  function draw() {
    if (location.hash !== "#meals/pregnancy") return;
    const { pid, people, date, dues, meals, sets, hasFoods, ready } = state();
    const person = people.find((p) => p.id === pid);
    if (!person) return;
    const due = dues[pid] || "", position = calendarDay(due, date);
    const context = [pid, date, due].join("/");
    if (context !== lastContext) {
      ({ week, day } = position || { week: 1, day: 1 });
      lastContext = context;
    }
    const monthIndex = monthOf(week), month = MONTHS[monthIndex];
    put("pgPerson", people.map((p) => `<option value="${esc(p.id)}"${p.id === pid ? " selected" : ""}>${esc(p.name)}</option>`).join(""));
    $("pgDate").value = date;
    $("pgDate").max = today();
    $("pgDate").min = addDays(today(), -374);
    put("pgMonth", options(1, 9, monthIndex + 1, "Month"));
    put("pgWeek", options(month.from, month.to, week, "Week"));
    $("pgMonth").value = monthIndex + 1;
    $("pgWeek").value = week;
    $("pgStage").textContent = `Trimester ${week <= 12 ? 1 : week <= 28 ? 2 : 3} · Weeks ${month.from}–${month.to} of 40`;
    $("pgFocus").textContent = month.title;
    $("pgWhy").textContent = month.why;
    $("pgTip").textContent = month.tip;
    put("pgDays", Array.from({ length: 7 }, (_, i) => `<button type="button" class="chip" data-pg-day="${i+1}" aria-label="Day ${i+1}" aria-pressed="${i+1 === day}">${i+1}</button>`).join(""));
    $("pgDayTitle").textContent = `Week ${week} · Day ${day}`;
    const owner = canEdit(pid);
    $("pgFollow").hidden = !owner;
    $("pgFollowForm").querySelector("fieldset").disabled = !ready;
    if (lastDue !== pid + "/" + due) {
      $("pgDue").value = due;
      lastDue = pid + "/" + due;
    }
    $("pgDue").max = addDays(today(), 280);
    $("pgDue").min = addDays(today(), -28);
    $("pgEnd").hidden = !due;
    $("pgCurrent").hidden = !position || (position.week === week && position.day === day);
    $("pgFollowing").textContent = due ? `Following the menu for a due date of ${fmt(due, { day: "numeric", month: "short", year: "numeric" })}.` : "Follow my pregnancy";
    $("pgReadOnly").innerHTML = owner ? "" : viewOnly(pid, "meals");
    const dateLabel = date === today() ? "today" : fmt(date, { day: "numeric", month: "short", year: "numeric" });
    const inHistory = date >= $("pgDate").min && date <= today();
    $("pgLogFor").textContent = inHistory ? `${person.name}’s meal log · ${dateLabel}` : "Choose a recent log date to record a guide meal.";
    put("pgDishes", menu().map((dish) => {
      const id = guideLogId(pid, date, dish), logged = meals.some((m) => m.id === id), set = sets.find((s) => s.pregnancyDish === dish.id);
      return `<article class="pg-dish"><header><p class="eyebrow">${dish.moment || SLOTS[dish.slot]}</p><h3>${esc(dish.name)}</h3></header>
        <p>${esc(dish.why)}</p><details><summary>How to serve it</summary><p>${esc(dish.serve)}</p></details>
        <div class="actions">${logged ? '<a class="btn mini" href="#meals">Logged · View in Meals</a>' : owner ?
          `<button type="button" class="primary" data-pg-log="${dish.id}"${!ready || !inHistory || pending.has(id) ? " disabled" : ""}>${hasFoods(set) ? "Review portions" : "Log as eaten"}</button>` : ""}
        <button type="button" class="mini" data-cart-dish="${dish.id}">Add to cart</button>
        ${owner && !set ? `<button type="button" class="mini" data-pg-set="${dish.id}">Make a meal set</button>` : ""}</div></article>`;
    }).join(""));
    const stats = guideStats(meals, pid, date);
    $("pgStatsTitle").textContent = `${person.name}’s last 7 days`;
    $("pgStatsDates").textContent = `${fmt(addDays(date, -6), { month: "short", day: "numeric" })} – ${fmt(date, { month: "short", day: "numeric" })} · Meals logged from this guide`;
    put("pgStats", [[stats.meals, "Meals logged"], [stats.days, "Days logged"], [stats.dishes, "Different dishes"]]
      .map(([n, label]) => `<div><b>${n}</b><small>${label}</small></div>`).join(""));
  }

  host.addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.id === "pgPerson") choosePerson(t.value);
    else if (t.id === "pgDate") { if (!t.reportValidity()) return; chooseDate(t.value); }
    else if (t.id === "pgMonth") { week = MONTHS[Number(t.value) - 1].from; day = 1; }
    else if (t.id === "pgWeek") { week = Number(t.value); day = 1; }
    else return;
    draw();
  });
  host.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.pgDay) {
      day = Number(b.dataset.pgDay); draw();
      $("pgDays").querySelector(`[data-pg-day="${day}"]`).focus({ preventScroll: true });
      return;
    }
    if (b.id === "pgCurrent") { lastContext = ""; draw(); return; }
    const { pid, date, sets, hasFoods, meals, ready } = state();
    if (!canEdit(pid) || !ready) return;
    if (b.id === "pgEnd") { await saveDue(pid, ""); return; }
    const dish = menu().find((d) => d.id === (b.dataset.pgLog || b.dataset.pgSet));
    if (!dish) return;
    if (b.dataset.pgSet) { openSet(dish); return; }
    const id = guideLogId(pid, date, dish), set = sets.find((s) => s.pregnancyDish === dish.id);
    if (pending.has(id) || meals.some((m) => m.id === id)) return;
    if (hasFoods(set)) { openPlate(dish, week, day, set); return; }
    pending.add(id); draw();
    try { await logDish(id, dish, week, day); }
    finally { pending.delete(id); draw(); }
  });
  $("pgFollowForm").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const { pid, ready } = state(), input = $("pgDue");
    if (ready && canEdit(pid) && input.reportValidity()) await saveDue(pid, input.value);
  });
  addEventListener("hashchange", draw);
  return draw;
}
