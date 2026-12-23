# Ledger statement import

**Merchant → Account → File type → Review → Save.** One import writes to one selected Ledger account. The first three screens are setup. Review and Save keep their current jobs.

[Try the picker](index.html) · [Give Claude this prompt](CLAUDE-PROMPT.md) · [Routing code](importtargets.js) · [Tests](importtargets.test.mjs)

The preview uses invented data and simulates file selection. This folder supplies the design and tested logic for Claude to integrate. The live app is unchanged. This flow supersedes the two setup steps in the Cards desktop sketch.

## What the person sees

1. **Merchant** means the statement provider. Show **CIMB** and **Setel**. Keep search by provider, product and format. “CIMB PETRONAS” belongs on the account row. Continue using `source` in the picker. Keep the purchase’s `merchant`, shop rules and transaction `source` values separate.
2. **Account** lists eligible active cards via `importAccounts(imp.source, ctx.accounts(), ctx.programs(), imp.hint)`. Show nickname, masked last four if available, owner or Household, and card type. Put the launching card first within its group. Require a tap even for one choice. If two labels are identical, show the statement day or ask for distinct nicknames. Use the document ID for selection.
3. **File type** shows the choices below. Keep merchant, account and owner visible through reading, password entry, review and success. Keep the existing paste forms and local password controls. Use **Back** to move one step, **Cancel** to close, and restore focus. Changing merchant clears account and everything after it. Changing account discards file, typed password, parsed rows, picks, totals and any pending import category offer.

| Merchant | Eligible account | Choices | What Save does |
|---|---|---|---|
| CIMB | Primary credit card | Statement PDF or pasted statement | Reconcile and close this card’s cycle. Save its rebate when applicable. |
| CIMB | Primary or supplementary credit card | Clicks history CSV or pasted spreadsheet | Update spending only. No separate supplementary balance. |
| Setel | Credit or debit card with saved last four | Setel ZIP | Review charges to this card only. Show how many rows were left out. |

**Existing cards.** Respect the optional `issuer` field. For older credit cards without it, suggest those linked to the `cimb-petronas` preset first. Group `unverified` rows under “Other cards · choose only if issued by CIMB”. A rebate preset is a hint. No automatic linking, nickname regex or migration. Setel uses the payment card regardless of issuer. An e-wallet is never the destination of a ZIP.

**No eligible accounts.** Distinguish loading, read failure with Retry, no search matches, and no compatible cards. Link the last case to Accounts and explain the required card or missing last four. Keep the journal’s optional way back for cross-page tasks. No automatic redirects after saving.

## Implementation map

**Keep one picker.** In `public/features/ledger/ledgerui.js` add a general Import statement action to `cardsTop()` so the flow is reachable without opening a specific card, including debit-only households. Keep the card buttons and `[data-upload-card]` from `accounts.js` and `checkbal.js`. Both paths reach `startImport(hintId)` on `#ledger/cards`. Keep `uploadCard`’s route timing, remove its CIMB name shortcut, and check `b.dataset.limport != null` so the general button works with an empty value. Use a neutral Upload label where appropriate.

**Keep one state object.** In `public/features/ledger/import.js` start with `imp = { step: "pick", hint: hintId, source: "", account: "", reader: "", msg: "" }`. During pick, derive the screen from the first empty field. `renderImport()` currently closes when `account()` is missing and `render()` reads `a.name` too early. Allow the first two screens without an account. Give existing `sources` readers stable keys (`pdf`, `csv`, `zip`) and use `paste` and `sheet` for the fallback actions. Filter by `importTypes(source, a)`. Dispatch only a matching reader for that selection. Keep `#ledgerImport`, its delegated events, local file checks, theme tokens, 44 px targets, escaped labels and focusable title.

