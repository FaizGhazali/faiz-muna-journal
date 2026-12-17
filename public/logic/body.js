// Body composition from a smart scale (built 17 Dec 2026, first scale: Arboleaf). Pure: no DOM, Firestore or clock.
// Tests: tests/body.test.mjs.
//
// One shape for every scale. Whatever reads a report (Gemini on the family's reader, or a scale's own text adapter in
// logic/scales/ reading the words on this phone) hands over the same "read":
//   { scale?, date?, time?, profile?: { age?, sex?, cm? },
//     values: [{ field, value, low?, high? }],          field = a key of BODY_FIELDS, low / high = the printed normal range
//     segments: [{ part, kind, kg?, pct? }] }           part = SEGMENT_PARTS, kind = muscle | fat, pct = % of the scale's normal
// and fromScaleRead() turns it into what is saved on the day's weight entry: entries/{person}_{date}.body =
//   { scale, time?, by: gemini | phone | typed, <field>: number…, ranges?: { <field>: [low, high] },
//     seg?: { muscle?: { la|ra|tr|ll|rl: { kg?, pct? } }, fat?: {…} }, at }
// The weight itself stays entry.weight (one record of weight); the scale's numbers are never copied anywhere else, and
// nothing here is worked out and saved: trends and estimates are drawn from these when shown.
// A new scale = a new adapter in logic/scales/ (or nothing at all when Gemini reads it); a new measurement = a row here.

// `min` / `max` = what a real person's reading can be (a misread outside it is dropped), `dp` = decimals kept.
// `main` = shown first in the entry form and the Health card; the rest fold under "More measurements".
export const BODY_FIELDS = {
  weight: { label: "Weight", unit: "kg", min: 30, max: 250, dp: 2 },
  bmi: { label: "BMI", unit: "", min: 10, max: 70, dp: 1 },
  fatPct: { label: "Body fat", unit: "%", min: 2, max: 75, dp: 1, main: true, lower: true },
  fatKg: { label: "Body fat mass", unit: "kg", min: 0.5, max: 180, dp: 2, main: true, lower: true },
  skeletalKg: { label: "Skeletal muscle", unit: "kg", min: 5, max: 90, dp: 2, main: true },
  leanKg: { label: "Fat-free mass", unit: "kg", min: 15, max: 160, dp: 2, main: true },
  visceral: { label: "Visceral fat", unit: "level", min: 1, max: 60, dp: 1, main: true, lower: true },
  waterPct: { label: "Body water", unit: "%", min: 20, max: 85, dp: 1, main: true },
  bmr: { label: "Resting burn (BMR)", unit: "kcal", min: 600, max: 5000, dp: 0, main: true },
  score: { label: "Scale's body score", unit: "/100", min: 0, max: 100, dp: 1 },
  softLeanKg: { label: "Soft lean mass", unit: "kg", min: 10, max: 150, dp: 2 },
  muscleKg: { label: "Muscle mass", unit: "kg", min: 10, max: 150, dp: 2 },
  musclePct: { label: "Muscle mass", unit: "%", min: 20, max: 95, dp: 1 },
  skeletalPct: { label: "Skeletal muscle", unit: "%", min: 10, max: 70, dp: 1 },
  waterKg: { label: "Body water", unit: "kg (≈ L)", min: 10, max: 120, dp: 1 },
  proteinKg: { label: "Protein", unit: "kg", min: 2, max: 40, dp: 2 },
  proteinPct: { label: "Protein", unit: "%", min: 5, max: 30, dp: 1 },
  boneKg: { label: "Bone mass", unit: "kg", min: 0.5, max: 10, dp: 2 },
  bonePct: { label: "Bone mass", unit: "%", min: 1, max: 12, dp: 1 },
  subFatPct: { label: "Subcutaneous fat", unit: "%", min: 1, max: 70, dp: 1, lower: true },
  subFatKg: { label: "Subcutaneous fat", unit: "kg", min: 0.5, max: 150, dp: 2, lower: true },
  smi: { label: "Skeletal muscle index (SMI)", unit: "kg/m²", min: 3, max: 20, dp: 1 },
  whr: { label: "Waist-hip ratio", unit: "", min: 0.5, max: 1.6, dp: 2, lower: true },
  metaAge: { label: "Body age", unit: "years", min: 10, max: 100, dp: 0 },
  idealKg: { label: "Scale's normal weight", unit: "kg", min: 30, max: 200, dp: 2 },
};
export const FIELD_KEYS = Object.keys(BODY_FIELDS);
export const MAIN_KEYS = FIELD_KEYS.filter((k) => BODY_FIELDS[k].main);
export const MORE_KEYS = FIELD_KEYS.filter((k) => !BODY_FIELDS[k].main && k !== "weight");
// Left arm, right arm, trunk, left leg, right leg (the scale's own order).
export const SEGMENT_PARTS = { la: "Left arm", ra: "Right arm", tr: "Trunk", ll: "Left leg", rl: "Right leg" };
const PART_IN = { left_arm: "la", right_arm: "ra", trunk: "tr", left_leg: "ll", right_leg: "rl", la: "la", ra: "ra", tr: "tr", ll: "ll", rl: "rl" };
export const BY = ["gemini", "phone", "typed"];

