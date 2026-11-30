import { test } from "node:test";
import assert from "node:assert/strict";
import { rich, safeDrawing, designProblems, readPatternFile, FILE_APP } from "../public/logic/crochetfile.js";

const svg = (body) => `<svg class="cr-art" viewBox="0 0 10 10" role="img" aria-label="A ball">${body}</svg>`;
const ball = () => ({
  id: "little-ball", name: "Little Ball", blurb: "A ball.", level: "Easy", terms: "US terms.", credit: "Ours.", care: "Hand wash.", yarnNote: "Any yarn.", gauge: "None.",
  versions: [{ id: "one", name: "One", size: "3 cm", time: "1 hour", parts: ["ball"] }],
  yarns: [{ id: "white", name: "White", hex: "#ffffff", need: { one: "5 g" } }],
  tools: [{ text: "A <b>hook</b>" }], basics: ["Work in a spiral."], stitches: [{ k: "sc", name: "Single crochet", how: "Pull up a loop." }], fixes: [{ q: "Too small", a: "Use more yarn." }],
  parts: [{ id: "ball", name: "Ball", intro: "A ball.", rows: [{ do: "6 sc in magic ring", st: 6, start: true, yarn: "white" }, { do: "inc x 6", st: 12 }, { do: "dec x 6", st: 6 }, { text: "Close it." }] }],
  art: { finished: { all: svg(`<circle cx="5" cy="5" r="4" fill="var(--y-white)"/>`) } },
});
const file = (...designs) => JSON.stringify({ app: FILE_APP, version: 1, designs });
const bad = (change) => { const d = ball(); change(d); return designProblems(d); };

test("a pattern's words keep bold and italics, and nothing else", () => {
  assert.equal(rich("In <b>BLO</b>: <i>slowly</i>"), "In <b>BLO</b>: <i>slowly</i>");
  assert.equal(rich('<img src=x onerror="alert(1)">'), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  assert.equal(rich('<b onclick="x()">hi</b>'), "&lt;b onclick=&quot;x()&quot;&gt;hi</b>");
  assert.equal(rich("<script>x</script>"), "&lt;script&gt;x&lt;/script&gt;");
  assert.equal(rich(undefined), "");
});

test("a drawing is only shapes, words and colours", () => {
  assert.ok(safeDrawing(svg(`<defs><pattern id="@@-v" width="16" height="13" patternUnits="userSpaceOnUse"><path d="M1.5 3l6.5 7 6.5-7" stroke="#000" stroke-opacity=".1"/></pattern></defs><g transform="translate(500 0) scale(-1 1)"><use href="#@@-d"/></g><text class="cr-words" x="4" y="9" text-anchor="middle" style="font-size:38px">R1–R4 | 5 sts</text>`)));
  for (const body of [
    `<script>alert(1)</script>`, `<path d="M0 0" onclick="alert(1)"/>`, `<a href="https://x.test">x</a>`, `<use href="https://x.test/#a"/>`, `<image href="x.png"/>`,
    `<foreignObject><b>x</b></foreignObject>`, `<style>*{display:none}</style>`, `<path fill="url(https://x.test)"/>`, `<rect style="background:url(x)"/>`, `<animate onbegin="x()"/>`,
    `<path d="M0 0" fill='red'/>`, `<path d=M0/>`, `<!-- x -->`, `<text>1 < 2</text>`, `<path fill="expression(x)"/>`, `<set href="#a"/>`, `<path xlink:href="#a"/>`,
  ]) assert.equal(safeDrawing(svg(body)), false, body);
  for (const s of ["", null, 5, "<p>x</p>", `${svg("")}<script>x</script>`, `<svg onload="x()"></svg>`, svg("x".repeat(70000))]) assert.equal(safeDrawing(s), false);
});

test("a whole design is let in", () => {
  assert.deepEqual(designProblems(ball()), []);
  const { designs, problems } = readPatternFile(file(ball()));
  assert.deepEqual(problems, []);
  assert.equal(designs[0].name, "Little Ball");
});

test("a design that isn't whole, doesn't add up or isn't safe is kept out, and says why", () => {
  assert.deepEqual(designProblems(null), ["There's a design with no name."]);
  assert.match(bad((d) => { d.parts[0].rows[1].st = 11; })[0], /Ball R2: makes 12, says 11/);
  assert.match(bad((d) => { d.parts[0].rows[1].do = "inc x 5"; })[0], /uses 5 of 6/);
  assert.match(bad((d) => { d.versions[0].parts.push("hat"); })[0], /One needs a piece that isn't there \(hat\)/);
  assert.match(bad((d) => { d.parts.push({ ...d.parts[0] }); })[0], /two pieces share a name/);
  assert.match(bad((d) => { d.parts[0].rows[1].yarn = "red"; })[0], /yarn that isn't listed \(red\)/);
  assert.match(bad((d) => { d.parts[0].rows[1].do = "red: inc x 6"; })[0], /uses a yarn that isn't listed/);
  assert.match(bad((d) => { d.parts[0].rows[3].text = ""; })[0], /step with nothing in it/);
  assert.match(bad((d) => { d.parts[0].rows[3].text = ["one", "two"]; })[0], /step with nothing in it/); // one text per copy, and there's one ball
  assert.match(bad((d) => { d.start = "big"; })[0], /starts on a version/);
  assert.match(bad((d) => { d.yarns[0].hex = 'red" onclick="x()'; })[0], /yarns don't read right/);
  assert.match(bad((d) => { d.yarns[0].id = '"><script>'; })[0], /yarns don't read right/);
  assert.match(bad((d) => { d.parts[0].id = '"><script>'; })[0], /pieces don't read right/);
  assert.match(bad((d) => { d.versions[0].id = '"><script>'; })[0], /versions don't read right/);
  assert.match(bad((d) => { d.art.finished.all = svg("<script>x</script>"); })[0], /drawing "finished" can't be shown/);
  assert.match(bad((d) => { delete d.gauge; })[0], /no gauge/);
  assert.match(bad((d) => { d.id = "../x"; })[0], /no name/);
});

test("a file that isn't a pattern file, or has one bad design, adds nothing", () => {
  for (const raw of ["", "hello", "{}", "[]", "null", JSON.stringify({ app: "our-journal", data: {} }), file()]) assert.match(readPatternFile(raw).problems[0], /isn't a crochet pattern file/);
  assert.match(readPatternFile(JSON.stringify({ app: FILE_APP, version: 9, designs: [ball()] })).problems[0], /newer version/);
  const wrong = { ...ball(), id: "other", parts: [{ ...ball().parts[0], rows: [{ do: "6 sc in magic ring", st: 7, start: true, yarn: "white" }] }] };
  const r = readPatternFile(file(ball(), wrong));
  assert.equal(r.designs.length, 0);
  assert.match(r.problems[0], /makes 6, says 7/);
});
