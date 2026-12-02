// Crochet designs: reads a written round, checks its stitch count, and keeps track of how far someone has got.
// Pure: no DOM, no Firestore. The designs themselves are data (features/crochet/<design>.js).
//
// A design → { id, name, level, yarns, versions: [{ id, name, parts: [part ids] }], start?: the version shown first, parts: [part] }
// A yarn   → { id, name, hex, mix?: [its colours], need }
// A part   → { id, name, make?: how many of it, up?: grows from the floor up, rows: [row] }
// A row is one step, in order:
//   a round: { do: "(3 sc, inc) x 6", st: 30, n?: rounds worked the same, yarn?, lead?, note? }
//            start: true = a first round; chain: 4 = it goes round both sides of a chain that long;
//            from: 22 = how many stitches it's worked into, when that isn't just the round before.
//   a job:   { text: "…", steps?: ["…"], note?, art? } (text as an array = one per copy of the part; steps = its
//            small steps, one numbered line each, still one tick)
// How a round is written: items split by commas. "2 sc", "inc", "dec", "bob", "dec x 3", "(sc, inc) x 6",
// "3 sc in next st", "(dc, ch 2, dc) in next st", "(sc, ch 1, sc) in ch-2 space", "sc in each st",
// "6 sc in magic ring". "white: 2 sc" = that bit in another yarn.

const STITCHES = "sc|hdc|dc|sl st|bob"; // one stitch used, one made
const isCh = (s) => s.startsWith("ch "); // chains aren't counted as stitches

// Split on commas that aren't inside brackets.
function items(text) {
  const out = [];
  let depth = 0, cur = "";
  for (const c of text) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && !depth) { out.push(cur.trim()); cur = ""; } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const COLOUR = /^([a-z]+):\s*/;
const times = (n, list) => Array.from({ length: n }, () => list).flat();

// The places one item goes into (see places()), or null when it can't be read.
function one(item, have) {
  let m;
  const t = item.replace(COLOUR, "");
  const together = (text, place) => { const inner = places(text, have); return inner && [{ ...place, makes: inner.flatMap((p) => p.makes) }]; };
  if (t === "sc in each st") return have == null ? null : times(have, [{ uses: 1, makes: ["sc"] }]);
  if ((m = /^(\d+) sc in magic ring$/.exec(t))) return [{ uses: 0, makes: times(+m[1], ["sc"]) }];
  if ((m = /^\((.+)\) in next st$/.exec(t))) return together(m[1], { uses: 1 });
  if ((m = /^\((.+)\) in ch-(\d+) space$/.exec(t))) return together(m[1], { uses: 0, space: +m[2] });
  if ((m = /^(.+) x (\d+)$/.exec(t))) {
    const inner = /^\((.+)\)$/.exec(m[1]), list = inner ? places(inner[1], have) : one(m[1], have);
    return list && times(+m[2], list);
  }
  if ((m = new RegExp(`^(\\d+) (${STITCHES}) in next st$`).exec(t))) return [{ uses: 1, makes: times(+m[1], [m[2]]) }];
  if (/^ch \d+$/.test(t)) return [{ uses: 0, makes: [t] }];
  if (t === "inc") return [{ uses: 1, makes: ["sc", "sc"] }];
  if (t === "dec") return [{ uses: 2, makes: ["sc"] }];
  if ((m = new RegExp(`^(?:(\\d+) )?(${STITCHES})$`).exec(t))) return times(+(m[1] || 1), [{ uses: 1, makes: [m[2]] }]);
  return null;
}

/** A written round, place by place in order: [{ uses: 1, makes: ["sc", "sc"], space? }], or null when part of it can't be read.
 *  `uses` = stitches of the round before, `space` = how many chains, when it goes into a ch space. `have` = stitches to work into. */
export function places(text, have = null) {
  const out = [];
  for (const item of items(String(text || ""))) {
    const list = one(item, have);
    if (!list) return null;
    out.push(...list);
  }
  return out;
}

