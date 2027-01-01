// Our Journal's entry module: starts Firebase (or the demo's in-memory database), signs the family in, keeps
// the people and entries live, and wires the other modules together. The screens live in their own files:
// weightui.js (person cards, feed), entryform.js (the entry form), setup.js (first run), the journals
// (mealsui, diaryui, stockyui, activities, moodui, fitdetail), plus visitors.js, theme.js, install.js, demo.js.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, connectAuthEmulator, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, terminate, clearIndexedDbPersistence,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { initPassFields } from "./core/passfield.js";
import { initPrivacy } from "./core/privacy.js";
import { PLACES, cleanShown, isShown } from "./logic/amounts.js";
import { initAmounts } from "./shell/amounts.js";
import "./core/icons.js"; // adds the icon sprite every page uses
import { collection, doc, getDoc, onSnapshot, useMemory } from "./core/fs.js";
import { initAccount, signIn, personOf, mustChoosePassword, choosePassword } from "./shell/account.js";
import { signInError } from "./logic/account.js";
import { settle, failText, WAIT_MS } from "./core/outcome.js";
import { openMemory } from "./core/memdb.js";
import { sampleData } from "./shell/sample.js";
import { DEMO, initDemo, exitDemo } from "./shell/demo.js";
import { initWeight, renderPeople, renderFeed, renderFoot } from "./features/weight/weightui.js";
import { initEntryForm, setPeople, openEntryFor } from "./features/weight/entryform.js";
import { initSetup, buildSetup, resetSetup, setupBusy, STARTS } from "./shell/setup.js";
import { resolvePeople, selfState, initialDestination } from "./logic/onboarding.js";
import { visitors } from "./shell/visitors.js";
import { initTheme } from "./shell/theme.js";
import { initTopBar } from "./shell/topbar.js";
import { initNav } from "./shell/nav.js";
import { initInstall } from "./shell/install.js";
import { initActivities, startActivities, stopActivities, resetPerson, resumePage, refresh as refreshActivities, refreshMove, currentPerson, habitFacts, datedTasks, focusActivity, identityLog, todayActivities } from "./features/activities/activities.js";
import { initToday, refreshToday, stopToday, openMyToday } from "./features/today/todayui.js";
import { initCalendar, startCalendar, stopCalendar, refreshCalendar, calendarNext, todayEvents, retryCalendar, openPlan } from "./features/calendar/calendarui.js";
import { initInsights, refreshInsights, stopInsights, contextCard, wireContext } from "./features/insights/insightsui.js";
import { withEntryRuns } from "./logic/training.js";
import { initCrochet, refreshCrochet, crochetResume, restCrochet } from "./features/crochet/crochetui.js";
import { initMastery, refreshMastery, stopMastery } from "./features/mastery/masteryui.js";
import { initTraining, startTraining, stopTraining, refreshTraining, workoutList, workoutsState, trainToday, trainWeek, trainRange, quickLog, quickImport, logSession } from "./features/training/trainui.js";
import { initGrow, refreshGrow } from "./features/grow/growui.js";
import { initRecap, refreshRecap, stopRecap } from "./features/recap/recapui.js";
import { initMatch, resetMatch } from "./features/grow/matchui.js";
import { watchBedroom } from "./features/grow/bedroom.js";
import { initBaselineData, startBaselineData, stopBaselineData, baselineChanged, onBaselineChange, readDay, availability, healthDays, healthDoc, healthMap, pendingDates, healthLoadedFrom } from "./features/grow/baselinedata.js";
import { initBaselineUI, openHealthCheckin, refreshBaseline } from "./features/grow/baselineui.js";
import { initCheckin, closeCheckin, openCheckin } from "./features/grow/checkin.js";
import { initReturn, handOff, backAction } from "./core/returnto.js";
import { initQuickAdd, resetQuickAdd } from "./shell/daily.js";
import { initDayReview, refreshDayReview, resetDayReview, paintButtons as paintReview } from "./shell/dayreview.js";
import { onEditChange, editHtml, editClick, editInput, editKey, editingId, canEditMeal } from "./features/meals/mealedit.js";
import { placeName, areaOf } from "./logic/places.js";
import { journalView } from "./core/journal.js";
import { openingFor, cleanToday } from "./logic/today.js";
import { withWorkouts } from "./logic/training.js";
import { initPeek, showPeek } from "./features/crochet/peek.js";
import { initBackup } from "./shell/backup.js";
import { initFitDetail, refreshFitDetail } from "./features/weight/fitdetail.js";
import { initMood, refreshMood } from "./features/mood/moodui.js";
import { initMeals, startMeals, stopMeals, refreshMeals, refreshCalories, refreshMealCost, initWheel, openWheel, mealData, healthSource, putBurn, openMealsFor, mealsToday } from "./features/meals/mealsui.js";
import { addGuideGroceries, groceryState, initStocky, startStocky, stopStocky, refreshStocky, stockOf, listFood, priceItems, costOf, stockyShops, stockyAtShop, stockySince, renameStockyShop, openStockyAddFromLedger, stockyData, openStockyPrices, openPriceBookAt, listCount, focusListAdd, readScanned } from "./features/stocky/stockyui.js";
import { initCollapse } from "./core/collapse.js";
import { initZoom } from "./core/zoom.js";
import { initMotion } from "./core/motion.js";
import { initGuides } from "./shell/tour.js";
import { initDiscovery, resetDiscovery } from "./shell/discovery.js";
import { initWidget } from "./shell/widget.js";
import { initSettings } from "./shell/settings.js";
import { passHtml, onPassClick } from "./features/ledger/setelpass.js";
import { salaryBankHtml, onSalaryBankPick } from "./features/ledger/salarybank.js";
import { initDiary, startDiary, stopDiary, refreshDiary, diaryList, diaryState, seedDiaryDate, journalDay } from "./features/diary/diaryui.js";
import { initLedger, startLedger, stopLedger, refreshLedger, billsDue, billsRange, payBill, undoPayBill, ledgerShops, ledgerData, allSpending, loadSpending, editShop, editCollections, receiptLedger, todayBills, billFacts, reviewBill, spendLeft, openSpending, txnsState, paydayFacts, scanToTax, scanCases } from "./features/ledger/ledgerui.js";
import { initScanIn, checkScans, resetScanIn } from "./shell/scanin.js";
import { initDocuments, startDocuments, resetDocuments, keepDocuments, openDocuments, documentsOn, documentsWaiting } from "./features/documents/documentsui.js";
import { personFolders } from "./logic/lhdn/folders.js";
import { paperSaved } from "./features/ledger/evidence/papers.js";
import { initShops, openShops, openStore, refreshShops } from "./features/shops/shopsui.js";
import { setSelf, selfId } from "./core/owner.js";
import { uploadsReady, resumeUploads } from "./shell/onedrive.js";
import { initDrive, finishDrive, onDrive } from "./shell/drive.js";
import { initPrefs, startPrefs, stopPrefs, profileDocs, selfPrefs, onPrefs, saveProfile, todayPrefs, saveToday, insightsPrefs, saveInsights, retentionPrefs, saveRetention, memoryDoc } from "./shell/prefs.js";
import { visibleMemories, memoryState } from "./logic/retention.js";
import { initHolidays, stopHolidays } from "./shell/holidays.js";
import { initBrainDump } from "./shell/braindump.js";
import { $, today } from "./core/util.js";
import { toast } from "./core/toast.js";

