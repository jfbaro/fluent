# 0261 The owner approves every publish to production on GitHub

Accepted on 18 December 2026. Amends [0081](0081-publish-to-production-from-staging.md).

**Context.** Staging's admin button started the production publish by itself, with a GitHub token held by staging's
Worker. Whoever got into staging, or got that token, could publish to production without the owner. The owner asked
for the approval to sit outside both sites: a bug in production must never block the fix, and a break-in at staging
must never reach production alone.

**Decision.**

- **Staging only asks.** The button is now "Ask to publish to production". It asks GitHub to run
  `.github/workflows/promote.yml` with the commit and the release that passed staging's check. The token staging
  holds can start workflows in this repository and nothing else. Staging holds no production key.
- **GitHub waits for the owner.** The `production` environment names the owner as required reviewer, from `main`
  only, and no administrator can skip it. GitHub notifies the owner (app and email), runs no step and releases no
  secret until the owner approves. The Cloudflare token and the site files live in that environment, so they stay
  out of reach until then. A request that is not wanted is rejected there.
- **A run that nobody approved stops.** Its first step after the check that main contains the commit counts the
  approvals GitHub recorded for the run, and refuses at none. If the environment setting is ever lost, the publish
  stops instead of going ahead unasked.
- **The request names its release.** The owner may approve hours later. The run carries the release that passed
  and refuses if staging's pass is for another one. The run's title shows the commit and the release.
- **No deadlock.** Approval needs neither site to work. A fix for a bug in production goes through staging and the
  same approval. The Mac deploy stays as the emergency way out and keeps the same gate.
- **Setup does it.** `npm run setup:promote` sets the environment and reads it back, and stops if it is not as
  described. `npm run setup:promote -- --approval` does only that, with no tokens.

**What this does not cover.** The owner sees a commit and a release id, not the files. Production still copies the
release staging serves (0081), so staging must stay trustworthy for what it serves. Someone who controls staging
could ask for a real commit and serve other files under it, and the approval would not show it. The approval stops
a publish nobody asked for, and a stolen or misused token publishing alone.

**Costs.** One more tap for each release. A request waits until it is approved or rejected, and a new one waits
with it. Reject the old one on GitHub to withdraw it.

The admin's new approval wording needs 0.1 KB more compressed script: the admin scripts budget goes from 75.5 to 75.75 KB.
