// The way through Dearly's own pages (year → June → 7 June → its entry → back again): remembers where each page was
// scrolled and what had the focus, and puts both back when someone returns. In memory, this tab only. Moves to another
// journal are core/returnto.js's; this only restores pages in the diary area (#diary, #mood).
import { areaOf } from "../../logic/places.js";

const MAX = 40;
let stack = [], swapping = false, wanted = null; // stack: [{ hash, y, focus }], the page on screen last

const now = () => location.hash || "#";
const top = () => stack[stack.length - 1];
// How to find the same control again after a redraw: its id, its address, or its data-* action.
const q = (v) => CSS.escape(v);
export function keyOf(el) {
  if (!el || el === document.body || !el.closest) return null;
  const b = el.closest("a[href], button, input, select, textarea, summary"); if (!b) return null;
  if (b.id) return `#${q(b.id)}`;
  const at = [...b.attributes].filter((a) => a.name === "href" || (a.name.startsWith("data-") && a.value)).map((a) => `[${a.name}="${q(a.value)}"]`).join("");
  return at ? b.tagName.toLowerCase() + at : null;
}
/** Runs a redraw of `host` and gives the focus back to the same control if the redraw took it away. */
export function keepFocus(host, draw) {
  const el = document.activeElement, key = host.contains(el) ? keyOf(el) : null;
  draw();
  if (key && document.activeElement !== el) host.querySelector(key)?.focus({ preventScroll: true });
}

export function initTrail() {
  stack = [{ hash: now(), y: 0, focus: null }];
  // While a page is on screen its place is kept up to date; once the address has moved on, it's left as it was.
  addEventListener("scroll", () => { if (top().hash === now()) top().y = scrollY; }, { passive: true });
  document.addEventListener("click", (ev) => { if (top().hash === now()) { top().y = scrollY; top().focus = keyOf(ev.target) || top().focus; } }, true);
  addEventListener("hashchange", () => {
    const h = now(); if (top().hash === h) return;
    const back = !swapping && stack.length > 1 && stack[stack.length - 2].hash === h;
    if (back) { stack.pop(); if (areaOf(h) === "diary") restore(top()); }
    else if (swapping) stack[stack.length - 1] = { hash: h, y: scrollY, focus: null };
    else { stack.push({ hash: h, y: 0, focus: null }); if (stack.length > MAX) stack.shift(); if (areaOf(h) === "diary") scrollTo(0, 0); }
    swapping = false;
  });
}
// After the page has been drawn (and once more a moment later, for lists that fill in), unless they've moved on.
function restore(t) {
  wanted = t;
  const y = t.y, go = () => { if (wanted === t && top() === t) scrollTo(0, y); };
  const focus = () => { if (t.focus && top() === t) document.querySelector(`#diary:not([hidden]) ${t.focus}, #mood:not([hidden]) ${t.focus}, #dyTabs ${t.focus}`)?.focus({ preventScroll: true }); };
  requestAnimationFrame(() => requestAnimationFrame(() => {
    go();
    focus();
  }));
  setTimeout(() => { if (Math.abs(scrollY - y) < 200) go(); if (document.activeElement === document.body) focus(); wanted = null; }, 200);
}

/** The page before this one, or "". */
export const cameFrom = () => stack[stack.length - 2]?.hash || "";
/** Go to `hash` in place of this page, so Back skips it (switching week / month, a saved draft → its entry). */
export function swapTo(hash) { if (now() === hash) return; swapping = true; location.replace(hash); }
/** Back to where they came from when that was one of Dearly's own pages (`ok(hash)`), else to `fallback`. */
export function goBack(fallback, ok = (h) => areaOf(h) === "diary") {
  const from = cameFrom();
  if (!from || !ok(from)) { swapTo(fallback); return; }
  history.back();
  setTimeout(() => { if (now() !== from && top()?.hash === now()) swapTo(from); }, 400); // the browser's history said otherwise
}
