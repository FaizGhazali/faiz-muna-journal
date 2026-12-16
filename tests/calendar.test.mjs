import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isDate, isTime, shiftMonth, monthGrid, weekday, parseCalHash, occurrences, checkEvent, mayEdit, restoreEvent, overlapsWith,
  eventItems, indexItems, agenda, visible, dotsOf, mergeById, malaysiaDate, repeatText, endFor, MAX, nextBusy,
} from "../public/logic/calendar.js";
import { billsBetween, paidKey } from "../public/logic/moneyplan.js";
import { viewOf } from "../public/logic/grow.js";

test("real and impossible dates, leap years, times", () => {
  for (const d of ["2026-12-16", "2024-02-29", "2000-02-29", "2026-01-31"]) assert.ok(isDate(d), d);
  for (const d of ["2026-02-29", "1900-02-29", "2026-04-31", "2026-13-01", "2026-00-10", "26-1-1", "", null, "2026-12-16x"]) assert.ok(!isDate(d), String(d));
  assert.ok(isTime("00:00") && isTime("23:59") && !isTime("24:00") && !isTime("9:00") && !isTime("12:60"));
  assert.equal(endFor("19:30"), "20:30");
  assert.equal(endFor("23:30"), "23:59");
});

test("month moves clamp the day; Dec to Jan", () => {
  assert.equal(shiftMonth("2026-01-31", 1), "2026-02-28");
  assert.equal(shiftMonth("2028-01-31", 1), "2028-02-29");
  assert.equal(shiftMonth("2026-12-16", 1), "2027-01-16");
  assert.equal(shiftMonth("2027-01-10", -1), "2026-12-10");
  assert.equal(shiftMonth("2026-03-31", -1), "2026-02-28");
});

test("Monday-first grids of 4, 5 and 6 weeks with adjacent days", () => {
  assert.equal(weekday("2026-12-14"), 0); // Monday
  assert.equal(weekday("2026-12-20"), 6); // Sunday
  const feb = monthGrid("2021-02"); // 1 Feb 2021 is a Monday, 28 days
  assert.equal(feb.weeks.length, 4);
  assert.equal(monthGrid("2026-12").weeks.length, 5);
  const six = monthGrid("2026-08"); // starts on a Saturday, 31 days
  assert.equal(six.weeks.length, 6);
  assert.equal(six.from, "2026-07-27");
  assert.equal(six.to, "2026-09-06");
  assert.ok(six.weeks.every((w) => w.length === 7 && weekday(w[0]) === 0));
});

test("the address: #calendar and #calendar/<date>, impossible dates fall back to today", () => {
  assert.equal(viewOf("#calendar", "meals"), "calendar");
  assert.equal(viewOf("#calendar/2026-12-01", "meals"), "calendar");
  assert.deepEqual(parseCalHash("#calendar", "2026-12-16"), { date: "2026-12-16", ok: true });
  assert.deepEqual(parseCalHash("#calendar/2027-02-28", "2026-12-16"), { date: "2027-02-28", ok: true });
  assert.deepEqual(parseCalHash("#calendar/2027-02-29", "2026-12-16"), { date: "2026-12-16", ok: false });
  assert.deepEqual(parseCalHash("#calendar/<script>", "2026-12-16"), { date: "2026-12-16", ok: false });
  assert.equal(parseCalHash("#grow", "2026-12-16"), null);
});

test("Malaysia's date across midnight", () => {
  // 16:30 UTC on 16 Dec = 00:30 on 17 Dec in Kuala Lumpur
  assert.equal(malaysiaDate(Date.UTC(2026, 11, 16, 16, 30)), "2026-12-17");
  assert.equal(malaysiaDate(Date.UTC(2026, 11, 16, 15, 59)), "2026-12-16");
  assert.equal(malaysiaDate(Date.UTC(2026, 11, 31, 16, 0)), "2027-01-01");
});

test("repeats: only inside the window, missing dates skipped", () => {
  const ev = (date, repeat) => ({ id: "x", date, endDate: date, repeat });
  assert.deepEqual(occurrences(ev("2026-01-31", "monthly"), "2026-01-01", "2026-06-30"), ["2026-01-31", "2026-03-31", "2026-05-31"]);
  assert.deepEqual(occurrences(ev("2024-02-29", "yearly"), "2024-01-01", "2028-12-31"), ["2024-02-29", "2028-02-29"]);
  assert.deepEqual(occurrences(ev("2026-12-02", "weekly"), "2026-12-14", "2026-12-31"), ["2026-12-16", "2026-12-23", "2026-12-30"]);
  // a series started long ago is worked out only for the window, never from its start
  const far = occurrences(ev("1990-01-01", "weekly"), "2026-12-01", "2026-12-31");
  assert.equal(far.length, 4); // the Mondays of December 2026
  assert.deepEqual(occurrences(ev("2027-01-05", "weekly"), "2026-12-01", "2026-12-31"), []);
  assert.deepEqual(occurrences(ev("2026-12-10", "yearly"), "2026-12-01", "2027-12-31"), ["2026-12-10", "2027-12-10"]);
  assert.ok(occurrences(ev("2000-01-01", "weekly"), "2000-01-01", "2199-12-31").length <= 500);
  assert.match(repeatText("monthly", "2026-01-31"), /skipped/);
  assert.match(repeatText("yearly", "2028-02-29"), /skipped/);
  assert.equal(repeatText("weekly", "2026-12-16"), "Every Wednesday.");
});

