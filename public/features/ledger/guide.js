// "Start using Ledger" (#ledger/guide, #ledgerGuide; Dec 2026, Ledger-Complete): a short checklist with the next useful
// step, and nine lessons that walk through the real screens with the existing walkthrough (shell/tour.js): each opens the
// right tab, lights up the real control, explains one thing and moves on when it sees it happen. A lesson is "done" only
// when the records show it (logic/ledgerguide.js); Next alone never proves a saved transaction. Progress is each person's
// own (prefs/{person}.ledgerGuide), restarting keeps every record, and risky examples run in a practice journal: the demo,
// opened in its own tab with sample money that never mixes with the household's.
import { $, esc } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { toast } from "../../core/toast.js";
import { ownPrefs } from "../../shell/prefs.js";
import { registerTour, startTour, tourStep, tourId } from "../../shell/tour.js";
import { PRACTICE } from "../../shell/demo.js";
import { LESSONS, ROUTINE, checklist, lessonById, withLesson, restarted, pausedNow, showStart } from "../../logic/ledgerguide.js";
import { isKnown } from "./reads.js";
import { sheetOwner, setHint } from "./sheet.js";
import * as M from "./money.js";

const prefs = ownPrefs("ledgerGuide");
const PRACTISED_KEY = "journal-ledger-practised"; // lesson ids finished in the practice tab (no money, only ids)
const GUIDE = "#ledger/guide";
let ctx, base = null; // base: counts when a lesson started, so a step can see a new record appear

export function initGuide(c) {
  ctx = c;
  prefs.changed?.(() => { renderGuide(); ctx.refreshMonth?.(); });
  $("ledgerGuide").addEventListener("click", click);
  addEventListener("storage", (ev) => { if (ev.key === PRACTISED_KEY) takePractised(); });
  for (const l of LESSONS) registerTour(`ledger-${l.id}`, steps(l.id), [`Lesson ${l.n} done`, l.success]);
  setHint(sheetHint);
  // A step that waits on a sheet shows its hint at the top of whichever sheet is open, kept in step as the tour moves.
  const paintHint = () => {
    for (const el of document.querySelectorAll("#lgSheet[open] > .gsin, #lxSheet[open] > .lx")) {
      el.querySelector(":scope > .lx-guide")?.remove();
      const h = sheetHint(); if (h) el.insertAdjacentHTML("afterbegin", h);
    }
  };
  addEventListener("tourstep", paintHint);
  addEventListener("tourend", paintHint);
}
const progress = () => prefs.get() || {};
const save = (p, ok) => { if (PRACTICE) return Promise.resolve(); return prefs.save(p, ok).catch(() => {}); };

/** What the records say (counts), for the checklist and for each lesson's own success check. */
export function facts() {
  const me = M.me(), accts = ctx.accounts().filter((a) => a.active !== false), plan = ctx.planState();
  const known = accts.filter((a) => a.balance && Number.isInteger(a.balance.sen) && ["bank", "cash", "ewallet"].includes(a.type));
  return {
    accounts: accts.length, knownAccounts: known.length,
    debts: accts.filter((a) => ["credit_card", "loan", "bnpl", "debt"].includes(a.type)).length,
    noDebts: !!progress().noDebts,
    plan: !!plan.plan, planIncome: (plan.plan?.incomeSen ?? 0) > 0, income: ctx.incomes().length, bills: plan.commitments.length,
    myPurchases: ctx.txns().filter((t) => t.type === "purchase" && t.spentBy === me).length,
    transfers: M.transfers.filter((t) => !t.undone).length,
    statements: Object.values(ctx.cycles()).filter((c) => c.status === "closed" || Number.isInteger(c.balanceSen)).length,
    goals: M.goals.length, goalMoves: M.moves.filter((m) => !m.undone).length,
    checks: M.checks.length, inboxResolved: Object.values(M.decisions).filter((d) => d.status === "resolved").length,
    reviews: Object.values(M.reviews).filter((r) => r.status === "complete").length,
  };
}
const loaded = () => prefs.get() !== undefined && isKnown("accounts", "goals", "moves", "transfers", "checks", "reviews", "plan");

