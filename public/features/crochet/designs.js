// Every crochet design, newest first. To add one: write it as data like spidergwen.js (one set of rounds) or lorengsoldier.js
// (two sizes), its drawings in its own art file, add it here, and run `npm test`, which adds up every round.
import { lorengSoldier } from "./lorengsoldier.js";
import { ART as lorengArt } from "./lorengsoldierart.js";
import { spiderGwen } from "./spidergwen.js";
import { ART as spiderArt } from "./spidergwenart.js";

export const DESIGNS = [lorengSoldier, spiderGwen];
const DRAWINGS = { [lorengSoldier.id]: lorengArt, [spiderGwen.id]: spiderArt };

// A design's drawing as SVG text, or "" when it has none by that name. opts: { version, plain (no measurements) }.
export const drawing = (design, name, opts) => DRAWINGS[design.id]?.[name]?.(opts) || "";
