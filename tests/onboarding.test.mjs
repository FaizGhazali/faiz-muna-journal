import test from "node:test";
import assert from "node:assert/strict";
import { resolvePeople, selfState, initialDestination, cleanName, cleanInterest, readCm, profilePatch, alreadySaved, keepProfile } from "../public/logic/onboarding.js";
import { bmiOf, range, hasHeight } from "../public/logic/bmi.js";
import { bmr, burnOf, intakeRange, canEstimate } from "../public/logic/meals.js";

const legacy = [{ id: "p1", name: "Sam", age: 34, sex: "Male", cm: 170, born: "1992-03-01", extra: "kept" }, { id: "p2", name: "Aya", age: 31, sex: "Female", cm: 160 }];

test("p2 alone, named only in their own prefs, is a valid one-person roster", () => {
  const { people, error } = resolvePeople(null, { p2: { person: "p2", profile: { name: "  Aya  " }, interest: "ledger" } });
  assert.equal(error, null);
  assert.deepEqual(people, [{ id: "p2", name: "Aya" }]);
});

test("no fake partner, no placeholder measurements", () => {
  const { people } = resolvePeople(null, { p1: { person: "p1", profile: { name: "Sam" } }, p2: null });
  assert.equal(people.length, 1);
  assert.equal("cm" in people[0], false);
  assert.equal("age" in people[0], false);
});

test("legacy rows stay as they are, in their order, with unknown keys kept", () => {
  const { people } = resolvePeople(legacy, {});
  assert.deepEqual(people, legacy);
});

test("a valid overlay wins for its field only", () => {
  const { people } = resolvePeople(legacy, { p1: { person: "p1", profile: { cm: 172, name: "Sammy", age: 0, sex: "X" } } });
  assert.equal(people[0].cm, 172);
  assert.equal(people[0].name, "Sammy");
  assert.equal(people[0].age, 34); // 0 is not a real age
  assert.equal(people[0].sex, "Male"); // an unknown sex is ignored, never defaulted
  assert.equal(people[0].extra, "kept");
});

test("an explicit cleared birth date hides the legacy one; nonsense is ignored", () => {
  assert.equal("born" in resolvePeople(legacy, { p1: { person: "p1", profile: { born: null } } }).people[0], false);
  assert.equal(resolvePeople(legacy, { p1: { person: "p1", profile: { born: "1992-13-01" } } }).people[0].born, "1992-03-01");
});

test("an overlay must name its own person; other prefs fields never leak in", () => {
  const { people } = resolvePeople(null, { p1: { person: "p2", profile: { name: "Impostor" } }, p2: { person: "p2", profile: { name: "Aya" }, boards: { x: 1 }, focus: "Read" } });
  assert.deepEqual(people, [{ id: "p2", name: "Aya" }]);
});

test("a person named only in prefs joins an older roster after it", () => {
  const { people } = resolvePeople([legacy[0]], { p2: { person: "p2", profile: { name: "Aya" } } });
  assert.deepEqual(people.map((p) => p.id), ["p1", "p2"]);
});

test("malformed config/people is an error, never rewritten", () => {
  for (const bad of [{ people: 1 }, [{ id: "p1", name: "A" }, { id: "p1", name: "B" }], [{ id: "p3", name: "C" }], [{ id: "p1" }], [{ id: "p1", name: "  " }]])
    assert.equal(resolvePeople(bad, {}).error, "malformed");
});

test("setup shows only when the server confirmed no name", () => {
  const none = resolvePeople(null, {}).people;
  assert.equal(selfState("p2", undefined, { doc: null, confirmed: true }, none), "unknown"); // config not heard
  assert.equal(selfState("p2", null, { doc: null, confirmed: false }, none), "unknown"); // cache only / pending
  assert.equal(selfState("p2", null, { doc: null, confirmed: true }, none), "needs-name");
  assert.equal(selfState("p1", legacy, { doc: null, confirmed: false }, legacy), "named"); // existing households go straight through
  assert.equal(selfState(null, null, { confirmed: true }, none), "unknown");
});

test("destination: a requested link wins, then the interest, else the picker", () => {
  assert.equal(initialDestination("ledger", "#calendar/2026-12-17"), "#calendar/2026-12-17");
  assert.equal(initialDestination("ledger", ""), "#ledger");
  assert.equal(initialDestination("weight", "#"), "#grow");
  assert.equal(initialDestination("meals"), "#meals");
  assert.equal(initialDestination("diary"), "#diary");
  assert.equal(initialDestination("stocky"), "#stocky");
  assert.equal(initialDestination(null, ""), null);
  assert.equal(initialDestination("calendar", ""), null);
});

