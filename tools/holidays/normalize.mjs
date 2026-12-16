// Turns the provider's events into candidate holiday rows and merges them with the reviewed mapping
// (tools/holidays/reviewed.json). Nothing here promotes an unknown: provider rows stay "provisional" until a
// reviewer confirms them against the official schedule; official rows the provider lacks are added by review only.
import { codeOfName, CODES, SCHEMA } from "../../public/logic/holidays.js";

const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-");

// One Google event → a candidate row, or { review } when it can't be classified.
export function fromGoogle(ev) {
  const lines = ev.description.split("\n").map((l) => l.trim()).filter(Boolean);
  const head = lines[0] || "";
  if (/^observance\b/i.test(head)) return { skip: "observance" };
  const tentative = lines.some((l) => /tentative/i.test(l)) || /\(tentative\)/i.test(ev.summary);
  let scope, states = [];
  if (/^public holiday$/i.test(head)) scope = "national";
  else {
    const m = /^public holiday in (.+)$/i.exec(head);
    if (!m) return { review: `unclassified description "${head}"` };
    const names = m[1].split(",").map((s) => s.trim()).filter(Boolean), unknown = names.filter((n) => !codeOfName(n));
    if (unknown.length) return { review: `unknown region ${unknown.map((u) => `"${u}"`).join(", ")}` };
    scope = "states"; states = [...new Set(names.map(codeOfName))].sort();
  }
  const title = ev.summary.replace(/\s*\((regional holiday|tentative)\)/gi, "").trim();
  const observed = /\bobserved\b|^day off for\b/i.test(title);
  return { row: {
    id: "", date: ev.date, title, scope, states, excludedStates: [], kind: observed ? "observed" : "holiday",
    observedFor: observed ? title.replace(/^day off for\s+/i, "").replace(/\s+observed$/i, "").trim() : null,
    sourceRef: `google:${ev.uid}`, status: "provisional", ...(tentative ? { tentative: true } : {}),
  } };
}

// Stable ids: year + slug of the title (+ "-obs" for a replacement day; a clash adds the date).
export function withIds(rows) {
  const used = new Set();
  return rows.map((r) => {
    let id = `${r.date.slice(0, 4)}-${slug(r.title)}`;
    if (used.has(id)) id = `${id}-${r.date.slice(5)}`;
    used.add(id);
    return { ...r, id: r.id || id };
  });
}

// Merge provider candidates for one year with that year's review: confirm (→ official, with the official ref),
// add (official rows the provider lacks), drop (provider rows a reviewer refused, with the reason).
export function mergeYear(year, candidates, review = {}) {
  const report = { year, confirmed: 0, added: 0, provisional: 0, dropped: [], missingConfirmed: [], open: review.open || [] };
  const byId = new Map(candidates.map((r) => [r.id, r]));
  for (const [id, why] of Object.entries(review.drop || {})) if (byId.delete(id)) report.dropped.push({ id, why });
  for (const [id, ref] of Object.entries(review.confirm || {})) {
    const r = byId.get(id);
    if (!r) { report.missingConfirmed.push(id); continue; }
    byId.set(id, { ...r, status: "official", sourceRef: `${r.sourceRef} ${ref}`, ...(r.tentative ? { tentative: undefined } : {}) });
    report.confirmed++;
  }
  for (const a of review.add || []) {
    const row = { scope: "states", excludedStates: [], kind: "holiday", observedFor: null, status: "official", ...a };
    if (!row.id) row.id = `${year}-${slug(row.title)}`;
    if (byId.has(row.id)) { report.open.push(`added row ${row.id} clashes with a provider row`); continue; }
    byId.set(row.id, row); report.added++;
  }
  const rows = [...byId.values()].map((r) => { const o = { ...r }; for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k]; return o; })
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  report.provisional = rows.filter((r) => r.status !== "official").length;
  for (const r of rows) {
    if (!r.date.startsWith(String(year))) report.open.push(`${r.id} is dated outside ${year}`);
    if (r.scope === "states" && !r.states.length) report.open.push(`${r.id} has no states`);
    if (![...r.states, ...r.excludedStates].every((c) => CODES.includes(c))) report.open.push(`${r.id} has an unknown region code`);
  }
  const file = { schema: SCHEMA, year, reviewedAt: review.reviewedAt || null, sources: review.sources || [], rows };
  const coverage = report.provisional === 0 && !report.open.length && review.complete ? "full" : "partial";
  return { file, report, coverage };
}

// Same holidays? (ignores key order) — a no-change run must not rewrite files.
export const sameFile = (a, b) => JSON.stringify(a) === JSON.stringify(b);
