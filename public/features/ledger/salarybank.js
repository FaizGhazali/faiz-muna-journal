// Ledger: the salary bank (prefs/{person}.salaryBank; rules in logic/salarybank.js). Three places use it: "Paid into" on the
// income form (set up from the first payslip, in place), the account's own page, and Settings. The income form (income.js)
// owns the save: intoPlan() checks what was picked and stage() adds it to the same batch, so a salary, a bank added with
// it and the choice are saved together or not at all.
import { doc } from "../../core/fs.js";
import { $, esc, today } from "../../core/util.js";
import { selfId } from "../../core/owner.js";
import { ownPrefs } from "../../shell/prefs.js";
import { rm, toSen, shortDate } from "../../logic/ledger.js";
import { intoAccounts, salaryBankOf, defaultInto, answered, withAnswer, intoPreview, newSalaryBank } from "../../logic/salarybank.js";
import { isKnown, readState } from "./reads.js";
import * as M from "./money.js";

const NEW = "+new", OFF = "-off"; // picks that aren't an account id
const BALANCE_READS = ["accounts", "income", "txns", "paid", "transfers", "adjustments"];
const prefs = ownPrefs("salaryBank");
let seen; // the choice as last drawn: other settings changing redraws nothing here
let ctx; // { db, accounts (all, archived too), incomes, me, refresh }

export function initSalaryBank(c) { ctx = c; prefs.changed(() => { const now = JSON.stringify(prefs.get()); if (now !== seen) { seen = now; ctx.refresh(); } }); }

const list = () => intoAccounts(ctx.accounts(), ctx.me());
const byId = (id) => ctx.accounts().find((a) => a.id === id);
const bankNow = () => (isKnown("accounts") ? salaryBankOf(prefs.get(), ctx.accounts(), ctx.me()) : { state: "loading", account: null });
export const isSalaryBank = (id) => bankNow().account?.id === id;
export const canBeSalaryBank = (a) => bankNow().state !== "loading" && list().some((x) => x.id === a.id);
export const setSalaryBank = (id) => prefs.save({ account: id, updated: Date.now() }, id ? `Your salary goes into ${byId(id)?.name ?? "that account"} from now on.` : "Your salary isn't added to an account from now on.");

// ---------- "Paid into" on the income form. f = income.js's form; into, bankName, bankSen, isIn and remember are ours ----------
const setupNow = (f, bank) => !f.id && f.kind === "salary" && ["unset", "gone"].includes(bank.state);
const pick = (f, bank) => (f.id || f.intoPicked ? f.into : defaultInto({ kind: f.kind, bank, incomes: ctx.incomes(), accounts: ctx.accounts(), me: ctx.me() }));
/** The ids and starting answers for a form: made once, so a retry writes the same docs. x = the income being edited. */
export function intoStart(x, ids) {
  const balance = byId(x?.account)?.balance, said = x ? answered(byId(x.account), x.id) : null;
  return { ...ids, into: x?.account ?? "", intoPicked: false, bankName: "", bankSen: "", remember: false,
    isIn: said ?? (balance && x.date === balance.date ? (x.at ?? 0) < (balance.at ?? 0) : null) };
}

export function intoHtml(f) {
  const bank = bankNow(), into = pick(f, bank);
  if (bank.state === "loading") return `<p class="note">${readState("accounts") === "failed" ? "Your accounts couldn't be loaded. You can save this now and pick the account later with Edit." : "Loading your accounts…"}</p>`;
  const setup = setupNow(f, bank), xs = list(), opt = (v, text) => `<option value="${esc(v)}"${v === into ? " selected" : ""}>${text}</option>`;
  const gone = into && ![NEW, OFF].includes(into) && !xs.some((a) => a.id === into);
  return `${setup ? `<div><b>Where does your salary go?</b><p class="note">${bank.state === "gone" ? "Your salary bank isn't open in Accounts any more. Pick where it goes now." : "Set it once. Every payslip after this goes there, and you can change it any time."}</p></div>` : ""}
    <label>Paid into<select id="lnInto">
      ${opt("", setup ? "Decide later" : "Not tracked in Accounts")}
      ${xs.map((a) => opt(a.id, esc(a.name))).join("")}
      ${gone ? opt(into, esc(byId(into)?.name ? `${byId(into).name} (archived)` : "An account that's gone")) : ""}
      ${opt(NEW, "＋ Add a bank account")}
      ${setup ? opt(OFF, "Don't track it in Accounts") : ""}
    </select></label>
    ${into === NEW ? `<div class="two"><label>Bank name<input type="text" id="lnBankName" maxlength="40" autocomplete="off" placeholder="Maybank" value="${esc(f.bankName)}"></label>
      <label>Balance now (RM)<input type="text" id="lnBankSen" inputmode="decimal" autocomplete="off" placeholder="Empty if not sure" value="${esc(f.bankSen)}"></label></div>` : ""}
    <div id="lnIntoNote" class="lninfo" aria-live="polite">${noteHtml(f, bank, into)}</div>`;
}
const askHtml = (f) => `<div class="lnask" role="group" aria-label="Is this money already in that balance?"><span>Is this money already in that balance?</span>
  <span class="lbtnrow"><button type="button" class="chip" data-lnin="1" aria-pressed="${f.isIn === true}">Yes, it's in</button><button type="button" class="chip" data-lnin="0" aria-pressed="${f.isIn === false}">Not yet</button></span></div>`;
