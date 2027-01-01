// Save the whole journal to a file, and load such a file back in.
// Loading adds or replaces items with the same id. It never deletes anything.
import { collection, doc, getDoc, getDocs, writeBatch } from "../core/fs.js";
import { mayWrite, selfId } from "../core/owner.js";
import { restoreEvent } from "../logic/calendar.js";
import { cleanHealthDay, restorePrefs } from "../logic/baseline.js";
import { keepProfile } from "../logic/onboarding.js";
import { keepToday } from "../logic/today.js";
import { withoutShare, keepShare } from "../logic/insights.js";
import { keepRetention } from "../logic/retention.js";
import { $, today } from "../core/util.js";

const APP = "our-journal";
const VERSION = 1;
export const COLS = ["config", "entries", "activities", "habitDays", "moves", "foods", "mealSets", "meals", "burns", "diary", "diaryPhotos", "diaryStyle", "pantry", "buys", "prices", "shopList", "kinds", "receipts", "receiptAliases", "ledgerAccounts", "ledgerAliases", "ledgerCycles", "ledgerTxns", "ledgerPrograms", "ledgerRebates", "ledgerPlan", "ledgerCommitments", "ledgerPaid", "ledgerShops", "ledgerIncome", "ledgerTransfers", "ledgerChecks", "ledgerAdjustments", "ledgerInbox", "ledgerGoals", "ledgerGoalMoves", "ledgerPresets", "ledgerFavourites", "ledgerAllocations", "ledgerMonthReviews", "workouts", "prefs", "calendarEvents", "healthDays", "roomNights", "masteryWorlds"];
// Not backed up on purpose: nextMove (rebuilt by the app), visits (public visitor count) and accounts (who has
// chosen their own password; restoring it could skip that step). taxCases / taxSnapshots are private to each person (the
// rules let nobody else read them), so the household file can't hold them; Income Tax's Export CSV is their copy.
// recaps / recapPhotos (Fitness recap) are private the same way; Save PNG is the copy.
export const COLS_SKIPPED = ["nextMove", "visits", "accounts", "taxCases", "taxSnapshots", "taxEvidence", "taxStore", "recaps", "recapPhotos"];
const LABELS = {
  entries: "journal entries", meals: "meals", foods: "foods", mealSets: "meal sets", burns: "watch burns",
  diary: "diary entries", diaryPhotos: "diary photos", diaryStyle: "diary settings",
  activities: "activities", habitDays: "habit days", moves: "history items",
  pantry: "Stocky items", buys: "buys", prices: "prices", shopList: "shopping list items", kinds: "kinds", receipts: "receipts", receiptAliases: "receipt names",
  ledgerTxns: "spending items", ledgerAccounts: "cards and wallets", ledgerCommitments: "bills", ledgerShops: "shop names", ledgerIncome: "income", calendarEvents: "calendar plans", healthDays: "health check-ins", roomNights: "bedroom readings",
};
const summary = (counts) => Object.keys(LABELS).filter((k) => counts[k]).map((k) => `${counts[k]} ${counts[k] === 1 ? one(LABELS[k]) : LABELS[k]}`);
function one(label) { return label.replace(/ies$/, "y").replace(/s$/, ""); } // "diary entries" → "diary entry"
const BATCH = 400; // Firestore allows 500 writes per batch

const okId = (id) => typeof id === "string" && id.length > 0 && id.length <= 150 && !id.includes("/") && id !== "." && id !== "..";
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

let db, pending = null;

export function initBackup(opts) {
  db = opts.db;
  $("exportBtn").addEventListener("click", exportData);
  $("importBtn").addEventListener("click", () => { $("importFile").value = ""; $("importFile").click(); });
  $("importFile").addEventListener("change", (ev) => { const f = ev.target.files[0]; if (f) readFile(f); });
  $("importYes").addEventListener("click", importData);
  $("importNo").addEventListener("click", () => { pending = null; showConfirm(false); say(""); });
}

function say(text) { $("dataMsg").textContent = text; }
function showConfirm(on) {
  $("importAsk").hidden = !on;
  $("exportBtn").disabled = $("importBtn").disabled = on;
}

