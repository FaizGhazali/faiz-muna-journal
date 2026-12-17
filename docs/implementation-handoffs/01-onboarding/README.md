# 01 • A name, then something useful

[Try the offline prototype](prototype.html) · [Copy the Claude Code prompt](CLAUDE-PROMPT.md) · [Roadmap](../ROADMAP.md) · [Flows](flows.md) · [Architecture](architecture.md) · [Acceptance and evidence](acceptance-tests.md)

**Prepared for review.** A person trying to record lunch is currently asked for two sets of health details. Even if supplied, the starting weights conflict with the checked-in ownership rules.

After the existing sign-in and password step, ask for the signed-in person's name. Offer one optional interest as a shortcut. Skip opens the five journals. Explain each journal where it is used. A partner can add their own details later through their own existing account. Both can still read household data. Existing named profiles go straight through.

**Recommendation.** Save the new fields in each person's existing preferences, leaving shared legacy profiles untouched. This requires checking every screen that assumes height exists and keeping a compatible reader during rollback. Keep all dashboards, Calendar, the wheel, paper themes and forms. No invitations, public registration, new Today, automated expenses or production changes.

## Two-minute walkthrough

Open the HTML in a browser with JavaScript enabled. Use the demo selector below the card for each fresh scenario.

1. **Finance first.** Type Aya, Continue, Ledger, Open Ledger. Select Cash, name it Pocket and add the wallet. Enter 12.50 and Lunch, Save, then check Recent and edit the same row.
2. **Skip preferences.** Enter a name, Continue and Skip. Try Grow, Meals, Dearly, Stocky or Ledger. Calendar stays separate.
3. **Health later.** Log 60 kg. View BMI, cancel, then reopen and save 170 cm. Look for 20.8. Height alone should have been requested.
4. **Existing household.** Open For…, change Amir’s interest under My preferences, then view Lina. Check Bills first, Read more and Meals are unchanged.
5. **Rejected save.** Choose Ledger, submit, inspect the retained choice and use Back to check the name or Retry directly. Switch Night or Reset at any point.

**Targets.** From the name screen to one visible RM12.50 purchase in 60 seconds or less without help. Zero setup weight writes, partner changes or forced tutorials. All five journals reachable after Skip.

**Observed.** Browser simulations and the existing test suite are documented in [acceptance](acceptance-tests.md). Human timing, production-rule execution and implementation verification remain open. The prototype uses synthetic memory only, a compact picker and reduced journal screens. It cannot prove storage or access controls.
