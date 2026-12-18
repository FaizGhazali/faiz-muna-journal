// Grow → a body measurement's sheet: "From your meals", food suggestions for that reading (rules in logic/bodyAI.js).
// Only on your own reading. Gemini through the family reader when signed in (one ask per scan + meals, kept on this
// phone in localStorage journal-bodyai-<pid>); worked out on the phone in the demo, offline or when Gemini can't.
import { esc } from "../../core/util.js";
import { askReader, readerReady } from "../../core/reader.js";
import { aiGoal, mealSummary, foodChoices, adviceSummary, cacheKey, checkAdvice, localAdvice, aiOffer, outOfRange, GOAL_TEXT } from "../../logic/bodyAI.js";
import { rangeWord, BODY_FIELDS } from "../../logic/body.js";

const KEEP = 30; // answers kept per person
const store = (pid) => `journal-bodyai-${pid}`;
const readCache = (pid) => { try { return JSON.parse(localStorage.getItem(store(pid))) || {}; } catch { return {}; } };
function writeCache(pid, key, row) {
  const all = { ...readCache(pid), [key]: row };
  const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, KEEP);
  try { localStorage.setItem(store(pid), JSON.stringify(Object.fromEntries(keep))); } catch { /* full or blocked: just not kept */ }
}

// Fills `box` (an element in the sheet) for one measurement. ctx: { pid, key, detail, scan, level, context, meals,
// foods, sets, minutes, token, today }.
export function showBodyAI(box, ctx) {
  const { pid, key, detail, scan, level, context, meals, foods, sets, minutes, token, today } = ctx;
  const pts = detail.points.slice(-3).map((p) => p.value);
  const [a, b, c] = pts;
  const up = pts.length === 3 && c > b && b > a, down = pts.length === 3 && c < b && b < a;
  const range = scan?.body.ranges?.[key];
  const band = rangeWord(detail.points.at(-1).value, range);
  const goal = aiGoal(key, band, up, down);
  if (!goal) { box.hidden = true; return; }
  const summary = adviceSummary({
    key, label: detail.label, value: detail.points.at(-1).value, suffix: detail.suffix, range, band, trend: pts, goal,
    minutes, strengthDays: context.strengthDays, logged: mealSummary(meals, pid, today), choices: foodChoices(foods, sets),
    outOfRange: outOfRange(scan.body, BODY_FIELDS, rangeWord),
  });
  const offer = aiOffer(goal, summary, context, level);
  if (!offer.ok) {
    box.hidden = !offer.why;
    box.innerHTML = offer.why ? `<h3>From your meals</h3><p class="note">${esc(offer.why)}</p>` : "";
    return;
  }
  const id = cacheKey(summary), slot = `${scan.date}|${key}`;
  const gemini = !!token && readerReady();
  let busy = false;

  const draw = (answer, by, note = "", stale = false) => {
    box.hidden = false;
    const list = (rows, swap) => rows.length ? `<ul>${rows.map((r) => `<li><b>${esc(r.food)}</b> ${esc(r.why)}${swap && r.swap ? ` <span class="bai-swap">→ try ${esc(r.swap)}</span>` : ""}</li>`).join("")}</ul>` : "";
    const used = summary.logged.foods.slice(0, 8).map((f) => `${f.name} ${f.times}×`).join(", ");
    box.innerHTML = `<h3>From your meals</h3><p class="note bai-aim">${esc(GOAL_TEXT[goal])}</p>
      ${answer.eatLess.length ? `<div class="bai-part bai-less"><strong>Eat less</strong>${list(answer.eatLess, true)}</div>` : ""}
      ${answer.eatMore.length ? `<div class="bai-part bai-more"><strong>Eat more</strong>${list(answer.eatMore)}</div>` : ""}
      ${answer.action ? `<p class="body-action"><strong>This week</strong>${esc(answer.action)}</p>` : ""}
      <details class="bai-why"><summary>Why this?</summary>
        ${summary.goal === "balance" ? `<p>${summary.outOfRange.length ? `The score is the scale’s own mix. On this scan these were outside its range: ${esc(summary.outOfRange.map((o) => `${o.label} ${o.value}${o.unit === "%" ? "%" : ""} (${o.band === "over" ? "high" : "low"})`).join(", "))}.` : "Every reading on this scan is inside the scale’s range, so this is about a steady, balanced plate."}</p>` : ""}
        ${answer.why ? `<p>${esc(answer.why)}</p>` : ""}
        <p>Your last 14 days: ${summary.logged.meals} meals on ${summary.logged.days} days, about ${summary.logged.perDay.kcal} kcal and ${summary.logged.perDay.protein} g protein a logged day. Most logged: ${esc(used)}.</p>
        <p>Only foods you logged can be on “Eat less”; “Eat more” comes from your food list or everyday foods. Logging is optional, so this may miss meals.</p>
      </details>
      ${note ? `<p class="note">${esc(note)}</p>` : ""}
      <p class="note bai-by">${by === "gemini" ? "Suggested by Gemini from your logs" : "Worked out on this phone from your logs"} · not medical advice</p>
      ${stale && gemini ? `<button type="button" class="mini" data-bai="ask">Ask again with your new meals</button>` : ""}`;
  };

  const ask = async () => {
    if (busy) return;
    busy = true;
    const btn = box.querySelector("[data-bai=ask]");
    if (btn) { btn.disabled = true; btn.textContent = "Thinking…"; }
    try {
      const t = await token();
      if (!t) throw Object.assign(new Error("no-token"), { status: 401 });
      const res = await askReader("/advise-body", { summary }, t);
      const answer = checkAdvice(res.advice, summary);
      if (!answer) { draw(localAdvice(summary), "phone", "Gemini’s answer didn’t match your log, so this was worked out on this phone."); return; }
      writeCache(pid, id, { at: Date.now(), slot, by: "gemini", answer });
      draw(answer, "gemini");
    } catch (e) {
      const why = e.status === 429 ? "Today’s Gemini suggestions are used up, so this was worked out on this phone."
        : !navigator.onLine ? "You’re offline, so this was worked out on this phone."
        : "Couldn’t reach Gemini, so this was worked out on this phone.";
      draw(localAdvice(summary), "phone", why);
    } finally { busy = false; }
  };

  box.onclick = (ev) => { if (ev.target.closest("[data-bai=ask]")) ask(); else if (ev.target.closest("[data-bai=local]")) draw(localAdvice(summary), "phone"); };

  const cache = readCache(pid);
  if (cache[id]) return draw(cache[id].answer, cache[id].by);
  const older = Object.values(cache).filter((r) => r.slot === slot).sort((a, b) => b.at - a.at)[0];
  if (older) return draw(older.answer, older.by, "Based on your meals before your latest logs.", true);
  box.hidden = false;
  box.innerHTML = `<h3>From your meals</h3>
    <p class="note">${gemini ? "Gemini looks at the foods you logged in the last 14 days and suggests what to eat less of and more of for this reading. It sees food names and numbers only, never your name; nothing is kept there." : "Suggestions from the foods you logged in the last 14 days: what to eat less of and more of for this reading."}</p>
    <button type="button" class="${gemini ? "primary" : "mini"}" data-bai="${gemini ? "ask" : "local"}">${gemini ? "Smarter suggestion" : "Suggest from my meals"}</button>`;
}
