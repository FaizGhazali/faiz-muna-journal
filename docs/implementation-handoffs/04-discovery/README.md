# 04 · Find a feature in your own words

[Open the offline prototype](prototype.html) · [Claude Code prompt](CLAUDE-PROMPT.md) · [Roadmap](../ROADMAP.md) · [Journeys](flows.md) · [Engineering plan](architecture.md) · [Acceptance and evidence](acceptance-tests.md)

**Handoff prepared.** Someone looking for “minyak” has to know that Fuel sits under Ledger → Analytics. Today’s searchable how-tos can point toward Shops, but they have no dedicated Fuel entry.

**Recommended first release.** Keep Show me how in the wheel menu. Give it short guides with a direct Open action. Add Search to the phone header and Ctrl+K on desktop. One small feature catalogue powers both routes. Start with the existing guides and a handful of common destinations. Once those work, try one optional suggestion on Ledger Analytics. Keep it quiet when eligibility is uncertain.

Search covers feature names, actions and guides in English and Malay. It never searches personal records. No new wheel slot, global Today, AI search, new expense flow, changes to permissions or mandatory tutorial. The sample screens use the journal’s own drawings, themes and search logic. Only the discovery journey is interactive, with compact destination previews.

## Two-minute walkthrough

1. Choose **Search** and enter **minyak**. Open Fuel analytics and go Back. Choose **Petrol**. Check the same destination and the sample RM80 + RM40 split.
2. Clear the query, try **petorl**, then an unknown word. Clear again. Use **Show me how** from Ledger, choose Guide beside Fuel and try Walk me through it. Previous and Stop leave you in control.
3. Choose **Partner view** below the card. Search **berat**. The personal weight action is hidden. Fuel remains readable.
4. Choose **Daily tip**. Tap Later, revisit Analytics, advance a day, then choose Don’t show again. Advance another day. Fuel remains available.
5. Try **Offline tip** and Retry connection, then open Fuel. The suggestion retires. **Empty Fuel** explains what’s needed. Reset restarts the current scenario.

**Targets to measure.** Find Fuel unaided within 15 seconds from the signed-in header using either language. Zero search queries persisted, zero unavailable actions offered, at most one suggestion per signed-in person per local day across devices. Record time and task outcome only with consent.

**Observed.** The browser simulation and current baseline suite passed the checks listed in [acceptance](acceptance-tests.md). No human timing, production implementation or multi-device verification is claimed.