// The address the app was opened with, before anything restores a page (decision 02): only this counts as a link someone
// opened. Used once, by the first sign-in of this page load.
let launchHash = location.hash;
// Hide amounts (core/privacy.js) starts before anything is drawn, so a hidden amount never flashes by. Household money is
// covered wherever it shows; Stocky's grocery prices and what's written in Dearly are not.
initPrivacy({
  areas: "#ledger, #lcSheet, #lsSheet, #lgSheet, #lxSheet, #ldSheet, #shopSheet, #setBody, #today, #calendar, #calSheet, #next, #activities, #dyWeek, #drSheet, #scanSheet",
  floating: ".toasts, .cdel", when: () => $("stocky").hidden,
  places: PLACES, clean: cleanShown, allowed: isShown, // the kinds someone keeps visible (shell/amounts.js)
});
initAmounts();
const LOCAL = location.hostname === "localhost" || location.hostname === "127.0.0.1";
const show = (id) => ["loading", "login", "newpass", "setup", "app"].forEach((v) => { $(v).hidden = v !== id; });

// reCAPTCHA Enterprise site key for Firebase App Check (public, safe to commit). Empty = App Check off.
// With it set and enforcement on in the Firebase console, only this site can reach Firestore and sign-in; scripts and bots can't.
const APP_CHECK_KEY = "";

// The demo runs on made-up data in this tab only (demo.js). It never loads Firebase sign-in or the real
// database, so it can't touch the family's journal or its usage limits.
let auth = null, db;
if (DEMO) {
  useMemory();
  db = openMemory(sampleData);
} else {
  const config = LOCAL
    ? { apiKey: "demo-key", projectId: "demo-journal", appId: "demo" }
    : await fetch("/__/firebase/init.json").then((r) => r.json());
  const app = initializeApp(config);
  if (APP_CHECK_KEY && !LOCAL) {
    const { initializeAppCheck, ReCaptchaEnterpriseProvider } = await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-check.js");
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(APP_CHECK_KEY), isTokenAutoRefreshEnabled: true });
  }
  auth = getAuth(app);
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (LOCAL) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8085);
  }
}

