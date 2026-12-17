# 03 · Daily Logging

[Try the offline prototype](prototype.html) · [Copy the Claude Code prompt](CLAUDE-PROMPT.md) · [Roadmap](../ROADMAP.md) · [Journeys](flows.md) · [Architecture](architecture.md) · [Acceptance and evidence](acceptance-tests.md)

**Ready for owner review.** If you remember breakfast while looking at spending, you should be able to log it, get back to Ledger and correct the portion at the end of the day. One saved breakfast should feed every total.

**Recommended release order**

1. **Quick Add** from any journal. Put three frequent actions first and open the existing form for each choice. Always offer a way back.
2. **Day Review** from Dearly and app-wide Today. Show your records, edits and a few relevant questions. Finish even if you have nothing to add. A blank day says nothing about what you did.
3. **Editable repeats.** Use previous portions, merchants and scheduled workouts as starting points. You decide what gets saved. Repeated dismissal reduces suggestions.

Keep the existing wheel, Calendar, Grow Quick log, check-in, ownership and notebook design. No new daily record, completion score, streak, automatic expense, calendar backfill or private content in household updates. Today’s launch button depends on the separate 02 implementation. Dearly can ship independently.

## Two-minute walkthrough

1. Start in **Ledger**. Tap **Quick Add → Review breakfast**. Check 50 g oats and 160 g milk. Add to Meals, then choose **Back to Ledger**.
2. Open **Dearly → Day Review**. Edit breakfast to 60 g oats. Save changes. The same breakfast should now show **308 kcal**, up from **270**. Skip the planned walk and finish without filling every gap. Reopen from Today to confirm the edit.
3. Choose **Rejected meal save** below the card. Change a portion, submit and Retry. Check that only one row appears.
4. Try **Partner view**, **Quiet day** and **Meals unavailable**. Compare the available actions and the difference between no records and an unavailable source.
5. Choose **Repeat after dismissal**, open Quick Add and tap Not today. Advance a day. The suggestion pauses, while the ordinary Meal action remains.

Other working forms include weight, an expense with a recent merchant, shopping, a check-in and a planned walk. Reset restores the current scenario. Demo switches use synthetic accounts and dates, with no server or persistent data. Destination pages and forms show the relevant subset only.

## Success targets · unmeasured

Under 5 seconds each for weight, repeat breakfast and a shopping item, under 10 seconds for an expense, under 60 seconds for review and under 2 minutes for routine daily logging. Exclude time intentionally spent writing. Never trade confirmation for speed.

**Observed evidence** is recorded in [acceptance tests](acceptance-tests.md). Browser checks and existing calculation tests do not verify a production implementation.
