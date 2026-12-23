// Ledger → Accounts (public/logic/accounts.js) on made-up money. IDs are the Ledger-Complete acceptance checks (TESTS.md).
import test from "node:test";
import assert from "node:assert/strict";
import {
  accountBalance, position, covers, movements, cardDebt, loanState, checkAccount, checkCardEdit, sameAccount, checkTransfer, sameTransfer,
  transferPreview, transferForPayment, balancesById, payEveOf, countCash, newStartingPoint, canPayWith, inScope,
} from "../public/logic/accounts.js";
import { planView } from "../public/logic/moneyplan.js";
import { budgetOf } from "../public/logic/savings.js";

const DAY = "2026-12-16";
const snap = (sen, o = {}) => ({ sen, date: "2026-12-01", at: 1000, by: "p1", ...o });
const acct = (id, type, sen, o = {}) => ({ id, type, name: id, owner: "p1", active: true, ...(sen === undefined ? {} : { balance: snap(sen) }), ...o });
const A01 = () => [acct("A", "bank", 235000), acct("B", "bank", 120000, { owner: "p2" }), acct("C", "bank", 85000, { owner: "both" }), acct("W", "ewallet", 12000), acct("K", "cash", 8000), acct("D", "debit", undefined, { linkedTo: "A" })];
const buy = (o) => ({ id: o.id ?? "t" + Math.random(), type: "purchase", cat: "groceries", spentBy: "p1", date: "2026-12-05", amountSen: 1000, source: "manual", at: 5000, ...o });

const legacy = acct("cc", "credit_card", undefined, { name: "Fuel", statementDay: 20, dueDay: 10, openingDate: "2026-12-20", openingSen: 340813, program: "custom" });
const edit = (a, fields) => checkCardEdit(a, { name: a.name, owner: a.owner, statementDay: a.statementDay, dueDay: a.dueDay, openingSen: a.openingSen, ...fields }, { accounts: [a], day: "2026-12-23" });

test("editing an opening statement recalculates debt and due day without counting the purchase twice", () => {
  const data = { day: "2026-12-23", txns: [buy({ account: "cc", amountSen: 895, date: "2026-12-22" })] };
  assert.equal(cardDebt(legacy, data).totalSen, 341708);
  const { ok, patch } = edit(legacy, { name: "Petrol", last4: "0042", openingSen: 300000, statementDay: 21, dueDay: 11 });
  assert.ok(ok);
  assert.deepEqual(patch, { name: "Petrol", owner: "p1", last4: "0042", openingSen: 300000, openingDate: "2026-12-21", statementDay: 21, dueDay: 11 });
  const debt = cardDebt({ ...legacy, ...patch }, data);
  assert.equal(debt.totalSen, 300895);
  assert.equal(debt.stmtLeftSen, 300000);
  assert.equal(debt.due, "2027-01-11");
  assert.equal(edit(legacy, { statementDay: 31 }).patch.openingDate, "2026-11-30");
  const created = new Date(2026, 11, 23).getTime();
  const earlier = { ...legacy, created, statementDay: 25, openingDate: "2026-11-25" };
  assert.equal(edit(earlier, { statementDay: 20 }).patch.openingDate, "2026-12-20");
  assert.equal(edit({ ...legacy, openingDate: "2026-02-20" }, { statementDay: 31 }).patch.openingDate, "2026-02-28");
});

test("card corrections preserve same-day decisions, history and any independent statement opening", () => {
  const balance = snap(50000, { stmtLeftSen: 30000, stmtDue: "2026-12-10", included: ["old"], applied: ["new"] });
  const a = { ...legacy, balance, openingSen: 30000, openingDate: "2026-11-20" };
  const fields = { date: balance.date, sen: 45000, stmtLeftSen: 25000, stmtDue: "" };
  const { patch } = edit(a, fields);
  assert.deepEqual(patch.history, [balance]);
  assert.deepEqual(patch.balance, { ...balance, sen: 45000, stmtLeftSen: 25000, stmtDue: null });
  assert.equal(patch.openingSen, 25000);
  const corrected = { ...a, ...patch };
  assert.equal(edit(corrected, { ...fields, name: "New name" }).patch.balance, undefined);
  assert.equal(edit(corrected, { ...fields, stmtLeftSen: 24000 }).patch.openingSen, 24000);
  const later = { ...a, history: [snap(60000, { at: 10 })] };
  const moved = edit(later, { ...fields, date: "2026-12-02" }).patch;
  assert.equal(moved.openingSen, undefined);
  assert.equal(moved.balance.included, undefined);
  assert.equal(moved.balance.applied, undefined);
  assert.equal(moved.history.length, 2);
});

