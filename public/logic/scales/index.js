// The smart scales the journal knows. Each adapter exports { id, name, detect(text), parse(text) → logic/body.js read }.
// To add a scale: write logic/scales/<brand>.js (labels and anything special about its report), add it to SCALES, add it
// to SHELL in sw.js, and add a test with its real reader output. Gemini reads any scale without an adapter; an adapter
// is only needed for reading on the phone (offline, the demo, or when the reader says no). Pure.
import * as arboleaf from "./arboleaf.js";

export const SCALES = [arboleaf];
export const scaleById = (id) => SCALES.find((s) => s.id === id) || null;
export const scaleName = (id) => scaleById(id)?.name || (id && id !== "scale" ? id[0].toUpperCase() + id.slice(1) : "Smart scale");

/** The reader's answer (/read-scale on modal/receipt_reader.py) → the same read an adapter gives. */
export function fromGemini(a = {}) {
  const brand = String(a?.scale || "").toLowerCase().replace(/[^a-z0-9-]/g, "");
  return { scale: brand === "yolanda" ? "arboleaf" : brand || "scale", date: a?.date ?? null, time: a?.time ?? null,
    profile: { age: a?.age ?? undefined, sex: a?.sex ?? undefined, cm: a?.height_cm ?? undefined },
    values: Array.isArray(a?.values) ? a.values : [], segments: Array.isArray(a?.segments) ? a.segments : [] };
}

/** A report's words → { read, scale } with the adapter that recognises it (or the one picked, `prefer`), else null. */
export function readScaleText(text, prefer = null) {
  const order = [scaleById(prefer), ...SCALES].filter(Boolean);
  for (const s of order) { const read = s.parse(text); if (read && read.values.length) return { read, scale: s.id }; }
  return null;
}
