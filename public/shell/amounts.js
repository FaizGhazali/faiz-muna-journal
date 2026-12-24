// "Choose what stays visible": the pop-up behind the sliders button beside Hide amounts (and in Settings). One switch per
// kind of amount (logic/amounts.js); each tap applies at once under the sheet and turns hiding on, so its effect shows.
import { esc } from "../core/util.js";
import { ico } from "../core/icons.js";
import { amountsButton, amountsHidden, shownKinds, setShownKinds, setAmountsHidden } from "../core/privacy.js";
import { KINDS, cleanShown, shownText } from "../logic/amounts.js";

let sheet = null;
export const chooseButton = (cls = "") => `<button type="button" class="am-btn am-icon ${cls}" data-amounts-choose aria-haspopup="dialog" aria-label="Choose which amounts to hide" title="Choose which amounts to hide">${ico("sliders")}</button>`;

function paint() {
  const shown = shownKinds(), at = document.activeElement?.dataset?.amKind, top = sheet.querySelector(".am-list")?.scrollTop ?? 0;
  sheet.innerHTML = `<div class="gsin am-sheet">
    <div class="mhead"><h2 id="amTitle" tabindex="-1">Choose what to hide</h2><button type="button" class="mini" data-am="close">Close</button></div>
    <p class="note">Tap a line to hide or show it. Kept on this phone.</p>
    <div class="am-list" role="group" aria-labelledby="amTitle">${KINDS.map((k) => {
      const on = shown.includes(k.id);
      return `<button type="button" class="am-kind" data-am-kind="${k.id}" aria-pressed="${!on}" aria-label="Hide ${esc(k.name)}"><span><b>${esc(k.name)}</b><small>${esc(k.about)}</small></span>
        <span class="am-state">${ico(on ? "eye" : "eyeoff")} ${on ? "Shown" : "Hidden"}</span></button>`;
    }).join("")}</div>
    <p class="note" role="status">${amountsHidden() ? `${shownText(shown)}.` : "Hide amounts is off, so everything shows. Tap a line or the button to turn it on."}</p>
    <div class="actions">${amountsButton({ label: true })}${shown.length ? `<button type="button" data-am="all">Hide all</button>` : ""}</div></div>`;
  sheet.querySelector(".am-list").scrollTop = top;
  if (at) sheet.querySelector(`[data-am-kind="${at}"]`)?.focus({ preventScroll: true });
}
function choose(list) { setShownKinds(cleanShown(list)); setAmountsHidden(true); paint(); }

function open(from) {
  if (!sheet) {
    sheet = document.createElement("dialog");
    sheet.className = "gsheet"; sheet.id = "amSheet"; sheet.setAttribute("aria-labelledby", "amTitle");
    document.body.append(sheet);
    sheet.addEventListener("click", (ev) => {
      if (ev.target === sheet || ev.target.closest('[data-am="close"]')) return sheet.close();
      if (ev.target.closest('[data-am="all"]')) { choose([]); sheet.querySelector("h2").focus(); return; }
      const id = ev.target.closest("[data-am-kind]")?.dataset.amKind; if (!id) return;
      const shown = shownKinds();
      choose(shown.includes(id) ? shown.filter((x) => x !== id) : [...shown, id]);
    });
    sheet.addEventListener("close", () => { if (sheet.from?.isConnected) sheet.from.focus({ preventScroll: true }); });
  }
  sheet.from = from;
  paint(); sheet.showModal();
  sheet.querySelector("h2").focus({ preventScroll: true });
}

export function initAmounts() {
  document.addEventListener("click", (ev) => { const b = ev.target.closest?.("[data-amounts-choose]"); if (b) open(b); });
  addEventListener("amountschange", () => {
    if (!sheet?.open) return;
    const eye = document.activeElement?.hasAttribute?.("data-amounts-toggle");
    paint(); if (eye) sheet.querySelector("[data-amounts-toggle]").focus();
  });
}
