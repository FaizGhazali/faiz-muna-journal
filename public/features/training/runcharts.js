// A saved workout's run, second by second (from a .fit file: fromFit() in logic/fitrun.js): pace, heart rate and
// elevation as three small charts on one time line (one measure each, never two scales on one chart), with one
// crosshair across all three and a readout of the three values at that moment; and the route's shape.
// runChartsHtml(w) draws; initRunCharts() wires the crosshair once (delegated, so redraws keep working).
import { clock } from "../../logic/fitness.js";
import { esc } from "../../core/util.js";

// The plot is stretched to the card's width (preserveAspectRatio none, lines kept 2 px by non-scaling-stroke) at a
// fixed height, with the axis labels in HTML beside it, so the text stays readable on a phone and a computer alike.
const W = 600, H = 100, L = 0, R = 0, T = 6, B = 6; // the plot's box, in viewBox units
const paceText = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

// A low–high for the axis that ignores the odd spike (a stop at a crossing makes pace shoot up).
function range(vals, trim) {
  const v = vals.filter((x) => x != null).sort((a, b) => a - b);
  if (!v.length) return null;
  const at = (q) => v[Math.min(v.length - 1, Math.max(0, Math.round(q * (v.length - 1))))];
  let lo = trim ? at(0.03) : v[0], hi = trim ? at(0.97) : v[v.length - 1];
  if (hi - lo < 1) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.08;
  return [lo - pad, hi + pad];
}
const nice = (lo, hi, n = 3) => {
  const step = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(step)), s = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= step) || step;
  const out = []; for (let v = Math.ceil(lo / s) * s; v <= hi; v += s) out.push(Math.round(v * 100) / 100);
  return out;
};

// One chart. `flip`: smaller is better and goes up (pace).
function chart({ key, title, vals, color, fmt, flip, trim }) {
  const r = range(vals, trim); if (!r) return "";
  const [lo, hi] = r, n = vals.length;
  const x = (i) => L + (i / Math.max(1, n - 1)) * (W - L - R);
  const y = (v) => { const c = Math.min(hi, Math.max(lo, v)), f = (c - lo) / (hi - lo); return T + (flip ? f : 1 - f) * (H - T - B); };
  let d = "", pen = false;
  vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; });
  const ticks = nice(lo, hi);
  return `<figure class="rc-chart" data-key="${key}"><figcaption>${esc(title)}</figcaption><div class="rc-plot">
    <div class="rc-y" aria-hidden="true">${ticks.map((t) => `<span style="top:${((y(t) / H) * 100).toFixed(1)}%">${esc(fmt(t))}</span>`).join("")}</div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(title)} over the run">
      ${ticks.map((t) => `<line class="grid" x1="0" x2="${W}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/>`).join("")}
      <path d="${d}" fill="none" stroke="var(${color})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      <line class="rc-cross" x1="0" x2="0" y1="0" y2="${H}" hidden/>
    </svg></div></figure>`;
}

export function runChartsHtml(w) {
  const s = w.series;
  const charts = s ? [
    s.pace && { key: "pace", title: "Pace, per km (faster is higher)", vals: s.pace, color: "--s1", fmt: paceText, flip: true, trim: true },
    s.hr && { key: "hr", title: "Heart rate, bpm", vals: s.hr, color: "--s2", fmt: (v) => String(Math.round(v)) },
    s.alt && { key: "alt", title: "Elevation, m", vals: s.alt, color: "--s3", fmt: (v) => String(Math.round(v)) },
  ].filter(Boolean) : [];
  const route = routeHtml(w.route);
  if (!charts.length && !route) return "";
  const n = Math.max(...charts.map((c) => c.vals.length), 0), mins = Math.round(((n - 1) * (s?.step || 30)) / 60);
  const data = charts.length ? esc(JSON.stringify({ step: s.step, pace: s.pace || null, hr: s.hr || null, alt: s.alt || null })) : "";
  return `<div class="rc">
    ${charts.length ? `<div class="rc-charts" data-series="${data}" data-n="${n}">
      <p class="rc-read" aria-live="polite">Touch or point at a chart to see that moment.</p>
      ${charts.map(chart).join("")}
      <p class="rc-axis"><span>Start</span><span>${mins} min</span></p></div>` : ""}
    ${route}
  </div>`;
}

// The route's shape only (no map, no coordinates are kept): a start dot and an end ring.
function routeHtml(r) {
  if (!r?.pts?.length) return "";
  const p = 50, pts = [];
  for (let i = 0; i < r.pts.length; i += 2) pts.push(`${r.pts[i] + p},${r.pts[i + 1] + p}`);
  const [sx, sy] = pts[0].split(","), [ex, ey] = pts[pts.length - 1].split(",");
  return `<figure class="rc-route"><figcaption>Route</figcaption>
    <svg viewBox="0 0 ${r.w + 2 * p} ${r.h + 2 * p}" role="img" aria-label="The shape of the route">
      <polyline points="${pts.join(" ")}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      <circle cx="${ex}" cy="${ey}" r="34" fill="var(--surface)" stroke="var(--ink)" stroke-width="12"/>
      <circle cx="${sx}" cy="${sy}" r="30" fill="var(--s2)" stroke="var(--surface)" stroke-width="10"/>
    </svg><p class="note">Filled dot: start. Ring: finish. Only the shape is kept, never where it was.</p></figure>`;
}

// The crosshair: one position on the time line, shown on every chart, with the values read out above them.
let wired = false;
export function initRunCharts() {
  if (wired) return; wired = true;
  const move = (ev) => {
    const box = ev.target.closest?.(".rc-charts"); if (!box) return;
    const svg = ev.target.closest("svg"); if (!svg) return;
    const rect = svg.getBoundingClientRect(), vx = ((ev.clientX - rect.left) / rect.width) * W;
    const n = Number(box.dataset.n), i = Math.round(((vx - L) / (W - L - R)) * (n - 1));
    if (!(i >= 0 && i < n)) return;
    let d; try { d = JSON.parse(box.dataset.series); } catch (_) { return; }
    const cx = (L + (i / Math.max(1, n - 1)) * (W - L - R)).toFixed(1);
    box.querySelectorAll(".rc-cross").forEach((l) => { l.setAttribute("x1", cx); l.setAttribute("x2", cx); l.removeAttribute("hidden"); });
    const bits = [clock(i * d.step) || "0:00", d.pace?.[i] != null ? `${paceText(d.pace[i])} /km` : "", d.hr?.[i] != null ? `${d.hr[i]} bpm` : "", d.alt?.[i] != null ? `${Math.round(d.alt[i])} m` : ""].filter(Boolean);
    box.querySelector(".rc-read").textContent = bits.join(" · ");
  };
  document.addEventListener("pointermove", move);
  document.addEventListener("pointerdown", move);
}