function noteHtml(f, bank, into) {
  const day = today(), sen = toSen(f.amount), amountSen = Number.isInteger(sen) && sen > 0 ? sen : 0;
  if (into === "" || into === OFF) return "";
  let html = "";
  if (into === NEW) {
    const start = toSen(f.bankSen);
    if (!f.bankSen.trim()) html = `<p class="note">Without a balance it shows as "not known", never RM0. You can set it later in Accounts.</p>`;
    else if (Number.isInteger(start) && f.date === day) html = askHtml(f) + (f.isIn != null && amountSen ? `<p class="note">It starts at <b>${rm(f.isIn ? start : start + amountSen)}</b>.</p>` : "");
    else if (Number.isInteger(start)) html = `<p class="note">${f.date < day ? "This was paid before today, so it's taken as already in that balance." : `It'll be added on ${shortDate(f.date)}.`}</p>`;
  } else {
    const a = byId(into); if (!a) return "";
    const p = intoPreview(a, M.moneyData(), { id: f.id ?? f.newId, date: f.date, at: Date.now(), amountSen }, day, f.isIn);
    const sure = isKnown(...BALANCE_READS) && M.olderReady(), name = esc(a.name);
    if (p.state !== "unknown" && f.date === p.date) html = `<p class="note">${name}'s balance was set on ${shortDate(p.date)}, the same day.</p>${askHtml(f)}`;
    if (p.state === "unknown") html = `<p class="note">${name}'s balance isn't known yet. This is still recorded there; set the balance any time in Accounts.</p>`;
    if (p.state === "later") html += `<p class="note">It'll be added to ${name} on ${shortDate(f.date)}.</p>`;
    if (p.state === "in" && f.date !== p.date) html += `<p class="note">Paid before ${name}'s balance was set on ${shortDate(p.date)}, so it's already in it.</p>`;
    if (p.state === "adds" && sure && amountSen) html += `<p class="note">${name}: ${rm(p.before)} → <b>${rm(p.after)}</b></p>`;
  }
  if (f.kind === "salary" && !setupNow(f, bank) && into !== bank.account?.id) html += `<label class="lnkeep"><input type="checkbox" id="lnRemember"${f.remember ? " checked" : ""}> Use this for my salary from now on</label>`;
  return html;
}
/** Redraw "Paid into" by itself (another phone, the settings arriving), never under someone's fingers. */
export function paintInto(f) { const box = $("lnIntoBox"); if (box && !f.saving && !box.contains(document.activeElement)) box.innerHTML = intoHtml(f); }
/** Only the line under it: the amount, date or balance changed. */
export function paintIntoNote(f) { const el = $("lnIntoNote"), bank = bankNow(); if (el && bank.state !== "loading") el.innerHTML = noteHtml(f, bank, pick(f, bank)); }

/** Typing or picking in this part → true when it was ours. */
export function intoInput(f, t) {
  if (t.id === "lnInto") {
    Object.assign(f, { into: t.value, intoPicked: true, isIn: null, remember: false });
    $("lnIntoBox").innerHTML = intoHtml(f);
    $(t.value === NEW ? "lnBankName" : "lnInto")?.focus({ preventScroll: true });
  } else if (t.id === "lnBankName") f.bankName = t.value;
  else if (t.id === "lnBankSen") { f.bankSen = t.value; paintIntoNote(f); }
  else if (t.id === "lnRemember") f.remember = t.checked;
  else return false;
  return true;
}
export function intoAnswer(f, b) {
  f.isIn = b.dataset.lnin === "1"; paintIntoNote(f);
  $("lnIntoNote").querySelector(`[data-lnin="${b.dataset.lnin}"]`)?.focus({ preventScroll: true });
}

