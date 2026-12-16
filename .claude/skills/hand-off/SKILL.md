---
name: hand-off
description: The way back in Our Journal. Apply it by default, without being asked, whenever a button, link or sheet sends someone to another page or journal to do something there (Baseline → the meal card, Grow's Quick log → the weight form, the Calendar → Dearly, Ledger → Stocky, Meals → Stocky's Price book), and when the user says they had to click several times to get back. The page that sends them is responsible for offering the way back; nothing ever jumps by itself.
---

# The way back after a hand-off

Decided 16 Dec 2026, after logging a meal from Baseline took three taps to get back: "the page that sent me is responsible; after I finish I get the option to go back where I came from, or just carry on with my life. The user is never forced to do anything."

## How it works (`public/core/returnto.js`)

- **`handOff(back = current page)`** remembers the way back. From then on a small pill, "← Back to Baseline" with ✕, sits bottom left on every other page, even through detours (the meal card → Meal sets to add a food → back to the meal card).
- **Every save offers it.** `commit(write, ok)` in `app.js` calls `backAction()`. When a way back is waiting, the save toast gets a "Back to Baseline" button and the pill says "Done · Back to Baseline". No save ever navigates by itself.
- **Every delete offers it too.** `confirmDelete()` (`core/confirm.js`) calls `backAction()` when the red button is tapped, so a delete ends with "Done." plus "Back to Baseline", even when its `commit` has no message. Nothing to do per delete.
- **It ends** when they tap it, tap ✕ ("stay here"), reach that page any other way, or after `TTL_MS` (an hour). It is kept per tab (sessionStorage), so it's never stale on another phone or tab.
- **Names** come from `placeName(hash)` in `public/logic/places.js` (tested). A new page with its own address gets a line in `NAMES`, or the pill says "Back to where you were".

## Doing it in new code

1. **A link or button that leaves:** give it `data-back-here`. Tapping it hands off from the page it's on, with no JS needed:
   `<a href="#stocky/add" data-back-here>Add the ingredients in Stocky</a>`
2. **A handler that sets `location.hash` to another journal:** call `handOff()` just before it (the Calendar's "Write in Dearly").
3. **A hook that opens another journal's form for someone** (`openMealsFor(pid, day, back)`, `openEntryFor(person, date, back)`): take `back` from the caller and call `handOff(back)`. The caller passes its own page (the check-in sheet passes the page it was opened from).
4. **Saving there** just uses `commit(write, ok)` with an `ok` message. The way back appears on that toast by itself. Don't call `location.hash = back` after a save, and don't add a second toast.
5. **Coming back** should land where they left: the sending page keeps its own state (the check-in sheet focuses the button that opened it, the Calendar's address keeps the day).

## Don't

- Don't jump back after a save, however sure you are that they're done. They may want to log a second meal.
- Don't forget the way back just because they stepped to a related page. Only the ✕, arriving, or the time limit ends it.
- Don't hand off for moves inside one page (tabs, a sheet over the page, "Show more"). Those never leave, so there's nothing to come back to.
- Don't use it for Back buttons within one journal's own pages. Those keep their own `history.back()` logic.

## Check

At 375 px: start on the sending page, go, take a detour, save. The toast offers "Back to …" and the pill says "Done". Same after a delete. Tap it and you're back where you started, with the pill gone. Then repeat and tap ✕: you stay put and the pill is gone.
