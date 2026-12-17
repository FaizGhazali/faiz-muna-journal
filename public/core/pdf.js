// pdf.js, loaded on demand (pinned, so sw.js can keep it offline). Used by Ledger's statement and payslip importers and
// Grow's scale reports. A PDF is opened on this phone and never uploaded by this file.
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs";
const PDF_WORKER = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";

export async function openLocalPdf(file, password) {
  const lib = await import(PDFJS);
  lib.GlobalWorkerOptions.workerSrc = PDF_WORKER;
  const task = lib.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    password: password || undefined,
    isEvalSupported: false,
  });
  try {
    return await task.promise;
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

/** Every page's own text, top to bottom, gaps between columns kept as three spaces (empty for a PDF of pictures). */
export async function pdfText(pdf) {
  let out = "";
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p), items = (await page.getTextContent()).items.filter((i) => i.str?.trim());
    const rows = new Map();
    for (const it of items) { const y = Math.round(it.transform[5] / 3) * 3; (rows.get(y) || rows.set(y, []).get(y)).push(it); }
    for (const [, row] of [...rows].sort((a, b) => b[0] - a[0])) out += row.sort((a, b) => a.transform[4] - b.transform[4]).map((i) => i.str.trim()).join("   ") + "\n";
  }
  return out;
}

/** Draws page `p` on a new canvas `wide` px wide (white behind it). The caller lets go of it (width = 0). */
export async function pdfPage(pdf, p, wide = 1700) {
  const page = await pdf.getPage(p), base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: wide / base.width });
  const c = document.createElement("canvas");
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: g, viewport: vp }).promise;
  return c;
}