**Protect the selection.** On Back, Cancel, replacement or sign-out replace or clear `imp`. Capture `const run = imp` before each async operation. Ignore old completions and errors when `imp !== run`, including password retries and delete confirmation. Re-resolve `importTarget(run, ctx.accounts())` before reading and committing. If the destination disappears, is archived or its matching details change, clear the review and ask again. Never fall back to another card. Preserve edits on unrelated snapshot refreshes. Lock Save during confirmation and writes. Keep choices on failure and avoid replaying completed batches.

**CIMB.** Call `statementProblem` before `review()`. Replace the current warning-only mismatch with a blocked import and **Choose another account**. Block conflicting card sections as one unit. Never split a closing balance. When digits are unavailable, including Clicks CSV, show the destination explicitly. Keep `candidates`, `csvCandidates`, `sheetDupes` and repeat-statement lookup scoped to the selected ID. Use that account’s cycle dates, program, `accountId_statementDate` cycle and rebate keys. Keep `spentBy` separate from the destination. Preserve owner checks, confirmation for removals, whole sen and existing batch/source markers. Scope the import offer’s “Also move earlier items” to that card or omit that option for `liOffer`. The normal shop editor stays unchanged.

**Setel.** Pass the selected ID into `setelState(parsed, ctx, accountId)` in `setelimport.js`. Use `setelForCard(parsed.rows, accountId, ctx.accounts(), ctx.txns())` before building picks, fixes or Fuel upgrades. Keep `accountId` and `leftOut` on that review. Remove cross-card dropdowns and write additions only via `setelTxn(row, selectedCard, …)`. Verify fixes and upgrades still belong to this card and remain editable. Preserve `selfId()` attribution, fees, station details and the current password policy.

- Show “2 charges for ··1234 · 4 of 6 rows left out”. Count excluded parsed rows once. Report `parsed.skipped` separately. Zero matches means “No charges for this card” with **Choose another account** and no Save. The same ZIP can be used again for another card.
- Leave out other cards, unknown payment cards, wallet purchases, transfers, duplicate references and ambiguous endings unless an existing reference resolves the ambiguity. Never match an unknown charge by amount. Check existing `setelId(row)` and `t.setel` across accounts **before** narrowing ordinary matches to the selected card.
- The live transaction list covers 400 days. For earlier imports fetch the missing date range with the existing matching margin before review. A filtered list cannot guard a global Setel ID. At save, use the existing `core/fs.js` transaction helper to check deterministic IDs before creating rows. Abort on conflict and refresh review. Never overwrite another card’s row or change the ID scheme.

## Proof before handoff

Run the reference tests from the repo root with `node --test docs/implementation-handoffs/08-ledger/statement-import/importtargets.test.mjs`. They exercise real pure parsers and matching, with synthetic inputs. Claude should also verify the integrated app using sample data.

| Try | Pass condition |
|---|---|
| Open from Cards, card A, account details and Check balances. Select B each time. | All start at Merchant. Only B’s choices, owner, cycle and review appear. Back, Cancel and reopen clear stale work. |
| Same date and amount on A and B. Import CSV then PDF on B, then repeat. | A’s rows, balance and rebate stay unchanged. B has one purchase and one closed cycle. Paste and spreadsheet still work. |
| Wrong PDF, mixed sections, wrong file type, wrong password, archived card during review, slow read after Cancel | No unintended writes. The error offers the correct recovery. A stale read cannot reopen or replace the next import. |
| Six-row ZIP from the preview. Select ··1234, then ··5678, then repeat. | Two reviewed and four left out, then one and five. Repeating adds nothing. No cross-card changes, including Fuel facts and fixes. |
| Double Save, failed write, older history, conflicting Setel ID, another person’s missing item | No duplicate or cross-account write. No unauthorized deletion. Retry keeps valid choices. |
| Phone, desktop, day, night, keyboard | No overflow, focus follows navigation, clear active step, privacy note stays visible. |

No new collection, upload service, framework, bank parser, rules change or balance calculation. Reuse `reads.js` and the existing demo. Never use real household records for testing.
