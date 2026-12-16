# Design studio coverage (16 Dec 2026)

Maps the design studio (`journal-design-studio.html`, 95 artboards, `journal-screen-inventory.json`) onto the real app.
The studio is a **visual specification only**. Every route, sheet, state and rule below stays, pictured or not.
Hash → view comes from `viewOf()` in `public/logic/grow.js`; views are switched by `showView()` in `features/activities/activities.js`.

## Chapters (wheel order, unchanged): Meals · Grow (`weight`) · Dearly (`diary`) · Stocky · Ledger

`#app[data-chapter]` (set in `showView()`) picks the decorative chapter accent (`--chapter`, `--chapter-soft`).
Calendar, Settings, Shops, guides and backup are shared surfaces: no chapter accent.

| Hash | View | Chapter | Studio artboards | Not pictured, kept as is |
|---|---|---|---|---|
| `#meals`, `#meals/pregnancy` | `meals` | Meals | Meals today, meal log / plate, pregnancy | Who switch, learned portions, calorie 14 days / year strip, pregnancy week strip, grams pop-out, shop for the week sheet, Stocky "Low on" |
| `#mealsets` | `mealsets` | Meals | Sets / foods | Cooked / Bought costs, ingredient links, slots |
| `#grow` | `grow` | Grow | Grow, quick log, focus | Next move kinds (run / craft / alt), ⋯ menu, resume card, habits Skip, calendar next line |
| `#health` | `home` | Grow | Health, weight entry | Person cards, BMI scale, zoomable charts, feed edit / delete, `PERIODS` |
| `#baseline` | `baseline` | Grow | Baseline, check-in (`#ciSheet`) | Lifecycle states, quality wording, read-only other person, dirty guard, offline / late rejection |
| `#fitness/<pid>` | `fitness` | Grow | Fitness detail | Graph chips per device, low confidence, birth date |
| `#habits` | `hbview` | Grow | Habits, insights, manage, edit | 270° wheel, today-only ticks, six max, swipe cards on phone |
| `#activities`, `#pursuits` | `activities` | Grow | Pursuits, list item | Ideas / Active / Done, one button + ⋯, dump tags, bill rows |
| `#crochet`, `#crochet/<id>` | `crochet` | Grow | Crochet library, detail, round | Looks, sizes, yarn card, resting, undo toast, sneak peek |
| `#train/…` (weeks, weekplan, s/<id>, new, edit/<id>, log, import, w/<id>, history, stats, types, plan) | `train` | Grow | Running plan, race plan, session, session edit, workout, COROS, progress | Week strip + calendar pop-up, refill, part done, plan check, milestones, suggestions |
| `#diary`, `/write`, `/edit/<id>`, `/read/<id>`, `/ai` | `diary` | Dearly | Dearly, write, entry, memories, reflections, writer | `#dyCheck` (Yesterday, reflection, Today's health), drafts, photos, holiday tags, Recently deleted, device / cloud writer |
| `#mood` | `mood` | Dearly | Mood history | Mood mix card, day flashcards, what goes with good days |
| `#stocky/…` (item/<id>, add, add/ledger, add/prices, prices, plan, receipts, receipt/<id>, scan; old wishlist / analytics links redirect) | `stocky` | Stocky | At home, item, buy, list, price book, scan / review | Shelves + search, `#skSheet` quick sheet, one-tap ✓ + Undo, grocery groups, receipt Known / Is this right |
| `#ledger`, `/spend/<bucket>` (`all`, a bucket id), `/analytics`, `/fuel` | `ledger` | Ledger | Board, money plan, spending, bills, cards, import review, income, analytics, fuel, arrange | Board sizes S / M / L, pop-outs and per-person prefs, the family starting layout, `#lgSheet` (Add spending), `#lsSheet` (edit a shop), `#ldSheet` (📎 OneDrive files), PDF / Clicks CSV / Setel zip import with the file picker and the Setel password block, rebate rule editor, rebate warnings and closed cycles, alias learning, spreadsheet history import, income S / M / L with payslips |
| `#ledger/tax` | `ledger` (`#ledgerTax`, `features/ledger/taxui.js`, `logic/tax.js`) | Ledger | **Not pictured** | Income Tax year page: person and year pickers, tabs Year overview / Compare EA / Relief checklist / payroll history, EA form totals per employer (gross, EPF, SOCSO + EIS, PCB) against payslips, "missing EA" warnings, relief records with 📎 proof, CSV export (`taxCsv()`), own-only editing (`canEdit`), delete through `confirmDelete()`; entered from Income (`taxRoute`). Restyled only through the shared tiles (`.taxmetrics`) and rows (`.taxlines`) |
| `#calendar`, `#calendar/<date>` | `calendar` | shared | Calendar, agenda, event, holiday | Red crosses (`crossOf()`), Identity stamps (`identity.js` rules), filters, region, drafts, conflicts |
| `#guide` | `guide` | shared | Guides | Walkthroughs |
| `#soon` | `soon` | shared | – | Placeholder slots |
| `#next`, `#idea` | shortcuts | – | Quick idea | Manifest shortcuts |

Sheets and pop-ups (never pages; every `<dialog>` in `index.html`): Settings `#setSheet`, Shops `#shopSheet`, brain dump
`#dumpSheet`, widget `#widgetSheet`, guide `#guideSheet`, Grow Quick log `#growSheet`, health check-in `#ciSheet`, Stocky
quick / price sheet `#skSheet`, Ledger `#lgSheet` / `#lsSheet` / `#ldSheet`, pregnancy shop `#pgSheet`, Calendar plan
`#calSheet`, crochet peek `#crPeek`; plus the wheel's ⋯ menu `#wheelMenu` and cloud tip `#wheelTip`, `confirmDelete()`,
toasts with Undo, the way back pill, the fold knobs, graph zoom, the phone top bar and `#calShort`, the board pop-outs. Sign-in, landing, demo, setup and
`#newpass` keep their own look (the landing SEO content is not replaced by the sign-in artboard).

## Conditional states to keep (not pictured in the studio)

Loading ("Opening your journal…", Calendar / Baseline loading), empty journals (`mempty`, "Nothing logged for this day
yet", "Nothing to buy"), offline / queued saves ("It'll sync when you're back online"), late rejected writes (Baseline
`onLate`), view only for the other person (`#meRo`, `viewOnly()`, read-only sheets), the demo bar and crochet peek,
first-run setup and `#newpass`, holiday coverage missing / partial / stale, writer support (`why: "mobile"`, WebGPU,
cloud consent), pregnancy following (no BMI targets), Ledger with no plan / no card / closed cycle, receipts
`needs_review`, Setel password saved / not saved, OneDrive connected / expired, night theme, reduced motion.

## Shared patterns (passes 2 and 3, `styles.css` "Shared patterns" block)

| Pattern | Class | Used by |
|---|---|---|
| Chapter label | `.c-eyebrow`, `#jchap` | Every chapter header (set by `showView()`), hero eyebrows, panel eyebrows (`--chapter-ink`) |
| Chapter hero | `.c-hero` | Grow `#next` / `.g-lead`, Meals "The day so far" `#mealSum` (compact), Ledger money plan `.lpsum`, Calendar `.cal-next`; Dearly's `.dy-hero` keeps the writer's paper colour |
| Band | `.c-band` | Stocky's At home line inside the shopping list card |
| Metric tile | listed selectors | Meals totals, Habits tiles, Shops, Fitness detail, calorie year, Income Tax (`.taxmetrics > *`), `.tiles` |
| Data row | listed selectors | Activities, meal log, mood day, Stocky rows / shops, receipts, Ledger rules / shops / plan, Running days, habits, Baseline, Dearly bin, tax lines, shop visits |
| Section header | `:where(.panel, .mhead) > h2` | Every card heading that didn't size its own |
| Status chip | `.c-status`, `.rc-state`, `.bl-q` | Receipts, Baseline quality, Meals' meal-in chips |
| Charts | `.chart`, `.lpchart`, `.calyear`, `.g-spark`, `.sk-history`, `.ltchart`, `.tr-bars`, `.fu-bars`, `.mmbars` | Axis / value text, grid lines, legends (`.legend`, `.mlegend`, `.callegend`, `.tr-key`, `.fu-key`, `.lleg`, `.sk-history-legend`), tooltips (`.tip`); no data = "–" or a dashed track |
| Period switch | `.g-switch`, `.fu-tabs`, `.cal-mode`, `.calhead > .chips` | Health 7 / 30 / 90 days, Fuel RM / Litres / Routine, Calendar Month / Agenda, Meals 14 days / Year |
| Touch target | real sizes | `.mini`, `.chip`, link buttons, `summary`, segmented buttons: 44 px, 8 px apart (`.btns`, `.chips`, `.actions`); the fold knob keeps its 54 × 44 hit area in the gap between cards (overlaps nothing) |
| Wheel | `.wring::before/::after`, `.wslot[data-j]` | Paper disc, dashed ring, chapter-coloured tiles; `--wr` set by `place()`; the lit slot follows the page on screen |

## Hierarchy (pass 3)

- **Dearly:** the writing hero (greeting, Write today's diary, stats) first; one "Daily check-in" card under it holds
  Yesterday's mood, the reflection and today's health (`#dyCheck`, moved under `#dyHero` by `diaryui.js`).
- **Meals:** "The day so far" (kcal so far, which meals are in) → Add a meal → Logged today → each person's calories.
  The pregnancy card / "Expecting?" row stays first when it shows.
- **Ledger:** Add spending shows what's left this pay month and per day beside Save; board sizes, order, pop-outs and the
  per-person layout are unchanged. The tools bar wraps instead of running off a 360 px screen.
- **Stocky:** the shopping list (with its add box) is the first card; At home's summary is one line at its top.

## What pass 1 changed (visual only)

- Tokens in `styles.css`: light paper / surface / ink / muted / line / action / action-soft from the visual contract,
  panel radius 18 px, field radius 10 px, chapter accents. Night tokens are the existing ones; chapter soft tints at night
  are mixed from the existing surface, not copied from the studio.
- One header pattern: page tabs (`#nav`) use the same underline as Grow's tabs; headings at the studio's lighter weight.
- Page padding 16 px phone / 28 px from 700 px; 44 px minimum on form and action buttons.
- No markup, route, data, rule or behaviour change apart from setting `data-chapter`.

