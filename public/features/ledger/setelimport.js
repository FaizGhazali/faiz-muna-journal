// Ledger: the Setel part of the Import panel (#ledgerImport). The zip Setel emails is opened on this phone
// (core/unzip.js, password from setelpass.js or typed), its CSV read (logic/setel.js), and the review lists
// what becomes card spending, what's already in Ledger and what's left out. Nothing is uploaded or kept.
// import.js owns the panel and its state (`imp`); it hands Setel's steps ("zippw", "setel") to this file.
import { collection, doc, runTransaction } from "../../core/fs.js";
import { esc } from "../../core/util.js";
import { selfId, canEdit } from "../../core/owner.js";
import { toast } from "../../core/toast.js";
import { ico } from "../../core/icons.js";
import { unzip, zipText } from "../../core/unzip.js";
import { rm, shortDate } from "../../logic/ledger.js";
import { parseSetel, setelTxn, setelId, factsToAdd, IGNORE_WHY } from "../../logic/setel.js";
import { setelForCard, importTarget, setelChanged } from "../../logic/importtargets.js";
import { savedPass, savePass } from "./setelpass.js";

const BATCH = 400; // writes a transaction (Firestore takes 500)

export const isZip = (file) => /\.zip$/i.test(file?.name ?? "") || /zip/i.test(file?.type ?? "");

const ZIP_MSG = {
  "not-zip": "This isn't a zip file. Pick the zip Setel emailed you.",
  unsupported: "This zip is locked in a way the app can't open. Unzip it on a computer and paste the lines instead.",
  corrupt: "This zip file is damaged. Download it from the email again.",
};

// Opens the zip and reads its statement. Uses the saved password when none is typed.
// -> { parsed } | { need: "password", msg } | { error }
export async function readSetelZip(file, typed) {
  const saved = savedPass(selfId());
  const password = typed || saved;
  let files;
  try { files = await unzip(await file.arrayBuffer(), password); }
  catch (e) {
    if (e?.code === "password") return { need: "password", msg: "" };
    if (e?.code === "wrong-password") {
      return { need: "password", msg: typed ? "That password didn't open it. Try again." : "The saved password didn't open this zip. Type it again." };
    }
    return { error: ZIP_MSG[e?.code] ?? "This zip couldn't be opened." };
  }
  const csv = files.find((f) => /\.csv$/i.test(f.name));
  if (!csv) return { error: "There's no Setel statement (CSV) in this zip." };
  try { return { parsed: parseSetel(zipText(csv)) }; }
  catch (_) { return { error: "This zip doesn't have a Setel statement in it." }; }
}

// After a typed password opened the zip: keep it if asked.
export function rememberTyped(password, keep) {
  if (!keep || !password || password === savedPass(selfId())) return;
  if (savePass(selfId(), password)) toast("Setel zip password saved on this phone.");
}

// The review state for a statement imported into ONE payment card: what to do with each of that card's rows,
// and the person's choices. Throws when the card can't take a Setel import (import.js catches it).
// pick[i]: { on (add it), mode } — mode for a "maybe" row: "" leave it, "fix" the typed item, "new" add it.
export function setelState(parsed, ctx, accountId, txns = ctx.txns()) {
  const { plan, leftOut } = setelForCard(parsed.rows, accountId, ctx.accounts(), txns);
  const last4 = String(ctx.accounts().find((a) => a.id === accountId).last4);
  const pick = plan.map((x) => ({ on: x.act === "add", mode: "" }));
  const none = plan.every((x) => x.act === "ignore");
  return { parsed, plan, pick, up: upgrades(plan, accountId), msg: "", accountId, last4, leftOut, none, txns };
}

// May the signed-in person change this item? (One with no spentBy is anyone's.)
const mine = (t) => !t.spentBy || canEdit(t.spentBy);

// Items already on this card (your own) that this statement can fill in: the station, time and litres for Fuel
// (fuel imported before 15 Dec 2026 has none). -> [{ id, row, patch }]
function upgrades(plan, accountId) {
  return plan.filter((x) => x.act === "have" && x.txn.account === accountId && mine(x.txn))
    .map((x) => ({ id: x.txn.id, row: x.row, patch: factsToAdd(x.row, x.txn) }))
    .filter((u) => Object.keys(u.patch).length);
}

