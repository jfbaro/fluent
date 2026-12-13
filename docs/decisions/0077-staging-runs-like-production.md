# 0077 Staging runs like production

**Status.** Accepted. Recorded on 13 December 2026. Amends
[0063](0063-staging-before-production.md) (every release goes to staging first).

**Context.** Staging is only worth its extra step if a release that passes there behaves the same for learners in
production. The owner's rule: staging must be as close to production as possible, or it puts the launch at risk.
On 13 December staging's admin showed `NOT_FOUND` on "Continue with Google", because staging had never been given
the Google client production has. Nothing compared the two sites, so the gap was found by the owner, by hand.

An audit that day, read from both live Workers, found them otherwise the same: the same compiled Worker and
release, runtime date, variables, the five secret names, cron, rate limits, D1 migrations and region, R2 settings
and response headers.

**Decision.**

- **Staging has everything production has**: every Worker setting, binding, variable, cron trigger and limit,
  every secret (by name), and every admin switch in `app_settings`. When production gains one, staging gets it
  too, with `npm run setup:cloudflare -- --staging` and the same options.
- **Only these differ, by design**: the names and ids of the Worker, D1 database, R2 bucket and rate limiter
  counters; the address; the keys each site makes for itself (session and code peppers, publish token, Web Push
  keys); the people and their history; the invited test learner; and sign-ups, which stay paused on staging so
  strangers never sign up there. Which release each site serves also differs between a staging deploy and the
  production deploy that follows it.
- **Every deploy checks it first.** `npm run deploy`, to either site, runs `tools/release/parity.mjs` before
  building and refuses while staging differs from production in anything else, listing each difference. A
  difference therefore stops the staging step, and production cannot go out until it is fixed.
  `npm run check:parity` runs the same comparison alone. It reads secret names, never values.
- **`setup:cloudflare` tags the Worker version it deploys with the commit**, as `deploy` does, so a site set up
  from another commit shows in `wrangler deployments list`.
- **Sign in to staging with Google before a production release** is part of the recommended look on a phone in
  0063. No automated check can sign in with Google, so this is the only test of the way the owner signs in.

**Consequences.** A setting changed on one site and forgotten on the other is found by the next deploy, before
learners see it, not by the owner. Changing a production setting now means changing staging's too, in the same
sitting. The check costs a few seconds of Wrangler calls per deploy. New-account sign-up with Google is still
tested only in production, since staging takes no sign-ups.
