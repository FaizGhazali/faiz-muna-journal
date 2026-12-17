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
import "./core/icons.js"; // adds the icon sprite every page uses
import { collection, doc, setDoc, getDoc, onSnapshot, useMemory } from "./core/fs.js";
import { initAccount, signIn, personOf, mustChoosePassword, choosePassword } from "./shell/account.js";
import { signInError } from "./logic/account.js";
import { openMemory } from "./core/memdb.js";
import { sampleData } from "./shell/sample.js";
import { DEMO, initDemo, exitDemo } from "./shell/demo.js";
import { initWeight, renderPeople, renderFeed, renderFoot } from "./features/weight/weightui.js";
import { initEntryForm, setPeople, openEntryFor } from "./features/weight/entryform.js";
import { initSetup, buildSetup } from "./shell/setup.js";
import { visitors } from "./shell/visitors.js";
import { initTheme } from "./shell/theme.js";
import { initTopBar } from "./shell/topbar.js";
import { initInstall } from "./shell/install.js";
import { initActivities, startActivities, stopActivities, refresh as refreshActivities, refreshMove, currentPerson, habitFacts, datedTasks, focusActivity, identityLog } from "./features/activities/activities.js";
import { initCalendar, startCalendar, stopCalendar, refreshCalendar, calendarNext } from "./features/calendar/calendarui.js";
import { initCrochet, refreshCrochet, crochetResume, restCrochet } from "./features/crochet/crochetui.js";
import { initTraining, startTraining, stopTraining, refreshTraining, workoutList, workoutsState, trainToday, trainWeek, trainRange, quickLog, quickImport } from "./features/training/trainui.js";
import { initGrow, refreshGrow } from "./features/grow/growui.js";
import { initBaselineData, startBaselineData, stopBaselineData, baselineChanged } from "./features/grow/baselinedata.js";
import { initBaselineUI, openHealthCheckin } from "./features/grow/baselineui.js";
import { initCheckin, closeCheckin } from "./features/grow/checkin.js";
import { initReturn, handOff, backAction } from "./core/returnto.js";
import { placeName, areaOf } from "./logic/places.js";
import { journalView } from "./core/journal.js";
import { withWorkouts } from "./logic/training.js";
import { initPeek, showPeek } from "./features/crochet/peek.js";
import { initBackup } from "./shell/backup.js";
import { initFitDetail, refreshFitDetail } from "./features/weight/fitdetail.js";
import { initMood, refreshMood } from "./features/mood/moodui.js";
import { initMeals, startMeals, stopMeals, refreshMeals, refreshCalories, refreshMealCost, initWheel, mealData, healthSource, putBurn, openMealsFor } from "./features/meals/mealsui.js";
import { addGuideGroceries, groceryState, initStocky, startStocky, stopStocky, refreshStocky, stockOf, listFood, priceItems, costOf, stockyShops, stockyAtShop, stockySince, renameStockyShop, openStockyAddFromLedger, stockyData, openStockyPrices, openPriceBookAt } from "./features/stocky/stockyui.js";
import { initCollapse } from "./core/collapse.js";
import { initZoom } from "./core/zoom.js";
import { initMotion } from "./core/motion.js";
import { initGuides } from "./shell/tour.js";
import { initWidget } from "./shell/widget.js";
import { initSettings } from "./shell/settings.js";
import { passHtml, onPassClick } from "./features/ledger/setelpass.js";
import { initDiary, startDiary, stopDiary, refreshDiary, diaryList, seedDiaryDate } from "./features/diary/diaryui.js";
import { initLedger, startLedger, stopLedger, refreshLedger, refreshLedgerParts, billsDue, billsRange, payBill, undoPayBill, ledgerShops, ledgerData, allSpending, loadSpending, editShop } from "./features/ledger/ledgerui.js";
import { initShops, openStore, refreshShops } from "./features/shops/shopsui.js";
import { setSelf, selfId } from "./core/owner.js";
import { uploadsReady } from "./shell/onedrive.js";
import { initPrefs, startPrefs, stopPrefs } from "./shell/prefs.js";
import { initHolidays, stopHolidays } from "./shell/holidays.js";
import { initBrainDump } from "./shell/braindump.js";
import { $, today } from "./core/util.js";
import { toast } from "./core/toast.js";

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

// The two people (config/people) and every entry (entries/{person}_{date}), kept live while signed in.
let PEOPLE = [], entries = [], entriesReady = false, unsubs = [];
const people = () => PEOPLE, allEntries = () => entries;
// What the read-only pages see (fitness score, weekly minutes, mood, calories): entries with the day's Running plan
// workouts folded in (withWorkouts in logic/training.js). Forms and the feed keep the real entries.
const withTraining = () => withWorkouts(entries, workoutList());
const nameOf = (pid) => PEOPLE.find((p) => p.id === pid)?.name || "";
const entriesCol = collection(db, "entries");