// What the choices come to: rows to add (ticked, or a "maybe" added as new) and typed items to fix.
function chosen(s) {
  const all = s.plan.map((x, i) => ({ x, pk: s.pick[i] }));
  return {
    add: all.filter(({ x, pk }) => (x.act === "maybe" ? pk.mode === "new" : pk.on)),
    fix: all.filter(({ x, pk }) => x.act === "maybe" && pk.mode === "fix"),
  };
}

// ---------- drawing ----------

export function zipPwHtml(msg) {
  return `
    <form id="lzPwForm" class="lpw">
      <p class="note">This Setel zip is locked. Type the password Setel gave you for statements. It's opened here on this phone only.</p>
      <label for="lzPw">Zip password</label>
      <div class="pwbox"><input type="password" id="lzPw" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go">
        <button type="button" data-sp="eye" aria-label="Show password" aria-pressed="false">${ico("eye")}</button></div>
      <label class="inline"><input type="checkbox" id="lzKeep" checked> Remember it on this phone</label>
      <div class="actions"><button type="submit" class="primary">Open</button><button type="button" id="liCancel">Cancel</button></div>
      <p class="msg" id="liMsg" aria-live="polite">${esc(msg ?? "")}</p>
    </form>`;
}

const cardName = (a) => `${a.name}${a.last4 ? ` ··${a.last4}` : ""}`;
const when = (r) => `${shortDate(r.date)} · ${r.time}`;

function addRow(s, x, i) {
  const r = x.row, pk = s.pick[i];
  const how = r.kind === "topup" && r.feeSen ? `Top-up ${rm(r.amountSen - r.feeSen)} + fee ${rm(r.feeSen)} · ` : "";
  return `<div class="lrrow k-new">
    <label class="li-tick"><input type="checkbox" class="lseon" data-i="${i}"${pk.on ? " checked" : ""} aria-label="Add ${esc(r.shop)} on ${shortDate(r.date)}"></label>
    <div class="lmain"><b>${esc(r.shop)}</b><small>${how}${when(r)} · ${esc(cardName(x.account))}</small></div>
    <span class="lamt">${rm(r.amountSen)}</span>
  </div>`;
}

function maybeRow(s, x, i, people) {
  const r = x.row, t = x.txn, pk = s.pick[i];
  const own = mine(t);
  const who = people.find((q) => q.id === t.spentBy)?.name ?? "the other person";
  return `<div class="lrrow k-amount">
    <span class="li-tick" aria-hidden="true">?</span>
    <div class="lmain"><b>${esc(r.shop)}</b><small>${when(r)}${x.account ? ` · ${esc(cardName(x.account))}` : ""}</small>
      <small class="lnote">Maybe already logged as ${esc(t.merchant || t.raw || "an item")} ${rm(t.amountSen)} on ${shortDate(t.date)}.${own ? "" : ` It's ${esc(who)}'s, so only they can fix it.`}</small>
      <select class="lsemaybe" data-i="${i}" aria-label="What to do with ${esc(r.shop)} on ${shortDate(r.date)}">
        <option value=""${pk.mode === "" ? " selected" : ""}>Leave it</option>
        ${own ? `<option value="fix"${pk.mode === "fix" ? " selected" : ""}>Same one: change it to ${rm(r.amountSen)}</option>` : ""}
        <option value="new"${pk.mode === "new" ? " selected" : ""}>Different one: add it as new</option>
      </select></div>
    <span class="lamt">${rm(r.amountSen)}</span>
  </div>`;
}

// A matched item on another day than Setel's, that Save will move (your own only, as upgrades()).
const moves = (x) => x.txn.date !== x.row.date && mine(x.txn);

