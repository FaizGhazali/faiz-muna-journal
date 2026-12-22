// "Start using Ledger": the step-by-step guide's lessons and how each one knows it's done (Dec 2026, Ledger-Complete).
// Pure: no Firebase, no DOM. Tests: tests/ledgerguide.test.mjs. The walkthrough steps (what to light up) are in
// features/ledger/guide.js; this file says what each lesson is and reads completion from real records, never from a tap on
// Next. Progress is per person: prefs/{person}.ledgerGuide = { lessons: { [id]: { state, at } }, noDebts?, paused?, at }.
//
// States: done (the records show it), learned (walked through, nothing needed saving), practised (done in the practice
// journal), skipped, todo. A household step one partner finished counts for the other too (never nag to redo it).
export const LESSONS = [
  { id: "money", n: 1, title: "Where is my money?", short: "Add one account and its balance", tab: "accounts", optional: false,
    success: "Your account shows the known total, how many balances are still unknown, and the day each was last checked." },
  { id: "owe", n: 2, title: "What do I owe?", short: "Add a card, loan or PayLater, or say you have none", tab: "accounts", optional: false,
    success: "Each debt is counted once, with the next amount due." },
  { id: "spend", n: 3, title: "What can we spend?", short: "Payday, income, bills and savings", tab: "plan", optional: false,
    success: "This month shows what's left in the plan and the cash you really have, and why they differ." },
  { id: "day", n: 4, title: "Log a normal day", short: "Add one purchase and find it in Spending", tab: "month", optional: false,
    success: "Exactly one purchase is in Spending, and the budget changed by its amount." },
  { id: "move", n: 5, title: "Move money without double-counting", short: "Transfers, top-ups, ATM and card repayments", tab: "accounts", optional: true,
    success: "A transfer changes both balances and leaves total cash and spending as they were." },
  { id: "cards", n: 6, title: "Use cards and statements", short: "What's due, statements and rebates", tab: "cards", optional: true,
    success: "You can tell what's owed from what the statement still needs, and where a missing rebate shows." },
  { id: "save", n: 7, title: "Use savings", short: "Goals, withdrawals and split funding", tab: "plan", optional: true,
    success: "A purchase paid partly from savings is one purchase, with both histories showing it." },
  { id: "catchup", n: 8, title: "I missed a few weeks", short: "Check balances and review what's left", tab: "accounts", optional: true,
    success: "One item resolved, the Later list found, and you know why a balanced account can still miss spending." },
  { id: "together", n: 9, title: "Keep it accurate together", short: "The routine, who changes what, monthly review", tab: "plan", optional: true,
    success: "You're back at this checklist with your real progress, and can resume any lesson." },
];
export const ROUTINE = [
  { when: "After buying something", what: "Record the purchase once. If the other person already logged it, check the match first." },
  { when: "At the end of the day", what: "Check recent items and anything still waiting to save. Fix mistakes on the original entry." },
  { when: "Weekly", what: "Check balances, transfers and Later items together. Start with one account if time is short." },
  { when: "On statement day", what: "Match the imported lines, confirm what's still due and check the rebate that came in." },
  { when: "On payday", what: "Confirm income, review bills, savings and remaining debt, then decide what to carry forward." },
];
export const lessonById = (id) => LESSONS.find((l) => l.id === id) ?? null;

/** What the records say, per lesson. facts (from the live data, see features/ledger/guide.js):
 *  { accounts, knownAccounts, debts, noDebts, plan, income, bills, myPurchases, transfers, statements, goals, goalMoves,
 *    checks, inboxResolved, reviews } — counts or booleans. */
export function recordsShow(id, f = {}) {
  switch (id) {
    case "money": return (f.knownAccounts ?? 0) > 0;
    case "owe": return (f.debts ?? 0) > 0 || !!f.noDebts;
    case "spend": return !!f.plan && ((f.income ?? 0) > 0 || !!f.planIncome);
    case "day": return (f.myPurchases ?? 0) > 0;
    case "move": return (f.transfers ?? 0) > 0;
    case "cards": return (f.statements ?? 0) > 0;
    case "save": return (f.goals ?? 0) > 0 && (f.goalMoves ?? 0) > 0;
    case "catchup": return (f.checks ?? 0) > 0;
    case "together": return (f.reviews ?? 0) > 0;
    default: return false;
  }
}
/** One lesson's state for this person: the records first (they can't be faked by a tap), then what was saved in progress. */
export function lessonState(id, facts, progress = {}) {
  if (recordsShow(id, facts)) return "done";
  const p = progress.lessons?.[id]?.state;
  return ["learned", "practised", "skipped"].includes(p) ? p : "todo";
}
/** The checklist: every lesson with its state, the next useful one (first required not done or learned, then optional),
 *  and how many are finished. Finished = done, learned or practised; skipped is set aside, never "finished". */
export function checklist(facts, progress = {}) {
  const rows = LESSONS.map((l) => ({ ...l, state: lessonState(l.id, facts, progress) }));
  const finished = (s) => s === "done" || s === "learned" || s === "practised";
  const next = rows.find((r) => !r.optional && r.state === "todo") ?? rows.find((r) => r.optional && r.state === "todo") ?? null;
  const required = rows.filter((r) => !r.optional);
  return { rows, next, finished: rows.filter((r) => finished(r.state)).length, total: rows.length,
    started: Object.keys(progress.lessons ?? {}).length > 0 || rows.some((r) => r.state === "done"),
    ready: required.every((r) => finished(r.state) || r.state === "skipped"), paused: !!progress.paused };
}
/** Progress after a lesson changes state (a new object; the caller saves it to prefs). Restarting the tour clears only the
 *  saved progress: records (money, accounts) are never touched, so lessons the records prove stay done. */
export function withLesson(progress = {}, id, state, at) {
  return { ...progress, lessons: { ...(progress.lessons ?? {}), [id]: { state, at } }, paused: false, at };
}
export const restarted = (progress = {}, at) => ({ lessons: {}, noDebts: progress.noDebts ?? false, paused: false, restartedAt: at, at });
export const pausedNow = (progress = {}, at) => ({ ...progress, paused: true, at });
/** Should "Start using Ledger" show on This month? Until every required lesson is finished or set aside, unless hidden. */
export const showStart = (facts, progress = {}) => !progress.hidden && !checklist(facts, progress).ready;

// Search words (English and Malay) that open the guide from Search → Show me how.
export const GUIDE_WORDS = ["akaun", "baki", "pindahan", "belanja", "hutang", "penyata", "simpanan", "kad kredit", "duit", "gaji", "account", "accounts", "balance", "transfer", "debt", "statement", "savings", "guide", "start", "setup"];
