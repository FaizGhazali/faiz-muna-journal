// Ledger → Accounts (Dec 2026, Ledger-Complete): what the household holds and owes, worked out from one dated starting
// balance per account plus every movement after it. Pure: no Firebase, no DOM. Tests: tests/accounts.test.mjs.
//
// Firestore (all additive: an old account without `balance` reads as "not known", nothing old is rewritten):
//   ledgerAccounts/{id}   + kind fields below, on the existing { owner, type, name, active, created, updated, … }
//     type: bank | cash | ewallet | credit_card | debit | loan | bnpl | debt | investment
//     balance?: { sen: int | null (null = "I'll check later"), date, at, by, included?: [ids], applied?: [ids],
//                 reservedSen?, stmtLeftSen?, stmtDue?, valuedOn? }  the starting point; null sen = unknown
//     linkedTo?   (debit) the bank account whose money it spends: the card itself holds nothing
//     supplementaryOf? (credit_card) the main card whose one balance it shares
//     use?        (bank) everyday | bills | savings | mixed
//     prefunded?  (ewallet) true when its top-ups already count as spending (Setel by card), so spending from it doesn't
//     instalmentSen?, remaining?, nextDue?, finalDate?, finalSen?, commitment?   (loan / bnpl / debt)
//     history?: [{ sen, date, at, by }]  earlier starting points, kept when a new one is set (never rewritten)
//   ledgerTransfers/{id}  { kind, from, to, amountSen, feeSen, date, at, by, note?, txn?, fee?, paid?, created, updated }
//     one doc holds both sides, so half a transfer can't exist; the fee is its own ledgerTxns item (type fee); a card
//     repayment also writes the card's payment item (txn), in the same batch.
//
// Money is whole sen. For an asset (bank, cash, wallet, investment) + means more money; for a debt (card, loan) + means
// more owed. Spending, income and transfers are never mixed: a transfer moves money between your own accounts only.
import { addDays, dayNum, iso } from "../core/util.js";
import { cycleView, cycleDate, cycleOf, prevStatement, lastStatement } from "./ledger.js";

export const KINDS = {
  bank: { name: "Bank account", group: "bank", role: "liquid" },
  cash: { name: "Cash", group: "cash", role: "liquid" },
  ewallet: { name: "E-wallet", group: "wallet", role: "liquid" },
  credit_card: { name: "Credit card", group: "card", role: "debt" },
  debit: { name: "Debit card", group: "bank", role: "pointer" },
  loan: { name: "Loan", group: "loan", role: "debt" },
  bnpl: { name: "PayLater / BNPL", group: "loan", role: "debt" },
  debt: { name: "Money owed", group: "loan", role: "debt" },
  investment: { name: "Investment", group: "invest", role: "invest" },
};
export const GROUPS = [
  { id: "bank", name: "Bank accounts" }, { id: "cash", name: "Cash" }, { id: "wallet", name: "E-wallets" },
  { id: "card", name: "Credit cards" }, { id: "loan", name: "Loans, PayLater and money owed" }, { id: "invest", name: "Investments" },
];
export const roleOf = (a) => KINDS[a?.type]?.role ?? "liquid";
export const groupOf = (a) => KINDS[a?.type]?.group ?? "bank";
export const isLiquid = (a) => roleOf(a) === "liquid";
export const isDebt = (a) => roleOf(a) === "debt";
// What a purchase may be paid with: money you hold, a card, a debit card. Never a loan or an investment.
export const canPayWith = (a) => a && a.active !== false && ["liquid", "debt", "pointer"].includes(roleOf(a)) && !["loan", "bnpl", "debt"].includes(a.type);
export const BANK_USES = { everyday: "Everyday spending", bills: "Bills only", savings: "Savings only", mixed: "Mixed use" };
export const WALLETS = ["Touch 'n Go eWallet", "Setel", "GrabPay", "ShopeePay", "Boost", "MAE"];
// Malaysian notes and coins, in sen, for the cash counter.
export const DENOMINATIONS = [10000, 5000, 2000, 1000, 500, 100, 50, 20, 10, 5];
export const countCash = (counts = {}, extraSen = 0) => DENOMINATIONS.reduce((s, d) => s + d * Math.max(0, Math.trunc(Number(counts[d]) || 0)), 0) + Math.max(0, Math.trunc(extraSen || 0));

// ---------- who sees what ----------
// Household = every account once. A person = their own accounts; shared ones are listed apart and never added to a
// person's total, so Faiz + Muna never adds a shared account twice.
export const SCOPES = ["household", "p1", "p2"];
export function inScope(a, scope) {
  if (scope === "household") return true;
  return a.owner === scope;
}
export const isShared = (a) => !a.owner || a.owner === "both";

