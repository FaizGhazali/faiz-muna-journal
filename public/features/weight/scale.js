// Reads a smart scale's body composition report (a PDF the scale's app exports, or a screenshot of it) for the weight
// form. readScaleReport() asks Gemini first, through the family's reader on Modal (core/reader.js, /read-scale: any
// brand, straight into logic/body.js's names), and falls back to this phone when offline, in the demo, or when the
// reader says no: the PDF's own words if it has any, else the phone's text reader (Tesseract) on each page, then the
// scale's adapter (logic/scales/). The report itself is never kept anywhere: only the numbers are saved.
import { readerReady, shrinkTo, askReader } from "../../core/reader.js";
import { openLocalPdf, pdfText, pdfPage } from "../../core/pdf.js";
import { fromGemini, readScaleText } from "../../logic/scales/index.js";
import { fromScaleRead, checkBody } from "../../logic/body.js";

// Text reader (Tesseract), loaded only when it's needed. The same pinned version as the COROS reader (sw.js keeps it).
const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js";
const PDF_BYTES = 3_900_000; // what the reader takes; a bigger PDF is read on the phone
const PAGE_W = 1700, STRIP = 1500, OVERLAP = 140; // Arboleaf's pages are 1710 px wide pictures
export const isPdf = (file) => file?.type === "application/pdf" || /\.pdf$/i.test(file?.name || "");

const b64 = async (file) => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// Doubts about the arithmetic (not "no weight"), which a second, stronger read may clear.
const mathDoubts = (body, cm) => checkBody(body, { cm }).filter((d) => d.field !== "weight" || body.weight != null).length;

/**
 * file → { read: fromScaleRead() result, by: "gemini" | "phone", why? }. o.token() gives the Firebase ID token (null in
 * the demo), o.scale = the scale picked in the form (helps the phone pick its adapter), o.cm = the person's height,
 * o.onProgress(p) gets 0..1 while the phone reads, or null while Gemini reads.
 */
export { phoneText }; // for checking a report on this phone
export async function readScaleReport(file, { token, scale = null, cm = null, onProgress = () => {}, now = Date.now() } = {}) {
  let why = null;
  const pdf = isPdf(file);
  const t = readerReady() && navigator.onLine && token ? await Promise.resolve(token()).catch(() => null) : null;
  if (t && (!pdf || file.size <= PDF_BYTES)) {
    try {
      onProgress(null);
      const doc = pdf ? await b64(file) : await shrinkTo(file, { wide: 1400, long: 9000, quality: 0.85 });
      const ask = async (fallback) => fromScaleRead(fromGemini((await askReader("/read-scale", { doc, ...(fallback ? { fallback } : {}) }, t)).scale), { by: "gemini", now });
      let read = await ask(false);
      if (!read.body.weight || mathDoubts(read.body, cm)) { // nothing, or numbers that don't agree: once more, stronger
        const again = await ask(true).catch(() => null);
        if (again && (Object.keys(again.body).length > Object.keys(read.body).length || mathDoubts(again.body, cm) < mathDoubts(read.body, cm))) read = again;
      }
      if (Object.keys(read.body).length) return { read, by: "gemini" };
      why = { status: "empty" };
    } catch (e) { why = e; }
  }
  const text = await phoneText(file, onProgress);
  const found = readScaleText(text, scale);
  return { read: found ? fromScaleRead(found.read, { by: "phone", scale: found.scale, now }) : { body: {}, profile: {}, dropped: [] }, by: "phone", why, unsure: found?.read.dateUnsure };
}

// The report's words on this phone: a PDF's own text when it has some, else every page (or the picture) read in strips.
async function phoneText(file, onProgress) {
  if (isPdf(file)) {
    const pdf = await openLocalPdf(file);
    try {
      const own = await pdfText(pdf);
      if (own.replace(/\s/g, "").length > 200) return own;
      const pages = [];
      for (let p = 1; p <= pdf.numPages; p++) pages.push(await pdfPage(pdf, p, PAGE_W));
      return await ocr(pages, onProgress);
    } finally { pdf.destroy?.(); }
  }
  const bmp = await createImageBitmap(file);
  const c = document.createElement("canvas"), k = Math.min(2, PAGE_W / bmp.width);
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d", { willReadFrequently: true }).drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return ocr([c], onProgress);
}

// Black text on white reads best: anything lighter than mid-grey (coloured table headers, bar charts) becomes white.
async function ocr(canvases, onProgress) {
  const lib = await import(TESSERACT), { createWorker } = lib.default || lib;
  const worker = await createWorker("eng");
  const total = canvases.reduce((a, c) => a + c.height, 0);
  let done = 0, text = "";
  try {
    await worker.setParameters({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1" }); // straight across each row
    const strip = document.createElement("canvas"), g = strip.getContext("2d", { willReadFrequently: true });
    for (const c of canvases) {
      for (let y = 0; y < c.height; y += STRIP - OVERLAP) {
        const h = Math.min(STRIP, c.height - y);
        strip.width = c.width; strip.height = h;
        g.drawImage(c, 0, y, c.width, h, 0, 0, c.width, h);
        const px = g.getImageData(0, 0, c.width, h), a = px.data;
        for (let i = 0; i < a.length; i += 4) { const v = 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2] < 150 ? 0 : 255; a[i] = a[i + 1] = a[i + 2] = v; }
        g.putImageData(px, 0, 0);
        text += (await worker.recognize(strip)).data.text + "\n";
        onProgress(Math.min(1, (done + y + h) / total));
        if (y + h >= c.height) break;
      }
      done += c.height;
      c.width = c.height = 0; // let go of the page
    }
    strip.width = strip.height = 0;
    return text;
  } finally { await worker.terminate(); }
}