test("card edits reject bad setup and keep supplementary cards linked", () => {
  for (const fields of [{ last4: "222" }, { name: " " }, { statementDay: 1.5 }, { dueDay: 32 }, { openingSen: NaN }])
    assert.equal(edit(legacy, fields).ok, false);
  const a = { ...legacy, balance: snap(30000) };
  assert.equal(edit(a, { date: DAY, sen: 1000, stmtLeftSen: 2000 }).ok, true); // A posted credit can lower outstanding below the full payment target.
  assert.equal(edit(a, { date: DAY, sen: 1000, stmtLeftSen: -1 }).ok, false);
  assert.equal(edit(a, { date: "2026-12-24", sen: 0 }).ok, false);
  const sub = { ...legacy, id: "sub", name: "Supplementary", supplementaryOf: "cc" };
  const r = checkCardEdit(sub, { name: "Spare", owner: "both", statementDay: 20, dueDay: 10, openingSen: 50000 }, { accounts: [sub, legacy], day: DAY });
  assert.ok(r.ok);
  assert.deepEqual(Object.keys(r.patch).sort(), ["dueDay", "last4", "name", "owner", "statementDay"]);
});

test("A01: one known total from five balances, a debit card adds nothing, an unknown one marks coverage incomplete until confirmed zero", () => {
  let accounts = A01();
  let p = position("household", { accounts, day: DAY });
  assert.equal(p.liquidSen, 460000);
  assert.equal(p.complete, true);
  assert.equal(p.rows.find((r) => r.a.id === "D").bal.sen, 0);
  accounts = [...accounts, acct("E", "bank", null)];
  p = position("household", { accounts, day: DAY });
  assert.equal(p.liquidSen, 460000, "an unknown balance is never added as 0");
  assert.equal(p.complete, false); assert.deepEqual(p.liquidUnknown.map((a) => a.id), ["E"]);
  accounts = accounts.map((a) => (a.id === "E" ? { ...a, balance: snap(0) } : a));
  p = position("household", { accounts, day: DAY });
  assert.equal(p.complete, true); assert.equal(p.liquidSen, 460000);
});

test("A01: a person's view adds only their own accounts; shared ones are listed apart, so nothing counts twice", () => {
  const accounts = A01();
  const h = position("household", { accounts, day: DAY }), f = position("p1", { accounts, day: DAY }), m = position("p2", { accounts, day: DAY });
  assert.equal(f.liquidSen, 235000 + 12000 + 8000);
  assert.equal(m.liquidSen, 120000);
  assert.deepEqual(f.shared.map((r) => r.a.id), ["C"]);
  assert.equal(f.liquidSen + m.liquidSen + 85000, h.liquidSen);
  assert.equal(inScope(accounts[2], "p1"), false);
});

test("A02: cash after near-term obligations is 1,500, with each obligation once", () => {
  const accounts = A01().map((a) => (a.id === "A" ? { ...a, balance: snap(235000, { reservedSen: 50000 }) } : a));
  // A card owing 1,100 today, 420 of it left from the last statement (due 15 Dec); the new spending is on the 12 Dec statement, due 22 Dec: both before payday.
  accounts.push({ id: "V", type: "credit_card", name: "Card", owner: "p1", active: true, statementDay: 12, dueDay: 22, balance: snap(110000, { stmtLeftSen: 42000, stmtDue: "2026-12-15" }) });
  const p = position("household", { accounts, day: "2026-12-10", payEve: "2026-12-24", billsDueSen: 150000 });
  assert.equal(p.liquidSen, 460000, "the 500 reserve and the 420 remainder are never added to what you hold");
  assert.equal(p.cardDebtSen, 110000); assert.equal(p.cardStmtLeftSen, 42000);
  assert.equal(p.cardDueSen, 110000, "420 is inside 1,100, never subtracted twice");
  assert.equal(p.reservedSen, 50000);
  assert.equal(p.cashAfterSen, 150000);
  assert.deepEqual(p.lines.map((l) => l.sen), [460000, -50000, -110000, -150000]);
  assert.equal(p.lines.reduce((s, l) => s + l.sen, 0), p.cashAfterSen, "the arithmetic shown adds up to the answer");
});

