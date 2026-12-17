// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanMode, cleanLinked, linkedMode, modeWhy, buyId, nextGen, ledgerTxnId, dupReceipt, listTicks, effectsOf, undoPlan, ledgerNear, readAmount } from "../public/logic/linked.js";

test("choices: unknown means Ask me, only known kinds are kept", () => {
  assert.equal(cleanMode("auto"), "auto");
  assert.equal(cleanMode("yes"), "ask");
  assert.equal(cleanMode(undefined), "ask");
  assert.deepEqual(cleanLinked({ list: "never", stock: "auto", x: 1 }), { list: "never" });
  assert.deepEqual(cleanLinked({ list: "sometimes" }), {});
  assert.deepEqual(cleanLinked(null), {});
});

test("shared automatic needs both people; Never wins for whoever chose it", () => {
  assert.equal(linkedMode({}, {}, "list"), "ask");
  assert.equal(linkedMode({ list: "auto" }, { list: "ask" }, "list"), "ask");
  assert.equal(linkedMode({ list: "auto" }, undefined, "list"), "ask"); // the other person's choice not heard yet
  assert.equal(linkedMode({ list: "auto" }, { list: "auto" }, "list"), "auto");
  assert.equal(linkedMode({ list: "never" }, { list: "auto" }, "list"), "never");
  assert.equal(linkedMode({ list: "ask" }, { list: "never" }, "list"), "ask"); // their Never doesn't stop me being asked
  assert.equal(linkedMode({ list: "auto" }, null, "list"), "auto"); // one person alone
});

test("the reason is said in words", () => {
  assert.match(modeWhy({ list: "auto" }, { list: "ask" }, "list", "Lina"), /once Lina chooses it too/);
  assert.match(modeWhy({ list: "auto" }, { list: "auto" }, "list"), /both chose/);
  assert.match(modeWhy({ list: "never" }, {}, "list"), /Never/);
  assert.equal(modeWhy({}, {}, "list"), "");
});

test("stable ids: the same save gives the same ids, the next save new ones", () => {
  assert.equal(buyId("r1", 1, 0), "r1_s1_0");
  assert.equal(buyId("r1", 1, 0), buyId("r1", 1, 0));
  assert.notEqual(buyId("r1", 1, 0), buyId("r1", 2, 0));
  assert.equal(nextGen({}), 1);
  assert.equal(nextGen({ saves: 2 }), 3);
  assert.equal(ledgerTxnId("r1"), "receipt_r1");
});

const rcpt = (id, o = {}) => ({ id, shop: "Kedai Pagi", date: "2026-12-17", total: 12.5, status: "parsed", created: 1, ...o });
test("a possible duplicate: same shop, day and total", () => {
  const saved = rcpt("a", { status: "confirmed", shop: "KEDAI  pagi" });
  const scan = rcpt("b", { created: 5 });
  assert.equal(dupReceipt(scan, [saved, scan]).id, "a");
  assert.equal(dupReceipt({ ...scan, total: 12.4 }, [saved]), null);
  assert.equal(dupReceipt({ ...scan, date: "2026-12-16" }, [saved]), null);
  assert.equal(dupReceipt({ ...scan, shop: "Pasar" }, [saved]), null);
  assert.equal(dupReceipt({ ...scan, total: null }, [saved]), null);
  assert.equal(dupReceipt({ ...scan, notDup: ["a"] }, [saved]), null); // "these are separate purchases"
  assert.equal(dupReceipt(scan, [{ ...saved, notDup: ["b"] }]), null); // said on the other one
  // the saved one is offered before another unsaved copy
  assert.equal(dupReceipt(scan, [rcpt("c", { created: 0 }), saved]).id, "a");
});

test("list ticks: rows for items bought, not group tiles already got", () => {
  const list = [{ id: "l1", item: "milk", name: "Milk" }, { id: "l2", item: "eggs" }, { id: "l3", name: "Typed" }, { id: "l4", item: "milk", got: true }];
  assert.deepEqual(listTicks(list, ["milk"]).map((x) => x.id), ["l1"]);
  assert.deepEqual(listTicks(list, []), []);
});

