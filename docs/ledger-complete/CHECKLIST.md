# Ledger complete: working checklist

Branch `ledger/complete` in the worktree `E:\Coding\FaizMunaJournal-ledger`, based on `origin/main` b4f2f3c (62704cb + the Part A
reliability commit). Reviewed locally, then pushed to main on request (22 Dec 2026). The rules changes are in `firestore.rules`;
they deploy by hand (`npx firebase deploy --only firestore:rules`), see RULES.md.

Status words: **done** (code + test + where it was seen working), **partial** (built; part not exercised, see the note),
**blocked** (reason). To resume: start at the first row that isn't **done**, then the "Not yet exercised" list at the end.

How to run what's referenced here:

- Unit tests: `npm test` (901 pass on 22 Dec 2026; was 862 before this work).
- Rules: `docs/ledger-complete/RULES.md` (42/42 Ledger checks and the repo's 120/120 on `firestore.rules`).
- Browser: `python -m http.server 5107 --bind 127.0.0.1 --directory public`, open it, **Try the demo** (synthetic data only,
  `shell/sample.js`), then `#ledger/accounts`. "Browser" below means checked that way on 22 Dec 2026 (desktop, and 375 px
  phone in night mode where it says so).

## Package rows (TESTS.md)

| # | Requirement | Status | Code | Unit test | Browser |
|---|---|---|---|---|---|
| A01 | Known liquid total, debit card adds 0, unknown marks incomplete | done | logic/accounts.js position, features/ledger/accounts.js renderAccounts / openAddAccount | tests/accounts.test.mjs "A01" ×2 | Added "Test bank" RM1,000: hero +1,000 exactly, kept after a real reload; "1 balance isn't known yet, so this is incomplete" |
| A02 | Cash after obligations, arithmetic shown, each obligation once | done | logic/accounts.js position (lines), accounts.js #lacMath, month.js cash() | tests/accounts.test.mjs "A02" | Hero "Cash after what's due" with "How this is worked out"; This month "Plan and cash" card |
| A03 | Transfer moves both sides once, duplicate asked, undo, fee once | done | logic/accounts.js checkTransfer / transferPreview, money.js saveTransfer / undoTransfer, accounts.js openTransfer | tests/accounts.test.mjs "A03" ×2 | RM500 + RM1 fee: preview both sides, cash −RM1; recorded; Undo restored both |
| A04 | Same-day snapshot boundary, no opening income | done | logic/accounts.js covers / newStartingPoint, inbox.js boundary answers | tests/accounts.test.mjs "A04" ×2 | not exercised in the browser (no same-day item in the demo) |
| A05 | Card buy + bank repayment, linked bill, cash withdrawal | partial | money.js saveTransfer card_payment (`_pay` item), linkPayment; plan.js "Paid from" | tests/accounts.test.mjs "A05", tests/ledgercomplete.test.mjs | Bill "Paid from" picker seen; income "Paid into" raised the bank RM5,800 → RM5,900; card-repayment transfer and statement link not run in the browser |
| A06 | Card debt 681 / 420 statement / 261 unbilled, supplementary, instalments, loan | done | logic/accounts.js cardDebt / loanState, ledgerui.js cardsTop | tests/accounts.test.mjs "A06", tests/allocation.test.mjs "A06" | Cards: "RM2,067.70 left from the statement · RM48.32 not on a statement yet"; instalments note (loan-linked plans left out); card setup form shows "Left to pay from last statement" |
| A07 | Wallet top-up, funding vs purchases vs fees, any import order | partial | money.js saveTransfer topup (`_buy`, `funding`), savings.js budgetOf | tests/accounts.test.mjs "A07" | not run in the browser |
| R01 | 100 adjusted, 65 + 35 matched, undo last: cash never moves | done | logic/recovery.js, money.js resolveAdjustment / unresolveAdjustment, inbox.js openResolve | tests/recovery.test.mjs "R01" | Demo adjustment: 35 open → matched with a new purchase → 0 ("Fully explained") → Undo → 35; bank stayed RM5,800.00 throughout |
| R02 | Later, pause, resume, undo, owner filter, identical purchases | done | recovery.js quickQueue / decide / guardDecision, inbox.js renderReview / renderInbox | tests/recovery.test.mjs "R02" ×2 | Quick review: Skip, Later, Undo; "Only Lina can answer this" on her item; Open/Later/Resolved counts |
| S01 | Repair paid from bank, part from goal: one purchase, budget only the rest | done | savings.js, money.js moveWrite, goals.js openMove, ledgerui.js "Pay part from savings" | tests/savings.test.mjs "S01" ×2 | RM250 purchase, RM200 from goal: preview "−RM50 (the rest)"; Can still spend RM253.18 → RM203.18; cash −250 once; set aside −200 |
| S02 | Both contribute/withdraw, concurrent withdrawals, refunds, unmatched | done | savings.js guardMove (runTransaction), goals.js openHistory | tests/savings.test.mjs "S02", refund test | History shows who, reason, before → after, Undo only on your own rows; unlinked withdrawal waits in Review |
| P01 | 490 deposits + 60 spending, link a 20 deposit, one-cycle override | done | logic/allocation.js, alloc.js openAllocation / plannedVsActual | tests/allocation.test.mjs "P01" | Split RM1,000 "That month only" with Balanced: 500/300/200, replaced the ongoing split for Dec only |
| P02 | Finish instalment, redirect, carry forward, reopen, complete twice | done | allocation.js carryAllocations, alloc.js renderMonthReview, money.js completeReview / reopenReview | tests/allocation.test.mjs "P02" | Complete → "completed by Amir" → Reopen → log kept; Redirect prefilled RM95 from Feb 2027 split 47.50+28.50+19.00 |
| G01 | Nine lessons, skip, pause, reload, restart, practice | partial | logic/ledgerguide.js, features/ledger/guide.js, shell/tour.js registerTour | tests/ledgerguide.test.mjs "G01" ×4 | Checklist reads progress from records; lessons 4 and 9 walked end to end (hint shown inside Add spending); practice tab opened with its own bar. Lessons 1–3 and 5–8 not walked one by one |
| X01 | Pre-reform data, archive, offline, concurrent edit | partial | accounts.js balanceKnown (older cards), money.js runTransaction guards, outbox reuse | tests/accounts.test.mjs "X01" | Older card (no starting point) keeps statement maths on Cards. Offline and two-device runs not done in the browser |

## Fixes F1–F4 (FIXES.md)

Already in `origin/main` (Part A, before this branch) with tests: F1 tests/reads.test.mjs, F2 tests/outbox.test.mjs, F3 and F4
tests/ledgertabs.test.mjs. This branch extends F2: `core/outcome.js` failText shows a save's own refusal text (conflicts).

## Screens (SCREENS.md) → entry point → evidence

| Screen | Where | Evidence |
|---|---|---|
| Add spending | This month / Spending → Add spending (`#lgSheet`) | Browser: saved, Undo; prefilled from Fix → Missing expense |
| This month with Quick review | `#ledger` (Quick review card, Plan and cash, guide card) | Browser: "3 to review" card, Plan and cash card |
| Spending | `#ledger/spending` | Browser (lesson 4 step 5); item notes for savings / adjustment / top-up in ledgerui.js itemNote |
| Cards | `#ledger/cards` | Browser: card debt split, instalments note, Check balance button |
| Plan | `#ledger/plan` (+ `#ledgerAlloc`) | Browser: instalments, timeline, allocations, planned vs actual |
| Financial starting point | `#ledger/accounts` with no accounts (first run) | Code: accounts.js renderAccounts first-run; not seen (demo has accounts) |
| Bank accounts | Accounts → Add account → Bank account | Browser: saved with balance, "Used for", set aside |
| E-wallets and cash | Add account → E-wallet / Cash | Browser: cash counter 2 × RM100 = "Counted RM200.00" |
| Credit card setup | Add account → Credit card | Browser: form (owed today vs left of last statement, supplementary); save not run |
| Unresolved transactions | Accounts → Review transactions (`#ledger/inbox`) | Browser |
| Quick review | `#ledger/review` | Browser |
| Monthly review | Plan → Monthly review (`#ledger/monthreview`) | Browser |
| Account verification | Accounts → Check balances | Browser: RM20.50 difference found |
| Fix a difference | Check → Fix the difference | Browser: five answers + "An entry is wrong" + "Decide later"; Missing expense run |
| Resolve an adjustment | Review → Match to purchases | Browser |
| Partial resolution | same, demo RM65 matched / RM35 open | Browser |
| Shared and personal goals | Plan → Savings goals (`#ledger/goals`) | Browser |
| Contribution history | Goal → History (Who / Show filters) | Browser |
| Withdrawal history | Goal → History → Withdrawals | Browser |
| Record a withdrawal | Goal → Take money out | Browser |
| Link to spending | Withdrawal → Link / Review → Link to a purchase | Code goals.js openLink; tests savings "S01" link test; not run in the browser |
| Split funding | Take money out → A new purchase, or Add spending → Pay part from savings | Browser, both paths (Add spending: RM80, RM30 from goal, budget −RM50, goal RM2,850 → RM2,820) |
| Instalment tracking | Plan → Instalments | Browser |
| Future commitments | Plan → Next 12 months | Browser |
| Redirect freed-up money | Plan → Money freed up → Redirect | Browser |
| Split across destinations | Plan → Split an amount | Browser |
| Reusable presets | Plan → Presets and favourites | Browser: list + "Try it on an amount" |
| Favourite presets | same → Favourites | Browser (list); changing one not run |
| Override a favourite | Split an amount → That month only | Browser |
| Allocation history | Plan → Allocation history | Browser (section shown) |
| Planned vs actual | Plan / Monthly review | Browser |

## Guide lessons (GUIDE.md) → entry point → evidence

All start from `#ledger/guide` (also: This month's start card, the "Start using Ledger" link on This month and Accounts, and
search "start using ledger" / "panduan ledger"). Completion is read from records (logic/ledgerguide.js checklist), tests in
tests/ledgerguide.test.mjs.

| # | Lesson | Tour targets (guide.js steps) | Walked in the browser |
|---|---|---|---|
| 1 | Where is my money? | Accounts tab → Add account → summary | no (checklist state only) |
| 2 | What do I owe? | Add account (card / loan) → tiles | no |
| 3 | What can we spend? | Plan → summary → bills | no |
| 4 | Log a normal day | Add spending → hint in sheet → Spending | **yes**, end to end |
| 5 | Move money | Accounts → Transfer | no |
| 6 | Cards and statements | Cards hero → Import statement | no |
| 7 | Savings | Plan → Savings goals → pools → New goal | no |
| 8 | I missed a few weeks | Check balances → Review transactions → filters | no |
| 9 | Keep it accurate together | Routine → Monthly review | **yes**, end to end |

## Not yet exercised (built, unit-tested where noted, not run in the browser)

- Loan / PayLater setup and "Already a bill in Plan?"; supplementary card save; duplicate-account prompt; archive / restore.
- New starting balance with same-day "already included / not yet" answers (A04 unit-tested).
- Card repayment transfer + linking the statement's payment line; wallet top-up charged to a card; ATM withdrawal (A05 / A07 unit-tested).
- Linking an existing purchase to a withdrawal, Unlink, "Count it" on a deposit, changing a favourite, carry-forward with a real gap (demo has none).
- Guide lessons 1–3 and 5–8 walked one by one; Skip / "I have no debts" / Continue later in the browser.
- Offline during a linked save, and two phones at once (guards unit-tested; demo is one tab).
- Real Firestore: only the demo's in-memory database and the rules emulator were used.
