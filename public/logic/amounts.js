// Hide amounts, kind by kind (24 Dec 2026: "I can set what amount I want to reveal, don't just hide everything").
// KINDS = what someone can keep showing while amounts are hidden (shell/amounts.js draws the list); PLACES = where each
// kind is on screen (core/privacy.js asks for the nearest one around an amount). Pure: no DOM, no storage.
export const KINDS = [
  { id: "due", name: "Left to pay on cards", about: "Each statement's amount due" },
  { id: "total", name: "Total card balance", about: "With what's unbilled" },
  { id: "future", name: "Instalments and PayLater", about: "Future instalments and loans" },
  { id: "cashback", name: "Cashback", about: "Rebates, caps and tiers" },
  { id: "cash", name: "Bank, cash and savings", about: "Account balances and goals" },
  { id: "income", name: "Income", about: "Salary, extras, plan shares" },
  { id: "left", name: "Can still spend", about: "Per day and the forecast" },
  { id: "bills", name: "Bills", about: "Also in the Calendar" },
  { id: "spending", name: "Spending", about: "Shops, items and fuel" },
  { id: "other", name: "Everything else", about: "Tax, reviews, messages" },
];
// [selector, the kinds it shows]. More than one kind = shown only when all of them are. The place nearest the amount
// wins, so a marked row (data-amt) beats its card, and a card beats its page. No place = "other".
export const PLACES = [
  // Cards
  [".lcv-amt, .lcv-pamt, .lcv-mlist, .lcv-sumamt, .lcv-dates, .lcv-bd", "due"],
  [".lcv-gap, .lcv-track, .ltopup, #ledgerMonthSide .lm-reb small", "total cashback"], // "RM102 more to the next tier" and the top-up give the balance away
  [".lcv-scale, .lcv-panel, .lcashback, .lhist, #ledgerMonthSide .lm-reb, #ledgerRules", "cashback"],
  [".lcv-popup", "spending"],
  // Accounts, goals and their pop-ups
  ["#ledgerAccounts, #ledgerGoals, .lm-cashdl", "cash"],
  ["#ledgerAccounts .lac-card-row", "due total"],
  [".lcb-head, .lcb-card, .lcb-ref, .lcb-lines, .lcb-summary", "due total cash"],
  // Plan
  ["#ledgerIncome, #lpSumHost .lh-big, #lpTitle, #lpSumHost .lpamt small, #lpSumHost .lpover", "income"],
  ["#lpSumHost .lpleft, #lpSumHost .lpdonut .big, #ledgerMonth, #lmForecastCard, #ledgerMonthSide", "left"],
  ["#lpSumHost .lpdonut", "left spending"],
  ["#lpBillsHost, #lmBills, #calendar, #calSheet, #next, #activities", "bills"],
  ["#lpSumHost", "income bills spending"], // the note says "Bills RM2,725 (54% of income)"
  ["#ledgerAlloc", "future"],
  ["#ledgerAnalytics", "future income bills"],
  // Spending
  ["#ledgerSpending, #ledgerBreak, #ledgerList, #ledgerTrends, #ledgerSpend, #ledgerFuel, #lpSumHost .lpleg, #lpSumHost .lpamt, #shopSheet, #lcSheet, #lsSheet, #dyWeek, #drSheet", "spending"],
  ...KINDS.map((k) => [`[data-amt="${k.id}"]`, k.id]),
];
const IDS = new Set(KINDS.map((k) => k.id));

/** The saved choice, tidied: known kinds only, each once. Anything unreadable = nothing shown, so it errs on hiding. */
export const cleanShown = (x) => (Array.isArray(x) ? [...new Set(x)].filter((id) => IDS.has(id)) : []);
/** May an amount of these kinds ("due total") stay on screen? */
export const isShown = (kinds, shown) => (kinds || "other").split(" ").every((k) => shown.includes(k));
/** "2 of 10 kinds stay visible" */
export const shownText = (shown) => !shown.length ? "Every amount is covered"
  : shown.length === KINDS.length ? "Every kind is set to show" : `${shown.length} of ${KINDS.length} kinds stay visible`;
