# 03 · Journeys and state transitions

## Current

Ledger → wheel → Meals → choose a slot, set and portions → Add to breakfast → Logged today. The wheel is a menu and does not offer a task return. Grow has its own Quick log. Dearly and Grow can open the health check-in. Regular meal rows currently have Delete and no general portion editor. Adding another plate creates another meal.

## Proposed

```mermaid
flowchart TD
 A[Any journal] --> Q[Quick Add]
 Q -->|Cancel| A
 Q -->|Choose action| P{Allowed and draft safe?}
 P -->|No| X[Keep current work]
 P -->|Yes| F[Existing journal form]
 Q -->|Review breakfast| D[Editable suggested plate]
 Q -->|Not today| Q
 D --> F
 F -->|Cancel| Q
 F -->|Explicit Save| V{Valid and distinct?}
 V -->|Invalid| F
 V -->|Possible match| C[Review possible duplicate]
 C -->|Keep existing| F
 C -->|Confirm separate| W[Submit once]
 V -->|Yes| W
 W -->|Rejected| R[Keep draft and Retry]
 R --> F
 W -->|Acknowledged| L[Saved row in owning journal]
 L -->|Stay| L
 L -->|Back to Ledger| A
```

```mermaid
flowchart TD
 A[Dearly or app-wide Today] --> B[Day Review]
 B -->|Read self and date| C{Source ready?}
 C -->|No| D[Unavailable or loading]
 D -->|Retry| B
 C -->|Yes| E[Existing rows and relevant prompts]
 E -->|Edit breakfast| F[Edit meal]
 F -->|Cancel| E
 F -->|Save same ID| G[Recalculate views]
 G --> E
 E -->|Skip| E
 E -->|Open| H[Health check-in or workout]
 H -->|Return| B
 E --> I[Finish review]
 D --> I
 I --> A
```

## State contract

|Trigger and screen|Visible response and validation|Read or write|Next and recovery|
|---|---|---|---|
|Quick Add from any journal|Up to three frequent shortcuts, remaining actions and at most one breakfast suggestion. Hide inaccessible actions.|Read current self, viewed person, date and eligible history.|Cancel or Escape restores opener. Recheck on selection. Never replace a busy form.|
|Review breakfast|Editable slot, quantities and live total. Show the source of the suggestion.|Read current shared set and foods plus self-only previous portions. No new record.|Add to Meals requires positive food quantity. Cancel returns to picker.|
|Not today|Hide suggestion for the day. Two distinct dismissed days within a week pause it for seven days.|Only local owner-scoped dismissal dates. No saved meal.|Next day re-evaluates, manual entry remains.|
|Meal submit|Validate slot, grams, date and person. Disable repeat submits. Distinguish pending from saved.|One allocated meals ID per operation.|Definite rejection retains plate and offers Retry. Unknown outcome requires reconciliation before another attempt.|
|Possible duplicate|Explain the existing match. A separate meal or expense needs explicit confirmation.|Compare self/day/source fields. No auto-merge or automatic delete.|Cancel leaves original untouched. Editing inputs invalidates the confirmation.|
|Logged today|Exactly one row and derived kcal after one save.|Owning snapshots supply the row. No copied daily log.|Stay or use Back to Ledger. Return is never forced.|
|Weight|30–250 kg for a measurement. Preserve same-day mood, note and run.|Existing person/date entry only.|Use existing entry editor when appropriate. No profile measurement gate.|
|Expense|User can pick recent merchant. Require positive amount, merchant and payment method.|Existing manual purchase stamped with self. No payment on suggestion tap.|Confirm in Ledger. Missing account opens existing wallet setup. On uncertain result inspect Recent before retry.|
|Shopping item|Shared label. Check blank input and existing matches.|Stocky creates one shared list row. No purchase or stock change.|Explain an existing item. Never claim it as personal history.|
|Workout|Offer eligible planned session. Require actual activity details and recheck session availability.|Existing workouts writer only after Save.|Cancel leaves schedule alone. Already matched sessions require review.|
|Day Review|Own records and up to two relevant prompts. Show actual totals, no guessed zeros. Suppress prompts from failed sources.|Existing day readers plus scoped Ledger data. No summary document.|Skip hides one question for this review. Finish and Back leave all unfilled items unchanged.|
|Edit meal|Use logged portions, never the newly learned values. Save changes only after validation.|Update the same ID and revision. Recompute totals and mark earlier food confirmation stale.|Cancel preserves prior values. Remote change keeps draft and prompts comparison.|
|Health check-in|Existing sheet. Zero water is distinct from blank. Keep is the safe choice when clearing.|Existing healthDays, optional burn and first-week rules only.|Return to Review with refreshed data. Preserve the existing conflict and retry flows.|
|Quiet day or Meals unavailable|Ready with zero entries is a valid quiet day. Unknown source gets an explanatory state and Retry.|No default values or synthetic records.|Review the other available sections or finish now.|
|Partner view or login change|Only shared shopping action while viewing a partner in this picker. Self-only Review hidden.|No partner reads for recommendations or personal writes.|Return For to self. On sign-out discard stale callbacks, forms, review and transient origin.|
|Midnight or reload|An open draft keeps its displayed date. Revalidate before saving. Next fresh Review uses local today.|Keep source records. Review skips are temporary.|Reopen from the dashboard. No auto-resubmission or background completion.|

The [prototype](prototype.html) expands the editor within the review journey and uses compact stand-ins for the owning forms. Its scenario controls reset or advance synthetic state. Production must use the existing journal forms and routes described in [architecture](architecture.md).
