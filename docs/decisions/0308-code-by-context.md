# 0308 Group the code by context and ask the platform in one place

Accepted on 19 December 2026. Amends [0040](0040-engineering-commandments.md) (adds rules 14, 20, 21, 35, 58 and 59) and
[0060](0060-words-stay-whole.md) (now cited by rule 46). Keeps [0156](0156-architecture-diagrams-stay-current.md).

## Decision

- **Folders by context.** The learner's `src/lib/` and the Worker's `src/` hold one folder per context: `study/`,
  `listen/`, `progress/`, `sign-in/`, `storage/`, `platform/`, `usage/`, `i18n/`, `release/` and `library/` on the
  phone; `release/`, `sign-in/`, `mail/`, `learner-store/`, `progress/`, `usage/`, `operations/` and `reminders/` in
  the Worker. The top level keeps the shell and helpers every context uses. The
  [code layout](../architecture/README.md#code-layout) says what each folder holds (rule 20).
- **One door to the platform.** Every question about the browser, OS or a capability goes through
  `lib/platform/`. The 14 engine-specific branches in the code are listed in the
  [platform register](../quality/platform-optimisations.md#engine-adaptations-in-the-code-19-december-2026), each
  with its fallback (rule 21).
- **Each module opens with what it is for** (rule 14).
- **The cache rule is a commandment** (rule 35): immutable when named by its bytes, a 304 when a deploy changes it,
  edge plus purge for the learner page ([0306](0306-learner-page-at-the-edge.md)), `no-store` when private.
- **Documents say a fact once** and point to its owner (rule 58). **The README shows** the app and how it is
  built, with pictures, commands and one diagram (rule 59).
- Admin requests time out after `REQUEST_TIMEOUT_MS`, like the learner's, from `packages/shared/src/api.ts`.

## Why

Jean asked for code a principal engineer would call the best they have seen: consistent names, heavy reuse,
browser and OS code cleanly apart, and current, lean documentation. With about 90 modules in one flat `lib/` and 50 in
the Worker's `src/`, a feature was found by searching, and a browser check could sit in any screen. Folders named
after the product's contexts make the tree the map, and one platform folder makes a browser change a one-place
review. The moves changed no behaviour: the unit tests, the smoke journeys and the size budgets held.

## Costs

- `git log` on a moved file needs `--follow`.
- Open branches written before the move need their imports updated when they merge.
- The Admin's request timeout adds about 0.05 KB of compressed script: the admin scripts budget goes from 75.75 to
  76 KB.
