// Draws one Fitness recap (the race bib) on a canvas: every box position, as handed over on 1 Jan 2027. Keep the coordinates.
// Nothing about the page in here. Only the last line differs from the original recap.js: it is an ES module.
// drawRecap(ctx, kind, data, art, {top, height, hints})
//   kind: "week" | "month"   art: the weekly.jpg / monthly.jpg image (1080 x 2520, the story is its middle 1920)
//   data.photos[slot] = {img, z, x, y}   z = zoom from 1, x and y = crop position 0 to 1
const RECAP = (() => {
  const L = 66, R = 551, INK = '#1a1a1a', LIME = '#aacd26', ORANGE = '#f03a06', FACE = '"Barlow Condensed"';
  const rows = [0, 1, 2];
  const week = {
    photos: Array.from({length: 7}, (_, i) => ({id: String(i), x: i % 2 ? R : L, y: 585 + (i >> 1) * 253, w: 467, h: 198})),
    text: [
      {id: 'num', x: 628, y: 296, w: 346, h: 174, size: 168, col: INK, align: 'center'},
      ...['km', 'hours', 'kcal'].map((id, j) => ({id, x: R + 196, y: 1308 + j * 74, w: 247, h: 62, size: 58, col: '#fff', align: 'center'}))
    ]
  };
  const month = {
    photos: [{id: 'best', x: L, y: 585, w: 467, h: 486},
      ...[0, 1, 2, 3].map(i => ({id: String(i), x: R + i % 2 * 242, y: 585 + (i >> 1) * 307, w: 225, h: 249}))],
    text: [
      {id: 'name', x: 664, y: 296, w: 312, h: 176, size: 168, col: INK, align: 'center'},
      {id: 'win', x: L + 14, y: 1073, w: 439, h: 66, size: 56, col: '#fff', align: 'center'},
      ...['km', 'hours', 'kcal'].map((id, j) => ({id, x: L + 164, y: 1220 + j * 67, w: 166, h: 52, size: 50, col: '#fff', align: 'center'})),
      ...['vkm', 'vhours', 'vkcal'].map((id, j) => ({id, x: L + 356, y: 1224 + j * 67, w: 85, h: 52, size: 38, col: LIME, align: 'center'})),
      {id: 'goal', x: 480, y: 1459, w: 498, h: 68, size: 58, col: INK, align: 'left'}
    ],
    day: n => ({x: R + 18 + (n - 1) % 7 * 62, y: 1219 + Math.floor((n - 1) / 7) * 40, w: 57, h: 35})
  };
  // Shrinks the lettering until it fits its space
  function fit(c, t, b) {
    if (!t) return;
    let s = b.size;
    c.font = `italic 900 ${s}px ${FACE}`;
    const w = c.measureText(t).width;
    if (w > b.w) c.font = `italic 900 ${s = s * b.w / w}px ${FACE}`;
    c.fillStyle = b.col; c.textAlign = b.align; c.textBaseline = 'alphabetic';
    c.fillText(t, b.align === 'left' ? b.x : b.x + b.w / 2, b.y + b.h / 2 + s * .35);
  }
  // Fills the box with the photo, cropping what does not fit
  function photo(c, p, b) {
    const k = Math.max(b.w / p.img.width, b.h / p.img.height) * (p.z || 1), sw = b.w / k, sh = b.h / k;
    c.drawImage(p.img, (p.img.width - sw) * (p.x ?? .5), (p.img.height - sh) * (p.y ?? .4), sw, sh, b.x, b.y, b.w, b.h);
  }
  function draw(c, kind, data, art, {top = 0, height = 1920, hints = false} = {}) {
    const k = kind === 'week' ? week : month;
    c.save(); c.translate(0, top);
    c.fillStyle = '#1d1d1f'; c.fillRect(0, -top, 1080, height);
    c.drawImage(art, 0, -300);
    for (const b of k.photos) {
      const p = data.photos[b.id];
      if (p?.img) photo(c, p, b);
      else if (data.rest?.[b.id]) fit(c, 'REST', {...b, size: 92, col: '#8d8d8d', align: 'center'});
      else if (hints) { c.fillStyle = '#8d8d8d'; const x = b.x + b.w / 2, y = b.y + b.h / 2; c.fillRect(x - 24, y - 4, 48, 8); c.fillRect(x - 4, y - 24, 8, 48); }
    }
    for (const b of k.text) fit(c, String(data[b.id] ?? ''), b);
    if (kind === 'month') for (let n = 1; n <= data.length; n++) {
      const b = k.day(n), on = data.days.has(n);
      c.fillStyle = on ? ORANGE : '#cecece'; c.fillRect(b.x, b.y, b.w, b.h);
      c.strokeStyle = on ? '#b92c04' : '#787878'; c.lineWidth = 1; c.strokeRect(b.x + .5, b.y + .5, b.w - 1, b.h - 1);
      c.font = `700 28px ${FACE}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = on ? '#fff' : '#202020';
      c.fillText(n, b.x + b.w / 2, b.y + 27);
    }
    c.restore();
  }
  return {draw, photo, week, month};
})();
export default RECAP;