/** What a written round uses and makes: { uses, makes }, or null when part of it can't be read. */
export function tally(text, have = null) {
  const list = places(text, have), sum = (count) => list.reduce((n, p) => n + count(p), 0);
  return list && { uses: sum((p) => p.uses), makes: sum((p) => p.makes.filter((s) => !isCh(s)).length) };
}

// The ch spaces a round leaves (`after` = how many of its stitches come before it) and the ones it goes into (how many stitches
// of the round before it has used by then): [{ ch: 2, after: 8 }]. What one round goes into, the round before must have left.
function spaces(list) {
  const left = [], into = [];
  let made = 0, used = 0;
  for (const p of list) {
    if (p.space) into.push({ ch: p.space, after: used });
    used += p.uses;
    for (const s of p.makes) { if (isCh(s)) left.push({ ch: +s.slice(3), after: made }); else made++; }
  }
  return { left, into };
}

/** The yarns across one round, in order: [{ yarn, n }]. `yarn` is the round's own colour. */
export function colours(row, yarn, have = null) {
  const out = [];
  for (const item of items(row.do || "")) {
    const c = COLOUR.exec(item)?.[1] || yarn, n = tally(item, have)?.makes || 0;
    const last = out[out.length - 1];
    if (last?.yarn === c) last.n += n; else out.push({ yarn: c, n });
  }
  return out;
}

/** A round in a yarn with several colours in it (`mix`), as the short runs it works up in: [{ hex, n }]. A plain yarn is one run. */
export function runs(yarn, n, seed = 0) {
  if (!yarn?.mix) return [{ hex: yarn?.hex, n }];
  let x = (seed + 1) * 48271 % 2147483647, k = seed;
  const rnd = (to) => { x = (x * 16807) % 2147483647; return x % to; }, out = [];
  for (let left = n; left > 0;) {
    const len = Math.min(left, 2 + rnd(4)), shade = k++ % 2 ? 1 + rnd(yarn.mix.length - 1) : 0; // the main colour comes back every other run
    out.push({ hex: yarn.mix[shade], n: len });
    left -= len;
  }
  return out;
}

const units = (row) => (row.do ? row.n || 1 : 1);

/** A part's rows with what the page needs: label ("R9–R16"), `at` / `end` (steps done before / after it), yarn in use. */
export function partRows(part) {
  let round = part.firstRound || 1, at = 0, yarn = "", st = null;
  return part.rows.map((row) => {
    const n = units(row), before = yarn, have = row.start ? null : row.from ?? st;
    if (row.yarn) yarn = row.yarn;
    const out = { ...row, n, at, end: at + n, yarn, have, changed: !!row.do && yarn !== before };
    if (row.do) { out.label = n > 1 ? `R${round}–R${round + n - 1}` : `R${round}`; out.round = round; round += n; st = row.st; }
    at += n;
    return out;
  });
}

/** Every stitch count that doesn't add up, in words, and every ch space that isn't where the round before left it.
 *  An empty list = the part is right. */
export function problems(part) {
  const out = [];
  let left = []; // the ch spaces of the round before
  for (const r of partRows(part)) {
    if (!r.do) continue;
    const t = tally(r.do, r.have), say = (what) => out.push(`${part.name} ${r.label}: ${what}`);
    if (!t) { say(`can't read "${r.do}"`); left = []; continue; }
    const here = spaces(places(r.do, r.have));
    for (const s of here.into) {
      if (!left.some((x) => x.ch === s.ch && x.after === s.after)) say(`a ch-${s.ch} space after ${s.after} stitches, the round before has ${left.map((x) => `a ch ${x.ch} after ${x.after}`).join(", ") || "none"}`);
    }
    left = here.left;
    if (r.chain && t.uses !== 2 * (r.chain - 1) - 1) say(`uses ${t.uses}, the chain has ${2 * (r.chain - 1) - 1}`);
    if (!r.start && r.have == null) say("nothing to work into");
    if (r.have != null && t.uses !== r.have) say(`uses ${t.uses} of ${r.have} stitches`);
    if (t.makes !== r.st) say(`makes ${t.makes}, says ${r.st}`);
    if (r.n > 1 && t.uses !== t.makes) say("repeats a round that changes the count");
  }
  return out;
}

