import { BODY_FIELDS, FIELD_KEYS, SEGMENT_PARTS, checkBody, fieldValue, rangeWord } from "./body.js";
import { dayNum } from "../core/util.js";

// Input-quality flags, never clinical cutoffs. [minimum absolute change, relative change]
// Both must be met. Percent fields use percentage points for the absolute floor.
const limits = {
  weight:[3,.05], bmi:[1.2,.05], fatPct:[3,.12], fatKg:[2,.12],
  skeletalKg:[1.5,.08], leanKg:[2,.06], visceral:[2,.15], waterPct:[3,.06],
  bmr:[150,.10], score:[10,.10], softLeanKg:[2,.06], muscleKg:[2,.08],
  musclePct:[3,.08], skeletalPct:[3,.09], waterKg:[2,.08], proteinKg:[.7,.10],
  proteinPct:[1.5,.10], boneKg:[.2,.08], bonePct:[.3,.08], subFatPct:[2,.12],
  subFatKg:[1,.12], smi:[.7,.09], whr:[.06,.07], metaAge:[5,.08], idealKg:[3,.05]
};
export const LEVELS = ["Normal", "Attention", "Warning", "Needs review"];
const round = n => Math.round(n * 100) / 100;
const fields = FIELD_KEYS.map(key => ({
  key, metric:key, ...BODY_FIELDS[key], limit:limits[key],
  read:e => key === "weight" ? e.weight ?? e.body?.weight : e.body?.[key]
}));
for (const [part, name] of Object.entries(SEGMENT_PARTS)) {
  for (const kind of ["muscle","fat"]) for (const unit of ["kg","pct"]) {
    const metric = kind + "-" + part;
    fields.push({key:metric + "-" + unit, metric, label:name + " " + kind,
      unit:unit === "kg" ? "kg" : "%", limit:unit === "kg" ? [.25,.18] : [15,.18],
      read:e => e.body?.seg?.[kind]?.[part]?.[unit]});
  }
}

