# 02 · Today journeys

**Current route.** A bare launch can resume journal-page before identity is known. Otherwise journalView uses the phone’s wheel pick, initially Meals. Onboarding can open a chosen journal or the wheel. Grow Today offers Next Move inside Grow. Calendar and Ledger have their own views.

**Proposed route.** Preserve explicit destinations and the onboarding journey. Apply an opening preference once on an ordinary launch.

```mermaid
flowchart TD
 A[Signed-in launch] --> B{Explicit deep link?}
 B -->|Yes| C[Requested page after required setup]
 B -->|No| D{Just named?}
 D -->|Yes| E[Existing interest or wheel]
 D -->|No| F{Opening preference}
 F -->|Today| G[Today]
 F -->|Specific journal or Calendar| H[Existing destination]
 F -->|Resume or absent| I[Existing resume or wheel pick]
 H --> G
 I --> G
 G --> J{Required sources ready?}
 J -->|No| K[Loading or Retry]
 K --> J
 J -->|Yes| L{Eligible priority?}
 L -->|No| M[Quiet day]
 L -->|Yes| N[One priority]
 N -->|Later or Dismiss today| L
 N -->|Review in Ledger| O[Ledger]
 O -->|Explicit Paid| P[Shared paid tick]
 P -->|Confirmed snapshot| Q[Recompute silently]
 O -->|Back to Today| G
```

## State contract

|Screen and trigger|Visible result and validation|State read or written|Next and recovery|
|---|---|---|---|
|Launch or Today link|Date and self greeting. No partner view switch on Today.|Confirmed identity, own prefs, real launch hash|One initial route. Subsequent snapshot updates never redirect.|
|Today with outstanding bill|One amount, due label and Review in Ledger.|Current pay month, unpaid key, priority rules|Open the exact bill. No write on navigation. If stale, show its current state.|
|Later · 1 hour|Next eligible priority or quiet message.|Suppress this occurrence for self for an hour, bounded by local day|Re-evaluate on wake and expiry. Paid bills cannot reappear.|
|Dismiss today|Next eligible item, Calendar intact.|Hide the occurrence for self through local midnight|No payment, task completion, Grow skip or partner change.|
|Ledger → Paid|Amount and occurrence visible. User explicitly confirms a shared tick.|Existing Ledger writer and paid snapshot|Offer Back to Today. Failure keeps the row actionable after checking latest state. No automatic navigation.|
|Partner marks paid|Remove the matching candidate and update the household line.|Shared snapshot, no second write|If reviewing, show already paid. Keep unrelated edits.|
|Calendar → See all|Upcoming self or shared events with date/time. Quiet day can have no events.|Existing Calendar occurrences|Open shared Calendar. Back restores position. No copying or changing plans.|
|Shortcuts or Favourites|Show only available safe destinations.|Read own choices and source summaries|Open existing journal. Offer return without changing wheel selection.|
|My Today → Arrange|Edit opening, two distinct shortcuts, zero to three unique cards. Up/Down reorder.|Draft in memory. Save merged own fields only.|Duplicate shortcut keeps draft. Cancel or Escape discards draft. On failure keep typing and offer Retry.|
|Shared updates|Only an allowlisted shared change.|Read confirmed shared facts|Hide section when empty. Never place partner notes, diary text or health data here.|
|Offline or unknown|Explain unavailable source. Keep navigation and known information.|Read readiness flags only|Retry reads. Never describe missing data as a quiet day.|
|Quiet day|Calm message, shortcuts still usable.|All required sources ready and no eligible candidate|Refresh on clock, changes or return. No filler.|
|Switch login|Rebuild greeting, suppression and layout for new self.|Clear old memory, timers, callbacks, draft and return state|No previous account content during loading.|

**Demo controls** are outside the app. Sign in as changes the simulated actor and opens Today for comparison. Reopen applies that actor’s opening choice. Resume uses a sample Meals dashboard. Advance 1 hour moves 10 am to 11 am. Partner marks paid injects a shared update. Reset, reload or scenario selection resets all sample state. The real application keeps saved preferences across visits.
