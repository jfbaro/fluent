## What changes and why

<!-- One or two sentences a learner or the owner would understand. Link the issue: Closes #123 -->

## How it was tested

<!-- What you ran and what it showed. Name anything not run (a real iPhone, a real Android phone). -->

<!-- Between batches run npm run test:light. Before publishing to either site run npm run test:full on clean main after merge. Link the Full summary to the release record. -->
<!-- If a test failed, give its first error, cause or investigation status and trace. Keep the failed attempt visible. -->

## Checklist

- [ ] Follows `docs/commandments.md`: nothing is written twice, tokens only, plain names
- [ ] CI is green (quick checks, security and smoke journeys in Chrome and Safari)
- [ ] A bug fix starts with a test that fails without the fix, tagged `@regression` and listed in `docs/quality/regressions.md`
- [ ] New journeys have a browser test and the coverage inventory is current. Any new skip or budget change is explained.
- [ ] A choice that changes direction has a decision record in `docs/decisions/` (or amends one)
- [ ] UI uses the shared type roles. Common edges and reading width hold with real copy and enlarged text (rule 59)
- [ ] Motion changes include Chromium and WebKit results per interaction and separate Android and iOS device evidence or gaps (rule 60).
- [ ] User-facing copy exists in English, Brazilian Portuguese, Spanish and French
- [ ] Learning progress reaches the server only through progress sync, and no private note reaches the editor or an admin screen (decision 0114)
- [ ] D1 changes are a new migration; published objects are never overwritten
- [ ] The priority order in `docs/commandments.md` is respected
- [ ] Performance changes have comparable evidence or explicitly name missing validation
- [ ] Platform-dependent optimisations are dated, registered, tested with a fallback and have a retirement condition; release reviews cover all active entries
- [ ] Affected PRDs, ADRs, diagrams, tests and operating instructions are current
- [ ] Changes to stores, bindings, services, queues, cron jobs or outside parties update AS-IS and TARGET in `docs/architecture/system-diagrams.md` (rule 58)
