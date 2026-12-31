// Stocky receipt scanning, the pages: #stocky/receipts (scan + history), #stocky/scan (a picture the widget app
// shared) and #stocky/receipt/<id> (check the lines, then save them as buys). stockyui.js routes to these and
// passes the Stocky data in through initReceipts(); the rules (reading, checking, matching, buys) are pure in
// logic/receipt.js, the picture and the reader in receiptread.js. Plan: docs/receipt-scan-plan.md.
import { collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, writeBatch, arrayUnion } from "../../core/fs.js";
import { confirmDelete } from "../../core/confirm.js";
import { $, esc, parse, today } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { toast } from "../../core/toast.js";
import { UNITS, amount, money, readItem } from "../../logic/stocky.js";
import { readReceipt, checkReceipt, matchAll, toBuys, newAliases, niceName, receiptList, buyQty, num, STATUS } from "../../logic/receipt.js";
import { ledgerShopOf, shopLabel } from "../../logic/shops.js";
import { findByName } from "../../logic/search.js";
import { readerReady, shrink, readPicture, readerErrorText, takeShared, hasScannerApp, scannerLink, SAMPLE } from "./receiptread.js";
import { ownPrefs, profileDocs } from "../../shell/prefs.js";
import { linkedMode, modeWhy, buyId, newItemId, nextGen, ledgerTxnId, dupReceipt, listTicks, effectsOf, undoPlan, ledgerNear, readAmount } from "../../logic/linked.js";

