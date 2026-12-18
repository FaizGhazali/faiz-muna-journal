// Health's "Body composition" card (#healthBody): the latest smart-scale reading on the weight entries
// (entries.body, logic/body.js) with the change since the scan before, the scale's own normal range as a word, and
// everything else folded. It describes; it never sets a target. Drawn by growui.js; nothing here writes.
import { BODY_FIELDS, MAIN_KEYS, MORE_KEYS, SEGMENT_PARTS, scansOf, latestOf, rangeWord, changeText, sinceFirst } from "../../logic/body.js";
import { scaleName } from "../../logic/scales/index.js";
import { ico } from "../../core/icons.js";
import { esc, fmt } from "../../core/util.js";

const short = (d) => fmt(d, { day: "numeric", month: "short" });
const unitOf = (k) => { const u = BODY_FIELDS[k].unit; return !u || u === "level" ? "" : u.startsWith("/") || u === "%" ? u : ` ${u.replace(" (≈ L)", "")}`; };

function row(scans, k) {
  const l = latestOf(scans, k); if (!l) return "";
  const f = BODY_FIELDS[k], w = rangeWord(l.value, l.range);
  const ch = l.change != null && l.change !== 0 ? `${changeText(l.change, f.unit === "%" ? "%" : f.unit.replace(" (≈ L)", ""))} since ${short(l.previousDate)}` : l.previous != null ? `same as ${short(l.previousDate)}` : "";
  return `<li><button class="body-hit" type="button" data-body="${k}" aria-haspopup="dialog"><span class="bl-l">${esc(f.label)}</span><span class="bl-v">${esc(`${l.value}${unitOf(k)}`)}${w ? ` <span class="c-status s-${w}">${esc(w === "normal" ? "normal range" : w === "under" ? "below range" : "above range")}</span>` : ""}</span>
    ${ch || l.range ? `<small class="bl-why">${esc([ch, l.range ? `scale's normal ${l.range[0] ?? "up to"}${l.range[0] != null ? "–" : " "}${l.range[1]}${unitOf(k)}` : ""].filter(Boolean).join(" · "))}</small>` : ""}</button></li>`;
}

const kg = (v) => `${Math.round(v * 10) / 10} kg`;
const moreLess = (c, what) => (c == null ? "" : Math.abs(c) < 0.05 ? `${what}: no change` : `${kg(Math.abs(c))} ${c < 0 ? "less" : "more"} ${what}`);

