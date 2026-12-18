import { $, esc } from "../../core/util.js";
import { showArt } from "./bodyart.js";
import { reviewBody, LEVELS } from "../../logic/bodyReview.js";
import { bodyAdvice } from "../../logic/bodyAdvice.js";
import { scansOf } from "../../logic/body.js";
import { bodyDetail, chartSvg } from "../../logic/bodyGuide.js";
import { showBodyAI } from "./bodyai.js";
import { selfId } from "../../core/owner.js";

export function openBodyDetail(entries, pid, key, minutes, context) {
  const scans = scansOf(entries, pid);
  const detail = bodyDetail(scans, key);
  if (!detail) return;
  const { label, guide } = detail;
  const latest = scans.findLast(s => s.date === detail.points.at(-1).date);
  const keys = key === "other" ? ["leanKg","skeletalKg","weight","fatKg"] : [key];
  if (key === "fatKg" && latest.body.fatKg == null) keys.push("weight","fatPct");
  if (key === "leanKg" && latest.body.leanKg == null) keys.push("weight","fatPct","fatKg");
  const flags = reviewBody({ ...latest, person:pid }, entries, {cm:context.cm})
    .filter(i => i.keys.some(k => keys.includes(k)));
  const { action, evidence, level, contextText } = bodyAdvice(scans, key, detail, minutes, context, flags);
  const svg = chartSvg(detail), d = $("growSheet");
  d.innerHTML = `<div class="g-sheethead"><h2 id="growSheetTitle">${esc(label)}</h2><button type="button" class="mini" data-g="close" aria-label="Close">✕</button></div>
    <div class="g-sheetbody body-detail">
    <div class="body-art note"></div>
    <p><strong>What it is</strong>${esc(guide[0])}</p>
    <p><strong>Why it matters</strong>${esc(guide[1])}</p>
    ${svg}
    <p class="note"><b class="body-flag flag-${level}">${level === 0 && detail.points.length === 1 && !latest.body.ranges?.[key] ? "First reading" : LEVELS[level]}</b> ${esc(evidence)}</p>
    ${flags.filter(i => i.level >= 2).map(i => `<p class="note">${esc(i.text)}</p>`).join("")}
    ${contextText ? `<p class="note">${esc(contextText)}</p>` : ""}
    <p class="body-action"><strong>What to try</strong>${esc(action)}</p>
    <section class="body-ai" aria-live="polite" hidden></section>
    <p class="note">Flags describe entry consistency and scale ranges. They cannot assess medical risk. Scale estimates can shift with hydration. Compare scans taken under similar conditions.</p>
    </div>`;
  d.showModal();
  d.scrollTop = 0;
  showArt(d.querySelector(".body-art"), key);
  if (pid === selfId() && context.ai) showBodyAI(d.querySelector(".body-ai"), { pid, key, detail, scan: latest, level, context, minutes, ...context.ai });
}
