import { dayNum, addDays } from "../core/util.js";
import { dayTotal } from "./meals.js";
import { rangeWord } from "./body.js";

// A partial log describes only recorded meals, never intake adequacy.
export function adviceContext(pid, today, source, workouts, ready) {
  const start = addDays(today,-6);
  const mine = x => x.person === pid && x.date >= start && x.date <= today;
  const meals = source.ready.meals && !source.failed.meals ? source.meals.filter(mine) : null;
  const sessions = ready ? workouts.filter(mine) : null;
  return {
    today, pregnancy:source.pregnancy(pid,start,today),
    mealCount:meals?.length, protein:meals?.length ? dayTotal(meals).protein : null,
    strengthDays:sessions && new Set(sessions.filter(w => w.kind === "strength").map(w => w.date)).size,
    sessions:sessions?.length
  };
}

// Scale-specific bands only. Two readings describe a change, three can suggest a direction.
// Activity is the person's logged time, with no assumption about intensity or missed logs.
export function bodyAdvice(scans, key, detail, minutes, context = {}, flags = []) {
  const { points, suffix, guide } = detail;
  const last = points.at(-1);
  const scan = scans.findLast(s => s.date === last.date);
  const range = scan?.body.ranges?.[key];
  const band = rangeWord(last.value, range);
  const recent = [];
  for (let i = points.length - 1; i >= 0 && recent.length < 3; i--) {
    const p = points[i];
    const source = scans.findLast(s => s.date === p.date);
    if (source?.body.scale !== scan?.body.scale || p.date === recent.at(-1)?.date) break;
    recent.push(p.value);
  }
  const [v, prev, before] = recent;
  const up = v > prev && prev > before, down = v < prev && prev < before;
  const comparison = band ? ({ under: "Below", over: "Above", normal: "Within" })[band] +
    " the scale’s reference (" + (range[0] == null ? "up to " : range[0] + "–") + range[1] + suffix + ")." : "No scale range supplied.";
  const trend = up || down ? `Last three readings ${before} → ${prev} → ${v}${suffix}.`
    : prev != null ? `Previous ${prev}${suffix} → latest ${v}${suffix}.` : "One comparable reading so far.";
  const evidence = trend + " " + comparison;
  const movement = minutes > 0 ? `You logged ${Math.round(minutes)} active minutes this week. ` : "";
  const walk = minutes >= 150
    ? "Keep your usual activity. If you often drink sweet tea or soda, try water or unsweetened tea with lunch today."
    : "If walking feels comfortable, take a 10-minute walk after dinner on three days this week.";
  const strength = context.strengthDays >= 2 ? "You already logged strength or mobility on two or more days. Allow a recovery day between hard sessions." : context.strengthDays === 1 ? "You logged one strength or mobility day. If comfortable, add a second day with five slow chair rises." : "If comfortable, try five slow sit-to-stands from a sturdy chair on two separate days this week.";
  let action = guide[2];
  if (/^(fatPct|fatKg|subFat|visceral|whr|bmi|weight|fat-)/.test(key)) {
    if (band === "under") action = "Avoid cutting calories based on this reading. If you’re losing weight without trying, arrange a check-up.";
    else if (band === "over") action = movement + walk + (key === "visceral" || key === "whr" ? " Ask a clinician about checking blood pressure and blood sugar if this stays high." : "");
    else if (key === "visceral") action = movement + (band === "normal" && minutes >= 150 ? strength : walk) + (band ? "" : " Check the rating against the scale manual before treating it as high.");
    else if (key === "weight" && down) action = "If this loss was unplanned, book a check-up. If planned, include a protein source with meals to support muscle.";
    else if (band === "normal" || down) action = "There’s no reason here to target a lower number. " + strength;
    else if (key === "whr") action = "Measure your waist and hips with a level tape. Divide waist by hip circumference to check the estimate.";
    else if (key.startsWith("fat-")) action = "A regional reading can’t tell you where to lose fat. For whole-body activity, try a comfortable walk after lunch.";
    else action = movement + (up ? walk : "Try adding vegetables and a protein source to your next lunch. A single scale value can’t establish a weight-loss goal.");
  } else if (/^(skeletal|muscle|lean|softLean|smi|other)/.test(key)) {
    if (band === "under" || (down && band !== "over")) action = strength + " Include a protein source such as tofu or eggs with lunch. Seek advice if you notice new weakness.";
    else if (band === "over" || up) action = "A higher muscle estimate alone isn’t a reason to cut back. Keep your usual strength routine and leave a recovery day between hard sessions.";
    else action = key.startsWith("muscle-") && key.endsWith("a") ? "Try five gentle wall press-ups using both arms. Stop if painful." : strength;
  } else if (key.startsWith("water")) {
    action = band === "under" || down ? "Keep water handy with meals and after activity. Don’t force extra fluids based on this estimate. Follow any prescribed fluid limits."
      : "Keep your usual drinking routine. Don’t restrict fluids based on this estimate. For a clearer reading, weigh before breakfast after using the bathroom.";
  } else if (key.startsWith("protein")) {
    action = "Keep a protein source in your meals. This reading alone doesn’t justify extra protein powder.";
  } else if (key.startsWith("bone")) {
    action = band === "under" || down ? "A scale can’t confirm bone loss. Ask a clinician whether you need a bone density test before taking supplements." : "Try a comfortable walk today and include a calcium source like yoghurt or fortified soy milk.";
  } else if (key === "bmr") {
    action = `Don’t set your food budget at ${v} kcal. ` + (minutes > 0 ? movement + "Include that activity when estimating daily needs." : "Log a typical day of movement first. Daily energy needs also include activity and digestion.");
  } else if (key === "score" || key === "metaAge" || key === "idealKg") {
    action = movement + (minutes >= 150 ? strength : walk) + " Use activity as your goal instead of chasing this device’s estimate.";
  }
  const level = flags[0]?.level || 0;
  const food = context.mealCount ? `Logged in the last 7 days · ${context.protein} g protein across ${context.mealCount} meal${context.mealCount === 1 ? "" : "s"}. This may be incomplete.` : "";
  const training = context.sessions ? `Last 7 days · ${context.sessions} workout${context.sessions === 1 ? "" : "s"}, ${context.strengthDays} strength or mobility day${context.strengthDays === 1 ? "" : "s"}.` : "";
  const protein = key.startsWith("protein");
  const lean = /^(lean|muscle|skeletal|softLean|smi)/.test(key);
  if (protein) {
    if (!context.mealCount) action = "Log the portions in your next meal, including protein sources such as tofu, eggs or fish.";
    else if (context.protein === 0) action = "No protein grams were recorded. Check that your foods have protein values and portions before changing your diet.";
    else if (band === "under" || down) action = "Review your logged meals for missing portions. If a meal lacks a protein source, try adding eggs, beans or tofu.";
    else if (context.strengthDays) action = "Check that your post-workout meal includes a protein source such as beans or fish.";
    action += " A scale cannot diagnose a protein deficiency. If you have weakness or unintended weight loss, speak to a clinician.";
  }
  if (lean && context.strengthDays >= 2 && band !== "under" && !down) action = strength;
  if (lean && context.mealCount && context.protein === 0) action += " Check missing protein values in your food log.";
  if (context.mealCount && context.protein > 0 && lean && (down || band === "under")) {
    action += " Check whether your logged protein is spread across meals, including one after training.";
  }
  if (context.pregnancy === "yes") action = "During pregnancy, ask your maternity team which measurements to follow. Avoid setting diet or exercise targets from this scan.";
  else if (context.pregnancy === "loading") action = "Meal and profile data are still loading. Reopen this measurement once they’re available for a tailored step.";
  if (context.today && dayNum(context.today)-dayNum(last.date) > 30) action = "This scan is over 30 days old. Get a current reading before using it to adjust your routine.";
  if (level >= 2) {
    action = "Check the original report, date and units. Correct the entry if needed or repeat the measurement under similar conditions before changing your routine.";
    if (protein) action += " A smart scale can’t establish protein deficiency. If you have weakness or unexplained weight loss, contact a clinician.";
    else if (key === "weight" && v < prev) action += " If the loss is real and unintentional, arrange a check-up.";
  }
  return { evidence, action, level, contextText:[food,training].filter(Boolean).join(" ") };
}
