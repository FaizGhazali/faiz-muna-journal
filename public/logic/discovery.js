// Find a feature in your own words (decision 04, built 17 Dec 2026 from docs/implementation-handoffs/04-discovery).
// One catalogue for "Show me how" (shell/tour.js) and the header Search (shell/discovery.js): each feature has a
// stable id, what it's for, English and Malay words people might type, where it lives, its guide, and who can use it.
// Pure: no DOM, no Firestore. Walkthrough steps and button handlers stay in the shell; here they are only plain keys
// (`open`: "go" = a hash, "page" = a standalone page, "shops", "documents" or "widget" = a sheet, null = guide only).
// It only ever searches these static words, never anyone's records, and a query is never treated as an address.
import { searchKey, findByName } from "./search.js";
import { FUEL_PAGE } from "./fuel.js";

// Who can use it. signedIn = anyone signed in (shared pages, or pages that are always your own);
// self = a personal action, only while "For" shows you (the other person's page is view only);
// android = signed in on an Android phone, not the demo (the widget).
export const ACCESS = ["signedIn", "self", "android"];

export const JOURNAL_NAMES = { ledger: "Ledger", meals: "Meals", diary: "Dearly", weight: "Grow", stocky: "Stocky", calendar: "Calendar", app: "Anywhere" };