/** For This month: the "Start using Ledger" card on first visits, or "" once the required lessons are finished. */
export function startCard() {
  if (!loaded()) return "";
  const f = facts(), p = progress();
  if (!showStart(f, p)) return "";
  const c = checklist(f, p);
  return `<section class="panel lgd-card" aria-labelledby="lgdcTitle" data-card="guide">
    <div class="lhead"><h2 id="lgdcTitle">${ico("help")} Start using Ledger</h2><span class="note">${c.finished} of ${c.total}</span></div>
    <p class="note">${c.next ? `Next: <b>${esc(c.next.title)}</b> ${esc(c.next.short.toLowerCase())}.` : "Pick any lesson."} One step at a time, on the real screens. Nothing is saved unless you save it.</p>
    <div class="actions">${c.next ? `<button type="button" class="primary" data-lesson="${c.next.id}">Start: ${esc(c.next.title)}</button>` : ""}<a class="btn" href="${GUIDE}">The checklist</a><button type="button" class="mini" data-guidehide>Hide this</button></div>
  </section>`;
}

// ---------- the checklist page ----------
const STATE_WORDS = { done: "Done", learned: "Walked through", practised: "Practised", skipped: "Skipped", todo: "Not yet" };
export function renderGuide() {
  const host = $("ledgerGuide"); if (!host || !ctx?.people().length) return;
  if (!loaded()) { host.innerHTML = `<section class="lhero"><h2>Start using Ledger</h2><p class="lh-sub" role="status">Loading your progress…</p></section>`; return; }
  takePractised();
  const f = facts(), p = progress(), c = checklist(f, p);
  host.innerHTML = `<section class="lhero lgd" aria-labelledby="lgdTitle">
      <p class="lh-top"><span>${PRACTICE ? "Practice journal" : "Your progress"}</span><span>${c.finished} of ${c.total} finished</span></p>
      <h2 id="lgdTitle">Start using Ledger</h2>
      <p class="lh-sub">Start with one balance. Skip what doesn't fit you, come back any time, and pick up where you left off. A lesson is marked done only when Ledger can see it in your records.</p>
      ${c.next ? `<div class="actions"><button type="button" class="primary" data-lesson="${c.next.id}">${c.started ? "Continue" : "Start"}: ${esc(c.next.title)}</button><button type="button" data-guidepause>Continue later</button></div>` : `<p class="lh-sub">Every lesson is finished or set aside.</p>`}
    </section>
    <section class="panel lgd-list" aria-labelledby="lgdlTitle"><h2 id="lgdlTitle">Lessons</h2>
      <ol class="lgd-rows">${c.rows.map((r) => `<li class="lgd-row is-${r.state}"><span class="lgd-n" aria-hidden="true">${r.state === "done" || r.state === "practised" || r.state === "learned" ? "✓" : r.n}</span>
        <span class="lp-main"><b>${esc(r.title)}${r.optional ? ` <small>optional</small>` : ""}</b><small>${esc(r.short)} · <span class="lgd-st">${STATE_WORDS[r.state]}</span></small></span>
        <span class="lgd-acts"><button type="button" class="mini" data-lesson="${r.id}" aria-label="${r.state === "todo" ? "Start" : "Open"} lesson ${r.n}, ${esc(r.title)}">${r.state === "todo" ? "Start" : "Open"}</button>${r.state === "todo" ? `<button type="button" class="mini" data-skip="${r.id}" aria-label="Skip lesson ${r.n}">Skip</button>` : r.state === "skipped" ? `<button type="button" class="mini" data-unskip="${r.id}">Undo skip</button>` : ""}${r.id === "owe" && r.state === "todo" ? `<button type="button" class="mini" data-nodebts>I have no debts</button>` : ""}</span></li>`).join("")}</ol>
      <p class="note">Practice risky things (a debt, a difference, a withdrawal) with sample money: nothing there touches your journal.</p>
      <div class="actions">${PRACTICE ? "" : `<button type="button" data-practice>${ico("play")} Practise with sample money</button>`}<button type="button" class="mini" data-restart>Restart the tour</button>${p.hidden ? `<button type="button" class="mini" data-guideshow>Show it on This month again</button>` : ""}</div>
    </section>
    <section class="panel lgd-routine" aria-labelledby="lgdrTitle"><h2 id="lgdrTitle">Keeping it accurate together</h2>
      <dl>${ROUTINE.map((r) => `<div><dt>${esc(r.when)}</dt><dd>${esc(r.what)}</dd></div>`).join("")}</dl>
      <p class="note">Each of you logs and fixes your own spending and your own accounts; shared accounts, bills, the plan and household goals either of you can change. A personal goal only its owner records money in or out of. Household setup done by one of you counts for both.</p>
      <a class="lgo" href="#ledger/monthreview">Monthly review →</a>
    </section>`;
}
async function click(ev) {
  const b = ev.target.closest("button"); if (!b) return;
  const p = progress(), at = Date.now();
  if (b.dataset.lesson) return startLesson(b.dataset.lesson);
  if (b.dataset.skip) return save(withLesson(p, b.dataset.skip, "skipped", at), "Skipped. It's still on the list if you change your mind.");
  if (b.dataset.unskip) { const lessons = { ...(p.lessons ?? {}) }; delete lessons[b.dataset.unskip]; return save({ ...p, lessons, at }); }
  if (b.dataset.nodebts !== undefined) return save({ ...p, noDebts: true, at }, "Noted: no debts. Add a card or loan in Accounts if that changes.");
  if (b.dataset.guidepause !== undefined) { await save(pausedNow(p, at)); toast("Paused. Start using Ledger is on This month and under Search → Show me how when you're ready."); location.hash = "#ledger"; return; }
  if (b.dataset.restart !== undefined) return save(restarted(p, at), "The tour starts again. Your accounts and money stay exactly as they are.");
  if (b.dataset.guidehide !== undefined) return save({ ...p, hidden: true, at }, "Hidden. Find it again under Search → Show me how, or #ledger/guide.");
  if (b.dataset.guideshow !== undefined) return save({ ...p, hidden: false, at });
  if (b.dataset.practice !== undefined) return openPractice();
}
/** This month's card has the same buttons. */
export function startCardClick(b) { if (b.dataset.lesson || b.dataset.guidehide !== undefined) { click({ target: b }); return true; } return false; }

