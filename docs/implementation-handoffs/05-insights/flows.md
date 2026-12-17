# 05 · Journeys

**Existing.** Dearly’s Reflect card offers Another or a day in Mood history. Grow Health → Baseline shows rolling measurements. Ledger Analytics and Calendar already surface bills and spending. These paths stay available.

**Proposed.** Dearly → Weekly Reflection is the full record of a week. Journal cards and Today are selective entry points.

```mermaid
flowchart TD
 A[Sunday or Archive] --> B[Weekly Reflection]
 B --> C{Source state}
 C -->|Unavailable| D[Retry one source]
 D --> B
 C -->|Insufficient| E[Counts and gaps only]
 C -->|Eligible| F[Comparison]
 F --> G[How we calculated this]
 E --> G
 G --> H[Source records]
 H -->|Source edited| B
 B --> I[Plan next week]
 B --> J[Choose what to share]
 J --> K[Preview for Lina]
 K -->|Confirm| L[Shared with Lina]
 K -->|Edit selection| J
 L --> M[Stop sharing?]
 M -->|Keep| L
 M -->|Confirm| N[Nothing shared]
```

|Trigger and screen|Visible response and validation|Read or write|Next and recovery|
|---|---|---|---|
|Dearly or Today → Weekly Reflection|Name and seven closed local dates. Preserve cards with sufficient data.|Read own available sources, category choices and date window.|Archive, details, plan or sharing. No automatic posting.|
|Archive → earlier Sunday|Rebuild for selected week. Label unavailable coverage. No current-week plans or sharing on historical pages.|Read source rows for that period only.|Back restores archive. Reload defaults to latest edition.|
|How we calculated this|Show method, both periods, sample size and missing dates. Sparse week shows no delta.|Read projection and scoped references.|Source records → owner view. Return recomputes from latest confirmed data.|
|Health unavailable|No invented zero, comparison or stale advice.|Retry failed reader only.|Keep other sections usable. Retry remains available on another failure.|
|Plan next week|Calendar editor. Require title and valid date. Warn about household visibility.|Existing Calendar writer on explicit Save only.|Cancel writes nothing. Edit the same event. Keep draft on rejection.|
|Choose what to share|Nothing preselected. Only visible eligible totals allowed.|Selection in memory.|Require at least one. Cancel leaves any previous share intact.|
|Preview for Lina|Exact recipient, period and values. Revalidate before sharing.|One explicit confirmed snapshot, no raw sources.|Edit, cancel or confirm. Changed data requires new preview. Failure retains selection.|
|Shared with Lina|Recipient sees only selected snapshot values. No source links.|Read that sender’s confirmed share for this recipient.|Return to Amir. Stop sharing asks first, Keep by default. A stale offline copy cannot be remotely erased.|
|Today or Grow → Dismiss this insight|Hide same finding across contextual surfaces. Full reflection stays accessible.|Owner and period scoped dismissal.|A later eligible period can appear. Reset only in demo.|
|Preferences|Toggle categories. Hidden choices never implicitly withdraw a share.|Save only owner preferences. Cancel discards draft.|Restore focus. Failed save retains draft. Withdrawal remains available.|
|Ledger → Before payday|Label projection. Show upcoming unpaid commitments and dates.|Read bill occurrences. Payment happens only in Ledger.|A confirmed payment elsewhere refreshes amount. Never record money from Insights.|
|Logout, For or identity change|Remove previous personal views and callbacks immediately.|Clear temporary state and invalidate pending results.|Rebuild for authenticated self. No sharing to an absent partner.|

Escape follows the safe Back or Cancel path. Keep an existing task return. Scenario controls simulate account switches, correction, payment and connection recovery. They are excluded from production.
Existing profiles open with all categories available and nothing shared. When no records exist, show the period and a neutral empty state. Resume by refreshing the selected week. Discard unsaved selections on reload.
