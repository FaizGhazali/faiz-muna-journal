// Setel: reading the "Custom statement" CSV the Setel app emails (inside a password-locked zip).
// Pure: no DOM, no Firestore. parseSetel() reads it; setelPlan() / setelTxn() turn it into Ledger spending.
// Tests: tests/setel.test.mjs (on a made-up statement, tests/fixtures/setel-statement.mjs).
//
// The file: a few lines about the statement ("Statement period:", "Total Spent (RM):", name, email),
// then a header row starting "When" and one row per transaction:
//   When                   "15 Dec 2026, 07:16 AM"
//   Transaction detail 1   "Fuel - PETRONAS <station>" | "Top-up" | "DuitNow - <name>" | ...
//   Transaction detail 2   Setel's reference for it (empty on a top-up)
//   Transaction detail 3/4 what was pumped ("PRIMAX 95 (RM1.99/L) * 2.122 L" or "23.557 x PETRONAS Primax 95 …"),
//                          and the BUDI95 quota left ("Eligible balance: 230.006 L"); see fuelOf()
//   Payment Method         line 1 how it was paid ("Setel CardTerus", "Credit card", "Credit / Debit card",
//                          "Setel Wallet"), then the card ("VISA ****1234" or "OTHERS"), top-up fee and total
//   Amount (RM)            negative = money out of Setel, positive = a top-up into the wallet
// Setel's own "Total Spent" isn't the sum of these rows (it counts things the export leaves out), so
// it's kept as said, never used as a check.
import { csvRows } from "../core/csv.js";
import { pad } from "../core/util.js";
import { toSen, norm, categorise, daysBetween, cycleForTxn } from "./ledger.js";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// "15 Dec 2026, 07:16 AM" -> { date: "2026-12-15", time: "07:16" }; "18 Jun 2026" -> { date } ; else null.
export function setelWhen(s) {
  const m = String(s ?? "").trim().match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})\s*([ap]m)?)?$/i);
  const mon = m ? MONTHS.indexOf(m[2].toLowerCase()) + 1 : 0;
  if (!mon || +m[1] < 1 || +m[1] > 31) return null;
  const out = { date: `${m[3]}-${pad(mon)}-${pad(+m[1])}` };
  if (m[4] != null) {
    let h = +m[4] % 12;
    if (!m[6]) h = +m[4];
    else if (m[6].toLowerCase() === "pm") h += 12;
    out.time = `${pad(h)}:${m[5]}`;
  }
  return out;
}

// The Payment Method cell -> { pay: card | wallet | unknown, via, last4, feeSen, paidSen }.
// pay "unknown" = a card Setel doesn't name ("Credit / Debit card" + "OTHERS"), so the person picks one.
export function setelPayment(cell) {
  const lines = String(cell ?? "").split(/\n/).map((l) => l.trim()).filter(Boolean);
  const via = lines[0] ?? "";
  const all = lines.join(" ");
  const last4 = all.match(/\*{2,}\s*(\d{4})\b/)?.[1] ?? null;
  const fee = all.match(/fee[^:]*:\s*RM\s*([\d,]+\.\d{2})/i)?.[1];
  const paid = all.match(/total amount paid:\s*RM\s*([\d,]+\.\d{2})/i)?.[1];
  const pay = /wallet/i.test(via) ? "wallet" : last4 ? "card" : "unknown";
  return { pay, via, last4, feeSen: fee ? toSen(fee) : 0, paidSen: paid ? toSen(paid) : null };
}

// "Fuel - PETRONAS Setia Alam" -> fuel; "Top-up" -> topup; "DuitNow - …" -> transfer; anything else -> other.
export function setelKind(detail) {
  const d = String(detail ?? "").trim();
  if (/^fuel\b/i.test(d)) return "fuel";
  if (/^top[\s-]?up\b/i.test(d)) return "topup";
  if (/^duitnow\b/i.test(d)) return "transfer";
  return "other";
}

// "Fuel - PETRONAS Setia Alam" -> "PETRONAS Setia Alam"; "Top-up" -> "Setel top-up"; "DuitNow - X" -> "DuitNow";
// anything else keeps its whole name ("Kedai Mesra - PETRONAS X"), since the part before " - " says what it was.
function shopOf(kind, detail) {
  if (kind === "topup") return "Setel top-up";
  if (kind === "transfer") return "DuitNow";
  const d = String(detail ?? "").trim();
  return kind === "fuel" ? d.replace(/^fuel\s*-\s*/i, "") : d;
}

