import { test } from "node:test";
import assert from "node:assert/strict";
import {
  latestSunday, weekOf, editions, buildWeek, sleepCard, beforePayday, contextFindings, rankContext, contextKey, noteSeen,
  pruneKeys, shareChoices, buildShare, cleanShare, cleanInsights, insightsPatch, withoutShare, keepShare, sameShare,
  IMPRESSION_DAYS, ARCHIVE_MAX,
} from "../public/logic/insights.js";
import { paidKey } from "../public/logic/moneyplan.js";

// The handoff's sample: Sunday 20 Dec 2026, week 13–19 Dec vs 6–12 Dec.
const SUN = "2026-12-20";
const sleepMap = (pairs) => new Map(pairs.map(([d, m]) => [d, { sleepMin: m }]));
const NOW = [["2026-12-13", 420], ["2026-12-14", 450], ["2026-12-15", 480], ["2026-12-17", 450], ["2026-12-18", 450]];
const OLD = [["2026-12-06", 390], ["2026-12-07", 420], ["2026-12-09", 450], ["2026-12-10", 420]];
const ready = (x) => ({ state: "ready", ...x });
const SOURCES = () => ({
  health: ready({ map: sleepMap([...NOW, ...OLD]), pending: [] }),
  workouts: ready({ list: [
    { id: "w1", person: "p1", date: "2026-12-14", kind: "walk", secs: 1200 },
    { id: "w2", person: "p1", date: "2026-12-17", kind: "walk", secs: 1500 },
    { id: "w3", person: "p1", date: "2026-12-19", kind: "walk", secs: 900 },
    { id: "w3", person: "p1", date: "2026-12-19", kind: "walk", secs: 900 }, // duplicate id
    { id: "w4", person: "p2", date: "2026-12-15", kind: "walk", secs: 600 }, // the other person's
    { id: "w5", person: "p1", date: "2026-12-16", kind: "strength", secs: 1800 }, // not movement we can judge
    { id: "w6", person: "p1", date: "2026-12-20", kind: "walk", secs: 600 }, // after the week
  ] }),
  ledger: ready({ txns: [
    { id: "t1", spentBy: "p1", date: "2026-12-13", amountSen: 3000, type: "purchase" },
    { id: "t2", spentBy: "p1", date: "2026-12-15", amountSen: 4000, type: "purchase" },
    { id: "t3", spentBy: "p1", date: "2026-12-18", amountSen: 1800, type: "purchase" },
    { id: "t4", spentBy: "p1", date: "2026-12-19", amountSen: -800, type: "refund" },
    { id: "t5", spentBy: "p1", date: "2026-12-16", amountSen: -50000, type: "payment" }, // a card payment isn't spending
    { id: "t6", spentBy: "p2", date: "2026-12-16", amountSen: 9900, type: "purchase" },
    { id: "t7", spentBy: "p1", date: "2026-12-17", amountSen: 12.5, type: "purchase" }, // not whole sen
  ] }),
  meals: ready({ list: [
    { id: "m1", person: "p1", date: "2026-12-13", slot: "breakfast" }, { id: "m2", person: "p1", date: "2026-12-14", slot: "lunch" },
    { id: "m3", person: "p1", date: "2026-12-14", slot: "dinner" }, { id: "m4", person: "p1", date: "2026-12-16", slot: "breakfast" },
    { id: "m5", person: "p1", date: "2026-12-17", slot: "dinner" }, { id: "m6", person: "p1", date: "2026-12-18", slot: "lunch" },
    { id: "m7", person: "p2", date: "2026-12-18", slot: "lunch" },
  ] }),
  diary: ready({ list: [
    { id: "d1", person: "p1", date: "2026-12-14", body: "secret" }, { id: "d2", person: "p1", date: "2026-12-18", body: "x" },
    { id: "d3", person: "p1", date: "2026-12-15", deleted: 1 }, { id: "d4", person: "p2", date: "2026-12-15" },
  ] }),
});