// Every save goes through here. Offline, Firestore keeps a write and sends it later, so its promise waits:
// don't hold the form for that. `ok` (optional) is the "it worked" toast. A failed write shows the error
// toast and rejects, so the caller stops (keeps the form as typed) instead of carrying on as if saved.
const FAILED = "That didn't save. Check your connection and try again.";
// Refused by the rules (not a connection problem): usually a change that isn't yours to make, or an app that needs reloading.
const REFUSED = "That wasn't allowed, so it didn't save. Reload the app and try again.";
const failText = (e) => (e?.code === "permission-denied" ? REFUSED : FAILED);
async function commit(write, ok) {
  let done;
  try { done = Promise.resolve(write()); } catch (e) { done = Promise.reject(e); } // a bad field throws at once
  done.catch((e) => { console.error("Save failed", e); toast(failText(e), { kind: "error" }); });
  await Promise.race([done, new Promise((res) => setTimeout(res, 2500))]);
  if (ok) { const back = backAction(); toast(navigator.onLine ? ok : `${ok} It'll sync when you're back online.`, back ? { action: back } : undefined); } // a page that sent them here offers the way back, never jumps
}
function render() { renderPeople(); renderFeed(); refreshFitDetail(); refreshMood(); refreshCalories(); refreshLedgerParts(); refreshGrow(); refreshCalendar(); baselineChanged(); }

// ---------- wire the modules ----------
const exercisedToday = (pid) => withTraining().some((e) => e.person === pid && e.date === today() && (e.minutes > 0 || e.run));
initWeight({ people, entries: allEntries, exercise: withTraining });
const readerToken = DEMO ? null : async () => (auth?.currentUser ? auth.currentUser.getIdToken() : null); // the Gemini reader (core/reader.js); the demo reads on the phone
initEntryForm({ entriesCol, people, entries: allEntries, commit, token: readerToken, });
initSetup({ db, entriesCol });
// Grow's next move also offers today's planned run and a crochet design in progress (the signed-in person's own only).
initActivities({ db, people, commit, exercisedToday, entries: withTraining, diary: () => diaryList(), onChange: () => { refreshMood(); refreshGrow(); refreshCalendar(); baselineChanged(); }, bills: { due: billsDue, pay: payBill, undo: undoPayBill }, plans: { run: trainToday, craft: crochetResume, rest: restCrochet } });
initBrainDump({ db, commit }); // ✎ above the wheel: a bug or idea straight into your Ideas, from any page
initTraining({ db, commit, people, entries: allEntries, token: readerToken, onChange: () => { render(); refreshMove(); } }); // render() also redraws the Calendar // Running plan, a section of Activities (#train)
initCrochet({ peek: DEMO, signIn: (id) => exitDemo(`#crochet/${id}`), onChange: () => refreshMove() }); // a section of Activities (#crochet); the demo only gets a sneak peek
initPeek(); // the same sneak peek on the landing page
// Grow (the journal that was Weight): Today's intro, Quick log, the focus line and Health's summary cards.
initGrow({ people, entries: allEntries, exercise: withTraining, me: currentPerson, train: { week: trainWeek, log: quickLog, import: quickImport }, calendar: calendarNext, checkin: (opener) => openHealthCheckin(opener) });
// Baseline (Grow → Health → Baseline): reads what the journals keep live, owns one bounded listener (healthDays) and one
// check-in sheet. Weight, food and workouts open in their own forms on the same person and day, then come back.
initBaselineData({ db, commit, sources: { people, entries: allEntries, entriesReady: () => entriesReady, workouts: workoutList, workoutsState, meals: healthSource, putBurn } });
initCheckin({ people, handoffs: { weight: openEntryFor, meals: openMealsFor, workout: (date, back) => { handOff(back); quickLog(date); } } });
initBaselineUI({ people, me: currentPerson });
initBackup({ db });
initMeals({ db, people, me: currentPerson, entries: withTraining, commit, healthChanged: () => baselineChanged(), stock: { addGroceries: addGuideGroceries, groceryState, of: stockOf, list: listFood, items: priceItems, cost: costOf, changed: () => refreshStocky() } });
// Shared journals stamp who did it (a buy, a bill ticked, new spending): the one signed in, not who "For" shows.
const doer = () => selfId() ?? currentPerson();
initStocky({ db, people, me: doer, commit, mealData, pricesChanged: () => { refreshMealCost(); refreshShops(); }, ledgerShops, demo: DEMO, token: async () => (auth?.currentUser ? auth.currentUser.getIdToken() : null) });
initHolidays({ db }); // public holiday files and each person's region, for the Calendar and Dearly (shell/holidays.js)
initPrefs({ db, commit, demo: DEMO }); // card layouts that follow each person (before the Ledger board uses it)
initLedger({ db, people, me: doer, commit, token: DEMO ? null : () => auth?.currentUser?.getIdToken(), billsChanged: () => { refreshActivities(); refreshCalendar(); }, stocky: { shops: stockyShops, at: stockyAtShop, since: stockySince, rename: renameStockyShop, addFromLedger: openStockyAddFromLedger }, shopsChanged: () => refreshStocky(), openStore, changed: refreshShops });
// Shops: one pop-up for a shop, the same from Stocky, Ledger and the wheel's ⋯ menu (features/shops/shopsui.js).
initShops({ people, stocky: stockyData, ledger: ledgerData, spending: allSpending, loadSpending, editShop, openPrices: openStockyPrices, priceBook: openPriceBookAt });
initWheel();
initCollapse();
initZoom();
initMotion();
initReturn({ name: placeName, area: areaOf, home: () => "#" + journalView() }); // "← Back to Baseline": the way back after a hand-off, offered, never forced
initGuides();
initDiary({ db, people, me: currentPerson, commit, onChange: () => { refreshMood(); refreshCalendar(); }, demo: DEMO, token: async () => (auth?.currentUser ? auth.currentUser.getIdToken() : null) });
initMood({ db, people, entries: withTraining, diary: diaryList, me: currentPerson, habitFacts, commit });
// Calendar (#calendar): a shared view beside Dashboard. It writes only its own plans; every other journal's dates come
// through these narrow getters and open in that journal (Ledger's Paid / Undo are Ledger's own).
initCalendar({
  db, commit, changed: refreshGrow, nameOf,
  bills: billsRange, payBill, undoPayBill, runs: trainRange, tasks: datedTasks, focusTask: focusActivity,
  diary: diaryList, seedDiary: seedDiaryDate, identity: identityLog,
  forSelf: () => { const r = $(`me-${selfId()}`); if (r && !r.checked) r.click(); }, // Dearly writes for whoever "For" shows: make it you
});
initFitDetail({
  people, entries: withTraining,
  saveBorn: (pid, born) => commit(() => setDoc(doc(db, "config", "people"), { people: PEOPLE.map((p) => (p.id === pid ? { ...p, born } : p)), updated: Date.now() }, { merge: true })),
});

