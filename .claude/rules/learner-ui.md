---
paths:
  - "apps/learner/src/**/*.svelte"
  - "apps/learner/src/lib/study/swipe.ts"
  - "apps/learner/src/styles/**"
  - "packages/shared/src/tokens.css"
---

# Learner UI rules

- The mockups in `docs/design/mockups/day/` decide layout, spacing and wording; Night uses the tokens in
  `packages/shared/src/tokens.css` (decision 0003). Do not add colors outside the tokens.
- During a drag, write only `transform`, `opacity` and CSS variables. No Svelte state updates per pointer move.
- Animations use transform and opacity only and respect `prefers-reduced-motion`.
- Every swipe keeps its equivalent button on the card and its key; Undo stays reachable.
- Strings go in `apps/learner/src/lib/i18n/strings.ts` (English) and in `strings-pt-br.ts`, `strings-es.ts` and
  `strings-fr.ts` beside it, every key in all four languages. No em dashes in copy.
- Touch targets are at least 44 by 44 points. Test at 320 points wide and with larger text.
