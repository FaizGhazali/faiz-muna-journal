// Who is signed in on this phone, and so what they may change. Each person changes only their own things
// (weight entries, mood, activities and habits, meals and watch burns, their diary, their Ledger spending,
// their birthday); the other person's show read-only. Shared things (Stocky, foods and meal sets, the Ledger
// plan, cards and bills) both can change. app.js calls setSelf() after sign-in (the demo plays the first person).
import { esc } from "./util.js";
import { ico } from "./icons.js";

let self = null, nameOf = () => "";

export function setSelf(pid, name = () => "") { self = pid || null; nameOf = name; }
export const selfId = () => self;
// Nobody known yet (still starting up) = nothing is locked.
export const canEdit = (pid) => !self || pid === self;

// The field that says whose a doc is, per collection. firestore.rules enforces the same list: keep them in step.
// Docs keyed by person id (diaryStyle, nextMove, accounts, prefs) are theirs by id. Ledger items with no spentBy are anyone's.
export const OWNED = { recaps: "owner", recapPhotos: "owner", taxCases: "owner", taxSnapshots: "owner", taxEvidence: "owner", taxStore: "owner", ledgerIncome: "person", entries: "person", activities: "owner", habitDays: "owner", moves: "owner", meals: "person", burns: "person",
  diary: "person", diaryPhotos: "person", ledgerTxns: "spentBy", workouts: "person", healthDays: "person",
  ledgerTransfers: "by", ledgerAdjustments: "by", ledgerGoalMoves: "by" }; // recorded as yourself (Ledger-Complete)
const BY_ID = ["diaryStyle", "nextMove", "accounts", "prefs"];
// Calendar plans (calendarEvents) are shared-or-owner: owner "both" = either of you, "p1" / "p2" = only that person.
// A plain OWNED entry would refuse "both", so they're handled here; backup restore also checks the saved copy first
// (restoreEvent in logic/calendar.js). firestore.rules enforces the same.
// Ledger accounts (owner) and goals (scope) are the same, and one without the field is shared (older cards).
export const SHARED_OR_OWNER = { calendarEvents: "owner", ledgerAccounts: "owner", ledgerGoals: "scope" };
const MISSING_IS_SHARED = ["ledgerAccounts", "ledgerGoals"];
export function mayWrite(col, id, body) {
  if (col === "ledgerFavourites") return !!self && (id === "both" || id === self); // keyed by owner: both, or your own
  if (BY_ID.includes(col)) return canEdit(id);
  if (SHARED_OR_OWNER[col]) { const v = body?.[SHARED_OR_OWNER[col]] ?? (MISSING_IS_SHARED.includes(col) ? "both" : undefined); return !!self && (v === "both" || v === self); }
  const f = OWNED[col], v = f && body?.[f];
  return !f || (f === "spentBy" && !v) || canEdit(v);
}

// The line shown where the edit controls would be: "Muna's mood. Only Muna can change it."
export function viewOnly(pid, what) {
  const n = esc(nameOf(pid) || "They");
  return `<p class="viewonly" role="note">${ico("eye")} ${n}'s ${esc(what)}. Only ${n} can change ${what.endsWith("s") ? "them" : "it"}.</p>`;
}
