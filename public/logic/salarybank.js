// Ledger → the bank a person's salary goes into: set once from their first payslip, used by every one after it, changed any
// time (Settings, the account itself, or the income form). Pure: no Firebase, no DOM. Tests: tests/salarybank.test.mjs.
//
//   prefs/{person}.salaryBank  { account: <ledgerAccounts id> | null, updated }   null = asked, and they'd rather not track it
//
// Nothing about a balance is stored here. Each income keeps its own `account`, so changing the salary bank never moves an old
// salary, and accountBalance() (accounts.js) works the balance out from the records: editing or deleting one corrects it.
import { accountBalance, checkAccount } from "./accounts.js";

const HOLDS = ["bank", "cash", "ewallet", "investment"];
/** Accounts this person's income may go into: open ones that hold money, their own or shared. */
export const intoAccounts = (accounts, me) => accounts.filter((a) => HOLDS.includes(a.type) && a.active !== false && (!a.owner || a.owner === "both" || !me || a.owner === me));

/** The salary bank as saved: { state, account }. pref: undefined = still loading, null = never set.
 *  loading | unset | off (they'd rather not track it) | gone (archived, or no longer theirs) | set */
export function salaryBankOf(pref, accounts, me) {
  if (pref === undefined) return { state: "loading", account: null };
  if (!pref || typeof pref !== "object" || pref.account === undefined) return { state: "unset", account: null };
  if (pref.account === null) return { state: "off", account: null };
  const account = intoAccounts(accounts, me).find((a) => a.id === pref.account);
  return account ? { state: "set", account } : { state: "gone", account: null };
}

/** Where a new income starts: a salary goes to the salary bank (before it's set, where the last salary went); anything else
 *  where the last one of its kind went. "" = nowhere yet. */
export function defaultInto({ kind, bank, incomes, accounts, me }) {
  if (kind === "salary" && bank.state === "set") return bank.account.id;
  if (kind === "salary" && bank.state === "off") return "";
  const last = incomes.filter((x) => x.person === me && x.kind === kind).sort((a, b) => b.date.localeCompare(a.date) || (b.at ?? 0) - (a.at ?? 0))[0];
  return last?.account && intoAccounts(accounts, me).some((a) => a.id === last.account) ? last.account : "";
}

const moveId = (incomeId) => `in:${incomeId}`;
/** Is this income already in the account's starting balance? true / false once answered, null = not answered. */
export function answered(account, incomeId) {
  if (account?.balance?.included?.includes(moveId(incomeId))) return true;
  return account?.balance?.applied?.includes(moveId(incomeId)) ? false : null;
}
/** The balance with that answer kept in it (the same lists Accounts and Review use). */
export function withAnswer(balance, incomeId, isIn) {
  const id = moveId(incomeId), rest = (xs) => (xs ?? []).filter((x) => x !== id);
  return { ...balance, included: isIn ? [...rest(balance.included), id] : rest(balance.included), applied: isIn ? rest(balance.applied) : [...rest(balance.applied), id] };
}

/** What saving would do to the balance. income: { id, date, at, amountSen }; data: moneyData(); isIn: the answer, or null.
 *  { state, before, after, date }: unknown (no balance set), ask (same day as the balance: only they know if it's in it),
 *  in (already counted, nothing changes), later (dated after today), adds */
export function intoPreview(account, data, income, day, isIn = null) {
  const others = (data.incomes ?? []).filter((x) => x.id !== income.id);
  const at = (acc, incomes) => accountBalance(acc, { ...data, incomes });
  const now = at(account, others), date = account.balance?.date ?? null;
  if (!now.known) return { state: "unknown", before: null, after: null, date };
  const same = { before: now.sen, after: now.sen, date };
  if (income.date > day) return { ...same, state: "later" };
  if (income.date < date) return { ...same, state: "in" };
  if (income.date === date) {
    if (isIn == null) return { ...same, state: "ask" };
    if (isIn) return { ...same, state: "in" };
  }
  return { state: "adds", before: now.sen, after: now.sen + income.amountSen, date };
}

/** A bank added from the payslip form: { ok, error?, account }. sen null = balance not known yet (never RM0). */
export function newSalaryBank({ name, sen, me, day, at }, accounts) {
  const r = checkAccount({ type: "bank", name, owner: me, sen, date: day, at, by: me, use: "everyday" }, { accounts, day });
  if (r.ok) return r;
  return { ok: false, error: r.duplicate ? `${r.duplicate.name} is already in Accounts${r.duplicate.active === false ? " (archived). Bring it back there first" : ". Pick it from the list"}.` : r.error };
}

/** A salary that looks like this one already saved (the same payslip read twice): same person and amount, and the same day
 *  or the same pay period. Asked about, never refused: two equal salaries in a month can be real. */
export const sameSalary = (incomes, f) => incomes.find((x) => x.id !== f.id && x.person === f.person && x.kind === "salary" && f.kind === "salary"
  && x.amountSen === f.amountSen && (x.date === f.date || (!!f.period && x.payroll?.period === f.period))) ?? null;
