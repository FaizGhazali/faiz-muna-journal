// Builds the crochet patterns. Their sources are private and live in patterns/ (never in public/, where anyone could read them):
// - patterns/out/crochet-patterns.json: every whole design with its drawings, to load in the journal (Crochet → Add a design),
//   which keeps them in the family's private database.
// - public/features/crochet/peeks.js: the sneak peeks, the only part of a design that's public.
// Run: npm run patterns. It stops when a round doesn't add up or a drawing isn't safe to show.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { peek, partsOf } from "../public/logic/crochet.js";
import { FILE_APP, FILE_VERSION, designProblems, readPatternFile } from "../public/logic/crochetfile.js";

const at = (path) => new URL(`../${path}`, import.meta.url);
if (!existsSync(at("patterns/designs.js"))) {
  console.error("The patterns aren't on this computer: patterns/ is private and not in this repo. See CLAUDE.md (Crochet).");
  process.exit(1);
}
const { DESIGNS, ART } = await import(at("patterns/designs.js"));

// One drawing for every version, or `all` when they're the same.
function drawn(d, draw, opts = {}) {
  const by = Object.fromEntries(d.versions.map((v) => [v.id, draw({ version: v.id, ...opts })]));
  const svgs = new Set(Object.values(by));
  return svgs.size === 1 ? { all: [...svgs][0] } : by;
}
// The names a design's pieces and steps ask for.
const named = (d) => new Set(["finished", ...d.parts.flatMap((p) => [p.art, ...p.rows.map((r) => r.art)]).filter(Boolean)]);
function whole(d) {
  const art = Object.fromEntries([...named(d)].map((name) => [name, drawn(d, ART[d.id][name])]));
  return JSON.parse(JSON.stringify({ ...d, art: { ...art, plain: drawn(d, ART[d.id].finished, { plain: true }) } }));
}
function sneakPeek(d) {
  const { id, name, blurb, level, pick, start, yarns, yarnNote, tools, gauge, art } = d;
  const versions = d.versions.map((v) => {
    const p = peek(d, v.id);
    const rows = p.rows.map(({ label, do: round, st, yarn, changed, lead, note }) => ({ label, do: round, st, yarn, changed, lead, note }));
    return { id: v.id, name: v.name, size: v.size, time: v.time, first: { name: p.part.name, make: p.part.make, hook: p.part.hook, intro: p.part.intro, rows },
      rounds: p.rounds, inside: partsOf(d, v.id).map((x) => ({ name: x.name, make: x.make })) };
  });
  return { id, name, blurb, level, pick, start, versions, yarns, yarnNote, tools, gauge, art: { finished: art.finished, plain: art.plain } };
}

const designs = DESIGNS.map(whole), wrong = designs.flatMap(designProblems);
if (wrong.length) { console.error(wrong.join("\n")); process.exit(1); }

const file = JSON.stringify({ app: FILE_APP, version: FILE_VERSION, made: new Date().toISOString(), designs });
const back = readPatternFile(file); // the journal must be able to read what's written
if (back.problems.length) { console.error(back.problems.join("\n")); process.exit(1); }
mkdirSync(at("patterns/out/"), { recursive: true });
writeFileSync(at("patterns/out/crochet-patterns.json"), file);
writeFileSync(at("public/features/crochet/peeks.js"), `// Made by tools/patterns.js (npm run patterns) from the private patterns: what anyone may see of each design before signing in.
// Don't edit by hand. Nothing past the first rounds belongs here; tests/crochet.test.mjs checks that.
export const PEEKS = ${JSON.stringify(designs.map(sneakPeek), null, 1)};
`);
console.log(designs.map((d) => `${d.name}: ${(JSON.stringify(d).length / 1024).toFixed(0)} KB, ${d.parts.length} pieces, ${Object.keys(d.art).length} drawings`).join("\n"));
