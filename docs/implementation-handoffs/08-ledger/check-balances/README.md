# Ledger · Check balances

## Brief for Claude Code

Implement the **Check balances** redesign in Ledger → Accounts using [the clickable mockup](index.html), [day reference](preview.png) and [night reference](night.png). Keep the change local to this sheet. Read the working tree first, including uncommitted changes to accounts, money, styles and tests. Preserve that work. Use existing app components, data, icons, theme tokens and import flow. The prototype's sample records, date limits, preview toolbar and simulated actions stay in this folder.

The aim is to identify the card, amount left, due date and uncertainty in one scan, then check the right figure against the bank. This is a design recommendation. No production code has been changed for this handoff.

## Audit of the supplied screen

| Priority | What makes the task difficult | Change |
|---|---|---|
| 1 | Three solid upload buttons dominate a screen called Check balances. Bank comparison looks like a collapsed footnote. | Use a small Upload action on populated cards. Keep an explicit PDF or CSV button for the missing statement. Put Compare with bank in the same spot on every card. |
| 1 | The largest figure is the amount due. The field the user must check is total outstanding, which can include unbilled activity. An estimate is easy to miss. | Pair amount and date in the list, label the estimate, then show the selected day's Ledger total directly above the bank input. |
| 2 | A fieldset, a tinted panel, two disclosure triangles and repeated metadata make each card feel like several forms. The owner runs into the name. | Use one boundary per account, a name and owner on separate lines, an aligned amount row and a single Breakdown disclosure. |
| 2 | The shared Balance date appears directly below the last credit card. Its scope is unclear. Close sits beside the title and scrolls away. | Give other accounts their own group and shared date. Keep the header and right-edge close control available while the body scrolls. |

The existing typefaces and warm paper palette suit the journal. Keep Fraunces for the heading and use Plus Jakarta Sans with tabular digits for amounts. Small decorative card illustrations help distinguish similar names. They convey no issuer, status, network or ownership information. Never invent card numbers.

## How to review

Open `index.html` directly. Only the app's Google Fonts need a connection. Names of owners and financial figures are fictional. The sample day is 23 Dec 2026.

- Open **Breakdown** on CIMB PETRONAS. The estimated RM3,428.60 due plus RM187.50 unbilled gives RM3,616.10 total outstanding.
- Choose **Compare with bank**. Enter `3616.10` for a match or `3636.60` for RM20.50 more owed. Edit the amount after the result to retry. Back restores the list and its expanded row.
- Try the card without a statement. Check the starting balance warning before submitting.
- In **Other accounts**, choose Everyday account → Compare → Available. Enter `2470` and a `10` hold for a match.
- Switch Night / Day above the sheet. Optional URL suffixes include `?compare`, `?breakdown` and `?dark&compare`.

The preview models three dates. It simulates upload, fix and defer destinations. It reads no files and saves no data. Real imports, writes, loading, settled and failure states need verification in the app.

## Implementation map

1. In [accounts.js](../../../../public/features/ledger/accounts.js), keep `openCheck(only)` and its existing eligible list. Derive both counts **after** active, ownership, pointer and single-account filters. Preserve ordering. Show the switch only when both groups exist. In single-account mode keep the account context and go straight to its check. Preserve the empty state.
2. Use a check-specific wrapper and renderer in `cardCheckSummary()`. Reuse the same statement breakdown data, signed amounts and labels as `statementSummary()`. Account details and [ledgerui.js](../../../../public/features/ledger/ledgerui.js) also call the shared function. Leave their layout alone. Keep one `data-upload-card` per eligible card so the existing handler sends the correct ID to `ctx.uploadCard`.
3. Keep the list and comparison as two views of the existing [sheet](../../../../public/features/ledger/sheet.js). Preserve `#lxTitle`, the accounts owner, guide hint, `data-lxclose`, Escape and focus restoration. Back returns to the triggering action. Retain scroll, open breakdowns, dates, draft text and results per account during the visit. Preserve these through `accountsChanged()` refreshes. Update only the affected summary and reference values. Do not re-open the sheet on every input.
4. Use a distinct view action such as `data-open-compare` for navigation. **Reserve `data-compare` for submission** because the current handler saves a check. Keep `data-check`, `data-card-summary`, `data-check-day`, `data-app`, `data-basis`, `data-holdbox`, `data-hold` and `data-result` hooks or update all readers together. Use only one `#lcDay` for non-cards. Each card has its own date. Changing the date or amount clears stale feedback. Show the date unambiguously, retain a native picker and allow the existing date range through today.
5. In `compare()`, share the existing selected-day ledger calculation between the reference and submit path. For today's card split use `cardDebt()` fields `stmtLeftSen`, `unbilledSen`, `due`, `estimate`. For historical checks omit the split unless it reflects that same date and agrees with the comparison total. Use `toSen`, `rm`, `shortDate`, `compareBalance`, `M.saveCheck` and existing recovery actions. Preserve holds for available balances, debt direction and lender wording. Guard double submission. On failure retain input and expose Retry. Never persist a check simply by entering the view.
6. Scope [styles.css](../../../../public/styles.css) to this view under `#lxSheet`. Keep the other Ledger forms unchanged. Use the existing 92dvh limit and bottom safe area, one scrolling body, 12–16px outer gutters, 10–12px between cards, 16–18px radii and one hairline. Use a 25–27px title, 15px card names, 13–14px labels, 26–29px amounts and 16px inputs. Let long names wrap. Use 44px minimum targets, visible keyboard focus and accessible per-account action names. Use native details/summary and announce results with `role="status"`. Escape dynamic text and attributes with the app's helpers.

## State and regression checks

- **Estimated, settled and missing** — Keep the estimate next to the figure and its explanation in Breakdown. Distinguish estimated zero from confirmed settlement. Preserve payments, cashback, other credits, credit balance, snapshot dates and last import when applicable. A missing statement can still have a known Ledger balance. Only offer to set a starting balance when the comparison balance is actually unknown.
- **Loading and failure** — Keep the readiness guards for transactions, cycles, transfers, adjustments and older history. Never substitute zero for missing or failed data. Keep the comparison unavailable until card history is ready.
- **Access and persistence** — Test one-account, cards-only, non-cards-only, shared, read-only, supplementary, archived and empty cases. Verify the matching upload destination and both Fix the difference and Decide later. Verify that a saved check is recorded once. Check the guide still recognizes the sheet.
- **Layout** — Verify at 320, 360, 393, 466 and desktop widths in both themes, with keyboard and enlarged text. At 360 × 780 the three example cards fit at normal text size. At smaller sizes allow vertical scrolling. Check long names, large amounts, negative credit, tab switching, focus return and the mobile keyboard.
- **Tests** — Run `node --test tests/accounts.test.mjs tests/recovery.test.mjs tests/ledgercomplete.test.mjs tests/ledgerguide.test.mjs` and exercise the real sheet in the demo. Include regression tests if extracting selected-day calculations. Report any unverified paths and supply day/night screenshots.
