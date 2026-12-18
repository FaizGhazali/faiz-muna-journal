import { $, esc } from "../../core/util.js";
import { scansOf } from "../../logic/body.js";
import { bodyDetail, chartSvg } from "../../logic/bodyGuide.js";

export function openBodyDetail(entries, pid, key) {
  const detail = bodyDetail(scansOf(entries, pid), key);
  if (!detail) return;
  const { label, guide, points, suffix } = detail;
  const svg = chartSvg(detail), d = $("growSheet");
  const history = points.length > 1
    ? `First reading · ${points[0].value}${suffix} on ${points[0].date}`
    : "A second reading will start the trend line.";
  d.innerHTML = `<div class="g-sheethead"><h2 id="growSheetTitle">${esc(label)}</h2><button type="button" class="mini" data-g="close" aria-label="Close">✕</button></div>
    <div class="g-sheetbody body-detail">${svg}
    <p class="note">${esc(history)}</p>
    <p><strong>What it is</strong>${esc(guide[0])}</p>
    <p><strong>Why it matters</strong>${esc(guide[1])}</p>
    <p class="body-action"><strong>What to try</strong>${esc(guide[2])}</p>
    <p class="note">Scale estimates can shift with hydration. Compare scans taken under similar conditions.</p>
    </div>`;
  d.showModal();
  d.scrollTop = 0;
}