// The practice journal: the demo in a new tab (this tab stays signed in to the real one). Lessons finished there are
// told to this tab by id only, through localStorage, and saved here as "practised".
function openPractice() {
  const w = open("/?practice=ledger#ledger/guide", "_blank");
  if (!w) toast("The browser blocked the new tab. Allow pop-ups for this site, or open the demo from the sign-in page.", { kind: "error" });
}
function takePractised() {
  if (PRACTICE || !loaded()) return;
  let ids = [];
  try { ids = JSON.parse(localStorage.getItem(PRACTISED_KEY) || "[]"); localStorage.removeItem(PRACTISED_KEY); } catch (_) { return; }
  if (!Array.isArray(ids) || !ids.length) return;
  let p = progress(); const at = Date.now();
  for (const id of ids) if (lessonById(id) && !["done", "learned"].includes(p.lessons?.[id]?.state)) p = withLesson(p, id, "practised", at);
  save(p, `Practised ${ids.length} ${ids.length === 1 ? "lesson" : "lessons"} with sample money.`);
}

// ---------- running a lesson ----------
export function startLesson(id) {
  const l = lessonById(id); if (!l) return;
  base = { at: Date.now(), ...facts(), txnIds: new Set(ctx.txns().map((t) => t.id)) };
  const finished = () => {
    if (PRACTICE) { try { const ids = new Set(JSON.parse(localStorage.getItem(PRACTISED_KEY) || "[]")); ids.add(id); localStorage.setItem(PRACTISED_KEY, JSON.stringify([...ids])); } catch (_) {} return; }
    const p = progress(), was = p.lessons?.[id]?.state;
    if (was !== "learned") save(withLesson(p, id, "learned", Date.now())); // the records still decide "done"
  };
  startTour({ id: `ledger-${id}`, steps: steps(id), back: GUIDE, onFinish: finished }, GUIDE);
}
/** While a lesson's step is waiting on a sheet, the sheet shows the step's hint (the walkthrough steps aside behind it). */
export function sheetHint() {
  const s = tourStep(); if (!s?.hint || !String(tourId()).startsWith("ledger-")) return "";
  return `<p class="lx-guide" role="note">${ico("help")} <b>Guide:</b> ${esc(s.hint)}</p>`;
}

