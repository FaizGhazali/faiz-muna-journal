// Hide amounts: one switch that covers every ringgit amount on screen ("RM2,314.92" reads "RM••••"), for looking at Ledger
// with someone beside you. It only changes the words on the page, never the data or what a screen works out, so nothing
// masked can ever be saved: a screen draws as usual and an observer covers the amounts before they are painted.
// - What's covered comes from app.js (initPrivacy): `areas` always, `floating` (toasts, delete prompts) while `when()`.
// - An amount drawn without its RM ("1,240" in a chart) needs data-money on it or on its parent.
// - What someone types (inputs, textareas) is never touched.
// The choice is kept per device ("journal-hide-amounts"). It hides from eyes, it isn't a lock.
const KEY = "journal-hide-amounts";
const DOTS = "••••";
const ATTRS = ["aria-label", "title"];

/** "Left RM1,250.50 of RM4k" → "Left RM•••• of RM••••"; bare: every number in it is an amount. */
export function maskText(s, bare = false) {
  const out = s.replace(/(?<![A-Za-z])RM\s?\d[\d,]*(?:\.\d+)?k?(?![A-Za-z])/g, `RM${DOTS}`);
  return bare ? out.replace(/\d[\d,]*(?:\.\d+)?k?/g, DOTS) : out;
}

let hidden = false, areas = "", floating = "", when = () => true, watcher = null;
const texts = new WeakMap();  // text node → { was, now }
const labels = new WeakMap(); // element → { attribute: { was, now } }

export const amountsHidden = () => hidden;

const covered = (el) => !!el && (!!el.closest(areas) || (!!floating && !!el.closest(floating) && when()));
function coverText(n) {
  const el = n.parentElement;
  if (!el || el.closest("textarea, script, style") || (el.tagName === "OPTION" && !el.hasAttribute("value")) || !covered(el)) return;
  const now = maskText(n.data, !!el.closest("[data-money]"));
  if (now !== n.data) { texts.set(n, { was: n.data, now }); n.data = now; }
}
function coverLabels(el) {
  for (const a of ATTRS) {
    const was = el.getAttribute(a); if (!was || !covered(el)) continue;
    const now = maskText(was);
    if (now !== was) { labels.set(el, { ...labels.get(el), [a]: { was, now } }); el.setAttribute(a, now); }
  }
}
function showText(n) { const x = texts.get(n); if (x) { texts.delete(n); if (n.data === x.now) n.data = x.was; } }
function showLabels(el) {
  const all = labels.get(el); if (!all) return;
  labels.delete(el);
  for (const [a, x] of Object.entries(all)) if (el.getAttribute(a) === x.now) el.setAttribute(a, x.was);
}
function walk(root, onText, onEl) {
  if (root.nodeType === Node.TEXT_NODE) return onText(root);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  onEl(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) (n.nodeType === Node.TEXT_NODE ? onText : onEl)(n);
}
function changed(list) {
  for (const m of list) {
    if (m.type === "childList") m.addedNodes.forEach((n) => walk(n, coverText, coverLabels));
    else if (m.type === "characterData") coverText(m.target);
    else coverLabels(m.target);
  }
}
function apply() {
  const root = document.documentElement;
  if (hidden) {
    root.dataset.amounts = "hidden";
    walk(document.body, coverText, coverLabels);
    watcher ??= new MutationObserver(changed);
    watcher.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  } else {
    watcher?.disconnect();
    delete root.dataset.amounts;
    walk(document.body, showText, showLabels);
  }
  document.querySelectorAll("[data-amounts-toggle]").forEach((b) => b.setAttribute("aria-pressed", String(hidden)));
}
export function setAmountsHidden(on) {
  if (on === hidden) return;
  hidden = on;
  try { on ? localStorage.setItem(KEY, "1") : localStorage.removeItem(KEY); } catch (_) {}
  apply();
  dispatchEvent(new Event("amountschange"));
}

const icon = (name) => `<svg class="ico am-${name}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
/** The eye button (any number on a page; all follow the same switch). label: also in words, not only the icon. */
export const amountsButton = ({ label = false, cls = "" } = {}) =>
  `<button type="button" class="am-btn ${cls}" data-amounts-toggle aria-pressed="${hidden}"${label ? "" : ' aria-label="Hide amounts" title="Hide amounts"'}>${icon("eye")}${icon("eyeoff")}${label ? " <span>Hide amounts</span>" : ""}</button>`;

export function initPrivacy(o) {
  ({ areas, floating = "", when = () => true } = o);
  try { hidden = localStorage.getItem(KEY) === "1"; } catch (_) {}
  document.addEventListener("click", (ev) => { if (ev.target.closest?.("[data-amounts-toggle]")) setAmountsHidden(!hidden); });
  // The same switch in another tab of this browser.
  addEventListener("storage", (ev) => { if (ev.key === KEY) setAmountsHidden(ev.newValue === "1"); });
  if (hidden) apply();
}
