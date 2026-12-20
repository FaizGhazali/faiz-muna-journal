// Every Mastery universe, newest first. To add one: copy avp.js (same shape, described in logic/mastery.js), give it its
// own id and item ids, import it here, add the file to SHELL in sw.js (and bump CACHE), and run `npm test`, which checks
// every universe's ids and kinds.
import { avp } from "./avp.js";

export const UNIVERSES = [avp];
