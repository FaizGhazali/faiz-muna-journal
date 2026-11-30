// The crochet sneak peek on the landing page, for anyone not signed in: a card per design, and a sheet with its picture,
// sizes, yarn and first rounds (peeks.js, the only part of a design that's public). The whole tutorial is in the private
// database and opens after signing in (crochetui.js); signing in from here goes straight to it, because the design stays
// in the address (#crochet/<design id>).
import { PEEKS } from "./peeks.js";
import { drawing, yarnVars, swatch, cardBody, firstRows, lockHtml, FAMILY_ONLY } from "./draw.js";
import { versionOf } from "../../logic/crochet.js";
import { ico } from "../../core/icons.js";
import { $, esc } from "../../core/util.js";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const asked = () => PEEKS.find((p) => p.id === /^#crochet\/([\w-]+)$/.exec(location.hash)?.[1]);

export function initPeek() {
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest?.("[data-peek]");
    if (b) openSheet(PEEKS.find((p) => p.id === b.dataset.peek));
  });
  const sheet = $("crPeek");
  sheet.addEventListener("click", (ev) => {
    if (ev.target === sheet || ev.target.closest("[data-close]")) sheet.close(); // tap outside closes
    else if (ev.target.closest("[data-signin]")) toSignIn(sheet.dataset.design);
  });
  addEventListener("hashchange", () => { if (!$("login").hidden) paintAsked(); });
}

// Called when nobody is signed in.
export function showPeek() {
  $("crPeeks").innerHTML = PEEKS.map((p) => `<li><button type="button" class="cr-card" data-peek="${p.id}" aria-haspopup="dialog" style="${yarnVars(p)}">${cardBody(p, `${ico("lock")} Sneak peek`)}</button></li>`).join("");
  paintAsked();
}

function sheetHtml(p) {
  const v = versionOf(p);
  return `<div class="cr-sheet" style="${yarnVars(p)}">
    <div class="cr-shead"><div><p class="eyebrow">Crochet · sneak peek</p><h3 id="crPeekTitle">${esc(p.name)}</h3></div>
      <button type="button" class="mini" data-close>Close</button></div>
    <div class="cr-pic">${drawing(p, "finished", v.id)}</div>
    <p>${esc(p.blurb)}</p>
    <dl class="cr-facts"><div><dt>Level</dt><dd>${esc(p.level)}</dd></div>${p.versions.map((x) => `<div><dt>${esc(x.name)}</dt><dd>${esc(x.size)}, ${esc(x.time)}</dd></div>`).join("")}</dl>
    <p class="cr-yarnline" aria-label="Yarn">${p.yarns.map((y) => `<span>${swatch(y)} ${esc(y.name)}</span>`).join("")}</p>
    <h4>How it starts: ${esc(v.first.name.toLowerCase())}</h4>
    ${firstRows(p, v)}
    ${lockHtml(v, { title: "Sign in to see the whole tutorial", buttons: `<button type="button" class="primary" data-signin>Sign in to see it all</button><button type="button" data-close>Not now</button>`, note: FAMILY_ONLY })}
  </div>`;
}
function openSheet(p) {
  const sheet = $("crPeek");
  if (!p || sheet.open) return;
  sheet.dataset.design = p.id;
  sheet.innerHTML = sheetHtml(p);
  sheet.showModal();
  sheet.scrollTop = 0;
}

function toSignIn(id) {
  $("crPeek").close();
  history.replaceState(null, "", `#crochet/${id}`);
  paintAsked();
  scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
  setTimeout(() => $("password").focus({ preventScroll: true }), reduced() ? 0 : 500);
}
// In the sign-in form: which tutorial opens after signing in.
function paintAsked() {
  const p = asked(), el = $("loginFor");
  el.hidden = !p;
  el.innerHTML = p ? `${ico("lock")} Sign in to open the whole <b>${esc(p.name)}</b> tutorial, or <button type="button" class="link" data-peek="${p.id}">have a sneak peek</button>.` : "";
}
