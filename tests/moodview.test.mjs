// The Mood page's rules (public/logic/moodview.js). Made-up days only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayMoods } from "../public/logic/mood.js";
import { parseMoodHash, moodHash, period, summary, headline, monthCells, weekPairs, moments, themes, yearMonths, pattern, exercised, habitsKept, cleanContext, contextOf, bucketOf, NOTE_MAX } from "../public/logic/moodview.js";
import { viewOf } from "../public/logic/grow.js";

const T = "2026-12-22"; // a Tuesday
const rate = (map, pid = "p1") => dayMoods(Object.entries(map).map(([date, mood]) => ({ person: pid, date, mood })), pid);
const word = (v) => ["", "hard", "low", "okay", "good", "great"][v], day = (d) => d;

test("addresses: views, days, and dates that can't be shown", () => {
  assert.deepEqual(parseMoodHash("#mood", T), { view: "month", date: T });
  assert.deepEqual(parseMoodHash("#mood/week/2026-12-14", T), { view: "week", date: "2026-12-14" });
  assert.deepEqual(parseMoodHash("#mood/day/2026-06-07", T), { view: "day", date: "2026-06-07" });
  assert.equal(parseMoodHash("#mood/day/2026-12-23", T).date, T); // not come yet
  assert.equal(parseMoodHash("#mood/day/2026-02-30", T).date, T); // not a day
  assert.deepEqual(parseMoodHash("#mood/nonsense", T), { view: "month", date: T });
  assert.equal(moodHash("month", "2026-12-03", T), "#mood");
  assert.equal(moodHash("month", "2026-11-30", T), "#mood/month/2026-11-30");
  assert.equal(moodHash("week", "2026-12-21", T), "#mood/week");
  for (const h of ["#mood", "#mood/year", "#mood/day/2026-06-07"]) assert.equal(viewOf(h, "grow"), "mood");
  assert.equal(viewOf("#moody", "grow"), "grow");
});

test("period: month and year ends, leap day, the future shut", () => {
  const nov = period("month", "2026-11-30", T);
  assert.deepEqual([nov.from, nov.to, nov.prev, nov.next, nov.current], ["2026-11-01", "2026-11-30", "2026-10-30", T, false]);
  assert.equal(period("month", T, T).next, null);
  assert.equal(period("month", "2028-03-31", "2028-12-01").prev, "2028-02-29");
  assert.equal(period("month", "2027-03-31", "2028-12-01").prev, "2027-02-28");
  assert.equal(period("month", "2027-01-15", "2027-02-01").prev, "2026-12-15");
  assert.equal(period("year", "2028-02-29", "2029-05-01").prev, "2027-02-28");
  assert.equal(period("year", "2025-12-31", T).next, T); // 31 Dec 2026 hasn't come: today instead
  const wk = period("week", "2027-01-01", "2027-01-02"); // across the year end
  assert.deepEqual([wk.from, wk.to, wk.end, wk.current, wk.next], ["2026-12-28", "2027-01-03", "2027-01-02", true, null]);
});

test("a daily 2 with diary ratings 4 and 3 is one rated day at 3.0", () => {
  const days = dayMoods([{ person: "p1", date: T, mood: 2 }, { person: "p2", date: T, mood: 5 }], "p1", [{ person: "p1", date: T, mood: 4 }, { person: "p1", date: T, mood: 3 }, { person: "p1", date: T, mood: 5, deleted: 1 }]);
  const s = summary(days, "2026-12-01", "2026-12-31");
  assert.equal(s.rated, 1); assert.equal(s.mean, 3); assert.equal(days[T].rating, 2);
});

test("the mean uses exact daily means, not the rounded faces", () => {
  const days = dayMoods([{ person: "p1", date: "2026-12-01", mood: 4 }], "p1", [{ person: "p1", date: "2026-12-01", mood: 3 }, { person: "p1", date: "2026-12-02", mood: 4 }]);
  const s = summary(days, "2026-12-01", "2026-12-31");
  assert.equal(s.mean, 3.75); assert.deepEqual(s.top, [4]); assert.equal(bucketOf(3.5), 4);
});

test("headline: none, one, clear, a tie, mixed", () => {
  const h = (map, who) => headline(summary(rate(map), "2026-12-01", "2026-12-31"), { who, word, day }).title;
  assert.equal(h({}), "No check-ins yet");
  assert.equal(h({ "2026-12-21": 4 }), "Good on 2026-12-21");
  assert.equal(h({ "2026-12-20": 4, "2026-12-21": 4, "2026-12-22": 1 }), "Most often, you felt good");
  assert.equal(h({ "2026-12-20": 4, "2026-12-21": 4 }, "Lina"), "Most often, Lina felt good");
  assert.equal(h({ "2026-12-20": 4, "2026-12-21": 3 }), "Good and okay tied for most frequent");
  assert.equal(h({ "2026-12-20": 4, "2026-12-21": 3, "2026-12-22": 1 }), "Your moods were mixed");
});

test("month cells: Monday first, today marked, unrated neutral, stories dotted", () => {
  const c = monthCells(rate({ "2026-12-02": 5 }), T, T, (d) => d === "2026-12-02");
  assert.equal(c[0], null); assert.equal(c[1].date, "2026-12-01"); assert.equal(c.length, 32); // 1 Dec 2026 is a Tuesday
  const by = (d) => c.find((x) => x?.date === d);
  assert.deepEqual([by("2026-12-02").mood, by("2026-12-02").story, by("2026-12-03").mood], [5, true, null]);
  assert.ok(by(T).today && !by(T).future && by("2026-12-23").future);
  assert.equal(monthCells({}, "2028-02-10", "2028-12-01").filter(Boolean).length, 29);
});