// The people (config/people rows with each person's own prefs profile over them, logic/onboarding.js) and every entry
// (entries/{person}_{date}), kept live while signed in. rawEntries keeps everyone's, so someone who joins later (their
// name arrives after their entries) still has their history; entries = rawEntries for the people in the roster.
let PEOPLE = [], entries = [], rawEntries = [], entriesReady = false, unsubs = [];
let legacy, opened = false, landing = null, askedHash = ""; // legacy: undefined = not heard, null = no config/people, else its rows
const people = () => PEOPLE, allEntries = () => entries;
// What the read-only pages see (fitness score, weekly minutes, mood, calories): entries with the day's Running plan
// workouts folded in (withWorkouts in logic/training.js). Forms and the feed keep the real entries.
const withTraining = () => withWorkouts(entries, workoutList());
const nameOf = (pid) => PEOPLE.find((p) => p.id === pid)?.name || "";
const entriesCol = collection(db, "entries");

// Every save goes through here. Offline, Firestore keeps a write and sends it later, so its promise waits:
// don't hold the form for that. `ok` (optional) is the "it worked" toast. A failed write shows the error
// toast and rejects, so the caller stops (keeps the form as typed) instead of carrying on as if saved.
// With `waiting` (Ledger's money), `ok` is only said once the database has really taken it: a slow write says `waiting`
// first, and `ok` or the error when the answer comes.
async function commit(write, ok, { waiting = "" } = {}) {
  const say = (text, kind) => { const back = backAction(); toast(text, { ...(kind ? { kind } : {}), ...(back ? { action: back } : {}) }); }; // a page that sent them here offers the way back, never jumps
  if (waiting) {
    const { first, final } = settle(write);
    final.then((r) => { if (r.state === "failed") { console.error("Save failed", r.error); toast(failText(r.error), { kind: "error" }); } });
    const r = await first;
    if (r.state === "failed") throw r.error;
    if (r.state === "saved") { if (ok) say(ok); return; }
    say(waiting, "info");
    final.then((x) => { if (x.state === "saved" && ok) say(ok); });
    return;
  }
  let done;
  try { done = Promise.resolve(write()); } catch (e) { done = Promise.reject(e); } // a bad field throws at once
  done.catch((e) => { console.error("Save failed", e); toast(failText(e), { kind: "error" }); });
  await Promise.race([done, new Promise((res) => setTimeout(res, WAIT_MS))]);
  if (ok) say(navigator.onLine ? ok : `${ok} It'll sync when you're back online.`);
}
function render() { renderPeople(); renderFeed(); refreshFitDetail(); refreshMood(); refreshCalories(); refreshGrow(); refreshCalendar(); baselineChanged(); refreshToday(); refreshInsights(); }

