import { $, esc } from "../../core/util.js";
import { showArt } from "./bodyart.js";
import { bodyAdvice } from "../../logic/bodyAdvice.js";
import { scansOf } from "../../logic/body.js";
import { bodyDetail, chartSvg } from "../../logic/bodyGuide.js";

export function openBodyDetail(entries, pid, key, minutes) {
  const scans = scansOf(entries, pid);
  const detail = bodyDetail(scans, key);
  if (!detail) return;
  const { label, guide } = detail;
  const { action, evidence } = bodyAdvice(scans, key, detail, minutes);
  const svg = chartSvg(detail), d = $("growSheet");
  d.innerHTML = `<div class="g-sheethead"><h2 id="growSheetTitle">${esc(label)}</h2><button type="button" class="mini" data-g="close" aria-label="Close">✕</button></div>
    <div class="g-sheetbody body-detail">
    <div class="body-art note"></div>
    <p><strong>What it is</strong>${esc(guide[0])}</p>
    <p><strong>Why it matters</strong>${esc(guide[1])}</p>
    ${svg}
    <p class="note">${esc(evidence)}</p>
    <p class="body-action"><strong>What to try</strong>${esc(action)}</p>
    <p class="note">Scale estimates can shift with hydration. Compare scans taken under similar conditions.</p>
    </div>`;
  d.showModal();
  d.scrollTop = 0;
  showArt(d.querySelector(".body-art"), key);
}