test("05-01 the Sunday edition: same closed week on Sunday and midweek", () => {
  assert.equal(latestSunday("2026-12-20"), SUN);
  assert.equal(latestSunday("2026-12-24"), SUN);
  assert.equal(latestSunday("2026-12-26"), SUN);
  assert.equal(latestSunday("2026-12-27"), "2026-12-27");
  assert.deepEqual(weekOf(SUN), { sunday: SUN, from: "2026-12-13", to: "2026-12-19", prior: { from: "2026-12-06", to: "2026-12-12" } });
});

test("05-01 totals: 60 walk minutes, RM80 net, six meals on five days, two live memories", () => {
  const w = buildWeek({ self: "p1", sunday: SUN, today: "2026-12-24", sources: SOURCES() });
  assert.equal(w.latest, true);
  assert.equal(w.cards.progress.current.count, 3);
  assert.equal(w.cards.progress.current.value, 60);
  assert.deepEqual(w.cards.progress.current.kinds, { walk: 3 });
  assert.equal(w.cards.money.current.value, 8000);
  assert.equal(w.cards.money.current.count, 4);
  assert.equal(w.cards.food.current.count, 6);
  assert.equal(w.cards.food.current.loggedDays, 5);
  assert.deepEqual(w.cards.food.current.missingDates, ["2026-12-15", "2026-12-19"]);
  assert.equal(w.cards.memory.current.count, 2);
  assert.ok(!JSON.stringify(w.cards.memory).includes("secret"), "no diary text");
});

test("05-02 sleep: five vs four nights = +30 min; a correction to 13 Dec gives +36", () => {
  const w = weekOf(SUN);
  const a = sleepCard(ready({ map: sleepMap([...NOW, ...OLD]) }), w);
  assert.equal(a.delta, 30);
  assert.equal(a.current.count, 5); assert.equal(a.prior.count, 4);
  assert.equal(a.current.total, 2250); assert.equal(a.prior.total, 1680);
  assert.deepEqual(a.current.missingDates, ["2026-12-16", "2026-12-19"]);
  const fixed = NOW.map(([d, m]) => [d, d === "2026-12-13" ? 450 : m]);
  assert.equal(sleepCard(ready({ map: sleepMap([...fixed, ...OLD]) }), w).delta, 36);
});

test("05-02 no comparison below four nights, on a cached copy, or with a save on its way", () => {
  const w = weekOf(SUN);
  const four = sleepCard(ready({ map: sleepMap([...NOW.slice(0, 4), ...OLD]) }), w);
  assert.equal(typeof four.delta, "number", "four nights in each week is enough");
  const three = sleepCard(ready({ map: sleepMap([...NOW.slice(0, 3), ...OLD]) }), w);
  assert.equal(three.delta, undefined); assert.equal(three.why, "sparse");
  const threeOld = sleepCard(ready({ map: sleepMap([...NOW, ...OLD.slice(0, 3)]) }), w);
  assert.equal(threeOld.delta, undefined);
  assert.equal(sleepCard({ state: "cache", map: sleepMap([...NOW, ...OLD]) }, w).why, "offline");
  assert.equal(sleepCard(ready({ map: sleepMap([...NOW, ...OLD]), pending: ["2026-12-13"] }), w).why, "saving");
  // bad values never count
  const bad = sleepCard(ready({ map: sleepMap([...NOW, ["2026-12-19", NaN], ["2026-12-16", -5]]) }), w);
  assert.equal(bad.current.count, 5);
});

test("05-04 loading, failed and empty are told apart; missing stays unknown", () => {
  const w = buildWeek({ self: "p1", sunday: SUN, today: "2026-12-24", sources: {
    health: { state: "failed" }, workouts: { state: "pending" }, ledger: ready({ txns: [] }), meals: ready({ list: [] }), diary: { state: "cache", list: [] } } });
  assert.equal(w.cards.sleep.status, "unavailable");
  assert.equal(w.cards.progress.status, "loading");
  assert.equal(w.cards.money.status, "empty");
  assert.equal(w.cards.money.current.value, 0);
  assert.equal(w.cards.memory.status, "empty");
});

