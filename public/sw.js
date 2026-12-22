// Keeps the app opening without a connection. Journal data is cached by Firestore, not here (never calendar plans either).
// Holiday files (/data/holidays/) are public, reviewed data: listed here only for years already published, and refreshed
// network-first like every own file, so a corrected file reaches installed phones on their next online visit.
const CACHE = "journal-v218";
const SHELL = ["/logic/bedroom.js", "/features/grow/bedroom.js", "/", "/app.js", "/logic/bmi.js", "/features/weight/weightui.js", "/features/weight/weightcharts.js", "/features/weight/entryform.js", "/shell/setup.js", "/logic/onboarding.js", "/shell/visitors.js", "/shell/account.js", "/logic/account.js", "/shell/theme.js", "/shell/topbar.js", "/shell/nav.js", "/logic/nav.js", "/shell/install.js", "/shell/demo.js", "/core/util.js", "/core/journal.js", "/core/face.js", "/core/icons.js", "/core/spots.js", "/core/passfield.js", "/loreng.html", "/loreng.js", "/logic/suggest.js", "/logic/braindump.js", "/shell/braindump.js", "/features/activities/activities.js", "/features/activities/habitsui.js", "/features/activities/becoming.js", "/logic/retention.js", "/features/grow/growui.js", "/features/grow/growart.js", "/features/grow/baselinedata.js", "/features/grow/baselineui.js", "/features/grow/checkin.js", "/logic/baseline.js", "/logic/grow.js", "/logic/calendar.js", "/logic/holidays.js", "/logic/identity.js", "/features/calendar/calendarui.js", "/features/calendar/calart.js", "/logic/today.js", "/features/today/todayui.js", "/data/holidays/index.json", "/data/holidays/my-2026.json", "/data/holidays/my-2027.json", "/data/holidays/my-2028.json", "/data/holidays/my-2029.json", "/data/holidays/my-2030.json", "/data/holidays/my-2031.json", "/shell/holidays.js", "/core/returnto.js", "/logic/places.js", "/logic/habits.js", "/logic/crochet.js", "/features/crochet/crochetui.js", "/features/crochet/draw.js", "/features/crochet/peek.js", "/features/crochet/designs.js", "/features/crochet/stitches.js", "/features/crochet/yarncard.js", "/features/crochet/artkit.js", "/features/crochet/lorengsoldier.js", "/features/crochet/lorengsoldierart.js", "/features/crochet/lorengtudung.js", "/features/crochet/lorengtudungart.js", "/features/crochet/spidergwen.js", "/features/crochet/spidergwenart.js", "/logic/mastery.js", "/features/mastery/masteryui.js", "/features/mastery/universes.js", "/features/mastery/avp.js", "/features/mastery/worlds.js", "/logic/training.js", "/features/training/trainui.js", "/features/training/trainhtml.js", "/features/training/trainstats.js", "/features/training/runcharts.js", "/logic/fitness.js", "/logic/runweight.js", "/features/weight/fitdetail.js", "/logic/mood.js", "/features/mood/moodui.js", "/logic/reflect.js", "/logic/meals.js", "/logic/mealcsv.js", "/logic/mealpaste.js", "/logic/mealslib.js", "/meal-template.csv", "/meal-example.csv", "/features/meals/mealsui.js", "/features/meals/mealpaste.js", "/features/meals/mealslib.js", "/features/meals/pregnancymenu.js", "/features/meals/pregnancyui.js", "/features/meals/pregnancyshop.js", "/features/meals/pregnancygroceries.js", "/logic/pregnancy.js", "/logic/stocky.js", "/logic/search.js", "/logic/ledger.js", "/logic/ledgerimport.js", "/features/ledger/ledgerui.js", "/features/ledger/import.js", "/features/ledger/trends.js", "/features/ledger/rules.js", "/features/ledger/seeds.js", "/features/ledger/plan.js", "/logic/moneyplan.js", "/features/ledger/spend.js", "/features/ledger/analytics.js", "/features/ledger/fuel.js", "/logic/fuel.js", "/features/ledger/docsui.js", "/features/ledger/income.js", "/logic/income.js", "/logic/payslip.js", "/logic/tax.js", "/features/ledger/taxui.js", "/features/ledger/pdf.js", "/features/ledger/setelimport.js", "/features/ledger/setelpass.js", "/logic/setel.js", "/logic/cimbcsv.js", "/core/unzip.js", "/core/csv.js", "/core/reader.js", "/logic/docs.js", "/shell/onedrive.js", "/shell/drive.js", "/shell/settings.js", "/logic/bucketspend.js", "/logic/shops.js", "/logic/store.js", "/features/shops/shopsui.js", "/features/stocky/stockyui.js", "/features/stocky/pricehistory.js", "/features/stocky/receipt.js", "/features/stocky/receiptread.js", "/logic/receipt.js", "/logic/linked.js", "/core/confirm.js", "/core/owner.js", "/core/toast.js", "/core/collapse.js", "/logic/board.js", "/shell/board.js", "/shell/prefs.js", "/core/zoom.js", "/core/motion.js", "/shell/tour.js", "/shell/discovery.js", "/logic/discovery.js", "/logic/daily.js", "/shell/daily.js", "/shell/dayreview.js", "/features/meals/mealedit.js", "/logic/insights.js", "/features/insights/insightsui.js", "/features/weight/coros.js", "/features/weight/scale.js", "/features/weight/scaleform.js", "/features/grow/bodyui.js", "/features/grow/bodydetail.js", "/features/grow/bodyai.js", "/logic/bodyAI.js", "/logic/bodyGuide.js", "/logic/bodyAdvice.js", "/logic/bodyReview.js", "/features/grow/bodyart.js", "/features/grow/matchui.js", "/features/weight/journeyui.js", "/logic/match.js", "/assets/fitness/tortoise.svg", "/assets/fitness/hedgehog.svg", "/assets/fitness/raccoon.svg", "/assets/fitness/hill-hare.svg", "/assets/fitness/trail-fox.svg", "/assets/fitness/deer.svg", "/assets/fitness/wolf.svg", "/assets/fitness/horse.svg", "/assets/fitness/gazelle.svg", "/assets/fitness/cheetah.svg", "/logic/body.js", "/logic/scales/index.js", "/logic/scales/text.js", "/logic/scales/arboleaf.js", "/core/pdf.js", "/logic/coros.js", "/logic/fit.js", "/logic/fitrun.js", "/shell/backup.js", "/logic/diary.js", "/features/diary/diaryui.js", "/features/diary/state.js", "/features/diary/data.js", "/features/diary/photos.js", "/logic/photos.js", "/features/diary/dashboard.js", "/features/diary/read.js", "/features/diary/editor.js", "/features/diary/writer.js", "/features/diary/settings.js", "/features/diary/chapters.js", "/logic/writestyle.js", "/features/diary/localai.js", "/features/diary/aiworker.js", "/features/diary/cloudai.js", "/core/fs.js", "/shell/widget.js", "/core/memdb.js", "/shell/sample.js", "/shell/landing.js", "/shell/devprogress.js", "/logic/devlog.js", "/logic/visits.js", "/styles.css", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png", "/apple-touch-icon.png", "/favicon.svg", "/robots.txt", "/sitemap.xml", "/google6e6a8a8f21a7fbb1.html"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
// Only the app's own old caches are cleared. Dearly's downloaded AI model lives in "webllm/*" caches and must survive updates.
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("journal-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// A receipt picture shared to the installed journal (the widget app's scanner, or any app's Share): kept for a moment in a
// cache that version bumps don't clear, then the journal opens #stocky/scan, which takes it out (features/stocky/receiptread.js).
const INBOX = "receipt-inbox", INBOX_KEY = "/receipt-inbox/latest";
async function shareIn(req) {
  try {
    const file = (await req.formData()).get("receipt");
    if (file && file.size) await (await caches.open(INBOX)).put(INBOX_KEY, new Response(file, { headers: { "Content-Type": file.type || "image/jpeg" } }));
  } catch (_) { /* the page then says no picture came through */ }
  return Response.redirect("/#stocky/scan", 303);
}
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === "POST" && url.origin === location.origin && url.pathname === "/share-receipt") { e.respondWith(shareIn(e.request)); return; }
  if (e.request.method !== "GET") return;
  if (url.hostname === "www.gstatic.com" || url.hostname === "cdn.jsdelivr.net") {
    // The Firebase library and the picture reader have a version in their address and never change.
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    })));
    return;
  }
  if (url.origin !== location.origin || url.pathname.startsWith("/__/")) return;
  if (url.searchParams.has("code") || url.searchParams.has("error")) return; // back from Microsoft sign-in: never cache the one-time code
  // Newest version when online, saved copy when offline.
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then((hit) => hit || (e.request.mode === "navigate" ? caches.match("/") : Response.error()))));
});
