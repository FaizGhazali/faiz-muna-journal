// Every crochet design, newest first. To add one: write it as data like spidergwen.js (one set of rounds), lorengsoldier.js
// (two sizes) or lorengtudung.js (another look of a design: same `family`, its own `look`), its drawings in its own art file,
// add it here, and run `npm test`, which adds up every round.
import { lorengSoldier } from "./lorengsoldier.js";
import { ART as lorengArt } from "./lorengsoldierart.js";
import { lorengTudung } from "./lorengtudung.js";
import { ART as tudungArt } from "./lorengtudungart.js";
import { spiderGwen } from "./spidergwen.js";
import { ART as spiderArt } from "./spidergwenart.js";

export const DESIGNS = [lorengTudung, lorengSoldier, spiderGwen];
const DRAWINGS = { [lorengTudung.id]: tudungArt, [lorengSoldier.id]: lorengArt, [spiderGwen.id]: spiderArt };

/** The designs that are looks of the same doll (`family`), this one included, oldest first. Their pages switch between them. */
export const family = (design) => (design.family ? DESIGNS.filter((d) => d.family === design.family).reverse() : [design]);

// A design's drawing as SVG text, or "" when it has none by that name. opts: { version, plain (no measurements) }.
export const drawing = (design, name, opts) => DRAWINGS[design.id]?.[name]?.(opts) || "";