const fin = (v) => typeof v === "number" && Number.isFinite(v);
const num = (v) => (fin(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v.replace(",", "."))) ? Number(v.replace(",", ".")) : null);
const round = (v, dp) => Math.round(v * 10 ** dp) / 10 ** dp;
/** A value for one field, rounded, or null when it isn't one or can't be a real reading. */
export function fieldValue(key, v) {
  const f = BODY_FIELDS[key], n = num(v);
  if (!f || n == null || n < f.min || n > f.max) return null;
  return round(n, f.dp);
}
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/, TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;

/** A reader's answer → { body, date, time, profile, dropped } (body = {} when nothing usable). `by` = who read it. */
export function fromScaleRead(read = {}, { by = "gemini", scale = read?.scale, now = 0 } = {}) {
  const body = {}, ranges = {}, dropped = [];
  for (const row of Array.isArray(read?.values) ? read.values : []) {
    const key = row?.field;
    if (!BODY_FIELDS[key]) continue;
    const v = fieldValue(key, row.value);
    if (v == null) { if (row.value != null) dropped.push(key); continue; }
    if (body[key] == null) body[key] = v; // the first reading of a field wins (a report may print it twice)
    const lo = num(row.low), hi = num(row.high);
    if (lo != null && hi != null && lo < hi && !ranges[key]) ranges[key] = [round(lo, 2), round(hi, 2)];
    else if (lo == null && hi != null && !ranges[key]) ranges[key] = [null, round(hi, 2)]; // "<= 0.9"
  }
  const seg = {};
  for (const s of Array.isArray(read?.segments) ? read.segments : []) {
    const part = PART_IN[s?.part], kind = s?.kind === "muscle" || s?.kind === "fat" ? s.kind : null;
    if (!part || !kind) continue;
    const kg = num(s.kg), pct = num(s.pct), one = {};
    if (kg != null && kg > 0 && kg < 80) one.kg = round(kg, 2);
    if (pct != null && pct > 0 && pct < 1000) one.pct = round(pct, 1);
    if (Object.keys(one).length) (seg[kind] ||= {})[part] = one;
  }
  if (Object.keys(seg).length) body.seg = seg;
  if (Object.keys(ranges).length) body.ranges = ranges;
  const date = typeof read?.date === "string" && DAY_RE.test(read.date) ? read.date : null;
  const time = typeof read?.time === "string" && TIME_RE.test(read.time) ? read.time.padStart(5, "0") : null;
  const p = read?.profile || {}, profile = {};
  const age = num(p.age), cm = num(p.cm);
  if (age != null && age >= 1 && age <= 120) profile.age = Math.round(age);
  if (cm != null && cm >= 100 && cm <= 250) profile.cm = Math.round(cm);
  if (/^m(ale)?$/i.test(p.sex || "")) profile.sex = "Male"; else if (/^f(emale)?$/i.test(p.sex || "")) profile.sex = "Female";
  if (!hasNumbers(body)) return { body: {}, date, time, profile, dropped };
  body.scale = typeof scale === "string" && /^[a-z0-9-]{1,30}$/.test(scale) ? scale : "scale";
  if (time) body.time = time;
  body.by = BY.includes(by) ? by : "typed";
  if (now) body.at = now;
  return { body, date, time, profile, dropped };
}
export const hasNumbers = (b) => !!b && FIELD_KEYS.some((k) => fin(b[k]));

