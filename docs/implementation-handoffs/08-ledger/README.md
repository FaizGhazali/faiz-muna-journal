# 08 Ledger · four tabs instead of one long board

22 December 2026 · **mock-up stage. No app code has been written, and Faiz hasn't said to build yet.**

Written by Claude Code so ChatGPT can carry on. Read this, then open the two mock-ups in a browser (double-click; they need the internet for fonts and icons).

| File | What it is |
|---|---|
| `prototype-this-month.html` | The This month tab at phone size. Add spending, Paid, Undo and Night work. |
| `prototype-spending.html` | The Spending tab at phone size. Search, person, month, category and shop work. |

All names and numbers in them are made up. They show layout and behaviour; they are not code to paste into the app.

## Start here

1. `git pull` first. Claude Code and ChatGPT both edit this repo.
2. Read `CLAUDE.md` in the repo root: it holds the rules for this app (own things only, delete always asks, add sits above its list, the way back, 44 px touch targets, no build step).
3. **Next step:** mock up **Cards**, then **Plan**, in the same style. Show Faiz each one.
4. Build only when Faiz says so. Pushing to `main` puts it live for the family.

## The problem

Ledger is one long page of arrangeable cards. Analytics, Fuel, Income Tax, Shops, rebate rules and three kinds of import sit behind different buttons. Meals and Dearly have already moved to a few clear tabs.

## What's decided and what isn't

**Decided by Faiz**
- This month is **household only**. No spending per person on it.

**Proposed by Claude, not confirmed**
- The four tabs below, and their names.
- Removing "Arrange cards" and the S / M / L sizes. Both people would lose their saved layouts.
- Everything about the Spending mock-up. Faiz hasn't given feedback on it.

| Tab | Question it answers | What goes in it |
|---|---|---|
| **This month** | Can I spend this? | What's left and per day, Add spending, next unpaid bills, last three items |
| **Spending** | Where did it go? | Search, each person's share, categories, shops, trends, Fuel |
| **Cards** | Am I getting my rebate? | Rebate progress, "don't pay yet", Setel top-up, rebate rules, one Import button (PDF, Clicks CSV, Setel zip, old spreadsheet) |
| **Plan** | Are we on track? | Income, all bills, bucket shares, next 12 months, debt-free countdown, Income Tax |

The current look stays: same colours, fonts and card style. This moves things; it isn't a restyle.

## This month

- One big number, "Can still spend", with the daily amount and days to payday. Add spending is right under it.
- When overspent it says "Over your income by" and drops the daily amount.
- Next bills lists unpaid bills only. Marking one paid doesn't change what's left, because `planView()` has already taken every bill of the month out.
- Add opens as a sheet over the page and keeps what's typed if saving fails.
- Planned but **not drawn**: "More options" in the Add sheet (date, refund, card payment, category, "Counts in"), and the "don't pay yet" warning showing here on the days it matters.
- Also not drawn: no plan set up yet, no card yet, loading, offline, a failed read, a bill overdue, and editing a recent item in place.

## Spending

- Search covers all months. The Both / Amir / Lina switch shows each person's total and doubles as the key for the bar colours.
- Categories lead instead of buckets. Tapping one filters the list below.
- The list reads by shop or by day. A shop opens in place to show its visits.
- Trends, Fuel and All shops are links at the bottom.
- Not drawn: where buckets show, the card filter, editing a shop's name, category or bucket, refunds, and view only on the other person's items.

## Questions to settle

1. **Do the two tabs' totals have to match?** "Can still spend" leaves out PayLater instalments (`COMMITTED_CATS` in `logic/moneyplan.js`), because they're already counted as bills. A plain Spending total that includes them would be higher than "Spent" on This month. Leave them out of the total, or show them as their own line.
2. **Where do buckets live?** Suggested: shares on Plan, with each bucket still opening its own spending page.
3. **Is the look back at last month fair?** The mock-up compares this month so far with all of last month. The same days of last month would be a fairer comparison.

## Code to reuse

Screens are in `public/features/ledger/`; the maths is in `public/logic/` and already tested. Don't write new money maths where one of these fits.

| Need | Already there |
|---|---|
| What's left, per day | `spendLeft()`, `realIncome()` in `plan.js` |
| Bills and ticking them paid | `billsRange()`, `payBill()`, `undoPayBill()` in `plan.js` |
| Add spending and Recent | `ledgerui.js` |
| Every purchase ever, for search | `allSpending()`, `loadSpending()` in `spend.js` (the live list only holds 400 days) |
| Spending pages, editing a shop | `spend.js`, `logic/bucketspend.js` |
| Trends, Fuel, shops | `trends.js`, `fuel.js`, `features/shops/shopsui.js` |
| Rebates, rules, imports | `ledgerui.js`, `rules.js`, `import.js`, `setelimport.js` |
| Income, 12 months ahead, tax | `income.js`, `analytics.js`, `taxui.js` |
| How tabs were done for Meals | `#mealTabs` in `index.html`, `modeOf()` in `features/meals/mealsui.js` |

Money is always whole sen. The money month starts on payday, not on the 1st. Refunds are negative.

## What a build could break

- **Old addresses must keep working:** `#ledger`, `#ledger/spend/<bucket>`, `#ledger/spend/all`, `#ledger/analytics`, `#ledger/fuel`, `#ledger/tax`. Several files link to them.
- **Today's "Review in Ledger"** (`reviewBill()` in `plan.js`) only runs on `#ledger`, opens the bills card through the board, and focuses that bill's Paid button.
- **Quick add** (`openSpending()` in `ledgerui.js`) expects the Add form on `#ledger`. So does coming back from Stocky after adding an item.
- **The Fuel walkthrough** (`shell/tour.js`) points at the Analytics link in `#ledgerBar`, then the Fuel link in `#ledgerAnalytics`.
- **The "Before payday" card** (`features/insights/insightsui.js`) shows only on `#ledger` and looks for `[data-card="bills"]`.
- **The board** (`shell/board.js`) also does the pop-out cards, and `plan.js`, `trends.js`, `income.js` and `ledgerui.js` all ask it for sizes. Removing it is a real piece of work. Leave saved `prefs.boards` alone; don't delete it.
- **Per-person cards** (`.jslot[data-slot="ledger"]`) sit on the Ledger page now. They must leave This month.
- **Ownership:** each person changes only their own spending and income. Bills, cards, rules and the plan are shared.

No change to the saved data or `firestore.rules` should be needed.

## Checked and not checked

- Checked by reading the code: the function names, addresses and links listed above.
- Not checked: the mock-ups on a real phone, or by Muna.
