import { BODY_FIELDS, SEGMENT_PARTS, splitOf } from "./body.js";
import { esc, dayNum } from "../core/util.js";

const fat = ["Fat stores energy and helps cushion organs. Its share of weight can change even when fat mass stays steady.", "Compare fat in kilograms with the percentage over several weeks."];
const muscle = ["Muscles help you move and lift. Fluid shifts can change the estimate before strength changes.", "Track a familiar exercise, like chair rises, alongside your scans."];
const water = ["Water helps regulate temperature and carries nutrients. Meals and exercise can shift this reading.", "Compare scans at the same time of day, before exercise. Avoid using this number as a drinking target."];
const protein = ["Protein helps build and repair tissue. This estimate can’t tell you how much protein you ate.", "Check your meals for protein sources such as beans, eggs or tofu."];
const bone = ["Bones support your body. A scale can’t measure bone density or diagnose osteoporosis.", "Try a regular weight-bearing activity like walking. Ask a clinician about bone density if concerned."];
const sub = ["Fat under the skin cushions and insulates the body. It differs from fat around organs.", "Look at longer trends alongside activity and how your clothes fit."];
const guides = {
  weight: ["Total mass on the scale.", "Water, food, muscle and fat all affect weight.", "Compare readings taken at a similar time each week."],
  bmi: ["Weight divided by height squared.", "BMI helps screen for weight-related risks but can’t distinguish muscle from fat.", "Check your saved height and consider waist measurements alongside BMI."],
  fatPct: ["The share of body weight that’s fat.", ...fat],
  fatKg: ["The estimated weight of fat tissue.", ...fat],
  skeletalKg: ["Estimated mass of muscles that move your skeleton.", ...muscle],
  skeletalPct: ["The share of weight made up of skeletal muscle.", ...muscle],
  muscleKg: ["The scale’s estimate of total muscle mass.", ...muscle],
  musclePct: ["The share of body weight estimated as muscle.", ...muscle],
  leanKg: ["Everything except fat, including bone, organs, water and muscle.", "A change in fluid can look like a change in lean tissue.", "Check the water trend before interpreting a sudden change."],
  softLeanKg: ["Lean tissue excluding bone mineral.", "It includes water and organs, so it can fluctuate with hydration.", "Compare it with body water and strength over several weeks."],
  visceral: ["The scale’s rating of fat around abdominal organs.", "Higher levels are associated with greater risk of type 2 diabetes and heart disease.", "Try a short walk after meals. Discuss persistently high readings with a clinician."],
  waterPct: ["The share of body weight that’s water.", ...water],
  waterKg: ["The estimated weight of water throughout the body.", ...water],
  bmr: ["Estimated daily energy needed at complete rest.", "Breathing and other basic functions use energy. Movement adds to daily needs.", "Use BMR as a starting point for understanding energy use, never as a daily eating limit."],
  score: ["A summary rating calculated by the scale.", "The formula depends on the device and can hide changes in individual measurements.", "Pick one measurement to follow on the same scale."],
  proteinKg: ["Estimated mass of protein in body tissues.", ...protein],
  proteinPct: ["The share of weight attributed to protein in tissues.", ...protein],
  boneKg: ["Estimated weight attributed to bone.", ...bone],
  bonePct: ["The share of body weight attributed to bone.", ...bone],
  subFatKg: ["Estimated weight of fat beneath the skin.", ...sub],
  subFatPct: ["The scale’s percentage estimate for fat beneath the skin.", ...sub],
  smi: ["An estimate of skeletal muscle relative to height squared.", "It puts muscle mass in context for body size. Strength matters too.", "Track whether everyday tasks like climbing stairs feel easier."],
  whr: ["Waist circumference divided by hip circumference.", "A higher ratio suggests more weight around the waist, which can signal metabolic risk.", "Check both measurements with a tape in the same positions each time."],
  metaAge: ["The scale’s age comparison based on your estimated metabolism.", "It can change with the scale’s estimates and doesn’t measure how fast you’re ageing.", "Follow a practical measure like walking endurance instead."],
  idealKg: ["A reference weight chosen by the scale.", "Its formula may miss differences in muscle mass and individual health needs.", "Treat this as context. Discuss personal weight goals with a clinician."],
  other: ["Fat-free mass minus skeletal muscle.", "It includes water, organs and bone, so fluid changes can move it.", "Check water readings alongside this trend."],
};