// ---------- the starting point ----------
const hasSnap = (a) => a?.balance && typeof a.balance === "object" && a.balance.date;
/** Is this balance known? null sen = "I'll check later". An account with no starting point at all is unknown too,
 *  except a credit card added before Accounts existed, whose debt is still worked out from its statements. */
export const balanceKnown = (a) => (hasSnap(a) ? Number.isInteger(a.balance.sen) : roleOf(a) === "debt" && a.type === "credit_card" && !!a.openingDate);

/** Does the starting balance already include this movement? Before its day: yes. After: no. On the same day: the ids
 *  saved with it say so (included / applied); else a typed entry made after the balance was set is not in it; else
 *  an entry with a time compares times; anything else on that day is taken as already in it but flagged `unsure`, so
 *  it can be asked about (a statement line for that morning must not take the money off twice). */
export function covers(snap, m) {
  if (!snap) return { covered: false };
  if (m.date < snap.date) return { covered: true };
  if (m.date > snap.date) return { covered: false };
  if (snap.included?.includes(m.id)) return { covered: true };
  if (snap.applied?.includes(m.id)) return { covered: false };
  if (m.typed && Number.isFinite(m.at) && Number.isFinite(snap.at)) return { covered: m.at < snap.at };
  if (m.time && snap.time) return { covered: m.time < snap.time };
  return { covered: true, unsure: true };
}

// ---------- what moves an account ----------
const typedSource = (t) => !t.source || t.source === "manual";
/** Every movement that touches account `a`, oldest first: { id, date, at, sen, kind, ref, typed, time }. sen is the
 *  change to `a` (an asset grows with +, a debt grows with +). data: { accounts, txns, transfers, incomes, paid, adjustments }. */
export function movements(a, { accounts = [], txns = [], transfers = [], incomes = [], paid = [], adjustments = [] } = {}) {
  const out = [], role = roleOf(a);
  const viaDebit = new Set(accounts.filter((x) => x.type === "debit" && x.linkedTo === a.id).map((x) => x.id));
  const supps = new Set(accounts.filter((x) => x.type === "credit_card" && x.supplementaryOf === a.id).map((x) => x.id));
  const mine = (id) => id === a.id || viaDebit.has(id) || supps.has(id);
  for (const t of txns) {
    if (!mine(t.account) || !Number.isInteger(t.amountSen) || t.removed) continue;
    if (t.adjustment) continue; // it explains an adjustment that already moved the balance (logic/recovery.js)
    if (role === "debt") out.push({ id: t.id, date: t.date, at: t.at, sen: t.amountSen, kind: t.type, ref: { txn: t.id }, typed: typedSource(t), time: t.time });
    else if (role !== "pointer" && t.type !== "payment") out.push({ id: t.id, date: t.date, at: t.at, sen: -t.amountSen, kind: t.type, ref: { txn: t.id }, typed: typedSource(t), time: t.time });
  }
  for (const x of transfers) {
    if (x.undone || !Number.isInteger(x.amountSen)) continue;
    // A wallet top-up charged to a card is the card's own purchase item (txn): the card counts that, not the transfer.
    if (x.from === a.id && !(a.type === "credit_card" && x.txn)) out.push({ id: `tr:${x.id}`, date: x.date, at: x.at, sen: role === "debt" ? x.amountSen : -x.amountSen, kind: "transfer_out", ref: { transfer: x.id }, typed: true });
    // A card repayment lowers the card through its own payment item (txn); only a repayment without one counts here.
    if (x.to === a.id && !(role === "debt" && a.type === "credit_card" && x.txn)) out.push({ id: `tr:${x.id}`, date: x.date, at: x.at, sen: role === "debt" ? -x.amountSen : x.amountSen, kind: "transfer_in", ref: { transfer: x.id }, typed: true });
  }
  if (role === "liquid" || role === "invest") {
    for (const i of incomes) if (i.account === a.id && Number.isInteger(i.amountSen)) out.push({ id: `in:${i.id}`, date: i.date, at: i.at, sen: i.amountSen, kind: "income", ref: { income: i.id }, typed: true });
    // A bill marked paid from this account (a paid tick alone moves nothing: it needs `account`).
    for (const p of paid) if (p.account === a.id && !p.transfer && Number.isInteger(p.amountSen)) out.push({ id: `pd:${p.id}`, date: p.date, at: p.at, sen: -p.amountSen, kind: "bill", ref: { paid: p.id }, typed: true });
  }
  for (const j of adjustments) if (j.account === a.id && Number.isInteger(j.amountSen) && !j.undone) out.push({ id: `adj:${j.id}`, date: j.date, at: j.at, sen: j.amountSen, kind: "adjustment", ref: { adjustment: j.id }, typed: true });
  return out.sort((x, y) => x.date.localeCompare(y.date) || (x.at ?? 0) - (y.at ?? 0));
}

