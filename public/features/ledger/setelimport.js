// Ledger: the Setel part of the Import panel (#ledgerImport). The zip Setel emails is opened on this phone
// (core/unzip.js, password from setelpass.js or typed), its CSV read (logic/setel.js), and the review lists
// what becomes card spending, what's already in Ledger and what's left out. Nothing is uploaded or kept.
// import.js owns the panel and its state (`imp`); it hands Setel's steps ("zippw", "setel") to this file.
import { collection, doc, writeBatch } from "../../core/fs.js";
import { esc } from "../../core/util.js";
import { selfId, canEdit } from "../../core/owner.js";
import { toast } from "../../core/toast.js";
import { ico } from "../../core/icons.js";
import { unzip, zipText } from "../../core/unzip.js";
import { rm, shortDate } from "../../logic/ledger.js";
import { parseSetel, setelPlan, setelTxn, setelId, factsToAdd, IGNORE_WHY } from "../../logic/setel.js";
import { savedPass, savePass } from "./setelpass.js";

const BATCH = 400;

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

// The review state for a statement: what to do with each row, and the person's choices.
// pick[i]: { on (add it), account, mode } — mode for a "maybe" row: "" leave it, "fix" the typed item, "new" add it.
export function setelState(parsed, ctx) {
  const plan = setelPlan(parsed.rows, { accounts: ctx.accounts(), txns: ctx.txns() });
  const pick = plan.map((x) => ({ on: x.act === "add", account: x.account?.id ?? x.txn?.account ?? "", mode: "" }));
  return { parsed, plan, pick, up: upgrades(plan), msg: "" };
}

