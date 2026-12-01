// The crochet sneak peek on the landing page, for anyone not signed in: a card per design, and a sheet with its picture,
// sizes, yarn and first rounds. The whole tutorial only opens after signing in (crochetui.js); signing in from here goes
// straight to it, because the design stays in the address (#crochet/<design id>).
import { DESIGNS, drawing } from "./designs.js";
import { yarnVars, swatch, stepHtml, lockHtml } from "./draw.js";
import { peek, versionOf } from "../../logic/crochet.js";
import { ico } from "../../core/icons.js";
import { $, esc } from "../../core/util.js";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const asked = () => DESIGNS.find((d) => d.id === /^#crochet\/([\w-]+)$/.exec(location.hash)?.[1]);

export function initPeek() {
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest?.("[data-peek]");
    if (b) openSheet(DESIGNS.find((d) => d.id === b.dataset.peek));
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
  $("crPeeks").innerHTML = DESIGNS.map(cardHtml).join("");
  const guest = DESIGNS.find((d) => d.id === "loreng-soldier"); // the picture on the sign-in's crochet guest button
  $("guestArt").style.cssText = yarnVars(guest);
  $("guestArt").innerHTML = drawing(guest, "finished", { plain: true });
  paintAsked();
}

const cardHtml = (d) => `<li><button type="button" class="cr-card" data-peek="${d.id}" aria-haspopup="dialog" style="${yarnVars(d)}">
    <span class="cr-thumb" aria-hidden="true">${drawing(d, "finished", { version: versionOf(d).id, plain: true })}</span>
    <span class="cr-txt"><b>${esc(d.name)}</b><span>${esc(d.blurb)}</span>
      <span class="cr-meta">${esc(d.level)} · ${d.versions.map((x) => esc(x.name.toLowerCase())).join(" or ")}</span>
      <span class="gtag">${ico("lock")} Sneak peek</span></span></button></li>`;

function sheetHtml(d) {
  const v = versionOf(d), p = peek(d, v.id);
  return `<div class="cr-sheet" style="${yarnVars(d)}">
    <div class="cr-shead"><div><p class="eyebrow">Crochet · sneak peek</p><h3 id="crPeekTitle">${esc(d.name)}</h3></div>
      <button type="button" class="mini" data-close>Close</button></div>
    <div class="cr-pic">${drawing(d, "finished", { version: v.id })}</div>
    <p>${esc(d.blurb)}</p>
    <dl class="cr-facts"><div><dt>Level</dt><dd>${esc(d.level)}</dd></div>${d.versions.map((x) => `<div><dt>${esc(x.name)}</dt><dd>${esc(x.size)}, ${esc(x.time)}</dd></div>`).join("")}</dl>
    <p class="cr-yarnline" aria-label="Yarn">${d.yarns.map((y) => `<span>${swatch(y)} ${esc(y.name)}</span>`).join("")}</p>
    <h4>How it starts: ${esc(p.part.name.toLowerCase())}</h4>
    <ol class="cr-rows">${p.rows.map((r) => `<li class="cr-row is-read"><div class="cr-step">${stepHtml(d, r, { version: v.id })}</div></li>`).join("")}</ol>
    ${lockHtml(d, v.id, `<button type="button" class="primary" data-signin>Sign in to see it all</button><button type="button" data-close>Not now</button>`)}
  </div>`;
}
function openSheet(d) {
  const sheet = $("crPeek");
  if (!d || sheet.open) return;
  sheet.dataset.design = d.id;
  sheet.innerHTML = sheetHtml(d);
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
  const d = asked(), el = $("loginFor");
  el.hidden = !d;
  el.innerHTML = d ? `${ico("lock")} Sign in to open the whole <b>${esc(d.name)}</b> tutorial, or <button type="button" class="link" data-peek="${d.id}">have a sneak peek</button>.` : "";
}
