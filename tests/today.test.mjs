import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TIERS, billCandidates, eventCandidates, planCandidates, goalCandidate, optionalCandidates, choosePriority,
  suppress, cleanHidden, nextExpiry, nextMidnight, LATER_MS, cleanToday, checkToday, DEFAULTS, keepToday, openingFor,
  sharedUpdates, upcoming, isoOf,
} from "../public/logic/today.js";
import { eventItems } from "../public/logic/calendar.js";
import { viewOf } from "../public/logic/grow.js";
import { placeName, areaOf } from "../public/logic/places.js";

const at = (day, time = "10:00") => { const [y, m, d] = day.split("-").map(Number), [h, mi] = time.split(":").map(Number); return new Date(y, m - 1, d, h, mi).getTime(); };
const DAY = "2026-12-17", NOW = at(DAY, "10:00");
const internet = { id: "internet", name: "Internet", bucket: "essentials", amountSen: 8900, dueDay: 17, startMonth: "2026-01" };

// ---------- T02-04 bill coverage ----------
test("T02-04: a non-debt bill due today is a priority, in its own pay month", () => {
  const c = billCandidates([internet], {}, DAY, 25);
  assert.equal(c.length, 1);
  assert.deepEqual([c[0].key, c[0].tier, c[0].amountSen, c[0].overdue, c[0].month], ["bill:internet_2026-12", TIERS.bill, 8900, false, "2026-12"]);
});
test("T02-04: overdue vs due today vs later; paid, ended and future bills never show", () => {
  const cs = [
    { ...internet },
    { id: "car", name: "Car", bucket: "debt", amountSen: 49000, dueDay: 10, startMonth: "2026-01" },
    { id: "gym", name: "Gym", bucket: "fun", amountSen: 9000, dueDay: 20, startMonth: "2026-01" }, // later this pay month
    { id: "old", name: "Phone", bucket: "debt", amountSen: 5000, dueDay: 5, startMonth: "2026-01", endMonth: "2026-11" }, // ended
    { id: "new", name: "Loan", bucket: "debt", amountSen: 5000, dueDay: 5, startMonth: "2027-02" }, // not started
  ];
  const paid = { "car_2026-12": { commitment: "car", month: "2026-12", date: "2026-12-10" } };
  assert.deepEqual(billCandidates(cs, paid, DAY, 25).map((c) => c.key), ["bill:internet_2026-12"]);
  assert.deepEqual(billCandidates(cs, {}, DAY, 25).map((c) => [c.key, c.overdue]), [["bill:car_2026-12", true], ["bill:internet_2026-12", false]]);
});
test("T02-04: payday boundaries: a bill paid last pay month doesn't come back, an old pay month isn't resurrected", () => {
  const rent = { id: "rent", name: "Rent", bucket: "essentials", amountSen: 100000, dueDay: 26, startMonth: "2026-01" }; // due on / after payday 25 → next pay month
  // 24 Dec: pay month 2026-12 (25 Nov – 24 Dec). Rent for 2026-12 was due 26 Nov; unpaid = overdue.
  assert.deepEqual(billCandidates([rent], {}, "2026-12-24", 25).map((c) => [c.key, c.overdue]), [["bill:rent_2026-12", true]]);
  // 25 Dec: a new pay month (2027-01). Last month's unpaid rent isn't brought back; this one is due the 26th.
  assert.deepEqual(billCandidates([rent], {}, "2026-12-25", 25), []);
  assert.deepEqual(billCandidates([rent], {}, "2026-12-26", 25).map((c) => c.key), ["bill:rent_2027-01"]);
  // Paid the previous occurrence: still only the current one counts.
  assert.deepEqual(billCandidates([rent], { "rent_2026-12": { commitment: "rent", month: "2026-12" } }, "2026-12-24", 25), []);
});
test("T02-04: no plan or no bills means no bill candidates; two bills with one name stay two", () => {
  assert.deepEqual(billCandidates([], {}, DAY, 25), []);
  assert.deepEqual(billCandidates(undefined, undefined, DAY, 25), []);
  const twins = [{ ...internet }, { ...internet, id: "internet2" }];
  assert.deepEqual(billCandidates(twins, {}, DAY, 25).map((c) => c.key).sort(), ["bill:internet2_2026-12", "bill:internet_2026-12"]);
});