test("names and interests are tidied; markup stays text for esc()", () => {
  assert.equal(cleanName("  Aya   binti  Ali "), "Aya binti Ali");
  assert.equal(cleanName("   "), "");
  assert.equal(cleanName("x".repeat(60)).length, 40);
  assert.equal(cleanName("<b>Aya</b>"), "<b>Aya</b>"); // escaped when drawn, not mangled here
  assert.equal(cleanInterest("ledger"), "ledger");
  assert.equal(cleanInterest("calendar"), null);
});

test("height: whole cm 100–250 only", () => {
  assert.deepEqual(readCm("170"), { cm: 170 });
  for (const bad of ["", "0", "99", "251", "170.5", "abc"]) assert.ok(readCm(bad).error, bad);
});

test("the setup patch touches only the profile, interest and stamps", () => {
  const before = { person: "p2", focus: "Read", created: 1, boards: { ledger: [] }, profile: { cm: 160 } };
  const out = profilePatch("p2", before, { profile: { name: "Aya" }, interest: "ledger" }, 5);
  assert.deepEqual(out, { person: "p2", profile: { cm: 160, name: "Aya" }, updated: 5, interest: "ledger" }); // created kept (not resent)
  assert.equal(profilePatch("p2", null, { profile: { name: "Aya" }, interest: null }, 5).created, 5);
  assert.equal("interest" in profilePatch("p1", null, { profile: { cm: 170 } }, 5), false); // a height save leaves the interest alone
});

test("a retry that finds its own save already there writes nothing", () => {
  assert.equal(alreadySaved({ profile: { name: "Aya" }, interest: "ledger" }, { profile: { name: "Aya" }, interest: "ledger" }), true);
  assert.equal(alreadySaved({ profile: { name: "Aya" } }, { profile: { name: "Aya" }, interest: null }), true);
  assert.equal(alreadySaved({ profile: { name: "Ayu" } }, { profile: { name: "Aya" } }), false);
  assert.equal(alreadySaved(null, { profile: { name: "Aya" } }), false);
});

test("an older backup keeps the profile and start choice", () => {
  const existing = { person: "p1", profile: { name: "Sam", cm: 170 }, interest: "ledger", baselineSince: "2026-12-01" };
  assert.deepEqual(keepProfile({ person: "p1", boards: {} }, existing), { person: "p1", boards: {}, profile: { name: "Sam", cm: 170 }, interest: "ledger" });
  assert.deepEqual(keepProfile({ person: "p1", profile: { cm: 172 }, interest: null }, existing).profile, { name: "Sam", cm: 172 });
  assert.equal(keepProfile({ person: "p1", interest: null }, existing).interest, null);
  assert.deepEqual(keepProfile({ person: "p1" }, null), { person: "p1" });
});

test("no height = no BMI or range, never NaN", () => {
  assert.equal(hasHeight({ name: "Aya" }), false);
  assert.equal(bmiOf({ name: "Aya" }, 60), null);
  assert.equal(range({ name: "Aya" }), null);
  assert.equal(bmiOf({ cm: 170 }, 60), 20.8);
  assert.equal(bmiOf({ cm: 0 }, 60), null);
});

test("no profile = no calorie estimate, and a missing sex is never Male", () => {
  const partial = { cm: 170, age: 30 };
  assert.equal(canEstimate(partial), false);
  assert.equal(bmr(partial, 60), null);
  assert.deepEqual(burnOf(partial, 60), { kcal: null, measured: false });
  assert.deepEqual(burnOf(partial, 60, { measured: 2200 }), { kcal: 2200, measured: true }); // a watch total still shows
  assert.equal(intakeRange(partial, 60, 2200), null);
  assert.equal(intakeRange({ ...partial, sex: "Female" }, 60, 2200).goal, "keep");
});

test("a cleared height, age or sex (null) hides the legacy value; a later value shows again", () => {
  const rows = [{ id: "p1", name: "Amir", cm: 170, age: 34, sex: "Male" }];
  const p = resolvePeople(rows, { p1: { person: "p1", profile: { cm: null, age: null, sex: null } } }).people[0];
  assert.equal("cm" in p || "age" in p || "sex" in p, false);
  assert.equal(p.name, "Amir");
  const q = resolvePeople(rows, { p1: { person: "p1", profile: { cm: 168, age: null, sex: "Male" } } }).people[0];
  assert.deepEqual([q.cm, "age" in q, q.sex], [168, false, "Male"]);
});