export function reviewBody(entry, entries, { cm, original, saving = false } = {}) {
  const issues = [];
  const b = { ...entry.body, weight:entry.weight ?? entry.body?.weight };
  const changed = new Set();
  const history = entries.filter(e => e.person === entry.person && e.date !== entry.date &&
    (!original?.id || e.id !== original.id) && (!saving ? e.date < entry.date : true))
    .sort((a,b) => b.date.localeCompare(a.date));
  const flag = (keys, level, text, focus = keys[0]) => {
    if (!saving || keys.some(k => changed.has(k))) issues.push({keys, level, text, focus});
  };
  for (const f of fields) {
    const value = f.read(entry);
    if (!Number.isFinite(value)) continue;
    const old = original && f.read(original);
    if (saving && old === value && original.date === entry.date) continue;
    changed.add(f.metric);
    const unit = f.unit === "%" ? "%" : f.unit ? " " + f.unit.replace(" (≈ L)", "") : "";
    const display = n => round(n) + unit;
    const issue = (level, msg) => flag([f.metric], level, f.label + " · " + msg, f.key);
    // Outside the scale's own printed range is a reading, not a typo: it's shown on the measurement's
    // sheet, never asked about when saving (an over-range weight, fat or BMI isn't an entry error).
    const band = saving ? null : rangeWord(value, b.ranges?.[f.key]);
    if (band === "under" || band === "over") {
      const [lo,hi] = b.ranges[f.key];
      // A large gap from a printed reference also merits verification on a first scan.
      const edge = band === "under" ? lo : hi;
      const gap = Math.abs(edge-value);
      const step = Math.max(f.limit[0], Math.abs(edge)*.25);
      issue(gap >= 2*step ? 3 : gap >= step ? 2 : 1, display(value) + (band === "under" ? " below the scale’s lower reference of " + display(lo) : " above the scale’s upper reference of " + display(hi)) + ".");
    }
    const valid = e => {
      const v = f.read(e);
      if (!Number.isFinite(v)) return false;
      if (f.key === "weight") return fieldValue("weight",v) != null;
      if ((e.body?.scale || "scale") !== (b.scale || "scale")) return false;
      return BODY_FIELDS[f.key] ? fieldValue(f.key,v) != null : v > 0 && v < (f.unit === "kg" ? 80 : 1000);
    };
    const previous = history.filter(e => e.date < entry.date && valid(e)).slice(0,5);
    const refs = [];
    if (original && valid(original)) refs.push([old, 0, "saved for " + original.date]);
    if (previous.length) {
      const prev = previous[0];
      refs.push([f.read(prev), dayNum(entry.date)-dayNum(prev.date), "on " + prev.date]);
      const recent = previous.filter(e => dayNum(entry.date)-dayNum(e.date) <= 30);
      if (recent.length >= 3) {
        const values = recent.map(f.read).sort((a,b) => a-b), mid = Math.floor(values.length/2);
        refs.push([(values[mid] + values[values.length-1-mid])/2, 14, "recent median"]);
      }
    }
    if (saving) {
      const next = history.findLast(e => e.date > entry.date && valid(e));
      if (next) refs.push([f.read(next), dayNum(next.date)-dayNum(entry.date), "on " + next.date]);
    }
    const [floor, ratio] = f.limit;
    for (const [ref, days, when] of refs) {
      const delta = round(value-ref);
      const threshold = Math.max(floor, Math.abs(ref)*ratio) * (days > 90 ? 3 : days > 30 ? 2 : days > 7 ? 1.5 : 1);
      if (Math.abs(delta) + 1e-8 < threshold) continue;
      const diff = (delta > 0 ? "+" : "") + delta + (f.unit === "%" ? " points" : unit);
      issue(Math.abs(delta) >= 2*threshold ? 3 : 2, display(ref) + " " + when + " → " + display(value) + " (" + diff + ").");
      break;
    }
  }
  if (entry.body) {
    const mismatch = (keys, text) => flag(keys, 3, text);
    for (const d of checkBody(b, {cm})) {
      if (d.field === "weight" && b.weight == null) continue;
      const keys = d.field === "bmi" ? ["bmi","weight"] : d.field === "fatPct" ? ["fatPct","fatKg","weight"] : ["weight","fatKg","leanKg"];
      mismatch(keys,d.text);
    }
    for (const stem of ["protein","water","bone","skeletal","muscle","subFat"]) {
      const kg = stem+"Kg", pct = stem+"Pct";
      if (b.weight && b[kg] != null && b[pct] != null && Math.abs(b[kg]*100/b.weight-b[pct]) > 1.5)
        mismatch([pct,kg,"weight"], BODY_FIELDS[kg].label + " · " + b[kg] + " kg is about " + round(b[kg]*100/b.weight) + "% of " + b.weight + " kg. Check the reported " + b[pct] + "%.");
    }
    for (const k of FIELD_KEYS.filter(k => BODY_FIELDS[k].unit.startsWith("kg") && k.endsWith("Kg") && k !== "idealKg")) {
      if (b[k] == null) continue;
      const parent = k === "subFatKg" ? "fatKg" : ["fatKg","leanKg"].includes(k) ? "weight" : "leanKg";
      const cap = b[parent] != null ? parent : "weight";
      if (b[k] > b[cap] + .2) mismatch([k,cap], BODY_FIELDS[k].label + " exceeds " + BODY_FIELDS[cap].label.toLowerCase() + ". Check both values.");
    }
    if (b.proteinKg != null && b.waterKg != null && b.proteinKg + b.waterKg > (b.leanKg ?? b.weight) + .5)
      mismatch(["proteinKg","waterKg", b.leanKg != null ? "leanKg" : "weight"], "Protein and water together exceed the available mass. Check units and decimals.");
    if (b.proteinPct != null && b.waterPct != null && b.fatPct != null && b.proteinPct+b.waterPct+b.fatPct > 101.5)
      mismatch(["proteinPct","waterPct","fatPct"], "Protein, water and fat together exceed 100%. Check the percentages and units.");
    for (const [part,total] of [["skeletalPct","musclePct"],["skeletalKg","muscleKg"],["subFatPct","fatPct"]]) {
      if (b[part] != null && b[total] != null && b[part] > b[total]+.2)
        mismatch([part,total], BODY_FIELDS[part].label + " (" + BODY_FIELDS[part].unit + ") exceeds " + BODY_FIELDS[total].label.toLowerCase() + ".");
    }
    for (const kind of ["muscle","fat"]) {
      const parts = Object.keys(SEGMENT_PARTS).filter(k => b.seg?.[kind]?.[k]?.kg != null);
      const cap = kind === "fat" ? "fatKg" : "leanKg";
      const total = b[cap] != null ? cap : "weight";
      if (parts.reduce((n,k) => n+b.seg[kind][k].kg,0) > b[total]+.5)
        mismatch([...parts.map(k => kind+"-"+k),total], "Regional " + kind + " adds up to more than " + BODY_FIELDS[total].label.toLowerCase() + ".");
    }
  }
  return issues.sort((a,b) => b.level-a.level);
}
