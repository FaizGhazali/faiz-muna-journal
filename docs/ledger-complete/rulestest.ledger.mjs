// Checks docs/ledger-complete/firestore.proposed.rules (NOT the production firestore.rules) for the Ledger-Complete
// collections on a throwaway Firestore emulator, over REST with unsigned test tokens. Never touches the family database.
//   npx firebase emulators:exec --config docs/ledger-complete/firebase.ledgerrules.json --project demo-ledger-rules \
//     --only firestore "node docs/ledger-complete/rulestest.ledger.mjs"
const HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8087";
const PROJECT = "demo-ledger-rules";
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
const UID = { p1: "anhTfDbP4NS3efUYf1VnBTuXVTy2", p2: "EeSDAXmlrtYRKL2uN3ANhXp9W6s1", family: "wYR0YCfeWmVz6CvPeoqTViI8NRc2", stranger: "someone-else" };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = (who) => (who === "owner" ? "owner" : `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: UID[who], user_id: UID[who], iss: "x", aud: PROJECT, iat: 0, exp: 9e9, firebase: { sign_in_provider: "password" } })}.`);
const val = (v) => (v === null ? { nullValue: null } : typeof v === "string" ? { stringValue: v } : Number.isInteger(v) ? { integerValue: String(v) }
  : typeof v === "number" ? { doubleValue: v } : typeof v === "boolean" ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, val(x)])) } });
const body = (o) => JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)])) });
async function call(who, method, col, id, data) {
  const headers = { "Content-Type": "application/json" };
  if (who) headers.Authorization = `Bearer ${token(who)}`;
  const url = method === "POST" ? `${BASE}/${col}?documentId=${id}` : `${BASE}/${col}/${id}`;
  return (await fetch(url, { method, headers, body: data ? body(data) : undefined })).status;
}
let fails = 0, n = 0;
async function expect(name, allowed, run) {
  const status = await run(); n++;
  const ok = allowed ? status === 200 : status === 403;
  if (!ok) fails++;
  console.log(`${ok ? "ok  " : "FAIL"} ${allowed ? "allow" : "deny "} ${name} (${status})`);
}
const seed = (col, id, data) => call("owner", "PATCH", col, id, data);

// Accounts
await expect("p1 adds a shared account", true, () => call("p1", "POST", "ledgerAccounts", "a1", { name: "Joint", type: "bank", owner: "both" }));
await expect("p1 adds their own account", true, () => call("p1", "POST", "ledgerAccounts", "a2", { name: "Mine", type: "bank", owner: "p1" }));
await expect("p1 adds an account as p2's", false, () => call("p1", "POST", "ledgerAccounts", "a3", { name: "Hers", type: "bank", owner: "p2" }));
await seed("ledgerAccounts", "b2", { name: "Hers", type: "bank", owner: "p2", balance: { sen: 100 } });
await expect("p1 changes p2's account balance", false, () => call("p1", "PATCH", "ledgerAccounts", "b2", { name: "Hers", type: "bank", owner: "p2", balance: { sen: 1 } }));
await expect("p2 changes their own account", true, () => call("p2", "PATCH", "ledgerAccounts", "b2", { name: "Hers", type: "bank", owner: "p2", balance: { sen: 5 } }));
await expect("p2 hands their account to p1", false, () => call("p2", "PATCH", "ledgerAccounts", "b2", { name: "Hers", type: "bank", owner: "p1" }));
await seed("ledgerAccounts", "c1", { name: "Card", type: "credit_card", owner: "p2", updated: 1 });
await expect("p1 links p2's card to a rebate program (household job)", true, () => call("p1", "PATCH", "ledgerAccounts", "c1", { name: "Card", type: "credit_card", owner: "p2", updated: 2, program: "x" }));
await seed("ledgerAccounts", "old", { name: "Older card", type: "credit_card" });
await expect("either person edits an older card with no owner", true, () => call("p2", "PATCH", "ledgerAccounts", "old", { name: "Older card 2", type: "credit_card" }));
await expect("the old shared login writes an account", false, () => call("family", "POST", "ledgerAccounts", "a4", { name: "x", owner: "both" }));
await expect("a stranger reads accounts", false, () => call("stranger", "GET", "ledgerAccounts", "a1"));
await expect("p2 deletes p1's own account", false, () => call("p2", "DELETE", "ledgerAccounts", "a2"));

// Transfers
await expect("p1 records a transfer as p1", true, () => call("p1", "POST", "ledgerTransfers", "t1", { kind: "own", from: "a1", to: "a2", amountSen: 100, by: "p1" }));
await expect("p1 records a transfer claiming p2", false, () => call("p1", "POST", "ledgerTransfers", "t2", { kind: "own", amountSen: 100, by: "p2" }));
await expect("p2 undoes p1's transfer", false, () => call("p2", "PATCH", "ledgerTransfers", "t1", { kind: "own", from: "a1", to: "a2", amountSen: 100, by: "p1", undone: { by: "p2" } }));
await expect("p2 links a statement payment to p1's transfer", true, () => call("p2", "PATCH", "ledgerTransfers", "t1", { kind: "own", from: "a1", to: "a2", amountSen: 100, by: "p1", txn: "s9" }));
await expect("p1 undoes their own transfer", true, () => call("p1", "PATCH", "ledgerTransfers", "t1", { kind: "own", from: "a1", to: "a2", amountSen: 100, by: "p1", txn: "s9", undone: { by: "p1" } }));
await expect("anyone deletes a transfer", false, () => call("p1", "DELETE", "ledgerTransfers", "t1"));

