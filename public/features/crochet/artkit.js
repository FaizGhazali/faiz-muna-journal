// What every design's drawings share: one line style, the <svg> wrapper and stitch textures. Pure strings, no DOM.
// Yarn colours come from the design through --y-<yarn id> (set on the page), words and lines from the app's theme.

let n = 0;
/** A new id for one drawing, so two on one page never share a clip or a pattern. */
export const uid = () => `cr${++n}`;

export const LINE = `stroke="var(--cr-line)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
export const svg = (box, label, body, cls = "") => `<svg class="cr-art${cls ? ` ${cls}` : ""}" viewBox="${box}" role="img" aria-label="${label}">${body}</svg>`;

// Rows of little v stitches to lay over a colour: dark ones (-v) for light yarn, light ones (-w) for dark yarn.
export const stitchDefs = (id) => `<pattern id="${id}-v" width="16" height="13" patternUnits="userSpaceOnUse"><path d="M1.5 3l6.5 7 6.5-7" fill="none" stroke="#000" stroke-opacity=".1" stroke-width="2.4" stroke-linecap="round"/></pattern>
  <pattern id="${id}-w" width="13" height="11" patternUnits="userSpaceOnUse"><path d="M1.5 2.5l5 5.5 5-5.5" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="2" stroke-linecap="round"/></pattern>`;

// One tile of a mixed yarn, in stitches: 16 x 13 each, the same size as the v above, so a patch's edge follows the stitches.
const ACROSS = 11, DOWN = 9, W = 16, H = 13, DIP = 7;
/** A yarn with several colours in it (`mix`), worked up: short runs of each, row after row. Patterns `${id}-m`, and `${id}-n`, the same moved along. */
export function mixDef(id, yarn) {
  let seed = 11, turn = 0, out = "";
  const rnd = (to) => { seed = (seed * 16807) % 2147483647; return seed % to; };
  const patch = (x, y, len, k) => `<path d="M${x} ${y}${`l${W / 2} ${DIP} ${W / 2}-${DIP}`.repeat(len)}v${H}${`l-${W / 2} ${DIP}-${W / 2}-${DIP}`.repeat(len)}z" fill="var(--y-${yarn.id}-${k + 1})"/>`;
  for (let r = 0; r < DOWN; r++) {
    for (let x = rnd(ACROSS), left = ACROSS; left > 0;) {
      const main = turn++ % 2 === 0, len = Math.min(left, main ? 1 + rnd(3) : 2 + rnd(3)), k = main ? 0 : 1 + rnd(yarn.mix.length - 1); // the main colour comes back every other run
      // A patch that runs off one side is drawn again on the other (and the last row above the first), so the tile has no seam.
      if (k) for (const dx of [0, -ACROSS]) for (const dy of r === DOWN - 1 ? [0, -DOWN] : [0]) if (x + dx < ACROSS && x + dx + len > 0) out += patch((x + dx) * W, (r + dy) * H, len, k);
      x += len; left -= len;
    }
  }
  return `<pattern id="${id}-m" width="${ACROSS * W}" height="${DOWN * H}" patternUnits="userSpaceOnUse"><rect width="${ACROSS * W}" height="${DOWN * H}" fill="var(--y-${yarn.id}-1)"/>${out}</pattern>
    <pattern id="${id}-n" href="#${id}-m" patternTransform="translate(${3 * W} ${4 * H})"/>`;
}
