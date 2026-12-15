// Ledger: the CIMB Clicks "transaction history" CSV (decided 15 Dec 2026). It lists what has posted on a card
// so far, with no statement date, balance, card number or minimum payment, so it fills in and checks spending
// but never closes a statement: the monthly PDF still does that.
// Pure: no Firebase, no DOM. Reads CSV with core/csv.js. Tests: tests/cimbcsv.test.mjs.
import { csvRows } from "../core/csv.js";
import { toSen, norm, daysBetween } from "./ledger.js";
import { sheetDate, kindOf, LATE_DAYS } from "./ledgerimport.js";

const key = (c) => String(c ?? "").trim().toLowerCase().replace(/[^a-z]/g, "");

// CSV text -> { found, rows: [{ posted, date, raw, amountSen, type, card: null }], bad: [line numbers], from, to }
// Header: Posting Date, Transaction Date, Transaction Details, Debit(RM), Credit(RM). Details end in "MY||||", and
// a payment's carries the sender's name after the first "|" ("…-CLICKS|FROM <name>|…"): only the part before
// the first "|" is kept, so no name is ever saved. from = earliest swipe, to = latest posting date.
export function parseCimbCsv(text, rules = []) {
  const lines = csvRows(text);
  let col = null, start = -1;
  for (let i = 0; i < lines.length && !col; i++) {
    const cells = lines[i].map(key), at = (...n) => cells.findIndex((c) => n.includes(c));
    const c = { posted: at("postingdate", "posteddate"), date: at("transactiondate"), what: at("transactiondetails", "description"), debit: at("debitrm", "debit"), credit: at("creditrm", "credit") };
    if (c.posted >= 0 && c.date >= 0 && c.what >= 0 && (c.debit >= 0 || c.credit >= 0)) { col = c; start = i + 1; }
  }
  if (!col) return { found: false, rows: [], bad: [], from: null, to: null };
  const rows = [], bad = [];
  for (let i = start; i < lines.length; i++) {
    const cell = (k) => (col[k] >= 0 ? String(lines[i][col[k]] ?? "").trim() : "");
    if (lines[i].every((c) => !String(c).trim())) continue;
    const posted = sheetDate(cell("posted")), date = sheetDate(cell("date"));
    const raw = norm(cell("what").split("|")[0]);
    const debit = cell("debit") ? toSen(cell("debit")) : 0, credit = cell("credit") ? toSen(cell("credit")) : 0;
    const sen = Math.abs(debit || 0) || Math.abs(credit || 0), isCredit = !debit && !!credit;
    if (!posted || !date || !raw || Number.isNaN(debit) || Number.isNaN(credit) || !(sen > 0)) { bad.push(i + 1); continue; }
    rows.push({ posted, date, raw, amountSen: isCredit ? -sen : sen, type: kindOf(raw, isCredit, rules), card: null });
  }
  const from = rows.reduce((m, r) => (!m || r.date < m ? r.date : m), null);
  const to = rows.reduce((m, r) => (!m || r.posted > m ? r.posted : m), null);
  return { found: true, rows, bad, from, to };
}

// Which logged items to check the CSV against: this card, swiped within the CSV's days (a few days before
// the first one too, in case they posted late into it). Reconciled ones are included, so a line a PDF
// already confirmed matches instead of coming back as new; items swiped after the last posting day are
// left out (they simply haven't posted yet).
export const csvCandidates = (txns, accountId, { from, to }) =>
  txns.filter((t) => t.account === accountId && t.date <= to && daysBetween(t.date, from) <= LATE_DAYS);

// reconcile() results tidied for a CSV: only unreconciled items swiped inside the CSV's days can be "missing",
// and those near its last posting day are marked late (may still post).
export const csvMissing = (res, { from, to }) => res.filter((x) => x.kind !== "missing" || (!x.txn.reconciled && x.txn.date >= from))
  .map((x) => (x.kind === "missing" ? { ...x, late: daysBetween(x.txn.date, to) < LATE_DAYS } : x));
