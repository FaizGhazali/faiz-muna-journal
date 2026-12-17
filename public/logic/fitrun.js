// A watch's FIT activity file (decoded by decodeFit() in logic/fit.js) → the numbers of one workout, in the same
// shape as a COROS picture's read (fromGemini() in logic/coros.js), plus everything a picture can't give.
// Pure: no DOM, no network. Tests: tests/fit.test.mjs (on a real COROS PACE 4 file, tests/fixtures/coros-run.fit).
//
// Read from the file, never guessed:
//   date, time (watch's local time), sport, km, secs (moving time), elapsed (only when pauses made it longer),
//   pace, effort (COROS's "Effort Pace" developer field), best (fastest 1 km anywhere in the run), hr, hrMax,
//   hrMin, kcal, cadence / cadenceMax (steps a minute), steps, stride (cm a step), power / powerMax (W),
//   ground (ground contact, ms), vo (vertical oscillation, cm), vratio (%), ascent / descent (m), temp (°C),
//   device, splits (each lap), zones (secs in HR zone 1..5), series (pace, heart rate and elevation every
//   SERIES_STEP seconds, for the charts) and route (the shape only: see routeShape()).
// Not in a FIT file: COROS's training load and HR recovery (the person can type them in).
import { decodeFit, FIT_EPOCH } from "./fit.js";
import { pad } from "../core/util.js";
import { ZONES } from "./coros.js";

const within = (n, lo, hi) => (Number.isFinite(n) && n >= lo && n <= hi ? n : undefined);
const round = (n, d = 0) => (n == null ? undefined : Math.round(n * 10 ** d) / 10 ** d);
const paceOfSpeed = (mps) => (mps > 0 ? within(Math.round(1000 / mps), 150, 1500) : undefined); // m/s → s/km

// Heart-rate zones when the file has none of its own (COROS doesn't write them): share of max heart rate
// where zones 2..5 start. The max is the person's (maxHr() in logic/fitness.js), passed in as `hrMax`.
export const ZONE_FROM = [0.6, 0.7, 0.8, 0.9];
export const SERIES_STEP = 30;   // seconds between points on the charts
export const ROUTE_MAX = 240;    // points kept for the route's shape
export const ROUTE_BOX = 1000;   // the shape is scaled into a box this big, the longer side
const GAP = 5;                   // a gap between records longer than this is a pause, not time spent
const STILL = 0.3;               // m/s: slower than this over a stretch is standing still

// FIT ids used here (Garmin FIT profile). Values are raw; the scale is applied where read.
const MSG = { session: 18, lap: 19, record: 20, activity: 34, deviceInfo: 23, fileId: 0, zones: 216 };
const SPORT = { 1: "run", 11: "walk", 17: "walk" }; // running, walking, hiking

const speedOf = (f, plain, enhanced) => (f[enhanced] ?? f[plain]) / 1000;
const altOf = (f) => { const a = f[78] ?? f[2]; return a == null ? undefined : a / 5 - 500; };

