# 06 · Journeys

**Today’s app.** Grow’s Habits wheel and list update daily ticks. Calendar uses them for daily stamps. Dearly offers On this day, filters and individual reading. Mood offers reflections. Household backup includes diary entries. None of these establishes a user-defined identity or a universal hide preference.

**Proposed.** Keep existing destinations. The demo’s top buttons switch between compact previews. Production uses existing navigation.

~~~mermaid
flowchart TD
 G[Grow · Habits] --> I{Identity chosen?}
 I -->|No| E[Choose an identity or skip]
 E -->|Save rejected| E
 E -->|Saved| P[Who I’m becoming]
 I -->|Yes| P
 P --> L[Log today or rest]
 L --> P
 P --> H[How we calculated this]
 P --> M[Milestones]
 D[Dearly] --> Y[Year in Review]
 Y --> C[Monthly chapter]
 C --> R[Memory]
 M --> R
 R --> K[Calendar]
 K --> R
 R --> X[Hide from lookbacks]
 X --> S[Reminders and hidden memories]
 S -->|Deliberately open date| R
 S --> T{Reminders enabled?}
 T -->|Eligible and visible| A[Today suggestion]
 T -->|No| B[Ordinary Today]
~~~

|Trigger and screen|Result and validation|Read or write|Next and recovery|
|---|---|---|---|
|Existing or first-time user opens Grow|No forced setup. Offer existing own habits. If empty, open current Add habit or skip.|Read self settings and habits.|Cancel returns unchanged. No synthetic accounts or default goals.|
|Choose an identity or Edit identity|Trim name and require an eligible habit. Explain household readability.|Save only the identity field.|On failure keep values and Retry. Edit links a different history without moving ticks.|
|Two weeks away → Who I’m becoming|Open on today. No backlog or inferred failure.|Read actual plan and logs.|Select 7 or 28 days. History unavailable offers Retry without clearing valid data.|
|Log or Rest today|One action for this date. Rest excludes it from the plan.|Use existing habit writer for done, skipped or clear.|Undo only own unchanged choice. Handle a conflict by refreshing.|
|How we calculated this|Dated log states and plan size. No percentage when nothing was scheduled.|Read covered period.|Back restores selected period. Recalculate after edits.|
|Milestones → Recorded dates|Only supported firsts and best periods. Visible anniversary opens original.|Read evidence only.|No valid evidence gives a neutral empty state.|
|Dearly → Year in Review → chapter|Only covered months with visible entries. Current year is partial.|Read visible live records.|Open Memory then Calendar. Back returns to date or chapter. If removed, refresh.|
|Hide from lookbacks|Explain scope. Immediately suppress that ID including derived cards.|Persist own hidden selection.|On rejection keep session suppression and offer Retry with clear sync warning. No deletion.|
|Reminders and hidden memories|Explicit date opens original. Show again restores eligibility.|Write only chosen change.|Pending unhide stays suppressed. Back cancels without changes.|
|Turn reminders on or off|Optional Today card only when allowed. Dismiss for today suppresses repeat.|Save own choice. Keep dismissal scoped to date and owner.|Opt-out clears card immediately. Deliberate history remains available.|
|Export memories|Explain household scope. Demo uses a local sample.|Existing export reads originals including hidden entries.|Cancel or download failure leaves journal intact.|
|For change, logout or resume|Clear personal views on identity change. Recheck day and coverage on resume.|Invalidate stale callbacks. No writes on open.|Same owner resumes current context. New session starts on current date.|

Keyboard activation follows visual order. Escape follows Back or Cancel. Preserve existing return origins. Never put a sensitive title in a navigation label, error or reminder notification.