test("05-03 archive: newest first, within what's loaded, never a future week; year end and leap day", () => {
  const list = editions("2026-12-24");
  assert.equal(list.length, ARCHIVE_MAX);
  assert.equal(list[0], SUN); assert.equal(list[1], "2026-12-13");
  assert.deepEqual(editions("2026-12-24", "2026-12-01"), [SUN, "2026-12-13"]);
  assert.equal(buildWeek({ self: "p1", sunday: "2026-12-27", today: "2026-12-24", sources: {} }), null);
  assert.equal(buildWeek({ self: "p1", sunday: "2026-12-21", today: "2026-12-24", sources: {} }), null, "not a Sunday");
  assert.deepEqual(weekOf("2027-01-03"), { sunday: "2027-01-03", from: "2026-12-27", to: "2027-01-02", prior: { from: "2026-12-20", to: "2026-12-26" } });
  assert.equal(weekOf("2028-03-05").from, "2028-02-27");
  assert.equal(weekOf("2028-03-05").to, "2028-03-04"); // 29 Feb inside
});

// Payday 25: pay month 2026-12 = 25 Nov – 24 Dec.
const PLAN = { payDay: 25 };
const BILLS = [
  { id: "net", name: "Internet", bucket: "essentials", amountSen: 8900, dueDay: 21, startMonth: "2026-01" },
  { id: "phone", name: "Phone", bucket: "essentials", amountSen: 4000, dueDay: 24, startMonth: "2026-01" },
  { id: "rent", name: "Rent", bucket: "essentials", amountSen: 90000, dueDay: 25, startMonth: "2026-01" }, // on payday: next cycle
  { id: "old", name: "Water", bucket: "essentials", amountSen: 3000, dueDay: 10, startMonth: "2026-01" }, // overdue
];

test("05-10 before payday: RM129 through 24 Dec, RM40 once Internet is paid; payday and overdue left out", () => {
  const a = beforePayday({ state: "ready", plan: PLAN, commitments: BILLS, paid: {}, today: SUN });
  assert.equal(a.status, "ok");
  assert.equal(a.to, "2026-12-24"); assert.equal(a.payday, "2026-12-25");
  assert.equal(a.totalSen, 12900);
  assert.deepEqual(a.rows.map((r) => r.id), ["net", "phone"]);
  const paid = { [paidKey("net", "2026-12")]: { commitment: "net", month: "2026-12", amountSen: 8900 } };
  assert.equal(beforePayday({ state: "ready", plan: PLAN, commitments: BILLS, paid, today: SUN }).totalSen, 4000);
});

test("05-10 suppressed without a confirmed cycle or reads; payday today and month end", () => {
  assert.equal(beforePayday({ state: "ready", plan: {}, commitments: BILLS, today: SUN }).status, "nocycle");
  assert.equal(beforePayday({ state: "ready", plan: null, commitments: BILLS, today: SUN }).status, "nocycle");
  assert.equal(beforePayday({ state: "ready", plan: { payDay: 99 }, commitments: BILLS, today: SUN }).status, "nocycle");
  assert.equal(beforePayday({ state: "pending", plan: PLAN, today: SUN }).status, "loading");
  assert.equal(beforePayday({ state: "cache", plan: PLAN, today: SUN }).status, "loading");
  assert.equal(beforePayday({ state: "failed", plan: PLAN, today: SUN }).status, "unavailable");
  const onPayday = beforePayday({ state: "ready", plan: PLAN, commitments: BILLS, today: "2026-12-25" });
  assert.equal(onPayday.to, "2027-01-24");
  assert.ok(onPayday.rows.some((r) => r.id === "rent" && r.due === "2026-12-25"));
  const cal = beforePayday({ state: "ready", plan: { payDay: 1 }, commitments: BILLS, today: "2026-12-20" });
  assert.equal(cal.to, "2026-12-31");
});

