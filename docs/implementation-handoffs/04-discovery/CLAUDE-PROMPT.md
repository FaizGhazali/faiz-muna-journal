Claude Code, implement decision 04 Discovery locally in FaizGhazali/faiz-muna-journal. Let someone search minyak or petrol and reach the same Fuel analytics page as its guide. Preserve the existing paper design and production business logic. This authorises local implementation only. Do not auto-ship, commit, push, deploy, change live rules or data, or perform destructive migrations, even if repository instructions usually ship completed work.

Read README.md, CLAUDE.md and applicable repository instructions including .claude/skills/great-ux/SKILL.md and .claude/skills/hand-off/SKILL.md. Check git status --short --branch and git rev-parse HEAD. Compare with reviewed main f82770fb61711649ae5857d454d3110854bad9d8 including 01 onboarding and the 07 receipt changes. Preserve unrelated work. Decision source is docs/project-readiness branch d4fc6de5b2c1d97f2ef55a9cfb3bac3ed00a9d58, available via git show origin/docs/project-readiness:docs/project-readiness.md. Check for newer approved guidance without switching branches.

Read the companion files relative to repository root.

- docs/implementation-handoffs/ROADMAP.md
- docs/implementation-handoffs/04-discovery/README.md
- docs/implementation-handoffs/04-discovery/flows.md
- docs/implementation-handoffs/04-discovery/architecture.md
- docs/implementation-handoffs/04-discovery/acceptance-tests.md
- docs/implementation-handoffs/04-discovery/prototype.html

Use architecture for the proposed contract, flows for transitions and acceptance-tests for D04-01 through D04-14. HTML is a behavioural and visual reference with a limited sample catalogue. Keep fixtures, scenario controls and mock destination screens out of production. Preserve verified permission boundaries and report any prototype mismatch.

Proceed in reviewable steps. Run npm test after each.

1. Build the pure registry and tests described in architecture under public/logic. Migrate all public/shell/tour.js GUIDES metadata once. Keep IDs and existing handlers. Share FUEL from public/features/ledger/fuel.js with public/features/ledger/analytics.js and the registry through a pure constant. Confirm public/logic/grow.js viewOf and public/logic/places.js mappings. Leave public/logic/onboarding.js behaviour intact. Test D04-01.
2. Extend Show me how in public/index.html and public/shell/tour.js without moving its wheel entry. Reuse the guide sheet, WEIGH, Shops and widget checks. Offer requirements, Open and a stoppable two-step Fuel guide. Follow public/features/ledger/ledgerui.js Analytics link then the Fuel link, handle missing controls and restore focus. Verify D04-02 and D04-06.
3. Wire one shared search controller via public/app.js, public/shell/topbar.js and public/styles.css. Add mobile header Search and desktop Ctrl+K with accessible focus, Enter and Escape. Keep Calendar and the five wheel slots. Reuse public/logic/search.js findByName and searchKey with English and Malay aliases, exact alias priority, explicit fuzzy choices and empty recovery. Filter before ranking and again on selection using public/core/owner.js and existing feature guards. Keep queries in memory only, no personal record indexing. Preserve drafts and prior handoffs via public/core/returnto.js. Include new modules in public/sw.js. Verify D04-03–D04-08 and D04-12–D04-13.
4. Only then add the nonblocking Fuel tip on Analytics. Use own eligible fills, Later, permanent dismissal and adoption. Enforce one proactive tip per person per local day across devices, including automatic wheel hints in public/features/meals/mealsui.js. Preserve explicit help. Use public/shell/prefs.js for owner-scoped discovery flags, public/core/fs.js and public/core/memdb.js for atomic claim parity and public/shell/backup.js for compatible restores. No new permissions. Never claim on pending cache state or infer success from the timed commit helper. Suppress proactive tips until concurrency is proven. Verify D04-09–D04-11.
5. Use isolated synthetic data only. Run npm test, npm run rules:test and npm run dev for the local UI checks. Verify production-rule cases with firestore.rules via firebase.rulestest.json and tools/rulestest.mjs. Development rules are insufficient. Check 360/375/393 and desktop widths, day and night, 44 px targets, keyboard, assistive labels, offline and account turnover. Report D04-14 timing only if actually measured.

Stop the affected portion for conflicting approved direction, unresolved permissions, unexpected data exposure, required migration, or a risk of overwriting another person's data. Continue safe independent work. If transaction safety is unverified, keep tips disabled and complete the catalogue, guides and search. No new libraries, business writers, AI search, universal Quick Add, Today, invitations, commercial decisions or general recovery work.

Report changed files, behaviour, drift, documentation updates, acceptance IDs, actual commands and outcomes, unrun tests, residual risks and rollback. Never call the application verified based on the prototype alone. Leave all changes local.