// ---------- how far you've got ----------
// Saved per design as { version, done: { <part key>: steps done }, … }. Crochet goes in order, so one number per piece is enough.
export const copies = (part) => part.make || 1;
export const pieceKey = (part, copy = 1) => (copy > 1 ? `${part.id}-${copy}` : part.id);
export const total = (part) => part.rows.reduce((n, r) => n + units(r), 0);
export const doneIn = (part, copy, done) => Math.max(0, Math.min(total(part), Math.floor(Number(done?.[pieceKey(part, copy)]) || 0)));

/** Steps done after tapping a row: everything up to and including it, or (already done) back to just before it. */
export const tapRow = (row, now) => (now >= row.end ? row.at : row.end);
/** One round more or less on a row worked several times; stays inside that row. */
export const stepRow = (row, now, by) => Math.max(row.at, Math.min(row.end, Math.max(now, row.at) + by));

export const versionOf = (design, id) => design.versions.find((v) => v.id === id) || design.versions.find((v) => v.id === design.start) || design.versions[0];
export const partsOf = (design, versionId) => versionOf(design, versionId).parts.map((id) => design.parts.find((p) => p.id === id));

const JOB_WEIGHT = 40; // a sewing or stuffing step counts about as much as a 40-stitch round
const weight = (r) => (r.do ? r.st : JOB_WEIGHT);

/** { pct (0–100, by stitches), next: { part, copy, row } | null, started } for one version. */
export function progress(design, versionId, done) {
  let all = 0, got = 0, next = null;
  for (const part of partsOf(design, versionId)) {
    const rows = partRows(part);
    for (let copy = 1; copy <= copies(part); copy++) {
      const now = doneIn(part, copy, done);
      for (const r of rows) {
        all += weight(r) * r.n;
        got += weight(r) * Math.max(0, Math.min(r.n, now - r.at));
        if (!next && now < r.end) next = { part, copy, row: r, now };
      }
    }
  }
  // Never 100 with something left, never 0 once something is done.
  const pct = !next ? 100 : got ? Math.min(99, Math.max(1, Math.round((got / all) * 100))) : 0;
  return { pct, next, started: got > 0 };
}

/** "Hood, R12" for the Continue button and the list card. */
export function nextLabel(next) {
  if (!next) return "";
  const { part, copy, row, now } = next;
  const piece = copies(part) > 1 ? `${part.copies?.[copy - 1] || `${part.name} ${copy}`}` : part.name;
  if (!row.do) return `${piece}, ${part.jobs ? "next step" : "finishing"}`;
  return `${piece}, R${row.round + Math.max(0, now - row.at)}`;
}

// ---------- the sneak peek ----------
export const PEEK_ROWS = 3; // how many rounds show before signing in
const roundsIn = (part) => copies(part) * part.rows.reduce((n, r) => n + (r.do ? units(r) : 0), 0);

/** What shows of one version before signing in: { part, rows } (its first rounds), and what's kept for after: `rounds` left, `parts` inside. */
export function peek(design, versionId) {
  const parts = partsOf(design, versionId), rows = partRows(parts[0]).slice(0, PEEK_ROWS);
  const shown = rows.reduce((n, r) => n + (r.do ? r.n : 0), 0);
  return {
    part: parts[0], rows,
    rounds: parts.reduce((n, p) => n + roundsIn(p), 0) - shown,
    parts: parts.map((p) => ({ id: p.id, name: p.name, make: copies(p), rounds: roundsIn(p) })),
  };
}
