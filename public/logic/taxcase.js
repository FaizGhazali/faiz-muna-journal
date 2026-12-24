// Income Tax receipts (Ledger → Plan → Income Tax; the tax handoff of 24 Dec 2026). Pure rules, no DOM / Firestore.
//
// One case per purchase (or per statement that stands on its own): taxCases/{id} →
// { schemaVersion, owner, year (YA "YYYY"), merchant, date ("YYYY-MM-DD" | "" when only the year is known),
//   datePrecision: day | year, category (RELIEFS, or UNSURE: its papers wait in Pending Review), paidSen, refundSen, claimSen, need ("" | a proof still missing),
//   disposition: pending | linked | evidenceOnly | excluded, payment (ledgerTxns id) | null, paymentSen (its amount
//   when linked), reason (why evidence only / excluded), note, nextReviewAt ("" | date), reviewed, reviewedRev, rev,
//   docs: [OneDrive links, as docsui.js writes them], paper (true = the proof is a paper copy kept at home), group (a split part keeps the first case's id; the parts may
//   share one payment as long as their claims together stay within it), legacyRef ("ledgerIncome/<id>" | null), history: [{ at, by, what }],
//   created, updated, touched }
// The receipt, the tax claim and the spending stay separate: linking a payment never writes spending, and the only
// way a case adds spending is the explicit Create expense (features/ledger/taxcases.js), once, with a fixed id.
// Money is whole sen. Nothing is reviewed until the person says so, and any change to an amount, the category, the
// year, the payment or the proof needed clears that (a new rev); a note alone doesn't.
import { toSen } from "./ledger.js";
import { RELIEFS } from "./tax.js";
import { UNSURE } from "./lhdn/categories.js";

export const TAXCASE_VERSION = 1;
export const NEEDS = ["", "Receipt", "Medical letter", "Invoice", "Statement", "Certificate", "Other proof"];
export const DISPOSITIONS = ["pending", "linked", "evidenceOnly", "excluded"];
// Ledger category → the relief category a new case from that payment starts on (the person changes it).
export const CAT_RELIEF = { medical: "Medical expenses", insurance: "Life insurance / takaful", shopping: "Lifestyle", utilities: "Lifestyle" };
// Spending categories most often behind a relief (medical, insurance, books / sports / gadgets, internet): what
// Check old spending shows first. "Show all spending" lists the rest.
export const TAX_CATS = ["medical", "insurance", "shopping", "utilities"];
export const HISTORY_MAX = 40;
export const NOTE_MAX = 500;
export const NAME_MAX = 100;
export const MAX_SEN = 10_000_000_00; // RM10 million: anything bigger is a typing slip
export const MATCH_DAYS = 7; // a payment within this many days of the receipt date is a near match
export const MATCH_MAX = 5;

// The five-step guide shown on Resume and the Overview ("Forgot how this works?").
export const GUIDE = [
  "Check the person and year at the top. Resume lists everything unfinished, from every year.",
  "Open the oldest item. It says what's already saved and the one thing to do next.",
  "If the money is already in Ledger, choose Link payment. Only create spending if it's really missing.",
  "Check the receipt and enter only the part you want to claim. Leave a note if you need to stop.",
  "When nothing is left, compare your EA form and save a snapshot under Filing. File with LHDN yourself.",
];

const isDay = (s) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s || "");
const isYear = (s) => /^\d{4}$/.test(s || "");
const okSen = (n) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_SEN;

/** "12.50" → 1250; "" → null; anything else (negative, 3 decimals, words, too big) → NaN. */
export function readSen(v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const n = toSen(s);
  return okSen(n) ? n : NaN;
}
export const senText = (n) => (okSen(n) ? (n / 100).toFixed(2) : "");
export const netSen = (c) => Math.max(0, (c.paidSen ?? 0) - (c.refundSen ?? 0));

/** Checks what the form typed. otherYear = yes, claimed in another year than it was bought. values: { merchant, year, date, yearOnly, otherYear, paid, refund, claim, category, need, note }.
 *  → { body } (the fields to save) or { error, field }. */
