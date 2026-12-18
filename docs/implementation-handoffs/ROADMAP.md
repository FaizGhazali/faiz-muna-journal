# Our Journal • Delivery map

17 December 2026 · [main e8c1716](https://github.com/FaizGhazali/faiz-muna-journal/tree/e8c171621035498b70a5ecd35c831b5c7bd9c4b8) · [Approved register d4fc6de](https://github.com/FaizGhazali/faiz-muna-journal/blob/d4fc6de5b2c1d97f2ef55a9cfb3bac3ed00a9d58/docs/project-readiness.md) from docs/project-readiness, absent on target. The register fixes outcomes and within-feature priorities. Cross-feature sequencing and edges below are recommendations. Current components are starting points, not delivery claims.

```mermaid
flowchart LR
 A[01 Onboarding] -. personal hints .-> B[02 Today]
 D[04 Registry] --> E[04 Explore then search then tips]
 D --> C[03 Quick Add then Review then repeats]
 D --> B
 B -. review entry .-> C
 R[07 Ownership and risk audit] --> C
 R --> I[07 Linked writes]
 R --> F[05 Engine and reflection]
 C -. coverage .-> F
 F --> G[06 History and progress]
 B -. resurfacing .-> G
 C -. habit evidence .-> G
```

Solid arrows indicate proposed prerequisites for the linked slice. Dotted arrows improve it. Dearly can host Review before Today. Existing records already support early insights.

|Recommended order and outcome|Existing building blocks → gap and prerequisites|Evidence to accept|Handoff / implemented / verified here|
|---|---|---|---|
|1 · [01 Onboarding](01-onboarding/README.md) · reach a first expense|setup.js, prefs.js, owner.js → remove two-person measurements, guard incomplete readers and resolve identity before routing. Independent of 02–07.|Both identities save alone under checked-in rules, skip reaches all five, legacy data unchanged, timed first task.|Prepared / yes (888fb66) / current suite only|
|2 · [07 Integration](07-integration/README.md) · correct linked effects safely|Baseline joins, Ledger and Stocky handoffs and linked receipt effects → audit remaining owners and risk. Derive automatically, offer Automatic, Ask me or Never with remembered consent for reversible actions. Require explicit confirmation for money, ambiguity or destructive changes. Settle shared choices before enabling automation.|Retry a receipt with stable operation IDs and per-effect outcomes. Review possible duplicates. Confirm payment and amount. Undo leaves later edits and unmatched items intact.|Prompt skipped (owner, 17 Dec 2026) / receipts slice yes / demo + tests only|
|3 · [04 Discovery](04-discovery/README.md) · find by intent|JOURNALS, shell/tour.js, logic/search.js → registry of stable IDs, purpose, aliases, destinations, guides, availability and actions first. Then Explore in Show me how, English/Malay mobile search and Ctrl+K, then contextual tips.|Minyak and petrol reach the same Fuel view as its guide. Unavailable actions hidden. At most one tip daily, none after adoption or permanent dismissal.|Prepared / registry, guide and search 7c0fc82, tips off / baseline tests only|
|4 · [02 Today](02-today/README.md) · choose one next action|logic/suggest.js, shell/board.js, Calendar → reuse registry links, per-person opening choice, greeting/date, one dismissible priority with Later, upcoming events, shortcuts, up to three initial favourites and safe shared updates. Preserve Grow Today.|Overdue then imminent before plans, goals and optional items. Paid bill disappears. Quiet day stays quiet. No private text or partner layout change.|Prepared / yes e8c1716 / unit suite and prototype only|
|5 · [03 Daily logging](03-daily-logging/README.md) · finish a day easily|Grow Quick log, checkin.js, returnto.js and existing forms → universal picker with three frequent shortcuts, Day Review from Today or Dearly, then editable repeats from personal history. Use 07 before proposed writes.|From Ledger log breakfast, return, edit once in Review, verify one meal and recalculated totals. Skip unknown gaps. Dismiss repeatedly to reduce suggestions. Confirm before writing.|Prepared / in progress locally / prototype and existing calculations only|
|6 · [05 Insights](05-insights/README.md) · understand a change|logic/baseline.js, spending trends and Dearly → deterministic shared evidence and ranking, archived Sunday Weekly Reflection with opt-in sharing and contextual explanations, dismissal and category controls. Stage cross-journal work from payday commitments to validated matches.|Expose source, periods, counts and gaps. Suppress weak comparisons, label estimates, avoid causal language, deduplicate and exclude unshared diary content.|Built and shipped 17 Dec 2026 (see CLAUDE.md, Insights)|
|7 · [06 Retention](06-retention/README.md) · resume after a break|Grow habits, Dearly and Calendar → use 05 evidence for chosen identities, rolling planned vs completed actions with rest, monthly chapters and Year in Review, meaningful firsts and anniversaries.|Two weeks away requires no catch-up. Hidden memories stay hidden, reminders optional, export preserved. No compulsory streaks, guilt or partner rankings.|Built and shipped 18 Dec 2026 (see CLAUDE.md, Retention)|

Ship small slices separately when authorised. Start the 07 audit before broadening writes, defer individual integrations until their owners are clear. Reuse 04 destinations before multiplying shortcuts. Separate weekly evidence from monthly storytelling. Track meaningful actions and returns without recording content. 08 deferred, 09 and 10 open. No recovery programme, public access, commercial design or pricing decision here.

All requested 01–06 packages are prepared. The owner handled 07 separately. Recheck checkout and register before implementation. Advance implementation and verification independently against actual change and test records.
