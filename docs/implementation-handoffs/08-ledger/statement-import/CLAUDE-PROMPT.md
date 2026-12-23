Implement Ledger’s **Merchant → Account → File type** picker locally. Each import targets one explicitly selected account. For a mixed Setel ZIP, review only the chosen payment card’s charges and show how many rows were left out.

Read `docs/implementation-handoffs/08-ledger/statement-import/README.md`. Use `index.html` there for interaction and layout. Its sample data and simulated actions stay out of production. Check current git status and diff first. Preserve ongoing Ledger work, especially Check balances. Keep the existing app, parsers and Firestore rules. No push or deploy.

**Lead model** — Integrate the tested `importtargets.js` in `public/logic/` and its `importtargets.test.mjs` in `tests/`. Change the helper’s Setel import to `./setel.js`. In the tests use `../public/logic/` for all logic imports and `./fixtures/` for the fixture. Register the new module in `public/sw.js`. Own `ledgerui.js` and `import.js`, including entry points, state, CIMB safety and the final integration. Pass `imp.account` as argument three to `setelState`.

**Run these independent tasks in parallel if multiple models are available.** Otherwise do them sequentially.

- **Implementation model** owns `public/features/ledger/setelimport.js` and Setel-specific tests. Use `setelForCard`, one destination, excluded count, same-card fixes, safe re-import and a guarded save. Keep the existing exports. Coordinate any callback change with the lead.
- **Fast model** owns picker styles in `public/styles.css` and help text in `guide.js`, `fuel.js` and `public/logic/discovery.js`. Reuse `.li-picker`, `.li-source`, `.li-symbol` and a scoped three-step indicator with `aria-current="step"`. Check narrow screens and both themes. Leave unrelated styles intact.

**Lead finishes** — Review the combined diff for wrong-account writes and stale async results. Run `node --test tests/importtargets.test.mjs tests/ledgerimport.test.mjs tests/cimbcsv.test.mjs tests/setel.test.mjs tests/setelcimb.test.mjs tests/accounts.test.mjs`, then `npm test` or `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test "tests/*.test.mjs"`. Exercise the README checks in the demo. Report changes, results and anything unverified.