// bytes (ArrayBuffer / Uint8Array) or already decoded messages → the read. o.hrMax: the person's max heart rate.
export function fromFit(input, { hrMax } = {}) {
  const messages = Array.isArray(input) ? input : decodeFit(input).messages;
  const one = (n) => messages.find((m) => m.num === n);
  const all = (n) => messages.filter((m) => m.num === n);
  const s = one(MSG.session)?.f;
  if (!s) return {};
  const sDev = one(MSG.session).dev || {};
  const recs = all(MSG.record).map((m) => ({ ...m.f, dev: m.dev })).filter((r) => r[253] != null).sort((a, b) => a[253] - b[253]);

  // The watch's own local time: the activity message carries it next to UTC, which gives its offset.
  const act = one(MSG.activity)?.f;
  const offset = act?.[5] != null && act?.[253] != null ? act[5] - act[253] : null;
  const local = (t) => {
    if (offset == null) return new Date((t + FIT_EPOCH) * 1000); // read in this phone's time zone
    const d = new Date((t + FIT_EPOCH + offset) * 1000);
    return { getFullYear: () => d.getUTCFullYear(), getMonth: () => d.getUTCMonth(), getDate: () => d.getUTCDate(), getHours: () => d.getUTCHours(), getMinutes: () => d.getUTCMinutes() };
  };
  const start = s[2] ?? recs[0]?.[253];
  const out = {};
  if (start != null) {
    const d = local(start);
    out.date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    out.time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  out.sport = SPORT[s[5]];
  out.km = round(within(s[9] / 100000, 0.01, 1000), 2);
  out.secs = within(Math.round(s[8] / 1000), 1, 86400 * 2);
  const elapsed = within(Math.round(s[7] / 1000), 1, 86400 * 2);
  if (elapsed && out.secs && elapsed - out.secs >= 30) out.elapsed = elapsed;
  const avgSpeed = speedOf(s, 14, 124), maxSpeed = speedOf(s, 15, 125);
  out.pace = paceOfSpeed(avgSpeed) ?? (out.km > 0 && out.secs ? within(Math.round(out.secs / out.km), 150, 1500) : undefined);
  out.top = paceOfSpeed(maxSpeed);
  const effort = sDev["Effort Pace"];
  out.effort = typeof effort === "number" ? paceOfSpeed(effort) : undefined;
  out.hr = within(s[16], 30, 230);
  out.hrMax = within(s[17], 40, 240);
  out.hrMin = within(s[64], 30, 230);
  out.kcal = within(s[11], 1, 20000);
  // Running cadence is stored as strides (one per two steps) a minute, with a fraction.
  const steps = (whole, frac) => (whole == null ? undefined : (whole + (frac || 0) / 128) * 2);
  const running = out.sport !== "walk" || s[5] === 1;
  out.cadence = within(Math.round(steps(s[18], s[92]) ?? NaN), 20, 300);
  out.cadenceMax = within(Math.round(steps(s[19], s[93]) ?? NaN), 20, 400);
  out.steps = s[10] != null && running ? within(s[10] * 2, 1, 500000) : undefined;
  out.stride = round(within(s[134] / 100, 10, 300)); // mm × 10 → cm
  out.power = within(s[20], 1, 2000);
  out.powerMax = within(s[21], 1, 4000) ?? within(Math.max(0, ...recs.map((r) => r[7] || 0)), 1, 4000);
  out.ground = within(Math.round(s[91] / 10), 50, 1000);
  out.vo = round(within(s[89] / 100, 0.5, 30), 1); // mm × 10 → cm
  out.vratio = round(within(s[132] / 100, 1, 50), 1);
  out.ascent = within(s[22], 0, 20000);
  out.descent = within(s[23], 0, 20000);
  out.temp = within(s[57] > 127 ? s[57] - 256 : s[57], -40, 60);
  const dev = one(MSG.deviceInfo)?.f[27] || one(MSG.fileId)?.f[8];
  if (dev) out.device = String(dev).slice(0, 40);

  const splits = all(MSG.lap).map((m) => lapOf(m.f)).filter(Boolean);
  if (splits.length > 1) out.splits = splits;
  out.best = bestKm(recs);
  if (out.best && out.pace && out.best > out.pace) out.best = undefined; // can't be slower than the average
  out.zones = zonesOf(messages, recs, hrMax);
  if (out.zones) out.zoneMax = zoneMaxOf(messages, hrMax);
  out.series = seriesOf(recs, start);
  out.route = routeShape(recs);

  Object.keys(out).forEach((k) => out[k] === undefined && delete out[k]);
  return out;
}

function lapOf(f) {
  const km = round(within(f[9] / 100000, 0.005, 1000), 2), secs = within(Math.round(f[8] / 1000), 1, 86400 * 2);
  if (!km || !secs) return null;
  const run = f[25] === 1;
  const lap = {
    km, secs, pace: within(Math.round(secs / km), 150, 3000),
    hr: within(f[15], 30, 230), hrMax: within(f[16], 30, 240),
    cadence: f[17] != null ? within(Math.round(run ? f[17] * 2 : f[17]), 20, 300) : undefined,
    power: within(f[19], 1, 2000), up: within(f[21], 0, 20000), down: within(f[22], 0, 20000),
  };
  return Object.fromEntries(Object.entries(lap).filter(([, v]) => v != null));
}

// Fastest 1 km anywhere in the run (not only a lap), from the distance each second.
export function bestKm(recs, metres = 1000) {
  const pts = recs.filter((r) => r[5] != null).map((r) => [r[253], r[5] / 100]);
  if (!pts.length || pts[pts.length - 1][1] - pts[0][1] < metres) return undefined;
  let best = Infinity, j = 0;
  for (let i = 0; i < pts.length; i++) {
    while (j < pts.length && pts[j][1] - pts[i][1] < metres) j++;
    if (j >= pts.length) break;
    // time to cover exactly `metres` from i, interpolated inside the last second
    const [t0, d0] = pts[j - 1], [t1, d1] = pts[j], need = pts[i][1] + metres;
    const t = d1 > d0 ? t0 + (t1 - t0) * (need - d0) / (d1 - d0) : t1;
    best = Math.min(best, (t - pts[i][0]) * 1000 / metres);
  }
  return Number.isFinite(best) ? within(Math.round(best), 150, 1500) : undefined;
}

// The file's own time-in-zone message when it has one, else worked out from each second's heart rate.
function zonesOf(messages, recs, hrMax) {
  const tz = messages.find((m) => m.num === MSG.zones && m.f[0] === MSG.session && Array.isArray(m.f[2]))?.f[2];
  if (tz) {
    // [below zone 1, zone 1, zone 2, …] in ms: below 1 counts as 1, anything past 5 as 5 (as fromGemini() does)
    const z = Array(ZONES).fill(0);
    tz.forEach((ms, i) => { if (ms > 0) z[Math.min(Math.max(i, 1), ZONES) - 1] += Math.round(ms / 1000); });
    return z.some((v) => v > 0) ? z : undefined;
  }
  if (!(hrMax >= 100)) return undefined;
  const lines = ZONE_FROM.map((p) => p * hrMax), z = Array(ZONES).fill(0);
  for (let i = 0; i < recs.length - 1; i++) {
    const hr = recs[i][3], dt = recs[i + 1][253] - recs[i][253];
    if (!(hr > 0) || dt <= 0 || dt > GAP) continue;
    z[lines.filter((l) => hr >= l).length] += dt;
  }
  return z.some((v) => v > 0) ? z : undefined;
}
// The max heart rate the zones were worked out from (null when they're the watch's own).
function zoneMaxOf(messages, hrMax) {
  return messages.some((m) => m.num === MSG.zones && m.f[0] === MSG.session) ? undefined : Math.round(hrMax);
}

// Pace (s/km), heart rate and elevation (m), averaged over every SERIES_STEP seconds from the start; a stretch
// with no data (a pause) is null. { step, pace: [], hr: [], alt: [] }.
export function seriesOf(recs, start) {
  if (!recs.length) return undefined;
  const t0 = start ?? recs[0][253], n = Math.ceil((recs[recs.length - 1][253] - t0 + 1) / SERIES_STEP);
  if (n < 2) return undefined;
  const sums = Array.from({ length: n }, () => ({ v: 0, nv: 0, h: 0, nh: 0, a: 0, na: 0 }));
  for (const r of recs) {
    const b = sums[Math.floor((r[253] - t0) / SERIES_STEP)]; if (!b) continue;
    const v = r[73] ?? r[6]; if (v != null) { b.v += v / 1000; b.nv++; }
    if (r[3] > 0) { b.h += r[3]; b.nh++; }
    const a = altOf(r); if (a != null) { b.a += a; b.na++; }
  }
  // A slow walk is still on the line (slower than 25:00 a km is drawn at 25:00); only standing still is a gap.
  const pace = sums.map((b) => { const v = b.nv ? b.v / b.nv : 0; return v > STILL ? Math.max(150, Math.min(1500, Math.round(1000 / v))) : null; });
  const hr = sums.map((b) => (b.nh ? Math.round(b.h / b.nh) : null));
  const alt = sums.map((b) => (b.na ? round(b.a / b.na, 1) : null));
  const out = { step: SERIES_STEP };
  if (pace.some((v) => v != null)) out.pace = pace;
  if (hr.some((v) => v != null)) out.hr = hr;
  if (alt.some((v) => v != null)) out.alt = alt;
  return Object.keys(out).length > 1 ? out : undefined;
}

// The route's shape for a small drawing: GPS points flattened, scaled into a ROUTE_BOX box and thinned to
// ROUTE_MAX points. Only the shape is kept, never a coordinate, so it can't show where anyone lives.
// { w, h, pts: [x0, y0, x1, y1, …] } (whole numbers, y down).
export function routeShape(recs) {
  const SEMI = 180 / 2 ** 31;
  const ll = recs.filter((r) => r[0] != null && r[1] != null).map((r) => [r[1] * SEMI, r[0] * SEMI]);
  if (ll.length < 10) return undefined;
  const lat0 = ll.reduce((a, p) => a + p[1], 0) / ll.length, k = Math.cos((lat0 * Math.PI) / 180);
  const xy = ll.map(([lon, lat]) => [lon * k, -lat]);
  const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), span = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0);
  if (!(span > 0)) return undefined;
  const scaled = xy.map(([x, y]) => [((x - x0) / span) * ROUTE_BOX, ((y - y0) / span) * ROUTE_BOX]);
  let tol = 1, pts = simplify(scaled, tol);
  while (pts.length > ROUTE_MAX) pts = simplify(scaled, (tol *= 1.6));
  const flat = pts.flatMap(([x, y]) => [Math.round(x), Math.round(y)]);
  return { w: Math.round((Math.max(...xs) - x0) / span * ROUTE_BOX), h: Math.round((Math.max(...ys) - y0) / span * ROUTE_BOX), pts: flat };
}
// Douglas–Peucker: drop points closer than `tol` to the line through their neighbours.
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let far = -1, at = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / len;
      if (d > far) { far = d; at = i; }
    }
    if (far > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
