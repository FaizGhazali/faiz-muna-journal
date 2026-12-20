// Phone top bar (decided 8 Dec 2026, from mock-up B: "Faiz · Habits ▾"). Under 560 px the title, its line, the tabs
// and the For switch fold away behind one small bar naming whose journal it is and which page; tapping it opens them
// in place, picking a page or a person shuts it again. Wider screens never see the bar (CSS), so nothing changes there.
import { $, esc } from "../core/util.js";
import { spot } from "../core/spots.js";

// Each journal's picture leads the bar (core/spots.js); Grow's pages show Grow's.
const SPOT_OF = { grow: "weight", home: "weight", activities: "weight", hbview: "weight", train: "weight", crochet: "weight", mastery: "weight", fitness: "weight",
  meals: "meals", mealsets: "meals", diary: "diary", stocky: "stocky", ledger: "ledger" };
const PAGES = { today: "Today", grow: "Grow Today", home: "Health", meals: "Meals", ledger: "Ledger", diary: "Dearly", stocky: "Stocky", mealsets: "Meal sets", soon: "Coming soon",
  guide: "Show me how", calendar: "Calendar", activities: "Pursuits", hbview: "Habits", train: "Running", crochet: "Crochet", mastery: "Mastery", fitness: "Fitness", mood: "Mood" };

export function initTopBar() {
  const app = $("app"), bar = document.createElement("button");
  bar.type = "button"; bar.id = "topBar"; bar.className = "topbar"; bar.setAttribute("aria-expanded", "false"); bar.setAttribute("aria-controls", "topPanel");
  // The phone's date shortcut sits beside the bar, even while it's folded: today's day number, opening the Calendar.
  const line = document.createElement("div"), cal = document.createElement("a");
  line.className = "topline";
  cal.id = "calShort"; cal.className = "calshort"; cal.href = "#calendar"; cal.setAttribute("aria-label", "Calendar, today");
  cal.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-calendar"/></svg><b>${new Date().getDate()}</b>`;
  // Search features (shell/discovery.js) sits beside it too, so finding "minyak" never means opening the bar first.
  const find = document.createElement("button");
  find.type = "button"; find.id = "findShort"; find.className = "calshort"; find.dataset.find = ""; find.setAttribute("aria-label", "Search features");
  find.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-search"/></svg>`;
  // Quick add (shell/daily.js): the journal's own forms from any page, one tap away even while the bar is folded.
  const quick = document.createElement("button");
  quick.type = "button"; quick.id = "quickShort"; quick.className = "calshort"; quick.dataset.quick = ""; quick.setAttribute("aria-label", "Quick add");
  quick.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-plus"/></svg>`;
  line.append(bar, quick, find, cal);
  app.querySelector("header.top").before(line);
  const set = (open) => { app.classList.toggle("top-open", open); bar.setAttribute("aria-expanded", String(open)); };
  bar.addEventListener("click", () => set(!app.classList.contains("top-open")));
  const paint = () => {
    const view = Object.keys(PAGES).find((id) => $(id) && !$(id).hidden);
    const who = $("meBox") && !$("meBox").hidden ? $("me").querySelector("input:checked + label")?.textContent.trim() : "";
    const text = [who, PAGES[view] || "Journal"].filter(Boolean).join(" · "), sp = SPOT_OF[view] || "";
    if (bar.dataset.text === text + sp) return; // unchanged: don't touch the DOM (the observer would fire again)
    bar.dataset.text = text + sp;
    bar.innerHTML = `${spot(sp, "tb-spot")}<span>${esc(text)}</span><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
  };
  addEventListener("hashchange", () => { set(false); requestAnimationFrame(paint); });
  $("me").addEventListener("change", () => { set(false); requestAnimationFrame(paint); });
  // Views and the For switch are shown / hidden by other modules: repaint whenever that happens.
  const mo = new MutationObserver(() => requestAnimationFrame(paint));
  mo.observe(app, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
  mo.observe($("me"), { childList: true, subtree: true });
  paint();
}