export function bodyDetail(scans, key) {
  const [kind, part] = key.split("-");
  const segment = SEGMENT_PARTS[part];
  const f = BODY_FIELDS[key];
  let label = key === "other" ? "Other fat-free mass" : f?.label;
  let unit = f?.unit || "kg";
  let guide = guides[key];
  let read = s => key === "weight" ? s.weight : s.body[key];
  if (segment && ["fat", "muscle"].includes(kind)) {
    label = segment + " · " + kind;
    const field = scans.at(-1).body.seg?.[kind]?.[part]?.kg != null ? "kg" : "pct";
    unit = field === "kg" ? "kg" : "%";
    read = s => s.body.seg?.[kind]?.[part]?.[field];
    guide = [field === "kg" ? "Estimated " + kind + " mass in this region." : "This region’s " + kind + " compared with the scale’s reference (100%).",
      kind === "muscle" ? "Muscle here helps with movement and stability." : "Regional fat affects how weight is distributed.",
      "Compare this same region over time. Check your stance and grip before interpreting differences."];
  } else if (["fatKg", "leanKg", "other"].includes(key)) {
    const field = { fatKg: "fat", leanKg: "lean", other: "other" }[key];
    read = s => s.body[key] ?? splitOf(s)?.[field];
  }
  if (!guide || !label) return;
  const points = scans.map(s => ({ date: s.date, value: read(s) })).filter(p => Number.isFinite(p.value) && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(dayNum(p.date)));
  if (!points.length) return;
  const suffix = unit === "level" ? "" : unit.startsWith("/") || unit === "%" ? unit : " " + unit.replace(" (≈ L)", "");
  return { label, guide, points, suffix: key === "bmi" || key === "whr" ? "" : suffix };
}

// A standalone graphic, drawn locally from the current scans. Dates determine horizontal spacing.
export function chartSvg({ label, points, suffix }) {
  const first = points[0], last = points.at(-1), days = dayNum(last.date) - dayNum(first.date);
  const values = points.map(p => p.value), lo = Math.min(...values), hi = Math.max(...values);
  const xy = points.map(p => [
    days ? 62 + 266 * (dayNum(p.date) - dayNum(first.date)) / days : 195,
    hi === lo ? 113 : 146 - 66 * (p.value - lo) / (hi - lo)
  ].map(n => n.toFixed(1)));
  const text = (x,y,s,size=12,anchor="start") => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}">${esc(s)}</text>`;
  const summary = label + " · " + last.value + suffix + " on " + last.date;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 350 188" role="img" aria-label="${esc(summary)}" font-family="system-ui,sans-serif" fill="#184940">
    <rect width="350" height="188" rx="16" fill="#e6f5ed"/>
    ${text(16,24,label,14)}${text(16,54,(label === "Visceral fat" ? "Level " : "") + last.value + suffix,25)}${text(333,51,points.length === 1 ? "First reading" : points.length + " readings",12,"end")}
    ${(hi === lo ? [[113,hi]] : [[80,hi],[146,lo]]).map(([y,v]) => text(52,y+4,v,12,"end") + `<path d="M60 ${y}H334" stroke="#abcec1" stroke-dasharray="3 4"/>`).join("")}
    <polyline points="${xy.join(" ")}" fill="none" stroke="#267766" stroke-width="3" stroke-linejoin="round"/>
    ${xy.map(([x,y],i) => `<circle cx="${x}" cy="${y}" r="${i === xy.length-1 ? 5 : 2.5}" fill="${i === xy.length-1 ? "#b84c28" : "#267766"}"><title>${esc(points[i].date + " · " + points[i].value + suffix)}</title></circle>`).join("")}
    ${days ? text(16,175,first.date) : ""}${text(333,175,last.date,12,"end")}
  </svg>`;
}
