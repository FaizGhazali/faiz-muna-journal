// The on-device text reader (Tesseract), loaded only when something has to be read from a picture: a scale report, or a
// statement PDF that is only pictures. Nothing is uploaded. Pinned, so sw.js can keep it offline.
import { pdfPage } from "./pdf.js";

const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js";

/** A worker that reads straight across each row, keeping the gaps between columns. The caller terminates it. */
export async function textWorker() {
  const lib = await import(TESSERACT), { createWorker } = lib.default || lib;
  const worker = await createWorker("eng");
  await worker.setParameters({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1" });
  return worker;
}

/**
 * Reads a PDF's pages as pictures, one at a time (a phone can't hold them all). onPage(p, total) before each page;
 * done(text) → true stops early; alive() → false gives up (returns null).
 */
export async function readPdfPages(pdf, { width, max = 12, onPage = () => {}, done = () => false, alive = () => true }) {
  const worker = await textWorker(), total = Math.min(pdf.numPages, max);
  let text = "";
  try {
    for (let p = 1; p <= total; p++) {
      if (!alive()) return null;
      onPage(p, total);
      const c = await pdfPage(pdf, p, width);
      const t = (await worker.recognize(c)).data.text;
      c.width = c.height = 0; // let go of the page
      text += t + "\n";
      if (done(t)) break;
    }
    return alive() ? text : null;
  } finally { await worker.terminate(); }
}