const day = (d) => parse(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
let S, cols = {}, receipts = [], aliases = [], unsubs = [];
let scan = null; // { step: "reading" | "error", msg } while a picture is being read
let filter = ""; // history filter: "" (all) | needs_review | confirmed (kept in memory)
let scannerApp = false; // the widget app's scanner is on this phone
const drafts = new Map(); // receipt id → the copy being checked; typing lives here until Save
// Linked effects (decision 07): each person's choice for ticking the shopping list (prefs/{person}.linked).
const LINKED = ownPrefs("linked");
const busy = new Set(); // receipt ids being saved or undone: a second tap does nothing
// The Ledger expense form on a saved receipt, per receipt id: { open, amount, account, msg, busy }. In memory, so a
// failed save keeps what was typed and Retry sends it again.
const lgForms = new Map();
const when = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

// S: { db, commit, me, people, ledger?, demo, token, pantry(), buys(), kinds(), list(), ledgerShops(), lastKind(), refresh(force), shopsHtml() }
// ledger (receiptLedger from ledgerui.js through app.js): { accounts(), account(), txns(), me(), name(id), save(...) }
export function initReceipts(opts) {
  S = opts;
  for (const c of ["receipts", "receiptAliases", "pantry", "buys", "shopList", "kinds"]) cols[c] = collection(S.db, c);
  hasScannerApp().then((on) => { scannerApp = on; });
  LINKED.changed(() => S.refresh()); // a choice changed in Settings (yours or the other person's): the review says so
}
export function startReceipts() {
  const on = (c, set) => unsubs.push(onSnapshot(cols[c], (s) => { set(s.docs.map((d) => ({ id: d.id, ...d.data() }))); S.refresh(); }));
  on("receipts", (v) => { receipts = v; });
  on("receiptAliases", (v) => { aliases = v; });
}
export function stopReceipts() { unsubs.forEach((u) => u()); unsubs = []; }
// Scanning shows for the family once the reader's address is set, and always in the demo (a made-up answer).
export const canScan = () => S?.demo || readerReady();

// ---------- reading a picture ----------
/** A scan the intake sheet (shell/scanin.js) sent to Stocky: read it like a picked photo. */
export const readScanned = (blob) => readFile(blob);
async function readFile(file) {
  scan = { step: "reading", msg: "Reading your receipt…" };
  if (!location.hash.startsWith("#stocky/receipts")) location.hash = "#stocky/receipts"; else S.refresh(true);
  try {
    let answer, model = "sample";
    if (S.demo) { await new Promise((r) => setTimeout(r, 900)); answer = { ...SAMPLE, date: today() }; }
    else {
      const b64 = await shrink(file), token = await S.token();
      ({ receipt: answer, model } = await readPicture(b64, token));
      // Doesn't add up (or nothing readable)? Ask once more with the stronger model.
      const first = readReceipt(answer, today());
      if (first.error || !checkReceipt(first.receipt).ok) {
        scan.msg = "Checking it again more carefully…"; S.refresh(true);
        try {
          const again = await readPicture(b64, token, true), second = readReceipt(again.receipt, today());
          if (!second.error && (first.error || checkReceipt(second.receipt).ok)) ({ receipt: answer, model } = again);
        } catch (_) { /* keep the first answer */ }
      }
    }
    const { receipt, error } = readReceipt(answer, today());
    if (error) { scan = { step: "error", msg: `${error} Try a flatter, closer photo of the whole receipt.` }; S.refresh(true); return; }
    const ok = checkReceipt(receipt).ok, sh = ledgerShopOf(receipt.shop, S.ledgerShops());
    const shop = sh ? shopLabel(sh).main : niceName(receipt.shop);
    const ref = doc(cols.receipts), now = Date.now();
    const body = {
      shop, ...(receipt.branch ? { branch: receipt.branch } : {}), date: receipt.date, total: receipt.total ?? null,
      discounts: receipt.discounts, rounding: receipt.rounding,
      status: ok ? STATUS.parsed : STATUS.review, lines: matchAll(receipt.lines, shop, aliases, S.pantry()),
      raw: JSON.stringify(answer).slice(0, 20000), model, by: S.me(), created: now, updated: now,
    };
    await S.commit(() => setDoc(ref, strip(body)), ok ? "Receipt read. Check it, then save." : "Receipt read, but it doesn't add up. Check the lines.");
    scan = null;
    location.hash = `#stocky/receipt/${ref.id}`;
  } catch (e) {
    scan = { step: "error", msg: e?.status != null || e?.message?.startsWith("reader-") || e instanceof TypeError ? readerErrorText(e) : "That picture couldn't be opened. Try another one." };
    S.refresh(true);
  }
}
// Firestore refuses undefined anywhere in a doc.
const strip = (o) => JSON.parse(JSON.stringify(o));

// #stocky/scan: the widget app shared a picture and the service worker kept it for us. Read once, then the
// receipts page shows how it's going.
let taking = false;
export function scanPage() {
  if (!taking && scan?.step !== "reading") {
    taking = true;
    scan = { step: "reading", msg: "Opening the picture…" };
    takeShared().then((blob) => {
      if (blob) return readFile(blob);
      scan = { step: "error", msg: "No receipt picture came through. Scan it again." };
      location.hash = "#stocky/receipts";
    }).finally(() => { taking = false; });
  }
  return receiptsPage();
}

// ---------- pages ----------
const PILLS = { [STATUS.parsed]: ["--under", "To check"], [STATUS.review]: ["--over", "Doesn't add up"], [STATUS.confirmed]: ["--good", "Saved"] };
const pill = (s) => `<span class="pill" style="--c:var(${(PILLS[s] || PILLS.parsed)[0]})">${(PILLS[s] || PILLS.parsed)[1]}</span>`;
const scanButtons = () => {
  if (S.demo) return `<button type="button" class="primary" data-rc="sample">${ico("receipt")} Try a sample receipt</button>`;
  const pick = `<label class="btn${scannerApp ? "" : " primary"} rc-pick">${ico("camera")} ${scannerApp ? "Take a photo instead" : "Scan receipt"}<input type="file" accept="image/*" capture="environment" data-rc-file hidden></label>
    <label class="btn rc-pick">${ico("image")} Choose a picture<input type="file" accept="image/*" data-rc-file hidden></label>`;
  return scannerApp ? `<a class="btn primary" href="${esc(scannerLink())}" data-scan-for="stocky">${ico("receipt")} Scan receipt</a>${pick}` : pick;
};

export function receiptsPage() {
  const all = receiptList(receipts), shown = receiptList(receipts, filter), todo = all.filter((r) => r.status !== STATUS.confirmed).length;
  const chip = (v, t) => `<button type="button" class="chip" data-rc="filter" data-v="${v}" aria-pressed="${filter === v}">${t}</button>`;
  return `<div class="fdtop"><a class="btn" href="#stocky">← Back</a></div>
  <section class="panel rc-scan" aria-labelledby="rcScanTitle" data-title="Scan a receipt">
    <h2 id="rcScanTitle">Scan a receipt</h2>
    <p class="note">Take a photo of a shop receipt and Stocky adds what you bought, with the prices. You check every line before anything is saved. The photo isn't kept.</p>
    ${scan ? `<p class="rc-status${scan.step === "error" ? " bad" : ""}" role="status">${scan.step === "reading" ? `<span class="rc-spin" aria-hidden="true"></span>` : ico("alert")} ${esc(scan.msg)}</p>` : ""}
    ${scan?.step === "reading" ? "" : `<div class="actions">${scanButtons()}</div>`}
    ${S.demo ? "" : `<p class="note">Not a shop receipt, or no time now? <button type="button" class="link" data-documents>Save it in Documents</button> and sort it later.</p>`}
    ${S.demo ? `<p class="note">In the demo a made-up receipt is read instead of a photo.</p>` : ""}
  </section>
  <section class="panel" aria-labelledby="rcListTitle" data-title="Receipts">
    <div class="mhead"><h2 id="rcListTitle">Receipts</h2></div>
    ${all.length ? `<div class="chips" role="group" aria-label="Show">${chip("", "All")}${chip(STATUS.review, "Doesn't add up")}${chip(STATUS.parsed, `To check${todo ? ` (${todo})` : ""}`)}${chip(STATUS.confirmed, "Saved")}</div>` : ""}
    ${shown.length ? `<div class="mlist">${shown.map((r) => `<a class="mitem sk-link" href="#stocky/receipt/${esc(r.id)}"><div><b>${esc(r.shop || "Shop not read")}</b><small>${esc(day(r.date))} · ${r.lines.filter((l) => l.lineTotal > 0).length} lines</small></div><span>${r.total != null ? money(r.total) : ""} ${pill(r.status)}</span></a>`).join("")}</div>`
      : `<p class="note">${all.length ? "None like that." : "No receipts yet."}</p>`}
  </section>`;
}

function draftOf(r) {
  if (!drafts.has(r.id) || drafts.get(r.id).updated !== r.updated) {
    drafts.set(r.id, { ...structuredClone(r), news: {} }); // news: line index → { name, unit, pack } for a new item
  }
  return drafts.get(r.id);
}
const asReceipt = (d) => ({ ...d, total: num(d.total), lines: d.lines.map((l) => ({ ...l, qty: num(l.qty) ?? 1, lineTotal: num(l.lineTotal) ?? 0 })) });

function checkHtml(d) {
  const all = checkReceipt(asReceipt(d)), skipped = d.lines.some((l) => l.skip);
  if (all.total == null) return `<p class="rc-check bad">${ico("alert")} No total was read. Type the printed total to check the lines.</p>`;
  if (all.ok) return `<p class="rc-check good">${ico("ok")} The lines add up to the printed total, ${money(all.total)}.</p>`;
  const off = all.diff > 0 ? `${money(all.diff)} more than` : `${money(-all.diff)} less than`;
  return `<p class="rc-check bad">${ico("alert")} The lines come to ${money(all.sum)}, ${off} the printed ${money(all.total)}.${all.badLines.length ? ` Check the line${all.badLines.length === 1 ? "" : "s"} marked.` : " A line may be misread or missing."}${skipped ? " Skipped lines still count here." : ""}</p>`;
}
const STATE = { alias: ["ok", "Known"], suggested: ["help", "Is this right?"], manual: ["check", "Picked"] };
function lineHtml(d, l, i, bad, done) {
  if (num(l.lineTotal) < 0) return `<div class="rc-line disc" data-i="${i}"><div class="rc-top"><span class="rc-raw">${esc(l.raw)}</span><b>${money(num(l.lineTotal))}</b></div><small class="note">Discount, taken off the line above.</small></div>`;
  const p = S.pantry().find((x) => x.id === l.item), st = l.item ? STATE[l.match] || STATE.manual : null, nw = d.news[i];
  if (done) return `<div class="rc-line${l.skip ? " skip" : ""}"><div class="rc-top"><span class="rc-raw">${esc(l.raw)}</span><b>${money(num(l.lineTotal))}</b></div>
    <small>${l.skip ? "Skipped" : p ? `<a href="#stocky/item/${esc(p.id)}">${esc(p.name)}</a>` : "Not saved"}</small></div>`;
  return `<div class="rc-line${l.skip ? " skip" : ""}${bad ? " bad" : ""}" data-i="${i}">
    <div class="rc-edit">
      <input type="text" name="raw" value="${esc(l.raw)}" maxlength="80" aria-label="Name on the receipt">
      <label class="rc-n">×<input type="number" name="qty" inputmode="decimal" min="0" step="any" value="${esc(l.qty)}" aria-label="How many"></label>
      <label class="rc-n">RM<input type="number" name="lineTotal" inputmode="decimal" step="0.01" value="${esc(l.lineTotal)}" aria-label="Line total"></label>
    </div>
    ${l.skip ? `<p class="note">Skipped: not added to Stocky. <button type="button" class="linkbtn" data-rc="skip" data-i="${i}">Add it after all</button></p>` : `
    <div class="rc-pickrow">
      <div class="rc-combo"><input type="search" name="itemq" value="${esc(nw ? "" : p?.name || "")}" autocomplete="off" enterkeyhint="search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-label="Stocky item for ${esc(l.raw)}" placeholder="${nw ? "New item, see below" : "Search your items…"}">
        <div class="sk-menu" role="listbox" aria-label="Stocky items" data-rc-menu hidden></div></div>
      ${st ? `<span class="rc-state is-${l.match || "manual"}">${ico(st[0])} ${st[1]}</span>` : ""}
      ${l.match === "suggested" ? `<button type="button" class="mini primary" data-rc="yes" data-i="${i}" aria-label="Yes, it's ${esc(p?.name || "")}">${ico("check")} Yes</button>` : ""}
      <button type="button" class="mini" data-rc="skip" data-i="${i}" aria-pressed="false">Skip</button>
    </div>
    ${nw ? `<div class="rc-new two3">
      <label>Name<input type="text" name="newName" maxlength="60" value="${esc(nw.name)}"></label>
      <label>Counted in<select name="newUnit">${nw.unit ? "" : `<option value="" selected disabled>Pick one</option>`}${Object.keys(UNITS).map((u) => `<option value="${u}"${nw.unit === u ? " selected" : ""}>${{ g: "grams", ml: "ml", pcs: "pieces" }[u]}</option>`).join("")}</select></label>
      <label>One pack<input type="number" name="newPack" inputmode="decimal" min="0" value="${esc(nw.pack)}" placeholder="5000 g, 30 pcs"></label>
    </div>` : p ? `<label class="rc-amt">Adds<input type="number" name="amount" inputmode="decimal" min="0" step="any" value="${esc(l.amount ?? buyQty(num(l.qty), p))}"><span>${esc(p.unit)}</span><small>${esc(amount(Number(l.amount ?? buyQty(num(l.qty), p)) || 0, p.unit))} to ${esc(p.name)}</small></label>` : ""}`}
  </div>`;
}

// ---------- linked choices (decision 07) ----------
// The other person's choices: null when there's nobody else, undefined while not heard yet (then it asks).
function theirLinked() {
  const other = S.people().find((p) => p.id !== S.me());
  if (!other) return null;
  const d = profileDocs()[other.id];
  return d === undefined ? undefined : d?.linked ?? {};
}
const otherName = () => S.people().find((p) => p.id !== S.me())?.name || "the other person";
const listMode = () => linkedMode(LINKED.get() ?? {}, theirLinked(), "list");
const names = (ids) => ids.map((id) => S.pantry().find((p) => p.id === id)?.name).filter(Boolean);
const listNames = (rows) => [...new Set(rows.map((x) => x.name || S.pantry().find((p) => p.id === x.item)?.name).filter(Boolean))];
const andList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

// What saving would do to the shopping list, said before Save: a tick box (Ask me), or a line saying it will (both
// chose Automatically) or won't (Never). Nothing is ticked off unless it says so here.
function listChoiceHtml(d) {
  const rec = asReceipt(d), rows = listTicks(S.list(), rec.lines.filter((l) => !l.skip && l.item && l.lineTotal > 0).map((l) => l.item));
  if (!rows.length) return "";
  const what = esc(andList(listNames(rows))), mode = listMode(), why = esc(modeWhy(LINKED.get() ?? {}, theirLinked(), "list", otherName()));
  const set = `<button type="button" class="linkbtn" data-settings>Change in Settings</button>`;
  if (mode === "never") return `<p class="note rc-link">${ico("ban")} ${what} stay${rows.length === 1 ? "s" : ""} on the shopping list. ${why} ${set}</p>`;
  if (mode === "auto") return `<p class="note rc-link">${ico("check")} Also ticks ${what} off the shopping list. ${why} ${set}</p>`;
  return `<label class="rc-tick"><input type="checkbox" data-rc-tick${d.tick ? " checked" : ""}> Tick ${what} off the shopping list</label>
    <p class="note rc-link">The list is shared by you both. ${why || "To stop being asked, pick Automatically or Never."} ${set}</p>`;
}

// A receipt with the same shop, day and total: maybe the same paper scanned twice. Nothing is saved until it's settled.
function dupHtml(r, d) {
  const x = dupReceipt({ ...asReceipt(d), id: r.id, notDup: r.notDup }, receipts);
  if (!x) return "";
  const saved = x.status === STATUS.confirmed;
  return `<div class="rc-dup" role="status"><p><b>${ico("alert")} Maybe already scanned.</b> A receipt from ${esc(x.shop || "this shop")} on ${esc(day(x.date))} for ${money(x.total)} is ${saved ? "already saved" : "waiting to be checked"} (scanned at ${esc(when(x.created ?? 0))}).</p>
    <div class="actions"><a class="btn mini primary" href="#stocky/receipt/${esc(x.id)}">Open that receipt</a>
    <button type="button" class="mini" data-rc="notdup" data-x="${esc(x.id)}">These are separate purchases</button></div></div>`;
}

export function receiptPage(id) {
  const r = receipts.find((x) => x.id === id);
  if (!r) return `<div class="fdtop"><a class="btn" href="#stocky/receipts">← Receipts</a></div><section class="panel"><p>${receipts.length ? "This receipt isn't here any more." : "Opening…"}</p></section>`;
  const done = r.status === STATUS.confirmed, d = draftOf(r), bad = new Set(checkReceipt(asReceipt(d)).badLines);
  const count = d.lines.filter((l, i) => num(l.lineTotal) > 0 && !l.skip && (l.item || d.news[i])).length;
  const undone = !done && r.undone ? `<p class="rc-check good">${ico("ok")} Undone ${esc(day(new Date(r.undone.at).toISOString().slice(0, 10)))}.${r.undone.kept ? ` ${r.undone.kept} buy${r.undone.kept === 1 ? " was" : "s were"} changed later and stayed.` : ""} Check it and save again, or leave it.</p>` : "";
  return `<div class="fdtop"><a class="btn" href="#stocky/receipts">← Receipts</a></div>
  <form class="panel mform rc-review" data-rcform="${esc(r.id)}" aria-labelledby="rcTitle" data-title="Receipt" novalidate>
    <div class="mhead"><h2 id="rcTitle">${done ? esc(r.shop || "Receipt") : "Check your receipt"}</h2>${pill(r.status)}</div>
    ${done ? `<p class="note">${esc(day(r.date))}${r.total != null ? ` · ${money(r.total)}` : ""} · saved as ${r.buys ?? count} buy${(r.buys ?? count) === 1 ? "" : "s"}.</p>`
      : `${undone}${dupHtml(r, d)}<div class="two3"><label>Shop<input type="text" name="shop" list="skShops" maxlength="60" value="${esc(d.shop)}"></label>
      <label>Date<input type="date" name="date" value="${esc(d.date)}" max="${today()}"></label>
      <label>Printed total, RM<input type="number" name="total" inputmode="decimal" step="0.01" value="${esc(d.total ?? "")}"></label></div>
      ${S.shopsHtml()}
      <div data-rc-check>${checkHtml(d)}</div>`}
    <div class="rc-lines">${d.lines.map((l, i) => lineHtml(d, l, i, bad.has(i), done)).join("")}</div>
    ${done ? "" : `<div data-rc-list>${listChoiceHtml(d)}</div><p class="note sk-msg" role="status" data-rc-msg></p>
    <div class="actions"><button type="submit" class="primary" data-rc-save${busy.has(r.id) ? " disabled" : ""}>${busy.has(r.id) ? "Saving…" : `Save ${count} buy${count === 1 ? "" : "s"}`}</button></div>`}
    <div class="actions"><button type="button" class="danger mini" data-rc="del">Delete this receipt</button></div>
  </form>
  ${done ? effectsHtml(r) : ""}`;
}

// ---------- what a saved receipt changed (decision 07: one line per journal it touched) ----------
const receiptSen = (r) => (r.total != null ? Math.round(Number(r.total) * 100) : Math.round(r.lines.reduce((s, l) => s + (num(l.lineTotal) || 0), 0) * 100));
function effectsHtml(r) {
  const e = r.effects, row = (icon, label, body) => `<div class="rc-eff"><span class="rc-effi">${ico(icon)}</span><div><b>${label}</b>${body}</div></div>`;
  const stock = e ? `<small>${e.buys.length} buy${e.buys.length === 1 ? "" : "s"} added${e.made.length ? `, ${e.made.length} new item${e.made.length === 1 ? "" : "s"}` : ""}.</small>` : `<small>Saved before linked changes were tracked.</small>`;
  const ticked = e?.ticked?.length ? `<small>Ticked off: ${esc(andList(listNames(e.ticked)))}.</small>` : `<small>${e ? "Left as it was." : "Not tracked for this receipt."}</small>`;
  const undo = e && (e.buys.length || e.ticked.length) ? `<div class="actions"><button type="button" class="mini" data-rc="undo"${busy.has(r.id) ? " disabled" : ""}>Undo what this saved…</button></div>` : "";
  return `<section class="panel rc-effects" aria-labelledby="rcEffTitle" data-title="What this receipt changed">
    <h2 id="rcEffTitle">What this receipt changed</h2>
    ${row("cart", "Stocky", stock)}
    ${row("check", "Shopping list", ticked)}
    ${S.ledger ? row("wallet", "Ledger", ledgerHtml(r)) : ""}
    ${undo}
  </section>`;
}
function ledgerHtml(r) {
  const L = S.ledger, sen = receiptSen(r), txn = r.ledger?.txn && L.txns().find((t) => t.id === r.ledger.txn), f = lgForms.get(r.id);
  if (txn) {
    const acct = L.accounts().find((a) => a.id === txn.account)?.name;
    return `<small>${rm(Math.abs(txn.amountSen))} for ${esc(L.name(txn.spentBy) || "someone")}${acct ? ` on ${esc(acct)}` : ""}, ${esc(day(txn.date))}. Change or delete it in Ledger.</small>
      <div class="actions"><a class="btn mini" href="#ledger">Open Ledger</a></div>`;
  }
  if (f?.open) {
    const accts = L.accounts();
    if (!accts.length) return `<small>Add a card or wallet in Ledger first.</small><div class="actions"><a class="btn mini" href="#ledger">Open Ledger</a><button type="button" class="mini" data-rc="lgcancel">Cancel</button></div>`;
    return `<form class="rc-lgform" data-rclg="${esc(r.id)}" novalidate>
      <div class="two"><label>Amount, RM<input type="text" name="lgAmount" inputmode="decimal" value="${esc(f.amount)}"${f.busy ? " disabled" : ""}></label>
      <label>Paid with<select name="lgAccount"${f.busy ? " disabled" : ""}>${accts.map((a) => `<option value="${esc(a.id)}"${a.id === f.account ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label></div>
      <p class="note">Saves one purchase at ${esc(r.shop || "this shop")} on ${esc(day(r.date))} as your spending, ${esc(L.name(L.me()))}. The whole receipt counts, skipped lines too.</p>
      <p class="note err" role="alert">${esc(f.msg || "")}</p>
      <div class="actions"><button type="submit" class="mini primary"${f.busy ? " disabled" : ""}>${f.busy ? "Saving…" : f.failed ? "Try again" : "Confirm expense"}</button><button type="button" class="mini" data-rc="lgcancel"${f.busy ? " disabled" : ""}>Cancel</button></div>
    </form>`;
  }
  if (r.ledger?.skipped) return `<small>Not added.</small><div class="actions"><button type="button" class="mini" data-rc="lgopen">Add it after all</button></div>`;
  const gone = r.ledger?.txn ? `<small>It was in Ledger, then deleted there.</small>` : "";
  const near = ledgerNear(L.txns(), { date: r.date, amountSen: sen, person: L.me(), receiptId: r.id })[0];
  const maybe = near ? `<p class="note">Already in Ledger? ${rm(near.amountSen)} at ${esc(near.merchant || near.raw || "a shop")} on ${esc(day(near.date))}. <button type="button" class="linkbtn" data-rc="lglink" data-t="${esc(near.id)}">It's this one</button></p>` : "";
  return `${gone}<small>Not in Ledger yet. Money is never added without you checking it.</small>${maybe}
    <div class="actions"><button type="button" class="mini primary" data-rc="lgopen">Add ${rm(sen)} to Ledger</button><button type="button" class="mini" data-rc="lgskip">Not needed</button></div>`;
}
const rm = (sen) => money(sen / 100);

// ---------- saving ----------
async function save(f) {
  const r = receipts.find((x) => x.id === f.dataset.rcform); if (!r || busy.has(r.id) || r.status === STATUS.confirmed) return;
  const d = draftOf(r), say = (t) => { const m = f.querySelector("[data-rc-msg]"); if (m) m.textContent = t; };
  const rec = asReceipt(d);
  if (!rec.date) { say("Pick the receipt's date."); return; }
  const open = rec.lines.map((l, i) => ({ l, i })).filter(({ l, i }) => l.lineTotal > 0 && !l.skip && !l.item && !d.news[i]);
  if (open.length) { say(`Pick an item for ${open.length} line${open.length === 1 ? "" : "s"}, or Skip ${open.length === 1 ? "it" : "them"}.`); f.querySelector(`[data-i="${open[0].i}"] [name="itemq"]`)?.focus(); return; }
  if (dupReceipt({ ...rec, id: r.id, notDup: r.notDup }, receipts)) { say("This may be a receipt you already scanned. Open it, or say they're separate purchases."); f.querySelector(".rc-dup a")?.focus(); return; }
  // Stable ids for everything this save writes (logic/linked.js): a retry after a failure writes the same docs.
  const gen = nextGen(r), kinds = S.kinds().map((k) => k.id), made = [], pantry = [...S.pantry()];
  for (const [i, nw] of Object.entries(d.news)) {
    if (rec.lines[i].skip) continue;
    const same = pantry.find((p) => p.name.toLowerCase() === String(nw.name).trim().toLowerCase());
    if (same) { rec.lines[i].item = same.id; continue; }
    if (!nw.unit) { say(`Pick what ${nw.name || "the new item"} is counted in.`); return; }
    const { item, error } = readItem({ name: nw.name, kind: S.lastKind() || "food", unit: nw.unit, pack: nw.pack || (nw.unit === "pcs" ? 1 : ""), links: [] }, kinds);
    if (error) { say(`${nw.name || "New item"}: ${error}`); return; }
    const ref = doc(cols.pantry, newItemId(r.id, gen, i)), body = { ...item, created: Date.now(), updated: Date.now() };
    made.push([ref, body]); pantry.push({ id: ref.id, ...body }); rec.lines[i].item = ref.id; rec.lines[i].match = "manual";
  }
  const now = Date.now(), al = newAliases(rec, aliases);
  const buys = toBuys(rec, pantry, r.id).map((b, k) => ({ id: buyId(r.id, gen, k), ...b }));
  const mode = listMode(), tickRows = mode === "auto" || (mode === "ask" && d.tick) ? listTicks(S.list(), buys.map((b) => b.item)) : [];
  const lines = rec.lines.map((l) => strip(l));
  const effects = strip(effectsOf({ buys, ticked: tickRows, made: made.map(([ref]) => ref.id), gen, at: now, by: S.me() }));
  const shopTxt = rec.shop ? ` from ${rec.shop}` : "";
  busy.add(r.id); S.refresh(true);
  try {
    // One batch: all of it is saved, or none of it (then Save again writes the same ids).
    await S.commit(() => {
      const b = writeBatch(S.db);
      for (const [ref, body] of made) b.set(ref, body);
      for (const { id, ...x } of buys) b.set(doc(cols.buys, id), { ...x, by: S.me(), at: now });
      for (const a of al) b.set(doc(cols.receiptAliases, a.id), { shop: a.shop, raw: a.raw, item: a.item, by: S.me(), created: aliases.find((x) => x.id === a.id)?.created || now, updated: now });
      for (const x of tickRows) b.delete(doc(cols.shopList, x.id));
      b.update(doc(cols.receipts, r.id), { shop: rec.shop, date: rec.date, total: rec.total ?? null, lines, status: STATUS.confirmed, buys: buys.length, saves: gen, effects, updated: now });
      return b.commit();
    }, `Saved ${buys.length} buy${buys.length === 1 ? "" : "s"}${shopTxt}.${tickRows.length ? ` ${tickRows.length} ticked off the list.` : ""}`);
    drafts.delete(r.id); // only once it's saved: a refusal keeps every line as typed
  } catch (_) {
    say("That didn't save. Everything you checked is still here: tap Save to try again.");
  } finally { busy.delete(r.id); S.refresh(true); }
  $("stocky").querySelector(".rc-review")?.scrollIntoView({ behavior: "smooth", block: "start" }); // stay on it
}

// Undo what a save did, only where it's still as saved (logic/linked.js undoPlan). Asks first, names what goes and
// what stays. The receipt stays, back to "To check", so it can be saved again.
async function undo(id) {
  const r = receipts.find((x) => x.id === id); if (!r?.effects || busy.has(id)) return;
  const p = undoPlan(r.effects, S.buys(), S.list());
  const li = (xs) => (xs.length ? `<ul>${xs.map((x) => `<li>${x}</li>`).join("")}</ul>` : "");
  const goes = [
    p.remove.length ? `${p.remove.length} buy${p.remove.length === 1 ? "" : "s"}: ${esc(andList(names(p.remove.map((b) => b.item))))}` : "",
    p.restore.length ? `Put back on the shopping list: ${esc(andList(listNames(p.restore)))}` : "",
  ].filter(Boolean);
  const stays = [
    p.kept.length ? `${esc(andList(names(p.kept.map((b) => b.item))))}: changed after this receipt, so it stays as you changed it` : "",
    r.effects.made.length ? "The new items it made, and the shop names it learned" : "The shop names it learned",
    r.ledger?.txn ? "The Ledger expense (change or delete it in Ledger)" : "",
    "This receipt and its lines",
  ].filter(Boolean);
  if (!goes.length) { toast("Nothing to undo: everything it saved was changed or removed since."); return; }
  const ok = await confirmDelete({ title: `Undo what the ${r.shop || "shop"} receipt saved?`, yes: "Undo it",
    note: "The receipt stays, so you can check it and save it again.",
    body: `<p>Goes:</p>${li(goes)}<p>Stays:</p>${li(stays)}` });
  if (!ok) return;
  const now = Date.now(), status = checkReceipt(asReceipt(r)).ok ? STATUS.parsed : STATUS.review;
  busy.add(id); S.refresh(true);
  try {
    await S.commit(() => {
      const b = writeBatch(S.db);
      for (const x of p.remove) b.delete(doc(cols.buys, x.id));
      for (const { id: rowId, ...row } of p.restore) b.set(doc(cols.shopList, rowId), row);
      b.update(doc(cols.receipts, id), { status, buys: 0, effects: null, undone: { at: now, by: S.me(), kept: p.kept.length }, updated: now });
      return b.commit();
    }, `Undone: ${p.remove.length} buy${p.remove.length === 1 ? "" : "s"} removed${p.restore.length ? `, ${p.restore.length} back on the list` : ""}.`);
  } catch (_) { /* commit showed the error; nothing changed */ }
  finally { busy.delete(id); S.refresh(true); }
}

// ---------- Ledger (money: always the person's own Confirm) ----------
async function ledgerSave(form) {
  const r = receipts.find((x) => x.id === form.dataset.rclg), f = r && lgForms.get(r.id); if (!f || f.busy) return;
  f.amount = form.lgAmount.value; f.account = form.lgAccount.value;
  const sen = readAmount(f.amount);
  if (sen == null) { f.msg = "Type the amount, like 12.50."; S.refresh(true); $("stocky").querySelector('[name="lgAmount"]')?.focus(); return; }
  f.busy = true; f.msg = ""; S.refresh(true);
  const txn = ledgerTxnId(r.id);
  try {
    await S.ledger.save({ id: txn, receiptId: r.id, shop: r.shop, date: r.date, amountSen: sen, account: f.account });
    await S.commit(() => updateDoc(doc(cols.receipts, r.id), { ledger: { txn, amountSen: sen, by: S.me(), at: Date.now() }, updated: Date.now() }));
    lgForms.delete(r.id);
  } catch (_) {
    f.busy = false; f.failed = true; f.msg = "That didn't save. Your amount and card are still here: try again. It will only be saved once.";
  }
  S.refresh(true);
}

// Every delete asks first (safe-delete skill). A saved receipt's buys go with it, so the stock guess forgets them too.
async function remove(id) {
  const r = receipts.find((x) => x.id === id); if (!r) return;
  const mine = S.buys().filter((b) => b.receipt === id);
  const ok = await confirmDelete({ title: `Delete the ${r.shop || "shop"} receipt?`, yes: "Delete it",
    body: (mine.length ? `<p>Its ${mine.length} buy${mine.length === 1 ? "" : "s"} go too, and the days-left guesses are worked out again without them.</p>` : `<p>Nothing was saved from it yet.</p>`)
      + (r.ledger?.txn ? `<p>Its Ledger expense stays: change or delete it in Ledger.</p>` : "") });
  if (!ok) return;
  drafts.delete(id);
  location.hash = "#stocky/receipts";
  await S.commit(() => Promise.all([deleteDoc(doc(cols.receipts, id)), ...mine.map((b) => deleteDoc(doc(cols.buys, b.id)))]), "Receipt deleted.");
}

// ---------- events (on #stocky; only data-rc / data-rcform things) ----------
const openId = () => decodeURIComponent(location.hash.match(/^#stocky\/receipt\/([^/]+)/)?.[1] ?? "");
export function wireReceipts(host) {
  host.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-rc]"); if (!b) return;
    const act = b.dataset.rc, x = draftFor(b), i = Number(b.dataset.i);
    if (act === "pick" && x) { pickItem(host, x, b.closest("[data-i]"), b.dataset.id); return; }
    if (act === "sample") readFile(null);
    if (act === "filter") { filter = b.dataset.v; S.refresh(true); }
    if (act === "del") await remove(b.closest("[data-rcform]").dataset.rcform);
    const rid = openId(), r = rid && receipts.find((y) => y.id === rid);
    if (r && act === "undo") await undo(rid);
    if (r && act === "notdup") { await S.commit(() => updateDoc(doc(cols.receipts, rid), { notDup: arrayUnion(b.dataset.x) }), "Kept as a separate purchase.").catch(() => {}); S.refresh(true); }
    if (r && act === "lgopen") { lgForms.set(rid, { open: true, amount: (receiptSen(r) / 100).toFixed(2), account: S.ledger.account(), msg: "" }); S.refresh(true); $("stocky").querySelector('[name="lgAmount"]')?.focus(); }
    if (r && act === "lgcancel") { lgForms.delete(rid); S.refresh(true); $("stocky").querySelector('[data-rc="lgopen"]')?.focus(); }
    if (r && act === "lgskip") { await S.commit(() => updateDoc(doc(cols.receipts, rid), { ledger: { skipped: true, by: S.me(), at: Date.now() }, updated: Date.now() }), "Left out of Ledger.").catch(() => {}); }
    if (r && act === "lglink") { await S.commit(() => updateDoc(doc(cols.receipts, rid), { ledger: { txn: b.dataset.t, linked: true, by: S.me(), at: Date.now() }, updated: Date.now() }), "Linked to what's already in Ledger. Nothing new was added.").catch(() => {}); }
    if (!x) return;
    if (act === "yes") { x.d.lines[i].match = "manual"; x.f.dataset.dirty = "1"; S.refresh(true); }
    if (act === "skip") { x.d.lines[i].skip = !x.d.lines[i].skip; x.f.dataset.dirty = "1"; S.refresh(true); }
  });
  host.addEventListener("change", (ev) => {
    if (ev.target.matches("[data-rc-tick]")) { const y = draftFor(ev.target); if (y) { y.d.tick = ev.target.checked; y.f.dataset.dirty = "1"; } return; }
    if (ev.target.matches("[data-rc-file]")) { const file = ev.target.files?.[0]; ev.target.value = ""; if (file) readFile(file); return; }
    const x = draftFor(ev.target); if (!x) return;
    const row = ev.target.closest("[data-i]"), i = row ? Number(row.dataset.i) : null, l = i != null ? x.d.lines[i] : null;
    if (ev.target.name === "newUnit") x.d.news[i].unit = ev.target.value;
  });
  host.addEventListener("input", (ev) => {
    if (ev.target.name === "lgAmount" || ev.target.name === "lgAccount") { const f = lgForms.get(openId()); if (f) f[ev.target.name === "lgAmount" ? "amount" : "account"] = ev.target.value; return; }
    const x = draftFor(ev.target); if (!x) return;
    x.f.dataset.dirty = "1";
    if (ev.target.name === "itemq") { paintItems(ev.target, true); return; }
    const n = ev.target.name, row = ev.target.closest("[data-i]"), i = row ? Number(row.dataset.i) : null;
    if (["shop", "date", "total"].includes(n)) x.d[n] = ev.target.value;
    if (i != null && ["raw", "qty", "lineTotal", "amount"].includes(n)) {
      x.d.lines[i][n] = ev.target.value;
      if (n === "qty") { delete x.d.lines[i].amount; const a = row.querySelector('[name="amount"]'), p = S.pantry().find((q) => q.id === x.d.lines[i].item); if (a && p) a.value = buyQty(num(ev.target.value), p); }
    }
    if (i != null && n === "newName") x.d.news[i].name = ev.target.value;
    if (i != null && n === "newPack") x.d.news[i].pack = ev.target.value;
    if (["total", "qty", "lineTotal"].includes(n)) { const c = x.f.querySelector("[data-rc-check]"); if (c) c.innerHTML = checkHtml(x.d); }
  });
  host.addEventListener("focusin", (ev) => { if (ev.target.name === "itemq" && draftFor(ev.target)) { ev.target.select(); paintItems(ev.target, true); } });
  host.addEventListener("focusout", (ev) => {
    if (ev.target.name !== "itemq") return;
    const box = ev.target.closest(".rc-combo");
    if (box.contains(ev.relatedTarget)) return; // tapping an option
    paintItems(ev.target, false);
    const x = draftFor(ev.target), l = x?.d.lines[Number(ev.target.closest("[data-i]").dataset.i)];
    if (l && !x.d.news[Number(ev.target.closest("[data-i]").dataset.i)]) ev.target.value = S.pantry().find((q) => q.id === l.item)?.name || ""; // nothing picked: back to what was
  });
  host.addEventListener("keydown", (ev) => {
    if (ev.target.name !== "itemq") return;
    const menu = ev.target.closest(".rc-combo").querySelector("[data-rc-menu]");
    if (ev.key === "Escape" && !menu.hidden) { ev.preventDefault(); ev.stopPropagation(); paintItems(ev.target, false); }
    if (ev.key === "ArrowDown" && !menu.hidden) { ev.preventDefault(); menu.querySelector("button")?.focus(); }
    if (ev.key === "Enter") { ev.preventDefault(); const first = !menu.hidden && menu.querySelector("[data-rc=pick]"); if (first && !first.closest(".close")) first.click(); }
  });
  host.addEventListener("submit", (ev) => {
    if (ev.target.matches("[data-rcform]")) { ev.preventDefault(); save(ev.target); }
    if (ev.target.matches("[data-rclg]")) { ev.preventDefault(); ledgerSave(ev.target); }
  });
}

// ---------- the item search on a line (replaces a long dropdown) ----------
// Typing filters the Stocky items by name (findByName: every word, any order, "Did you mean" on a typo); focusing
// with an item already picked lists them all. "+ New item" is always last, named after what's typed.
function paintItems(input, open) {
  const menu = input.closest(".rc-combo").querySelector("[data-rc-menu]"), items = S.pantry();
  const row = input.closest("[data-i]"), l = draftFor(input)?.d.lines[Number(row.dataset.i)];
  if (!open) { menu.hidden = true; menu.innerHTML = ""; input.setAttribute("aria-expanded", "false"); return; }
  const picked = items.find((q) => q.id === l?.item), q = input.value.trim();
  const { hits, close } = !q || (picked && q === picked.name) ? { hits: items, close: [] } : findByName(items, q);
  const opt = (x, cls = "") => `<div class="sk-opt${cls}" role="option" aria-selected="${x.id === l?.item}"><button type="button" data-rc="pick" data-id="${esc(x.id)}">${esc(x.name)} <small>${esc(x.unit)}</small></button></div>`;
  const list = hits.length ? hits.map((x) => opt(x)).join("") : close.length ? `<p class="note">Nothing called “${esc(q)}”. Did you mean</p>${close.map((x) => opt(x)).join("")}` : `<p class="note">No item called “${esc(q)}” yet.</p>`;
  const fresh = q && !(picked && q === picked.name) ? q : "";
  menu.innerHTML = list + `<div class="sk-opt new" role="option"><button type="button" data-rc="pick" data-id="new">+ New item${fresh ? ` “${esc(fresh)}”` : ""}</button></div>`;
  menu.hidden = false;
  input.setAttribute("aria-expanded", "true");
}
// The open review form an element is in, with its draft.
const draftFor = (el) => { const f = el.closest("[data-rcform]"); const r = f && receipts.find((x) => x.id === f.dataset.rcform); return r && { f, d: draftOf(r) }; };
function pickItem(host, x, row, id) {
  const i = Number(row.dataset.i), l = x.d.lines[i], input = row.querySelector('[name="itemq"]');
  const typed = input?.value.trim(), was = S.pantry().find((q) => q.id === l.item);
  delete x.d.news[i]; delete l.amount;
  if (id === "new") { x.d.news[i] = { name: typed && typed !== was?.name ? typed : niceName(l.raw), unit: "", pack: "" }; delete l.item; delete l.match; }
  else { l.item = id; l.match = "manual"; }
  x.f.dataset.dirty = "1";
  S.refresh(true);
  host.querySelector(`[data-i="${i}"] ${x.d.news[i] ? '[name="newUnit"]' : '[name="amount"]'}`)?.focus();
}