test("A03: a 500 transfer moves both balances once, repeats are caught, undo restores, a 1 fee costs 1 once", () => {
  const accounts = A01(), x = { id: "x1", kind: "transfer", from: "A", to: "B", amountSen: 50000, feeSen: 0, date: "2026-12-10", at: 9000 };
  const r = checkTransfer({ ...x }, { accounts, day: DAY });
  assert.equal(r.ok, true);
  let data = { accounts, transfers: [x] };
  assert.equal(accountBalance(accounts[0], data).sen, 185000);
  assert.equal(accountBalance(accounts[1], data).sen, 170000);
  assert.equal(position("household", { ...data, day: DAY }).liquidSen, 460000);
  assert.ok(sameTransfer(data.transfers, { ...x, id: "x2" }), "the same request again is caught");
  const prev = transferPreview(x, accounts, balancesById({ accounts }));
  assert.deepEqual([prev.cashDelta, prev.spendingSen, prev.incomeSen, prev.from.after, prev.to.after], [0, 0, 0, 185000, 170000]);
  data = { accounts, transfers: [{ ...x, undone: { at: 1, by: "p1" } }] };
  assert.equal(accountBalance(accounts[0], data).sen, 235000);
  assert.equal(accountBalance(accounts[1], data).sen, 120000);
  const fee = buy({ id: "fee1", type: "fee", account: "A", amountSen: 100, date: "2026-12-10", transfer: "x1", merchant: "Transfer fee", cat: "other" });
  data = { accounts, transfers: [x], txns: [fee] };
  assert.equal(accountBalance(accounts[0], data).sen, 184900);
  assert.equal(position("household", { ...data, day: DAY }).liquidSen, 459900);
});

test("A03: a transfer needs two different live accounts of yours", () => {
  const accounts = A01();
  assert.equal(checkTransfer({ kind: "transfer", from: "A", to: "A", amountSen: 1, date: DAY }, { accounts, day: DAY }).ok, false);
  assert.equal(checkTransfer({ kind: "transfer", from: "A", to: "B", amountSen: 1, date: DAY }, { accounts, day: DAY, canEdit: (o) => o === "p1" }).ok, false);
  assert.equal(checkTransfer({ kind: "withdrawal", from: "A", to: "W", amountSen: 1, date: DAY }, { accounts, day: DAY }).ok, false, "an ATM withdrawal goes to cash");
  assert.equal(checkTransfer({ kind: "transfer", from: "A", to: "B", amountSen: 0, date: DAY }, { accounts, day: DAY }).ok, false);
  assert.equal(checkTransfer({ kind: "transfer", from: "A", to: "B", amountSen: 5, date: "2027-01-01" }, { accounts, day: DAY }).ok, false);
});

test("A04: a snapshot taken after a morning purchase counts it once; spending later that day counts; earlier history is kept", () => {
  const a = acct("A", "bank", undefined, { balance: { sen: 100000, date: DAY, at: 50000, by: "p1" } });
  const morning = buy({ id: "m", account: "A", amountSen: 4500, date: DAY, source: "statement_import", at: 90000 }); // imported after the snapshot, bought before it
  const later = buy({ id: "l", account: "A", amountSen: 2000, date: DAY, at: 60000 }); // typed after the snapshot
  const old = buy({ id: "o", account: "A", amountSen: 7000, date: "2026-12-13", at: 1 });
  const b = accountBalance(a, { txns: [old, morning, later] });
  assert.equal(b.sen, 98000);
  assert.deepEqual(b.unsure.map((m) => m.id), ["m"], "the imported same-day line is asked about, not taken off again");
  assert.deepEqual(movements(a, { txns: [later, morning, old] }).map((m) => m.id), ["o", "l", "m"], "history kept in order");
  // Saying it wasn't in the balance after all takes it off, once.
  const told = { ...a, balance: { ...a.balance, applied: ["m"] } };
  assert.equal(accountBalance(told, { txns: [old, morning, later] }).sen, 93500);
  // A snapshot older than 400 days works the same, from every movement after it.
  const old2 = acct("Z", "bank", undefined, { balance: { sen: 100000, date: "2025-10-01", at: 1, by: "p1" } });
  assert.equal(accountBalance(old2, { txns: [buy({ account: "Z", date: "2025-09-30", amountSen: 999 }), buy({ account: "Z", date: "2025-10-02", amountSen: 2000 }), buy({ account: "Z", date: "2026-12-01", amountSen: 1000 })] }).sen, 97000);
  assert.deepEqual(covers({ date: DAY, at: 5, time: "10:00" }, { date: DAY, time: "09:00" }), { covered: true });
  assert.deepEqual(covers({ date: DAY, at: 5, time: "10:00" }, { date: DAY, time: "11:30" }), { covered: false });
});