// Adjustments
await expect("p1 records an adjustment", true, () => call("p1", "POST", "ledgerAdjustments", "j1", { account: "a1", amountSen: -100, by: "p1", resolved: [] }));
await expect("p2 matches a purchase to it", true, () => call("p2", "PATCH", "ledgerAdjustments", "j1", { account: "a1", amountSen: -100, by: "p1", resolved: [{ txn: "x", sen: 50 }] }));
await expect("p2 changes its amount", false, () => call("p2", "PATCH", "ledgerAdjustments", "j1", { account: "a1", amountSen: -1, by: "p1", resolved: [] }));
await expect("anyone deletes an adjustment", false, () => call("p1", "DELETE", "ledgerAdjustments", "j1"));

// Goals and their moves
await expect("p1 makes a household goal", true, () => call("p1", "POST", "ledgerGoals", "g1", { name: "Emergency", scope: "both", balanceSen: 0, rev: 0 }));
await expect("p2 makes their own goal", true, () => call("p2", "POST", "ledgerGoals", "g2", { name: "Trip", scope: "p2", balanceSen: 0, rev: 0 }));
await expect("p1 makes a goal as p2's", false, () => call("p1", "POST", "ledgerGoals", "g3", { name: "x", scope: "p2" }));
await expect("p1 changes p2's goal balance", false, () => call("p1", "PATCH", "ledgerGoals", "g2", { name: "Trip", scope: "p2", balanceSen: 999, rev: 1 }));
await expect("p1 takes money out of the household goal", true, () => call("p1", "POST", "ledgerGoalMoves", "m1", { goal: "g1", kind: "out", amountSen: 100, by: "p1", person: "p1" }));
await expect("p1 takes money out of p2's personal goal", false, () => call("p1", "POST", "ledgerGoalMoves", "m2", { goal: "g2", kind: "out", amountSen: 100, by: "p1", person: "p1" }));
await expect("p1 records a move claiming p2", false, () => call("p1", "POST", "ledgerGoalMoves", "m3", { goal: "g1", kind: "in", amountSen: 100, by: "p2", person: "p2" }));
await expect("p2 links p1's withdrawal to a purchase", true, () => call("p2", "PATCH", "ledgerGoalMoves", "m1", { goal: "g1", kind: "out", amountSen: 100, by: "p1", person: "p1", txn: "t9", fundSen: 100 }));
await expect("p2 undoes p1's withdrawal", false, () => call("p2", "PATCH", "ledgerGoalMoves", "m1", { goal: "g1", kind: "out", amountSen: 100, by: "p1", person: "p1", undone: { by: "p2" } }));
await expect("p2 changes the amount of p1's withdrawal", false, () => call("p2", "PATCH", "ledgerGoalMoves", "m1", { goal: "g1", kind: "out", amountSen: 1, by: "p1", person: "p1" }));
await expect("p1 undoes their own withdrawal", true, () => call("p1", "PATCH", "ledgerGoalMoves", "m1", { goal: "g1", kind: "out", amountSen: 100, by: "p1", person: "p1", undone: { by: "p1" } }));
await expect("anyone deletes a move (history is kept)", false, () => call("p1", "DELETE", "ledgerGoalMoves", "m1"));

// Favourites
await expect("p1 sets the household favourite", true, () => call("p1", "PATCH", "ledgerFavourites", "both", { preset: "balanced" }));
await expect("p1 sets their own favourite", true, () => call("p1", "PATCH", "ledgerFavourites", "p1", { preset: "savings" }));
await expect("p1 sets p2's favourite", false, () => call("p1", "PATCH", "ledgerFavourites", "p2", { preset: "debt" }));

// Ledger items: the two household links
await seed("ledgerTxns", "s1", { spentBy: "p2", account: "c1", amountSen: -500, type: "payment", source: "statement_import" });
await expect("p1 links p2's statement payment to a transfer", true, () => call("p1", "PATCH", "ledgerTxns", "s1", { spentBy: "p2", account: "c1", amountSen: -500, type: "payment", source: "statement_import", transfer: "t1" }));
await seed("ledgerTxns", "s2", { spentBy: "p2", account: "a1", amountSen: 2000, type: "purchase" });
await expect("p1 matches p2's purchase to an adjustment", true, () => call("p1", "PATCH", "ledgerTxns", "s2", { spentBy: "p2", account: "a1", amountSen: 2000, type: "purchase", adjustment: "j1" }));
await expect("p1 still can't take over p2's purchase", false, () => call("p1", "PATCH", "ledgerTxns", "s2", { spentBy: "p1", account: "a1", amountSen: 2000, type: "purchase" }));

// The rest stays shared (both people), as before
await expect("p2 saves a check", true, () => call("p2", "POST", "ledgerChecks", "k1", { account: "a1", diffSen: 0, by: "p2" }));
await expect("p1 saves an allocation", true, () => call("p1", "POST", "ledgerAllocations", "al1", { owner: "both", amountSen: 100 }));
await expect("a stranger writes an allocation", false, () => call("stranger", "POST", "ledgerAllocations", "al2", { owner: "both" }));

console.log(`\n${n - fails} of ${n} as expected`);
process.exit(fails ? 1 : 0);