// Detail 3 / 4 of a fuel row -> { litres?, perLSen?, quotaL? } (whatever is there). Two layouts:
//   "PRIMAX 95 (RM1.99/L) * 2.122 L (BUDI RON95 price)"  litres and the price a litre
//   "23.557 x PETRONAS Primax 95 with Pro-Drive …"       litres only
// "Eligible balance: 230.006 L" is the BUDI95 quota left after that fill.
export function fuelOf(d3, d4) {
  const a = String(d3 ?? ""), out = {};
  const m1 = a.match(/RM\s*([\d.]+)\s*\/\s*L\)?\s*[*x×]\s*([\d.]+)\s*L\b/i);
  const m2 = a.match(/^\s*([\d.]+)\s*[x×]\s/i);
  const litres = m1 ? +m1[2] : m2 ? +m2[1] : NaN;
  if (litres > 0) out.litres = litres;
  if (m1 && +m1[1] > 0) out.perLSen = Math.round(+m1[1] * 100);
  const q = String(d4 ?? "").match(/eligible balance:\s*([\d.]+)\s*L/i);
  if (q) out.quotaL = +q[1];
  return out;
}

// A shop buy at a station, "Kedai Mesra - PETRONAS Contoh" -> { shop: "Kedai Mesra", place: "PETRONAS Contoh" }.
function atStation(detail) {
  const m = String(detail ?? "").match(/^(.+?)\s+-\s+(PETRONAS\b.*)$/i);
  return m ? { shop: m[1].trim(), place: m[2].trim() } : null;
}

const key = (c) => String(c ?? "").trim().toLowerCase().replace(/\s+/g, " ");

// The whole CSV -> { period: { from, to } | null, totalSen: number | null, rows, skipped }.
// rows: [{ line, ref, date, time, kind, shop, detail, amountSen, feeSen, pay, via, last4, litres?, perLSen?, quotaL? }],
// file order (newest first). litres / perLSen / quotaL only on fuel rows that say them (fuelOf()).
//   amountSen  what was charged, always positive: a fuel row's price; a top-up's total paid (fee included)
//   ref        Setel's reference, or one made from the row for a top-up (same row -> same ref on every import)
// skipped: [{ line, why }] for rows that couldn't be read (line = 1-based line number in the file).
// Throws an Error when it isn't a Setel statement at all.
export function parseSetel(text) {
  const rows = csvRows(text);
  let period = null, totalSen = null, head = -1;
  for (let i = 0; i < rows.length && head < 0; i++) {
    const [a, b] = rows[i];
    if (/^statement period/i.test(key(a))) {
      const [from, to] = String(b ?? "").split(/\s+-\s+/).map((s) => setelWhen(s)?.date);
      if (from && to) period = { from, to };
    } else if (/^total spent/i.test(key(a))) {
      const sen = toSen(String(b ?? "").trim());
      totalSen = Number.isFinite(sen) ? sen : null;
    } else if (key(a) === "when") head = i;
  }
  if (head < 0) throw new Error("This doesn't look like a Setel statement (no \"When\" column).");
  const cols = rows[head].map(key);
  const col = (re) => cols.findIndex((c) => re.test(c));
  const at = {
    when: 0, detail: col(/^transaction detail 1$/), ref: col(/^transaction detail 2$/),
    d3: col(/^transaction detail 3$/), d4: col(/^transaction detail 4$/),
    pay: col(/^payment method$/), amount: col(/^amount/),
  };
  if (at.detail < 0 || at.pay < 0 || at.amount < 0) throw new Error("This Setel statement is missing a column the app needs.");

  // Line numbers: a row can span lines (a two-line Payment Method cell), so count them.
  let line = 1;
  const lineOf = rows.map((r) => { const n = line; line += r.join(",").split("\n").length; return n; });

  const out = [], skipped = [];
  for (let i = head + 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.every((c) => !String(c).trim())) continue;
    const when = setelWhen(r[at.when]);
    const sen = toSen(String(r[at.amount] ?? "").trim());
    if (!when || !when.time) { skipped.push({ line: lineOf[i], why: "date" }); continue; }
    if (!Number.isFinite(sen) || sen === 0) { skipped.push({ line: lineOf[i], why: "amount" }); continue; }
    const detail = String(r[at.detail] ?? "").trim();
    const kind = setelKind(detail);
    const p = setelPayment(r[at.pay]);
    const amountSen = kind === "topup" ? (p.paidSen ?? Math.abs(sen) + p.feeSen) : Math.abs(sen);
    const ref = String(r[at.ref] ?? "").trim() || `${kind}_${when.date}_${when.time.replace(":", "")}_${Math.abs(sen)}`;
    out.push({
      line: lineOf[i], ref, date: when.date, time: when.time, kind, shop: shopOf(kind, detail), detail,
      amountSen, feeSen: p.feeSen, pay: p.pay, via: p.via, last4: p.last4,
      ...(kind === "fuel" ? fuelOf(r[at.d3], r[at.d4]) : {}),
    });
  }
  return { period, totalSen, rows: out, skipped };
}