test("A04: an opening balance is neither income nor spending", () => {
  const plan = { incomeSen: 100000, payDay: 1 }, v = planView({ plan, txns: [], day: DAY });
  const p = position("household", { accounts: [acct("A", "bank", 245000)], day: DAY });
  assert.equal(p.liquidSen, 245000);
  assert.equal(v.spentSen, 0); assert.equal(v.incomeSen, 100000);
});

test("A05: buy 100 on a card and repay it from the bank: debt up then down, bank −100, spending 100 once", () => {
  const card = { id: "V", type: "credit_card", name: "Card", owner: "p1", active: true, statementDay: 20, dueDay: 10, balance: snap(0) };
  const bank = acct("A", "bank", 100000);
  const purchase = buy({ id: "p", account: "V", amountSen: 10000, date: "2026-12-05" });
  let data = { accounts: [card, bank], txns: [purchase] };
  assert.equal(cardDebt(card, { ...data, day: DAY }).totalSen, 10000);
  const pay = { id: "pay", type: "payment", account: "V", amountSen: -10000, date: "2026-12-08", cat: "payment", source: "manual", at: 6000, transfer: "x" };
  const x = { id: "x", kind: "card_payment", from: "A", to: "V", amountSen: 10000, date: "2026-12-08", txn: "pay", at: 6000 };
  data = { accounts: [card, bank], txns: [purchase, pay], transfers: [x] };
  assert.equal(cardDebt(card, { ...data, day: DAY }).totalSen, 0);
  assert.equal(accountBalance(bank, data).sen, 90000);
  const v = planView({ plan: { incomeSen: 300000, payDay: 1 }, txns: data.txns, day: DAY });
  assert.equal(v.spentSen, 10000, "the repayment is not a second purchase");
  // The statement brings the payment line again: it's the same payment, linked, not a new one.
  const imported = { ...pay, id: "stmtpay", source: "statement_import", transfer: undefined };
  assert.equal(transferForPayment([{ ...x, txn: undefined }], imported)?.id, "x");
  // A reserved bill paid from the bank counts once: as a bill in the plan, and once off the bank.
  const tick = { id: "c1_2026-12", commitment: "c1", month: "2026-12", amountSen: 5000, date: "2026-12-09", account: "A", at: 1 };
  assert.equal(accountBalance(bank, { ...data, paid: [tick] }).sen, 85000);
  assert.equal(accountBalance(bank, { ...data, paid: [{ ...tick, account: undefined }] }).sen, 90000, "a tick alone moves no money");
  // An ATM withdrawal moves cash only.
  const cash = acct("K", "cash", 0), atm = { id: "w", kind: "withdrawal", from: "A", to: "K", amountSen: 20000, date: "2026-12-09", at: 7 };
  const p = position("household", { accounts: [bank, cash], transfers: [atm], day: DAY });
  assert.equal(p.liquidSen, 100000);
});