export function readCase(values) {
  const merchant = String(values.merchant ?? "").trim().replace(/\s+/g, " ");
  if (!merchant) return { error: "Enter where you bought it or who issued it.", field: "merchant" };
  if (merchant.length > NAME_MAX) return { error: `Keep the name under ${NAME_MAX} characters.`, field: "merchant" };
  const year = String(values.year ?? "").trim();
  if (!isYear(year)) return { error: "Pick the year of assessment.", field: "year" };
  const yearOnly = !!values.yearOnly, date = yearOnly ? "" : String(values.date ?? "").trim();
  if (!yearOnly && !isDay(date)) return { error: "Enter the purchase date, or tick Only the year is known.", field: "date" };
  if (date && date.slice(0, 4) !== year && !values.otherYear) return { error: `The date is in ${date.slice(0, 4)}, not YA ${year}. Change one of them, or tick that it belongs to YA ${year}.`, field: "otherYear" };
  const paidSen = readSen(values.paid);
  if (paidSen == null || Number.isNaN(paidSen) || paidSen === 0) return { error: "Enter the amount paid, like 89.90.", field: "paid" };
  const refundSen = readSen(values.refund) ?? 0;
  if (Number.isNaN(refundSen)) return { error: "Enter the refund as an amount, like 20.00, or leave it empty.", field: "refund" };
  if (refundSen > paidSen) return { error: "The refund can't be more than what was paid.", field: "refund" };
  const claimed = readSen(values.claim);
  if (Number.isNaN(claimed)) return { error: "Enter the amount to claim, like 80.00.", field: "claim" };
  const claimSen = claimed ?? paidSen - refundSen;
  if (claimSen > paidSen - refundSen) return { error: `You can claim at most ${senText(paidSen - refundSen)}: what was paid, less any refund.`, field: "claim" };
  const category = String(values.category ?? "");
  if (!RELIEFS.includes(category) && category !== UNSURE) return { error: "Pick a relief category.", field: "category" };
  const need = String(values.need ?? "");
  if (!NEEDS.includes(need)) return { error: "Pick what's still needed.", field: "need" };
  const note = String(values.note ?? "").trim();
  if (note.length > NOTE_MAX) return { error: `Keep the note under ${NOTE_MAX} characters.`, field: "note" };
  return { body: { merchant, year, date, datePrecision: date ? "day" : "year", paidSen, refundSen, claimSen, category, need, note } };
}

// Fields whose change means the review has to be done again (a note or a reminder date doesn't).
export const MATERIAL = ["group", "merchant", "year", "date", "paidSen", "refundSen", "claimSen", "category", "need", "disposition", "payment", "paymentSen", "reason", "owner"];
export const isMaterial = (before, patch) => MATERIAL.some((k) => k in patch && JSON.stringify(patch[k] ?? null) !== JSON.stringify(before[k] ?? null));

/** What changed, in words, for the history and the toast: "RM280.00 → RM200.00 · Medical expenses → Lifestyle". */
export function changeText(before, after) {
  const money = (n) => `RM${senText(n || 0)}`;
  const parts = [];
  if ("merchant" in after && after.merchant !== before.merchant) parts.push(`${before.merchant || "–"} → ${after.merchant}`);
  if ("claimSen" in after && after.claimSen !== before.claimSen) parts.push(`claim ${money(before.claimSen)} → ${money(after.claimSen)}`);
  if ("paidSen" in after && after.paidSen !== before.paidSen) parts.push(`paid ${money(before.paidSen)} → ${money(after.paidSen)}`);
  if ("refundSen" in after && (after.refundSen || 0) !== (before.refundSen || 0)) parts.push(`refund ${money(before.refundSen)} → ${money(after.refundSen)}`);
  if ("category" in after && after.category !== before.category) parts.push(`${before.category || "–"} → ${after.category}`);
  if ("year" in after && after.year !== before.year) parts.push(`YA ${before.year} → YA ${after.year}`);
  if ("date" in after && after.date !== before.date) parts.push(`date ${before.date || "year only"} → ${after.date || "year only"}`);
  if ("need" in after && after.need !== before.need) parts.push(after.need ? `still needs ${after.need.toLowerCase()}` : "nothing more needed");
  if ("note" in after && after.note !== before.note) parts.push(after.note ? "note changed" : "note cleared");
  return parts.join(" · ");
}

