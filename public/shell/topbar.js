// Phone top bar (decided 8 Dec 2026, from mock-up B: "Faiz · Habits ▾"). Under 560 px the title, its line and the For
// switch fold away behind one small bar naming whose journal it is and which page; tapping it opens them in place,
// picking a page or a person shuts it again. Wider screens never see the bar (CSS), so nothing changes there.
// The primary links (#nav, shell/nav.js) are never folded (decided 21 Dec 2026): on phones they sit right under this bar,
// outside the folded part, and move back under the title on wider screens, so the reading and focus order follow the screen.
import { $, esc } from "../core/util.js";
import { spot } from "../core/spots.js";
import { journalOfView } from "../logic/nav.js";

// The folded part: the title block and the For switch's line (index.html). The bar controls exactly these.
const PANEL = ["topHead", "navRow"];
const PHONE = "(max-width: 560px)";
// Each journal's picture leads the bar (core/spots.js, by the journal a page is in); shared pages have none.
const PAGES = { today: "Today", grow: "Grow · My day", home: "Health", baseline: "Baseline", meals: "Meals", ledger: "Ledger", diary: "Dearly", stocky: "Stocky", mealsets: "Meals", soon: "Coming soon",
  guide: "Show me how", calendar: "Calendar", activities: "Pursuits", hbview: "Habits", recap: "Fitness recap", train: "Running", crochet: "Crochet", mastery: "Mastery", fitness: "Fitness", mood: "Mood" };
// Where the full name doesn't fit the bar, the shorter one (the primary row right under it already says Grow).
const SHORT = { grow: "My day" };

export function initTopBar() {
  const app = $("app"), bar = document.createElement("button");
  bar.type = "button"; bar.id = "topBar"; bar.className = "topbar"; bar.setAttribute("aria-expanded", "false"); bar.setAttribute("aria-controls", PANEL.join(" "));
  // The phone's date shortcut sits beside the bar, even while it's folded: today's day number, opening the Calendar.
  const line = document.createElement("div"), cal = document.createElement("a");
  line.className = "topline";
  cal.id = "calShort"; cal.className = "calshort"; cal.href = "#calendar"; cal.setAttribute("aria-label", "Calendar, today");
  cal.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-calendar"/></svg><b>${new Date().getDate()}</b>`;
  const refreshDate = () => { const day = new Date().getDate(); cal.querySelector("b").textContent = day; cal.setAttribute("aria-label", `Calendar, today ${day}`); };
  let midnight;
  const armMidnight = () => { clearTimeout(midnight); const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1); midnight = setTimeout(() => { refreshDate(); armMidnight(); }, next - now); };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { refreshDate(); armMidnight(); } });
  refreshDate(); armMidnight();
  // Search features (shell/discovery.js) sits beside it too, so finding "minyak" never means opening the bar first.
  const find = document.createElement("button");
  find.type = "button"; find.id = "findShort"; find.className = "calshort"; find.dataset.find = ""; find.setAttribute("aria-label", "Find a feature (search)");
  find.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-search"/></svg>`;
  // Quick add (shell/daily.js): the journal's own forms from any page, one tap away even while the bar is folded.
  const quick = document.createElement("button");
  quick.type = "button"; quick.id = "quickShort"; quick.className = "calshort"; quick.dataset.quick = ""; quick.setAttribute("aria-label", "Quick add");
  quick.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-plus"/></svg>`;
  line.append(bar, quick, find, cal);
  app.querySelector("header.top").before(line);
  // The primary links: under the bar on a phone, under the title (and the banner) elsewhere. One #nav, moved, never copied.
  const nav = $("nav"), mq = matchMedia(PHONE);
  const placeNav = () => { if (mq.matches) { if (line.nextElementSibling !== nav) line.after(nav); } else if ($("navRow").previousElementSibling !== nav) $("navRow").before(nav); };
  mq.addEventListener("change", placeNav);
  placeNav();
  const set = (open) => { app.classList.toggle("top-open", open); bar.setAttribute("aria-expanded", String(open)); };
  bar.addEventListener("click", () => set(!app.classList.contains("top-open")));
  app.addEventListener("click", (ev) => {
    if (ev.defaultPrevented && ev.target.closest("#nav a, #calShort")) set(false);
  });
  const paint = () => {
    const view = Object.keys(PAGES).find((id) => $(id) && !$(id).hidden);
    const who = $("meBox") && !$("meBox").hidden ? $("me").querySelector("input:checked + label")?.textContent.trim() : "";
    const name = (page) => [who, page].filter(Boolean).join(" · ");
    const readOnly = who && !$("meRo").hidden;
    const text = name(PAGES[view] || "Journal"), sp = journalOfView(view) || "", key = `${text}${sp}${bar.clientWidth}:${readOnly}`;
    if (bar.dataset.text === key) return; // unchanged: don't touch the DOM (the observer would fire again)
    bar.dataset.text = key;
    bar.innerHTML = `${spot(sp, "tb-spot")}<span>${esc(text)}</span><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
    const span = bar.querySelector("span:not(.tb-spot)"), short = SHORT[view];
    if (short && span && span.scrollWidth > span.clientWidth) span.textContent = name(short); // "Amir · My day" before "Amir · Grow · M…"
    // On the narrowest phones the active tabs already identify the page. Keep the person's name readable.
    if (who && sp && span.scrollWidth > span.clientWidth) span.textContent = who;
    if (readOnly) {
      const status = document.createElement("small");
      status.textContent = "View only";
      span.append(status);
    }
    bar.setAttribute("aria-label", text + (readOnly ? ", View only" : ""));
  };
  addEventListener("resize", () => requestAnimationFrame(paint));
  addEventListener("hashchange", () => { set(false); requestAnimationFrame(paint); });
  $("me").addEventListener("change", () => { set(false); requestAnimationFrame(paint); });
  // Views and the For switch are shown / hidden by other modules: repaint whenever that happens.
  const mo = new MutationObserver(() => requestAnimationFrame(paint));
  mo.observe(app, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
  mo.observe($("me"), { childList: true, subtree: true });
  paint();
}