test("A06: 681 owed with 420 left of the statement: 261 not yet billed; a supplementary card shares one balance; a loan's schedule", () => {
  const card = { id: "V", type: "credit_card", name: "Card", owner: "p1", active: true, statementDay: 28, dueDay: 18, balance: { ...snap(68100, { stmtLeftSen: 42000, stmtDue: "2026-12-18" }), date: "2026-12-16" } };
  const supp = { id: "S", type: "credit_card", name: "Card (Muna)", owner: "p2", active: true, statementDay: 28, dueDay: 18, supplementaryOf: "V" };
  let d = cardDebt(card, { accounts: [card, supp], day: DAY });
  assert.deepEqual([d.totalSen, d.stmtLeftSen, d.unbilledSen], [68100, 42000, 26100]);
  const suppBuy = buy({ id: "sb", account: "S", amountSen: 5000, date: "2026-12-17", at: 99999999 });
  d = cardDebt(card, { accounts: [card, supp], txns: [suppBuy], day: "2026-12-17" });
  assert.equal(d.totalSen, 73100);
  assert.equal(cardDebt(supp, { accounts: [card, supp], txns: [suppBuy], day: "2026-12-17" }).totalSen, 0);
  const p = position("household", { accounts: [card, supp], txns: [suppBuy], day: "2026-12-17", payEve: "2026-12-24" });
  assert.equal(p.cardDebtSen, 73100, "never 681 + 420 or the supplementary card again");
  // A repayment comes off the statement remainder first.
  const pay = { id: "py", type: "payment", account: "V", amountSen: -20000, date: "2026-12-17", source: "manual", at: 99999999 };
  d = cardDebt(card, { accounts: [card], txns: [pay], day: "2026-12-17" });
  assert.deepEqual([d.totalSen, d.stmtLeftSen, d.unbilledSen], [48100, 22000, 26100]);
  // A loan: owed today, 8 instalments left, the next due, its final payment; a payment counts one instalment off.
  const loan = { id: "L", type: "loan", name: "Car loan", owner: "both", active: true, balance: snap(480000), instalmentSen: 60000, remaining: 8, nextDue: "2026-12-20", finalDate: "2027-07-20", finalSen: 60000 };
  let s = loanState(loan, {}, DAY);
  assert.deepEqual([s.owedSen, s.left, s.nextDue, s.finalDate], [480000, 8, "2026-12-20", "2027-07-20"]);
  const lp = { id: "lp", kind: "loan_payment", from: "A", to: "L", amountSen: 60000, date: "2026-12-20", at: 1 };
  s = loanState(loan, { transfers: [lp] }, "2026-12-21");
  assert.deepEqual([s.owedSen, s.left, s.nextDue], [420000, 7, "2027-01-20"]);
  const pos = position("household", { accounts: [loan, acct("A", "bank", 100000)], transfers: [lp], day: "2026-12-21", payEve: "2027-01-24" });
  assert.equal(pos.otherDebtSen, 420000); assert.equal(pos.loanDueSen, 60000);
  assert.equal(position("household", { accounts: [{ ...loan, commitment: "c9" }], day: DAY, payEve: "2026-12-24" }).loanDueSen, 0, "an instalment already a bill counts once, as the bill");
});

test("A07: a Setel top-up by card, wallet spending and fees: stable totals in either order and after a retry", () => {
  const card = { id: "V", type: "credit_card", name: "Card", owner: "p1", active: true, statementDay: 20, dueDay: 10, balance: snap(0) };
  const wallet = acct("W", "ewallet", 0, { prefunded: true });
  const charge = buy({ id: "setel_1", account: "V", amountSen: 5050, cat: "fuel-petronas", merchant: "SETEL", source: "setel_import", notes: "Setel Wallet top-up RM50.00 + fee RM0.50", date: "2026-12-05" });
  const topup = { id: "tu", kind: "topup", from: "V", to: "W", amountSen: 5000, date: "2026-12-05", txn: "setel_1", at: 5 };
  const spend = buy({ id: "ws", account: "W", amountSen: 2000, date: "2026-12-06", merchant: "Kedai Mesra" });
  const run = (txns) => {
    const data = { accounts: [card, wallet], txns, transfers: [topup] };
    const plan = { incomeSen: 300000, payDay: 1 };
    const v = planView({ plan, txns, day: DAY, budget: budgetOf({ prefunded: new Set(["W"]) }) });
    return [accountBalance(wallet, data).sen, cardDebt(card, { ...data, day: DAY }).totalSen, v.spentSen];
  };
  assert.deepEqual(run([charge, spend]), [3000, 5050, 5050], "the top-up is the expense (and earns the rebate); the wallet buy isn't counted again");
  assert.deepEqual(run([spend, charge]), [3000, 5050, 5050], "the other import order gives the same");
  assert.deepEqual(run([spend, charge, { ...charge }].filter((t, i, all) => all.findIndex((x) => x.id === t.id) === i)), [3000, 5050, 5050], "a retry writes the same ids");
  assert.equal(checkTransfer({ kind: "topup", from: "V", to: "W", amountSen: 5000, date: DAY, txn: "setel_1" }, { accounts: [card, wallet], day: DAY }).transfer.txn, "setel_1");
});

