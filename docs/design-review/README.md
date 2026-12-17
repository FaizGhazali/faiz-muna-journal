# Design review evidence (ui-review branch, pass 3, 16 Dec 2026)

96 side-by-side screenshots of the **demo** (made-up data): left = `main` at `edd5b40`, right = this branch. Headless
Chrome at 1×, reduced motion on, fold tip and wheel tip dismissed on both sides. Sizes: 360 × 780, 393 × 852,
768 × 1024, 1440 × 900; day and night via `prefers-color-scheme`. Long pages are full height (capped at 3600 px on a
phone, 2600 px on a desktop).

Automated checks on every "after" page (96 / 96 pass): no sideways scrolling, no controls cut off at either edge
(outside sideways scrollers), no page errors.

## Regressions from pass 2, and what was done

| Reported | Cause | Fix | Checked |
|---|---|---|---|
| BMI chip inside Ledger's person cards | The shared status-chip rule gave `.pill` a `display`, which beat `.pmeta { display: none }` | Status chips no longer set `display` on existing classes | Ledger 0 BMI chips, Meals 2, Health 0 (demo) |
| Wheel showing Meals while Grow is on screen | **Real navigation-state bug**, not only screenshot setup: the wheel marked the last journal *picked on the wheel* (`journal-type`), so a deep link or the Calendar → Grow showed Meals | The wheel and its button follow the page on screen (`journalOf(viewOf(hash))`); the saved pick is unchanged | `#grow` with saved pick Meals → Grow lit, button "Now: Grow"; Calendar → saved pick |
| Overlapping touch targets | Invisible `::after` hit areas grew past neighbours | Removed; buttons, chips, link buttons, folds and segmented buttons are real 44 px controls, 8 px apart | 22 routes at 393 px: 0 overlapping controls; remaining under-44 controls are inline text links or day cells |
| Broad selectors overriding cards | `.panel > h2`, `.eyebrow`, row `small` and row `align-items` beat cards that set their own | Wrapped in `:where()`; rows set only height and padding; tax tiles style tiles, not their grid | Add spending 20 px, On this day, shop tile, Habits grid keep their sizes |
| (found in pass 3) Ledger tools ran off the left edge at 360 px | Action row with `margin-left: auto` and no wrap | Row wraps | 360 px: first button at x = 16 |
| (found in pass 3, **existing before the redesign**) Page error when picking a journal on the wheel from an empty hash | Synthetic `hashchange` without `oldURL` threw in `core/returnto.js` | Event carries URLs; the listener copes without one | Touch tap test: no error |

## Checked by hand (scripted in headless Chrome unless noted)

| Check | Result |
|---|---|
| **Real sign-in, local emulator** (Auth + Firestore emulators, dev rules, made-up accounts, no production) | Wrong password: "That password isn't right. Try again." · first sign-in asks for a new password · mismatch: "The two passwords don't match." · new password → first-run setup → journal titled with both names |
| Empty states after setup | Grow "You're all caught up", Ledger "Plan your month", Meals "Nothing logged yet", Dearly check-in under the hero |
| Offline save (network offline) | Toast "Updated Test One's entry for Dec 16. It'll sync when you're back online."; back online, the weight shows |
| Second person, real login | Own first-sign-in password; the other person's Health shows "View only"; Edit / Delete only on their own entry |
| Read-only Dearly (demo, Lina) | No Write button, "Only Lina can change it", no mood faces, check-in under the hero |
| Wheel, **touch events** (`Input.dispatchTouchEvent`, mobile emulation) | Tap opens, tap Ledger switches; hold and slide to Dearly switches |
| Wheel, keyboard | Enter opens with focus on a slot, Tab moves, Escape closes and returns focus to the button |
| Tab order, Stocky and Meals | Every stop shows a focus ring |
| Accessible names, 25 routes | 0 visible controls without a name |
| Contrast, new parts (day / night) | Stocky band 4.82–12.25 / 6.1–12.04, Meals summary 5.57–14.14 / 6.35–14.91, Ledger left 5.57–14.14 / 7.84–14.91, Dearly check-in 5.57–14.14 / 7.84–14.91 |
| Dirty form: Calendar Add event, typed then Escape | "Discard this plan?" with **Keep** focused |
| Dirty form: Health check-in (pass 2) | "Keep this check-in?" with Keep editing focused |
| Delete: Stocky list row, Meals meal | Asks first, Keep focused, Enter keeps |
| `npm test` | 529 / 529 |

## Regression sprint (17 Dec 2026, after the 87 / 100 review froze the design)

