// Reads the text out of a COROS run picture (the long image the COROS app shares), on this device.
// The numbers are picked out by parseCoros() in logic/coros.js. The entry form may keep the picture in the
// person's OneDrive (runPlan() in logic/docs.js); it never goes to Firestore.

const MIN_W = 240; // narrower can't be read (a 265 px wide share still reads: it's drawn up to 1200 px)
// Text reader (Tesseract). Loaded only when a picture is added. The version is pinned so sw.js can keep it offline.
const READER = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js";

async function decode(file) {
  if (window.createImageBitmap) { try { return await createImageBitmap(file); } catch (_) {} }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

// Turns the picture into text, a screenful at a time. onProgress gets 0..1.
export async function readCoros(file, onProgress = () => {}) {
  const img = await decode(file);
  const w = img.width, h = img.height;
  if (w < MIN_W || h < w) throw new Error("small");
  const lib = await import(READER), { createWorker } = lib.default || lib;
  const worker = await createWorker("eng");
  try {
    await worker.setParameters({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1" }); // read straight across each row
    const scale = w < 1000 ? 1200 / w : w > 1600 ? 1600 / w : 1;
    const STRIP = Math.round(1500 / scale), OVERLAP = Math.round(140 / scale);
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
    let text = "";
    for (let y = 0; y < h; y += STRIP - OVERLAP) {
      const sh = Math.min(STRIP, h - y);
      canvas.width = Math.round(w * scale); canvas.height = Math.round(sh * scale);
      ctx.drawImage(img, 0, y, w, sh, 0, 0, canvas.width, canvas.height);
      // COROS is bright text (white, orange, green) on black. The reader wants dark on white.
      const px = ctx.getImageData(0, 0, canvas.width, canvas.height), a = px.data;
      for (let i = 0; i < a.length; i += 4) { const v = 255 - Math.max(a[i], a[i + 1], a[i + 2]); a[i] = a[i + 1] = a[i + 2] = v; }
      ctx.putImageData(px, 0, 0);
      text += (await worker.recognize(canvas)).data.text + "\n";
      onProgress(Math.min(1, (y + sh) / h));
      if (y + sh >= h) break;
    }
    canvas.width = canvas.height = 0; // let go of the picture
    return text;
  } finally {
    img.close?.();
    await worker.terminate();
  }
}
