# 07 Integration · linked effects (first slice: receipts)

17 December 2026 · built and shipped by Claude Code from the decision register (07) and `prototype.html` in this folder. The Codex → Claude prompt step was skipped on the owner's request (ChatGPT was unavailable); this file records what was built so the next planning pass can pick up from here.

## The problem

Saving one thing can change another journal: a Stocky receipt adds buys, ticks the shared shopping list and is money that belongs in Ledger. Before this, a receipt ticked the list without asking, a failed save could leave half its buys written (separate writes, random ids) and lose the checked lines, nothing caught the same receipt scanned twice, Ledger was never told, and the only way back was deleting the whole receipt.

## What was built (decision 07, first slice)

| Rule from 07 | On the receipt page (`features/stocky/receipt.js`) | Pure rule (`logic/linked.js`, tested in `tests/linked.test.mjs`) |
|---|---|---|
| Derive automatically | Buys, totals and "what this changed" are worked out; nothing extra is asked. | `effectsOf()` |
| Configure reversible actions | Ticking the shared list follows each person's choice: Ask me (default: a tick box naming the items, unticked), Automatically (only when both people chose it), Never. Set in Settings › Linked actions (`shell/settings.js`), saved as `prefs/{person}.linked`. | `linkedMode()`, `modeWhy()`, `cleanLinked()` |
| Explicit confirmation for consequential writes | Ledger: "Add RM… to Ledger" opens amount + card, "Confirm expense" saves one purchase as the signed-in person (`receiptLedger.save()` in `ledgerui.js`, wired by `app.js`). "Not needed" remembers the choice; "It's this one" links spending already logged (same person, same amount, ±1 day) without adding. | `ledgerNear()`, `readAmount()` |
| Prevent duplicate effects | Stable ids (`buyId`, `newItemId`, `ledgerTxnId`) and one `writeBatch`, so Save / Confirm after a failure or a double tap writes the same docs. A receipt with the same shop, day and total asks "Open that receipt" / "These are separate purchases" before it can be saved. | `buyId()`, `nextGen()`, `ledgerTxnId()`, `dupReceipt()` |
| Protect unrelated edits | "Undo what this saved…" asks first (`confirmDelete`), lists what goes and what stays, removes only buys still exactly as saved, puts ticked list rows back (not if the item is on the list again), keeps edited buys, new items, learned names, the Ledger expense and the receipt (back to To check). | `undoPlan()` |

Failure: a refused save keeps every checked line ("tap Save to try again"); a refused Ledger save keeps amount and card ("Try again… only saved once").

## Data (all existing collections; no rules change)

- `receipts/{id}` gains `saves` (which save), `effects` `{ gen, at, by, buys: [{ id, item, qty, price, date }], ticked: [list rows as they were], made: [ids] }` (null after Undo), `undone` `{ at, by, kept }`, `notDup: [receipt ids]`, `ledger` `{ txn, amountSen, by, at }` | `{ txn, linked: true, … }` | `{ skipped: true, by, at }`.
- `buys/{receipt}_s{gen}_{k}`, new items `pantry/{receipt}_s{gen}_n{i}`.
- `ledgerTxns/receipt_{receipt id}` → the usual manual purchase plus `receipt`; `spentBy` = the signed-in person (the existing own-spending rule).
- `prefs/{person}.linked` → `{ list: "ask" | "auto" | "never" }` (the existing own-prefs rule).

## Not in this slice (left for planning)

The prototype's other pieces: a "Connected activity" log across journals, a stock-update choice separate from the buys, the pregnancy group removal wording, linked effects for other journals (Baseline joins, Ledger → Stocky item from spending, Setel). The roadmap's audit of owners and risk across every cross-journal write is still to do.

## Verified (17 Dec 2026)

`npm test` 560 / 560 (9 new). In the demo: a sample receipt saved with the list tick chosen (4 buys with stable ids, 2 rows ticked, double tap saved once); an invalid amount refused with the typing kept; Confirm saved one Ledger purchase (groceries) and the page showed it; Undo with one buy edited afterwards removed 3, kept the edited one, restored both list rows, kept the Ledger expense; a second scan of the same receipt was caught and "separate purchases" cleared it; Settings' three modes and the other person's choice changed the review wording live; 360 px without sideways scroll. **Not verified:** the real Firestore (emulator or production) for these writes, two phones at once, offline.

## Rollback

Revert the commit. Saved `effects` / `ledger` fields are ignored by older code; Ledger purchases made from receipts are ordinary spending and stay.
