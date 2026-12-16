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
| `#train/…` (weeks, weekplan, s, new, edit, log, import, w, history, stats, types, plan) | `train` | Grow | Running plan, race plan, session, session edit, workout, COROS, progress | Week strip + calendar pop-up, refill, part done, plan check, milestones, suggestions |
| `#diary`, `/write`, `/edit/<id>`, `/read/<id>`, `/ai` | `diary` | Dearly | Dearly, write, entry, memories, reflections, writer | `#dyCheck` (Yesterday, reflection, Today's health), drafts, photos, holiday tags, Recently deleted, device / cloud writer |
| `#mood` | `mood` | Dearly | Mood history | Mood mix card, day flashcards, what goes with good days |
| `#stocky/…` (item, add, prices, plan, receipts, receipt, scan) | `stocky` | Stocky | At home, item, buy, list, price book, scan / review | Shelves + search, `#skSheet` quick sheet, one-tap ✓ + Undo, grocery groups, receipt Known / Is this right |
| `#ledger`, `/spend/<b>`, `/analytics`, `/fuel` | `ledger` | Ledger | Board, money plan, spending, bills, cards, import review, income, analytics, fuel, arrange | Board sizes / pop-outs / prefs, `#lgSheet`, `#lsSheet`, `#ldSheet`, PDF / CSV / Setel zip import, rebate warnings, OneDrive |
| `#calendar`, `#calendar/<date>` | `calendar` | shared | Calendar, agenda, event, holiday | Red crosses (`crossOf()`), Identity stamps (`identity.js` rules), filters, region, drafts, conflicts |
| `#guide` | `guide` | shared | Guides | Walkthroughs |
| `#soon` | `soon` | shared | – | Placeholder slots |
| `#next`, `#idea` | shortcuts | – | Quick idea | Manifest shortcuts |

Shared sheets (never pages): Settings `#setSheet`, Shops `#shopSheet`, brain dump `#dumpSheet`, widget `#widgetSheet`,
guide `#guideSheet`, wheel `#wheelMenu`, `confirmDelete()`, toasts, the way back pill. Sign-in, landing, demo, setup and
`#newpass` keep their own look (the landing SEO content is not replaced by the sign-in artboard).

## What this pass changed (visual only)

- Tokens in `styles.css`: light paper / surface / ink / muted / line / action / action-soft from the visual contract,
  panel radius 18 px, field radius 10 px, chapter accents. Night tokens are the existing ones; chapter soft tints at night
  are mixed from the existing surface, not copied from the studio.
- One header pattern: page tabs (`#nav`) use the same underline as Grow's tabs; headings at the studio's lighter weight.
- Page padding 16 px phone / 28 px from 700 px; 44 px minimum on form and action buttons.
- No markup, route, data, rule or behaviour change apart from setting `data-chapter`.

## Not done yet (next patches, chapter by chapter)

Hero cards per chapter, metric tiles, row pattern, chart axes, and the per-state screenshots (loading, empty, offline,
error, read-only, invalid, dirty, disabled, destructive, night) asked for in the handoff's acceptance list.