/** The history with a new line first, at most HISTORY_MAX kept. */
export const withHistory = (history, what, at, by) => [{ at, by, what: String(what).slice(0, 200) }, ...(history ?? [])].slice(0, HISTORY_MAX);

// ---------- old relief rows (ledgerIncome, taxType relief) ----------

/** Old relief rows as read-only cases, once each: a row that already has a case (legacyRef) is left out. They carry
 *  no day ("year only"), no payment, and are never reviewed here until someone checks them (the old tick is kept as
 *  provenance: `legacyChecked`). */
export function legacyCases(records, cases) {
  const taken = new Set(cases.map((c) => c.legacyRef).filter(Boolean));
  return records.filter((r) => r.taxType === "relief" && isYear(r.year) && !taken.has(`ledgerIncome/${r.id}`)).map((r) => {
    const amount = okSen(r.amounts?.amount) ? r.amounts.amount : 0;
    return { id: `legacy:${r.id}`, legacy: true, legacyRef: `ledgerIncome/${r.id}`, owner: r.person, year: r.year, merchant: r.name || "Relief evidence",
      date: "", datePrecision: "year", category: RELIEFS.includes(r.category) ? r.category : UNSURE, paidSen: amount, refundSen: 0, claimSen: amount,
      need: "", disposition: "pending", payment: null, reason: "", note: "", nextReviewAt: "", reviewed: false, rev: 0, docs: r.docs ?? [],
      legacyChecked: !!r.checked, history: [], updated: r.updated ?? 0, touched: 0 };
  });
}
/** The body of the case that takes an old row's place on its first edit (id legacy_<row id>, so a retry writes it once). */
export function overlayOf(row, owner) {
  const { legacy: _l, legacyChecked, id: _id, ...rest } = row;
  return { ...rest, owner, legacyChecked: !!legacyChecked };
}
export const overlayId = (row) => `legacy_${row.legacyRef.split("/")[1]}`;

// ---------- status ----------

const DONE = { key: "reviewed", label: "Reviewed", severity: 9, open: false };

/** Every reason a case isn't finished, most urgent first, plus the one to show.
 *  ctx: { txns (the owner's loaded spending, by id: Map), known (spending loaded for the case's date), links (Map
 *  payment id → number of active cases linking it), today }. */
export function caseStatus(c, ctx = {}) {
  if (c.disposition === "excluded") return { key: "excluded", label: "Not for tax", severity: 10, open: false, reasons: [] };
  const reasons = [];
  const add = (key, label, severity, next) => reasons.push({ key, label, severity, next });
  if (c.disposition === "linked" && c.payment) {
    const t = ctx.txns?.get(c.payment);
    if (!t && ctx.known) add("paymentGone", "Payment no longer in Ledger", 1, "Link another payment");
    else if (t && Number.isInteger(c.paymentSen) && Math.abs(t.amountSen) !== c.paymentSen) add("paymentChanged", `Payment changed to RM${senText(Math.abs(t.amountSen))}`, 1, "Check the payment");
    const link = ctx.links?.get(c.payment);
    if (link && link.groups.size > 1) add("linkedTwice", "Same payment on another receipt", 1, "Check for a duplicate");
    else if (link && t && link.claim > Math.abs(t.amountSen)) add("overPayment", `Split claims add up to more than RM${senText(Math.abs(t.amountSen))}`, 1, "Lower one of the claims");
  }
  if (!c.docs?.length && !c.paper) add("noFile", c.need ? `No ${c.need.toLowerCase()} yet` : "No receipt attached", 2, `Attach the ${(c.need || "receipt").toLowerCase()}`);
  else if (c.need) add("needs", `Still needs ${c.need.toLowerCase()}`, 2, `Attach the ${c.need.toLowerCase()}`);
  if (c.disposition === "pending" || (!c.payment && c.disposition !== "evidenceOnly")) add("unmatched", "Payment not chosen", 3, "Choose the payment");
  if (c.category === UNSURE) add("noCategory", "Relief category not chosen", 4, "Pick the category");
  if (!Number.isInteger(c.claimSen)) add("noClaim", "Claim amount missing", 4, "Enter the amount to claim");
  else if (c.claimSen > netSen(c)) add("overClaim", `Claim is more than RM${senText(netSen(c))} paid`, 4, "Lower the claim");
  const reviewed = c.reviewed && c.reviewedRev === c.rev && !c.legacy;
  if (!reviewed) add("unreviewed", c.legacy ? "Old record: check it" : c.reviewed ? "Changed since review" : "Not reviewed yet", 5, "Check and confirm");
  if (!reasons.length) return { ...DONE, reasons };
  reasons.sort((a, b) => a.severity - b.severity);
  const top = reasons[0];
  const waiting = c.nextReviewAt && ctx.today && c.nextReviewAt > ctx.today;
  return { key: top.key, label: top.label, severity: top.severity, open: true, next: top.next, reasons, waiting: waiting ? c.nextReviewAt : "" };
}

