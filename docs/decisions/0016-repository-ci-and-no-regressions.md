# 0016 Repository, continuous integration and no regressions

**Current scope.** The original main-branch schedule was superseded by [0178](0178-release-on-demand.md) and [0198](0198-light-and-full.md).
Pull requests run quick checks, security and smoke. Full is manual before either publish ([0207](0207-full-before-publish.md)).

**Status.** Accepted, amended by [0054](0054-the-repository-is-public.md): the repository is public now, and by
[0061](0061-quick-pull-requests-full-tests-before-a-release.md): a pull request runs the smoke journeys, every
journey runs on `main` and before a release.

**Decision.** Fluent is a long-lived product, built by the owner together with coding agents (Claude Code, Codex
and others). The code lives in the private GitHub repository `jfbaro/fluent`. Every change reaches `main` through a
pull request whose CI run is green, and every bug fix brings a test that keeps the bug from returning.

**Repository.**

- `main` is always releasable. Work happens on a branch (`fix/…`, `feat/…`, `docs/…`, `chore/…`) and arrives as a
  pull request. Agents never push to `main`.
- `TRASH/` (superseded material), `.fluent/` (deployment state) and `worker/.dev.vars` (local secrets) stay on the
  owner's Mac and never reach GitHub. Secrets live only in Cloudflare (`wrangler secret put`).
- Before the first push the whole history was scanned for keys, tokens and secret files: none were found.

**What CI runs** (`.github/workflows/ci.yml`, on every pull request and every push to `main`):

| Job | What it proves |
| --- | --- |
| Format, types, unused code, unit tests, build | Prettier formatting, `svelte-check` and `tsc` with no errors or warnings, `knip` with no unused code, every unit test, a full production build |
| Browser tests, Chrome | Every journey in the requirements on a phone-sized screen, against a local Worker with D1 and R2 |
| Browser tests, Safari | The same journeys in WebKit with an iPhone profile |

A browser job stops after 5 failures, so a broken run still fails but ends in time to keep its traces; Run
workflow on the Actions tab takes a name filter to rerun single journeys. Draft pull requests run only the first job. A newer push cancels the run it replaces. The HTML report, traces of any
failure and the local Worker's log are kept for 14 days.

**Safety net on the free plan.** GitHub enforces required checks on private repositories only on paid plans, so the
owner chose the free plan knowing that a merge is not blocked by GitHub. Three things take its place:

1. The rule above: nothing is merged while CI is red, by the owner or by an agent.
2. A pre-push hook (`.githooks/pre-push`, installed by `npm ci`) runs formatting, types, unused code and unit tests
   before anything leaves a machine.
3. CI runs again on `main` after every merge, so a red `main` is visible at once.

Moving to GitHub Pro later turns rule 1 into a setting (a ruleset requiring the CI checks) with no other change.

**No regressions.** A bug fix starts with a test that reproduces the bug and fails without the fix. The test name
ends with the bug's ID, browser tests also carry the `@regression` tag, and the bug is listed in
[`docs/quality/regressions.md`](../quality/regressions.md). A unit test fails if the register and the tests drift
apart. CI runs every test on every change, so a fixed bug cannot return unnoticed; `npm run test:regressions` runs
only those tests.

**Formatting.** Prettier formats code (`.prettierrc.json`); Markdown, docs and content are written by hand and left
alone. Claude Code formats each file it edits (a hook in `.claude/settings.json`). The one formatting commit is
listed in `.git-blame-ignore-revs`.

**Dependencies.** Dependabot opens grouped update pull requests every Monday and for GitHub Actions monthly; they
pass through CI like any other change.

**Budget.** The free plan includes 2,000 runner minutes a month for private repositories. Measured on a clean
checkout, a full CI run uses about 20 runner minutes: about 2 for the checks job and about 9 for each browser job (the
Chrome journeys take 7 minutes, installing the browser the rest). Roughly 90 full runs a month fit. If that becomes
tight: keep drafts for work in progress, merge related changes together, or move to GitHub Pro (3,000 minutes and
enforced checks).

**Assumptions to confirm.** WebKit on Linux is a close stand-in for iPhone Safari, not a replacement: a pass on a real
iPhone and a real Android phone before each public release stays in the release checklist
([0010](0010-parked-items.md)).