test("undo reverses only what is still as saved, and keeps a later edit", () => {
  const eff = effectsOf({
    gen: 1, at: 10, by: "p1", made: ["n1"],
    buys: [{ id: "b1", item: "milk", qty: 1000, price: 8, date: "2026-12-17", shop: "x" }, { id: "b2", item: "oats", qty: 500, price: 4.5, date: "2026-12-17" }, { id: "b3", item: "tea", qty: 1, price: 1, date: "2026-12-17" }],
    ticked: [{ id: "l1", item: "milk", name: "Milk", from: "manual" }, { id: "l2", item: "oats", name: "Oats" }],
  });
  assert.deepEqual(eff.buys[0], { id: "b1", item: "milk", qty: 1000, price: 8, date: "2026-12-17" });
  assert.deepEqual(eff.ticked[0], { id: "l1", item: "milk", name: "Milk", from: "manual" });
  const buysNow = [
    { id: "b1", item: "milk", qty: 1000, price: 8, date: "2026-12-17", shop: "renamed" }, // a shop rename isn't an edit
    { id: "b2", item: "oats", qty: 1000, price: 4.5, date: "2026-12-17" }, // edited later
  ];
  const listNow = [{ id: "l9", item: "oats", name: "Oats again" }];
  const p = undoPlan(eff, buysNow, listNow);
  assert.deepEqual(p.remove.map((b) => b.id), ["b1"]);
  assert.deepEqual(p.kept.map((b) => b.id), ["b2"]);
  assert.deepEqual(p.gone.map((b) => b.id), ["b3"]);
  assert.deepEqual(p.restore.map((t) => t.id), ["l1"]); // oats is on the list again: not put back twice
  // undoing twice does nothing more
  const after = undoPlan(eff, [buysNow[1]], [...listNow, { id: "l1", item: "milk" }]);
  assert.deepEqual(after.remove, []);
  assert.deepEqual(after.restore, []);
  assert.deepEqual(undoPlan(null, [], []), { remove: [], kept: [], gone: [], restore: [] });
});

test("Ledger: maybe already logged by the same person, same amount, near the day", () => {
  const txns = [
    { id: "t1", type: "purchase", spentBy: "p1", amountSen: 1250, date: "2026-12-16" },
    { id: "t2", type: "purchase", spentBy: "p1", amountSen: 1250, date: "2026-12-17" },
    { id: "t3", type: "purchase", spentBy: "p2", amountSen: 1250, date: "2026-12-17" }, // the other person's
    { id: "t4", type: "refund", spentBy: "p1", amountSen: 1250, date: "2026-12-17" },
    { id: "t5", type: "purchase", spentBy: "p1", amountSen: 1250, date: "2026-12-14" }, // too far
    { id: "t6", type: "purchase", spentBy: "p1", amountSen: 1250, date: "2026-12-17", receipt: "other" },
    { id: "t7", type: "purchase", spentBy: "p1", amountSen: 1200, date: "2026-12-17" },
  ];
  assert.deepEqual(ledgerNear(txns, { date: "2026-12-17", amountSen: 1250, person: "p1", receiptId: "r1" }).map((t) => t.id), ["t2", "t1"]);
  assert.deepEqual(ledgerNear(txns, { date: "2026-12-17", amountSen: 0, person: "p1", receiptId: "r1" }), []);
});

test("amounts: positive, at most two decimals", () => {
  assert.equal(readAmount("12.50"), 1250);
  assert.equal(readAmount("RM 1,234.5"), 123450);
  assert.equal(readAmount("12.505"), null);
  assert.equal(readAmount("0"), null);
  assert.equal(readAmount("-3"), null);
  assert.equal(readAmount("abc"), null);
});
