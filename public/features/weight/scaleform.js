// The "Body composition" part of the weight form: pick the scale, add its report (PDF or screenshot), check the numbers
// in place, save them on the day's entry (entries/{person}_{date}.body, logic/body.js). The weight goes in the form's
// own Weight box; the report's date fills the Date. The report itself is never kept. Wired by entryform.js:
// initScaleForm() once, showScale(body) on edit / reset, readScaleBoxes() on save, scaleBusy() for "you started one".
import { readScaleReport, isPdf } from "./scale.js";
import { BODY_FIELDS, MAIN_KEYS, MORE_KEYS, SEGMENT_PARTS, fieldValue, checkBody, weightFromFat, hasNumbers } from "../../logic/body.js";
import { SCALES, scaleName } from "../../logic/scales/index.js";
import { saveProfile } from "../../shell/prefs.js";
import { selfId } from "../../core/owner.js";
import { $, esc, today } from "../../core/util.js";

let token = null, people = () => [], editing = () => false;
let kept = null; // the reading being shown: { scale, time, by, at, seg, ranges, weight } (what has no box of its own)
let offer = null; // { cm?, sex? } the report has that the signed-in person's profile doesn't
let busy = false;

export function initScaleForm(o) {
  ({ token = null, people = () => [], editing = () => false } = o);
  $("scaleSource").innerHTML = SCALES.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
  try { const last = localStorage.getItem("journal-scale"); if (last && SCALES.some((s) => s.id === last)) $("scaleSource").value = last; } catch (_) {}
  $("scaleSource").addEventListener("change", () => { try { localStorage.setItem("journal-scale", $("scaleSource").value); } catch (_) {} });
  $("scalePick").addEventListener("click", () => $("scaleFile").click());
  $("scaleFile").addEventListener("change", readFile);
  $("scaleFields").addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-sc]"); if (!b) return;
    if (b.dataset.sc === "remove") { showScale(null); $("scaleMsg").textContent = "Scale reading taken off this entry. Save to keep it that way."; }
    if (b.dataset.sc === "useWeight") { $("weight").value = b.dataset.kg; paintDoubts(); $("weight").focus(); }
  });
  $("scaleFields").addEventListener("input", paintDoubts);
  $("weight").addEventListener("input", () => { if (!$("scaleFields").hidden) paintDoubts(); });
}

const me = () => people().find((p) => p.id === selfId()) || null;
const fmtV = (k, v) => (v == null ? "" : String(v));
let fromReport = false; // the boxes were filled by reading a report: an empty one wasn't printed on it
const box = (k, v) => {
  const f = BODY_FIELDS[k], step = 10 ** -f.dp;
  return `<label for="sc-${k}">${esc(f.label)}${f.unit ? `, ${esc(f.unit)}` : ""}<input type="number" id="sc-${k}" data-k="${k}" step="${step}" min="${f.min}" max="${f.max}" inputmode="decimal"${fromReport && v == null ? ' placeholder="Not on the report"' : ""} value="${esc(fmtV(k, v))}"></label>`;
};
const pairs = (keys, body) => { let h = ""; for (let i = 0; i < keys.length; i += 2) h += `<div class="two">${box(keys[i], body?.[keys[i]])}${keys[i + 1] ? box(keys[i + 1], body?.[keys[i + 1]]) : ""}</div>`; return h; };

function segHtml(seg) {
  if (!seg) return "";
  const cell = (kind, part) => {
    const o = seg[kind]?.[part];
    if (!o) return "–";
    return ["kg","pct"].filter(u => o[u] != null).map(u => {
      const key = kind+"-"+part+"-"+u, unit = u === "kg" ? "kg" : "%";
      return `<label class="seg-edit">${unit}<input type="number" id="sc-${key}" data-seg="${key}" inputmode="decimal" step="any" aria-label="${esc(SEGMENT_PARTS[part]+" "+kind+" "+unit)}" value="${esc(o[u])}"></label>`;
    }).join("");
  };
  return `<details class="sc-seg"><summary>Arms, trunk and legs</summary><table class="sc-table"><thead><tr><th scope="col">Part</th><th scope="col">Muscle</th><th scope="col">Fat</th></tr></thead><tbody>
    ${Object.entries(SEGMENT_PARTS).map(([p, name]) => `<tr><th scope="row">${esc(name)}</th><td>${cell("muscle",p)}</td><td>${cell("fat",p)}</td></tr>`).join("")}
  </tbody></table><p class="note">The % is the scale's own: this part against its normal for you.</p></details>`;
}

