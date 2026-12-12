# Claude Code instructions for Fluent

@AGENTS.md

## Working in this repository with Claude Code

- Start every task by reading the decision records that touch it (`docs/decisions/`) and, for UI work, the
  matching mockup in `docs/design/mockups/day/` and render in `docs/design/rendered/night/`.
- Plan first for anything that touches `apps/learner/src/sw/`, `worker/src/publication.ts`, the release tools or
  the D1 schema. These carry the offline and immutability guarantees.
- After UI changes, run `npm run test:journey`, `npm run test:gestures` and `npm run test:a11y` (they need
  `npm run dev` running) and look at the new renders in `docs/design/rendered/` side by side with the mockups
  before you say the work is done.
- Report what tests actually showed. If something was not run (for example on a real phone), say so.
- Never read `TRASH/`, `.fluent/` or `worker/.dev.vars`.