/** What's doubtful about a read, in words, for the review (nothing is changed). `cm` = the person's height, if known. */
export function checkBody(b, { cm = null } = {}) {
  const out = [];
  if (!b) return out;
  const { weight: w, fatKg, fatPct, leanKg, bmi } = b;
  if (fin(w) && fin(fatKg) && fin(leanKg) && Math.abs(fatKg + leanKg - w) > 1.5)
    out.push({ field: "weight", text: `Fat mass ${fatKg} kg and fat-free mass ${leanKg} kg add up to ${round(fatKg + leanKg, 1)} kg, not ${w} kg.` });
  if (fin(w) && fin(fatKg) && fin(fatPct) && Math.abs((fatKg / w) * 100 - fatPct) > 1.5)
    out.push({ field: "fatPct", text: `${fatKg} kg of fat is ${round((fatKg / w) * 100, 1)}% of ${w} kg, but body fat reads ${fatPct}%.` });
  if (fin(w) && fin(bmi) && fin(cm) && Math.abs(w / (cm / 100) ** 2 - bmi) > 0.6)
    out.push({ field: "bmi", text: `${w} kg at ${cm} cm is a BMI of ${round(w / (cm / 100) ** 2, 1)}, but the report says ${bmi}.` });
  if (!fin(w)) out.push({ field: "weight", text: "No weight was read." });
  return out;
}

/** The weight the report's own fat numbers point to when the weight itself couldn't be read (or reads doubtful):
 *  fat mass + fat-free mass, else fat mass ÷ body fat %. Only ever offered, never filled in by itself. */
export function weightFromFat(b) {
  if (fin(b?.fatKg) && fin(b?.leanKg)) return round(b.fatKg + b.leanKg, 2);
  if (fin(b?.fatKg) && fin(b?.fatPct) && b.fatPct > 0) return round(b.fatKg / (b.fatPct / 100), 2);
  return null;
}

/** A saved body (from the database or a backup) tidied: unknown keys and impossible values left out; null when empty. */
export function cleanBody(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  for (const k of FIELD_KEYS) { const v = fieldValue(k, raw[k]); if (v != null) out[k] = v; }
  if (!hasNumbers(out)) return null;
  if (raw.ranges && typeof raw.ranges === "object") {
    const r = {};
    for (const [k, v] of Object.entries(raw.ranges)) if (BODY_FIELDS[k] && Array.isArray(v) && v.length === 2 && v.every((x) => x === null || fin(x))) r[k] = v;
    if (Object.keys(r).length) out.ranges = r;
  }
  if (raw.seg && typeof raw.seg === "object") {
    const s = {};
    for (const kind of ["muscle", "fat"]) for (const part of Object.keys(SEGMENT_PARTS)) {
      const one = raw.seg[kind]?.[part]; if (!one) continue;
      const o = {}; if (fin(one.kg)) o.kg = one.kg; if (fin(one.pct)) o.pct = one.pct;
      if (Object.keys(o).length) (s[kind] ||= {})[part] = o;
    }
    if (Object.keys(s).length) out.seg = s;
  }
  out.scale = typeof raw.scale === "string" && /^[a-z0-9-]{1,30}$/.test(raw.scale) ? raw.scale : "scale";
  if (typeof raw.time === "string" && TIME_RE.test(raw.time)) out.time = raw.time;
  out.by = BY.includes(raw.by) ? raw.by : "typed";
  if (fin(raw.at)) out.at = raw.at;
  return out;
}