test("05-08 ranking: same winner whatever the order; dismissed once across surfaces; muted; new period", () => {
  const week = buildWeek({ self: "p1", sunday: SUN, today: SUN, sources: SOURCES() });
  const payday = beforePayday({ state: "ready", plan: PLAN, commitments: BILLS, paid: {}, today: SUN });
  const f = contextFindings({ self: "p1", week, payday });
  assert.equal(f.length, 2);
  assert.equal(rankContext(f).category, "bills");
  assert.equal(rankContext([...f].reverse()).category, "bills");
  assert.equal(rankContext(f, { surface: "grow" }).category, "sleep");
  assert.equal(rankContext(f, { surface: "ledger" }).category, "bills");
  const dismissed = { [contextKey("p1", "bills", "2026-12-24")]: 1 };
  assert.equal(rankContext(f, { dismissed }).category, "sleep");
  assert.equal(rankContext(f, { dismissed, surface: "ledger" }), null);
  assert.equal(rankContext(f, { muted: ["bills", "sleep"] }), null);
  // a later period has a different key
  const next = beforePayday({ state: "ready", plan: PLAN, commitments: BILLS, paid: {}, today: "2026-12-26" });
  const f2 = contextFindings({ self: "p1", week, payday: next });
  assert.equal(rankContext(f2, { dismissed }).category, "bills");
});

test("05-08 passive cards step aside after IMPRESSION_DAYS days for the same finding", () => {
  const fnd = { key: contextKey("p1", "sleep", "2026-12-19"), category: "sleep", version: "30" };
  let seen = {};
  for (let i = 0; i < IMPRESSION_DAYS; i++) seen = noteSeen(seen, fnd, `2026-12-2${i}`);
  seen = noteSeen(seen, fnd, "2026-12-20"); // the same day twice counts once
  assert.equal(rankContext([fnd], { quiet: true, seen }), null);
  assert.equal(rankContext([fnd], { quiet: false, seen }).key, fnd.key, "opening on purpose still works");
  assert.equal(rankContext([{ ...fnd, version: "36" }], { quiet: true, seen }).version, "36", "a changed finding shows again");
  assert.deepEqual(Object.keys(pruneKeys(seen, "2027-02-01")), []);
  assert.deepEqual(Object.keys(pruneKeys(seen, "2026-12-30")), [fnd.key]);
});

const HH = ["p1", "p2"];
test("05-06 sharing: nothing picked, wrong recipient, stale or only meals", () => {
  const week = buildWeek({ self: "p1", sunday: SUN, today: SUN, sources: SOURCES() });
  assert.deepEqual(buildShare({ self: "p1", recipient: "p2", household: HH, week, picks: [] }), { error: "none" });
  assert.deepEqual(buildShare({ self: "p1", recipient: "p1", household: HH, week, picks: ["meals"] }), { error: "recipient" });
  assert.deepEqual(buildShare({ self: "p1", recipient: "p3", household: HH, week, picks: ["meals"] }), { error: "recipient" });
  assert.deepEqual(buildShare({ self: "p1", recipient: "p2", household: ["p1"], week, picks: ["meals"] }), { error: "recipient" });
  const s = buildShare({ self: "p1", recipient: "p2", household: HH, week, picks: ["meals"] });
  assert.deepEqual(s, { recipient: "p2", sunday: SUN, meals: { count: 6, loggedDays: 5 } });
  const dump = JSON.stringify(s);
  for (const bad of ["walks", "secret", "amount", "Sen", "m1", "refs"]) assert.ok(!dump.includes(bad), bad);
  const older = buildWeek({ self: "p1", sunday: "2026-12-13", today: SUN, sources: SOURCES() });
  assert.deepEqual(shareChoices(older), {}, "only the latest week");
  const cached = buildWeek({ self: "p1", sunday: SUN, today: SUN, sources: { ...SOURCES(), meals: { state: "cache", list: [] } } });
  assert.deepEqual(buildShare({ self: "p1", recipient: "p2", household: HH, week: cached, picks: ["meals"] }), { error: "stale" });
});

