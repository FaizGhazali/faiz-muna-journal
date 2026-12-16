# Design review evidence (ui-review branch, 16 Dec 2026)

Side-by-side screenshots of the **demo** (made-up data, no production reads or writes): left = `main` at `edd5b40`
(before the design studio work), right = this branch. Taken with headless Chrome 1×, reduced motion on, the fold tip
and wheel tip dismissed so the two sides compare. Phone 393 × 852, tablet 768 × 1024, desktop 1440 × 900; long pages
are full height (capped at 3600 px phone / 2600 px desktop). Day and night follow `prefers-color-scheme`.

**No sideways scrolling:** all 49 "after" pages report `scrollWidth <= innerWidth`.

## Checked by hand in the browser (demo, this branch)

| Check | Result |
|---|---|
| Wheel: hold the button and slide to Ledger (phone) | Ledger opens, wheel closes |
| Wheel: keyboard (focus button, open, focus a slot, Escape) | Slots take focus, hub names the focused journal, Escape closes, focus back on the button |
| Wheel ⋯ menu | Opens; items 47 px tall; Escape closes |
| Health check-in: type, then Escape | "Keep this check-in?" with Save it / Discard / **Keep editing** focused; Discard saved nothing |
| Delete a meal | "Delete Oat + pisang from breakfast?" with **Keep** focused; Enter keeps it |
| Other person (For = Lina) on Grow | "View only" shown, no action buttons on her next move |
| Small buttons (`.mini`, `.chip`) | 32–40 px buttons answer taps 21 px above and below centre (44 px hit area) |
| Chapter label contrast | Day 6.0–6.6:1 on paper, 5.6–6.1:1 on the chapter tint; night 6.1–12:1 |
| `npm test` | 529 / 529 pass |

## Not verified

360 px phones (393 checked), a real touch device (the drag was a mouse drag in the pane), screen readers,
`npm run dev` with real logins, offline, the Android widget, every Ledger import review state, Stocky's receipt
review and scan, error and late-rejection toasts, the Dearly AI writer states.

## Pictures

- [analytics-desktop-light](analytics-desktop-light.jpg)
- [analytics-phone-light](analytics-phone-light.jpg)
- [baseline-desktop-light](baseline-desktop-light.jpg)
- [baseline-phone-light](baseline-phone-light.jpg)
- [calendar-desktop-light](calendar-desktop-light.jpg)
- [calendar-phone-dark](calendar-phone-dark.jpg)
- [calendar-phone-light](calendar-phone-light.jpg)
- [calendar-tablet-light](calendar-tablet-light.jpg)
- [checkin-phone-light](checkin-phone-light.jpg)
- [crochet-desktop-light](crochet-desktop-light.jpg)
- [crochet-phone-light](crochet-phone-light.jpg)
- [dearly-desktop-light](dearly-desktop-light.jpg)
- [dearly-phone-dark](dearly-phone-dark.jpg)
- [dearly-phone-light](dearly-phone-light.jpg)
- [dearly-tablet-light](dearly-tablet-light.jpg)
- [fuel-desktop-light](fuel-desktop-light.jpg)
- [fuel-phone-light](fuel-phone-light.jpg)
- [grow-desktop-light](grow-desktop-light.jpg)
- [grow-phone-dark](grow-phone-dark.jpg)
- [grow-phone-light](grow-phone-light.jpg)
- [grow-tablet-light](grow-tablet-light.jpg)
- [habits-desktop-light](habits-desktop-light.jpg)
- [habits-phone-light](habits-phone-light.jpg)
- [health-desktop-light](health-desktop-light.jpg)
- [health-phone-light](health-phone-light.jpg)
- [ledger-desktop-light](ledger-desktop-light.jpg)
- [ledger-phone-dark](ledger-phone-dark.jpg)
- [ledger-phone-light](ledger-phone-light.jpg)
- [ledger-tablet-light](ledger-tablet-light.jpg)
- [meals-desktop-light](meals-desktop-light.jpg)
- [meals-phone-dark](meals-phone-dark.jpg)
- [meals-phone-light](meals-phone-light.jpg)
- [meals-tablet-light](meals-tablet-light.jpg)
- [mood-desktop-light](mood-desktop-light.jpg)
- [mood-phone-light](mood-phone-light.jpg)
- [pursuits-desktop-light](pursuits-desktop-light.jpg)
- [pursuits-phone-light](pursuits-phone-light.jpg)
- [running-desktop-light](running-desktop-light.jpg)
- [running-phone-light](running-phone-light.jpg)
- [settings-phone-light](settings-phone-light.jpg)
- [shops-phone-light](shops-phone-light.jpg)
- [stocky-desktop-light](stocky-desktop-light.jpg)
- [stocky-phone-dark](stocky-phone-dark.jpg)
- [stocky-phone-light](stocky-phone-light.jpg)
- [stocky-tablet-light](stocky-tablet-light.jpg)
- [wheel-hot-desktop-light](wheel-hot-desktop-light.jpg)
- [wheel-more-phone-light](wheel-more-phone-light.jpg)
- [wheel-open-phone-dark](wheel-open-phone-dark.jpg)
- [wheel-open-phone-light](wheel-open-phone-light.jpg)
