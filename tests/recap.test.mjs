import test from "node:test";
import assert from "node:assert/strict";
import { weekKey, weekNo, monthLength, prevMonth, step, sums, weekView, monthView, slotFor, placeAll, photoDay, drag, weekOfMonth } from "../public/logic/recap.js";
import RECAP from "../public/features/recap/recapart.js";

const ph = (at) => ({ at, z: 1, x: 0.5, y: 0.4 });

test("weeks start on Monday and week 1 holds 1 January", () => {
  assert.equal(weekKey("2027-01-01"), "2026-12-28");
  assert.equal(weekKey("2026-12-28"), "2026-12-28");
  assert.equal(weekKey("2027-01-03"), "2026-12-28");
  assert.equal(weekNo("2026-12-28"), 1);
  assert.equal(weekNo("2026-12-21"), 52);
  assert.equal(weekNo("2027-01-04"), 2);
  assert.equal(weekNo("2024-01-01"), 1);
});
test("months of 28, 29, 30 and 31 days, and stepping", () => {
  assert.deepEqual(["2027-02", "2028-02", "2026-04", "2026-12"].map(monthLength), [28, 29, 30, 31]);
  assert.deepEqual(["2027-02", "2028-02", "2026-04", "2026-12"].map((m) => monthView({}, {}, m).length), [28, 29, 30, 31]);
  assert.equal(prevMonth("2027-01"), "2026-12");
  assert.equal(step("month", "2027-01-31", 1), "2027-02-01");
  assert.equal(step("week", "2027-01-01", -1), "2026-12-25");
});
test("a week counts toward the month that holds its Thursday", () => {
  const weeks = { "2026-12-28": { km: "10" }, "2027-01-04": { km: "1,002.5", hours: "2" }, "2027-01-25": { km: "5" }, "2027-02-01": { km: "99" } };
  assert.deepEqual(sums(weeks, "2026-12"), { km: 10, hours: null, kcal: null }); // Thursday 31 Dec
  assert.deepEqual(sums(weeks, "2027-01"), { km: 1007.5, hours: 2, kcal: null });
});
test("a week across two months puts each photo in its own month", () => {
  const weeks = { "2026-12-28": { ph: { 2: ph(1), 4: ph(2) } } }; // Wed 30 Dec, Fri 1 Jan
  const dec = monthView(weeks, {}, "2026-12"), jan = monthView(weeks, {}, "2027-01");
  assert.deepEqual([...dec.days], [30]); assert.equal(dec.photos[3].at, 1); assert.equal(dec.photos[0], undefined);
  assert.deepEqual([...jan.days], [1]); assert.equal(jan.photos[0].at, 2);
  assert.deepEqual(jan.photos[0].from, { kind: "week", key: "2026-12-28", slot: "4" });
});
test("a typed value, chosen photo or tapped day always wins", () => {
  const weeks = { "2027-01-04": { km: "10", kcal: "500", ph: { 0: ph(1), 1: ph(2), 2: null } }, "2026-12-07": { km: "12.4" } };
  const auto = monthView(weeks, {}, "2027-01");
  assert.equal(auto.km, "10"); assert.equal(auto.vkm, "−2.4"); assert.equal(auto.vkcal, ""); // nothing last month to compare
  assert.equal(auto.name, "JAN"); assert.deepEqual([...auto.days], [4, 5]); assert.equal(auto.photos[0].at, 1); // the first one that week
  const mine = monthView(weeks, { "2027-01": { km: "42", vkcal: "+1", name: "JANUARI", days: { 4: false, 20: true, 6: null }, ph: { 0: ph(9), best: ph(8), 2: null } } }, "2027-01");
  assert.equal(mine.km, "42"); assert.equal(mine.vkm, "+29.6"); assert.equal(mine.vkcal, "+1"); assert.equal(mine.name, "JANUARI");
  assert.deepEqual([...mine.days], [5, 20]); assert.equal(mine.photos[0].at, 9); assert.equal(mine.photos[0].from.kind, "month"); assert.equal(mine.photos.best.at, 8); assert.equal(mine.photos[2], undefined);
  assert.equal(weekView({ "2027-01-04": { num: "7", km: "1234.56" } }, "2027-01-04").num, "7");
  assert.equal(weekView({ "2027-01-04": { km: "1234.56" } }, "2027-01-04").km, "1,234.6");
  assert.equal(weekView({}, "2027-01-04").num, 2);
});
test("photos go to their own day or week, the rest to the next empty box", () => {
  assert.deepEqual([1, 7, 8, 14, 15, 21, 22, 31].map(weekOfMonth), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(slotFor("week", "2026-12-28", "2027-01-02"), "5");
  assert.equal(slotFor("week", "2026-12-28", "2027-01-04"), null);
  assert.equal(slotFor("month", "2027-01", "2027-01-22"), "3");
  assert.deepEqual(placeAll("week", "2026-12-28", [null, "2026-12-28", "2026-12-28", "2025-01-01"], ["1"]), ["2", "0", "3", "4"]);
  assert.deepEqual(placeAll("month", "2027-01", [null, null], ["best", "0", "1", "2"]), ["3", null]);
});

// A JPEG header with an XMP block first, then EXIF holding DateTimeOriginal.
function jpeg(stamp, { le = true, xmp = true } = {}) {
  const t = new DataView(new ArrayBuffer(70)), w2 = (o, v) => t.setUint16(o, v, le), w4 = (o, v) => t.setUint32(o, v, le);
  t.setUint16(0, le ? 0x4949 : 0x4d4d); w2(2, 42); w4(4, 8); w2(8, 1); w2(10, 0x8769); w2(12, 4); w4(14, 1); w4(18, 26);
  w2(26, 1); w2(28, 0x9003); w2(30, 2); w4(32, 20); w4(36, 44);
  [...stamp].forEach((c, i) => t.setUint8(44 + i, c.charCodeAt(0)));
  const seg = (b) => [0xff, 0xe1, (b.length + 2) >> 8, (b.length + 2) & 255, ...b], str = (s) => [...s].map((c) => c.charCodeAt(0));
  return new Uint8Array([0xff, 0xd8, ...(xmp ? seg(str("http://ns.adobe.com/xap/1.0/\0")) : []), ...seg([...str("Exif\0\0"), ...new Uint8Array(t.buffer)]), 0xff, 0xda]).buffer;
}
test("the camera's date is read from a JPEG, and nothing else is guessed", () => {
  assert.equal(photoDay(jpeg("2027:01:02 08:10:00")), "2027-01-02");
  assert.equal(photoDay(jpeg("2026:12:30 08:10:00", { le: false, xmp: false })), "2026-12-30");
  assert.equal(photoDay(jpeg("0000:00:00 00:00:00")), null);
  assert.equal(photoDay(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]).buffer), null);
  assert.equal(photoDay(new ArrayBuffer(0)), null);
});
test("dragging stops at the photo's edges", () => {
  assert.equal(drag(0.5, 1000, 600, 400), 0);
  assert.equal(drag(0.5, -50, 600, 400), 0.75);
  assert.equal(drag(0.5, 30, 400, 400), 0.5);
});
test("the bib's boxes are where the handed-over drawing put them", () => {
  assert.deepEqual(RECAP.week.photos.map((b) => [b.x, b.y, b.w, b.h]), [[66, 585, 467, 198], [551, 585, 467, 198], [66, 838, 467, 198], [551, 838, 467, 198], [66, 1091, 467, 198], [551, 1091, 467, 198], [66, 1344, 467, 198]]);
  assert.deepEqual(RECAP.month.photos.map((b) => [b.x, b.y, b.w, b.h]), [[66, 585, 467, 486], [551, 585, 225, 249], [793, 585, 225, 249], [551, 892, 225, 249], [793, 892, 225, 249]]);
  assert.deepEqual(RECAP.month.day(31), { x: 693, y: 1379, w: 57, h: 35 });
});