/** Status context for one owner's cases. txns: their loaded spending; known(date) says whether that date is loaded. */
export function statusContext(cases, txns, known, today) {
  const byId = new Map(txns.map((t) => [t.id, t]));
  // Per payment: which receipts (a split keeps its first case's id as `group`) and how much they claim together.
  const links = new Map();
  for (const c of cases) {
    if (c.disposition !== "linked" || !c.payment) continue;
    const l = links.get(c.payment) ?? { groups: new Set(), claim: 0 };
    l.groups.add(c.group || c.id); l.claim += Number.isInteger(c.claimSen) ? c.claimSen : 0;
    links.set(c.payment, l);
  }
  return (c) => caseStatus(c, { txns: byId, links, today, known: typeof known === "function" ? known(c) : !!known });
}

/** The unfinished cases, most urgent first, then the oldest purchase (a year-only case counts as 1 Jan). Waiting
 *  (snoozed) ones go to the end, still listed. */
export function openCases(cases, statusOf) {
  const rows = cases.map((c) => ({ c, s: statusOf(c) })).filter((x) => x.s.open);
  const when = (c) => c.date || `${c.year}-01-01`;
  return rows.sort((a, b) => (!!a.s.waiting - !!b.s.waiting) || a.s.severity - b.s.severity || when(a.c).localeCompare(when(b.c)) || String(a.c.id).localeCompare(String(b.c.id)));
}
/** The case touched last that isn't finished (Pick up where you left off), or null. */
export const lastTouched = (cases, statusOf) => cases.filter((c) => statusOf(c).open && c.touched).sort((a, b) => b.touched - a.touched)[0] ?? null;

export const FILTERS = [
  ["all", "Everything"], ["noFile", "Missing file"], ["unmatched", "No payment"], ["conflict", "Payment problem"],
  ["unreviewed", "To check"], ["waiting", "Waiting"],
];
export function filterOpen(rows, filter, year = "") {
  return rows.filter(({ c, s }) => (!year || c.year === year) && (filter === "all"
    || (filter === "waiting" ? !!s.waiting
      : filter === "conflict" ? s.reasons.some((r) => r.severity === 1)
        : filter === "noFile" ? s.reasons.some((r) => r.key === "noFile" || r.key === "needs")
          : s.reasons.some((r) => r.key === filter))));
}

// ---------- matching a payment ----------

const words = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2);
const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

/** Payments that could be this case's, best first, each with why. Only purchases by the case's owner, never one
 *  another active case already links (that's a duplicate to resolve, not a match). */
