// Short names for pages, by address, for "← Back to Baseline" (core/returnto.js). Pure.
const NAMES = [
  ["#today", "Today"], ["#grow", "Grow · My day"], ["#health", "Health"], ["#baseline", "Baseline"], ["#recap", "Fitness recap"], ["#habits", "Habits"],
  ["#activities", "My list"], ["#pursuits", "Pursuits"], ["#train", "Running"], ["#crochet", "Crochet"], ["#mastery", "Mastery"], ["#fitness", "Fitness"],
  ["#next", "Grow · My day"], ["#mealsets", "Foods & sets"], ["#meals", "Meals"], ["#diary", "Dearly"], ["#mood", "Mood"],
  ["#stocky", "Stocky"], ["#ledger", "Ledger"], ["#calendar", "Calendar"], ["#guide", "Show me how"],
  // Full addresses under a head above (checked first): a Meals tab that has its own name (22 Dec 2026).
  ["#ledger/spending", "Ledger · Spending"], ["#ledger/cards", "Ledger · Cards"], ["#ledger/plan", "Ledger · Plan"],
  ["#meals/insights", "Meals · Insights"], ["#meals/pregnancy", "Pregnancy menu"],
];

/** The page's name for a hash: "#baseline" → "Baseline", "#calendar/2026-12-16" → "Calendar", "" → "your journal"
 *  (an empty address is whichever journal is picked; core/returnto.js names it from its own address first). */
export function placeName(hash) {
  const h = String(hash || "").split("?")[0];
  if (!h || h === "#") return "your journal";
  const head = h.split("/")[0];
  const hit = NAMES.find(([k]) => k === h) || NAMES.find(([k]) => k === head); // a full address first, then its page
  return hit ? hit[1] : "where you were";
}

// Which journal a page belongs to, so a tap that crosses from one to another hands off by itself (core/returnto.js),
// while moves inside one journal (Health → Baseline, Meals → Meal sets and back) don't.
const AREAS = {
  grow: ["#grow", "#health", "#baseline", "#recap", "#habits", "#activities", "#pursuits", "#train", "#crochet", "#mastery", "#fitness", "#next"],
  today: ["#today"], meals: ["#meals", "#mealsets"], diary: ["#diary", "#mood"], stocky: ["#stocky"], ledger: ["#ledger"], calendar: ["#calendar"],
};
/** "#baseline" → "grow", "#mealsets" → "meals", "" → "" (the dashboard: whichever journal is picked), unknown → the page itself. */
export function areaOf(hash) {
  const h = String(hash || "").split("?")[0];
  if (!h || h === "#") return "";
  const head = h.split("/")[0];
  for (const [area, heads] of Object.entries(AREAS)) if (heads.includes(head)) return area;
  return head;
}
