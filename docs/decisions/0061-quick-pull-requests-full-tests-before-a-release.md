# 0061 Quick checks on a pull request, every journey before a release

**Status.** Superseded on timing and release gates by [0178](0178-release-on-demand.md). Originally accepted, amended by [0063](0063-staging-before-production.md) (a release also passes on staging
first). Recorded on 13 December 2026. Amends [0016](0016-repository-ci-and-no-regressions.md) (what
CI runs and when), [0032](0032-how-pull-requests-land.md) (Safari before every merge) and
[0041](0041-trunk-based-development.md) (the pull request as the only Safari gate).

**Context.** Every pull request ran every browser journey, about 200 in Chrome and 200 in Safari, one after another
against one local Worker: 15 minutes in Chrome and 21 in Safari, after a minute of checks. With several agents
opening small pull requests all day, a one-line fix waited 20 to 30 minutes, and a flaky journey made it wait again.
The owner asked for small changes to move fast, and for the heavy testing to happen before a release reaches
learners.

**Decision.**

- **A pull request gets quick answers.** It runs the checks (format, types, unused code, unit tests, build: about a
  minute), the security scans, the quality job (Lighthouse, installability, headers, sizes: about 3 minutes) and the
  smoke journeys in Chrome and Safari. All start together and finish in about 5 minutes. It merges when they are all
  green on its latest commit.
- **The smoke journeys** are the tests whose titles end in `@smoke`: about 20 core paths a learner or the owner
  would notice broken at once. Signing in with a code and with Google, both faces of the study card, rating, Undo
  and the keyboard, opening and studying with no network, an update, an expression's page, adding an expression,
  Settings, Progress, Listen, a recorded clip and the admin. Run them locally with `npm run test:smoke`. A new one
  is added only for a path of that kind, so the set stays a few minutes long.
- **Some pull requests still run every journey**: those that change the service worker, the release and publication
  code, the release tools, a migration or the test setup (`.github/workflows/journeys.yml` lists the paths). The
  offline and update guarantees cannot be proved by a smoke test.
- **Every journey runs on `main` after each merge**, and on any branch on request (Run workflow on the Actions tab,
  with an optional name filter). Each browser's journeys are split into four parts that run side by side, each
  against its own local Worker, so a full run takes about 7 minutes instead of 21. A run on `main` is never cut
  short by the next merge.
- **A release needs a green full run.** Production gets only a commit of `main` whose CI run shows every journey
  green in Chrome and Safari. If that commit's run is still going, wait for it; if it was skipped, run CI on `main`.
- **A red full run on `main` is fixed forward** by the next pull request, with a regression test if it was a bug.
  Nothing is released until `main` is green again. `main` stays the trunk; it is releasable once its full run is
  green, not at every moment.
- **Locally**, a change runs the unit tests, the browser tests of the area it changed
  (`npm run test:browser -- tests/browser/<area>.spec.ts`) and the smoke journeys, not the whole suite.

**Consequences.** A small pull request merges in about 5 minutes. A bug outside the smoke journeys, including one a
regression test would catch, is found by the full run on `main` minutes after the merge instead of before it, and
fixed forward; it still cannot reach learners, because a release needs that run green. Splitting the journeys uses
more runner jobs at once, which are free for a public repository ([0054](0054-the-repository-is-public.md)). A
staging copy of Fluent on Cloudflare, where a release lands before production, is the next step and gets its own
record.