// -> { meta (for the dialog's header), body, foot } (import.js lays them out).
export function setelHtml(s, ctx) {
  const { parsed: p, plan } = s;
  const me = ctx.people().find((q) => q.id === selfId());
  const rows = (...acts) => plan.map((x, i) => ({ x, i })).filter(({ x }) => acts.includes(x.act));
  const toAdd = rows("add"), maybe = rows("maybe"), have = rows("have"), out = rows("ignore", "pick"); // "pick" (which card?) can't be added here
  const choose = toAdd.length + maybe.length + s.up.length;
  const haveHtml = have.map(({ x }) => `<div class="lrrow k-matched"><span class="li-tick" aria-hidden="true">✓</span>
    <div class="lmain"><b>${esc(x.row.shop)}</b><small>${when(x.row)} · in Ledger as ${esc(x.txn.merchant || x.txn.raw || "")} on ${shortDate(x.txn.date)}${moves(x) ? `, <b>moves to ${shortDate(x.row.date)}</b>` : ""}</small></div>
    <span class="lamt">${rm(x.row.amountSen)}</span></div>`).join("");
  const outHtml = out.map(({ x }) => `<div class="lrrow k-missing"><span class="li-tick" aria-hidden="true">–</span>
    <div class="lmain"><b>${esc(x.row.shop)}</b><small>${when(x.row)} · ${esc(IGNORE_WHY[x.why] ?? "")}</small></div>
    <span class="lamt">${rm(x.row.amountSen)}</span></div>`).join("");
  const card = `··${esc(s.last4)}`;
  const count = `${plan.length} ${plan.length === 1 ? "charge" : "charges"} for ${card}${s.leftOut ? ` · ${s.leftOut} of ${p.rows.length} rows left out` : ""}`;
  const meta = `Setel statement${p.period ? ` · ${shortDate(p.period.from)} – ${shortDate(p.period.to)}` : ""}${me ? ` · added as ${esc(me.name)}'s spending` : ""}`;
  const head = `<p class="note">${count}</p>`;
  const msg = `<p class="msg" id="liMsg" aria-live="polite">${esc(s.msg)}</p>`;
  const unread = p.skipped.length ? `${p.skipped.length === 1 ? "Line" : "Lines"} ${p.skipped.map((x) => x.line).join(", ")} couldn't be read. ` : "";
  if (s.none) return { meta, body: `${head}
    ${unread ? `<p class="note">${unread}</p>` : ""}
    <p><b>No charges for this card</b></p>
    <p class="note">This ZIP has no card payments ending ${card}. Choose another account to use the same ZIP for a different card.</p>`,
    foot: `<div class="li-fsum">${msg}</div><div class="li-acts"><button type="button" id="liCancel">Close</button><button type="button" id="liChoose">Choose another account</button></div>` };
  return { meta, body: `${head}
    <p class="note">${unread}Fuel and top-ups paid by card count as PETRONAS spending on that card, so the rebate is right.</p>
    <div class="lrev" id="lseList">
      ${maybe.length ? `<div class="lgrp"><h3>${ico("alert")} Maybe already logged <b>${maybe.length}</b></h3>
        <p class="note">A typed item on the same card is close in amount and date. Say if it's the same one, so it isn't counted twice.</p>
        ${maybe.map(({ x, i }) => maybeRow(s, x, i, ctx.people())).join("")}</div>` : ""}
      ${toAdd.length ? `<div class="lgrp"><h3>${ico("plus")} To add <b>${toAdd.length}</b></h3>${toAdd.map(({ x, i }) => addRow(s, x, i)).join("")}</div>`
        : maybe.length ? "" : `<p class="ok">Everything in this statement is already in Ledger.</p>`}
      ${s.up.length ? `<p class="note">${s.up.length} already in Ledger ${s.up.length === 1 ? "gets its" : "get their"} station, time and litres for Fuel${have.some(({ x }) => moves(x)) ? ", and any on the wrong day move to Setel's day" : ""}.</p>` : ""}
      ${have.length ? `<details class="lgrp"><summary>${ico("ok")} Already in Ledger <b>${have.length}</b></summary>${haveHtml}</details>` : ""}
      ${out.length ? `<details class="lgrp"><summary>${ico("miss")} Left out <b>${out.length}</b></summary>${outHtml}</details>` : ""}
    </div>`,
    foot: `<div class="li-fsum">${choose ? `<p class="note" id="lseTotal">${totalText(s)}</p>` : ""}${msg}</div>
    <div class="li-acts"><button type="button" id="liCancel">${choose ? "Cancel" : "Close"}</button>${choose ? `<button type="button" class="primary" id="lseSave">Save</button>` : ""}</div>` };
}