/** Every scan of one person, oldest first: [{ date, weight, body }] (weight from the entry, so a fixed weight shows). */
export function scansOf(entries, pid) {
  return entries.filter((e) => e.person === pid && e.body && typeof e.date === "string")
    .map((e) => { const body = cleanBody(e.body); return body && { date: e.date, weight: fin(e.weight) ? e.weight : body.weight ?? null, body }; })
    .filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
}
const valueOf = (s, key) => (key === "weight" ? s.weight : s.body[key]) ?? null;

/** The latest reading of `key` on or before `asOf`, and the one before it on another day, with the change between. */
export function latestOf(scans, key, asOf = "9999-12-31") {
  const has = scans.filter((s) => s.date <= asOf && fin(valueOf(s, key)));
  const last = has.at(-1), prev = has.at(-2);
  if (!last) return null;
  const value = valueOf(last, key), before = prev ? valueOf(prev, key) : null;
  const dp = BODY_FIELDS[key]?.dp ?? 1;
  return { value, date: last.date, n: has.length, previous: before, previousDate: prev?.date ?? null, change: before == null ? null : round(value - before, Math.max(1, Math.min(dp, 2))), range: last.body.ranges?.[key] ?? null };
}

/** Where a value sits against the scale's printed normal range: "under" | "normal" | "over" | null (no range). */
export function rangeWord(value, range) {
  if (!fin(value) || !range) return null;
  const [lo, hi] = range;
  if (lo != null && value < lo) return "under";
  if (hi != null && value > hi) return "over";
  return "normal";
}

/** The change between two scans in words, without praise or alarm ("−0.8 kg"). */
export function changeText(change, unit = "") {
  if (!fin(change)) return "";
  const u = unit && !unit.startsWith("/") ? (unit === "%" ? " points" : ` ${unit}`) : "";
  return `${change > 0 ? "+" : change < 0 ? "−" : "±"}${Math.abs(change)}${u}`;
}

/** Fat-free mass from the latest scan within `maxDays` before `asOf` (for the Katch–McArdle estimate), or null. */
export const LEAN_FRESH_DAYS = 30;
export function freshLean(scans, asOf, maxDays = LEAN_FRESH_DAYS) {
  const lo = new Date(asOf + "T12:00:00"); lo.setDate(lo.getDate() - maxDays);
  const from = `${lo.getFullYear()}-${String(lo.getMonth() + 1).padStart(2, "0")}-${String(lo.getDate()).padStart(2, "0")}`;
  const s = scans.filter((x) => x.date <= asOf && x.date >= from && (fin(x.body.leanKg) || (fin(x.body.fatPct) && fin(x.weight)))).at(-1);
  if (!s) return null;
  const kg = fin(s.body.leanKg) ? s.body.leanKg : round(s.weight * (1 - s.body.fatPct / 100), 1);
  return { kg, date: s.date, bmr: fin(s.body.bmr) ? s.body.bmr : null, from: fin(s.body.leanKg) ? "fat-free mass" : "weight and body fat %" };
}
/** Katch–McArdle resting burn from fat-free mass (kcal a day). */
export const katch = (leanKg) => 370 + 21.6 * leanKg;

/** Body composition across a training plan, for the Running plan's race card. `start` = the plan's first day.
 *  The "before" scan is the last one on or before the start, else the first after it; the "now" scan is the latest up
 *  to `today`. Only measurements both scans have are compared. null = no scan yet; `single` = only one scan so far. */
