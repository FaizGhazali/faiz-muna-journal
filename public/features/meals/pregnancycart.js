import { $, addDays, esc, fmt, parse, today } from "../../core/util.js";
import { calendarDay, dailyMenu } from "../../logic/pregnancy.js";
import { DISHES } from "./pregnancymenu.js";

// Everyday shopping names are shared across dishes so a weekly cart lists each item once.
const groceries = {
  "thosai-dhal": "Thosai|Dhal lentils|Guava",
  "banana-oats": "Oats|Pasteurised milk|Banana|Peanuts",
  "egg-toast": "Eggs|Wholemeal bread|Tomato|Orange",
  "chicken-bubur": "Rice|Chicken|Sawi",
  "idli": "Idli|Dhal lentils|Orange",
  "ubi-egg": "Sweet potato|Eggs|Pasteurised milk",
  "bihun-egg": "Bihun|Eggs|Sawi",
  "chapati-breakfast": "Wholemeal chapati|Chickpeas|Tomato",
  "papaya-oats": "Ripe papaya|Plain pasteurised yoghurt|Oats",
  "egg-nasilemak": "Rice|Coconut milk|Eggs|Cucumber|Sambal",
  "corn-toast": "Sweetcorn|Wholemeal bread|Peanut butter|Pasteurised milk",
  "tofu-bubur": "Rice|Tauhu|Carrot|Spring onion",
  "dhall-toast": "Wholemeal bread|Baked beans|Tomato",
  "banana-chap": "Wholemeal chapati|Peanut butter|Banana|Pasteurised milk",
  "ayam-bayam": "Rice|Chicken|Turmeric|Bayam|Guava",
  "tilapia-stim": "Tilapia|Rice|Kailan|Ginger",
  "tempeh-kacang": "Tempeh|Long beans|Rice|Orange",
  "beef-soup": "Lean beef|Rice|Cabbage",
  "dhal-rice": "Pumpkin|Dhal lentils|Rice|Sawi|Limau",
  "chicken-rice": "Chicken|Rice|Choy sum",
  "egg-kurma": "Eggs|Kurma spice mix|Rice|Bendi",
  "ayam-halia": "Chicken|Ginger|Rice|Pak choy",
  "patin-sup": "Tilapia|Tomato|Rice|Cabbage",
  "tauhu-tomato": "Tauhu|Tomato|Rice|Long beans",
  "daging-kunyit": "Lean beef|Turmeric|Rice|Kailan",
  "chickpea-chap": "Wholemeal chapati|Chickpeas|Bayam|Guava|Curry powder",
  "chicken-bihun": "Chicken|Bihun|Cabbage",
  "telur-sawi": "Eggs|Rice|Sawi|Orange",
  "tofu-soup": "Tauhu|Carrot|Sawi|Rice",
  "chicken-kentang": "Chicken|Potato|Rice|Carrot|Cabbage",
  "egg-tomato": "Tomato|Eggs|Rice|Choy sum",
  "tempeh-lime": "Tempeh|Turmeric|Onion|Rice|Kailan|Limau",
  "sardine-rice": "Canned sardines|Tomato|Rice|Bendi",
  "dhal-keledek": "Sweet potato|Dhal lentils|Wholemeal chapati|Cabbage",
  "ayam-kurma": "Chicken|Kurma spice mix|Rice|Bendi|Carrot",
  "tauhu-bihun": "Bihun|Tauhu|Pak choy",
  "ayam-tomato": "Chicken|Tomato|Rice|Long beans",
  "telur-bayam": "Bayam|Eggs|Rice|Tomato",
  "tauhu-kurma": "Tauhu|Kurma spice mix|Wholemeal chapati|Bendi",
  "ikan-kembung": "Ikan kembung|Rice|Bayam",
  "kacang-merah": "Canned kidney beans|Tomato|Rice|Cabbage",
  "ayam-labu": "Chicken|Pumpkin|Sawi|Rice",
  "yogurt-banana": "Plain pasteurised yoghurt|Banana",
  "guava-nuts": "Guava|Peanuts",
  "ubi-milk": "Sweet potato|Pasteurised milk",
  "orange-yogurt": "Orange|Plain pasteurised yoghurt",
  "corn-soy": "Sweetcorn|Calcium-fortified soya milk",
  "egg-crackers": "Eggs|Wholegrain crackers",
  "papaya-milk": "Ripe papaya|Pasteurised milk",
};

export function initGuideCart({ state, currentWeek, addGroceries }) {
  const host = $("pregnancy");
  $("pgDayTitle").insertAdjacentHTML("afterend", '<div class="actions"><button type="button" id="pgShopWeek">Shop next week</button><a href="#stocky">Shopping list</a></div><div id="pgCart" hidden></div>');
  const cart = $("pgCart");
  host.addEventListener("change", ev => {
    if (["pgPerson","pgWeek","pgMonth","pgDate"].includes(ev.target.id)) cart.hidden = true;
  });
  addEventListener("hashchange", () => { cart.hidden = true; });
  host.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.id === "pgCartCancel") { cart.hidden = true; return; }
    if (b.id === "pgCartSave") {
      const names = [...cart.querySelectorAll("input:checked")].map(i => i.value);
      if (!names.length) return;
      b.disabled = true;
      try { await addGroceries(names, cart.dataset.label); cart.hidden = true; location.hash = "#stocky"; }
      finally { b.disabled = false; }
      return;
    }
    if (b.id !== "pgShopWeek" && !b.dataset.cartDish) return;
    let dishes, label;
    if (b.dataset.cartDish) {
      dishes = Object.values(DISHES).flat().filter(d => d.id === b.dataset.cartDish);
      label = dishes[0].name;
    } else {
      const now = today(), monday = addDays(now, 7 - (parse(now).getDay()+6)%7);
      const { dues, pid } = state(), due = dues[pid];
      dishes = Array.from({ length:7 }, (_, i) => {
        const { week, day } = calendarDay(due, addDays(monday,i)) || { week:currentWeek(), day:i+1 };
        return dailyMenu(DISHES, week, day);
      }).flat();
      const short = d => fmt(d, { day:"numeric", month:"short" });
      label = short(monday) + " – " + short(addDays(monday,6)) + (due ? " · Due-date menu" : " · Menu week " + currentWeek());
    }
    const names = [...new Set(dishes.flatMap(d => groceries[d.id].split("|")))].sort();
    cart.innerHTML = `<h3>${esc(label)}</h3><p class="note">Untick groceries you already have. Choose quantities when you shop.</p><div class="chips">${names.map(n => `<label class="chip"><input type="checkbox" checked value="${esc(n)}"> ${esc(n)}</label>`).join("")}</div><div class="actions"><button type="button" class="primary" id="pgCartSave">Add to cart</button><button type="button" id="pgCartCancel">Cancel</button></div>`;
    cart.dataset.label = label;
    cart.hidden = false; cart.scrollIntoView({block:"center"});
  });
  cart.addEventListener("change", () => { $("pgCartSave").disabled = !cart.querySelector("input:checked"); });
}
