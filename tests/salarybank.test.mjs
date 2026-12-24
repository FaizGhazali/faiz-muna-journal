// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { intoAccounts, salaryBankOf, defaultInto, answered, withAnswer, intoPreview, newSalaryBank, sameSalary } from "../public/logic/salarybank.js";
import { accountBalance } from "../public/logic/accounts.js";

const DAY = "2026-12-25";
const bank = (o = {}) => ({ id: "b", type: "bank", name: "Maybank", owner: "p1", active: true, balance: { sen: 320000, date: "2026-12-20", at: 100, by: "p1" }, ...o });
const pay = (o = {}) => ({ id: "i", person: "p1", kind: "salary", date: DAY, at: 500, amountSen: 450000, account: "b", ...o });
const book = (a, incomes = []) => ({ accounts: [a], incomes });

test("income goes into open accounts that hold money, your own or shared", () => {
  const xs = [bank(), bank({ id: "s", owner: "both" }), bank({ id: "o", owner: "p2" }), bank({ id: "x", active: false }), { id: "c", type: "credit_card" }, { id: "w", type: "ewallet", owner: "p1" }];
  assert.deepEqual(intoAccounts(xs, "p1").map((a) => a.id), ["b", "s", "w"]);
});

test("the salary bank: loading, never set, not tracked, set and gone are all different", () => {
  const st = (p, xs = [bank()]) => salaryBankOf(p, xs, "p1").state;
  assert.deepEqual([st(undefined), st(null), st({}), st({ account: null }), st({ account: "b" }), st({ account: "b" }, [bank({ active: false })]), st({ account: "b" }, [bank({ owner: "p2" })])],
    ["loading", "unset", "unset", "off", "set", "gone", "gone"]);
});

test("a new salary starts at the salary bank; other money where its kind went last", () => {
  const accounts = [bank(), bank({ id: "old" }), { id: "w", type: "ewallet", owner: "p1" }];
  const incomes = [pay({ account: "old", date: "2026-11-25" }), pay({ id: "s", kind: "side", account: "w" }), pay({ id: "h", person: "p2", kind: "bonus", account: "b" })];
  const into = (kind, pref) => defaultInto({ kind, bank: salaryBankOf(pref, accounts, "p1"), incomes, accounts, me: "p1" });
  assert.equal(into("salary", { account: "b" }), "b");
  assert.equal(into("salary", null), "old"); // suggested until it's set
  assert.equal(into("salary", { account: null }), "");
  assert.equal(into("side", { account: "b" }), "w");
  assert.equal(into("bonus", { account: "b" }), ""); // the other person's bonus says nothing about yours
});

test("the preview is what the balance really becomes", () => {
  const a = bank(), p = intoPreview(a, book(a), pay(), DAY);
  assert.deepEqual([p.state, p.before, p.after], ["adds", 320000, 770000]);
  assert.equal(accountBalance(a, book(a, [pay()])).sen, p.after);
  // Editing one already saved never counts it twice.
  const e = intoPreview(a, book(a, [pay()]), pay({ amountSen: 460000 }), DAY);
  assert.deepEqual([e.before, e.after], [320000, 780000]);
});

test("a salary from before the balance is already in it; one dated later waits; no balance stays unknown", () => {
  const a = bank();
  assert.equal(intoPreview(a, book(a), pay({ date: "2026-12-19" }), DAY).state, "in");
  assert.equal(intoPreview(a, book(a), pay({ date: "2026-12-31" }), DAY).state, "later");
  const none = bank({ balance: undefined });
  assert.deepEqual(intoPreview(none, book(none), pay(), DAY), { state: "unknown", before: null, after: null, date: null });
});

test("same day as the balance: asked, and the answer counts the salary once", () => {
  const a = bank({ balance: { sen: 770000, date: DAY, at: 600, by: "p1", included: ["other"] } });
  assert.equal(intoPreview(a, book(a), pay(), DAY).state, "ask");
  for (const [isIn, sen] of [[true, 770000], [false, 1220000]]) {
    const b = { ...a, balance: withAnswer(a.balance, "i", isIn) };
    assert.equal(answered(b, "i"), isIn);
    assert.equal(intoPreview(a, book(a), pay(), DAY, isIn).after, sen);
    assert.equal(accountBalance(b, book(b, [pay()])).sen, sen);
    assert.ok(b.balance.included.includes("other"));
    assert.equal(answered({ ...b, balance: withAnswer(b.balance, "i", !isIn) }, "i"), !isIn); // changing your mind replaces it
  }
  assert.equal(answered(a, "i"), null);
});

test("a bank added from the form: an empty balance is unknown, a repeat is pointed out", () => {
  const f = { name: " CIMB ", sen: null, me: "p1", day: DAY, at: 1 };
  const r = newSalaryBank(f, [bank()]);
  assert.deepEqual([r.ok, r.account.name, r.account.owner, r.account.type, r.account.balance.sen], [true, "CIMB", "p1", "bank", null]);
  assert.equal(newSalaryBank({ ...f, sen: 0 }, []).account.balance.sen, 0);
  assert.match(newSalaryBank({ ...f, name: "maybank" }, [bank()]).error, /already in Accounts/);
  assert.equal(newSalaryBank({ ...f, name: "" }, []).ok, false);
});

test("the same payslip twice is noticed; a different month or amount isn't", () => {
  const xs = [pay({ payroll: { period: "2026-12" } })], f = (o) => sameSalary(xs, { ...pay({ id: "new" }), ...o })?.id;
  assert.equal(f({}), "i");
  assert.equal(f({ date: "2026-12-31", period: "2026-12" }), "i");
  assert.equal(f({ date: "2027-01-25", period: "2027-01" }), undefined);
  assert.equal(f({ amountSen: 1 }), undefined);
  assert.equal(f({ id: "i" }), undefined);
});