export const RACE_KEYS = ["weight", "fatPct", "fatKg", "skeletalKg", "leanKg", "visceral"];
export function raceBody(scans, start, today) {
  const upto = scans.filter((s) => s.date <= today);
  const now = upto.at(-1);
  if (!now) return null;
  const before = upto.filter((s) => s.date <= start).at(-1) || upto.find((s) => s.date > start);
  const single = !before || before === now;
  const rows = RACE_KEYS.map((key) => {
    const to = valueOf(now, key), from = single ? null : valueOf(before, key);
    if (to == null) return null;
    const dp = Math.max(1, Math.min(BODY_FIELDS[key].dp, 2));
    return { key, label: BODY_FIELDS[key].label, unit: BODY_FIELDS[key].unit, from, to, change: from == null ? null : round(to - from, dp) };
  }).filter(Boolean);
  return { single, from: single ? null : before.date, to: now.date, beforeStart: !single && before.date <= start, scale: now.body.scale, rows };
}

/** Everything since the first scan, for Health's "Since your first scan" picture. `split` = the weight cut into
 *  fat mass, skeletal muscle and the rest of the fat-free mass (water, organs, bone), first scan and latest, from the
 *  printed numbers or worked out from weight and body fat % (said by `worked`). `rows` = each measurement from the
 *  first scan that has it to the latest that has it, with every reading between (`series`) for a small line.
 *  null = no scan; `single` = one scan so far (nothing to compare yet). */
export const SINCE_KEYS = ["weight", "fatKg", "fatPct", "skeletalKg", "leanKg", "visceral", "waterPct"];
const dayGap = (a, b) => Math.round((Date.parse(b + "T12:00:00") - Date.parse(a + "T12:00:00")) / 864e5);
export function splitOf(s) {
  const w = fin(s.weight) ? s.weight : null, b = s.body;
  const fat = fin(b.fatKg) ? b.fatKg : fin(b.fatPct) && w != null ? round((w * b.fatPct) / 100, 2) : null;
  const lean = fin(b.leanKg) ? b.leanKg : fat != null && w != null ? round(w - fat, 2) : null;
  if (fat == null || lean == null) return null;
  const muscle = fin(b.skeletalKg) && b.skeletalKg <= lean ? b.skeletalKg : null;
  return { date: s.date, fat, lean, muscle, other: muscle == null ? null : round(lean - muscle, 2), total: round(fat + lean, 2), worked: !fin(b.fatKg) || !fin(b.leanKg) };
}
export function sinceFirst(scans) {
  if (!scans?.length) return null;
  const first = scans[0], last = scans.at(-1), single = scans.length === 1;
  const splits = scans.map(splitOf).filter(Boolean);
  const a = splits[0], z = splits.at(-1);
  const split = a && z && a !== z ? { from: a, to: z, muscle: a.muscle != null && z.muscle != null,
    change: { fat: round(z.fat - a.fat, 2), lean: round(z.lean - a.lean, 2), muscle: a.muscle != null && z.muscle != null ? round(z.muscle - a.muscle, 2) : null, other: a.other != null && z.other != null ? round(z.other - a.other, 2) : null } } : null;
  const rows = SINCE_KEYS.map((key) => {
    const series = scans.filter((s) => fin(valueOf(s, key))).map((s) => ({ date: s.date, value: valueOf(s, key) }));
    if (!series.length) return null;
    const f = BODY_FIELDS[key], from = series[0], to = series.at(-1), dp = Math.max(1, Math.min(f.dp, 2));
    return { key, label: f.label, unit: f.unit, lower: !!f.lower, series, from: from.value, fromDate: from.date, to: to.value, toDate: to.date, change: series.length > 1 ? round(to.value - from.value, dp) : null };
  }).filter(Boolean);
  return { single, n: scans.length, from: first.date, to: last.date, days: dayGap(first.date, last.date), split, rows };
}