test("week: only weekdays rated in both weeks are compared", () => {
  const p = weekPairs(rate({ "2026-12-14": 2, "2026-12-15": 3, "2026-12-18": 5, "2026-12-21": 4, "2026-12-22": 4 }), T);
  assert.deepEqual(p.pairs.map((x) => x.date), ["2026-12-21", "2026-12-22"]);
  assert.deepEqual([p.now, p.before, p.few], [4, 2.5, true]);
  const none = weekPairs(rate({ "2026-12-18": 5, "2026-12-21": 4 }), T);
  assert.deepEqual([none.pairs.length, none.now, none.before], [0, null, null]);
});

test("moments: only distinct ratings, a written day wins a tie", () => {
  const days = rate({ "2026-12-01": 5, "2026-12-05": 5, "2026-12-06": 2 });
  const m = moments(days, "2026-12-01", "2026-12-31", (d) => d === "2026-12-01");
  assert.deepEqual([m.high.date, m.low.date], ["2026-12-01", "2026-12-06"]);
  assert.equal(moments(days, "2026-12-01", "2026-12-31").high.date, "2026-12-05"); // else the latest
  assert.deepEqual(moments(rate({ "2026-12-01": 4, "2026-12-02": 4 }), "2026-12-01", "2026-12-31"), { high: null, low: null });
  assert.deepEqual(moments({}, "2026-12-01", "2026-12-31"), { high: null, low: null });
});

test("themes: two rated dates at least, each tag once a day, unrated days left out", () => {
  const e = (date, ...moodTags) => ({ date, moodTags });
  const days = rate({ "2026-12-01": 4, "2026-12-02": 3, "2026-12-03": 1 });
  const t = themes(days, [e("2026-12-01", "Work", "Work", "Rest"), e("2026-12-02", "Work"), e("2026-12-03", "Work"), e("2026-12-04", "Rest"), e("2026-11-30", "Rest")], "2026-12-01", "2026-12-31");
  assert.equal(t.length, 1);
  assert.deepEqual([t[0].tag, t[0].good, t[0].okay, t[0].low, t[0].dates], ["Work", 1, 1, 1, ["2026-12-03", "2026-12-02", "2026-12-01"]]);
});

test("context: known tags only, note trimmed, clearing is empty rather than missing", () => {
  assert.deepEqual(cleanContext(["Rest", "Family", "Family", "<b>"], `  hi  `), { moodTags: ["Family", "Rest"], moodNote: "hi" });
  assert.deepEqual(cleanContext([], ""), { moodTags: [], moodNote: "" });
  assert.equal(cleanContext([], "x".repeat(900)).moodNote.length, NOTE_MAX);
  assert.deepEqual(contextOf(undefined), { moodTags: [], moodNote: "" });
  assert.deepEqual(contextOf({ note: "Starting weight.", moodTags: "bad" }), { moodTags: [], moodNote: "" }); // the weight note isn't the check-in's
});

test("year: twelve months, means, and where each opens", () => {
  const y = yearMonths(rate({ "2026-06-07": 5, "2026-06-08": 4, "2026-12-01": 2 }), 2026, T);
  assert.equal(y.length, 12);
  assert.deepEqual([y[5].mean, y[5].rated, y[5].date, y[5].cells[6].mood], [4.5, 2, "2026-06-30", 5]);
  assert.deepEqual([y[11].date, y[0].mean], [T, null]);
  const leap = yearMonths({}, 2028, "2028-03-01");
  assert.equal(leap[1].cells.length, 29); assert.ok(leap[3].future && !leap[2].future);
});

test("patterns: 14 usable days and 3 a side, unknown days left out, 28 days only", () => {
  const map = {}; for (let i = 0; i < 16; i++) map[`2026-12-${String(i + 5).padStart(2, "0")}`] = i < 8 ? 4 : 3;
  const yes = (d) => d <= "2026-12-12";
  const p = pattern(rate(map), yes, T);
  assert.deepEqual([p.enough, p.known, p.yes.mean, p.no.mean, p.diff, p.close], [true, 16, 4, 3, 1, false]);
  assert.equal(p.yes.dates[0], "2026-12-12");
  const some = pattern(rate(map), (d) => (d > "2026-12-17" ? null : yes(d)), T);
  assert.deepEqual([some.known, some.unknown, some.enough], [13, 3, false]);
  assert.equal(pattern(rate(map), (d) => d === "2026-12-05", T).enough, false); // one on one side
  assert.equal(pattern(rate({ "2026-11-24": 4, "2026-11-25": 4 }), () => true, T).rated, 1); // the 25th is day 1 of 28
  assert.equal(pattern({}, () => true, T).diff, null);
});

test("activity facts: an empty day is unknown, and today isn't over", () => {
  assert.equal(exercised({ active: true }, T, T), true);
  assert.equal(exercised({ logged: true }, "2026-12-01", T), false);
  assert.equal(exercised({ restDay: true }, "2026-12-01", T), false);
  assert.equal(exercised({}, "2026-12-01", T), null);
  assert.equal(exercised({ logged: true }, T, T), null);
  assert.equal(habitsKept(undefined, "2026-12-01", T), null);
  assert.equal(habitsKept({ habitsDue: 4, habits: false }, "2026-12-01", T), false);
  assert.equal(habitsKept({ habitsDue: 4, habits: true }, T, T), true);
});
