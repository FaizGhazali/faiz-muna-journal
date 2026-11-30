// Every crochet design, newest first. To add one: write it as data like spidergwen.js (its drawings in its own art file),
// add it here, and run `npm test`, which adds up every round.
import { spiderGwen } from "./spidergwen.js";
import { ART as spiderArt } from "./spidergwenart.js";

export const DESIGNS = [spiderGwen];
const DRAWINGS = { [spiderGwen.id]: spiderArt };

// A design's drawing as SVG text, or "" when it has none by that name.
export const drawing = (design, name, opts) => DRAWINGS[design.id]?.[name]?.(opts) || "";
