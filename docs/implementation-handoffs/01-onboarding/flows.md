# 01 • Journeys

## Current path

```mermaid
flowchart TD
 A[Password sign-in] --> B{New password needed?}
 B -->|Yes| C[Choose password]
 C --> D{config/people}
 B -->|No| D
 D -->|Present| E[Open existing view]
 D -->|Cached absence| F[Wait]
 D -->|Confirmed absence| G[Two names and two health profiles]
 G --> H[Shared config and two weight writes]
 H -->|Checked-in rules| I[Batch denied]
 H -->|Permissive dev rules| E
```

## Recommended path

```mermaid
flowchart TD
 A[After password gate] --> B{Self has a valid name?}
 B -->|Unknown| C[Wait or retry reads]
 C --> B
 B -->|Yes| D[Resume existing view]
 B -->|Confirmed no| E[What should we call you?]
 E --> F[Where shall we start?]
 F -->|Back| E
 F --> G[Save only my profile and interest]
 G -->|Rejected| H[Keep choices and offer Retry]
 H --> G
 G -->|Confirmed| I{Destination}
 I -->|Requested link| D
 I -->|Skip| J[Journals]
 I -->|Finance| K[Ledger]
 I -->|Other interest| L[Chosen journal]
 J --> K
 K -->|No account| M[Start with your card]
 M --> N[Add spending]
 K -->|Account ready| N
 N --> O[Recent]
 J --> P[Grow then Health]
 P --> Q{View BMI}
 Q -->|Missing weight| R[Log weight]
 R --> P
 Q -->|Only height missing| S[Height]
 S -->|Cancel or save| P
 Q -->|Complete| T[Show BMI]
```

## State contract

All writes below are scoped to authenticated self except existing shared wallet creation. Navigation alone has no business write. Implementation and field definitions are in [architecture](architecture.md).

|Trigger and screen|Visible response and validation|Read or write|Destination and recovery|
|---|---|---|---|
|Password gate clears|Loading while identity is uncertain|Read config and both fixed slots|Resolve on confirmed data. Retry unavailable reads. Existing name bypasses setup even with no interest.|
|What should we call you? → Continue|Reject whitespace, show hint and focus name|Memory draft only|Where shall we start? Back or Escape restores typing. Sign-out clears it.|
|Where shall we start? → choose or Skip|One pressed tile, tap again clears. Skip ignores any selection. Disable submission while pending.|Merge own name and interest together|Open chosen journal or Journals on acknowledgement. A pending explicit link takes priority.|
|Save rejected|Inline message and Retry, retain name and selection|No successful change. Reconcile before resubmit.|Retry same target or Back to edit. Reload before confirmed save rechecks server, unsaved memory may be lost.|
|Journals|Five choices and separate Calendar, no mandatory tour|Read available destinations|Open any chapter. Production uses wheel over current dashboard. Return by menu.|
|Ledger with no account|Start with your card. Pick Cash, supply wallet name.|Existing shared ledgerAccounts creation with explicit owner|Add spending after confirmation. Back leaves it empty. Existing account skips this.|
|Add spending → Save|Positive RM amount, Where, valid day and selected payment method|One manual purchase, signed-in spender|Recent confirms once. Edit in place, Cancel retains original. Existing error path retains typing.|
|Health → Log weight|Ask only for weight for this task. Reject 0 or out of range.|Own dated entry only on Save weight|Health, then View BMI. Cancel leaves unknown weight. Existing weight skips this step.|
|View BMI|Show missing height alone when weight exists. Reject blank, zero or invalid cm.|Read latest own weight, merge own cm on Save height|Health shows BMI. Cancel returns without changing height. A saved weight remains. Edit height reopens the field.|
|For… → My preferences|Own name and optional interest. Other person shows View only.|Read self prefs. Save changed fields only.|Return to opener with confirmation. Switch For without switching writer. Cancel or Escape discards draft.|
|Sign out or change identity|Clear previous roster and drafts|Unsubscribe and invalidate pending responses|Fresh password gate and resolution. Partner joining later gets their own name step.|

On first use use the relevant empty state to explain the next action. No forced tutorials. Preserve working deep links and the existing way back across tasks. The offline [prototype](prototype.html) begins after authentication, uses a compact menu and focused form subsets, and resets on reload. Its demo scenario selector deliberately replaces all local state.