export function matchCandidates(c, txns, cases, { n = MATCH_MAX, search = "" } = {}) {
  const mine = c.group || c.id;
  const taken = new Set(cases.filter((x) => x.id !== c.id && (x.group || x.id) !== mine && x.disposition === "linked" && x.payment).map((x) => x.payment));
  const want = words(c.merchant), q = search.trim().toLowerCase();
  const out = [];
  for (const t of txns) {
    if (t.type !== "purchase" || t.amountSen <= 0 || taken.has(t.id) || (t.spentBy && t.spentBy !== c.owner)) continue;
    const name = `${t.merchant ?? ""} ${t.raw ?? ""}`;
    if (q && !name.toLowerCase().includes(q) && senText(t.amountSen) !== q.replace(/^rm\s*/, "")) continue;
    const why = [];
    let score = 0;
    if (t.amountSen === c.paidSen) { score += 50; why.push("Same amount"); }
    else if (Math.abs(t.amountSen - c.paidSen) <= Math.max(100, c.paidSen * 0.02)) { score += 15; why.push("Amount close"); }
    if (c.date) {
      const d = Math.abs(days(t.date, c.date));
      if (d === 0) { score += 30; why.push("Same day"); }
      else if (d <= MATCH_DAYS) { score += 30 - d * 3; why.push(`${d} ${d === 1 ? "day" : "days"} apart`); }
    } else if (t.date.slice(0, 4) === c.year) { score += 5; why.push(`In ${c.year}`); }
    const hit = words(name).filter((w) => want.includes(w)).length;
    if (hit) { score += 20; why.push("Shop name matches"); }
    if (!q && score < 45) continue;
    out.push({ txn: t, score, why });
  }
  return out.sort((a, b) => b.score - a.score || b.txn.date.localeCompare(a.txn.date)).slice(0, q ? 20 : n);
}

// ---------- check old spending (backfill) ----------

/** Spending in a year with no tax case yet (or one marked not for tax), for one owner.
 *  → { items: [{ txn, excluded: case | null }], months: [{ month, spend, open, done }] }. */
export function backfill(txns, cases, { owner, year, all = false }) {
  const byPay = new Map(cases.filter((c) => c.payment).map((c) => [c.payment, c]));
  const items = [];
  const months = Array.from({ length: 12 }, (_, i) => ({ month: `${year}-${String(i + 1).padStart(2, "0")}`, spend: 0, open: 0, done: 0 }));
  for (const t of txns) {
    if (t.type !== "purchase" || t.amountSen <= 0 || t.date.slice(0, 4) !== year || (t.spentBy && t.spentBy !== owner)) continue;
    const m = months[Number(t.date.slice(5, 7)) - 1];
    const likely = TAX_CATS.includes(t.cat);
    if (likely) m.spend++;
    const c = byPay.get(t.id);
    if (c && c.disposition !== "excluded") { if (likely) m.done++; continue; }
    if (!all && !likely) continue;
    if (likely && !c) m.open++;
    items.push({ txn: t, excluded: c ?? null });
  }
  items.sort((a, b) => b.txn.date.localeCompare(a.txn.date));
  return { items, months };
}

// ---------- totals ----------

/** Sums for one owner and year. Reviewed = reviewed cases' claims only; proposed = every active case's claim;
 *  recorded = what was paid less refunds; excluded kept apart. Relief limits are never applied here (they aren't
 *  verified per YA yet), so nothing here is "tax saved". */
export function caseTotals(cases, statusOf) {
  const t = { count: 0, recorded: 0, proposed: 0, reviewed: 0, excluded: 0, open: 0, byCat: {} };
  for (const c of cases) {
    const s = statusOf(c);
    if (s.key === "excluded") { t.excluded += netSen(c); continue; }
    const cat = (t.byCat[c.category] ??= { count: 0, proposed: 0, reviewed: 0, open: 0 });
    t.count++; cat.count++;
    t.recorded += netSen(c);
    const claim = Number.isInteger(c.claimSen) ? Math.min(c.claimSen, netSen(c)) : 0;
    t.proposed += claim; cat.proposed += claim;
    if (s.key === "reviewed") { t.reviewed += claim; cat.reviewed += claim; } else { t.open++; cat.open++; }
  }
  return t;
}

// ---------- filing snapshots (taxSnapshots/{owner}_{year}_v{n}, never changed except to mark filed) ----------

export const snapshotId = (owner, year, version) => `${owner}_${year}_v${version}`;
// Keep the original proposal on the case for restoration, but never present it as claimable while excluded.
export const proposedSen = c => c.disposition === "excluded" ? 0 : c.claimSen;