/** One account's balance now: { known, sen, asOf, snapshot, after (movements counted), unsure (same-day ones taken as
 *  already in the starting balance), basis: snapshot | statements | pointer | unknown }. */
export function accountBalance(a, data = {}) {
  const role = roleOf(a);
  if (role === "pointer") return { known: true, sen: 0, basis: "pointer", pointer: a.linkedTo ?? null, after: [], unsure: [] };
  if (a.type === "credit_card" && a.supplementaryOf) return { known: true, sen: 0, basis: "pointer", pointer: a.supplementaryOf, after: [], unsure: [] };
  if (hasSnap(a)) {
    const snap = a.balance, list = movements(a, data), after = [], unsure = [];
    for (const m of list) { const c = covers(snap, m); if (!c.covered) after.push(m); else if (c.unsure) unsure.push(m); }
    if (!Number.isInteger(snap.sen)) return { known: false, sen: null, basis: "unknown", snapshot: snap, after, unsure, asOf: null };
    const sen = after.reduce((s, m) => s + m.sen, snap.sen);
    return { known: true, sen, basis: "snapshot", snapshot: snap, after, unsure, asOf: after.at(-1)?.date > snap.date ? after.at(-1).date : snap.date };
  }
  if (a.type === "credit_card" && a.openingDate) return { known: true, sen: null, basis: "statements", after: [], unsure: [] }; // cardDebt() fills it in
  return { known: false, sen: null, basis: "unknown", after: [], unsure: [] };
}

// ---------- credit cards ----------
/** What a credit card owes now, split into what's left of the last statement (due by `due`) and new spending not yet on a
 *  statement. A card with a starting point (Accounts) counts from it; an older card from its statements (cycleView), as
 *  Cards always has. → { known, totalSen, stmtLeftSen, unbilledSen, due, nextStatement, nextDue, basis, estimate } */
export function cardDebt(a, { programs = [], cycles = {}, txns = [], transfers = [], adjustments = [], accounts = [], day }) {
  if (a.supplementaryOf) return { known: true, totalSen: 0, stmtLeftSen: 0, unbilledSen: 0, shares: a.supplementaryOf, basis: "pointer" };
  const supps = accounts.filter((x) => x.supplementaryOf === a.id).map((x) => x.id);
  const own = txns.filter((t) => !t.removed && !t.adjustment && (t.account === a.id || supps.includes(t.account)))
    .map((t) => (t.account === a.id ? t : { ...t, account: a.id }));
  // On closing day an imported bill is already final, even before midnight.
  const todayCycle = cycleOf(a, day);
  const closedToday = todayCycle.statement === day && Number.isInteger(cycles[todayCycle.id]?.balanceSen);
  const cyc = closedToday ? cycleOf(a, addDays(day, 1)) : todayCycle;
  const prev = cycleOf(a, prevStatement(a, cyc.statement));
  const dates = { due: prev.due, nextStatement: cyc.statement, nextDue: cyc.due };
  const unknown = { ...dates, known: false, totalSen: null, stmtLeftSen: null, unbilledSen: null, basis: "unknown" };
  // A statement supplies a closing balance. CSV rows supply movements only.
  const imported = Object.values(cycles).filter(c => c.account === a.id && c.statement <= prev.statement && Number.isInteger(c.balanceSen))
    .sort((x, y) => y.statement.localeCompare(x.statement))[0];
  const snap = hasSnap(a) && Number.isInteger(a.balance.sen) ? a.balance : null;
  // CSV saves stamp each matched or added row with the batch time, including older purchases.
  let lastImport = 0;
  for (const c of Object.values(cycles)) if (c.account === a.id && Number.isFinite(c.importedAt)) lastImport = Math.max(lastImport, c.importedAt);
  for (const t of own) {
    const batch = /^(?:csv|imp)-(\d{13})$/.exec(t.batch);
    if (batch) lastImport = Math.max(lastImport, Number(batch[1]));
  }
  dates.lastImport = lastImport;
  const posted = own.map(t => ({ ...t, date: cycleDate(a, t) })).filter(t => t.date <= day);
  // Recover the original transaction dates after statement calculations use posting dates.
  const originalCredits = ids => own.filter(t => t.type === "rebate_credit" && ids.has(t.id));
  if (imported || snap) {
    // A repayment transfer with a linked payment is counted once by movements().
    const data = { accounts, txns: posted, transfers, adjustments };
    const moves = movements(a, data).filter(m => m.date <= day);
    const useStatement = imported && (!snap || imported.statement >= snap.date);
    const start = useStatement ? imported.statement : snap.date;
    const after = moves.filter(m => useStatement ? m.date > start : !covers(snap, m).covered);
    const sum = rows => rows.reduce((n, m) => n + m.sen, 0);
    const totalSen = (useStatement ? imported.balanceSen : snap.sen) + sum(after);
    const actual = imported?.statement === prev.statement;
    const rolling = start <= prev.statement;
    // A later balance already includes earlier payments. Show them in the
    // statement breakdown without deducting them from the total a second time.
    const reconstruct = !rolling && !actual && snap.stmtLeftSen == null && !!imported;
    const since = actual || reconstruct ? moves.filter(m => m.date > prev.statement) : rolling ? after.filter(m => m.date > prev.statement) : after;
    const paidSen = -sum(since.filter(m => m.sen < 0 && ["payment", "transfer_in"].includes(m.kind))) || 0;
    const rebates = since.filter(m => m.sen < 0 && m.kind === "rebate_credit");
    const rebateSen = -sum(rebates) || 0;
    const creditIds = new Set(rebates.map(m => m.ref.txn));
    const credits = originalCredits(creditIds);
    const sen = actual ? imported.balanceSen : reconstruct ? imported.balanceSen + sum(moves.filter(m => m.date > imported.statement && m.date <= prev.statement))
      : rolling ? totalSen - sum(since) : snap.stmtLeftSen;
    const stmtLeftSen = Math.max(0, Math.min(totalSen, (sen ?? 0) - paidSen - rebateSen));
    const due = actual ? imported.due || prev.due : rolling ? prev.due : snap.stmtDue || prev.due;
    const last = sen == null ? null : { statement: prev.statement, sen, paidSen, rebateSen, credits, due, fromDate: !actual && !rolling && !reconstruct ? start : null };
    return { ...dates, due, known: true, totalSen, stmtLeftSen, unbilledSen: totalSen - stmtLeftSen,
      basis: useStatement ? "statements" : "snapshot", estimate: !actual && (rolling || reconstruct), last };
  }
  if (hasSnap(a) || !a.openingDate) return unknown;
  const v = cycleView(a, { programs, cycles, txns: posted, day });
  return { ...dates, known: true, totalSen: v.owedSen + v.balanceSen, stmtLeftSen: v.owedSen, unbilledSen: v.balanceSen,
    basis: "statements", estimate: !v.last.real, last: { ...v.last, credits: originalCredits(new Set(v.txns.map(t => t.id))) } };
}

