# Discovery journeys

**Current.** Wheel → ⋯ → Show me how → filter guide cards → quick tip or existing walkthrough. “Petrol” can surface Shops. Fuel itself is reached from Ledger → Analytics → Fuel. The weight tour can lead to a real user-confirmed entry.

**Proposed.** A destination and its guide share one ID. Availability is checked both before display and on activation.

```mermaid
flowchart TD
 A[Signed-in page] -->|Search or Ctrl+K| B[Search features]
 A -->|Wheel menu| C[Show me how]
 C --> D[Available results]
 B --> D
 D -->|No exact hits| E{Close match?}
 E -->|Yes| F[Did you mean]
 E -->|No| G[Clear search]
 G --> D
 F -->|Choose explicitly| H[Check availability]
 D -->|Guide| I[Fuel analytics guide]
 I -->|Walk me through it| J[Find Fuel]
 J -->|Stop| I
 J -->|Finish| H
 D -->|Open| H
 I -->|Open| H
 H -->|Unavailable| D
 H -->|Allowed| K[Fuel analytics]
 K -->|Back| L[Restore search or guide]
```

```mermaid
flowchart LR
 A[Analytics] --> B{Eligible and confirmed?}
 B -->|No| C[Ordinary Analytics]
 B -->|Yes| D{Won daily claim?}
 D -->|No or offline| C
 D -->|Yes| E[Inline Fuel tip]
 E -->|Later| F[Quiet today]
 E -->|Never| G[Retired]
 E -->|Open and render| G
```

|Trigger and screen|Visible result and validation|Data read or written|Next and recovery|
|---|---|---|---|
|Search features or Show me how|Focused labelled search. Shared guide has no chapter tint.|Static eligible metadata only|Type or select. Close restores opener. Ctrl+K never interrupts a modal or composing editor.|
|Search in English or Malay|Count, matching rows and separate Guide buttons. No hits offers explicit approximate choices or Clear.|Local text in memory only|Enter opens first direct hit. No auto-launch for a typo. Escape clears then closes. Retain query on return.|
|Open Guide|Explain purpose, requirements and destination. No unavailable actions.|Read live context again|Open, Back or start Find Fuel. Previous and Stop preserve origin.|
|Find Fuel|Two steps through Ledger and Analytics. No writes to financial records.|Existing tour state only|Open Fuel or stop. If a target disappears, stop safely and restore guide.|
|Fuel analytics|Render existing route. Without fills, explain Setel import. Partner controls remain view only.|Existing Ledger reader. Successful own adoption can retire tip.|Offer Back to source. Never import or classify automatically on selection.|
|Analytics, eligible owner|At most one inline suggestion after successful reservation. No blocking sheet.|Read own discovery flags, claim local date once|Later hides for today. Day change rechecks. Don’t show again persists suppression. Ordinary link stays.|
|Offline or failed preference save|No unclaimed tip. Static search still works. Dismissal stays hidden locally with failed sync notice.|No false acknowledgement. Retry for same signed-in owner only.|Reconnect and re-evaluate. Offline tip scenario simulates this retry, not actual network access.|
|For changes, sign-out or another login|Re-filter on For changes. On logout close results and clear query, timers and draft state.|No partner writes or cross-account history|Restore normal navigation. Reopen with fresh eligibility.|

The demo uses a simulated day and memory only. Reset, scenario switch or reload starts a new run. Production keeps the daily claim across reloads. Detailed storage and backward compatibility live in [architecture](architecture.md).
