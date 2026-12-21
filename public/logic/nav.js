// Primary navigation (decided 21 Dec 2026, CLAUDE-NAVIGATION.md): five named journals beside the app-wide Today, plus
// the Calendar, in place of the old "Dashboard" tab that showed whichever journal was last picked on the wheel. Pure:
// the one table of who owns which page and where each journal's root is, shared by the links (shell/nav.js), the wheel
// (features/meals/mealsui.js), the view switcher (showView in activities.js), the phone top bar and the saved pick
// (core/journal.js). No DOM, storage or history here; tested in tests/nav.test.mjs.
import { growTab } from "./grow.js";

// The saved pick ("journal-type") keeps its old ids: "weight" is Grow (decided 15 Dec 2026), so saved picks still work.
export const JOURNAL_IDS = ["meals", "weight", "diary", "stocky", "ledger"];
export const DEFAULT_JOURNAL = "meals"; // nothing saved yet (or something unknown): Meals, as before

// The primary row, in order, on every screen. `journal` = the explicit saved pick a plain tap remembers (none for Today
// and the Calendar, which are shared views). `root` = the view its address opens.
export const NAV = [
  { id: "today", label: "Today", href: "#today", root: "today", journal: null },
  { id: "meals", label: "Meals", href: "#meals", root: "meals", journal: "meals" },
  { id: "grow", label: "Grow", href: "#grow", root: "grow", journal: "weight" },
  { id: "dearly", label: "Dearly", href: "#diary", root: "diary", journal: "diary" },
  { id: "stocky", label: "Stocky", href: "#stocky", root: "stocky", journal: "stocky" },
  { id: "ledger", label: "Ledger", href: "#ledger", root: "ledger", journal: "ledger" },
  { id: "calendar", label: "Calendar", href: "#calendar", root: "calendar", journal: null },
];
const BY_JOURNAL = Object.fromEntries(NAV.filter((n) => n.journal).map((n) => [n.journal, n]));

/** A saved pick, tidied: a known journal id, else Meals (unset, removed or an old placeholder slot). */
export const cleanJournal = (id) => (JOURNAL_IDS.includes(id) ? id : DEFAULT_JOURNAL);
/** The view a journal's root opens: weight → grow (Grow's My day), diary → diary, …, unknown → meals. */
export const rootView = (id) => BY_JOURNAL[cleanJournal(id)].root;
/** The journal's own address: "#grow", "#meals", "#diary", "#stocky", "#ledger". */
export const rootHash = (id) => BY_JOURNAL[cleanJournal(id)].href;

// Pages that belong to a journal without being one of Grow's tabs. Shared views (today, calendar, guide, soon) have none.
const OWNER = { meals: "meals", mealsets: "meals", diary: "diary", mood: "diary", stocky: "stocky", ledger: "ledger" };
/** Which journal a view belongs to (the wheel's id), or null for shared views. Every page with a Grow tab is Grow's. */
export const journalOfView = (view) => (growTab(view) ? "weight" : OWNER[view] || null);

/** Which primary destination is current for a resolved view: "today", "calendar", a journal's nav id, or null
 *  (Show me how, Coming soon). Always from the page on screen, never from the saved pick alone. */
export function navOf(view) {
  if (view === "today" || view === "calendar") return view;
  const j = journalOfView(view);
  return j ? BY_JOURNAL[j].id : null;
}
export const navById = (id) => NAV.find((n) => n.id === id) || null;

/** An empty address ("" or "#") opens the picked journal's dashboard: it resolves later, so it moves with the pick. */
export const isBare = (hash) => !hash || hash === "#";

/** What a deliberate pick of a journal (a plain tap on its link, or the wheel) does, decided from the address now:
 *  - pin: the address to put on the current history entry first (replaceState, no new entry), so Back from a bare
 *    dashboard still returns to the journal it showed, not the new pick; null when nothing needs pinning.
 *  - go: the address to navigate to, or null when already on that journal's root (then just back to the top).
 *  - save: the journal id to remember (journal-type). Today and the Calendar save nothing. */
export function pickPlan(hash, saved, target) {
  const dest = NAV.find((n) => n.id === target || (n.journal && n.journal === target));
  if (!dest) return null;
  const bare = isBare(hash), here = bare ? rootHash(saved) : hash;
  // Only a change of the saved pick moves what a bare address means, so only then is it pinned (Today, the Calendar
  // and the same journal leave the history entry exactly as it was).
  const moves = !!dest.journal && dest.journal !== cleanJournal(saved);
  return { pin: bare && moves ? here : null, go: here === dest.href ? null : dest.href, save: dest.journal };
}
