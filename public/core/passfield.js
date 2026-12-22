// Show / hide for a password field: <div class="pwbox"><input type="password" id="x"><button type="button" data-eye="x"></button></div>.
// It hides again when the form is sent, so a password never stays on screen.
import { ico } from "./icons.js";
import { $ } from "./util.js";

export function initPassFields() {
  document.querySelectorAll("[data-eye]").forEach((b) => {
    const input = $(b.dataset.eye);
    const set = (on) => { input.type = on ? "text" : "password"; b.setAttribute("aria-pressed", on); b.setAttribute("aria-label", on ? "Hide password" : "Show password"); };
    b.innerHTML = ico("eye");
    b.addEventListener("pointerdown", (ev) => ev.preventDefault()); // keep the phone keyboard up
    b.addEventListener("click", () => set(input.type === "password"));
    input.form.addEventListener("submit", () => set(false));
    set(false);
  });
}
