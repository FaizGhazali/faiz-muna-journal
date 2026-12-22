// Original 64-unit silhouettes. One sprite for the board, player markers and captured pieces.
const base = '<path d="M14 49Q32 46 50 49L54 55Q55 58 51 58H13Q9 58 10 55Z"/>';
const band = '<path class="detail" d="M18 48Q32 46 46 48"/>';
const shapes = {
  p: `<path d="M22 30a10 10 0 0 1-2-6 12 12 0 0 1 24 0 10 10 0 0 1-2 6l2 3q1 3-4 4 1 8 8 13l3 5q1 3-3 3H16q-4 0-3-3l3-5q7-5 8-13-5-1-4-4Z"/>
      <path class="detail" d="M24 37q8-1 16 0M17 50q15-3 30 0"/>`,
  r: `<path d="M12 9h9v8h6V9h10v8h6V9h9v15l-6 5 1 15 4 5H13l4-5 1-15-6-5Z"/>
      <path class="detail" d="M13 24h38M18 29h28M17 44h30"/>${base}${band}`,
  n: `<path d="M20 49c1-8 12-11 13-21l-6 4-7 2-5 6-8-6 8-15 7-6 1-8q5 1 9 6 19 2 22 21l-2-2q3 8 2 15l-3-2v7Z"/>
      <path class="detail" d="M33 16q14 6 13 27M33 28l1-4m-21 8 1-2"/>
      <path class="solid" d="m20 22 6-4q-1 7-6 4"/>${base}${band}`,
  b: `<circle cx="32" cy="9" r="5"/><path d="M19 49q6-6 3-12C10 26 26 17 32 11c6 6 22 15 10 26q-3 6 3 12Z"/>
      <path class="detail" d="M38 17 30 28m-8 9q10-2 20 0m-19 5q9-2 18 0"/>
      <path d="M32 46q7 5 18 3l7 7q-13 6-25 0-12 6-25 0l7-7q11 2 18-3Z"/>`,
  q: `<path d="m9 21 13 10-2-16 9 15 3-20 3 20 9-15-2 16 13-10-9 20 2 8H16l2-8Z"/>
      <circle cx="9" cy="20" r="3.6"/><circle cx="20" cy="14" r="3.6"/><circle cx="32" cy="9" r="3.6"/>
      <circle cx="44" cy="14" r="3.6"/><circle cx="55" cy="20" r="3.6"/>
      <path class="detail" d="M18 41q14-5 28 0"/>${base}${band}`,
  k: `<path d="M29 21v-8h-5V8h5V3h6v5h5v5h-5v8Z"/>
      <path d="M16 50v-9C-2 21 15 14 25 22q7-12 14 0c10-8 27-1 9 19v9Z"/>
      <path class="detail" d="M25 22q7 8 7 14 0-6 7-14M16 41q16-6 32 0"/>${base}${band}`,
};

export function installPieces() {
  document.body.insertAdjacentHTML("afterbegin", `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <defs>
      <linearGradient id="ivory" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".72" stop-color="#fbfaf4"/><stop offset="1" stop-color="#deddd4"/></linearGradient>
      <linearGradient id="ebony" x2=".2" y2="1"><stop stop-color="#494945"/><stop offset=".65" stop-color="#30302f"/><stop offset="1" stop-color="#252524"/></linearGradient>
      ${Object.entries(shapes).map(([id, shape]) => `<symbol id="piece-${id}" viewBox="0 0 64 64">${shape}</symbol>`).join("")}
    </defs></svg>`);
}

export function piece(color, type) {
  return `<svg aria-hidden="true" class="piece ${color}" viewBox="0 0 64 64"><use href="#piece-${type}"/></svg>`;
}
