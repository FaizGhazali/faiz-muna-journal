// "Shop for the week" of the pregnancy menu: a pop-up over Meals (#pgSheet) with one tap per grocery. What Stocky
// says is at home, or is already on the shopping list, starts off. Saving stays on Meals.
import { $, esc, fmt } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { groceryList } from "../../logic/pregnancy.js";
import { AISLES, AKA, GROCERIES } from "./pregnancygroceries.js";

const day = (d) => fmt(d, { day: "numeric", month: "short" });
const span = (days) => (days.length > 1 ? `${day(days[0])} – ${day(days.at(-1))}` : day(days[0]));

// `groceryState(name, otherNames)` → { item?, home, listed } from Stocky; `addGroceries(rows, label)` saves them.
export function initGuideShop({ groceryState, addGroceries, menuOn }) {
  const sheet = $("pgSheet");
  let weeks = [], tab = 0, dish = null, aisles = [], on = new Set(), touched = false;

  function load() {
    aisles = groceryList(dish ? [dish] : weeks[tab].flatMap(menuOn), GROCERIES, AISLES)
      .map((a) => ({ ...a, items: a.items.map((i) => ({ ...i, ...groceryState(i.name, (AKA[i.name] || "").split("|")) })) }));
    on = new Set(aisles.flatMap((a) => a.items).filter((i) => !i.home && !i.listed).map((i) => i.name));
    touched = false;
    draw();
  }
  function draw() {
    sheet.innerHTML = `<div class="gsin pg-shop">
      <div class="mhead"><h3 id="pgSheetTitle">${dish ? esc(dish.name) : "Shop for the week"}</h3><button type="button" class="mini" data-shop="close" aria-label="Close">✕</button></div>
      ${dish ? "" : `<div class="chips" role="group" aria-label="Which week">${weeks.map((w, i) => `<button type="button" class="chip" data-shop="tab" data-i="${i}" aria-pressed="${i === tab}">${esc(span(w))}</button>`).join("")}</div>`}
      <p class="note">Tap to leave out or put back.${aisles.some((a) => a.items.some((i) => i.home)) ? " What's at home is left out." : ""}</p>
      ${aisles.map((a) => `<section><h4>${esc(a.name)}</h4><div class="pg-groceries">${a.items.map((i) => `<button type="button" data-shop="pick" data-name="${esc(i.name)}" aria-pressed="${on.has(i.name)}">
        <i aria-hidden="true">${ico("check")}</i><span><b>${esc(i.name)}</b>${i.home || i.listed ? `<small>${i.home ? "At home" : "On the list"}</small>` : i.uses > 1 ? `<small>${i.uses} meals</small>` : ""}</span></button>`).join("")}</div></section>`).join("")}
      <div class="pg-shopfoot"><button type="button" class="primary" data-shop="save"></button></div>
    </div>`;
    foot();
  }
  function foot() {
    const b = sheet.querySelector('[data-shop="save"]');
    b.disabled = !on.size;
    b.textContent = on.size ? `Add ${on.size} to the shopping list` : "Nothing to add";
  }
  const show = () => { load(); if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; };

  sheet.addEventListener("click", async (ev) => {
    if (ev.target === sheet) { if (!touched) sheet.close(); return; } // tap outside closes, unless it would lose picks
    const b = ev.target.closest("[data-shop]"); if (!b) return;
    const act = b.dataset.shop;
    if (act === "close") sheet.close();
    if (act === "tab") { tab = Number(b.dataset.i); load(); sheet.querySelector(`[data-shop="tab"][data-i="${tab}"]`).focus(); }
    if (act === "pick") { // only the tapped one changes, so nothing moves under the thumb
      const n = b.dataset.name; touched = true;
      on.has(n) ? on.delete(n) : on.add(n);
      b.setAttribute("aria-pressed", on.has(n)); foot();
    }
    if (act === "save") {
      const rows = aisles.flatMap((a) => a.items).filter((i) => on.has(i.name)).map(({ name, uses, item }) => ({ name, uses, ...(item ? { item } : {}) }));
      b.disabled = true;
      try { await addGroceries(rows, dish ? dish.name : span(weeks[tab])); sheet.close(); }
      catch (_) { b.disabled = false; }
    }
  });
  return {
    openWeeks(list) { weeks = list.filter((w) => w.length); tab = 0; dish = null; show(); },
    openDish(d) { dish = d; show(); },
  };
}