/** What was picked, checked against the income about to be saved: { ok: false, error, focus } or { ok, account (id | null),
 *  name, nowSen (the balance after, when it's known), laterOn (dated after today: the day it's added), stage(batch) }. */
export function intoPlan(f, income, now) {
  const bank = bankNow(), into = bank.state === "loading" ? (f.id ? f.into : "") : pick(f, bank), day = today();
  const no = (error, focus) => ({ ok: false, error, focus }), id = f.id ?? f.newId, writes = [];
  const ref = (accountId) => doc(ctx.db(), "ledgerAccounts", accountId);
  let account = into && into !== OFF ? into : null, name = byId(account)?.name ?? "", nowSen = null, laterOn = null;
  if (into === NEW) {
    const sen = f.bankSen.trim() ? toSen(f.bankSen) : null;
    if (sen != null && !Number.isInteger(sen)) return no("Type the balance like 2450.00, or leave it empty.", "#lnBankSen");
    const r = newSalaryBank({ name: f.bankName, sen, me: ctx.me(), day, at: now }, ctx.accounts());
    if (!r.ok) return no(r.error, "#lnBankName");
    const sameDay = sen != null && income.date === day;
    if (sameDay && f.isIn == null) return no("Is this money already in that balance? Pick one, so it isn't counted twice.", "[data-lnin]");
    account = f.bankId; name = r.account.name;
    const body = M.accountBody({ ...r.account, ...(sameDay ? { balance: withAnswer(r.account.balance, id, f.isIn) } : {}) }, now);
    writes.push((b) => b.set(ref(account), body));
    if (sen != null) nowSen = sameDay && !f.isIn ? sen + income.amountSen : sen;
  } else if (account && byId(account)) {
    const a = byId(account), p = intoPreview(a, M.moneyData(), { id, date: income.date, at: now, amountSen: income.amountSen }, day, f.isIn);
    if (p.state === "ask") return no("Is this money already in that balance? Pick one, so it isn't counted twice.", "[data-lnin]");
    if (p.state !== "unknown" && income.date === p.date && answered(a, id) !== f.isIn && list().some((x) => x.id === a.id))
      writes.push((b) => b.update(ref(a.id), { balance: withAnswer(a.balance, id, f.isIn), updated: now }));
    if (p.state === "later") laterOn = income.date;
    else if (isKnown(...BALANCE_READS) && M.olderReady()) nowSen = p.after;
  }
  if (f.kind === "salary" && bank.state !== "loading" && (setupNow(f, bank) ? into !== "" : f.remember)) writes.push((b) => prefs.stage(b, { account, updated: now }));
  return { ok: true, account, name, nowSen, laterOn, stage: (b) => writes.forEach((w) => w(b)) };
}

// ---------- Settings ----------
export function salaryBankHtml() {
  if (!selfId()) return "";
  const bank = bankNow(), xs = list();
  if (bank.state === "loading") return `<p class="note">Your accounts haven't loaded yet. Close Settings and open it again in a moment.</p>`;
  if (!xs.length) return `<div class="st-row"><div><b>Not set up yet</b><small>Your next payslip in Ledger asks, or add your bank first</small></div><button type="button" class="mini" data-st="go" data-to="#ledger/accounts">Accounts</button></div>`;
  return `<label for="stSalary">Your salary goes into<select id="stSalary">
      ${bank.account || bank.state === "off" ? "" : `<option value="?" selected disabled>Pick one</option>`}
      ${xs.map((a) => `<option value="${esc(a.id)}"${bank.account?.id === a.id ? " selected" : ""}>${esc(a.name)}</option>`).join("")}
      <option value=""${bank.state === "off" ? " selected" : ""}>Don't track it in Accounts</option></select></label>
    <p class="note">For your next payslips. Salaries already saved stay where they are, and only you can change this.</p>`;
}
export const onSalaryBankPick = (value) => setSalaryBank(value || null);
