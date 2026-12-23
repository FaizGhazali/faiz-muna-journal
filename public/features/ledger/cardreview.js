import { esc } from "../../core/util.js";
import { cycleForTxn, cycleOf, prevStatement, reviewStatement, rm, shortDate, SYSTEM_CATEGORIES } from "../../logic/ledger.js";
import { rebateHistory } from "../../logic/ledgertabs.js";

const category = id => esc(SYSTEM_CATEGORIES.find(c => c.id === id)?.name || id || "Uncategorised");
const stamp = d => esc(shortDate(d) + " " + d.slice(0, 4));
const kinds = { payment: "Card payment", rebate_credit: "Cashback received", fee: "Fee", tax: "Tax", cash_advance: "Cash advance" };

function explanation(row) {
  switch (row.status) {
    case "eligible": return `✓ Eligible · ${row.bps / 100}%`;
    case "refund": return `Refund · reduces eligible spend at ${row.bps / 100}%`;
    case "unknown": return "Eligibility unknown · no rules";
    case "excluded": return "Excluded by rule · " + (row.exclusion.cat ? category(row.exclusion.cat) : esc(row.exclusion.pattern));
    case "tier": return "No reward at this tier";
    case "category": return "No reward for this category";
    default: return (kinds[row.t.type] || "Other") + " · no reward";
  }
}

function transaction(row, totals) {
  const { t } = row, name = t.merchant || t.raw || kinds[t.type] || "Transaction";
  const posted = t.posted && t.posted !== t.date ? " · Posted " + stamp(t.posted) : "";
  const description = t.raw && t.raw !== name ? `<small>${esc(t.raw)}</small>` : "";
  const counted = row.status === "eligible" || row.status === "refund";
  if (counted) totals.set(t.cat, (totals.get(t.cat) ?? 0) + t.amountSen);
  return `<li><label class="lm-reb"><input type="checkbox" data-lr-pick="${esc(t.id)}" value="${t.amountSen}"${counted ? ` data-lr-cat="${esc(t.cat)}"` : ""}>
    <span class="lpbn"><b>${esc(name)}</b>${description}
    <small>${stamp(t.date)}${posted}${t.postedGuess ? " · Posting estimated" : ""}</small>
    <small>${category(t.cat)}${t.type === "refund" && row.status !== "refund" ? " · Refund" : ""}</small>
    <small class="${row.status === "eligible" ? "ok" : ""}">${explanation(row)}</small></span>
    <b class="lpba">${rm(Math.abs(t.amountSen))}${t.amountSen < 0 ? " CR" : ""}</b></label></li>`;
}

export function selectedTotal(amounts) {
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  return `<span>${amounts.length} selected · Net total</span><strong>${rm(total)}</strong>`;
}

function calculation({ program, result, estimated }, history) {
  const received = history?.creditedSen;
  const comparison = received ? `<p>Credited ${rm(received)} · ${!result ? "bank credit" : received === result.totalSen ? "Matches calculation" : rm(Math.abs(received - result.totalSen)) + (received > result.totalSen ? " more than calculated" : " less than calculated")}</p>` : "";
  if (!result) return `<div class="lr-math">No cashback rules for this card and statement. Eligibility is unknown.${comparison}</div>`;
  const basis = program.qualifier === "statement_balance" ? (estimated ? "Projected balance after settling the previous statement net of credits" : "Statement balance") : "Retail spend";
  const groups = result.groups.map(g => {
    const cats = result.cats.filter(c => c.group === g.id);
    return `<div class="lr-group">${cats.map(c => `<div><span>${category(c.cat)} · ${rm(c.eligibleSen)} × ${c.bps / 100}%</span>
      <b>${rm(program.rounding === "floor_rm" ? Math.floor(c.eligibleSen * c.bps / 1e6) * 100 : c.rawSen)}</b></div>`).join("")}
      <div><strong>Cashback${g.capSen == null ? "" : " · cap " + rm(g.capSen)}</strong><strong>${rm(g.finalSen)}</strong></div></div>`;
  }).join("");
  return `<div class="lr-math"><strong>Calculated cashback · ${rm(result.totalSen)}</strong>
    ${Number.isFinite(result.qualifierSen) ? `<p>${basis} ${rm(result.qualifierSen)} · ${esc(result.tierLabel)} tier</p>` : ""}
    ${comparison}
    ${history?.expectedSen != null && history.expectedSen !== result.totalSen ? `<p>Saved calculation at statement close · ${rm(history.expectedSen)}</p>` : ""}
    ${groups ? `<details><summary>Check category totals and caps</summary>
      <p>Eligible spend after refunds. ${program.rounding === "floor_rm" ? "Cashback rounds down to whole RM per category before shared caps." : "Caps apply to each group."}</p>${groups}</details>` : ""}
    </div>`;
}

export function cardReviewHtml(card, data, selected) {
  const mine = data.txns.filter(t => t.account === card.id);
  const current = cycleOf(card, data.day).statement, previous = prevStatement(card, current);
  const dates = new Set(mine.map(t => cycleForTxn(card, t).statement));
  const history = rebateHistory(card, { ...data, txns: mine });
  for (const h of history) if (h.creditedSen || h.expectedSen != null) dates.add(h.statement);
  const initial = dates.has(previous) ? previous : dates.has(current) ? current : [...dates].sort().at(-1) || current;
  dates.add(current);
  const statements = [...dates].sort().reverse();
  const choice = selected === "all" || dates.has(selected) ? selected : initial;
  const options = statements.map(d => `<option value="${esc(d)}"${choice === d ? " selected" : ""}>${stamp(d)}${d === current ? " · Current" : ""}</option>`).join("");
  const totals = new Map();
  const sections = (choice === "all" ? statements : [choice]).map(d => {
    const review = reviewStatement(card, { ...data, txns: mine }, d);
    const { rows, cycle } = review;
    const count = rows.filter(r => r.status === "eligible").length;
    return `<section><h3>${stamp(cycle.start)} – ${stamp(d)}</h3>
      <p class="note">${rows.length} transaction${rows.length === 1 ? "" : "s"}${review.program ? " · " + count + " eligible purchase" + (count === 1 ? "" : "s") : ""}</p>
      ${rows.length ? calculation(review, history.find(h => h.id === cycle.id)) + `<ul>${rows.map(row => transaction(row, totals)).join("")}</ul>` : '<p class="note">No transactions recorded for this period.</p>'}
    </section>`;
  }).join("");
  const picks = totals.size ? `<div role="group" aria-label="Select eligible transactions by category">
    <h3>Select all eligible by category</h3>
    <p class="note">Choose one category to replace your selection. Refunds reduce the total.</p>
    <div class="lr-cats">${[...totals].sort(([a], [b]) => a.localeCompare(b)).map(([id, total]) =>
      `<button type="button" data-lr-select="${esc(id)}" aria-pressed="false"><span>${id === "fuel-petronas" ? "PETRONAS" : category(id)}</span><b>${rm(total)}</b></button>`).join("")}</div>
    </div>` : "";
  return `<label>Statement ending<select id="lrStatement">${options}<option value="all"${choice === "all" ? " selected" : ""}>All statements</option></select></label>
    <p class="note">Grouped by ${card.cycleBasis === "txn" ? "transaction" : "posting"} date. ✓ means eligible under Ledger’s rules before caps and rounding. The bank may classify purchases differently.</p>${picks}${sections}`;
}