// ---------- into Ledger spending ----------
//
// Decided 15 Dec 2026: the import is only about card spending, so the card's cash rebate is right.
//   fuel (or a shop buy) paid by card  -> card spending
//   top-up by card                     -> card spending of the total paid, fee included (it's how the
//                                         card statement shows it, and it counts toward the rebate)
//   anything paid from the Setel Wallet -> ignored: the top-up that filled the wallet already counted it
//   DuitNow out of the wallet          -> ignored: not spending
// Decided 15 Dec 2026 (for Ledger → Fuel, features/ledger/fuel.js): a fuel row is saved with shop "PETRONAS"
// and the station in `place` ("PETRONAS Setia Alam"), plus `time`, `litres` and `quotaL` (the price a litre is
// the amount over the litres, so it isn't kept twice). A shop buy at a station keeps the shop's name and the
// station as its place. The bank's own words stay in `raw`, so merchant rules and statement matching don't change.

// Days either side of a row's date that an item already in Ledger with the same amount counts as the same one.
export const SETEL_DAYS = 3;

// "Maybe already logged" (decided 15 Dec 2026: a typed amount a little off, like 53.40 for 53.43, must not end up
// counted twice): an item typed by hand on the same card within NEAR_DAYS days whose amount is within NEAR_SEN or
// NEAR_SHARE of the row's, whichever is more, filed as fuel or Other (MAYBE_CATS: a RM5.04 toll is not a RM4.23
// fill-up). Only items that no statement or Setel import has confirmed (those carry the real amount, so a
// different amount there is a different purchase).
export const NEAR_DAYS = 2;
export const NEAR_SEN = 50;
export const MAYBE_CATS = ["fuel-petronas", "fuel-other", "other"];
export const NEAR_SHARE = 0.05;
export const nearAmount = (a, b) => a !== b && Math.abs(a - b) <= Math.max(NEAR_SEN, Math.round(Math.max(a, b) * NEAR_SHARE));

// The ledgerTxns doc id for a row, so importing the same statement again writes the same docs.
export const setelId = (row) => `setel_${String(row.ref).replace(/[^A-Za-z0-9_-]/g, "_")}`;

// Why a row is left out, in the words the review shows.
export const IGNORE_WHY = {
  wallet: "Paid from the Setel Wallet: the top-up already counted it",
  transfer: "Money out of the wallet, not spending",
};

// The Ledger card a row was paid with: the active card ending in the same 4 digits (only one, else ask).
export function setelCard(row, accounts) {
  if (row.pay !== "card" || !row.last4) return null;
  const same = accounts.filter((a) => a.active !== false && String(a.last4 ?? "") === row.last4);
  return same.length === 1 ? same[0] : null;
}

// What to do with each row. txns: Ledger items already saved (with id), all cards.
// -> [{ row, act: "add" | "have" | "maybe" | "ignore" | "pick", account?, txn?, why? }] in the rows' order.
//   add    new card spending on `account`
//   have   already in Ledger as `txn` (imported before, logged by hand or from the card statement)
//   maybe  perhaps already typed by hand as `txn` with a slightly different amount (see NEAR_DAYS); the person
//          picks: fix that item to Setel's amount, add it as a new item, or leave it
//   ignore left out, `why` says why (IGNORE_WHY key)
//   pick   card spending, but which card isn't known: `why` "card" (Setel doesn't name it) or "nocard"
//          (no Ledger card ends in row.last4); the person picks one
// "have" is decided first by the Setel reference, then by the same amount within SETEL_DAYS days (closest
// day first; on the row's card when it's known, else on any card), each Ledger item used once; what's left is
// checked for a "maybe" (closest amount, then closest day).
// An item already linked to another Setel row is that row's, never this one's.
const linkedElsewhere = (t, row) => (t.setel && t.setel !== row.ref) || (String(t.id).startsWith("setel_") && t.id !== setelId(row));

