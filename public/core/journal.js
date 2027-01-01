// Which journal this phone shows (picked on the wheel or on its link in the primary row): kept per device in
// localStorage "journal-type". App-level state shared by the wheel (mealsui.js), the primary links (shell/nav.js) and
// the view switcher (showView in activities.js). The route table itself is logic/nav.js (pure, tested), imported here
// like core/face.js imports logic/mood.js, so there is one table of roots, not two.
import { rootView, pickPlan } from "../logic/nav.js";
import { viewOf } from "../logic/grow.js";

export const JOURNAL_KEY = "journal-type";
const FIRST = "meals";

export function currentJournal() { try { return localStorage.getItem(JOURNAL_KEY) ?? FIRST; } catch (_) { return FIRST; } }
export function setJournal(id) { try { localStorage.setItem(JOURNAL_KEY, id); } catch (_) {} }

// The view an empty address opens: the last journal picked on this phone, Meals at first. The "weight" id is
// Grow now (decided 15 Dec 2026), kept so saved picks still work: it opens Grow's My day.
export const journalView = () => rootView(currentJournal());
/** The page on screen now (the address, or the picked journal for an empty one). */
export const viewNow = () => viewOf(location.hash, journalView());

/** A deliberate pick of a journal (a plain tap on its primary link, or the wheel): the one place a pick is saved.
 *  target = a nav id ("today", "grow", "calendar", …) or a wheel id ("weight"). A bare dashboard address is pinned to
 *  the journal it showed first (replaceState keeps path, query and history state, no new entry), so Back still lands
 *  there; then the pick is saved and its root opened. Already on that root: back to the top, no new history, nothing
 *  reset. Never called on a passive hashchange, a deep link, Search, a tour, a hand-off or Back / Forward. */
export function pickJournal(target) {
  const plan = pickPlan(location.hash, currentJournal(), target);
  if (!plan) return false;
  if (plan.pin) history.replaceState(history.state, "", location.pathname + location.search + plan.pin);
  if (plan.save) setJournal(plan.save);
  if (plan.go) location.hash = plan.go;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  scrollTo({ top: 0, behavior: plan.go || reduced ? "auto" : "smooth" });
  return true;
}

// Each journal has its own dashboard: Grow's Health shows the full person cards, Meals shows only its own
// part of each person card under its own cards, Dearly, Stocky and Ledger keep to themselves. `people` = which part of the
// person cards shows. Grow's pages (grow, home = Health, hbview, activities, crochet, train, fitness) have Grow's header.
export const DASH = {
  today: { line: "What deserves your attention now." }, // the app-wide Today (features/today), shared view: no chapter, no For
  grow: { line: "What small step can we take today?" },
  baseline: { line: "What we know about each of us so far, and what's missing." },
  home: { people: "weight", line: "Our goal: both of us in the normal BMI range, 18.5 to 24.9." },
  recap: { line: "Your week and month of training, ready to share." },
  meals: { people: "meals", line: "What we eat each day, and how it fits what we burn." },
  ledger: { line: "Where our money goes, and what's left this month." },
  diary: { line: "A few words a day, kept for later." },
  stocky: { line: "What's at home, and what to buy next." },
  activities: { line: "Things we're learning, making and trying." },
  hbview: { line: "A month of habits, one ring each, until they're simply you." },
  train: { line: "One easy session at a time, all the way to race day." },
  crochet: { line: "Patterns to make, one round at a time." },
  mastery: { line: "Story worlds to master, one film at a time." },
  mood: { line: "How our days felt, and what goes with the good ones." },
  fitness: { line: "How each run went, and how it's changing." },
  mealsets: { line: "Our foods and the meals we make often." },
  calendar: { line: "What's on this day, for both of us." },
};
export const DASH_LINE = "One journal for the two of us.";
