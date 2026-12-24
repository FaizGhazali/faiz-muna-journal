// Reads CSV text into rows of cells: "quoted, cells", doubled "" quotes and line breaks inside quotes
// (exports from apps such as Setel put two lines in one cell). Byte-order mark dropped.
// Knows nothing about any journal. Tests: tests/setel.test.mjs.

export function csvRows(text, { strict = false } = {}) {
  const s = String(text ?? "").replace(/^﻿/, "");
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') {
        if (strict && i + 1 < s.length && !",\r\n".includes(s[i + 1])) throw new Error(`Row ${rows.length + 1}: unexpected text after closing quote.`);
        quoted = false;
      }
      else cell += c;
    } else if (c === '"') {
      if (strict && cell) throw new Error(`Row ${rows.length + 1}: unexpected quote.`);
      quoted = true;
    }
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (strict && quoted) throw new Error(`Row ${rows.length + 1}: missing closing quote.`);
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.replace(/\r\n?/g, "\n")));
}

/** Rows of cells → CSV text for a spreadsheet: every cell quoted, and text that starts like a formula (=, +, -, @) kept as
 *  text, so a shop's name can never run anything. Plain numbers stay numbers. */
export function csvText(rows) {
  return rows.map((r) => r.map((cell) => {
    const v = String(cell ?? ""), safe = /^\s*[=+@-]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v) ? "'" + v : v;
    return '"' + safe.replace(/"/g, '""') + '"';
  }).join(",")).join("\r\n");
}