/** Like for like for a balance check: Ledger's balance on `date`, from today's balance `todaySen` with the movements after
 *  that day taken back out (never before the account's starting point). null when today's balance isn't known.
 *  Check balances shows this figure and saves the same one. */
export function balanceOnDay(a, data, todaySen, date) {
  if (todaySen == null) return null;
  const from = a.balance?.date;
  return todaySen - movements(a, data).filter((m) => m.date > date && (!from || m.date > from)).reduce((s, m) => s + m.sen, 0);
}

// ---------- loans, PayLater, money owed ----------
/** A loan's state: owed now, instalments left (payments since the starting point counted), next due and final payment. */
export function loanState(a, data = {}, day) {
  const b = accountBalance(a, data), paidN = b.after.filter((m) => m.kind === "transfer_in").length;
  const left = Number.isInteger(a.remaining) ? Math.max(0, a.remaining - paidN) : null;
  let nextDue = a.nextDue || null;
  if (nextDue && paidN) { for (let i = 0; i < paidN; i++) nextDue = addMonth(nextDue); }
  return { known: b.known, owedSen: b.known ? Math.max(0, b.sen) : null, left, nextDue: left === 0 ? null : nextDue, instalmentSen: a.instalmentSen ?? null,
    finalDate: a.finalDate || null, finalSen: a.finalSen ?? a.instalmentSen ?? null, overdue: !!(nextDue && day && nextDue < day && left !== 0), basis: b.basis, after: b.after };
}
function addMonth(d) {
  const [y, m, dd] = d.split("-").map(Number), t = y * 12 + m; const ny = Math.floor(t / 12), nm = (t % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(dd, last)).padStart(2, "0")}`;
}

// ---------- duplicates ----------
const key = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** An account that looks like the one being added: same kind, owner and name (ignoring case and spaces), or the same
 *  last 4 digits on the same kind. Archived ones count too, so an old one can be brought back instead. */
export function sameAccount(accounts, f) {
  return accounts.find((a) => a.id !== f.id && a.type === f.type && ((key(a.name) === key(f.name) && (a.owner ?? "both") === (f.owner ?? "both")) || (f.last4 && a.last4 === f.last4))) ?? null;
}

// ---------- checking a new account's form ----------
/** { ok, error?, account } from the Add account form. f: { type, name, owner, sen (null = check later), date, … }. */
export function checkAccount(f, { accounts = [], day } = {}) {
  const k = KINDS[f.type];
  if (!k) return { ok: false, error: "Pick what kind of account it is." };
  const name = String(f.name || "").trim();
  if (!name) return { ok: false, error: "Give it a nickname, like Maybank or Wallet." };
  if (name.length > 40) return { ok: false, error: "Keep the name under 40 letters." };
  if (/\d{8,}/.test(name.replace(/\s/g, ""))) return { ok: false, error: "Leave the account or card number out of the name." };
  if (!["p1", "p2", "both"].includes(f.owner)) return { ok: false, error: "Pick who owns it." };
  if (f.type === "debit" && !accounts.some((a) => a.id === f.linkedTo && a.type === "bank" && a.active !== false)) return { ok: false, error: "Pick the bank account this debit card spends from. Add the bank account first if it isn't there." };
  if (f.supplementaryOf && !accounts.some((a) => a.id === f.supplementaryOf && a.type === "credit_card")) return { ok: false, error: "Pick the main card it shares a balance with." };
  if (f.last4 && !/^\d{4}$/.test(f.last4)) return { ok: false, error: "Last 4 digits: four numbers, or leave it empty." };
  const shares = f.type === "debit" || !!f.supplementaryOf;
  if (!shares && f.sen != null && (!Number.isInteger(f.sen) || f.sen < 0)) return { ok: false, error: k.role === "debt" ? "Type what's owed today, like 681.00, or tick I'll check later." : "Type the balance, like 2350.00 (0 is fine), or tick I'll check later." };
  if (!shares && (!f.date || (day && f.date > day))) return { ok: false, error: "Pick the day this balance is from, up to today." };
  if (f.reservedSen != null && (!Number.isInteger(f.reservedSen) || f.reservedSen < 0 || (f.sen != null && f.reservedSen > f.sen))) return { ok: false, error: "What's set aside can't be more than the balance." };
  if (f.type === "credit_card" && f.stmtLeftSen != null && (!Number.isInteger(f.stmtLeftSen) || f.stmtLeftSen < 0 || (f.sen != null && f.stmtLeftSen > f.sen))) return { ok: false, error: "What's left of the last statement is part of what's owed today, so it can't be more." };
  if (["loan", "bnpl", "debt"].includes(f.type)) {
    if (f.instalmentSen != null && (!Number.isInteger(f.instalmentSen) || f.instalmentSen <= 0)) return { ok: false, error: "Type the monthly instalment, like 300.00, or leave it empty." };
    if (f.remaining != null && (!Number.isInteger(f.remaining) || f.remaining < 0 || f.remaining > 600)) return { ok: false, error: "Instalments left: a whole number." };
  }
  const dup = sameAccount(accounts, { ...f, name });
  if (dup && !f.allowSame) return { ok: false, error: `${dup.name} is already in Ledger${dup.active === false ? " (archived)" : ""}.`, duplicate: dup };
  const now = f.at ?? 0, out = { type: f.type, name, owner: f.owner, active: true };
  if (!shares) {
    out.balance = { sen: f.sen ?? null, date: f.date, at: now, by: f.by ?? null };
    if (f.time) out.balance.time = f.time;
    if (f.reservedSen) out.balance.reservedSen = f.reservedSen;
    if (f.type === "credit_card") { if (f.stmtLeftSen != null) out.balance.stmtLeftSen = f.stmtLeftSen; if (f.stmtDue) out.balance.stmtDue = f.stmtDue; }
    if (f.type === "investment" && f.valuedOn) out.balance.valuedOn = f.valuedOn;
  }
  for (const k2 of ["linkedTo", "supplementaryOf", "use", "last4", "instalmentSen", "remaining", "nextDue", "finalDate", "finalSen", "wallet"]) if (f[k2] != null && f[k2] !== "") out[k2] = f[k2];
  if (f.prefunded) out.prefunded = true;
  return { ok: true, account: out };
}

// Reapply the original setup date when a corrected day moves the statement across a
// month boundary. For older records without that date, keep the opening month if possible.
export function cardOpeningDate(a, statementDay, day) {
  if (!a.openingDate) return lastStatement({ statementDay }, day);
  if (statementDay === a.statementDay) return a.openingDate;
  if (Number.isFinite(a.created)) {
    const created = iso(new Date(a.created));
    if (created <= day && a.openingDate === lastStatement(a, created)) return lastStatement({ statementDay }, created);
  }
  const date = cycleOf({ statementDay }, a.openingDate.slice(0, 8) + "01").statement;
  return date < day ? date : lastStatement({ statementDay }, day);
}

/** Correct the saved inputs, never the total that already includes purchases and payments. */
export function checkCardEdit(a, f, { accounts = [], day }) {
  const { statementDay, dueDay } = f;
  if (![statementDay, dueDay].every((d) => Number.isInteger(d) && d >= 1 && d <= 31))
    return { ok: false, error: "Enter whole numbers from 1 to 31 for both days." };
  const snapshot = hasSnap(a) && !a.supplementaryOf;
  const unchangedIdentity = f.name === a.name && f.owner === (a.owner ?? "both") && (f.last4 || "") === (a.last4 || "");
  const checked = checkAccount({ ...f, id: a.id, type: "credit_card", supplementaryOf: a.supplementaryOf, allowSame: unchangedIdentity,
    sen: snapshot ? f.sen : null, date: snapshot ? f.date : day }, { accounts, day });
  if (!checked.ok) return checked;
  const { name, owner } = checked.account;
  const patch = { name, owner, last4: f.last4 || "", statementDay, dueDay };
  if (a.supplementaryOf) return { ok: true, patch };
  if (!snapshot) {
    if (!Number.isSafeInteger(f.openingSen)) return { ok: false, error: "Enter the opening statement balance, like 340.50." };
    patch.openingSen = f.openingSen;
    patch.openingDate = cardOpeningDate(a, statementDay, day);
  } else {
    const old = a.balance, stmtLeftSen = f.stmtLeftSen ?? 0, stmtDue = f.stmtDue || null;
    const moved = f.date !== old.date;
    if (moved || f.sen !== old.sen || stmtLeftSen !== (old.stmtLeftSen ?? 0) || stmtDue !== (old.stmtDue ?? null)) {
      // A correction on the same day must keep the cutoff and all same-day decisions.
      patch.balance = { ...old, sen: f.sen, date: f.date, stmtLeftSen, stmtDue };
      if (moved) {
        delete patch.balance.included;
        delete patch.balance.applied;
        delete patch.balance.time;
      }
      patch.history = [...(a.history ?? []), old];
    }
    // Add account also seeds Cards from the first statement. A later balance check
    // has its own starting point and must never replace an earlier opening statement.
    if (a.openingDate && statementDay !== a.statementDay) patch.openingDate = cardOpeningDate(a, statementDay, day);
    if ((!a.history?.length || a.history[0].at === old.at) && a.openingSen === (old.stmtLeftSen ?? 0) && stmtLeftSen !== a.openingSen)
      patch.openingSen = stmtLeftSen;
  }
  return { ok: true, patch };
}

/** A new starting balance for an account (Check balances → "Set the balance to this"), keeping the old one in history. */
export function newStartingPoint(a, { sen, date, at, by, time = "" }) {
  const history = [...(a.history ?? []), ...(hasSnap(a) ? [{ sen: a.balance.sen, date: a.balance.date, at: a.balance.at, by: a.balance.by ?? null }] : [])];
  const balance = { ...(a.balance ?? {}), sen, date, at, by };
  delete balance.included; delete balance.applied;
  if (time) balance.time = time; else delete balance.time;
  return { balance, history };
}

// ---------- transfers ----------
export const TRANSFER_KINDS = {
  transfer: { name: "Between accounts", verb: "Move" },
  topup: { name: "Wallet top-up", verb: "Top up" },
  withdrawal: { name: "Cash withdrawal (ATM)", verb: "Withdraw" },
  card_payment: { name: "Card repayment", verb: "Pay" },
  loan_payment: { name: "Loan or PayLater payment", verb: "Pay" },
  invest: { name: "Into an investment", verb: "Invest" },
};
/** Which accounts each end may be, by kind. */
export function transferEnds(kind) {
  const liquid = (a) => isLiquid(a);
  return {
    transfer: [liquid, (a) => liquid(a) || a.type === "investment"],
    topup: [(a) => a.type === "bank" || a.type === "cash" || (a.type === "credit_card" && !a.supplementaryOf), (a) => a.type === "ewallet"],
    withdrawal: [(a) => a.type === "bank" || a.type === "ewallet", (a) => a.type === "cash"],
    card_payment: [liquid, (a) => a.type === "credit_card" && !a.supplementaryOf],
    loan_payment: [liquid, (a) => ["loan", "bnpl", "debt"].includes(a.type)],
    invest: [liquid, (a) => a.type === "investment"],
  }[kind] ?? [liquid, liquid];
}
/** { ok, error?, transfer } from the Transfer form. Both ends yours to change (canEdit), different, and live. */
export function checkTransfer(f, { accounts = [], day, canEdit = () => true } = {}) {
  if (!TRANSFER_KINDS[f.kind]) return { ok: false, error: "Pick what kind of move it is." };
  const from = accounts.find((a) => a.id === f.from), to = accounts.find((a) => a.id === f.to), [okFrom, okTo] = transferEnds(f.kind);
  if (!from || from.active === false || !okFrom(from)) return { ok: false, error: "Pick where the money comes from." };
  if (!to || to.active === false || !okTo(to)) return { ok: false, error: "Pick where it goes." };
  if (from.id === to.id) return { ok: false, error: "From and to are the same account." };
  if (!canEdit(from.owner) || !canEdit(to.owner)) return { ok: false, error: "One of these accounts belongs to the other person, so only they can record this." };
  if (!Number.isInteger(f.amountSen) || f.amountSen <= 0) return { ok: false, error: "Type the amount, like 500.00." };
  if (f.feeSen != null && (!Number.isInteger(f.feeSen) || f.feeSen < 0)) return { ok: false, error: "Type the fee like 1.00, or leave it empty." };
  if (!f.date || (day && f.date > day)) return { ok: false, error: "Pick a day up to today." };
  const t = { kind: f.kind, from: from.id, to: to.id, amountSen: f.amountSen, feeSen: f.feeSen || 0, date: f.date };
  if (f.txn) t.txn = f.txn;
  if (f.note) t.note = String(f.note).trim().slice(0, 120);
  return { ok: true, transfer: t };
}
/** The same transfer already recorded (a double tap, or the same move typed twice): same ends, amount and day. */
export const sameTransfer = (transfers, t) => transfers.find((x) => !x.undone && x.id !== t.id && x.from === t.from && x.to === t.to && x.amountSen === t.amountSen && x.date === t.date) ?? null;
/** What a transfer does, for its preview: each side before and after, and what it does to total cash and spending.
 *  balances: { [id]: sen | null }. A card or loan repayment lowers cash and debt together; nothing is spending but the fee. */
export function transferPreview(t, accounts, balances) {
  const from = accounts.find((a) => a.id === t.from), to = accounts.find((a) => a.id === t.to);
  const b = (id) => (balances[id] == null ? null : balances[id]), fee = t.feeSen || 0;
  const side = (a, delta) => ({ id: a?.id, name: a?.name, before: b(a?.id), after: b(a?.id) == null ? null : b(a.id) + delta, debt: isDebt(a) });
  const toDelta = isDebt(to) ? -t.amountSen : t.amountSen;
  const cashDelta = (isLiquid(from) ? -t.amountSen - fee : 0) + (isLiquid(to) ? t.amountSen : 0);
  return { from: side(from, isDebt(from) ? t.amountSen + fee : -t.amountSen - fee), to: side(to, toDelta), cashDelta, debtDelta: isDebt(to) ? -t.amountSen : 0, spendingSen: fee, incomeSen: 0 };
}
/** A statement's card payment line that is the card side of a transfer already recorded from a bank: same card and amount
 *  within `days`, the transfer not yet linked to another item. → the transfer, or null. */
export function transferForPayment(transfers, txn, days = 4) {
  if (txn.type !== "payment") return null;
  return transfers.filter((x) => !x.undone && x.kind === "card_payment" && x.to === txn.account && x.amountSen === Math.abs(txn.amountSen) && (!x.txn || x.txn === txn.id)
    && Math.abs(dayNum(x.date) - dayNum(txn.date)) <= days).sort((a, b) => Math.abs(dayNum(a.date) - dayNum(txn.date)) - Math.abs(dayNum(b.date) - dayNum(txn.date)))[0] ?? null;
}

// ---------- the household's position ----------
/** Everything Accounts shows at the top, for one scope. data: { accounts, txns, transfers, incomes, paid, adjustments,
 *  programs, cycles, holds (pending sen by account), reserved (earmarks by account, from savings goals), billsDueSen
 *  (this pay month's unpaid bills), payEve (the day before next payday), day, checks (latest check day by account) }.
 *  Unknown balances are counted, never added as 0, and every subtotal says which accounts it took. */
export function position(scope, data) {
  const { accounts = [], day, payEve = day, billsDueSen = 0, holds = {}, reserved = {}, checks = {}, staleDays = 35 } = data;
  const live = accounts.filter((a) => a.active !== false);
  const rows = live.filter((a) => inScope(a, scope)), sharedRows = scope === "household" ? [] : live.filter((a) => isShared(a));
  const out = { scope, liquidSen: 0, liquidKnown: 0, liquidUnknown: [], cardDebtSen: 0, cardDueSen: 0, cardStmtLeftSen: 0, otherDebtSen: 0, loanDueSen: 0,
    debtUnknown: [], reservedSen: 0, holdsSen: 0, investSen: 0, investUnknown: [], billsDueSen: scope === "household" ? billsDueSen : 0,
    rows: [], shared: [], checked: 0, stale: [], lastChecked: null, unsure: 0 };
  const describe = (a) => {
    const r = { a, role: roleOf(a), group: groupOf(a), shared: isShared(a), bal: accountBalance(a, data), checkedOn: checks[a.id] ?? null };
    if (a.type === "credit_card") r.card = cardDebt(a, data);
    if (["loan", "bnpl", "debt"].includes(a.type)) r.loan = loanState(a, data, day);
    r.known = r.card ? r.card.known : r.bal.known;
    r.sen = r.card ? r.card.totalSen : r.loan ? r.loan.owedSen : r.bal.sen;
    r.holdSen = holds[a.id] ?? 0;
    r.reservedSen = (a.balance?.reservedSen ?? 0) + (reserved[a.id] ?? 0);
    return r;
  };
  for (const a of rows) {
    const r = describe(a); out.rows.push(r);
    if (r.bal.unsure?.length) out.unsure += r.bal.unsure.length;
    if (r.role === "pointer") continue;
    if (r.checkedOn) { out.checked++; if (!out.lastChecked || r.checkedOn > out.lastChecked) out.lastChecked = r.checkedOn; }
    if (!r.checkedOn || dayNum(day) - dayNum(r.checkedOn) > staleDays) out.stale.push(a);
    if (r.role === "liquid") {
      if (!r.known) { out.liquidUnknown.push(a); continue; }
      out.liquidSen += r.sen; out.liquidKnown++;
      out.reservedSen += Math.min(r.reservedSen, Math.max(0, r.sen)); out.holdsSen += r.holdSen;
    } else if (r.role === "invest") { if (r.known) out.investSen += r.sen; else out.investUnknown.push(a); }
    else if (a.type === "credit_card") {
      if (!r.known) { out.debtUnknown.push(a); continue; }
      out.cardDebtSen += r.card.totalSen; out.cardStmtLeftSen += r.card.stmtLeftSen;
      // Due before payday: what's left of the last statement when it falls due by then, and the new spending too when
      // the next statement's due date is also before payday. Each sen once (the remainder is inside the total).
      if (r.card.due && r.card.due <= payEve) out.cardDueSen += r.card.stmtLeftSen;
      if (r.card.nextDue && r.card.nextDue <= payEve) out.cardDueSen += r.card.unbilledSen;
    } else {
      if (!r.known) { out.debtUnknown.push(a); continue; }
      out.otherDebtSen += r.sen;
      // An instalment that's also a bill in the plan is in billsDueSen already: never twice.
      if (!a.commitment && r.loan.nextDue && r.loan.nextDue <= payEve && r.loan.instalmentSen) out.loanDueSen += Math.min(r.loan.instalmentSen, r.sen);
    }
  }
  for (const a of sharedRows) out.shared.push(describe(a));
  out.totalDebtSen = out.cardDebtSen + out.otherDebtSen;
  out.dueSoonSen = out.cardDueSen + out.loanDueSen + out.billsDueSen;
  out.cashAfterSen = out.liquidSen - out.reservedSen - out.holdsSen - out.dueSoonSen;
  out.complete = !out.liquidUnknown.length && !out.debtUnknown.length;
  out.lines = [
    { id: "liquid", label: "Known in banks, cash and wallets", sen: out.liquidSen, known: out.liquidKnown, unknown: out.liquidUnknown.length },
    { id: "reserved", label: "Set aside (savings and reserved money)", sen: -out.reservedSen },
    ...(out.holdsSen ? [{ id: "holds", label: "Pending at the bank (holds not posted yet)", sen: -out.holdsSen }] : []),
    { id: "cards", label: "Card payments due before payday", sen: -out.cardDueSen, date: payEve, ofSen: out.cardDebtSen },
    ...(out.loanDueSen ? [{ id: "loans", label: "Loan instalments due before payday", sen: -out.loanDueSen, date: payEve }] : []),
    ...(out.billsDueSen ? [{ id: "bills", label: "Bills still to pay this month", sen: -out.billsDueSen }] : []),
  ];
  return out;
}
/** Each liquid account's balance (null = not known), for previews and balance checks. */
export function balancesById(data) {
  const out = {};
  for (const a of data.accounts ?? []) {
    if (a.type === "credit_card") { const c = cardDebt(a, data); out[a.id] = c.known ? c.totalSen : null; }
    else { const b = accountBalance(a, data); out[a.id] = b.known ? (b.basis === "pointer" ? null : b.sen) : null; }
  }
  return out;
}
/** The next payday's eve from a pay day: the last day of the current pay month. */
export function payEveOf(day, payDay = 1) {
  const d = Number(day.slice(8, 10)), [y, m] = day.split("-").map(Number);
  if (payDay <= 1) return `${y}-${String(m).padStart(2, "0")}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
  const nextPay = d >= payDay ? `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-${String(payDay).padStart(2, "0")}` : `${y}-${String(m).padStart(2, "0")}-${String(payDay).padStart(2, "0")}`;
  return addDays(nextPay, -1);
}