export function snapshotOf(cases, statusOf, { owner, year, version, at, ea }) {
  const mine = cases.filter((c) => c.year === year);
  const totals = caseTotals(mine, statusOf);
  const rows = mine.map((c) => {
    const s = statusOf(c);
    return { id: c.id, merchant: c.merchant, date: c.date || "", category: c.category, paidSen: netSen(c), claimSen: Number.isInteger(c.claimSen) ? proposedSen(c) : 0,
      status: s.label, reviewed: s.key === "reviewed", excluded: s.key === "excluded", payment: c.payment || "", files: c.docs?.length ?? 0, rev: c.rev ?? 0 };
  }).sort((a, b) => (a.date || a.id).localeCompare(b.date || b.id));
  return { owner, year, version, at, complete: totals.open === 0 && !!ea, ea: !!ea,
    totals: { recorded: totals.recorded, proposed: totals.proposed, reviewed: totals.reviewed, excluded: totals.excluded, open: totals.open }, rows, filed: null };
}
/** What changed between a saved snapshot and the cases now: { added, removed, changed, difference (reviewed sen now − then) }. */
export function snapshotDiff(snap, cases, statusOf) {
  const now = snapshotOf(cases, statusOf, { owner: snap.owner, year: snap.year, version: 0, at: 0, ea: snap.ea });
  const was = new Map(snap.rows.map((r) => [r.id, r]));
  const is = new Map(now.rows.map((r) => [r.id, r]));
  const added = now.rows.filter((r) => !was.has(r.id) && !r.excluded);
  const removed = snap.rows.filter((r) => !r.excluded && (!is.has(r.id) || is.get(r.id).excluded));
  const changed = now.rows.filter((r) => was.has(r.id) && !r.excluded && !was.get(r.id).excluded
    && (r.claimSen !== was.get(r.id).claimSen || r.category !== was.get(r.id).category || r.reviewed !== was.get(r.id).reviewed))
    .map((r) => ({ ...r, before: was.get(r.id) }));
  return { added, removed, changed, difference: now.totals.reviewed - snap.totals.reviewed, now };
}
export const nextVersion = (snaps, owner, year) => 1 + Math.max(0, ...snaps.filter((s) => s.owner === owner && s.year === year).map((s) => s.version || 0));

/** Rows for the CSV export. */
export function caseRows(cases, statusOf) {
  const head = ["Merchant / issuer", "Purchase date", "Year of assessment", "Category", "Paid RM", "Refund RM", "Proposed RM", "Status", "Reviewed", "Ledger payment", "Files", "Still needed", "Source"];
  const rows = [...cases].sort((a, b) => (a.date || `${a.year}-01-01`).localeCompare(b.date || `${b.year}-01-01`)).map((c) => {
    const s = statusOf(c);
    return [c.merchant, c.date || "Year only", c.year, c.category, senText(c.paidSen), senText(c.refundSen || 0), senText(proposedSen(c)),
      s.label, s.key === "reviewed" ? "Yes" : "No", c.disposition === "evidenceOnly" ? "Evidence only" : c.payment || "", c.docs?.length ?? 0, c.need || "",
      c.legacy ? "Old relief record" : c.legacyRef ? "Old relief record, updated" : ""];
  });
  return [head, ...rows];
}

// ---------- splitting a mixed receipt ----------

/** Splits `part` sen of a case's claim into a new case in another category. → { keep, part } bodies or { error }.
 *  The new part shares the payment and proof references; both need checking again. */
export function splitCase(c, partSen, category) {
  if (!Number.isSafeInteger(partSen) || partSen <= 0) return { error: "Enter the part to move, like 40.00." };
  if (!Number.isInteger(c.claimSen) || partSen >= c.claimSen) return { error: `The part must be less than the claim of RM${senText(c.claimSen)}.` };
  if (!RELIEFS.includes(category)) return { error: "Pick the category for the part." };
  const group = c.group || c.id;
  return {
    keep: { group, claimSen: c.claimSen - partSen },
    part: { owner: c.owner, year: c.year, merchant: c.merchant, date: c.date, datePrecision: c.datePrecision, category, group,
      paidSen: c.paidSen, refundSen: c.refundSen || 0, claimSen: partSen, need: c.need || "", disposition: c.disposition, payment: c.payment ?? null,
      paymentSen: c.paymentSen ?? null, reason: c.reason || "", note: "", nextReviewAt: "", reviewed: false, reviewedRev: 0, rev: 1, docs: c.docs ?? [], legacyRef: null },
  };
}
