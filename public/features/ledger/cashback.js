import { esc } from "../../core/util.js";
import { rm, shortDate } from "../../logic/ledger.js";

export function cashbackProgress({ program, rebate, next }) {
  if (program.qualifier === "none" || program.tiers.length === 1) return rebate.tierLabel + " rate";
  const basis = program.qualifier === "statement_balance" ? "statement balance" : "cycle spending";
  const gap = next ? rm(next.needSen) + " more in " + basis + " to reach " + next.label : "Top tier reached";
  return rebate.tierLabel + " tier · " + gap;
}

// Use the exact credits behind the displayed total. Expected rebates have no bank entries.
export function cashbackDetails(credits, label, row = false) {
  const cls = row ? "lm-reb" : "note";
  if (!credits?.length) return `<div class="${cls}">${label}</div>`;
  const date = t => t.posted || t.date;
  const items = [...credits].sort((a, b) => date(b).localeCompare(date(a))).map(t => {
    const stamp = day => esc(shortDate(day)) + " " + esc(day.slice(0, 4));
    const posted = t.posted && t.posted !== t.date ? " · Posted " + stamp(t.posted) : "";
    return `<li class="lm-reb"><span class="lpbn"><b>${esc(t.raw || t.merchant || "Cashback")}</b>
      <small>${stamp(t.date)}${posted}</small></span>
      <b class="lpba ok">${rm(Math.abs(t.amountSen))} CR</b></li>`;
  });
  return `<details class="lcashback"><summary class="${cls}">${label}</summary>
    <ul aria-label="Cashback transactions">${items.join("")}</ul></details>`;
}
