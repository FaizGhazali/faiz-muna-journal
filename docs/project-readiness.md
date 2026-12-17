# Our Journal • Project readiness and product decisions

**Updated 17 December 2026 · 7 decisions made · 1 deferred · 2 open**

**Resume at 09 — Commercial architecture.** The next question is whether to keep one private household, test with isolated pilot households, or plan for self-service households. No approach has been selected. Return to 08 in a separate discussion.

This is the running record of product decisions for Faiz & Muna Journal. Use it alongside [implementation notes](../CLAUDE.md) and [regression evidence](design-review/README.md). The option letters refer to the original discussions. Each choice is restated below so the chat is unnecessary.

## Decision register

| ID | Decision | Status | Agreed direction |
|---|---|---|---|
| [01](#01-onboarding) | Onboarding | Decided · B + C | Start with a name, ask about goals optionally, introduce features in context. |
| [02](#02-today) | Dashboard | Decided · B + C | One next priority and a small set of personal cards on Today. |
| [03](#03-daily-logging) | Daily logging | Decided · A → C → B | Universal Quick Add, then Day Review, then repeat suggestions. |
| [04](#04-discovery) | Discoverability | Decided · B → C → A | One feature registry, then Explore, search and contextual discovery. |
| [05](#05-insights) | Insights | Decided · A + B, then C | Weekly Reflection and in-journal insights first. Add cross-journal insights gradually. |
| [06](#06-retention) | Retention | Decided · B + C, selective A | Identity, life history and meaningful milestones. |
| [07](#07-integration) | Integration | Decided · risk-based A + B + C | Automate derived results, configure reversible changes and confirm consequential writes. |
| [08](#08-data-reliability) | Data reliability | **Deferred** | Revisit later. No selection, scope or implementation priority agreed. |
| [09](#09-commercial-architecture) | Commercial architecture | **Open · next** | Decide who can use the app and how households stay separate. |
| [10](#10-monetisation) | Monetisation | Open | No pricing or business model selected. |

**Delivery status.** “Decided” records product direction. This review delivered documentation only. Some building blocks already exist. The seven complete proposals have no implementation or verification claim here. The sequences above apply within each topic. The overall build order is still open.

## Readiness at the last review

The 16–17 December review used different criteria for each score. These are historical judgements. We have no new adoption, retention or payment evidence to revise them.

| Assessment | Score | Interpretation |
|---|---:|---|
| Commercial readiness | 53/100 | The weakest overall assessment. Can another couple get started, return and find enough value to pay? |
| Personal value | 74/100 | How useful the journal was to its original household at the time of review. |
| Ease of use | 83/100 | Lowest of the ten experience dimensions. Watch for repeated input and tasks requiring explanation. |
| UI consistency | 88/100 | Above the 85 target after regression fixes. Keep the existing visual language. |
| Broader experience | 88.8/100 | Mean of ten experience ratings using the earlier pass-three consistency score. |

At [reviewed main commit ddd9ef9](https://github.com/FaizGhazali/faiz-muna-journal/tree/ddd9ef96680d653ae9243a3421f4e111ce1f520a), the app serves one household. The [design coverage](design-coverage.md) and [regression report](design-review/README.md) document the earlier work. The review reported 530 passing app tests, 75/75 Firestore rules checks and 96 demo layout comparisons. Those results predate this document.

**Keep the design freeze.** Preserve the paper style, indigo actions, day and night themes, accessible 44 px controls, keyboard navigation, five wheel slots and shared Calendar. Preserve existing journal dashboards. A proposed app-wide Today screen must stay distinct from Grow’s Today tab. Keep working features available to existing users.

**Evidence to collect.** The earlier review recommended 30 days of household use. Record where someone abandons a task, repeats data entry, asks for help or doubts a save. Capture the task, device, obstacle, frequency and outcome without copying private content. Check whether another couple can complete a first task unaided in a safe demo before drawing commercial conclusions.

## 01 Onboarding

**User outcome.** Someone who wants to manage money can record a first expense without providing two sets of body measurements.

- Require only the user's name for initial profile setup. Partner details and purpose selection are optional. Let each partner choose and change preferences independently.
- Use selected interests to prioritise suggestions. Keep all journals available, offer Skip and introduce each feature on first use. Avoid mandatory tutorials and completion percentages.
- Ask for health fields only when a feature needs them. Keep existing profiles intact. Authentication and partner invitations belong to decision 09.

**Starting point.** [First-run setup](../public/shell/setup.js) currently collects both profiles and creates two starting weight records. Review consumers of those fields before making them optional. Missing values must never create invented weights or zero measurements.

**Check.** Skip purposes, open Ledger and save an expense. Later open Grow and supply only the missing details required for the selected action. Aim for a useful first result within 60 seconds.

## 02 Today

**User outcome.** Opening the app answers “What deserves my attention now?”

- Show the date and greeting, one dismissible priority, upcoming Calendar events, personal shortcuts, up to three favourite cards initially and relevant shared updates.
- Prefer overdue commitments, then imminent events, scheduled plans, personal goals and optional suggestions. Allow Later, dismissal and a quiet state when nothing needs attention.
- Let each partner choose their opening page and rearrange cards independently. Keep the five-slot wheel. Reuse [Next Move](../public/logic/suggest.js) and [arrangeable cards](../public/shell/board.js) where appropriate.

**Check.** A bill due today appears ahead of an optional suggestion. Once the bill is paid it stops appearing as due. A partner's layout remains unchanged. Private journal content never appears in shared updates.

## 03 Daily logging

**User outcome.** Capture routine items quickly and finish the day without searching every journal.

1. **A — Universal Quick Add.** Offer common actions from any journal, with three frequent shortcuts. Open the existing form for each action and preserve the way back.
2. **C — Day Review.** Open from Today or Dearly. Read existing entries, show only relevant gaps and allow editing, skipping or finishing with incomplete records. Reuse [the health check-in](../public/features/grow/checkin.js). A missing record does not prove a missed activity.
3. **B — Intelligent repeats.** Use personal history and existing meal sets, portions, merchant suggestions and scheduled workouts to prepare editable suggestions. Require confirmation before creating records. Reduce suggestions after repeated dismissal.

**Test targets, still unmeasured.** Under 5 seconds for weight, repeat breakfast or a shopping item, under 10 seconds for an expense, under 60 seconds for Day Review and under 2 minutes for routine daily logging. Exclude time spent intentionally writing.

**Check.** Log breakfast from Ledger, return to Ledger and open Day Review. Exactly one breakfast appears. Editing it updates the original meal and derived totals.

## 04 Discovery

**User outcome.** Find a capability by describing the task in English or Malay, even without knowing the journal name.

1. Define one feature registry with a stable ID, title, journal, purpose, aliases, destination, actions, guide, availability and discovery conditions. Reuse it for onboarding and Quick Add where relevant.
2. **B — Explore and Learn.** Extend [Show me how](../public/shell/tour.js) in its existing location with direct links, requirements, short explanations and interactive walkthroughs.
3. **C — Universal search.** Add mobile search in top navigation and Ctrl + K on desktop. Support synonyms and approximate matches. Start with feature names, actions and guides. Respect access restrictions.
4. **A — Contextual discovery.** Offer at most one relevant discovery tip per day. Stop when adopted or permanently dismissed. Avoid blocking pop-ups.

**Check.** “Minyak” and “petrol” both find Fuel analytics. The guide and search open the same destination. Unavailable actions remain hidden.

## 05 Insights

**User outcome.** Understand what changed, see the supporting records and choose a useful next action.

- Build a shared Insights Engine that checks data quality, ranks relevance and avoids repeating the same observation. Prefer deterministic calculations. Keep the source records authoritative.
- **A — Weekly Reflection.** Offer an archived Sunday summary of progress, spending, meals and memories, with optional planning for next week. Include positive changes. Make partner sharing explicit.
- **B — Contextual insights.** Surface relevant changes in the owning journal and selectively on Today. Offer “How we calculated this”, source records, dismissal and category preferences.
- **C — Cross-journal insights.** Start with straightforward calculations such as commitments before payday. Validate coverage and matching before attempting meal costs or relationships between exercise and mood.

**Check.** Show the date range, comparable periods, sample size and relevant gaps. Missing days stay unknown. Label projections and estimates. Avoid causal claims from correlations. Suppress a comparison when the evidence is insufficient. Never include private diary text in a partner's summary without permission.

## 06 Retention

**User outcome.** See progress over time and return comfortably after a break.

- **B — Identity-based growth.** Grow owns user-defined identities and their chosen behaviours. Show completed versus planned actions over rolling periods. Respect rest days. Describe behaviour without judging character.
- **C — Life history.** Dearly owns memories, monthly chapters and Year in Review. Calendar supports revisiting dates. Today can surface selected memories and milestones. Let people hide sensitive memories and opt out of reminders.
- **Selective A — Achievements.** Recognise meaningful firsts, personal records and anniversaries. Exclude compulsory streaks, points, artificial login rewards, partner leaderboards and guilt-based notifications.
- Use the Insights Engine for supporting evidence. Keep the weekly summary in 05 distinct from a monthly chapter. Preserve ownership and the ability to export memories. Detailed recovery design remains open under 08.

**Check.** Return after a two-week break and continue from today without backfilling, losing earlier progress or being confronted by accumulated warnings. A hidden memory stays out of resurfaced content.

**Evaluation.** Track meaningful weekly actions, engagement with Weekly Reflection and return after a break. Day 7, 30 and 90 retention are future pilot measures. A two-person household cannot establish commercial demand.

## 07 Integration

**User outcome.** Enter information once, understand where it went and correct a mistake without damaging unrelated records.

| Consequence | Default | Examples |
|---|---|---|
| Low · derived information | Automatic | Meals and workouts feed Baseline. Bills appear on Calendar. Today and insights read current records. |
| Medium · reversible changes | Ask initially or follow a safe configured preference | Deduct linked ingredients, update inventory, complete matching shopping items or match an unambiguous workout. |
| High · money, ambiguous matches or destructive actions | Explicit confirmation | Create a Ledger transaction, resolve a possible duplicate or overwrite a later edit. |

**Controls.** For eligible optional actions offer Automatic, Ask me or Never, with Remember my choice. High-risk confirmations take precedence. Apply permissions before any cross-journal operation. Resolve shared settings explicitly so one partner's preference cannot silently override the other's choices.

**Example workflow.** After receipt review, update Pricebook from verified lines. Ask before changing stock or completing matched shopping items. Confirm the amount and payment method before recording a Ledger expense. Leave unmatched items alone. A scan with the same merchant, date and amount should prompt a duplicate review, since two legitimate purchases can match.

**Engineering sequence**

1. Audit existing integrations and their owners. Preserve existing behaviour during migration unless a change is agreed.
2. Define what each journal owns and which results are derived. Reuse existing forms, validation and business logic. Avoid redundant copies and circular updates.
3. Give each linked operation a stable identifier. Retries must not create a second effect. Record which changes succeeded or failed.
4. Add a connected activity history under Settings, with review and safe undo. Reverse only effects attributable to that operation. Flag later edits for review and keep partial failures visible.
5. Add eligible preferences and extend to further workflows incrementally.

**Check.** Apply a receipt, retry it, edit one inventory item independently and undo the receipt. The retry creates no duplicate. Undo preserves unrelated shopping items and flags the later edit. Removing a pregnancy meal grocery group must likewise preserve pre-existing items.

## 08 Data reliability

**Deferred by the owner on 17 December 2026.** No option was accepted. The suggested A + B + C plan, backup schedules and proposed implementation priority remain undecided. The linked-operation safeguards in 07 still belong to that decision.

Keep these observations for the later conversation.

- **Observed in the earlier review.** An immediate refusal retained the typed input. A weight queued offline and refused after reconnecting displayed a warning but required retyping.
- **Unverified.** Cold start on a real offline phone after a successful online visit. [Startup](../public/app.js) requests Firebase configuration and [the service worker](../public/sw.js) bypasses reserved hosting routes. Offline use in an already-open session does not establish cold-start behaviour.
- **Unverified.** Complete backup coverage and restoration in isolation, including attachments. Existing backup functionality alone cannot establish recoverability.

When reopened, compare targeted save recovery, broader offline support and long-term backup and restoration. Keep findings separate from proposed remedies.

## 09 Commercial architecture

**Next discussion.** Current [access rules](../firestore.rules) are scoped to one household. The public demo uses sample data. Neither proves that independent households can use the service safely.

Compare three directions before choosing a rollout.

1. Keep the application private while gathering household evidence.
2. Run an invitation-only pilot with isolated households.
3. Build self-service household creation, membership and partner invitations.

Resolve data separation, private versus shared records, joining and leaving, migration of the existing household and evidence needed before inviting people to use real data. No change to sign-in or permissions has been authorised by these decisions.

## 10 Monetisation

**Open.** Revisit after deciding the intended audience and evaluating independent first use and return behaviour. Earlier willingness-to-pay estimates were hypothetical. No price, subscription, entitlement or paid feature has been agreed.

## Keeping this reference current

- Update the decision row and the detailed section together. Record the date and reason when a decision changes. Keep unresolved matters explicit.
- Track delivery separately for each implemented part. Record the commit, relevant tests, device or environment, actual result and remaining gaps. Link deployment evidence separately when available.
- Keep [implementation notes](../CLAUDE.md) accurate for shipped behaviour. Preserve historical evidence in the [design review](design-review/README.md). Revisit scores only with a dated assessment using comparable criteria.
- For the next usability review, check real household workflows privately, including statement import, Android receipt scanning, OneDrive, the widget and Dearly's writer. Observe first use on a phone, including focus, touch targets, screen-reader announcements and error recovery.

| Date | Change | Delivery evidence |
|---|---|---|
| 17 Dec 2026 | Recorded decisions 01–07, deferred 08 and left 09–10 open. | Documentation only. No new application tests or release. |