// ---------- signed in: keep people and entries live ----------
function startApp() {
  let timer = setTimeout(() => { if (!$("loading").hidden) $("loading").innerHTML = `<p class="note">Still connecting. Check your internet connection.</p>`; }, 10000);
  const denied = async () => { clearTimeout(timer); stop(); await signOut(auth); $("loginMsg").textContent = "This account can't open the journal."; };
  unsubs.push(onSnapshot(doc(db, "config", "people"), (snap) => {
    clearTimeout(timer);
    if (!snap.exists()) {
      if (snap.metadata.fromCache) return;
      buildSetup(); show("setup"); return;
    }
    PEOPLE = snap.data().people;
    if (DEMO) setSelf(PEOPLE[0]?.id, nameOf); // the demo plays the first person, so the other one shows view-only
    startPrefs(selfId()); // the signed-in person's own settings (shell/prefs.js)
    uploadsReady(); // run pictures that waited for OneDrive go up now (shell/onedrive.js)
    $("heading").textContent = `${PEOPLE.map((p) => p.name).join(" & ")}'s Journal`;
    document.title = DEMO ? "Demo – Our Journal" : $("heading").textContent;
    setPeople(PEOPLE);
    renderFoot();
    show("app");
    render();
    refreshActivities();
    refreshCrochet();
    refreshTraining();
    refreshMeals();
    refreshDiary();
    refreshStocky();
    refreshLedger();
    refreshCalendar();
  }, denied));
  unsubs.push(onSnapshot(entriesCol, (snap) => {
    entries = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date || ""));
    entriesReady = true;
    if (PEOPLE.length) { entries = entries.filter((e) => PEOPLE.some((p) => p.id === e.person)); render(); refreshMove(); }
  }, denied));
  startActivities();
  startTraining();
  startMeals();
  startDiary();
  startStocky();
  startLedger();
  startCalendar();
  startBaselineData();
}
function stop() { unsubs.forEach((u) => u()); unsubs = []; entries = []; entriesReady = false; closeCheckin(); stopBaselineData(); stopPrefs(); stopHolidays(); stopActivities(); stopTraining(); stopMeals(); stopDiary(); stopStocky(); stopLedger(); stopCalendar(); }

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
  try { await terminate(db); await clearIndexedDbPersistence(db); } catch (_) {}
  location.reload();
});

initTheme();
initTopBar();
initPassFields();
initInstall();
initWidget();
initSettings({ name: () => nameOf(selfId()), setel: { html: passHtml, click: onPassClick } }); // the Settings pop-up (shell/settings.js)
if ("serviceWorker" in navigator && !LOCAL) navigator.serviceWorker.register("/sw.js");