test("a multi-day plan from the month before shows in this month", () => {
  const trip = { id: "t", date: "2026-11-28", endDate: "2026-12-02", repeat: "none", title: "Trip", owner: "both" };
  assert.deepEqual(occurrences(trip, "2026-11-30", "2027-01-03"), ["2026-11-28"]);
  const idx = indexItems(eventItems([trip], "2026-11-30", "2027-01-03"), "2026-11-30", "2027-01-03");
  assert.deepEqual([...idx.keys()], ["2026-11-30", "2026-12-01", "2026-12-02"]);
  assert.equal(mergeById([trip], [trip, { id: "r" }]).length, 2);
});

const base = { title: "  Dinner   for two ", date: "2026-12-16", allDay: true, owner: "both", repeat: "none" };
test("checking a plan: title only saves, strings trimmed and capped", () => {
  const { errors, doc } = checkEvent(base, { self: "p1", now: 5 });
  assert.equal(errors, null);
  assert.deepEqual(doc, { title: "Dinner for two", date: "2026-12-16", endDate: "2026-12-16", start: "", end: "", zone: "Asia/Kuala_Lumpur",
    repeat: "none", owner: "both", createdBy: "p1", by: "p1", place: "", note: "", link: null, created: 5, updated: 5 });
  assert.ok(Object.values(doc).every((v) => v !== undefined));
});
test("checking a plan: everything that's refused", () => {
  const e = (f, o = { self: "p1", now: 1 }) => checkEvent({ ...base, ...f }, o).errors || {};
  assert.ok(e({ title: "   " }).title);
  assert.ok(e({ title: "x".repeat(MAX.title + 1) }).title);
  assert.ok(e({ place: "x".repeat(MAX.place + 1) }).place);
  assert.ok(e({ note: "x".repeat(MAX.note + 1) }).note);
  assert.ok(e({ date: "2026-02-30" }).date);
  assert.ok(e({ allDay: false, start: "25:00", end: "26:00" }).start);
  assert.ok(e({ allDay: false, start: "10:00", end: "10:00" }).end);
  assert.ok(e({ allDay: false, start: "10:00", end: "09:00" }).end);
  assert.ok(e({ multi: true, endDate: "2026-12-10" }).endDate);
  assert.ok(e({ repeat: "daily" }).repeat);
  assert.ok(e({ repeat: "weekly", multi: true, endDate: "2026-12-18" }).repeat);
  assert.ok(e({ link: "evil" }).link);
  assert.ok(e({ owner: "p2" }).owner); // can't add a plan as the other person
  assert.ok(e({}, { self: null, now: 1 }).form); // unknown sign-in
  assert.ok(e({}, { self: "family", now: 1 }).form); // the old widget login
  const ok = checkEvent({ ...base, allDay: false, start: "19:30", end: "21:00", link: "stocky", multi: false }, { self: "p2", now: 1 }).doc;
  assert.equal(ok.start, "19:30");
  assert.deepEqual(ok.link, { journal: "stocky" });
  const multi = checkEvent({ ...base, multi: true, endDate: "2026-12-18", start: "10:00" }, { self: "p1", now: 1 }).doc;
  assert.equal(multi.endDate, "2026-12-18");
  assert.equal(multi.start, ""); // multi-day is all day in v1
});
test("editing keeps owner and creator, stamps the editor", () => {
  const old = { owner: "p1", createdBy: "p1", created: 3 };
  const { doc } = checkEvent({ ...base, owner: "both" }, { self: "p1", old, now: 9 });
  assert.equal(doc.owner, "p1");
  assert.equal(doc.created, 3);
  const shared = checkEvent(base, { self: "p2", old: { owner: "both", createdBy: "p1", created: 3 }, now: 9 }).doc;
  assert.equal(shared.createdBy, "p1");
  assert.equal(shared.by, "p2");
});
test("who may change a plan", () => {
  assert.ok(mayEdit({ owner: "both" }, "p1") && mayEdit({ owner: "both" }, "p2"));
  assert.ok(mayEdit({ owner: "p1" }, "p1") && !mayEdit({ owner: "p1" }, "p2"));
  assert.ok(!mayEdit({ owner: "both" }, null) && !mayEdit({ owner: "both" }, "family"));
});
test("backup restore never overwrites the other person's plan", () => {
  const mine = { title: "Run", date: "2026-12-16", endDate: "2026-12-16", start: "", end: "", zone: "Asia/Kuala_Lumpur", repeat: "none", owner: "p1", createdBy: "p1", by: "p1", place: "", note: "", link: null, created: 1, updated: 2 };
  assert.equal(restoreEvent(mine, null, "p1").by, "p1");
  assert.equal(restoreEvent(mine, null, "p2"), null); // theirs
  const shared = { ...mine, owner: "both" };
  assert.equal(restoreEvent(shared, null, "p2"), null); // p1 made it: p1 loads it back (rules: createdBy is the creator)
  assert.equal(restoreEvent(shared, { ...shared }, "p2").by, "p2"); // already here: either can restore the shared copy
  assert.equal(restoreEvent(shared, { ...shared, createdBy: "p2" }, "p1"), null); // a different plan under the same id
  assert.equal(restoreEvent(shared, { ...shared, owner: "p2" }, "p1"), null);
  assert.equal(restoreEvent({ ...mine, title: "" }, null, "p1"), null);
  assert.equal(restoreEvent(mine, null, null), null);
});
test("overlap hint for the same person only", () => {
  const a = { id: "a", date: "2026-12-16", repeat: "none", start: "19:00", end: "20:00", owner: "p1" };
  const b = { id: "b", date: "2026-12-16", repeat: "none", start: "19:30", end: "21:00", owner: "both" };
  const c = { id: "c", date: "2026-12-16", repeat: "none", start: "19:30", end: "21:00", owner: "p2" };
  const d = { id: "d", date: "2026-12-16", repeat: "none", start: "20:00", end: "21:00", owner: "p1" };
  assert.deepEqual(overlapsWith(a, [b, c, d], "2026-12-16").map((x) => x.id), ["b"]);
});
test("one index: ordering, dedupe by key, filters, agenda, dots", () => {
  const it = (key, source, date, title, start = "") => ({ key, source, date, endDate: date, start, title });
  const idx = indexItems([
    it("event:1:2026-12-16", "event", "2026-12-16", "Dinner", "19:30"),
    it("ledger:b", "ledger", "2026-12-16", "Car loan"),
    it("holiday:h", "holiday", "2026-12-16", "Zed Day"),
    it("event:2:2026-12-16", "event", "2026-12-16", "Dinner", "19:30"), // same title, different plan: both stay
    it("event:1:2026-12-16", "event", "2026-12-16", "Dinner", "19:30"), // a double from two queries: once
    it("running:s", "running", "2026-12-17", "Easy run"),
  ], "2026-11-30", "2027-01-03");
  assert.deepEqual(idx.get("2026-12-16").map((x) => x.key), ["holiday:h", "ledger:b", "event:1:2026-12-16", "event:2:2026-12-16"]);
  assert.equal(visible(idx.get("2026-12-16"), ["ledger"]).hidden, 1);
  assert.deepEqual(agenda(idx, "2026-12-01", "2026-12-31", ["grow"]).map((d) => d.date), ["2026-12-16"]);
  assert.deepEqual(dotsOf(idx.get("2026-12-16")), ["event", "holiday", "ledger"]);
  assert.equal(nextBusy(idx, "2026-12-16", "2027-01-03"), "2026-12-17");
});

test("Ledger bills on their real due dates with the right pay-month key", () => {
  const cs = [
    { id: "car", name: "Car loan", bucket: "debt", amountSen: 100000, dueDay: 5 }, // before payday 25
    { id: "card", name: "Card", bucket: "debt", amountSen: 5000, dueDay: 27 }, // on/after payday: next pay month
    { id: "rent", name: "Rent", bucket: "essentials", amountSen: 9000, dueDay: 31 }, // month end, on/after payday: paid from the next pay month
  ];
  const rows = billsBetween(cs, {}, "2026-11-30", "2027-01-03", 25);
  const pick = (id) => rows.filter((r) => r.c.id === id).map((r) => [r.due, r.month]);
  assert.deepEqual(pick("car"), [["2026-12-05", "2026-12"]]);
  assert.deepEqual(pick("card"), [["2026-12-27", "2027-01"]]);
  assert.deepEqual(pick("rent"), [["2026-11-30", "2026-12"], ["2026-12-31", "2027-01"]]);
  const paid = { [paidKey("car", "2026-12")]: { amountSen: 100000, date: "2026-12-04" } };
  assert.ok(billsBetween(cs, paid, "2026-12-01", "2026-12-31", 25).find((r) => r.c.id === "car").paid);
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length);
});