| Check | How | Result |
| --- | --- | --- |
| Real Firestore rules | `npm run rules:test` (throwaway emulator, the real `firestore.rules`) | 75 / 75 passed |
| Refused save | Emulator: signed in as a made-up p1, then the emulator's rules swapped to refuse every write | Error toast, typing kept in the form; the same save works once writes are allowed. **Fixed:** a refusal said "Check your connection"; it now says "That wasn't allowed, so it didn't save. Reload the app and try again." (`failText()` in `app.js`) |
| Late rejection | Same, saved while offline, then back online | "It'll sync when you're back online", then the refusal toast. The typed weight isn't put back in the form (has to be typed again) |
| Clicks CSV import | Demo, made-up CSV from `tests/cimbcsv.test.mjs` | Review (New / Different amount / the fixture's deliberately bad line), Save "5 added, 1 fixed", importing again adds nothing |
| Setel zip import | Demo, made-up statement from the test fixture, zipped with 7-Zip ZipCrypto | Wrong password says so, right one opens the review, Save adds 6, they show on Fuel, a second import finds all 6, an unticked password isn't kept |
| Statement lines (paste) | Demo, the 59 made-up rows of `tests/fixtures/cimb-2026-11.mjs` | **Fixed:** an amount like `1,469.05` split on its own comma and came in as RM469.05 (the total check caught it). `joinThousands()` in `logic/ledgerimport.js` puts the groups back (tested); the lines now add up and Save closes the statement. The RM0 rebate is right (balance RM132.42 = 0% tier, already tested) |
| Receipt review | Demo, "Try a sample receipt" | Unmatched line: "Pick an item for 1 line, or Skip it" with focus on it; Skip, then "Saved 4 buys from Pasar Raya Segar" |
| Health length | Demo at 393 px | **Fixed:** the journal shows the latest 14 days and "Show N older days" (30 at a time, focus moves to the first new day). 21,223 → 7,622 px at 393 px, 7,786 at 360 px night, 4,569 at 1440 px. Buttons stay 44 px |
| Floating buttons | Demo, 16 pages scrolled to the end, 393 px | No text or control under ✎ or the wheel at any page end |
| Calendar discard on `main` | Same scripted test, `main` and this branch | Both ask "Discard this plan?" with Keep focused; the earlier miss was the test |

## Not verified

- **Offline reopen through the service worker.** Served on `app.localhost` (so it registers), the install was killed about 5 s in, in headless and in an off-screen Chrome window alike, and the same happened with `main`'s worker. Requests on this machine's loopback take ~160 ms each, so 166 files can't be fetched in time. Static checks instead: every file in `SHELL` exists, every app file is listed, no duplicates, `CACHE` bumped to `journal-v180`. Check on a real phone: open once online, switch to airplane mode, reopen.
- A physical phone or tablet (touch was emulated in Chrome), and screen readers (names and roles were checked, not announced speech).
- The statement **PDF** reader (pdf.js on a real CIMB PDF): only the paste path was walked through, because a real statement can't go in the repo.
- Receipt **scanning** with the camera / Android scanner and the Gemini reader, Dearly's AI writer running a model, OneDrive sign-in, the Android widget.
- The production project itself: nothing here touched it.

## Pictures

- [health-older-small-dark](health-older-small-dark.png) (17 Dec: Show older)
- [analytics-desktop-light](analytics-desktop-light.jpg)
- [analytics-phone-light](analytics-phone-light.jpg)
- [baseline-desktop-light](baseline-desktop-light.jpg)
- [baseline-phone-light](baseline-phone-light.jpg)
- [calendar-desktop-light](calendar-desktop-light.jpg)
- [calendar-phone-dark](calendar-phone-dark.jpg)
- [calendar-phone-light](calendar-phone-light.jpg)
- [calendar-small-dark](calendar-small-dark.jpg)
- [calendar-small-light](calendar-small-light.jpg)
- [calendar-tablet-light](calendar-tablet-light.jpg)
- [calsheet-phone-light](calsheet-phone-light.jpg)
- [checkin-phone-light](checkin-phone-light.jpg)
- [crochet-design-desktop-light](crochet-design-desktop-light.jpg)
- [crochet-design-phone-light](crochet-design-phone-light.jpg)
- [crochet-desktop-light](crochet-desktop-light.jpg)
- [crochet-phone-light](crochet-phone-light.jpg)
- [dearly-desktop-light](dearly-desktop-light.jpg)
- [dearly-phone-dark](dearly-phone-dark.jpg)
- [dearly-phone-light](dearly-phone-light.jpg)
- [dearly-small-dark](dearly-small-dark.jpg)
- [dearly-small-light](dearly-small-light.jpg)
- [dearly-tablet-light](dearly-tablet-light.jpg)
- [delete-phone-light](delete-phone-light.jpg)
- [diary-ai-desktop-light](diary-ai-desktop-light.jpg)
- [diary-ai-phone-light](diary-ai-phone-light.jpg)
- [diary-write-desktop-light](diary-write-desktop-light.jpg)
- [diary-write-phone-light](diary-write-phone-light.jpg)
- [fuel-desktop-light](fuel-desktop-light.jpg)
- [fuel-phone-light](fuel-phone-light.jpg)
- [fuel-small-dark](fuel-small-dark.jpg)
- [fuel-small-light](fuel-small-light.jpg)
- [grow-desktop-light](grow-desktop-light.jpg)
- [grow-phone-dark](grow-phone-dark.jpg)
- [grow-phone-light](grow-phone-light.jpg)
- [grow-small-dark](grow-small-dark.jpg)
- [grow-small-light](grow-small-light.jpg)
- [grow-tablet-light](grow-tablet-light.jpg)
- [guide-desktop-light](guide-desktop-light.jpg)
- [guide-phone-light](guide-phone-light.jpg)
- [habits-desktop-light](habits-desktop-light.jpg)
- [habits-phone-light](habits-phone-light.jpg)
- [health-desktop-light](health-desktop-light.jpg)
- [health-phone-light](health-phone-light.jpg)
- [import-phone-light](import-phone-light.jpg)
- [ledger-desktop-light](ledger-desktop-light.jpg)
- [ledger-phone-dark](ledger-phone-dark.jpg)
- [ledger-phone-light](ledger-phone-light.jpg)
- [ledger-small-dark](ledger-small-dark.jpg)
- [ledger-small-light](ledger-small-light.jpg)
- [ledger-spend-desktop-light](ledger-spend-desktop-light.jpg)
- [ledger-spend-phone-light](ledger-spend-phone-light.jpg)
- [ledger-tablet-light](ledger-tablet-light.jpg)
- [lgsheet-phone-light](lgsheet-phone-light.jpg)
- [meals-desktop-light](meals-desktop-light.jpg)
- [meals-phone-dark](meals-phone-dark.jpg)
- [meals-phone-light](meals-phone-light.jpg)
- [meals-small-dark](meals-small-dark.jpg)
- [meals-small-light](meals-small-light.jpg)
- [meals-tablet-light](meals-tablet-light.jpg)
- [mealsets-desktop-light](mealsets-desktop-light.jpg)
- [mealsets-phone-light](mealsets-phone-light.jpg)
- [mood-desktop-light](mood-desktop-light.jpg)
- [mood-phone-light](mood-phone-light.jpg)
- [pursuits-desktop-light](pursuits-desktop-light.jpg)
- [pursuits-phone-light](pursuits-phone-light.jpg)
- [running-desktop-light](running-desktop-light.jpg)
- [running-phone-light](running-phone-light.jpg)
- [running-small-dark](running-small-dark.jpg)
- [running-small-light](running-small-light.jpg)
- [settings-phone-light](settings-phone-light.jpg)
- [shops-phone-light](shops-phone-light.jpg)
- [stocky-desktop-light](stocky-desktop-light.jpg)
- [stocky-phone-dark](stocky-phone-dark.jpg)
- [stocky-phone-light](stocky-phone-light.jpg)
- [stocky-prices-desktop-light](stocky-prices-desktop-light.jpg)
- [stocky-prices-phone-light](stocky-prices-phone-light.jpg)
- [stocky-receipts-desktop-light](stocky-receipts-desktop-light.jpg)
- [stocky-receipts-phone-light](stocky-receipts-phone-light.jpg)
- [stocky-small-dark](stocky-small-dark.jpg)
- [stocky-small-light](stocky-small-light.jpg)
- [stocky-tablet-light](stocky-tablet-light.jpg)
- [stockyitem-phone-light](stockyitem-phone-light.jpg)
- [tax-desktop-light](tax-desktop-light.jpg)
- [tax-phone-light](tax-phone-light.jpg)
- [train-history-desktop-light](train-history-desktop-light.jpg)
- [train-history-phone-light](train-history-phone-light.jpg)
- [train-new-desktop-light](train-new-desktop-light.jpg)
- [train-new-phone-light](train-new-phone-light.jpg)
- [train-stats-desktop-light](train-stats-desktop-light.jpg)
- [train-stats-phone-light](train-stats-phone-light.jpg)
- [train-weeks-desktop-light](train-weeks-desktop-light.jpg)
- [train-weeks-phone-light](train-weeks-phone-light.jpg)
- [wheel-hot-desktop-light](wheel-hot-desktop-light.jpg)
- [wheel-more-phone-light](wheel-more-phone-light.jpg)
- [wheel-open-phone-dark](wheel-open-phone-dark.jpg)
- [wheel-open-phone-light](wheel-open-phone-light.jpg)