/** Shows a saved or just-read reading in the form (null = none). */
export function showScale(body, { fresh = false } = {}) {
  const el = $("scaleFields");
  el.hidden = !body;
  $("scalePick").textContent = body ? "Use another report" : "Add scale report";
  if (!body) { kept = null; offer = null; el.innerHTML = ""; return; }
  const { scale, time, by, at, seg, ranges, weight } = body;
  kept = { scale, time, by, at, seg, ranges, weight };
  fromReport = by === "gemini" || by === "phone";
  if (scale && SCALES.some((s) => s.id === scale)) $("scaleSource").value = scale;
  const more = MORE_KEYS.filter((k) => body[k] != null).length;
  el.innerHTML = `<legend>From your ${esc(scaleName(scale))} scale${time ? ` · ${esc(time)}` : ""}</legend>
    <p class="note">${fresh ? "Check these against the report and fix any that look wrong. Blank boxes aren't saved." : "Fix any that look wrong. Blank boxes aren't saved."}</p>
    <ul class="sc-doubts" id="scDoubts" role="status"></ul>
    ${pairs(MAIN_KEYS, body)}
    <details class="sc-more"><summary>More measurements${more ? ` (${more} read)` : ""}</summary>${pairs(MORE_KEYS, body)}</details>
    ${segHtml(seg)}
    <div id="scOffer"></div>
    <div class="actions"><button type="button" class="mini" data-sc="remove">Remove scale reading</button></div>`;
  paintOffer();
  paintDoubts();
}

// Height and sex printed on the report that the signed-in person's profile lacks (or has differently): offered, unticked.
function paintOffer() {
  const p = me(), o = offer, out = {};
  if (o && p) { if (o.cm && p.cm !== o.cm) out.cm = o.cm; if (o.sex && p.sex !== o.sex) out.sex = o.sex; }
  const bits = [out.cm && `height ${out.cm} cm`, out.sex && `sex ${out.sex}`].filter(Boolean);
  $("scOffer").innerHTML = bits.length ? `<label class="check sc-offer"><input type="checkbox" id="scProfile" data-cm="${out.cm || ""}" data-sex="${esc(out.sex || "")}"> Also save ${esc(bits.join(" and "))} to my profile <small>${p?.cm || p?.sex ? `(now ${esc([p.cm && `${p.cm} cm`, p.sex].filter(Boolean).join(", "))})` : "(used for BMI and the energy estimate)"}</small></label>` : "";
}

function current() {
  const b = {};
  document.querySelectorAll("#scaleFields input[data-k]").forEach((i) => { const v = fieldValue(i.dataset.k, i.value.trim() === "" ? null : i.value); if (v != null) b[i.dataset.k] = v; });
  const w = Number($("weight").value);
  if ($("weight").value.trim() !== "" && Number.isFinite(w)) b.weight = w; else if (kept?.weight != null) b.weight = kept.weight;
  return b;
}
function paintDoubts() {
  const ul = $("scDoubts"); if (!ul) return;
  const b = current(), cm = me()?.cm ?? null, list = checkBody(b, { cm });
  const fromFat = weightFromFat(b);
  ul.innerHTML = list.map((d) => `<li>${esc(d.text)}${d.field === "weight" && fromFat && Math.abs(fromFat - (b.weight ?? 0)) > 0.3 ? ` <button type="button" class="mini" data-sc="useWeight" data-kg="${Math.round(fromFat * 10) / 10}">Use ${Math.round(fromFat * 10) / 10} kg</button>` : ""}</li>`).join("");
  ul.hidden = !list.length;
}

