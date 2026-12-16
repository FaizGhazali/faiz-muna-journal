import { ico } from "../core/icons.js";
// Day / night switch (.theme buttons). With no saved choice ("journal-theme") the app follows the phone's own setting.
// The inline script in index.html applies the saved choice before the page paints.
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => (document.documentElement.dataset.theme || (darkQuery.matches ? "dark" : "light")) === "dark";
let show = () => {};
// "auto" (follow the phone), "light" or "dark": what Settings shows and sets.
export const themeChoice = () => document.documentElement.dataset.theme || "auto";
export function setTheme(c) {
  if (c === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = c;
  try { c === "auto" ? localStorage.removeItem("journal-theme") : localStorage.setItem("journal-theme", c); } catch (_) {}
  show();
}
export function initTheme() {
  const buttons = document.querySelectorAll(".theme");
  show = () => buttons.forEach((b) => { b.innerHTML = isDark() ? `${ico("sun")} Day` : `${ico("moon")} Night`; b.setAttribute("aria-label", isDark() ? "Switch to day mode" : "Switch to night mode"); });
  buttons.forEach((b) => b.addEventListener("click", () => {
    setTheme(isDark() ? "light" : "dark");
  }));
  darkQuery.addEventListener("change", show);
  show();
}
