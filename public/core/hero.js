// The chapter hero (design studio pattern, 16 Dec 2026): one tinted lead card at the top of a journal's home.
// Its tint is the chapter's own (--chapter-soft, from #app[data-chapter]); its button is the one action colour.
// Only real numbers go in: callers pass what they already worked out, never sample values.
import { esc } from "./util.js";

// { eyebrow, title, line, action (trusted HTML: a button or link the page already handles), label (aria) }
export const heroHtml = ({ eyebrow = "", title, line = "", action = "", label = "" }) =>
  `<section class="panel c-hero" aria-label="${esc(label || title)}" data-title="${esc(label || title)}">
    <div class="c-hero-copy">
      ${eyebrow ? `<p class="c-eyebrow">${esc(eyebrow)}</p>` : ""}
      <h2>${esc(title)}</h2>
      ${line ? `<p class="c-hero-line">${esc(line)}</p>` : ""}
      ${action ? `<div class="actions">${action}</div>` : ""}
    </div>
  </section>`;
