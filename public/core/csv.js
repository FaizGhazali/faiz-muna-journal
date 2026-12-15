// Reads CSV text into rows of cells: "quoted, cells", doubled "" quotes and line breaks inside quotes
// (exports from apps such as Setel put two lines in one cell). Byte-order mark dropped.
// Knows nothing about any journal. Tests: tests/setel.test.mjs.

export function csvRows(text) {
  const s = String(text ?? "").replace(/^﻿/, "");
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.replace(/\r\n?/g, "\n")));
}