// Order matters only for ties and for the "Show me how" list (walkthroughs come first there).
// The words of the guides that were in tour.js (title, blurb, about, learn, words) are kept as they were.
export const FEATURES = [
  { id: "weigh", icon: "scale", journal: "weight", title: "Log your weight", blurb: "Write today's weight in Grow, under Health.", time: "1 min", tour: true,
    about: "We'll open Grow's Health page together, find the entry card and fill it in. Your weight is saved for real, so have today's number ready. You can stop any time.",
    learn: ["Open Grow with the round button (or Grow at the top)", "Open Health", "Find the entry card", "Pick who, the day and the weight", "Save it"],
    need: "Your own journal, with For on you. Have today's number ready.",
    aliases: ["berat", "berat badan", "timbang", "weight"],
    words: "weigh weigh-in scale kg kilo bmi entry log record today", open: "go", destination: "#health", access: "self" },
  { id: "fuel", icon: "fuel", journal: "ledger", title: "Fuel analytics", time: "30 sec", tour: true,
    blurb: "Ledger, then Spending, then Fuel: routine driving vs trips, your motorcycle and every fill.",
    about: "Fuel sorts each fill-up into routine driving or a possible trip, shows your motorcycle and other vehicles, and lists every fill with its station. We'll go there together: Ledger, then Spending, then Fuel.",
    learn: ["Open Spending in Ledger", "Tap Fuel"],
    need: "Fills come from a Setel statement import (Cards → Import statement → Setel → your card → the ZIP). With none yet, Fuel says how to add them.",
    aliases: ["minyak", "petrol", "bahan api", "isi minyak", "setel", "fuel", "budi95", "minyak kereta", "minyak motor"],
    words: "fuel petrol station trips routine motorcycle car litres fill analytics", open: "go", destination: FUEL_PAGE, access: "signedIn" },
  { id: "meal", icon: "plate", journal: "meals", title: "Log a meal", blurb: "Pick the meal, add foods or a meal set, save.",
    need: "Your own journal, with For on you.",
    aliases: ["makan", "sarapan", "makan tengah hari", "makan malam", "minum petang"],
    words: "food eat calories kcal breakfast lunch dinner snack set plate", open: "go", destination: "#meals", access: "self" },
  { id: "spend", icon: "wallet", journal: "ledger", title: "Add spending", blurb: "Ledger: type the amount and the shop, pick the card or wallet, save.",
    need: "Spending is always saved as yours.",
    aliases: ["belanja", "duit", "perbelanjaan", "bayar", "resit", "spending", "expense"],
    words: "money spend spent pay paid card wallet shop receipt ringgit rm", open: "go", destination: "#ledger", access: "signedIn" },
  { id: "body", icon: "scale", journal: "weight", title: "Add a smart scale report", blurb: "Grow, then Health, then Log entry: Add scale report (the PDF or a screenshot) and check the numbers.",
    about: "Your smart scale's report (Arboleaf today) is read for you: body fat, muscle, water, visceral fat, BMR and each arm and leg. You check the numbers before saving. Health shows the latest with the change since last time, Baseline uses your fat-free mass for your resting burn, and so do Meals' calorie range and the race card in Running.",
    need: "Your own journal, with For on you.",
    aliases: ["komposisi badan", "lemak badan", "otot", "penimbang pintar", "body composition", "arboleaf", "body fat"],
    words: "scale report pdf fat muscle visceral water bmr lean fat-free body composition smart", open: "go", destination: "#health", access: "self" },
  { id: "run", icon: "pulse", journal: "weight", title: "Add a run", blurb: "Grow, then Health, then Quick log or Workout: add your watch's .fit file (or a picture of your COROS run) and check the numbers.",
    need: "Your own journal, with For on you.",
    aliases: ["lari", "larian", "senaman", "jogging"],
    words: "exercise coros watch running picture photo pace heart fitness", open: "go", destination: "#health", access: "self" },
  { id: "mood", icon: "smile", journal: "diary", title: "Rate your day", blurb: "Open Dearly and tap a face under How do you feel?. Mood, beside Journal, looks back over time.",
    need: "Your own journal, with For on you.",
    aliases: ["perasaan", "mood", "emosi"],
    words: "mood face feeling yesterday happy", open: "go", destination: "#diary", access: "self" },
  { id: "diary", icon: "book", journal: "diary", title: "Write in your diary", blurb: "Dearly (at the top, or on the round button), then Write an entry. Write it yourself, or tap Help me write, jot a few words and get a draft to add.",
    need: "You write under your own name, with For on you.",
    aliases: ["diari", "tulis", "catatan"],
    words: "dearly diary journal write entry ai writer notes malay manglish dear", open: "go", destination: "#diary", access: "self" },
  { id: "stocky", icon: "cart", journal: "stocky", title: "Track your groceries", blurb: "Stocky (at the top, or on the round button). Add the things you buy often and tap Bought each time you shop. Stocky tells you what's running low, puts it on the list and shows the cheapest shop.",
    need: "The list and the stock are shared by both of you.",
    aliases: ["barang dapur", "beli", "senarai", "senarai beli", "barang", "groceries"],
    words: "groceries grocery stocky shopping list pantry stock buy bought price shop cheap sale barang dapur running out", open: "go", destination: "#stocky", access: "signedIn" },
  { id: "price", icon: "tag", journal: "stocky", title: "Price book", blurb: "Stocky's prices by shop: what's on sale now and the cheapest shop for each thing.",
    need: "Prices come from what you've bought or seen. Shared by both of you.",
    aliases: ["harga", "murah", "banding harga", "price"],
    words: "price prices compare cheapest sale wishlist shop", open: "go", destination: "#stocky/prices", access: "signedIn" },
  { id: "sets", icon: "bowl", journal: "meals", title: "Foods & sets", blurb: "Meals, then the Foods & sets tab: foods you often eat together, saved as one set, plus your food list.",
    need: "Sets and foods are shared by both of you.",
    aliases: ["set makanan", "set", "resipi"],
    words: "meal sets foods portion recipe cooked bought library", open: "go", destination: "#mealsets", access: "signedIn" },
  { id: "calendar", icon: "calendar", journal: "calendar", title: "Calendar", blurb: "Plans, public holidays, bills and runs on one calendar. Tap a day to see it or add a plan.",
    need: "Shared by both of you. A plan can be for both of you or just you.",
    aliases: ["kalendar", "tarikh", "cuti", "cuti umum", "rancangan"],
    words: "calendar date day plan event holiday month agenda", open: "go", destination: "#calendar", access: "signedIn" },
  { id: "crochet", icon: "yarn", journal: "weight", title: "Follow a crochet pattern", blurb: "Grow, then Pursuits, then Crochet. Pick a design, tick each round as you finish it, and Continue brings you back to your place.",
    need: "Your progress is your own.",
    aliases: ["mengait", "kait", "benang"],
    words: "crochet yarn amigurumi pattern tutorial round stitch design hook doll loreng soldier askar size small medium male female wanita tudung hijab headscarf", open: "go", destination: "#crochet", access: "signedIn" },
  { id: "mastery", icon: "star", journal: "weight", title: "Master a story world", blurb: "Grow, then Pursuits, then Mastery. Work through a universe's films, series, games and lore in a good order: tick each one, rate it, earn XP and climb the ranks. Make your own universe (like Dune) and paste a whole list into a step.",
    need: "Your progress is your own. The other person's rank shows as one line.",
    aliases: ["filem", "tonton", "wayang", "watch order"],
    words: "mastery universe franchise watch order movie film series show game comic lore alien predator avp xenomorph rank xp badge expert make create own paste list dune", open: "go", destination: "#mastery", access: "signedIn" },
  // Added 21 Dec 2026 (the catalogue had no Habits or Baseline). Kept after the older entries so a tie still goes to the
  // feature that answered it before ("health" is still Log your weight, "tick" Crochet, "month" the Calendar).
  { id: "baseline", icon: "heart", journal: "weight", title: "See your baseline", time: "30 sec", tour: true,
    blurb: "Grow, then Health, then Baseline: what's normal for you right now, from what you've logged plus a small daily check-in.",
    about: "Baseline works out what's normal for you right now from your weigh-ins, meals, workouts and a small daily health check-in (sleep, energy, water and more). It's never a goal or a score. We'll go there together: Health, then Baseline.",
    learn: ["Open Baseline from Health", "Find today's check-in"],
    need: "Your own baseline, with For on you. The other person's opens view only.",
    aliases: ["baseline", "semak kesihatan", "garis dasar"],
    words: "health summary ringkasan kesihatan health check-in baseline normal usual check in checkin sleep tidur tenaga air energy hunger water resting pulse waist steps first week", open: "go", destination: "#baseline", access: "self" },
  { id: "habits", icon: "repeat", journal: "weight", title: "Track your habits", time: "30 sec", tour: true,
    blurb: "Grow, then Habits: tick today's habits on the month wheel and see your streaks and which days slip.",
    about: "Habits shows each habit as a ring on a month wheel. Tick today's square once you've done it; missed days are worked out for you, never marked by hand. Under the wheel: your streaks and which weekdays slip. We'll go there together: Grow, then Habits.",
    learn: ["Open Habits in Grow", "Find the month wheel and today's ticks"],
    need: "Your own habits, with For on you. The other person's show view only.",
    aliases: ["habits", "habit tracker", "tabiat", "rutin harian", "rutin", "kebiasaan"],
    words: "habit habits tracker wheel ring tick streak daily routine month part of me", open: "go", destination: "#habits", access: "self" },
  { id: "chess", icon: "chess", journal: "weight", title: "Chess Replay",
    blurb: "Paste a PGN, step through the moves and flip the board. Tap Full screen for a screenshot or Share to send a replay.",
    need: "Anyone with the link can view the game without signing in.",
    aliases: ["chess", "catur", "pgn"], words: "chess game replay board flip moves papan catur",
    open: "page", destination: "/chess.html", access: "signedIn" },
  { id: "fold", icon: "fold", journal: "app", title: "Fold a card", blurb: "Hold the knob on a card's top edge to tuck it away. Tap it to open again.",
    aliases: ["lipat", "sembunyi"], words: "hide collapse tidy close card", open: null, destination: null, access: "signedIn" },
  { id: "shops", icon: "bag", journal: "app", title: "See a shop: what you buy there and what you spend", blurb: "Round button, ⋯, then Shops (or Shops in Stocky and Ledger). Pick a shop to see the items you buy there, which are cheaper elsewhere, and its spending. A petrol station shows its fuel.",
    aliases: ["kedai", "shops", "pasaraya"],
    words: "shop shops store kedai lotus econsave mydin petronas where bought items prices cheaper spent spending fuel visits find", open: "shops", destination: null, access: "signedIn" },
  { id: "widget", icon: "phone", journal: "app", title: "Get the home-screen widget", blurb: "On Android: your next move on the home screen. Removed it? Download it again here.",
    aliases: ["widget", "skrin utama"],
    words: "widget android home screen next move app apk install reinstall download deleted removed uninstalled lost", open: "widget", destination: null, access: "android" },
  { id: "zoom", icon: "search", journal: "app", title: "Zoom a graph", blurb: "Pinch with two fingers. Double-tap to see it all again.",
    aliases: ["zum", "besarkan"], words: "chart graph pinch closer detail", open: null, destination: null, access: "signedIn" },
  // Added 22 Dec 2026: shipped features Search couldn't find. Last in the list, so every older answer stays the same.
  { id: "tax", icon: "bank", journal: "ledger", title: "Income tax", blurb: "Ledger, then Plan, then Income Tax: your EA form against your payslips, and the reliefs you can claim, per person and year.",
    need: "Each of you has your own year.",
    aliases: ["cukai", "cukai pendapatan", "lhdn", "income tax", "e-filing"],
    words: "tax ea form relief reliefs payslip year return borang be efiling", open: "go", destination: "#ledger/tax", access: "signedIn" },
  { id: "statement", icon: "file", journal: "ledger", title: "Import a card statement", blurb: "Ledger, then Cards: tap Import statement, choose the provider (CIMB or Setel), then the card, then the file: a statement PDF, a Clicks history CSV or a Setel ZIP. You check every line before anything is saved.",
    need: "A credit card added in Ledger. The file is read on this phone and never kept.",
    aliases: ["penyata", "penyata kad", "statement", "import statement", "setel zip", "upload statement"],
    words: "statement import pdf csv clicks cimb public bank pbb pbe zip card reconcile rebate cycle bank", open: null, destination: null, access: "signedIn" },
  { id: "review", icon: "check", journal: "diary", title: "Review your day", blurb: "Dearly: Review your day, above the daily check-in (or the row on Today). Your meals, weight, exercise and spending for the day, with Edit beside each. Finishing saves nothing.",
    need: "Your own day, with For on you.",
    aliases: ["semak hari", "review my day", "day review"],
    words: "review day today summary fix edit meals weight exercise spending end of day", open: null, destination: null, access: "self" },
  { id: "weekly", icon: "chart", journal: "diary", title: "Weekly reflection", blurb: "Dearly, in the daily check-in lower down: last week's sleep, exercise, spending, meals and memories, with how each was worked out. Plan next week or share a total.",
    need: "Your own week, with For on you.",
    aliases: ["refleksi mingguan", "minggu lepas", "weekly reflection", "rumusan minggu"],
    words: "week weekly reflection last week sunday sleep exercise spending meals memories plan share", open: "go", destination: "#diary", access: "self" },
  { id: "chapters", icon: "story", journal: "diary", title: "Chapters: your year in review", blurb: "Dearly, then Chapters: each year's months with how many entries, then that month's entries to read again.",
    need: "Your own diary, with For on you. Hidden memories stay out of lookbacks.",
    aliases: ["bab", "imbas kembali", "year in review", "kenangan lama"],
    words: "chapters year review months memories look back old entries", open: "go", destination: "#diary/chapters", access: "self" },
  { id: "backup", icon: "save", journal: "app", title: "Back up the journal", blurb: "Settings (top right, or ⋯ on the round button), then Backup: Save backup makes one file of the whole journal; Load backup adds it back without deleting anything.",
    aliases: ["sandaran", "backup", "simpan fail"],
    words: "backup save file export restore load json copy", open: null, destination: null, access: "signedIn" },
  // Added 22 Dec 2026: Meals' local views (Paste CSV, Insights, Pregnancy menu). Last in the list, as above.
  { id: "mealcsv", icon: "file", journal: "meals", title: "Paste meal CSV", blurb: "Meals: paste the rows an AI or spreadsheet made, check them, then save. Meals already imported are skipped.",
    need: "Your own meals, with For on you. Needs a connection.",
    aliases: ["paste csv", "csv", "paste meal", "import meal csv", "tampal csv", "tampal makanan"],
    words: "paste csv meal import rows spreadsheet ai table copy review save meals breakfast lunch dinner snack", open: "go", destination: "#meals/paste", access: "self" },
  { id: "mealinsights", icon: "chart", journal: "meals", title: "Meal insights", blurb: "Meals, then Insights: your calories over 14 days or a year, against your range, with the watch burn.",
    need: "Shared by both of you: each person sees their own numbers.",
    aliases: ["calorie history", "calorie trend", "sejarah kalori"],
    words: "insights calories kcal history graph year range burn watch intake trend", open: "go", destination: "#meals/insights", access: "signedIn" },
  { id: "pregnancymenu", icon: "heart", journal: "meals", title: "Pregnancy menu", blurb: "Meals, then the pregnancy menu: this week's meals, one tap to log them, and a list to shop for.",
    need: "Shown when someone is following it. Browse it any time from Meals.",
    aliases: ["pregnancy menu", "expecting", "menu hamil", "ibu mengandung"],
    words: "pregnancy pregnant expecting due menu week meals safe shop groceries hamil mengandung", open: "go", destination: "#meals/pregnancy", access: "signedIn" },
  // Ledger-Complete (Dec 2026): the checklist and its nine lessons (features/ledger/guide.js), and Accounts.
  { id: "ledgerguide", icon: "help", journal: "ledger", title: "Start using Ledger", time: "2 min a lesson",
    blurb: "Ledger, then the guide: nine short lessons from your starting point to the monthly review. Skip, pause or practise with sample money.",
    about: "A checklist that walks you through Ledger with your own data: accounts, plan, spending, transfers, cards, savings, balance checks, review and the routine. Each lesson points at the real button; nothing is saved without you pressing Save.",
    aliases: ["start using ledger", "ledger guide", "panduan ledger", "cara guna ledger", "belajar ledger", "ledger tutorial"],
    words: "guide lessons checklist start learn tutorial walkthrough practice routine", open: "go", destination: "#ledger/guide", access: "signedIn" },
  { id: "accounts", icon: "bank", journal: "ledger", title: "Accounts and balances",
    blurb: "Ledger, then Accounts: every bank, wallet, cash, card and loan, what's known, what isn't, and cash through payday.",
    about: "Add each account with what it holds today, move money between them, and check a balance against your bank's app. A difference becomes a question you answer, never a silent fix.",
    aliases: ["akaun", "baki akaun", "baki bank", "accounts", "bank balance", "pindahan wang", "transfer money", "hutang", "debt", "simpanan", "savings goal", "semak baki"],
    words: "accounts balance bank cash wallet loan debt transfer check reconcile savings goals net worth", open: "go", destination: "#ledger/accounts", access: "signedIn" },
  { id: "hideamounts", icon: "eyeoff", journal: "ledger", title: "Keep amounts private", blurb: "Ledger: tap the eye (Hide amounts) under the tabs to cover every balance, bill and instalment. Tap it again to see them. The sliders beside it choose which kinds stay visible. Also in Settings, under Privacy.",
    need: "Kept on this phone only. It hides money from someone beside you; it isn't a lock.",
    aliases: ["sembunyi jumlah", "sembunyi baki", "sorok duit", "privacy", "censor"],
    words: "hide amounts balance money private mask cover eye secret sensitive", open: "go", destination: "#ledger", access: "signedIn" },
  { id: "documents", icon: "folder", journal: "app", title: "Documents: save now, sort later", blurb: "Round button, ⋯, then Documents (or the row on Today). Keep any photo, PDF or file in your OneDrive, then move it to a folder, Income Tax or Stocky when you have time. Tap Rename on any of them to give it a name. Scans you left for later are here too.",
    need: "Your own OneDrive. Files wait on this phone until it's connected.",
    aliases: ["dokumen", "simpan dokumen", "documents", "my scans", "scans waiting", "fail saya", "onedrive"],
    words: "document documents scan scans folder letter medical certificate pdf keep later sort inbox upload rename", open: "documents", destination: null, access: "signedIn" },
  { id: "recap", icon: "camera", journal: "weight", title: "Fitness recap for your Story", blurb: "Grow, then Health, then Fitness recap: your week or month as a race bib. Add photos, type KM, hours and KCAL, then open it full screen for a screenshot or save the picture.",
    need: "Always your own. Only you can see it.",
    aliases: ["rumusan kecergasan", "rumusan larian", "fitness recap", "instagram story", "race bib"],
    words: "recap fitness week month story instagram bib photos km hours kcal summary share screenshot poster active days goal", open: "go", destination: "#recap", access: "signedIn" },
];