// The one on screen: some actions sit in the tab row on a computer and in the page on a phone (the other copy is hidden).
const q = (s) => () => [...document.querySelectorAll(s)].find((el) => el.getClientRects().length) ?? document.querySelector(s);
const tab = (href) => q(`#ledgerTabs a[href="${href}"]`);
const onPage = (h) => () => location.hash === h || (h === "#ledger" && (location.hash === "" || location.hash === "#ledger/"));
const sheet = (x) => () => sheetOwner() === x;
const more = (k) => () => base && facts()[k] > base[k];
const openTab = (title, href, from = "#ledger") => ({ title, text: `In Ledger, tap ${title.replace(/^Open /, "")} in the row at the top.`, at: from, tap: "Tap here", spot: tab(href), done: onPage(href), lost: () => !location.hash.startsWith("#ledger"), backTo: 0 });

function steps(id) {
  const A = "#ledger/accounts", P = "#ledger/plan", S = "#ledger/spending", C = "#ledger/cards", Mo = "#ledger";
  switch (id) {
    case "money": return [
      openTab("Open Accounts", A),
      { title: "Tap Add account", text: "This adds one bank account, e-wallet or cash. Start with the one you use most.", at: A, tap: "Tap here", spot: q('[data-lx="add"]'), done: sheet("accounts"), lost: () => location.hash !== A, backTo: 0, missing: "Accounts is still loading. Try the lesson again in a moment." },
      { title: "Fill in one account", text: "Pick the kind, who owns it, today's balance and its date. Tick I'll check later to leave a balance unknown.", at: A, spot: q('[data-lx="add"]'),
        hint: "Pick Bank account, E-wallet or Cash. Choose Whose. Type today's balance and the date (or tick I'll check later). Read the line saying what it saves, then tap Save account.",
        done: more("accounts"), next: "Skip saving one", lost: () => location.hash !== A, backTo: 1 },
      { title: "Where you stand", text: "The top shows the known total, how many balances aren't known yet (left out, never counted as 0) and when each was last checked. Tap an account to see its history.", at: A, spot: q("#ledgerAccounts .lac-sum"), next: "Next", lost: () => location.hash !== A, backTo: 0 },
    ];
    case "owe": return [
      openTab("Open Accounts", A),
      { title: "Add a card or loan", text: "Tap Add account and pick Credit card, Loan, PayLater or Money owed. What's owed today is enough: no old purchases needed.", at: A, tap: "Tap here", spot: q('[data-lx="add"]'), done: sheet("accounts"), next: "I have none to add", lost: () => location.hash !== A, backTo: 0 },
      { title: "What's owed and what's due", text: "For a card, type what's owed today and the part left from the last statement (it's inside what's owed, not extra). For a loan, the instalment, how many are left and the next date.", at: A, spot: q('[data-lx="add"]'),
        hint: "Credit card: Owed today, then Left to pay from last statement and its due date. Loan or PayLater: Owed today, Monthly instalment, Instalments left, Next due and Final payment. A debit card shares its bank's balance, so it owes nothing itself.",
        done: more("debts"), next: "Skip", lost: () => location.hash !== A, backTo: 0 },
      { title: "Each debt once", text: "Card debt and Loans show here once each, with what's due before payday. Tap a card or loan to see the next amount due and what's left.", at: A, spot: q("#ledgerAccounts .lac-tiles"), next: "Next", lost: () => location.hash !== A, backTo: 0 },
    ];
    case "spend": return [
      openTab("Open Plan", P),
      { title: "Payday, income and buckets", text: "This card is your money plan: payday, income and how it's split. Tap Edit to change them; nothing changes until you save.", at: P, spot: q('#ledgerPlan [data-card="sum"]'), missing: "Your plan is still loading or couldn't be read. Open Plan and try again.", next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
      { title: "Bills are reserved", text: "Each bill this month is taken out of what's left before you spend. Ticking Paid only marks it: it doesn't move money or add spending.", at: P, spot: q('#ledgerPlan [data-card="bills"]'), missing: "Set up your plan first (Plan → Set up your plan), then the bills card appears.", next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
      { title: "Back to This month", text: "Tap This month.", at: P, tap: "Tap here", spot: tab("#ledger"), done: onPage(Mo), lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
      { title: "What's left, and why it differs from cash", text: "Can still spend is your plan: income less bills and spending. Your bank cash is on Accounts: it also holds savings and next month's money, and a credit limit or future salary is never cash. The Payday forecast card shows once a few days of the month have passed.", at: Mo, spot: q("#ledgerMonth .lhero"), next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
    ];
    case "day": return [
      openTab("Open This month", Mo, Mo),
      { title: "Tap Add spending", text: "One sheet for every purchase.", at: Mo, tap: "Tap here", spot: q("[data-lgadd]"), done: () => $("lgSheet")?.open, lost: () => !onPage(Mo)(), backTo: 0, missing: "Add spending needs a card, wallet or account first: do lesson 1 (Accounts → Add account), then this one." },
      { title: "Amount, shop, then check the rest", hint: "Type the amount and the shop. Check Paid with and Category; Spent by and Day are under More options. Read Left after this, then Save.", text: "Type the amount and the shop. Check Paid with and Category; Spent by and Day are under More options. The sheet shows what's left after it before you save. Then Save.", at: Mo, spot: q("[data-lgadd]"),
        done: () => base && ctx.txns().some((t) => !base.txnIds.has(t.id) && t.spentBy === M.me() && t.type === "purchase"), next: "Skip saving one", lost: () => !location.hash.startsWith("#ledger"), backTo: 1 },
      { title: "Find it in Spending", text: "Tap Spending.", at: Mo, tap: "Tap here", spot: tab(S), done: onPage(S), lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
      { title: "One purchase, and whose", text: "It's in the list once. Switch between Household and each person at the top of Spending. Tap an item to fix it; a mistake is fixed on the original, never by adding another.", at: S, spot: q("#ledgerSpending"), next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
    ];
    case "move": return [
      openTab("Open Accounts", A),
      { title: "Tap Transfer", text: "For money moving between your own accounts: a transfer, a wallet top-up, an ATM withdrawal or a card repayment.", at: A, tap: "Tap here", spot: q('[data-lx="transfer"]'), missing: "Transfer needs at least one bank, cash or wallet account: do lesson 1 first.", done: sheet("accounts"), next: "Skip", lost: () => location.hash !== A, backTo: 0 },
      { title: "Read the preview", text: "Pick From and To and an amount. The preview shows both balances changing together, total cash unchanged and no spending; only a fee is spending. A card repayment lowers cash and the card's debt, with no second purchase.", at: A, spot: q('[data-lx="transfer"]'),
        hint: "Pick the kind, From and To, and the amount. Check the preview: both sides change, Total cash unchanged, Spending none. Record transfer only if it really happened; otherwise Close.",
        done: more("transfers"), next: "I only wanted to see it", lost: () => location.hash !== A, backTo: 0 },
    ];
    case "cards": return [
      openTab("Open Cards", C),
      { title: "What's owed and what's due", text: "The top is everything owed on your cards. Each card shows what's left of the last statement and when it's due, apart from new spending not on a statement yet.", at: C, spot: q("#ledgerCards .lhero"), missing: "No card yet. Add a credit card in Accounts → Add account (lesson 2), or practise with sample money.", next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
      { title: "Statements", text: "Import statement asks the provider (CIMB or Setel), then the card, then the file: a CIMB PDF, pasted text, Clicks CSV or a Setel ZIP. Matches and unsure rows show before anything is saved. Other banks: check the balance on Accounts instead.", at: C, spot: q("[data-limport]"), missing: "Import statement is at the top of Cards. Add a card first, or practise with sample money.", next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
      { title: "Rebates: expected and credited", text: "Rebate history shows what each statement should earn and what the bank really credited, short or missing.", at: C, spot: q(".lhist, #ledgerCards .lcard"), next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
    ];
    case "save": return [
      openTab("Open Plan", P),
      { title: "Open Savings goals", text: "Under Instalments and allocations, tap Savings goals.", at: P, tap: "Tap here", spot: q('#ledgerAlloc a[href="#ledger/goals"]'), missing: "Savings goals sit under your plan. Set up your plan first (lesson 3), or open #ledger/goals directly.", done: onPage("#ledger/goals"), next: "Skip", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
      { title: "Shared and personal pools", text: "Household and each person's own goals are separate. Add money or Take money out on a goal; History shows who, when, why and the balance before and after.", at: "#ledger/goals", spot: q("#ledgerGoals .lgo-pools"), next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
      { title: "A repair, part from savings", text: "Say a RM500 repair: Take money out RM300 for Car repair and pick A new purchase of RM500. Spending shows one RM500 purchase; the month's budget only RM200. Try it in practice first.", at: "#ledger/goals", spot: q("#ledgerGoals [data-gnew]"), next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
    ];
    case "catchup": return [
      openTab("Open Accounts", A),
      { title: "Tap Check balances", text: "Type what each app shows today. Ledger compares the same day and the same kind of balance; holds are kept apart.", at: A, tap: "Tap here", spot: q('[data-lx="check"]'), done: sheet("accounts"), next: "Skip", lost: () => location.hash !== A, backTo: 0 },
      { title: "Compare, then fix or put off", text: "A difference offers: a missing expense, a transfer, a pending item, a statement, an adjustment, or Decide later. Nothing changes until you choose.", at: A, spot: q('[data-lx="check"]'),
        hint: "Type what the app shows and tap Compare. If it differs, Fix the difference shows the choices, or Decide later.", done: more("checks"), next: "Next", lost: () => location.hash !== A, backTo: 0 },
      { title: "Review transactions", text: "Everything left to answer waits here: Open, Later and Resolved, for each of you. Quick review goes one at a time and remembers where you paused.", at: A, tap: "Tap here", spot: q('#ledgerAccounts a[href="#ledger/inbox"]'), done: onPage("#ledger/inbox"), next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
      { title: "Balanced isn't complete", text: "An adjustment makes a balance match, but until it's matched to purchases the spending it hides isn't in Spending. That's why it stays here.", at: "#ledger/inbox", spot: q("#ledgerInbox .seg"), next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
    ];
    case "together": return [
      { title: "Your routine", text: "After buying, end of day, weekly, statement day and payday: a few minutes each, together.", at: GUIDE, spot: q("#ledgerGuide .lgd-routine"), next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
      { title: "Monthly review", text: "On payday, review the month, carry forward and complete it. You can reopen it; nothing is added twice.", at: GUIDE, tap: "Tap here", spot: q('#ledgerGuide a[href="#ledger/monthreview"]'), done: onPage("#ledger/monthreview"), next: "Next", lost: () => !location.hash.startsWith("#ledger"), backTo: 0 },
    ];
    default: return [];
  }
}
