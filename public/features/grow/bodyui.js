// Health's "Body composition" card (#healthBody): the latest smart-scale reading on the weight entries
// (entries.body, logic/body.js) with the change since the scan before, the scale's own normal range as a word, and
// everything else folded. It describes; it never sets a target. Drawn by growui.js; nothing here writes.
import { BODY_FIELDS, MAIN_KEYS, MORE_KEYS, SEGMENT_PARTS, scansOf, latestOf, rangeWord, changeText } from "../../logic/body.js";
import { scaleName } from "../../logic/scales/index.js";
import { ico } from "../../core/icons.js";
import { esc, fmt } from "../../core/util.js";

const short = (d) => fmt(d, { day: "numeric", month: "short" });
const unitOf = (k) => { const u = BODY_FIELDS[k].unit; return !u || u === "level" ? "" : u.startsWith("/") || u === "%" ? u : ` ${u.replace(" (≈ L)", "")}`; };

function row(scans, k) {
  const l = latestOf(scans, k); if (!l) return "";
  const f = BODY_FIELDS[k], w = rangeWord(l.value, l.range);
  const ch = l.change != null && l.change !== 0 ? `${changeText(l.change, f.unit === "%" ? "%" : f.unit.replace(" (≈ L)", ""))} since ${short(l.previousDate)}` : l.previous != null ? `same as ${short(l.previousDate)}` : "";
  return `<li><span class="bl-l">${esc(f.label)}</span><span class="bl-v">${esc(`${l.value}${unitOf(k)}`)}${w ? ` <span class="c-status s-${w}">${esc(w === "normal" ? "normal range" : w === "under" ? "below range" : "above range")}</span>` : ""}</span>
    ${ch || l.range ? `<small class="bl-why">${esc([ch, l.range ? `scale's normal ${l.range[0] ?? "up to"}${l.range[0] != null ? "–" : " "}${l.range[1]}${unitOf(k)}` : ""].filter(Boolean).join(" · "))}</small>` : ""}</li>`;
}

/** The card for person `p` ({ id, name }); `mine` = they can add one. Empty string = nothing to show. */
export function bodyCardHtml(entries, p, { mine = false } = {}) {
  const scans = scansOf(entries, p.id), last = scans.at(-1);
  if (!last) return mine ? `<div class="hhead"><h2 class="g-h">Body composition</h2></div>
    <p class="note">Body fat, muscle, water and more from your smart scale. Export the report from the scale's app (Arboleaf's PDF works) and add it with your weigh-in.</p>
    <div class="actions"><button type="button" class="mini" data-g="scale">${ico("plus")} Add scale report</button></div>` : "";
  const b = last.body, more = MORE_KEYS.filter((k) => b[k] != null);
  const seg = b.seg ? `<details class="sc-seg"><summary>Arms, trunk and legs</summary><table class="sc-table"><thead><tr><th scope="col">Part</th><th scope="col">Muscle</th><th scope="col">Fat</th></tr></thead><tbody>
      ${Object.entries(SEGMENT_PARTS).map(([k, name]) => { const c = (o) => (o ? [o.kg != null && `${o.kg} kg`, o.pct != null && `${o.pct}%`].filter(Boolean).join(" · ") : "–"); return `<tr><th scope="row">${esc(name)}</th><td>${esc(c(b.seg.muscle?.[k]))}</td><td>${esc(c(b.seg.fat?.[k]))}</td></tr>`; }).join("")}
    </tbody></table><p class="note">The % is the scale's own: that part against its normal for you.</p></details>` : "";
  return `<div class="hhead"><h2 class="g-h">${mine ? "Your body composition" : `${esc(p.name)}'s body composition`}</h2>${mine ? `<button type="button" class="g-pill" data-g="scale">${ico("plus")} Scale report</button>` : ""}</div>
    <p class="note">From ${esc(scaleName(b.scale))} on ${esc(short(last.date))}${b.time ? ` at ${esc(b.time)}` : ""}${scans.length > 1 ? ` · ${scans.length} scans` : ""}${b.by === "phone" ? " · read on the phone" : ""}</p>
    <ul class="bl-lines">${MAIN_KEYS.map((k) => row(scans, k)).join("")}</ul>
    ${more.length ? `<details class="sc-more"><summary>${more.length} more measurements</summary><ul class="bl-lines">${more.map((k) => row(scans, k)).join("")}</ul></details>` : ""}
    ${seg}
    <p class="note bl-fine">A home scale estimates these from a small current through the body: water, food and time of day move them. Compare scans taken the same way, and the trend more than one reading.</p>`;
}
