// Reads a run: the watch's .fit file (readRunFile(): exact, every number and each second), or a COROS run
// picture (the long image the COROS app shares). readRunPicture() asks Gemini first, through the
// family's reader on Modal (core/reader.js, /read-run: numbers, laps and heart-rate zones), and falls back to
// reading it on this device (Tesseract + parseCoros() in logic/coros.js) when offline, in the demo, or when the
// reader says no. The picture itself is never kept anywhere: only the numbers are saved.
import { readerReady, shrinkTo, askReader } from "../../core/reader.js";
import { fromGemini, parseCoros } from "../../logic/coros.js";
import { checkRead } from "../../logic/training.js";
import { fromFit } from "../../logic/fitrun.js";

// The watch's own activity file (.fit, exported from the COROS app): read on this device, exact, no Gemini.
// accept= for the file pickers: phones often report a .fit as octet-stream, so that's allowed too.
export const FIT_ACCEPT = ".fit,.FIT,application/vnd.ant.fit,application/fit,application/octet-stream";
export async function isFitFile(file) {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  return b.length === 12 && String.fromCharCode(...b.subarray(8, 12)) === ".FIT";
}
// A .fit file or a run picture, whichever was picked → { read, by: "fit" | "gemini" | "phone", why? }.
// o.hrMax: the person's max heart rate, for working out heart-rate zones from a file (COROS writes none).
// Throws Error("not-fit") for a file that's neither a picture nor a FIT file, Error("damaged") for a broken one.
export async function readRunFile(file, o = {}) {
  if (await isFitFile(file)) {
    try { return { read: fromFit(await file.arrayBuffer(), { hrMax: o.hrMax }), by: "fit" }; } catch (e) { throw new Error(e.message === "not-fit" ? "not-fit" : "damaged"); }
  }
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif|gif)$/i.test(file.name || "")) throw new Error("not-fit");
  return readRunPicture(file, o);
}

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

// Sent to Gemini at most this wide (a COROS share is a tall screenshot: its height is left alone up to TALL).
const WIDE = 1080, TALL = 12000;
// file → { read, by: "gemini" | "phone", why? } (why = the reader's error when it fell back to the phone).
// o.token() gives the Firebase ID token (null in the demo); o.onProgress(p) gets 0..1, or null while Gemini reads.
export async function readRunPicture(file, { token, onProgress = () => {} } = {}) {
  let why = null;
  const t = readerReady() && navigator.onLine && token ? await Promise.resolve(token()).catch(() => null) : null;
  if (t) {
    try {
      onProgress(null);
      const image = await shrinkTo(file, { wide: WIDE, long: TALL, quality: 0.82 });
      let read = fromGemini((await askReader("/read-run", { image }, t)).run);
      const empty = (r) => !r.km && !r.secs && !r.hr;
      // Nothing found, or numbers that don't agree (pace vs distance and time, average over max): once more
      // with the stronger model.
      if (empty(read)) read = fromGemini((await askReader("/read-run", { image, fallback: true }, t)).run);
      else if (checkRead(read).doubtful.length) {
        const again = fromGemini((await askReader("/read-run", { image, fallback: true }, t).catch(() => ({}))).run);
        if ((again.km || again.secs) && checkRead(again).doubtful.length < checkRead(read).doubtful.length) read = again;
      }
      if (read.km || read.secs || read.hr) return { read, by: "gemini" };
      why = { status: "empty" };
    } catch (e) { why = e; }
  }
  return { read: parseCoros(await readCoros(file, onProgress)), by: "phone", why };
}