// ---------- wire the modules ----------
const exercisedToday = (pid) => withTraining().some((e) => e.person === pid && e.date === today() && (e.minutes > 0 || e.run));
initWeight({ people, entries: allEntries, exercise: withTraining });
const readerToken = DEMO ? null : async () => (auth?.currentUser ? auth.currentUser.getIdToken() : null); // the Gemini reader (core/reader.js); the demo reads on the phone
// The family OneDrive server (shell/drive.js): Dearly's photos for both of you; back from Microsoft it says how it went.
const driveBack = finishDrive();
const DRIVE_SAY = { connected: "The family OneDrive is connected. Photos waiting on this phone go up now.", cancelled: "OneDrive wasn't connected: the sign-in was cancelled.", failed: "OneDrive couldn't be connected. Try again in Settings." };
initDrive({ token: async () => (auth?.currentUser ? auth.currentUser.getIdToken() : null) });
onDrive((s) => { if (s.connected) resumeUploads(); });
initEntryForm({ entriesCol, people, entries: allEntries, commit, token: readerToken, });
// First run for one person: their name and one optional place to start, saved to their own prefs only (shell/setup.js).
initSetup({ save: (fields, opts) => saveProfile(fields, opts), done: (out) => { landing = out; resolveRoster(); } });
// Grow's next move also offers today's planned run and a crochet design in progress (the signed-in person's own only).
// Retention (decision 06): diary entries their writer hid from lookbacks (prefs/{person}.retention.hiddenIds) never come
// back in Mood, the Calendar, Insights, habit insights, On this day or chapters; a writer whose settings aren't known yet
// is held back. The raw list stays for deliberate reading (Dearly's memories and reading view) and the backup.
function lookbackDiary() { return visibleMemories(diaryList(), (p) => memoryState(memoryDoc(p)), today()); }
initActivities({ db, people, commit, exercisedToday, entries: withTraining, diary: lookbackDiary, retention: { prefs: retentionPrefs, save: saveRetention }, onChange: () => { refreshMood(); refreshGrow(); refreshCalendar(); baselineChanged(); refreshToday(); }, bills: { due: billsDue, pay: payBill, undo: undoPayBill }, plans: { run: trainToday, craft: crochetResume, rest: restCrochet } });
initBrainDump({ db, commit }); // ✎ above the wheel: a bug or idea straight into your Ideas, from any page
initTraining({ db, commit, people, entries: allEntries, token: readerToken, onChange: () => { render(); refreshMove(); } }); // render() also redraws the Calendar // Running plan, a section of Activities (#train)
initCrochet({ peek: DEMO, signIn: (id) => exitDemo(`#crochet/${id}`), onChange: () => refreshMove() }); // a section of Activities (#crochet); the demo only gets a sneak peek
initMastery({ db, commit, me: selfId, nameOf }); // Grow → Pursuits → Mastery (#mastery): story worlds to work through, the signed-in person's own progress
initPeek(); // the same sneak peek on the landing page
// Grow (the journal that was Weight): Today's intro, Quick log, the focus line and Health's summary cards.
// Fitness Match (Health card + My journey): each person's own runs, watch workouts and journal entry runs joined once by
// withEntryRuns on the raw entries (never the folded dashboard list); only once both have loaded.
initMatch({ people, source: (pid) => ({ state: !entriesReady ? "loading" : workoutsState(), rows: withEntryRuns(workoutList(), entries, pid) }) });
initGrow({ people, healthSource, mealData, token: readerToken, workoutList, workoutsState, entries: allEntries, exercise: withTraining, me: currentPerson, saveHeight: (cm) => saveProfile({ profile: { cm } }), train: { week: trainWeek, log: quickLog, import: quickImport }, calendar: calendarNext, checkin: (opener) => openHealthCheckin(opener) });
// Baseline (Grow → Health → Baseline): reads what the journals keep live, owns one bounded listener (healthDays) and one
// check-in sheet. Weight, food and workouts open in their own forms on the same person and day, then come back.
initBaselineData({ db, commit, sources: { people, entries: allEntries, entriesReady: () => entriesReady, workouts: workoutList, workoutsState, meals: healthSource, putBurn } });
initCheckin({ people, handoffs: { weight: openEntryFor, meals: openMealsFor, workout: (date, back) => { handOff(back); quickLog(date); } } });
initBaselineUI({ people, me: currentPerson, insight: () => contextCard("grow"), wireInsight: wireContext });
initRecap({ db, commit, demo: DEMO }); // Grow → Health → Fitness recap (#recap): the signed-in person's own, private even from the other person
initBackup({ db });
initMeals({ db, people, me: currentPerson, entries: withTraining, commit, healthChanged: () => { baselineChanged(); refreshToday(); refreshInsights(); }, stock: { addGroceries: addGuideGroceries, groceryState, of: stockOf, list: listFood, items: priceItems, cost: costOf, changed: () => { refreshStocky(); refreshToday(); } } });
// Shared journals stamp who did it (a buy, a bill ticked, new spending): the one signed in, not who "For" shows.
const doer = () => selfId() ?? currentPerson();
initStocky({ db, people, me: doer, commit, mealData, pricesChanged: () => { refreshMealCost(); refreshShops(); }, listChanged: () => refreshToday(), ledgerShops, ledger: receiptLedger, demo: DEMO, token: async () => (auth?.currentUser ? auth.currentUser.getIdToken() : null) });
initHolidays({ db }); // public holiday files and each person's region, for the Calendar and Dearly (shell/holidays.js)
initPrefs({ db, commit, demo: DEMO }); // each person's own settings
initLedger({ db, people, me: doer, commit, token: DEMO ? null : () => auth?.currentUser?.getIdToken(), billsChanged: () => { refreshActivities(); refreshCalendar(); refreshToday(); refreshInsights(); }, readsChanged: () => { refreshToday(); refreshDayReview(); refreshInsights(); }, stocky: { shops: stockyShops, at: stockyAtShop, since: stockySince, rename: renameStockyShop, addFromLedger: openStockyAddFromLedger }, shopsChanged: () => refreshStocky(), openStore, changed: () => { refreshShops(); refreshStocky(); refreshInsights(); } });
// Scans from Next Move or any app's Share (#scan): the sheet asks where each goes; nothing is imported across journals.
initScanIn({ canTax: () => !!selfId(), cases: scanCases, toTax: scanToTax, canStocky: () => !!selfId(), toStocky: readScanned,
  docs: { on: documentsOn, keep: keepDocuments, open: openDocuments } });