export function setelPlan(rows, { accounts = [], txns = [], days = SETEL_DAYS } = {}) {
  const used = new Set();
  const out = rows.map((row) => {
    if (row.kind === "transfer") return { row, act: "ignore", why: "transfer" };
    if (row.pay === "wallet") return { row, act: "ignore", why: "wallet" };
    const account = setelCard(row, accounts);
    const known = txns.find((t) => !used.has(t.id) && (t.id === setelId(row) || t.setel === row.ref));
    if (known) { used.add(known.id); return { row, act: "have", txn: known, account }; }
    return { row, account };
  });
  // Same amount within `days`, nearest first, so two equal fill-ups a few days apart each find their own.
  const pairs = [];
  out.forEach((x, i) => {
    if (x.act) return;
    for (const t of txns) {
      if (t.amountSen !== x.row.amountSen || (x.account && t.account !== x.account.id) || linkedElsewhere(t, x.row)) continue;
      const d = Math.abs(daysBetween(t.date, x.row.date));
      if (d <= days) pairs.push({ i, t, d });
    }
  });
  pairs.sort((a, b) => a.d - b.d || a.i - b.i);
  for (const { i, t } of pairs) {
    if (out[i].act || used.has(t.id)) continue;
    used.add(t.id);
    out[i] = { ...out[i], act: "have", txn: t };
  }
  const near = [];
  out.forEach((x, i) => {
    if (x.act) return;
    for (const t of txns) {
      if (used.has(t.id) || t.setel || t.reconciled || !(t.amountSen > 0) || (x.account && t.account !== x.account.id)) continue;
      if (t.cat && !MAYBE_CATS.includes(t.cat)) continue;
      const d = Math.abs(daysBetween(t.date, x.row.date));
      if (d <= NEAR_DAYS && nearAmount(t.amountSen, x.row.amountSen)) near.push({ i, t, d, off: Math.abs(t.amountSen - x.row.amountSen) });
    }
  });
  near.sort((a, b) => a.off - b.off || a.d - b.d || a.i - b.i);
  for (const { i, t } of near) {
    if (out[i].act || used.has(t.id)) continue;
    used.add(t.id);
    out[i] = { ...out[i], act: "maybe", txn: t };
  }
  return out.map((x) => {
    if (x.act) return x;
    if (x.account) return { ...x, act: "add" };
    return { ...x, act: "pick", why: x.row.pay === "card" ? "nocard" : "card" };
  });
}

// One row -> a ledgerTxns doc (save it under setelId(row)). account: the Ledger card it was paid with.
// o: { spentBy, rules (merchant rules, for a shop buy's category), at, batch }
export function setelTxn(row, account, { spentBy, rules = [], at, batch } = {}) {
  const topup = row.kind === "topup";
  const raw = norm(topup ? "SETEL TOP-UP" : row.detail);
  let cat = "fuel-petronas";
  if (row.kind === "other") { const c = categorise(raw, rules).cat; cat = c === "payment" ? "other" : c; }
  const t = {
    account: account.id, spentBy, date: row.date, posted: row.date, postedGuess: true,
    merchant: row.shop, raw, cat, amountSen: row.amountSen, type: "purchase",
    source: "setel_import", setel: row.ref, reconciled: false, at,
    ...setelFacts(row, { own: true }),
  };
  if (batch) t.batch = batch;
  if (topup && row.feeSen) t.notes = `Setel Wallet top-up RM${((row.amountSen - row.feeSen) / 100).toFixed(2)} + fee RM${(row.feeSen / 100).toFixed(2)}`;
  t.cycle = cycleForTxn(account, t).id;
  return t;
}

// What a row says about where, when and how much fuel, as fields for its Ledger item.
// own: the item came from a Setel import, so its shop name follows the row too ("PETRONAS" for fuel); an item
// typed by hand or from the card statement keeps the name it has. Only fields the row knows are returned.
export function setelFacts(row, { own = false } = {}) {
  const out = {};
  if (row.time) out.time = row.time;
  if (row.kind === "fuel") {
    if (own) out.merchant = "PETRONAS";
    out.place = row.shop;
    for (const k of ["litres", "quotaL"]) if (row[k] != null) out[k] = row[k];
  } else if (row.kind === "other") {
    const s = atStation(row.detail);
    if (s) { if (own) out.merchant = s.shop; out.place = s.place; }
  }
  return out;
}

// The facts an item already in Ledger is missing or has differently (for importing a statement again, which
// fills in place / time / litres on fuel imported before 15 Dec 2026). {} when there's nothing to change.
// Setel knows the exact day of the fill, so a matched item moves to it (a typed fill a day or two off, or one a
// bank line matched to the wrong day, becomes the same fill instead of looking like a second one).
export function factsToAdd(row, txn) {
  const want = setelFacts(row, { own: txn.source === "setel_import" });
  if (!txn.setel) want.setel = row.ref;
  if (row.date) want.date = row.date;
  return Object.fromEntries(Object.entries(want).filter(([k, v]) => txn[k] !== v));
}