// One stacked bar: the weight cut into fat, skeletal muscle and the rest of the fat-free mass, on a shared kg scale.
function barHtml(label, sp, max, muscle) {
  const w = (v) => `${((v / max) * 100).toFixed(2)}%`;
  const parts = muscle ? [["fat", sp.fat, "Fat"], ["mus", sp.muscle, "Skeletal muscle"], ["oth", sp.other, "Other fat-free"]] : [["fat", sp.fat, "Fat"], ["mus", sp.lean, "Fat-free"]];
  return `<div class="bs-bar"><div class="bs-cap"><b>${esc(label)}</b> ${esc(short(sp.date))} · ${esc(kg(sp.total))}</div>
    <div class="bs-track">${parts.map(([c, v, n]) => `<button type="button" aria-haspopup="dialog" data-body="${({fat:"fatKg",mus:muscle?"skeletalKg":"leanKg",oth:"other"})[c]}" aria-label="${esc(n + " " + kg(v))}" class="bs-${c}" style="width:${w(v)}">${v / max > 0.16 ? esc(kg(v)) : ""}</button>`).join("")}</div></div>`;
}
// A small line through every scan of one measurement (no axis: the numbers sit beside it).
function sparkHtml(series) {
  if (series.length < 2) return `<span class="bs-spark"></span>`;
  const W = 96, H = 28, vs = series.map((p) => p.value), lo = Math.min(...vs), hi = Math.max(...vs), t0 = Date.parse(series[0].date), t1 = Date.parse(series.at(-1).date);
  const pts = series.map((p) => [t1 > t0 ? ((Date.parse(p.date) - t0) / (t1 - t0)) * (W - 8) + 4 : W / 2, hi > lo ? H - 4 - ((p.value - lo) / (hi - lo)) * (H - 8) : H / 2]);
  return `<svg class="bs-spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ")}" />${pts.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${i === pts.length - 1 ? 3 : 2}"${i === pts.length - 1 ? ' class="on"' : ""} />`).join("")}</svg>`;
}
function sinceHtml(scans) {
  const r = sinceFirst(scans);
  if (!r || r.single) return "";
  const sp = r.split, max = sp ? Math.max(sp.from.total, sp.to.total) : 0;
  const head = sp ? [moreLess(sp.change.fat, "fat"), sp.muscle ? moreLess(sp.change.muscle, "skeletal muscle") : moreLess(sp.change.lean, "fat-free mass")].filter(Boolean).join(" · ") : "";
  const rows = r.rows.filter((x) => x.change != null).map((x) => {
    const u = unitOf(x.key);
    return `<li><button class="body-hit" type="button" data-body="${x.key}" aria-haspopup="dialog">${sparkHtml(x.series)}<span class="bs-l">${esc(x.label)}<small>${esc(`${x.from}${u} → ${x.to}${u}`)}</small></span><span class="bs-c">${esc(changeText(x.change, x.unit === "%" ? "%" : x.unit === "level" ? "" : x.unit))}</span></button></li>`;
  }).join("");
  return `<div class="bs-since"><h3 class="bs-h">Since your first scan</h3>
    <p class="note">${esc(`${r.days} day${r.days === 1 ? "" : "s"}, ${r.n} scans`)}${head ? `: <b>${esc(head)}</b>` : ""}</p>
    ${sp ? `${barHtml("First", sp.from, max, sp.muscle)}${barHtml("Now", sp.to, max, sp.muscle)}
    <ul class="bs-key"><li><i class="bs-fat"></i>Fat ${esc(changeText(sp.change.fat, "kg"))}</li>${sp.muscle ? `<li><i class="bs-mus"></i>Skeletal muscle ${esc(changeText(sp.change.muscle, "kg"))}</li><li><i class="bs-oth"></i>Other fat-free (water, organs, bone) ${esc(changeText(sp.change.other, "kg"))}</li>` : `<li><i class="bs-mus"></i>Fat-free ${esc(changeText(sp.change.lean, "kg"))}</li>`}</ul>
    ${sp.from.worked || sp.to.worked ? `<p class="note bl-fine">Fat mass worked out from weight × body fat % where the scale didn't print it.</p>` : ""}` : ""}
    ${rows ? `<ul class="bs-rows">${rows}</ul>` : ""}</div>`;
}

/** The card for person `p` ({ id, name }); `mine` = they can add one. Empty string = nothing to show. */
export function bodyCardHtml(entries, p, { mine = false } = {}) {
  const scans = scansOf(entries, p.id), last = scans.at(-1);
  if (!last) return mine ? `<div class="hhead"><h2 class="g-h">Body composition</h2></div>
    <p class="note">Body fat, muscle, water and more from your smart scale. Export the report from the scale's app (Arboleaf's PDF works) and add it with your weigh-in.</p>
    <div class="actions"><button type="button" class="mini" data-g="scale">${ico("plus")} Add scale report</button></div>` : "";
  const b = last.body, more = MORE_KEYS.filter((k) => b[k] != null);
  const seg = b.seg ? `<details class="sc-seg"><summary>Arms, trunk and legs</summary><table class="sc-table"><thead><tr><th scope="col">Part</th><th scope="col">Muscle</th><th scope="col">Fat</th></tr></thead><tbody>
      ${Object.entries(SEGMENT_PARTS).map(([k, name]) => { const c = (o) => (o ? [o.kg != null && `${o.kg} kg`, o.pct != null && `${o.pct}%`].filter(Boolean).join(" · ") : "–");
        const cell = kind => {
          const item = b.seg[kind]?.[k];
          return item ? `<button type="button" class="body-cell" data-body="${kind}-${k}" aria-haspopup="dialog" aria-label="${esc(name + " " + kind + " " + c(item))}">${esc(c(item))}</button>` : "–";
        };
        return `<tr><th scope="row">${esc(name)}</th><td>${cell("muscle")}</td><td>${cell("fat")}</td></tr>`; }).join("")}
    </tbody></table><p class="note">The % is the scale's own: that part against its normal for you.</p></details>` : "";
  return `<div class="hhead"><h2 class="g-h">${mine ? "Your body composition" : `${esc(p.name)}'s body composition`}</h2>${mine ? `<button type="button" class="g-pill" data-g="scale">${ico("plus")} Scale report</button>` : ""}</div>
    <p class="note">From ${esc(scaleName(b.scale))} on ${esc(short(last.date))}${b.time ? ` at ${esc(b.time)}` : ""}${scans.length > 1 ? ` · ${scans.length} scans` : ""}${b.by === "phone" ? " · read on the phone" : ""}</p>
    <p class="note">Tap a measurement for its chart and a practical next step.</p>
    ${sinceHtml(scans) || (scans.length === 1 ? `<p class="note">One scan so far. Add the next one (same time of day is best) to see what changed since.</p>` : "")}
    <ul class="bl-lines">${MAIN_KEYS.map((k) => row(scans, k)).join("")}</ul>
    ${more.length ? `<details class="sc-more"><summary>${more.length} more measurements</summary><ul class="bl-lines">${more.map((k) => row(scans, k)).join("")}</ul></details>` : ""}
    ${seg}
    <p class="note bl-fine">A home scale estimates these from a small current through the body: water, food and time of day move them. Compare scans taken the same way, and the trend more than one reading.</p>`;
}