// Documents: any file kept in the person's own OneDrive now and sorted later, into a folder, Income Tax or Stocky.
initDocuments({ person: () => personFolders(PEOPLE)[selfId()] ?? "", changed: () => refreshToday(), tax: { cases: scanCases, send: scanToTax, saved: paperSaved }, stocky: { read: readScanned } });
addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && opened) checkScans(); });
// Shops: one pop-up for a shop, the same from Stocky, Ledger and the wheel's ⋯ menu (features/shops/shopsui.js).
initShops({ people, stocky: stockyData, ledger: ledgerData, spending: allSpending, loadSpending, editShop, editCollections, openPrices: openStockyPrices, priceBook: openPriceBookAt });
initWheel();
initCollapse();
initZoom();
initMotion();
initReturn({ name: placeName, area: areaOf, home: () => "#" + journalView() }); // "← Back to Baseline": the way back after a hand-off, offered, never forced
// Find a feature in your own words: Show me how and the header Search share one catalogue (logic/discovery.js).
const findContext = () => ({ self: selfId(), viewed: currentPerson() });
initGuides({ context: findContext, shops: openShops, documents: openDocuments });
initDiscovery({ context: findContext });
initDiary({ db, people, me: currentPerson, commit, onDay: () => refreshMood(), lookback: lookbackDiary, retention: { prefs: retentionPrefs, save: saveRetention, memoryDoc }, onChange: () => { refreshMood(); refreshCalendar(); refreshInsights(); }, demo: DEMO, token: async () => (auth?.currentUser ? auth.currentUser.getIdToken() : null) });
initMood({ db, people, entries: withTraining, diary: lookbackDiary, me: currentPerson, habitFacts, health: healthDoc, day: journalDay, seed: seedDiaryDate, commit });
// Calendar (#calendar): a shared view beside Dashboard. It writes only its own plans; every other journal's dates come
// through these narrow getters and open in that journal (Ledger's Paid / Undo are Ledger's own).
initCalendar({
  db, commit, changed: () => { refreshGrow(); refreshToday(); }, nameOf,
  bills: billsRange, payBill, undoPayBill, runs: trainRange, tasks: datedTasks, focusTask: focusActivity,
  diary: lookbackDiary, seedDiary: seedDiaryDate, identity: identityLog,
  forSelf: () => { const r = $(`me-${selfId()}`); if (r && !r.checked) r.click(); }, // Dearly writes for whoever "For" shows: make it you
});
// Today (#today, decision 02): one priority and a few cards for the signed-in person, read through these hooks only.
// It never writes to another journal; its only write is the person's own My Today choice (prefs/{person}.today).
const retryToday = () => {
  retryCalendar();
  if (todayBills().state === "failed") { stopLedger(); startLedger(); }
  if (todayActivities(selfId()).state === "failed") { stopActivities(); startActivities(); }
};
initToday({
  self: selfId, name: () => nameOf(selfId()), nameOf, otherName: () => PEOPLE.find((p) => p.id !== selfId())?.name || "",
  bills: todayBills, billFacts, reviewBill, spendLeft, events: todayEvents, activities: todayActivities, runs: trainToday,
  documents: () => (documentsOn() ? { n: documentsWaiting() } : null), listCount, meals: mealsToday, prefs: todayPrefs, save: saveToday, retry: retryToday, review: true,
  insight: () => contextCard("today"), wireInsight: wireContext,
  retention: { prefs: retentionPrefs, diary: lookbackDiary, identity: identityLog, complete: () => todayActivities(selfId()).state === "ready" },
});
// Insights (decision 05): Dearly's Weekly reflection and one contextual card on Grow's Baseline, Ledger and Today, worked
// out from the journals' own records (the signed-in person's own only). Its only writes: your own prefs.insights
// (muted cards, one optional share) and a plan through the Calendar's own editor.
const stateOf = (s) => ({ ready: "ready", cached: "cache", cache: "cache", failed: "failed" }[s] || "pending");
initInsights({
  self: selfId, viewed: currentPerson, nameOf, household: () => PEOPLE.map((p) => p.id),
  sources: () => {
    const me = selfId(), a = availability(), m = healthSource();
    return {
      health: { state: stateOf(a.health), map: me ? healthMap(me) : new Map(), pending: me ? pendingDates(me) : [] },
      workouts: { state: entriesReady ? stateOf(workoutsState()) : "pending", list: me ? withEntryRuns(workoutList(), entries, me) : [] },
      ledger: { state: stateOf(txnsState()), txns: ledgerData().txns },
      meals: { state: m.failed.meals ? "failed" : m.ready.meals ? "ready" : "pending", list: m.meals },
      diary: { state: diaryState(), list: lookbackDiary() },
    };
  },
  loadedFrom: healthLoadedFrom, payday: paydayFacts, prefs: insightsPrefs, docs: profileDocs, save: saveInsights,
  openHealth: (date, btn) => openHealthCheckin(btn, null, date), openMeals: (pid, day, back) => openMealsFor(pid, day, back),
  plan: (o) => openPlan(o), repaint: () => { refreshToday(); refreshBaseline(); },
  retry: (src) => {
    if (src === "health") { stopBaselineData(); startBaselineData(); } else if (src === "workouts") { stopTraining(); startTraining(); }
    else if (src === "ledger") { stopLedger(); startLedger(); } else if (src === "meals") { stopMeals(); startMeals(); } else if (src === "diary") { stopDiary(); startDiary(); }
  },
});
onBaselineChange(refreshInsights);
onPrefs(refreshInsights);
$("me")?.addEventListener("change", () => refreshInsights());
// Daily logging (decision 03): Quick Add from any page and Day Review from Dearly and Today. Both only open the journals'
// own forms (each journal stays the only writer of its records); meals are changed with Meals' own editor (mealedit.js).
const dailyOpen = {
  meal: (pid, day, back, pre) => openMealsFor(pid, day, back, pre),
  weigh: (pid, day, back) => openEntryFor(pid, day, back),
  spend: (o) => openSpending(o), list: () => focusListAdd(),
  check: (o) => openCheckin(o), run: (day) => quickLog(day), session: (id) => logSession(id),
};
initQuickAdd({
  context: findContext, name: nameOf, runs: trainToday, open: dailyOpen,
  data: () => { const m = mealData(); return { meals: m.meals, sets: m.sets, foods: m.foods, entries, txns: ledgerData().txns, health: healthDays(), workouts: workoutList() }; },
});
initDayReview({
  self: selfId, viewed: currentPerson, read: readDay, ready: availability, entries: () => entries, workouts: workoutList, txns: () => ledgerData().txns, txnsState,
  healthDays, runs: trainToday, open: dailyOpen,
  edit: { onEditChange, editHtml, editClick, editInput, editKey, editingId, canEditMeal },
  retry: (src) => { if (src === "spend") { stopLedger(); startLedger(); } else if (src === "workouts") { stopTraining(); startTraining(); } else if (src === "health") { stopBaselineData(); startBaselineData(); } else { stopMeals(); startMeals(); } },
});
onBaselineChange(refreshDayReview);
onPrefs(refreshToday);
// A memory hidden or shown again (or someone's settings arriving) changes every lookback at once.
onPrefs(() => { refreshMood(); refreshCalendar(); refreshDiary(); refreshActivities(); });
initFitDetail({
  people, entries: withTraining,
  // Your own birth date goes in your own profile (prefs), never by rewriting the shared roster with the other person in it.
  saveBorn: (pid, born) => (pid === selfId() ? commit(() => saveProfile({ profile: { born } })) : Promise.resolve()),
});