test("05-07 a stored share is checked to its exact shape", () => {
  const ok = { recipient: "p2", sunday: SUN, at: 1, walks: { count: 3, minutes: 60 }, meals: { count: 6, loggedDays: 5 } };
  assert.deepEqual(cleanShare(ok, { owner: "p1", household: HH }), ok);
  assert.equal(cleanShare({ ...ok, note: "hi" }, { owner: "p1", household: HH }), null);
  assert.equal(cleanShare({ ...ok, recipient: "p1" }, { owner: "p1", household: HH }), null);
  assert.equal(cleanShare({ ...ok, sunday: "2026-12-21" }, { owner: "p1", household: HH }), null);
  assert.equal(cleanShare({ ...ok, meals: { count: -1, loggedDays: 5 } }, { owner: "p1", household: HH }), null);
  assert.equal(cleanShare({ ...ok, meals: { count: 1, loggedDays: 9 } }, { owner: "p1", household: HH }), null);
  assert.equal(cleanShare({ ...ok, walks: { count: 1, minutes: 2, text: "x" } }, { owner: "p1", household: HH }), null);
  assert.equal(cleanShare({ recipient: "p2", sunday: SUN }, { owner: "p1", household: HH }), null, "nothing in it");
  assert.equal(cleanShare("x"), null);
  assert.ok(sameShare(ok, { ...ok, at: 9 }));
  assert.ok(sameShare({ meals: { loggedDays: 5, count: 6 }, sunday: SUN, recipient: "p2" }, { recipient: "p2", sunday: SUN, meals: { count: 6, loggedDays: 5 } }), "key order");
  assert.ok(!sameShare(ok, { ...ok, walks: { count: 4, minutes: 60 } }));
  assert.ok(sameShare(null, undefined));
  assert.ok(!sameShare(null, ok));
});

test("05-07 replacing both metrics with one leaves nothing behind; stop sharing clears only the share", () => {
  const saved = { muted: ["money"], share: { recipient: "p2", sunday: SUN, walks: { count: 3, minutes: 60 }, meals: { count: 6, loggedDays: 5 } } };
  const next = insightsPatch(saved, { share: { recipient: "p2", sunday: SUN, meals: { count: 6, loggedDays: 5 } } });
  assert.deepEqual(next, { muted: ["money"], share: { recipient: "p2", sunday: SUN, meals: { count: 6, loggedDays: 5 } } });
  assert.deepEqual(insightsPatch(saved, { share: null }), { muted: ["money"], share: null });
  assert.deepEqual(insightsPatch(saved, { muted: ["sleep", "nonsense"] }).share, saved.share, "muting keeps the share");
});

test("05-09 existing profiles: missing insights = everything on, nothing shared", () => {
  assert.deepEqual(cleanInsights(undefined, { owner: "p1", household: HH }), { muted: [], share: null });
  assert.deepEqual(cleanInsights({ muted: ["money", "x"], share: { bad: 1 } }, { owner: "p1", household: HH }), { muted: ["money"], share: null });
  assert.deepEqual(insightsPatch(null, {}), { muted: [], share: null });
});

test("05-07 backups: a share never goes into a file and never comes back from one", () => {
  const body = { person: "p1", today: { opening: "today" }, insights: { muted: ["money"], share: { recipient: "p2", sunday: SUN, meals: { count: 1, loggedDays: 1 } } } };
  assert.deepEqual(withoutShare(body), { person: "p1", today: { opening: "today" }, insights: { muted: ["money"] } });
  assert.deepEqual(keepShare(body, null).insights, { muted: ["money"], share: null });
  const mine = { recipient: "p2", sunday: "2026-12-27", walks: { count: 1, minutes: 5 } };
  assert.deepEqual(keepShare(body, { insights: { share: mine } }).insights.share, mine);
  assert.deepEqual(keepShare({ person: "p1" }, null), { person: "p1" });
});
