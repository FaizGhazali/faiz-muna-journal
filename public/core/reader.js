// The family's picture reader on Modal (modal/receipt_reader.py): Gemini reads a picture or PDF into JSON.
// Used by Stocky (receipts), Income (payslips) and Running (COROS run pictures). Only a signed-in family member
// gets through (Firebase ID token); nothing is stored there, the picture only passes through.
// Knows nothing about any journal: each caller sends its own path and reads its own answer.

// The address `modal deploy modal/receipt_reader.py` prints. Empty = every reader button is hidden.
export const READER_URL = "https://faizghazali21--receipt-reader-web.us-east.modal.run";
export const readerReady = () => /^(https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)?\.modal\.run|http:\/\/localhost:\d+)\/?$/.test(READER_URL);

// A picture (File / Blob) → JPEG as base64 (no data: prefix), shrunk so its long side is at most `long` px and
// its width at most `wide` px (a tall screenshot is kept readable by limiting the width, not the height).
export async function shrinkTo(file, { long = Infinity, wide = Infinity, quality = 0.85 } = {}) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, long / Math.max(bmp.width, bmp.height), wide / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const url = c.toDataURL("image/jpeg", quality);
  c.width = c.height = 0; // let go of the picture
  return url.slice(url.indexOf(",") + 1);
}

// POST to one of the reader's paths; throws an Error with `status` when it says no.
export async function askReader(path, body, token, signal) {
  const r = await fetch(READER_URL.replace(/\/$/, "") + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!r.ok) throw Object.assign(new Error(`reader-${r.status}`), { status: r.status });
  return r.json();
}
