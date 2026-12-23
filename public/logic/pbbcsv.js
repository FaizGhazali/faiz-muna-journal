// Ledger: Public Bank's credit card transaction CSV (PBe "Statement.csv", decided 23 Dec 2026). A header block
// (card number masked to its last four, From / To dates, balances, minimum due, payment due date) then rows with
// Posting Date, Transaction Date, Description, Debit Amount, Credit Amount. The From / To range is whatever the
// person picked, not a statement cycle, so like the CIMB Clicks CSV it fills in and checks spending but never
// closes a statement or saves a rebate.
// Pure: no Firebase, no DOM. Reads CSV with core/csv.js. Tests: tests/pbbcsv.test.mjs.
import { csvRows } from "../core/csv.js";
import { toSen, norm, daysBetween } from "./ledger.js";
import { kindOf } from "./ledgerimport.js";

const key = (c) => String(c ?? "").trim().toLowerCase().replace(/[^a-z]/g, "");
const pad = (n) => String(n).padStart(2, "0");

// "17-12-2026" (day first, as Public Bank writes it) or "17/12/2026" -> "2026-12-17"; anything else null.
export function pbbDate(s) {
  const m = String(s ?? "").trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) return null;
  return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
}

// An instalment or PayLater repayment keeps the original purchase's Transaction Date (months or years back) on
// every monthly charge, so a row swiped more than OLD_DAYS before it posted is dated on its posting day.
export const OLD_DAYS = 45;

// Public Bank puts an 8-character code in front of some descriptions ("ABCD1234SHOP.COM …"): it's dropped
// so the shop's name leads. A payment ends with the payer's name ("…THANK YOU <name>"): cut, so no name is saved.
export function pbbRaw(s) {
  let raw = norm(String(s ?? "").replace(/^[A-Z]{4}\d{4}(?=[A-Z0-9])/, "").replace(/\s+\$\s*$/, ""));
  raw = raw.replace(/\b(THANK YOU)\b.*$/, "$1");
  return raw;
}

// An unquoted "1,012.30" splits into "1" and "012.30": from the description on, up to the amount columns, put a
// lone 1–3 digit cell and a following three-digit group back together. Only while the row has more cells than
// the amount columns need, so a normal row is never touched.
function joinAmounts(cells, last) {
  const out = [...cells];
  for (let j = 0; j <= last && j < out.length - 1 && out.length > last + 1; j++) {
    if (/^\s*\d{1,3}\s*$/.test(out[j]) && /^\d{3}(\.\d{1,2})?\s*$/.test(out[j + 1])) { out.splice(j, 2, out[j].trim() + out[j + 1]); j--; }
  }
  return out;
}

// CSV text -> { found, last4, from, to, closingSen, dueDate, rows: [{ posted, date, raw, amountSen, type, card: null }], bad: [line numbers] }
// from / to: the header's range when it has one (so a logged item inside it that isn't listed can be "missing"),
// else the earliest row date and the latest posting day.
export function parsePbbCsv(text, rules = []) {
  const lines = csvRows(text);
  const head = {};
  let col = null, start = -1;
  for (let i = 0; i < lines.length && !col; i++) {
    const cells = lines[i].map(key), at = (...n) => cells.findIndex((c) => n.includes(c));
    const c = { posted: at("postingdate"), date: at("transactiondate"), what: at("description", "transactiondetails"), debit: at("debitamount", "debit"), credit: at("creditamount", "credit") };
    if (c.posted >= 0 && c.date >= 0 && c.what >= 0 && (c.debit >= 0 || c.credit >= 0)) { col = c; start = i + 1; continue; }
    // "Closing Balance: ,1,050.25" splits on the amount's comma too: the value is every cell after the label.
    if (cells[0]) head[cells[0]] = lines[i].slice(1).map((c) => String(c).trim()).filter(Boolean).join(",");
  }
  const none = { found: false, last4: null, from: null, to: null, closingSen: null, dueDate: null, rows: [], bad: [] };
  if (!col) return none;
  const rows = [], bad = [];
  for (let i = start; i < lines.length; i++) {
    lines[i] = joinAmounts(lines[i], Math.max(col.debit, col.credit));
    const cell = (k) => (col[k] >= 0 ? String(lines[i][col[k]] ?? "").trim() : "");
    if (lines[i].every((c) => !String(c).trim())) continue;
    const posted = pbbDate(cell("posted")), swiped = pbbDate(cell("date"));
    const raw = pbbRaw(cell("what"));
    const debit = cell("debit") ? toSen(cell("debit")) : 0, credit = cell("credit") ? toSen(cell("credit")) : 0;
    const sen = Math.abs(debit || 0) || Math.abs(credit || 0), isCredit = !debit && !!credit;
    if (!posted || !swiped || !raw || Number.isNaN(debit) || Number.isNaN(credit) || !(sen > 0)) { bad.push(i + 1); continue; }
    const date = daysBetween(swiped, posted) > OLD_DAYS ? posted : swiped;
    rows.push({ posted, date, raw, amountSen: isCredit ? -sen : sen, type: kindOf(raw, isCredit, rules), card: null });
  }
  const last4 = (head.cardno ?? "").replace(/\D/g, "").slice(-4);
  const hFrom = pbbDate(head.fromdate), hTo = pbbDate(head.todate);
  const minDate = rows.reduce((m, r) => (!m || r.date < m ? r.date : m), null);
  const maxPosted = rows.reduce((m, r) => (!m || r.posted > m ? r.posted : m), null);
  const closing = head.closingbalance ? toSen(head.closingbalance) : NaN;
  return {
    found: true, rows, bad,
    last4: last4.length === 4 ? last4 : null,
    from: hFrom && (!minDate || hFrom <= minDate) ? hFrom : minDate,
    to: hTo && (!maxPosted || hTo >= maxPosted) ? hTo : maxPosted,
    closingSen: Number.isNaN(closing) ? null : closing,
    dueDate: pbbDate(head.paymentduedate),
  };
}
