# 02 · Today

[Try Today offline](prototype.html) · [Claude Code prompt](CLAUDE-PROMPT.md) · [Roadmap](../ROADMAP.md) · [Flows](flows.md) · [Architecture](architecture.md) · [Acceptance tests](acceptance-tests.md)

**Prepared for review.** The five journals each have a useful starting page. Finding the one thing that needs attention across them still takes several visits. Today puts one decision above the next Calendar entries, two personal shortcuts, up to three favourite cards and a short household update.

**Recommendation.** Add Today beside Dashboard and Calendar and in the wheel’s existing More menu. Preserve the current opening behaviour until someone chooses Today in My Today. Grow Today stays at #grow with Health, Habits and Pursuits. Each person has their own opening choice and card order. Shared bills stay in Ledger. No sixth wheel slot, new payment flow, automatic expense, private excerpts, universal Quick Add or notifications.

## Two-minute walkthrough

1. Start with **Bill due today**. Tap Later, then Advance 1 hour. The bill returns ahead of the walk. Review in Ledger, mark RM89 paid and go Back to Today. The bill should disappear from priorities. This records a tick only.
2. Open **Arrange**. Change the opening page, reorder cards, remove one, add another and save. Reopen as Amir. Sign in as Lina using the demo controls to see her separate layout and opening choice.
3. Choose **Overdue and imminent**. Let the partner mark the bill paid. The parcel becomes the one priority. Dismiss it and check that Calendar still lists it.
4. Try **Quiet day**, **Offline** and **Rejected payment tick**. Check the difference between a known quiet day and unavailable information. Retry the rejected tick.
5. Switch day/night and open **Grow Today**. Use Reset to restart the selected scenario.

The prototype uses sample data on Thursday 17 December 2026, in memory only. It previews destinations, simulates account changes and starts on Today to simplify testing. Production retains existing forms and sign-in.

**Targets to measure.** Identify the top priority unaided within five seconds, reach the owning bill in one tap, remove a paid occurrence on the next confirmed refresh and preserve every partner preference. No private text in shared updates.

**Observed.** The [test record](acceptance-tests.md) separates browser simulation from existing app tests. No human timing or production verification yet.
