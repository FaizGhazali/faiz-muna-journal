// Ledger → Cards, one card at a time (cards-revamp handoff, 23 Dec 2026): which card is picked, what its hero says,
// the wallet's subtotal and where the tier markers sit. Pure: no DOM, no Firestore. Tests: tests/cardview.test.mjs.
// `debt` is cardDebt() from logic/accounts.js; `program` and `qualifierSen` come from cycleView() in logic/ledger.js.
import { tierLabel } from "./ledger.js";

/** What the hero says about one card's last statement. kind: shared (a supplementary card: its main card's balance),
 *  missing (no statement or balance known: never shown as zero), overdue, due, credit (in credit), paid (nothing left). */
export function heroState(debt, day) {
  if (!debt) return { kind: "missing" };
  if (debt.shares) return { kind: "shared", main: debt.shares };
  if (!debt.known || !debt.last) return { kind: "missing" };
  const estimate = !!(debt.estimate || debt.last.rebateSen);
  if (debt.stmtLeftSen > 0) return { kind: debt.due && debt.due < day ? "overdue" : "due", sen: debt.stmtLeftSen, due: debt.due, estimate };
  if (debt.totalSen < 0) return { kind: "credit", sen: -debt.totalSen, estimate };
  return { kind: "paid", sen: 0, statement: debt.last.statement, estimate };
}

/** The card to show. `wanted` (a link to one card) wins, then `keep` (the one already picked, so redraws never move it),
 *  then the earliest unpaid due date (overdue ones are earliest), then the first card. list: [{ id, debt }]. */
export function pickCard(list, day, { wanted = "", keep = "" } = {}) {
  const has = (id) => id && list.some((c) => c.id === id);
  if (has(wanted)) return wanted;
  if (has(keep)) return keep;
  const unpaid = list.map((c) => ({ id: c.id, s: heroState(c.debt, day) })).filter((c) => c.s.kind === "due" || c.s.kind === "overdue")
    .sort((a, b) => a.s.due.localeCompare(b.s.due));
  return unpaid[0]?.id ?? list[0]?.id ?? "";
}

/** The wallet's subtotal: what's left to pay on the statements Ledger knows, and which cards it leaves out (by name).
 *  A supplementary card shares its main card's balance, so it's never added (nor called missing). list: [{ id, name, debt }]. */
export function walletSummary(list, day) {
  const mains = list.filter((c) => !c.debt?.shares);
  const known = mains.filter((c) => c.debt?.known && c.debt.last), missing = mains.filter((c) => !(c.debt?.known && c.debt.last));
  const unpaid = known.filter((c) => c.debt.stmtLeftSen > 0);
  const firstDue = unpaid.map((c) => c.debt.due).filter(Boolean).sort()[0] ?? null;
  const balances = mains.filter((c) => c.debt?.known);
  return {
    leftSen: known.length ? unpaid.reduce((n, c) => n + c.debt.stmtLeftSen, 0) : null,
    statements: known.length,
    missing: missing.map((c) => c.name),
    totalSen: balances.length ? balances.reduce((n, c) => n + c.debt.totalSen, 0) : null,
    unbilledSen: balances.length ? balances.reduce((n, c) => n + c.debt.unbilledSen, 0) : null,
    estimate: known.some((c) => c.debt.estimate || c.debt.last.rebateSen),
    firstDue, overdue: unpaid.some((c) => c.debt.due && c.debt.due < day),
  };
}

/** Where the progress track's markers sit: one per paying tier from the program's own thresholds, the top one at the end
 *  (further out while the balance is past it). null when the program has no tiers to climb. */
export function tierMarks(program, qualifierSen) {
  if (!program || program.qualifier === "none" || program.tiers.length < 2) return null;
  const top = program.tiers.at(-1).minSen, max = Math.max(top, qualifierSen, 1);
  const at = (sen) => Math.max(0, Math.min(100, (sen / max) * 100));
  return {
    fill: at(qualifierSen),
    marks: program.tiers.slice(1).map((t) => ({ minSen: t.minSen, at: at(t.minSen), label: tierLabel(t), reached: qualifierSen >= t.minSen })),
  };
}
