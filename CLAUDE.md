# Claude Code instructions for Fluent

@AGENTS.md

## Working in this repository with Claude Code

- Read [`docs/done.md`](docs/done.md) before starting and before opening the pull request: every item in it is checked.
- Follow [`docs/commandments.md`](docs/commandments.md) in every change, including its priority order and
  performance rules. For performance or platform-specific work, follow the protocol and dated register linked there.
- Start every task by reading the decision records that touch it (`docs/decisions/`) and, for UI work, the
  matching mockup in `docs/design/mockups/day/` and render in `docs/design/rendered/night/`.
- Plan first for anything that touches `apps/learner/src/sw/`, `worker/src/release/publication.ts`, the release tools or
  the D1 schema. These carry the offline and immutability guarantees.
- After UI changes, run the browser tests of the screens you changed
  (`npm run test:area`, or one file with `npm run test:browser -- tests/browser/<area>.spec.ts`), `npm run test:smoke` and `npm run render:screens`, and
  look at `docs/design/rendered/compare/` (mockup beside render) before you say the work is done. Do not run the
  whole browser suite for a small change: a pull request runs the journeys of its areas (decision 0511) and Full runs
  them all before a release.
  After a change to the study card's look, also run `npm run render:link-preview` and commit the image it writes.
- When the owner says "consolide" or "verifique", follow "When a batch is complete" in `docs/done.md`.
- Report what tests actually showed. If something was not run (for example on a real phone), say so.
- Work on a branch and finish with a pull request (`gh pr create`); never push to `main`. Fixing a bug starts with a
  failing regression test (see AGENTS.md). Check CI with `gh pr checks` before saying the work is done.
- Edited files are formatted automatically by the hook in `.claude/settings.json`.
- Never read `TRASH/`, `.fluent/` or `worker/.dev.vars`.
