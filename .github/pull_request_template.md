## What changes and why

<!-- One or two sentences a learner or the owner would understand. Link the issue: Closes #123 -->

## How it was tested

<!-- What you ran and what it showed. Name anything not run (a real iPhone, a real Android phone). -->

## Checklist

- [ ] Follows `docs/commandments.md`: nothing is written twice, tokens only, plain names
- [ ] CI is green (checks, quality, security and the smoke journeys in Chrome and Safari; every journey too when the offline or release code changed)
- [ ] A bug fix starts with a test that fails without the fix, tagged `@regression` and listed in `docs/quality/regressions.md`
- [ ] A new journey or screen has a browser test in `tests/browser/`
- [ ] A choice that changes direction has a decision record in `docs/decisions/` (or amends one)
- [ ] User-facing copy exists in English, Brazilian Portuguese, Spanish and French
- [ ] Learning progress reaches the server only through progress sync, and no private note reaches the editor or an admin screen (decision 0114)
- [ ] D1 changes are a new migration; published objects are never overwritten
- [ ] The priority order in `docs/commandments.md` is respected
- [ ] Performance changes have comparable evidence or explicitly name missing validation
- [ ] Platform-dependent optimisations are dated, registered, tested with a fallback and have a retirement condition; release reviews cover all active entries
- [ ] Affected PRDs, ADRs, diagrams, tests and operating instructions are current
- [ ] A change to a store, binding, service, queue, cron job or outside party updates the AS-IS and TARGET diagrams in `docs/architecture/system-diagrams.md` (rule 58)