async function readFile() {
  const file = $("scaleFile").files[0], msg = $("scaleMsg"), bar = $("scaleBar");
  if (!file) return;
  if (busy) return;
  busy = true;
  msg.textContent = "Reading the report…";
  bar.hidden = false; bar.removeAttribute("value"); $("scalePick").disabled = true;
  try {
    const { read, by, unsure } = await readScaleReport(file, { token, scale: $("scaleSource").value, cm: me()?.cm ?? null, onProgress: (v) => {
      if (v === null) { bar.removeAttribute("value"); msg.textContent = "Gemini is reading the report…"; }
      else { bar.value = v; msg.textContent = "Reading the report on this phone. This can take a minute or two…"; }
    } });
    if (!hasNumbers(read.body)) { msg.textContent = `That doesn't look like a body composition report. Export the report from your scale's app${isPdf(file) ? "" : " (or use the PDF)"} and try again.`; return; }
    offer = read.profile;
    showScale(read.body, { fresh: true });
    if (read.body.weight != null) $("weight").value = read.body.weight;
    const dateSet = read.date && read.date <= today() && !editing();
    if (dateSet) $("date").value = read.date;
    paintDoubts();
    const n = Object.keys(read.body).filter((k) => BODY_FIELDS[k]).length;
    msg.textContent = `Read ${n} measurements${read.body.weight != null ? `, weight ${read.body.weight} kg` : ""}${dateSet ? ` on ${read.date}` : ""}${unsure ? " (check the date: the report could mean day or month first)" : ""}. Check them below, then save.${by === "phone" ? " Read on this phone: check them closely, some may be missing." : ""} The report isn't kept.`;
  } catch (e) {
    msg.textContent = /password/i.test(e?.name || e?.message || "") ? "That PDF is locked. Export it again without a password."
      : navigator.onLine ? "That report couldn't be read. Try again, or add a screenshot of it." : "Reading a report needs the internet the first time. Try again when you're online.";
  } finally { $("scaleFile").value = ""; bar.hidden = true; $("scalePick").disabled = false; busy = false; }
}

/** On save: { body } (null = no scale reading on this entry), { error }, plus `profile` to offer saving. */
export function readScaleBoxes(weight) {
  if ($("scaleFields").hidden || !kept) return { body: undefined }; // none added (a new entry keeps the day's), or taken off
  for (const i of document.querySelectorAll("#scaleFields input[data-k]")) {
    if (i.validity.badInput || (i.value.trim() !== "" && fieldValue(i.dataset.k, i.value) == null)) return { error: `Check the ${BODY_FIELDS[i.dataset.k].label.toLowerCase()} from the scale.` };
  }
  const b = current(); delete b.weight;
  if (!Object.keys(b).length) return { error: "The scale reading has no numbers left. Remove it or fill one in." };
  // The scale's own weight stays as it printed, unless the person fixed the Weight box (a misread): theirs wins.
  const scaleKg = kept.weight != null && (weight == null || Math.abs(kept.weight - weight) <= 0.1) ? kept.weight : weight;
  const body = { ...b, scale: kept.scale || "scale", by: kept.by || "typed" };
  if (scaleKg != null) body.weight = scaleKg;
  if (kept.time) body.time = kept.time;
  for (const i of document.querySelectorAll("#scaleFields input[data-seg]")) {
    const [kind,part,u] = i.dataset.seg.split("-");
    if (i.value === "" && !i.validity.badInput) continue;
    const v = Number(i.value);
    if (!(v > 0 && v < (u === "kg" ? 80 : 1000))) return { error: "Check " + SEGMENT_PARTS[part] + " " + kind + " " + (u === "kg" ? "kg" : "%") + "." };
    const group = ((body.seg ||= {})[kind] ||= {});
    (group[part] ||= {})[u] = v;
  }
  if (kept.ranges) body.ranges = kept.ranges;
  body.at = kept.at || Date.now();
  const t = $("scProfile");
  const profile = t?.checked ? { ...(t.dataset.cm ? { cm: Number(t.dataset.cm) } : {}), ...(t.dataset.sex ? { sex: t.dataset.sex } : {}) } : null;
  return { body, profile };
}

/** After the entry saved: the profile fields the person ticked (their own prefs only). */
export async function saveOffer(profile) {
  if (!profile || !Object.keys(profile).length) return null;
  try { await saveProfile({ profile }); return true; } catch (_) { return false; }
}

export const scaleBusy = () => !$("scaleFields").hidden;
