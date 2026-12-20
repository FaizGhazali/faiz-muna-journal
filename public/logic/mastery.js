// Mastery (Grow → Pursuits, built 20 Dec 2026): become an expert on a fictional universe by working through its films,
// series, games, comics and lore in a suggested order. Pure rules only (no DOM, Firestore or localStorage), tested in
// tests/mastery.test.mjs: XP and ranks, the next thing to watch, each step's badge, and the shape of what's saved.
//
// A universe is data in code (features/mastery/<id>.js): { id, name, tagline, blurb, ranks?: [6 names], tracks: [{ id,
// name, intro, badge, items: [{ id, title, year?, kind, mins?, note?, tip?, optional?, link? }] }], sources?, credit? }.
// Each person's progress follows them to any phone: prefs/{person}.mastery[<universe id>] →
// { items: { <item id>: { s: todo|now|done|skip, at: YYYY-MM-DD, r?: 0–5 (0 = none), note? } }, extras: [own items], started, updated }.
// An item with no entry hasn't been started. Everything else (XP, rank, badges, hours) is worked out when drawing.

export const KINDS = [
  { id: "film", label: "Film", xp: 10 },
  { id: "series", label: "Series", xp: 20 },
  { id: "game", label: "Game", xp: 15 },
  { id: "comic", label: "Comic", xp: 8 },
  { id: "book", label: "Book", xp: 10 },
  { id: "lore", label: "Lore", xp: 5 },
  { id: "other", label: "Other", xp: 8 },
];
const KIND = Object.fromEntries(KINDS.map((k) => [k.id, k]));
export const kindLabel = (id) => KIND[id]?.label || "Other";

export const STATES = ["todo", "now", "done", "skip"]; // nothing saved = "todo", not started yet
export const STATE_LABEL = { todo: "Not yet", now: "Watching", done: "Done", skip: "Skipped" };
export const DEFAULT_RANKS = ["Newcomer", "Initiate", "Fan", "Buff", "Expert", "Master"];
export const RANK_AT = [0, 10, 30, 55, 80, 100]; // % of the XP there is to earn (skipped items aside)
export const TITLE_MAX = 100, NOTE_MAX = 280, MINS_MAX = 6000, EXTRAS_MAX = 60;

export const xpOf = (item) => (Number.isInteger(item.xp) && item.xp > 0 ? item.xp : KIND[item.kind]?.xp ?? 8);
export const ranksOf = (u) => (Array.isArray(u.ranks) && u.ranks.length === RANK_AT.length ? u.ranks : DEFAULT_RANKS);
export const stateOf = (prog, id) => prog?.items?.[id]?.s || "todo";

/** Every step with its items in order, the person's own items added at the end of their step. */
export function tracksOf(u, prog) {
  const extras = Array.isArray(prog?.extras) ? prog.extras : [];
  return u.tracks.map((t) => ({ ...t, items: [...t.items, ...extras.filter((x) => x.track === t.id).map((x) => ({ ...x, own: true }))] }));
}
export const itemsOf = (u, prog) => tracksOf(u, prog).flatMap((t) => t.items.map((i) => ({ ...i, track: t.id })));

/** Which rank a share of the XP is: { i, name, at, next: { name, at } | null }. */
export function rankOf(u, pct) {
  const names = ranksOf(u);
  let i = 0;
  RANK_AT.forEach((at, k) => { if (pct >= at) i = k; });
  return { i, name: names[i], at: RANK_AT[i], next: i + 1 < names.length ? { name: names[i + 1], at: RANK_AT[i + 1] } : null };
}