// Search with nothing typed is a directory (decided 21 Dec 2026): "Browse by journal", one closed group per journal in
// this order, each with a short hint. `covers` = the features a hint names; when one of them can't be used now (For on
// the other person, not Android), the hint is made from the titles that can, so it never advertises a hidden feature.
export const BROWSE = [
  { journal: "meals", hint: "Food and meal sets", covers: ["meal", "sets"] },
  { journal: "weight", hint: "Health, habits and running", covers: ["weigh", "habits", "run"] },
  { journal: "diary", hint: "Diary and mood", covers: ["diary", "mood"] },
  { journal: "stocky", hint: "Groceries and prices", covers: ["stocky", "price"] },
  { journal: "ledger", hint: "Spending and fuel", covers: ["spend", "fuel"] },
  { journal: "calendar", hint: "Plans and dates", covers: ["calendar"] },
  { journal: "app", hint: "Tools and tips", covers: [] },
];
const HINT_TITLES = 2;

/** The blank-search directory: [{ journal, name, hint, features }] in BROWSE order. Only features this person can use
 *  now, each once, under its own journal, in catalogue order; a group with none is left out. */
export function browseGroups(ctx, features = FEATURES) {
  const pool = availableFeatures(ctx, features), ok = new Set(pool.map((f) => f.id));
  return BROWSE.map((b) => {
    const list = pool.filter((f) => f.journal === b.journal);
    const honest = b.covers.every((id) => ok.has(id) || !features.some((f) => f.id === id));
    const titles = list.slice(0, HINT_TITLES).map((f) => f.title).join(" · ") + (list.length > HINT_TITLES ? ` · ${list.length - HINT_TITLES} more` : "");
    return { journal: b.journal, name: JOURNAL_NAMES[b.journal], hint: honest ? b.hint : titles, features: list };
  }).filter((g) => g.features.length);
}