test("adding an account: nickname, owner, balance or check later, no account numbers, no duplicates", () => {
  const accounts = A01();
  assert.equal(checkAccount({ type: "bank", name: "", owner: "p1", sen: 1, date: DAY }, { accounts, day: DAY }).ok, false);
  assert.equal(checkAccount({ type: "bank", name: "Maybank 1234567890", owner: "p1", sen: 1, date: DAY }, { accounts, day: DAY }).ok, false);
  assert.equal(checkAccount({ type: "bank", name: "A", owner: "p1", sen: 1, date: DAY }, { accounts, day: DAY }).duplicate.id, "A");
  const unknown = checkAccount({ type: "bank", name: "RHB", owner: "both", sen: null, date: DAY, at: 7, by: "p1" }, { accounts, day: DAY });
  assert.equal(unknown.ok, true); assert.equal(unknown.account.balance.sen, null);
  assert.equal(checkAccount({ type: "debit", name: "Maybank debit", owner: "p1", linkedTo: "nope" }, { accounts, day: DAY }).ok, false);
  assert.equal(checkAccount({ type: "debit", name: "Maybank debit", owner: "p1", linkedTo: "A" }, { accounts, day: DAY }).account.balance, undefined, "a debit card has no balance of its own");
  assert.equal(checkAccount({ type: "bank", name: "X", owner: "p1", sen: 1000, reservedSen: 2000, date: DAY }, { accounts, day: DAY }).ok, false);
  assert.equal(checkAccount({ type: "credit_card", name: "Y", owner: "p1", sen: 68100, stmtLeftSen: 70000, date: DAY }, { accounts, day: DAY }).ok, true);
  assert.equal(sameAccount(accounts, { type: "bank", name: " a ", owner: "p1" })?.id, "A");
  assert.equal(countCash({ 5000: 1, 1000: 2, 100: 3 }, 45), 7345);
  assert.equal(canPayWith({ type: "loan" }), false); assert.equal(canPayWith({ type: "debit" }), true); assert.equal(canPayWith({ type: "investment" }), false);
});

test("X01: an old account with no starting point stays unknown, an old card keeps its statement maths, archived ones leave the totals but keep history", () => {
  const old = { id: "O", type: "bank", name: "Old", owner: "p1", active: true };
  const oldCard = { id: "C", type: "credit_card", name: "CIMB", owner: "p1", active: true, statementDay: 20, dueDay: 10, openingSen: 30000, openingDate: "2026-11-20", cycleBasis: "posted" };
  const data = { accounts: [old, oldCard], txns: [buy({ account: "C", date: "2026-11-25", posted: "2026-11-25", amountSen: 5000 })], day: DAY, cycles: {} };
  const p1 = position("household", data), p2 = position("household", structuredClone(data));
  assert.deepEqual(p1.liquidUnknown.map((a) => a.id), ["O"]);
  assert.equal(p1.cardDebtSen, 35000); assert.equal(p1.cardDebtSen, p2.cardDebtSen, "reading it twice changes nothing");
  const archived = { ...acct("A", "bank", 100000), active: false };
  const p = position("household", { accounts: [archived], txns: [buy({ account: "A", amountSen: 1000 })], day: DAY });
  assert.equal(p.liquidSen, 0);
  assert.equal(movements(archived, { txns: [buy({ id: "keep", account: "A" })] }).length, 1, "its history is still there");
});

test("a new starting point keeps the old one in history and is never applied twice", () => {
  const a = acct("A", "bank", 100000);
  const next = newStartingPoint(a, { sen: 95000, date: "2026-12-15", at: 7, by: "p2" });
  assert.equal(next.history.length, 1); assert.equal(next.history[0].sen, 100000);
  const b = { ...a, ...next };
  assert.equal(accountBalance(b, { txns: [buy({ account: "A", date: "2026-12-10" })] }).sen, 95000);
  assert.equal(payEveOf("2026-12-16", 25), "2026-12-24");
  assert.equal(payEveOf("2026-12-26", 25), "2027-01-24");
  assert.equal(payEveOf("2026-02-10", 1), "2026-02-28");
});

test("Check balances: the selected day's Ledger balance takes later movements back out, never before the starting point", async () => {
  const { balanceOnDay } = await import("../public/logic/accounts.js");
  const a = acct("A", "bank", 100000);
  const txns = [buy({ id: "x1", account: "A", date: "2026-11-20", amountSen: 999 }), buy({ id: "x2", account: "A", date: "2026-12-05", amountSen: 2000 }), buy({ id: "x3", account: "A", date: "2026-12-10", amountSen: 3000 })];
  const data = { accounts: [a], txns };
  const today = accountBalance(a, { ...data, day: DAY }).sen;
  assert.equal(today, 95000);
  assert.equal(balanceOnDay(a, data, today, DAY), 95000);
  assert.equal(balanceOnDay(a, data, today, "2026-12-07"), 98000);
  assert.equal(balanceOnDay(a, data, today, "2026-11-01"), 100000, "movements before the starting point never come back");
  assert.equal(balanceOnDay(a, data, null, DAY), null);
});