// ---------- signed in: keep people and entries live ----------
// The roster comes from config/people (older households) and both prefs/{p1|p2} profiles (shell/prefs.js). The journal
// opens once the signed-in person has a name; the name step shows only when the server has confirmed they have none.
onPrefs(() => { if (unsubs.length) resolveRoster(); });
let timer = null;
function waitNote(text) {
  $("loading").innerHTML = `<p class="note">${text}</p><p><button type="button" id="loadRetry">Try again</button></p>`;
  $("loadRetry").addEventListener("click", () => location.reload());
}
function startApp() {
  legacy = undefined; opened = false; landing = null; askedHash = launchHash; launchHash = ""; clearTimeout(openWait); openWait = null;
  $("loading").innerHTML = `<p class="note">Opening your journal…</p>`;
  clearTimeout(timer);
  timer = setTimeout(() => { if (!$("loading").hidden) waitNote("Still connecting. Check your internet connection."); }, 10000);
  const denied = async () => { clearTimeout(timer); stop(); await signOut(auth); $("loginMsg").textContent = "This account can't open the journal."; };
  if (!DEMO) startPrefs(selfId()); // both people's profiles and your own settings (shell/prefs.js)
  // With metadata changes: an absence first read from this phone's cache isn't sent again when the server agrees,
  // so without them a household with no config/people would wait on "Opening…" for ever.
  unsubs.push(onSnapshot(doc(db, "config", "people"), { includeMetadataChanges: true }, (snap) => {
    if (!snap.exists()) {
      if (snap.metadata.fromCache) return; // only the server can say there's none
      legacy = null;
    } else legacy = snap.data().people;
    if (DEMO && Array.isArray(legacy)) { setSelf(legacy[0]?.id, nameOf); startPrefs(selfId()); } // the demo plays the first person
    resolveRoster();
  }, denied));
  unsubs.push(onSnapshot(entriesCol, (snap) => {
    rawEntries = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date || ""));
    entriesReady = true;
    if (PEOPLE.length) { applyEntries(); render(); refreshMove(); }
  }, denied));
  startActivities();
  startTraining();
  startMeals();
  startDiary();
  startStocky();
  startLedger();
  startCalendar();
  startBaselineData();
  watchBedroom(db, () => { refreshToday(); refreshInsights(); });
}
const applyEntries = () => { entries = rawEntries.filter((e) => PEOPLE.some((p) => p.id === e.person)); };