async function exportData() {
  const btn = $("exportBtn");
  btn.disabled = true;
  say("Getting your data…");
  try {
    const data = {};
    for (const name of COLS) {
      const snap = await getDocs(collection(db, name));
      data[name] = {};
      snap.forEach((d) => { data[name][d.id] = name === "prefs" ? withoutShare(d.data()) : d.data(); }); // a share is never in a file
    }
    const file = { app: APP, version: VERSION, exported: new Date().toISOString(), data };
    const blob = new Blob([JSON.stringify(file, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `journal-backup-${today()}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    const parts = summary(Object.fromEntries(COLS.map((c) => [c, Object.keys(data[c]).length])));
    say(`Saved a backup with ${parts.join(", ") || "nothing yet"}. Keep the file somewhere safe.`);
  } catch (_) {
    say("Couldn't make the backup. Check your connection and try again.");
  } finally { btn.disabled = false; }
}

async function readFile(file) {
  pending = null;
  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch (_) { say("That file isn't a journal backup."); return; }
  if (!isObj(parsed) || parsed.app !== APP || !isObj(parsed.data)) { say("That file isn't a journal backup."); return; }
  if (parsed.version > VERSION) { say("That backup is from a newer version of the app. Reload the app and try again."); return; }

  const writes = [];
  let theirs = 0, roomIds;
  for (const name of COLS) {
    const docs = parsed.data[name];
    if (!isObj(docs)) continue;
    for (const [id, body] of Object.entries(docs)) {
      if (!okId(id) || !isObj(body)) continue;
      if (name === "config" && (id !== "people" || !Array.isArray(body.people))) continue;
      if (!mayWrite(name, id, body)) { theirs++; continue; } // only its owner can load the other person's (firestore.rules)
      if (name === "calendarEvents") { // check the saved copy first: never replace the other person's plan or change who made it
        let existing = null;
        try { const s = await getDoc(doc(db, name, id)); existing = s.exists() ? s.data() : null; } catch (_) {}
        const ok = restoreEvent(body, existing, selfId());
        if (!ok) { theirs++; continue; }
        writes.push({ name, id, body: ok }); continue;
      }
      if (name === "roomNights") {
        if (body.date !== id || !/^\d{4}-\d{2}-\d{2}$/.test(id) || !body.samples) continue;
        if (!roomIds) {
          try { roomIds = new Set((await getDocs(collection(db, name))).docs.map(d => d.id)); }
          catch (_) { say("Couldn’t check existing bedroom records. Try again online."); return; }
        }
        if (!roomIds.has(id)) writes.push({ name, id, body });
        continue;
      }
      if (name === "healthDays") { // the same checks as firestore.rules: id = person_date, known fields, valid ranges
        const ok = cleanHealthDay(id, body);
        if (!ok) continue;
        writes.push({ name, id, body: ok }); continue;
      }
      if (name === "prefs") { // an older backup never wipes the first-week start, the profile or the start choice this account has
        let existing = null;
        try { const s = await getDoc(doc(db, name, id)); existing = s.exists() ? s.data() : null; } catch (_) {}
        writes.push({ name, id, body: keepRetention(keepShare(keepToday(keepProfile(restorePrefs(body, existing), existing), existing), existing), existing) }); continue; // nor My Today, nor a share (consent stays as it is now), nor fewer hidden memories or reminders switched back on
      }
      writes.push({ name, id, body });
    }
  }
  if (!writes.length) { say(theirs ? "Everything in that backup is the other person's. They can load it themselves." : "That backup is empty."); return; }

  const counts = {};
  writes.forEach((w) => { counts[w.name] = (counts[w.name] || 0) + 1; });
  const parts = summary(counts);
  if (counts.config) parts.push("names and heights");
  const when = typeof parsed.exported === "string" && !isNaN(Date.parse(parsed.exported))
    ? new Date(parsed.exported).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "an unknown date";

  pending = writes;
  $("importText").textContent = `This backup from ${when} has ${parts.join(", ")}. Items with the same date or id will be replaced, except existing bedroom records. Nothing is deleted.${theirs ? ` ${theirs} of the other person's items are left for them to load with the same file.` : ""}`;
  say("");
  showConfirm(true);
}

async function importData() {
  if (!pending) return;
  const writes = pending;
  pending = null;
  $("importYes").disabled = $("importNo").disabled = true;
  say("Loading the backup…");
  try {
    for (let i = 0; i < writes.length; i += BATCH) {
      const batch = writeBatch(db);
      writes.slice(i, i + BATCH).forEach((w) => batch.set(doc(db, w.name, w.id), w.body));
      await batch.commit();
    }
    say(`Done. Loaded ${writes.length} items from the backup.`);
  } catch (_) {
    say("Part of the backup didn't load. Check your connection and load the same file again.");
  } finally {
    $("importYes").disabled = $("importNo").disabled = false;
    showConfirm(false);
  }
}
