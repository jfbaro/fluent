# 0081 Publish to production from staging's admin

**Current scope.** The gate is tightened by [0207](0207-full-before-publish.md). See
[0222](0222-guided-promotion.md) for guided setup. Promotion keeps the exact staged learner release. The owner
approves each publish on GitHub, so staging only asks ([0261](0261-owner-approves-production-on-github.md)).

**Status.** Accepted. Recorded on 14 December 2026. Amends [0063](0063-staging-before-production.md) (deploys stay on
the Mac; production takes main's newest commit) and [0077](0077-staging-runs-like-production.md) (one secret only
staging holds).

**Context.** The owner tests every release on staging, then had to run the production deploy on the Mac: the Mac
had to be on, its checkout at main's newest commit, and nobody could merge for about 25 minutes, or production
refused. The owner asked for one button in staging's admin that sends production the release they just tested.

Rebuilding a release elsewhere would not do: a Mac and a Linux build of the same commit make different releases.
Staging's generation 7, built on the Mac from `625faa5`, is release `9072f32ccaf70758`; GitHub's build of the same
commit is `b4f0a6b062ed6166`. Production must get the bytes the owner tested.

**Decision.**

- **Staging's admin has a Publish to production panel** under Releases, for admins, only on staging. It says what
  staging serves, which commit passed and when, what production last got, and five checks: staging passed its
  outside check; staging runs like production; the commit is on main; every check on GitHub is green with every
  journey in Chrome and Safari; production does not serve this release yet. The button works once every check says
  yes, asks first, then asks GitHub to publish that commit. The panel follows the run and links to it.
- **GitHub runs the same deploy the Mac runs.** The button starts `.github/workflows/promote.yml`, which runs
  `npm run deploy` for production, with the same gate. The Cloudflare token, the account id and a copy of the site
  files (`.fluent/` configuration, deployment records and publish tokens) are secrets of a GitHub environment named
  `production` that only `main` may use. One run at a time. Before it installs or runs anything from the commit, plain git in the
  workflow (which comes from `main`) checks that `main` contains the commit, since the gate is code inside the commit
  and GitHub serves a fork's commits through this repository too (R80). The repository is public, so the run masks
  every token and id in its log.
- **Production copies staging's release** byte for byte instead of building its own: the HTML, the manifest, every
  file and recording they name. Each digest is checked, and only what production lacks is copied, from staging's
  bucket, so the recordings never pass through GitHub. The Worker and the admin are still built from the commit.
- **The commit must be on main, not main's newest commit.** Merges no longer wait for a release.
- **Staging keeps the records** in its audit log, written with its publish token: its last pass (commit, release,
  differences from production), what production last got, the digest of the site files and each request from the
  button. No migration. Staging cannot fetch production (Cloudflare refuses one `workers.dev` Worker calling another
  in the same account), so a deploy tells staging what production now serves.
- **GitHub's copy of the site files stays current.** Every command on the Mac that may change them (`deploy`,
  `setup:cloudflare`, `setup:promote`) records their digest on staging and sends GitHub the new copy. A run whose
  copy differs refuses and says to run `npm run setup:promote -- --share`.
- **Only staging holds `GITHUB_PROMOTE_TOKEN`**: a fine-grained GitHub token for this repository only, with Actions
  read and write. Without it the panel is not shown. The parity check (0077) allows it on staging and calls it a
  difference if production ever holds it.
- **The Mac still works.** `npm run deploy -- --note "…"` on the commit that passed does what the button does.
  Rollback is unchanged: Republish in production's admin.

The owner sets it up once: a Cloudflare API token (Edit Cloudflare Workers, plus D1 Edit), the GitHub token above,
then `npm run setup:promote` on the Mac.

**Alternatives.** Staging's Worker deploying production itself: faster, but a Cloudflare token inside staging means
a staging bug could change production, and a Worker cannot run Wrangler or the outside check. Keeping the Mac only:
no new secrets, but the Mac stays a step in every release and merges keep pausing.

**Costs.** A Cloudflare token that can change Workers and D1 now lives in GitHub, usable only by a workflow on
`main`. Any admin of staging can start a production release, but only of a release that passed every check. A run
takes about 15 minutes of free Actions time. The admin's scripts grow from 43.8 to 45.2 KB gzipped, so their budget
rises from 44 to 48 KB; the admin is online only and never on a learner's path. The panel shows what the last
publish reported, not production's live state: a Republish in production's admin is not seen there.