function resolveRoster() {
  if (legacy === undefined || setupBusy()) return; // a name being saved: wait for the database's real answer
  const { people: ps, error } = resolvePeople(legacy, profileDocs());
  if (error) { clearTimeout(timer); if (!opened) { show("loading"); waitNote("The journal's names couldn't be read, so nothing was changed. Try again, or ask for help."); } return; }
  const state = selfState(selfId(), legacy, selfPrefs(), ps);
  if (state === "named" || (opened && ps.length)) { setRoster(ps); if (!opened) openWhenReady(); return; }
  if (state === "unknown") { if (selfPrefs().failed) { clearTimeout(timer); show("loading"); waitNote("Your profile couldn't be loaded. Check your connection and try again."); } return; }
  clearTimeout(timer);
  if ($("setup").hidden) { buildSetup(); show("setup"); }
}
// The roster changed (or arrived): redraw only when it really changed, e.g. the other person added their name.
let rosterKey = "";
function setRoster(ps) {
  const key = JSON.stringify(ps);
  if (key === rosterKey && opened) return;
  rosterKey = key;
  PEOPLE = ps;
  $("heading").textContent = `${PEOPLE.map((p) => p.name).join(" & ")}'s Journal`;
  document.title = DEMO ? "Demo – Our Journal" : $("heading").textContent;
  setPeople(PEOPLE);
  applyEntries();
  if (opened) refreshAll();
}
function refreshAll() {
  renderFoot();
  render();
  refreshActivities();
  refreshCrochet();
  refreshMastery();
  refreshRecap();
  refreshTraining();
  refreshMeals();
  refreshDiary();
  refreshStocky();
  refreshLedger();
  refreshCalendar();
  paintReview();
}
// Their own opening choice (My Today, prefs/{person}.today) is read before the journal shows, so it never jumps after
// loading. The prefs usually come from this phone's copy at once; OPEN_WAIT_MS is the most it waits, then the old flow.
const OPEN_WAIT_MS = 1500;
let openWait = null;
function openWhenReady() {
  if (opened) return;
  if (landing || profileDocs()[selfId()] !== undefined || selfPrefs().failed) { openApp(); return; }
  if (!openWait) openWait = setTimeout(() => { openWait = null; if (!opened && unsubs.length) openApp(); }, OPEN_WAIT_MS);
}
// One page on an ordinary launch (logic/today.js openingFor): a link they opened wins, then onboarding's choice, then
// their My Today opening, else where this phone left off, else the journal picked on the wheel. Never again later.
function applyOpening() {
  const dest = openingFor({ launch: askedHash, named: !!landing, opening: cleanToday(profileDocs()[selfId()]?.today).opening, resume: resumePage() });
  if (dest && dest !== location.hash) location.replace(`${location.pathname}${location.search}${dest}`); // no new history entry
}
function openApp() {
  if (opened) return;
  clearTimeout(timer); clearTimeout(openWait); openWait = null;
  opened = true;
  uploadsReady(); // run pictures that waited for OneDrive go up now (shell/onedrive.js)
  if (driveBack) setTimeout(() => toast(DRIVE_SAY[driveBack] || DRIVE_SAY.failed, driveBack === "connected" ? undefined : { kind: "error" }), 600);
  applyOpening();
  show("app");
  refreshAll();
  startDocuments();
  setTimeout(checkScans, 400); // a scan that just came in (or ones still waiting) after the journal is on screen
  if (!landing) return;
  // Just named: a link they opened wins; else the journal they picked; else the journal picker over the usual dashboard.
  const { name, interest } = landing; landing = null;
  const dest = initialDestination(interest, askedHash), start = STARTS.find((s) => s.id === interest);
  if (dest && dest !== location.hash) location.hash = dest;
  if (!dest) setTimeout(() => openWheel(), 300);
  toast(start ? `Welcome, ${name}. ${start.intro}` : `Welcome, ${name}. Pick a journal to start; the round button brings this back any time.`);
}
function stop() {
  unsubs.forEach((u) => u()); unsubs = []; entries = []; rawEntries = []; entriesReady = false; resetMatch();
  PEOPLE = []; legacy = undefined; opened = false; landing = null; rosterKey = ""; clearTimeout(timer); clearTimeout(openWait); openWait = null;
  resetSetup(); resetPerson(); resetDiscovery(); resetScanIn(); resetDocuments(); stopToday(); stopInsights(); resetQuickAdd(); resetDayReview(); // no draft, roster or "For" choice carries over to whoever signs in next
  watchBedroom(null);
  closeCheckin(); stopBaselineData(); stopPrefs(); stopHolidays(); stopActivities(); stopTraining(); stopMeals(); stopDiary(); stopStocky(); stopLedger(); stopCalendar(); stopMastery(); stopRecap();
}