// Items already in Ledger (your own) that this statement can fill in: the station, time and litres for Fuel
// (fuel imported before 15 Dec 2026 has none). -> [{ id, patch }]
function upgrades(plan) {
  return plan.filter((x) => x.act === "have" && (!x.txn.spentBy || canEdit(x.txn.spentBy)))
    .map((x) => ({ id: x.txn.id, patch: factsToAdd(x.row, x.txn) }))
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

export function zipPwHtml(top, msg) {
  return `${top}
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

function addRow(s, x, i, cards) {
  const r = x.row, pk = s.pick[i];
  const ask = x.act === "pick";
  const how = r.kind === "topup" && r.feeSen ? `Top-up ${rm(r.amountSen - r.feeSen)} + fee ${rm(r.feeSen)} · ` : "";
  const card = ask
    ? `<small class="lnote">${x.why === "nocard" ? `Paid with a card ending ${esc(r.last4)}, which isn't in Ledger.` : "Setel doesn't say which card."} Pick it, or leave it unticked.</small>
       <select class="lsecard" data-i="${i}" aria-label="Card for ${esc(r.shop)} on ${shortDate(r.date)}">
         <option value="">Which card?</option>${cards.map((a) => `<option value="${esc(a.id)}"${a.id === pk.account ? " selected" : ""}>${esc(cardName(a))}</option>`).join("")}
       </select>`
    : "";
  return `<div class="lrrow k-${ask ? "amount" : "new"}">
    <input type="checkbox" class="lseon" data-i="${i}"${pk.on ? " checked" : ""} aria-label="Add ${esc(r.shop)} on ${shortDate(r.date)}">
    <div class="lmain"><b>${esc(r.shop)}</b><small>${how}${when(r)}${ask ? "" : ` · ${esc(cardName(x.account))}`}</small>${card}</div>
    <span class="lamt">${rm(r.amountSen)}</span>
  </div>`;
}

function maybeRow(s, x, i, people) {
  const r = x.row, t = x.txn, pk = s.pick[i];
  const mine = !t.spentBy || canEdit(t.spentBy);
  const who = people.find((q) => q.id === t.spentBy)?.name ?? "the other person";
  return `<div class="lrrow k-amount">
    <span aria-hidden="true">?</span>
    <div class="lmain"><b>${esc(r.shop)}</b><small>${when(r)}${x.account ? ` · ${esc(cardName(x.account))}` : ""}</small>
      <small class="lnote">Maybe already logged as ${esc(t.merchant || t.raw || "an item")} ${rm(t.amountSen)} on ${shortDate(t.date)}.${mine ? "" : ` It's ${esc(who)}'s, so only they can fix it.`}</small>
      <select class="lsemaybe" data-i="${i}" aria-label="What to do with ${esc(r.shop)} on ${shortDate(r.date)}">
        <option value=""${pk.mode === "" ? " selected" : ""}>Leave it</option>
        ${mine ? `<option value="fix"${pk.mode === "fix" ? " selected" : ""}>Same one: change it to ${rm(r.amountSen)}</option>` : ""}
        <option value="new"${pk.mode === "new" ? " selected" : ""}>Different one: add it as new</option>
      </select></div>
    <span class="lamt">${rm(r.amountSen)}</span>
  </div>`;
}

// A matched item on another day than Setel's, that Save will move (your own only, as upgrades()).
const moves = (x) => x.txn.date !== x.row.date && (!x.txn.spentBy || canEdit(x.txn.spentBy));

export function setelHtml(s, ctx, top) {
  const { parsed: p, plan } = s;
  const cards = ctx.accounts().filter((a) => a.active !== false);
  const me = ctx.people().find((q) => q.id === selfId());
  const rows = (act) => plan.map((x, i) => ({ x, i })).filter(({ x }) => (Array.isArray(act) ? act.includes(x.act) : x.act === act));
  const toAdd = rows(["add", "pick"]), maybe = rows("maybe"), have = rows("have"), out = rows("ignore");
  const choose = toAdd.length + maybe.length + s.up.length;
  const haveHtml = have.map(({ x }) => `<div class="lrrow k-matched"><span aria-hidden="true">✓</span>
    <div class="lmain"><b>${esc(x.row.shop)}</b><small>${when(x.row)} · in Ledger as ${esc(x.txn.merchant || x.txn.raw || "")} on ${shortDate(x.txn.date)}${moves(x) ? `, <b>moves to ${shortDate(x.row.date)}</b>` : ""}</small></div>
    <span class="lamt">${rm(x.row.amountSen)}</span></div>`).join("");
  const outHtml = out.map(({ x }) => `<div class="lrrow k-missing"><span aria-hidden="true">–</span>
    <div class="lmain"><b>${esc(x.row.shop)}</b><small>${when(x.row)} · ${esc(IGNORE_WHY[x.why] ?? "")}</small></div>
    <span class="lamt">${rm(x.row.amountSen)}</span></div>`).join("");
  return `${top}
    <p class="lcycle">Setel statement${p.period ? ` · ${shortDate(p.period.from)} – ${shortDate(p.period.to)}` : ""}${me ? ` · added as ${esc(me.name)}'s spending` : ""}</p>
    <p class="note">${p.skipped.length ? `${p.skipped.length === 1 ? "Line" : "Lines"} ${p.skipped.map((x) => x.line).join(", ")} couldn't be read. ` : ""}Fuel and top-ups paid by card count as PETRONAS spending on that card, so the rebate is right.</p>
    <div class="lrev" id="lseList">
      ${maybe.length ? `<div class="lgrp"><h3>${ico("alert")} Maybe already logged <b>${maybe.length}</b></h3>
        <p class="note">A typed item on the same card is close in amount and date. Say if it's the same one, so it isn't counted twice.</p>
        ${maybe.map(({ x, i }) => maybeRow(s, x, i, ctx.people())).join("")}</div>` : ""}
      ${toAdd.length ? `<div class="lgrp"><h3>${ico("plus")} To add <b>${toAdd.length}</b></h3>${toAdd.map(({ x, i }) => addRow(s, x, i, cards)).join("")}</div>`
        : maybe.length ? "" : `<p class="ok">Everything in this statement is already in Ledger.</p>`}
      ${s.up.length ? `<p class="note">${s.up.length} already in Ledger ${s.up.length === 1 ? "gets its" : "get their"} station, time and litres for Fuel${have.some(({ x }) => moves(x)) ? ", and any on the wrong day move to Setel's day" : ""}.</p>` : ""}
      ${have.length ? `<details class="lgrp"><summary>${ico("ok")} Already in Ledger <b>${have.length}</b></summary>${haveHtml}</details>` : ""}
      ${out.length ? `<details class="lgrp"><summary>${ico("miss")} Left out <b>${out.length}</b></summary>${outHtml}</details>` : ""}
    </div>
    ${choose ? `<p class="note" id="lseTotal">${totalText(s)}</p>` : ""}
    <div class="actions">${choose ? `<button type="button" class="primary" id="lseSave">Save</button>` : ""}<button type="button" id="liCancel">${choose ? "Cancel" : "Close"}</button></div>
    <p class="msg" id="liMsg" aria-live="polite">${esc(s.msg)}</p>`;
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

// A tick or a card picked. Returns true when it was one of ours.
export function setelChange(el, s) {
  const i = Number(el.dataset.i);
  if (el.classList.contains("lseon")) { s.pick[i].on = el.checked; return true; }
  if (el.classList.contains("lsemaybe")) { s.pick[i].mode = el.value; return true; }
  if (el.classList.contains("lsecard")) {
    s.pick[i].account = el.value;
    s.pick[i].on = !!el.value;
    const box = el.closest(".lrrow")?.querySelector(".lseon"); if (box) box.checked = !!el.value;
    return true;
  }
  return false;
}

// ---------- saving ----------

// Saves every ticked row as card spending under its own id (so a second import changes nothing), and for a
// "maybe" said to be the same one, changes the typed item to Setel's amount and links it to the row.
// -> { error } when something needs fixing first, else { added, sen, fixed } once saved. Throws if the write fails.
export async function saveSetel(s, ctx) {
  const me = selfId();
  if (!me) return { error: "Sign in to add these." };
  const cards = Object.fromEntries(ctx.accounts().map((a) => [a.id, a]));
  const { add, fix } = chosen(s);
  const noCard = add.find(({ pk }) => !cards[pk.account]);
  if (noCard) return { error: `Pick the card for ${noCard.x.row.shop} on ${shortDate(noCard.x.row.date)}, or untick it.` };
  if (!add.length && !fix.length && !s.up.length) return { error: "Tick an item to add, or answer a \"maybe\"." };
  const at = Date.now(), batch = `setel-${at}`, col = collection(ctx.db(), "ledgerTxns");
  const ops = [
    ...add.map(({ x, pk }) => [doc(col, setelId(x.row)), setelTxn(x.row, cards[pk.account], { spentBy: me, rules: ctx.aliases(), at, batch }), false]),
    ...fix.map(({ x }) => [doc(col, x.txn.id), { ...factsToAdd(x.row, x.txn), amountSen: x.row.amountSen, setel: x.row.ref, updated: at }, true]),
    ...s.up.map((u) => [doc(col, u.id), { ...u.patch, updated: at }, true]),
  ];
  for (let n = 0; n < ops.length; n += BATCH) {
    const b = writeBatch(ctx.db());
    for (const [ref, data, merge] of ops.slice(n, n + BATCH)) merge ? b.set(ref, data, { merge: true }) : b.set(ref, data);
    await ctx.commit(() => b.commit());
  }
  return { added: add.length, sen: add.reduce((t, { x }) => t + x.row.amountSen, 0), fixed: fix.length, filled: s.up.length };
}
