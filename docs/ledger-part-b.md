# Ledger Part B: what exists, what's missing (22 Dec 2026)

A review of `CLAUDE-LEDGER-FIXES.md` Part B and the `Ledger-Claude` mock-ups against the code. **Nothing here is built.** Names, fields and navigation are proposals. Amounts are the mock-ups' made-up ones.

## In one table

| Area | In the app today | Missing |
|---|---|---|
| 1. Accounts and checking balances | Account records of five types (credit card, debit, e-wallet, cash, bank). A credit card can start from its last statement balance. Cards separate the statement remainder from new spending. The CIMB, Setel and sheet imports match lines and ask about doubtful ones. | Balances for anything but credit cards, a dated starting point, "I'll check later", transfers with two sides, balance checks, one screen for all accounts |
| 2. Savings and withdrawals | A Savings bucket (a share of income) that bills can sit in | Goals, balances, contributions, withdrawals, history |
| 3. Split funding | Nothing | All of it: a purchase always takes its full amount from the month |
| 4. Recovery and Quick review | Questions inside one import review, the same-purchase check, and (Part A) the list of purchases that didn't save | An inbox that lasts, Later, pause and resume, adjustments, part-resolving, an audit trail, a "spending is incomplete" flag |

## 1. Accounts and reconciliation

**Gaps.** `ledgerAccounts.openingSen` / `openingDate` are set for credit cards only and mean "last statement", not "owed today". The add form saves a blank opening as 0, so unknown and zero look the same. A card payment is one line on the card; the bank side is never recorded. A Setel top-up by card counts as spending (right for the rebate), so once wallets hold a balance, wallet purchases must not count again. Cash advances count as spending.

**Proposed data**
- `ledgerAccounts`: `balance: { sen | null, date, at, by } | null` (null = not known), `setup: "draft" | "ready"`. Leave `openingSen` meaning what it does.
- `ledgerTransfers/{id}`: `{ from, to, amountSen, feeSen, date, kind: transfer | topup | withdrawal | card_payment, txn?, by, created, updated }`. One doc holds both sides, so half a transfer can't exist. The fee is a separate spending item.
- `ledgerChecks/{id}`: `{ account, date, appSen, ledgerSen, diffSen, status, by, at }`, added to and never rewritten.

**Migration.** None forced: missing `balance` reads as unknown. Existing card payments stay as they are; linking one to a bank account is a choice made later. No old records are rebuilt.

**Acceptance**
- An opening balance of RM2,450 changes income and spending by RM0.
- An unknown balance is never added as RM0, and totals say one is missing.
- RM50 bank to wallet: bank −50, wallet +50, spending 0. A RM50 withdrawal is the same.
- A RM100 card purchase then a RM100 repayment: spending 100 once, debt 0, bank −100.
- RM681 owed including RM420 from the statement: total 681, never 1,101.

## 2. Savings and withdrawals

**Proposed data**
- `ledgerGoals/{id}`: `{ name, scope: both | p1 | p2, targetSen, startSen, startDate, account?, active, created, updated }`
- `ledgerGoalMoves/{id}`: `{ goal, kind: in | out | correction, amountSen, date, person, reason?, note?, txn?, by, created, updated }`

A goal's balance is worked out from its start and its moves, never stored. A goal is a label on money already in an account, so totals must not add both.

**Rules.** Either person may record a withdrawal, but only the person it's recorded under may correct it. The shared catch-all in `firestore.rules` would let either change anything, so this needs its own rules, matching entries in `owner.js`, rule tests, and a rules release **before** the app that uses them.

**Acceptance**
- 3,600 in and 540 out shows 3,060, the same for both people.
- A withdrawal over the balance is refused with the typing kept.
- Undo removes that one move only.
- Household, Faiz and Muna views add up without counting a shared goal twice.

## 3. Split funding

**Proposed data.** The withdrawal move carries `txn`; the purchase carries `funded: [{ move, sen }]`. Both are written in one batch with ids reserved when the form opens (as Part A does). Budget sums use amount less funded; card, shop and rebate sums keep the full amount.

**Where it bites.** `planView()`, `afterSpending()`, `bucketspend`, `likeForLike()` and the Spending totals must all take the funded part off in one shared helper, or the screens will disagree. If one person's withdrawal funds the other's purchase, today's `ledgerTxns` rule refuses the `funded` field, so linking by `txn` on the move alone is safer.

**Acceptance**
- A RM500 repair with RM300 from savings: one purchase of 500, one withdrawal of 300, month 967 → 767, and the preview equals the forecast after saving.
- Linking an existing purchase adds RM0 of spending.
- A retry or double tap makes one of each. Undo takes both back.
- Lowering the purchase below the funded part asks first.

## 4. Recovery and Quick review

**Proposed data**
- `ledgerReviews/{stable id}`: `{ kind, refs, account, owner, status: open | later | resolved, answer?, by, at, history: [] }`. The id comes from the statement line, so importing it again doesn't add it twice.
- `ledgerAdjustments/{id}`: `{ account, check, amountSen, date, resolved: [{ txn, sen, at, by }], created, updated }`. What's still open is worked out.

A purchase that replaces part of an adjustment needs `noBalance: true` (or `adjustment: <id>`), so the bank isn't reduced twice.

**Acceptance**
- RM100 adjustment, RM65 identified: September spending +65, bank unchanged, RM35 open and still counted as open.
- Later is never counted as done. Pause and resume carries on at the same item.
- Importing the same file twice leaves the inbox the same size.
- Two phones resolving one item: the second is told, nothing doubles (`runTransaction`).
- Spending shows "incomplete" while an adjustment is open, even when the balance matches.

## Suggested order

1. **Balances**: dated or unknown balances and starting points. Useful by itself, no change to sums.
2. **Transfers**: two-sided docs, then card payments.
3. **Goals and withdrawals**: independent of 1 and 2, so it can go first if savings matter more.
4. **Split funding**: needs 3.
5. **Balance checks and adjustments**: needs 1 and 2.
6. **Review inbox**: last, as it collects questions from all the others.

Every new collection also needs `COLS` in `shell/backup.js`, `created` / `updated`, demo data, and rule tests. The rules release comes first each time. (`accounts/` is already taken by the first sign-in password step; don't reuse the name.)

## Choices for Faiz

1. A fifth **Accounts** tab, or accounts inside Cards? The app shipped with four.
2. Should "Can still spend" stay income minus bills minus spending, or be limited by what's really in the bank?
3. Setel top-ups: keep counting the top-up as spending, or count each wallet purchase once wallets hold a balance?
4. May the other person correct a shared-goal withdrawal, or only whoever recorded it?
5. Does money into savings lower "Can still spend" when planned, or when it's actually moved?
6. Are personal goals visible to both? The mock-up says yes.
7. Does an open adjustment lower "Can still spend"?