/** Everything a page shows about one universe for one person. */
export function summary(u, prog) {
  const tracks = tracksOf(u, prog), all = tracks.flatMap((t) => t.items);
  let xp = 0, xpMax = 0, mins = 0, done = 0, skipped = 0;
  for (const it of all) {
    const s = stateOf(prog, it.id);
    if (s === "skip") { skipped++; continue; }
    xpMax += xpOf(it);
    if (s === "done") { xp += xpOf(it); done++; mins += it.mins || 0; }
  }
  const pct = xpMax ? Math.floor((xp / xpMax) * 100) : 0;
  const rank = rankOf(u, xp && xp === xpMax ? 100 : Math.min(pct, 99)); // the last rank only once everything's done
  const toNext = rank.next ? Math.max(0, Math.ceil((rank.next.at / 100) * xpMax) - xp) : 0;
  const steps = tracks.map((t) => {
    const live = t.items.filter((i) => stateOf(prog, i.id) !== "skip");
    const got = live.filter((i) => stateOf(prog, i.id) === "done").length;
    return { id: t.id, name: t.name, badge: t.badge, count: live.length, done: got, complete: live.length > 0 && got === live.length };
  });
  const watching = all.filter((i) => stateOf(prog, i.id) === "now");
  const rated = all.filter((i) => stateOf(prog, i.id) === "done" && prog.items[i.id].r).sort((a, b) => prog.items[b.id].r - prog.items[a.id].r);
  return { xp, xpMax, pct, rank, toNext, mins, done, skipped, count: all.length, steps, watching,
    badges: steps.filter((s) => s.complete).length, next: nextUp(u, prog), favourite: rated[0] || null,
    started: all.some((i) => stateOf(prog, i.id) !== "todo"), finished: xpMax > 0 && xp === xpMax };
}

/** What to pick up: something being watched, else the first item not done or skipped, in path order. null when all done. */
export function nextUp(u, prog) {
  const all = itemsOf(u, prog);
  return all.find((i) => stateOf(prog, i.id) === "now") || all.find((i) => stateOf(prog, i.id) === "todo") || null;
}

// Saved with Firestore's merge, which never removes a key inside a map: so nothing is deleted here. A cleared state is
// s: "todo", a cleared rating r: 0 and a cleared note "", and they read the same as never set.
/** A new progress object with one item set to a state ("todo" = not started); its note stays, a rating only while done. */
export function withState(prog, id, s, date, now = Date.now()) {
  const cur = prog || {}, was = cur.items?.[id] || {};
  const next = { ...was, s, at: date };
  if (s !== "done" && was.r) next.r = 0; // a rating belongs to something finished
  return { ...cur, items: { ...(cur.items || {}), [id]: next }, started: cur.started || date, updated: now };
}
/** Set (1–5) or clear (the same star again) an item's rating. */
export function withRating(prog, id, r, now = Date.now()) {
  const cur = prog || {}, was = cur.items?.[id] || {};
  const next = r >= 1 && r <= 5 && was.r !== Math.round(r) ? Math.round(r) : 0;
  return { ...cur, items: { ...(cur.items || {}), [id]: { ...was, r: next } }, updated: now };
}
export function withNote(prog, id, text, now = Date.now()) {
  const cur = prog || {}, note = String(text || "").trim().slice(0, NOTE_MAX);
  return { ...cur, items: { ...(cur.items || {}), [id]: { ...(cur.items?.[id] || {}), note } }, updated: now };
}

/** Checks a typed own item: { ok, item } or { ok: false, why }. `id` and `created` come from the caller. */
export function cleanItem(input, trackIds) {
  const title = String(input.title || "").trim().replace(/\s+/g, " ");
  if (!title) return { ok: false, why: "Give it a name." };
  if (title.length > TITLE_MAX) return { ok: false, why: `Keep the name under ${TITLE_MAX} characters.` };
  if (!trackIds.includes(input.track)) return { ok: false, why: "Pick a step for it." };
  const kind = KIND[input.kind] ? input.kind : "other";
  const yearText = String(input.year ?? "").trim(), year = yearText ? Number(yearText) : null;
  if (yearText && !(Number.isInteger(year) && year >= 1800 && year <= 2200)) return { ok: false, why: "The year should be like 1986." };
  const minsText = String(input.mins ?? "").trim(), mins = minsText ? Number(minsText) : null;
  if (minsText && !(Number.isInteger(mins) && mins > 0 && mins <= MINS_MAX)) return { ok: false, why: "Minutes should be a whole number, like 120." };
  const note = String(input.note || "").trim().slice(0, NOTE_MAX);
  const item = { title, track: input.track, kind };
  if (year) item.year = year;
  if (mins) item.mins = mins;
  if (note) item.note = note;
  return { ok: true, item };
}

/** "about 14 h" / "about 45 min" / "" */
export function hoursText(mins) {
  if (!mins) return "";
  return mins < 90 ? `about ${mins} min` : `about ${Math.round(mins / 60)} h`;
}
