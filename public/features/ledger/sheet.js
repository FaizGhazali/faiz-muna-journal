// One sheet (#lxSheet) for Ledger's newer forms: Add account, Transfer, Check balances, Fix a difference, an account's
// details, matching an adjustment, a goal, a withdrawal and linking it. Each form is a module's own (data-x on its root);
// this only opens, swaps and closes it, and gives focus back to whatever opened it.
import { $ } from "../../core/util.js";
import { amountsButton } from "../../core/privacy.js";

let opener = null, onClose = null, owner = "", hint = () => "";
/** A walkthrough step waiting on a sheet shows its hint at the top of it (guide.js sets this). */
export const setHint = (fn) => { hint = fn; };
const el = () => $("lxSheet");

/** Puts `html` in the sheet for module `x` and opens it (or swaps what's in it). close: runs once when it closes. */
export function openSheet(x, html, { close = null, focus = null } = {}) {
  const d = el(); if (!d) return null;
  if (!d.open) { opener = document.activeElement; d.showModal(); }
  owner = x; onClose = close;
  d.innerHTML = `<div class="gsin lx" data-x="${x}">${hint()}${html}</div>`;
  const f = focus ? d.querySelector(focus) : d.querySelector("h2");
  if (f) { if (f.tagName === "H2") f.tabIndex = -1; f.focus({ preventScroll: true }); }
  return d;
}
export const sheetOwner = () => (el()?.open ? owner : "");
export const sheetBody = () => el()?.querySelector(".lx") ?? null;
export function closeSheet() {
  const d = el(); if (!d?.open) return;
  d.close();
}
export function initSheet() {
  const d = el(); if (!d || d.dataset.wired) return;
  d.dataset.wired = "1";
  d.addEventListener("close", () => {
    const fn = onClose; onClose = null; owner = ""; d.innerHTML = "";
    fn?.();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  });
  d.addEventListener("click", (ev) => { if (ev.target === d || ev.target.closest("[data-lxclose]")) closeSheet(); });
}
/** The header every sheet starts with: its title and Close. */
export const sheetHead = (title, id = "lxTitle") => `<div class="mhead"><h2 id="${id}">${title}</h2>${amountsButton({ cls: "am-icon" })}<button type="button" class="mini" data-lxclose>Close</button></div>`;
