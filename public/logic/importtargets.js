// Pure routing for one Ledger import: which accounts a provider can import into, which file types, and the guards before reading and saving.
import { setelId, setelPlan } from "./setel.js";

const activeCard = a => a?.id && a.active !== false && ["credit_card", "debit"].includes(a.type);
const digits = a => /^\d{4}$/.test(a?.last4 ?? "") ? String(a.last4) : "";

// The issuer words each bank's import accepts (an empty issuer is allowed, as an unverified choice).
const ISSUER = { cimb: ["cimb"], pbb: ["pbb", "public bank", "publicbank", "pbe"] };

// A card can be a CIMB or Public Bank statement account AND a Setel payment card.
// Missing issuer is common. Require a deliberate choice for unlabelled cards.
export function importTypes(source, a, programs = []) {
  if (!activeCard(a)) return [];
  if (source === "setel") return digits(a) ? ["zip"] : [];
  if (!ISSUER[source] || a.type !== "credit_card") return [];
  const issuer = String(a.issuer ?? "").trim().toLowerCase();
  if (issuer && !ISSUER[source].includes(issuer)) return [];
  if (source === "cimb") return a.supplementaryOf ? ["csv", "sheet"] : ["pdf", "csv", "paste", "sheet"];
  // A card on CIMB's rebate preset is a CIMB card, never Public Bank's.
  return cimbPreset(a, programs) ? [] : ["csv"];
}
const cimbPreset = (a, programs) => programs.some(p => p.id === a.program && p.account === a.id && p.preset === "cimb-petronas");

// Keep unknown issuers reachable without treating a nickname as proof of the bank.
export function importAccounts(source, accounts, programs = [], hint = "") {
  return accounts.filter(a => importTypes(source, a, programs).length).map(account => {
    const unverified = source !== "setel" && !String(account.issuer ?? "").trim() && !(source === "cimb" && cimbPreset(account, programs));
    return { account, unverified };
  }).sort((x, y) => Number(x.unverified) - Number(y.unverified)
    || Number(y.account.id === hint) - Number(x.account.id === hint));
}

// Use for the picker, before reading, and again before saving. A hint never selects.
export function importTarget({ source, account, reader }, accounts, programs = []) {
  const a = accounts.find(x => x.id === account);
  return importTypes(source, a, programs).includes(reader) ? a : null;
}

// Reject conflicting PDF/paste evidence before reconciliation. Never split a closing balance.
export function statementProblem(a, parsed) {
  const endings = new Set([parsed.last4, ...parsed.rows.map(r => r.card)].filter(Boolean).map(String));
  if (endings.size > 1) return "mixed";
  if (endings.size && digits(a) && !endings.has(digits(a))) return "mismatch";
  return null;
}

// Keep the full account list for ambiguity checks, and all transactions for reference conflicts.
// Only a charge positively identified with this payment card reaches matching or Fuel upgrades.
export function setelForCard(rows, accountId, accounts, txns) {
  const card = importTarget({ source: "setel", account: accountId, reader: "zip" }, accounts);
  if (!card) throw new Error("Choose a payment card with its last four digits.");
  const shared = accounts.some(a => activeCard(a) && a.id !== accountId && digits(a) === digits(card));
  const seen = new Set();
  const kept = rows.filter(r => {
    if (r.kind === "transfer" || r.pay !== "card" || r.last4 !== digits(card)) return false;
    const id = setelId(r);
    if (seen.has(id)) return false;
    seen.add(id);
    const prior = txns.filter(t => t.id === id || t.setel === r.ref);
    if (prior.some(t => t.account !== accountId || (t.setel && t.setel !== r.ref))) return false;
    return !shared || prior.some(t => t.setel === r.ref);
  });
  const plan = setelPlan(kept, { accounts: [card], txns: txns.filter(t => t.account === accountId) });
  return { plan, leftOut: rows.length - kept.length };
}

// Before saving: does a reviewed row still mean the same? x = its entry in the plan the person saw,
// fresh = setelForCard()'s plan made again from what's in Ledger now. A row to add must still be new (or the
// same "maybe" about the same item); anything else was saved or changed meanwhile.
export function setelChanged(x, fresh) {
  const y = fresh.find(f => f.row.ref === x.row.ref);
  return !y || y.act !== x.act || y.txn?.id !== x.txn?.id;
}
