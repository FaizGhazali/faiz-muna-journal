// Short names for pages, by address, for "← Back to Baseline" (core/returnto.js). Pure.
const NAMES = [
  ["#grow", "Today"], ["#health", "Health"], ["#baseline", "Baseline"], ["#habits", "Habits"],
  ["#activities", "My list"], ["#pursuits", "Pursuits"], ["#train", "Running"], ["#crochet", "Crochet"], ["#fitness", "Fitness"],
  ["#next", "Today"], ["#mealsets", "Meal sets"], ["#meals", "Meals"], ["#diary", "Dearly"], ["#mood", "Mood"],
  ["#stocky", "Stocky"], ["#ledger", "Ledger"], ["#calendar", "Calendar"], ["#guide", "Show me how"],
];

/** The page's name for a hash: "#baseline" → "Baseline", "#calendar/2026-12-16" → "Calendar", "" → "Dashboard". */
export function placeName(hash) {
  const h = String(hash || "").split("?")[0];
  if (!h || h === "#") return "Dashboard";
  const head = h.split("/")[0];
  const hit = NAMES.find(([k]) => k === head);
  return hit ? hit[1] : "where you were";
}