// ---------- T02-03 one priority ----------
const cands = () => [
  { key: "list:x", tier: TIERS.optional, at: null },
  { key: "goal:x", tier: TIERS.goal, at: null },
  { key: "run:x", tier: TIERS.plan, at: at(DAY, "10:00") },
  { key: "event:x", tier: TIERS.event, at: at(DAY, "10:00") },
  { key: "bill:today", tier: TIERS.bill, at: at(DAY, "00:00") },
  { key: "bill:overdue", tier: TIERS.bill, at: at("2026-12-16", "00:00") },
];
const perms = (a) => (a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
test("T02-03: overdue → due today → imminent → plan → goal → optional, whatever the order", () => {
  const order = ["bill:overdue", "bill:today", "event:x", "run:x", "goal:x", "list:x"];
  for (const p of perms(cands())) {
    let left = p;
    for (const want of order) {
      const pick = choosePriority(left, { now: NOW });
      assert.equal(pick.key, want);
      left = left.filter((c) => c.key !== want);
    }
    assert.equal(choosePriority(left, { now: NOW }), null);
  }
});
test("T02-03: equal tier and time: the stable key decides, and only one comes back", () => {
  const a = { key: "task:b", tier: 3, at: 5 }, b = { key: "task:a", tier: 3, at: 5 };
  assert.equal(choosePriority([a, b]).key, "task:a");
  assert.equal(choosePriority([b, a]).key, "task:a");
  assert.equal(typeof choosePriority([a, b]), "object");
});
test("T02-03: a bill due today beats an optional suggestion (decision register check)", () => {
  const all = [...optionalCandidates({ toBuy: 2 }, DAY), ...billCandidates([internet], {}, DAY, 25)];
  assert.equal(choosePriority(all, { now: NOW }).key, "bill:internet_2026-12");
  assert.deepEqual(optionalCandidates({ toBuy: 0 }, DAY), []); // no filler
});

// ---------- events and plans ----------
const ev = (id, o) => ({ id, title: id, date: DAY, endDate: DAY, start: "", end: "", repeat: "none", owner: "both", ...o });
test("imminent events: mine or ours, within an hour, not started; all-day ones stay in the agenda", () => {
  const items = eventItems([
    ev("parcel", { start: "10:30" }), ev("late", { start: "11:30" }), ev("gone", { start: "09:30" }),
    ev("allday"), ev("theirs", { start: "10:15", owner: "p2" }), ev("mine", { start: "10:45", owner: "p1" }),
  ], DAY, DAY);
  assert.deepEqual(eventCandidates(items, "p1", NOW).map((c) => [c.key, c.mins]), [["event:parcel:2026-12-17", 30], ["event:mine:2026-12-17", 45]]);
});
test("plans: open runs today and my tasks due today or earlier", () => {
  const c = planCandidates({ runs: [{ id: "s1", title: "Easy run", time: "18:00" }], tasks: [{ id: "t1", title: "Forms", due: DAY }, { id: "t2", title: "Old", due: "2026-12-10" }, { id: "t3", title: "Later", due: "2026-12-20" }] }, DAY);
  assert.deepEqual(c.map((x) => x.key), ["run:s1:2026-12-17", "task:t1:2026-12-17", "task:t2:2026-12-10"]);
  assert.equal(choosePriority(c, { now: NOW }).key, "task:t2:2026-12-10"); // overdue task first in its tier
  assert.deepEqual(goalCandidate(null, DAY), []);
  assert.equal(goalCandidate({ a: { id: "h1", type: "habit", title: "Stretch" }, why: "Daily" }, DAY)[0].destination, "#habits");
});

// ---------- T02-07 Later and Dismiss today ----------
test("T02-07: Later hides for an hour (10.00 → 11.00), and only if still eligible it comes back", () => {
  const all = [...billCandidates([internet], {}, DAY, 25), ...optionalCandidates({ toBuy: 1 }, DAY)];
  const hidden = suppress({}, "bill:internet_2026-12", "later", NOW);
  assert.equal(hidden["bill:internet_2026-12"], NOW + LATER_MS);
  assert.equal(choosePriority(all, { now: NOW, hidden }).key, "list:2026-12-17");
  assert.equal(choosePriority(all, { now: at(DAY, "10:59"), hidden }).key, "list:2026-12-17");
  assert.equal(choosePriority(all, { now: at(DAY, "11:00"), hidden }).key, "bill:internet_2026-12");
  // Paid meanwhile: the bill isn't a candidate any more, so it never comes back.
  const paid = { "internet_2026-12": { commitment: "internet", month: "2026-12" } };
  assert.equal(choosePriority([...billCandidates([internet], paid, DAY, 25), ...optionalCandidates({ toBuy: 1 }, DAY)], { now: at(DAY, "11:00"), hidden }).key, "list:2026-12-17");
  assert.equal(nextExpiry(hidden, NOW), NOW + LATER_MS);
});
test("T02-07: Later never runs past midnight; Dismiss lasts until midnight, then it's gone", () => {
  const late = at(DAY, "23:30"), mid = nextMidnight(late);
  assert.equal(mid, at("2026-12-18", "00:00"));
  assert.equal(suppress({}, "k", "later", late).k, mid);
  const d = suppress({}, "k", "dismiss", NOW);
  assert.equal(d.k, at("2026-12-18", "00:00"));
  assert.equal(choosePriority([{ key: "k", tier: 1, at: 0 }], { now: at(DAY, "23:59"), hidden: d }), null);
  assert.equal(choosePriority([{ key: "k", tier: 1, at: 0 }], { now: at("2026-12-18", "00:00"), hidden: d }).key, "k");
  assert.deepEqual(cleanHidden(d, at("2026-12-18", "00:01")), {}); // yesterday's keys are cleared
});
test("T02-07: a broken stored map is ignored safely", () => {
  assert.deepEqual(cleanHidden("nope", NOW), {});
  assert.deepEqual(cleanHidden({ a: "x", b: NaN, c: NOW + 99 * 86400000, d: NOW + 1000 }, NOW), { d: NOW + 1000 });
  assert.deepEqual(suppress(null, "k", "later", NOW), { k: NOW + LATER_MS });
});

// ---------- T02-09 My Today ----------
test("T02-09: absent prefs give the defaults; an empty favourites list stays empty", () => {
  assert.deepEqual(cleanToday(undefined), DEFAULTS);
  assert.deepEqual(cleanToday({}), DEFAULTS);
  assert.deepEqual(cleanToday({ favourites: [] }).favourites, []);
  assert.deepEqual(cleanToday({ opening: "today", shortcuts: ["meals", "diary"], favourites: ["ledger"] }), { opening: "today", shortcuts: ["meals", "diary"], favourites: ["ledger"] });
});
test("T02-09: malformed reads are trimmed safely: unknown, repeated, too many", () => {
  const t = cleanToday({ opening: "nowhere", shortcuts: ["meals", "meals", "x"], favourites: ["habits", "habits", "mood", "stocky", "meals", "ledger"] });
  assert.equal(t.opening, "resume");
  assert.deepEqual(t.shortcuts, ["meals", "ledger"]);
  assert.deepEqual(t.favourites, ["habits", "stocky", "meals"]);
  assert.deepEqual(cleanToday({ shortcuts: "ledger", favourites: "habits" }), DEFAULTS);
  assert.deepEqual(cleanToday([1, 2]), DEFAULTS);
});
test("T02-09: saving checks two different shortcuts and zero to three unique cards", () => {
  assert.equal(checkToday({ opening: "today", shortcuts: ["ledger", "ledger"], favourites: [] }).error, "Choose two different shortcuts.");
  assert.equal(checkToday({ opening: "today", shortcuts: ["ledger", "stocky"], favourites: ["habits", "stocky", "meals", "ledger"] }).ok, false);
  assert.equal(checkToday({ opening: "today", shortcuts: ["ledger", "stocky"], favourites: ["habits", "habits"] }).ok, false);
  assert.equal(checkToday({ opening: "moon", shortcuts: ["ledger", "stocky"], favourites: [] }).ok, false);
  for (const f of [[], ["habits"], ["habits", "ledger"], ["habits", "ledger", "meals"]]) assert.equal(checkToday({ opening: "resume", shortcuts: ["ledger", "stocky"], favourites: f }).ok, true);
});
test("T02-09: an older backup without today keeps the account's choices; one with it wins", () => {
  const existing = { person: "p1", today: { opening: "today" } };
  assert.deepEqual(keepToday({ person: "p1", boards: {} }, existing).today, { opening: "today" });
  assert.deepEqual(keepToday({ person: "p1", today: { opening: "calendar" } }, existing).today, { opening: "calendar" });
  assert.equal(keepToday({ person: "p1" }, null).today, undefined);
});

// ---------- T02-01 opening ----------
test("T02-01: a real link wins; just named leaves it to onboarding; no choice keeps the old flow", () => {
  assert.equal(openingFor({ launch: "#health", opening: "today" }), null);
  assert.equal(openingFor({ launch: "#idea", opening: "today" }), null);
  assert.equal(openingFor({ launch: "", named: true, opening: "today" }), null);
  assert.equal(openingFor({ launch: "", opening: undefined, resume: "#habits" }), "#habits");
  assert.equal(openingFor({ launch: "#", opening: "resume", resume: "" }), "");
  assert.equal(openingFor({ launch: "", opening: "today", resume: "#habits" }), "#today");
  assert.equal(openingFor({ launch: "", opening: "weight" }), "#grow");
  assert.equal(openingFor({ launch: "", opening: "calendar" }), "#calendar");
  assert.equal(openingFor({ launch: "", opening: "bogus", resume: "#mood" }), "#mood");
});

// ---------- T02-02 routes ----------
test("T02-02: #today is its own page, apart from Grow's Today and Health", () => {
  assert.equal(viewOf("#today", "meals"), "today");
  assert.equal(viewOf("#grow", "meals"), "grow");
  assert.equal(viewOf("#health", "meals"), "home");
  assert.equal(viewOf("#today/x", "meals"), "meals"); // exact only
  assert.equal(placeName("#today"), "Today");
  assert.equal(placeName("#grow"), "Grow · My day");
  assert.equal(areaOf("#today"), "today");
  assert.notEqual(areaOf("#today"), areaOf("#ledger")); // leaving Today for Ledger offers the way back
});

// ---------- T02-11 shared updates ----------
test("T02-11: shared updates carry only allowlisted shared facts", () => {
  const MARK = "SECRET-MARKER";
  const out = sharedUpdates({
    day: DAY, self: "p1", nameOf: (p) => (p === "p2" ? "Lina" : "Amir"),
    commitments: [internet], paid: { "internet_2026-12": { commitment: "internet", month: "2026-12", date: DAY, by: "p2", at: at(DAY, "09:00") } },
    events: [
      { id: "e1", owner: "both", title: "Family dinner", created: at(DAY, "08:00"), createdBy: "p2" },
      { id: "e0", owner: "both", title: "Mine", created: at(DAY, "07:00"), createdBy: "p1" }, // you know what you added
      { id: "e2", owner: "p2", title: MARK, created: at(DAY, "08:30"), createdBy: "p2" }, // a plan just for Lina
      { id: "e3", owner: "both", title: "Old", created: at("2026-12-10"), createdBy: "p2" },
    ],
  });
  assert.deepEqual(out.map((u) => u.text), ["Internet marked paid by Lina.", 'Lina added "Family dinner" to the Calendar.']);
  assert.ok(!JSON.stringify(out).includes(MARK));
});

// ---------- T02-08 calendar card ----------
test("T02-08: the next two mine-or-ours plans, repeats and multi-day once, started ones out", () => {
  const events = [
    ev("gone", { start: "09:00" }), ev("dinner", { start: "18:30" }), ev("theirs", { owner: "p2", start: "12:00" }),
    ev("trip", { date: "2026-12-16", endDate: "2026-12-19" }), // started yesterday, still on
    ev("weekly", { date: "2026-12-03", repeat: "weekly", start: "20:00" }),
  ];
  const items = eventItems(events, DAY, "2026-12-31");
  const u = upcoming(items, "p1", NOW);
  assert.deepEqual(u.map((x) => x.key), ["event:trip:2026-12-16", "event:dinner:2026-12-17"]);
  assert.equal(u[0].shown, DAY);
  const more = upcoming(items, "p1", NOW, { n: 5 });
  assert.deepEqual(more.map((x) => x.key), ["event:trip:2026-12-16", "event:dinner:2026-12-17", "event:weekly:2026-12-17", "event:weekly:2026-12-24", "event:weekly:2026-12-31"]);
  assert.ok(!more.some((x) => x.sourceId === "theirs" || x.sourceId === "gone"));
  assert.equal(isoOf(new Date(NOW)), DAY);
});
