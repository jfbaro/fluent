# 0032 How pull requests land on main

**Current scope.** The automatic Full run on main is superseded by [0178](0178-release-on-demand.md) and
[0198](0198-light-and-full.md). The green pull request and squash rules stand.

**Status.** Accepted. Adds detail to [0016](0016-repository-ci-and-no-regressions.md). Amended by
[0061](0061-quick-pull-requests-full-tests-before-a-release.md): the checks a pull request waits for are the quick
ones and the smoke journeys in Chrome and Safari; every journey runs on `main` and before a release.

**Context.** On 12 and 13 December 2026, about fifteen pull requests from several agents were open at once. They
clashed on decision numbers, regression IDs and migration numbers, and some were green only against an older main.

**Decision.**

- A pull request is merged only when every check is green on its latest commit, including Safari.
- Before merging, main is merged into the branch if main has moved and the two touch the same files. A conflict is
  fixed on the branch, never on main.
- Pull requests are squash-merged, so each one is a single commit on main. The branch is then deleted.
- Numbers are given at merge time: if two pull requests claim the same decision number, regression ID or migration
  number, the one merged later takes the next free number and updates every reference.
- A migration number is never changed after the migration has run in production.
- Stacked pull requests are retargeted to main when the one below them merges.

**Consequences.** Merging is slower when many pull requests are open, because each may need one more CI run. In
exchange, main stays green and deployable.