export const featureById = (id, features = FEATURES) => features.find((f) => f.id === id) || null;

/** Can this person use it now? ctx = { self (signed-in person id or null), viewed ("For", or null), widget (Android, not demo) }. */
export function canUse(f, ctx = {}) {
  if (!f || !ctx.self) return false;
  if (f.access === "self") return !!ctx.viewed && ctx.viewed === ctx.self;
  if (f.access === "android") return !!ctx.widget;
  return f.access === "signedIn";
}

/** The features this person can use now, in catalogue order. */
export const availableFeatures = (ctx, features = FEATURES) => features.filter((f) => canUse(f, ctx));

const has = (hay, ws) => ws.every((w) => hay.includes(w));

/** Search the catalogue. Only features that can be used are ranked (filtered first).
 *  hits: every typed word is found; an exact alias or title first (so "petrol" is Fuel before Shops, whose words
 *        merely contain "petronas"), then the title, then the aliases, then the guide's own words. One per id.
 *  close: "Did you mean" (up to 3), only when nothing hits, never chosen automatically. */
export function searchFeatures(query, ctx, features = FEATURES) {
  const pool = availableFeatures(ctx, features);
  const q = searchKey(query), ws = q.split(" ").filter(Boolean);
  if (!ws.length) return { hits: pool, close: [] };
  const rank = (f) => {
    const title = searchKey(f.title), aliases = f.aliases.map(searchKey);
    if (title === q || aliases.includes(q)) return 0;
    if (has(title, ws)) return 1;
    if (aliases.some((a) => has(a, ws)) || has(aliases.join(" "), ws)) return 2;
    if (has(searchKey(`${f.title} ${f.aliases.join(" ")} ${f.words} ${f.blurb} ${JOURNAL_NAMES[f.journal] || ""}`), ws)) return 3;
    return -1;
  };
  const hits = pool.map((f, i) => ({ f, i, r: rank(f) })).filter((h) => h.r >= 0).sort((a, b) => a.r - b.r || a.i - b.i).map((h) => h.f);
  if (hits.length) return { hits, close: [] };
  // Close: first by the feature's own name and aliases, else by its guide words too.
  const near = (text) => findByName(pool, query, text).close;
  let close = near((f) => `${f.title} ${f.aliases.join(" ")}`);
  if (!close.length) close = near((f) => `${f.title} ${f.aliases.join(" ")} ${f.words}`);
  return { hits: [], close };
}

/** The first direct hit, which Enter opens. A typo (close only) never opens anything by itself. */
export const firstHit = (query, ctx, features = FEATURES) => (searchKey(query) ? searchFeatures(query, ctx, features).hits[0] || null : null);

/** Whether a quiet, one-off Fuel suggestion may show on Analytics (built, not switched on: see CLAUDE.md, Discovery).
 *  d = { onAnalytics, ownView, ownFills (count, after the snapshot is confirmed from the server), busy (an editor,
 *  tour or sheet open), flags: prefs.discovery, today }. */
export function tipEligible(d = {}) {
  const fl = d.flags || {};
  if (!d.onAnalytics || !d.ownView || d.busy || !(d.ownFills > 0)) return false;
  if (fl.dismissed?.fuel || fl.adopted?.fuel) return false;
  return !(fl.lastShown && d.today && fl.lastShown >= d.today);
}
