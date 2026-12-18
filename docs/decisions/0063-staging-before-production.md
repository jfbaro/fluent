# 0063 Every release goes to staging first

**Current scope.** The release gate is amended by [0081](0081-publish-to-production-from-staging.md),
[0143](0143-the-deploy-check-starts-its-test-learner-afresh-and-proves-the-save.md) and
[0207](0207-full-before-publish.md). Both sites require Full. Production takes the learner release that passed
staging.

**Status.** Accepted. Recorded on 13 December 2026. Adds to
[0061](0061-quick-pull-requests-full-tests-before-a-release.md) (what a release needs) and
[0039](0039-immutable-releases.md) (how a release is published). Amended by
[0077](0077-staging-runs-like-production.md): staging runs like production, and every deploy checks it. Amended by
[0081](0081-publish-to-production-from-staging.md): staging's admin can publish to production through GitHub, which
copies staging's release, and the commit only has to be on main. Amended by
[0143](0143-the-deploy-check-starts-its-test-learner-afresh-and-proves-the-save.md): the outside check starts its test
learner with nothing saved, proves the save to the account on the live site, and asks the save route with nobody
signed in.

**Context.** The browser journeys run against a local Worker with a local database and bucket. They cannot show
that a release works on Cloudflare itself: migrations applied to the real database, the real bindings and
secrets, the service worker over HTTPS at a real address, a real first download. Until now the first place that
happened was production, in front of learners. The owner asked for a pre-production copy on Cloudflare, free,
where a release is tested before it can go out.

**Decision.**

- **Staging is a second copy of Fluent** on the same Cloudflare account: the Worker `fluent-staging` at
  `https://fluent-staging.jfbaro.workers.dev`, with its own D1 database (`fluent-staging-core`), R2 bucket
  (`fluent-staging-objects`), secrets, Web Push keys and rate limiter counters. Nothing done there reaches
  production or a learner. Production keeps its names. `tools/release/sites.mjs` names both.
- **It is set up once** with `npm run setup:cloudflare -- --staging`, like production. It runs in admin-relay mode,
  sign-ups start paused, and the owner and a test learner (`site-check@example.com`) are invited. It has no human
  check (Turnstile); with sign-ups paused, only invited people can sign in.
- **Every release goes to staging first**: `npm run deploy -- --staging --note "…"` builds, applies new
  migrations to staging's database, deploys, publishes, then checks the site from outside
  (`tools/release/check-site.mjs`): security headers, the sign-in options, the privacy page, the learner on a
  phone-sized Chrome with no script error, the service worker in control, the release refused to anyone signed
  out, the save route turning a signed-out phone away, the admin's sign-in; then the test learner signs in with the
  code the site relays (with nothing saved to its account, 0143), studies a card, saves that answer to the account
  and opens and studies again with no network. A pass is recorded on the Mac with the commit it was for.
- **Production takes only what staging passed.** `npm run deploy -- --note "…"` refuses, before building
  anything, unless the checkout is `main` as GitHub has it with no uncommitted change, every check GitHub ran on
  that commit is green with every journey in Chrome and Safari ([0061](0061-quick-pull-requests-full-tests-before-a-release.md)),
  and staging passed on the same commit. After building it also refuses if staging does not serve the same release.
  After the deploy it runs the same outside check on production, signed out only: no test account exists there.
- **A look on a phone** is recommended before production, not enforced: open staging on an iPhone, sign in with
  Google, study a few cards, go offline and open it again.
- **Deploys stay on the owner's Mac.** It holds the recorded audio and the keys in `.fluent/`. Moving deploys to
  GitHub Actions would need a Cloudflare token stored in GitHub and the audio in the cloud; not now.

**Free tier.** Staging adds a second Worker, a D1 database (the free plan allows 10), a bucket of about 0.5 GB of
recordings (10 GB free), one cron trigger (5 free) and a few hundred requests a day at most. Requests count toward
the same daily 100,000 as production, which stays far below it ([0043](0043-scale-measure-before-changing.md)).

**Consequences.** A release takes one more step and a few more minutes. A broken migration, a missing secret or
a release that does not start on Cloudflare is found on staging, not by learners. Staging's address is public but
holds no learner, takes no sign-ups and is kept out of search like production. The owner must add staging's
address to the Google OAuth client to sign in there with Google.