initDemo();
if (DEMO) {
  show("loading");
  startApp();
} else {
  initAccount({ auth });
  // Each person has their own login (shell/account.js); whoever signed in becomes "For" on this device. The
  // old shared login, or any other, is signed out. The first time, they choose their own password first.
  onAuthStateChanged(auth, async (user) => {
    stop();
    if (!user) { show("login"); showPeek(); visitors(db); return; }
    const pid = personOf(user.email);
    if (!pid) { await signOut(auth); $("loginMsg").textContent = "You each have your own password now. Enter yours."; return; }
    try { localStorage.setItem("journal-me", JSON.stringify(pid)); } catch (_) {}
    setSelf(pid, nameOf); // they change only their own things (core/owner.js)
    show("loading");
    if (await mustChoosePassword(db, pid)) {
      let name = "";
      try { name = (await getDoc(doc(db, "config", "people"))).data()?.people?.find((p) => p.id === pid)?.name || ""; } catch (_) {}
      if (!name) try { name = (await getDoc(doc(db, "prefs", pid))).data()?.profile?.name || ""; } catch (_) {}
      await choosePassword({ auth, db, pid, name, show });
      if (auth.currentUser?.uid !== user.uid) return; // they signed out instead
      show("loading");
    }
    startApp();
  });
}

// ---------- sign in / out ----------
$("loginForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const msg = $("loginMsg");
  msg.textContent = "";
  $("signIn").disabled = true;
  $("signIn").textContent = "Signing in…";
  try {
    await signIn(auth, $("password").value);
    $("password").value = "";
  } catch (e) {
    msg.textContent = signInError(e.code);
    $("password").select();
  } finally { $("signIn").disabled = false; $("signIn").textContent = "Sign in"; }
});
$("signOut").addEventListener("click", async () => {
  // Remove the saved copy of the journal from this device as well.
  stop();
  await signOut(auth);
  history.replaceState(null, "", location.pathname + location.search); // the page they were on isn't a link the next person opened
  try { await terminate(db); await clearIndexedDbPersistence(db); } catch (_) {}
  try { await caches.delete("dearly-photos"); } catch (_) {} // Dearly photos kept on this phone (features/diary/photos.js)
  location.reload();
});

initTheme();
initNav(); // Today, the five journals and the Calendar as named links (shell/nav.js), before the phone bar places them
initTopBar();
initPassFields();
initInstall();
initWidget();
initSettings({ name: () => nameOf(selfId()),
  profile: { get: () => { const p = PEOPLE.find((x) => x.id === selfId()) || {}; return { name: p.name || "", cm: p.cm, age: p.age, sex: p.sex, interest: selfPrefs().doc?.interest ?? null }; },
    other: () => PEOPLE.find((x) => x.id !== selfId())?.name || "", save: (fields) => saveProfile(fields) },
  setel: { html: passHtml, click: onPassClick },
  salary: { html: salaryBankHtml, pick: onSalaryBankPick },
  today: { get: () => todayPrefs().raw, open: openMyToday } }); // the Settings pop-up (shell/settings.js)
if ("serviceWorker" in navigator && !LOCAL) navigator.serviceWorker.register("/sw.js");