export function totalText(s) {
  const { add, fix } = chosen(s);
  const sen = add.reduce((t, { x }) => t + x.row.amountSen, 0);
  const parts = [];
  if (add.length) parts.push(`${add.length} to add · ${rm(sen)} of spending`);
  if (fix.length) parts.push(`${fix.length} typed ${fix.length === 1 ? "item" : "items"} to fix`);
  if (s.up.length) parts.push(`${s.up.length} to fill in for Fuel`);
  return parts.length ? `${parts.join(" · ")}.` : "Nothing chosen yet.";
}

// A tick or a "maybe" answered. Returns true when it was one of ours.
export function setelChange(el, s) {
  const i = Number(el.dataset.i);
  if (el.classList.contains("lseon")) { s.pick[i].on = el.checked; return true; }
  if (el.classList.contains("lsemaybe")) { s.pick[i].mode = el.value; return true; }
  return false;
}

// ---------- saving ----------

const STALE = { error: "This card was changed or archived. Choose the account again.", stale: true };
const CLASH = { error: "Some of these were saved meanwhile. Check the list again.", conflict: true };

// Saves every ticked row as this card's spending under its own id (so a second import changes nothing), and for a
// "maybe" said to be the same one, changes the typed item to Setel's amount and links it to the row.
// Each transaction reads its docs first: a new row whose id exists, or an item that has gone, moved card or been
// linked to another row, stops it, so nothing is ever overwritten. (Needs a connection.)
// -> { error, stale? | conflict? } when something needs fixing first, else { added, sen, fixed, filled } once saved.
// Throws if the write fails.
export async function saveSetel(s, ctx) {
  const me = selfId();
  if (!me) return { error: "Sign in to add these." };
  const card = importTarget({ source: "setel", account: s.accountId, reader: "zip" }, ctx.accounts());
  if (!card || String(card.last4) !== s.last4) return STALE;
  const { add, fix } = chosen(s);
  if (!add.length && !fix.length && !s.up.length) return { error: "Tick an item to add, or answer a \"maybe\"." };
  // The list again, against what's in Ledger now.
  const now = new Map([...s.txns, ...ctx.txns()].map((t) => [t.id, t]));
  const fresh = setelForCard(s.parsed.rows, s.accountId, ctx.accounts(), [...now.values()]).plan;
  if ([...add, ...fix].some(({ x }) => setelChanged(x, fresh))) return CLASH;

  const at = Date.now(), batch = `setel-${at}`, col = collection(ctx.db(), "ledgerTxns");
  const editable = (t, row) => t.account === s.accountId && mine(t) && (!t.setel || t.setel === row.ref);
  const ops = [
    ...add.map(({ x }) => ({ ref: doc(col, setelId(x.row)), data: setelTxn(x.row, card, { spentBy: me, rules: ctx.aliases(), at, batch }) })),
    ...fix.map(({ x }) => ({ ref: doc(col, x.txn.id), row: x.row, data: { ...factsToAdd(x.row, x.txn), amountSen: x.row.amountSen, setel: x.row.ref, updated: at } })),
    ...s.up.map((u) => ({ ref: doc(col, u.id), row: u.row, data: { ...u.patch, updated: at } })),
  ];
  // op.row = a change to an item already there; without it the op is a new doc.
  for (let n = 0; n < ops.length; n += BATCH) {
    const part = ops.slice(n, n + BATCH);
    const write = runTransaction(ctx.db(), async (tx) => {
      const snaps = await Promise.all(part.map((op) => tx.get(op.ref)));
      const clash = part.some((op, k) => (op.row ? !snaps[k].exists() || !editable(snaps[k].data(), op.row) : snaps[k].exists()));
      if (clash) return false;
      for (const op of part) op.row ? tx.set(op.ref, op.data, { merge: true }) : tx.set(op.ref, op.data);
      return true;
    });
    await ctx.commit(() => write);
    if (!(await write)) return CLASH; // commit() stops waiting after a moment; this is the real answer
  }
  return { added: add.length, sen: add.reduce((t, { x }) => t + x.row.amountSen, 0), fixed: fix.length, filled: s.up.length };
}
