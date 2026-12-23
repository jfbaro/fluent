# 0077 Staging runs like production

**Current scope.** The shared switches are the daily cap and invitation rules
([0212](0212-invitation-rules.md)). Sign-up mode, emergency access, diagnostics, High load mode, account pace
and alert state are site-specific. See [0237](0237-admin-analytics.md) and [0240](0240-paced-mail.md) to
[0243](0243-sign-up-pace.md) for the datasets, permits and switches.

**Status.** Accepted. Recorded on 13 December 2026. Amends
[0063](0063-staging-before-production.md) (every release goes to staging first). Amended by
[0081](0081-publish-to-production-from-staging.md): `GITHUB_PROMOTE_TOKEN` is the one secret only staging holds.

**Context.** Staging is only worth its extra step if a release that passes there behaves the same for learners in
production. The owner's rule: staging must be as close to production as possible, or it puts the launch at risk.
On 13 December staging's admin showed `NOT_FOUND` on "Continue with Google", because staging had never been given
the Google client production has. Nothing compared the two sites, so the gap was found by the owner, by hand.

An audit that day, read from both live Workers, found them otherwise the same: the same compiled Worker and
release, runtime date, variables, the five secret names, cron, rate limits, D1 migrations and region, R2 settings
and response headers.

**Decision.**

- **Staging has everything production has**: every Worker setting, binding, variable, cron trigger and limit,
  every secret (by name), and every admin switch both share. A new one goes to staging first
  (`npm run setup:cloudflare -- --staging` with its option), then to production with the same option.
- **Only these differ, by design**: the names and ids of the Worker, D1 database, R2 bucket and rate limiter
  counters; the address; the keys each site makes for itself (session and code peppers, publish token, Web Push
  keys); the people and their history; the invited test learner; each site's red button for sign-ups and its
  break-glass window, so either site can pause sign-ups in a hurry without blocking a deploy. Both sites' sign-ups
  are open: the owner chose to open staging's too, like production's, on 13 December 2026, knowing that anyone with
  its address can then create an account there with Google, and `setup:cloudflare` no longer pauses a new staging
  site. Which release each site serves also
  differs between a staging deploy and the production deploy that follows it.
- **Every deploy compares the two sites first** with `tools/release/parity.mjs`, before building: the Wrangler
  configuration each site deploys with, the names of the secrets each Worker holds (never values) and the admin
  switches both share (today the daily cap; sign-ups and the break-glass window are each site's own, so pausing
  production in a hurry never blocks a deploy; a unit test fails when the code uses a switch in neither list). A **staging** deploy refuses while staging lacks something
  production has, so a gap like the missing Google client stops the staging step. Anything else, such as a new
  setting or value tried on staging first, is shown as a warning there. A **production** deploy refuses at any
  difference, so nothing tried on staging reaches learners until production has it too, and production never runs
  with a setting staging did not test. `npm run check:parity` runs the same comparison alone. Email addresses are
  shortened in what it prints. Each site's configuration is compared as its deploy writes it, with the settings
  every deploy gives both sites. A shared switch that the deploying site lacks only because one of its own
  migrations, not applied yet, adds the other site's value (production before 0011 has no invitation rules) waits
  for that migration: the deploy compares again after its migrations and before the new Worker, and stops there at
  any gap that remains (R601). Staging's pass lists only what production's deploy would refuse.
- **Production setup is gated like a release.** Once production exists, `npm run setup:cloudflare` (which builds,
  deploys and publishes) refuses unless the checkout is `main` as GitHub has it, green with every journey, and
  passed on staging, the same as `npm run deploy`. A setting therefore goes to staging first
  (`setup:cloudflare -- --staging`), then to production. Setup on staging clears staging's last pass, so
  production waits until a staging deploy has checked the new setting. Setup ends with the same outside check as a
  deploy and lists what the other site still needs. Removing a setting goes the other way, production first,
  since staging may not lack what production has.
- **`setup:cloudflare` tags the Worker version it deploys with the commit**, as `deploy` does, so a site set up
  from another commit shows in `wrangler deployments list`.
- **Sign in to staging with Google before a production release** is part of the recommended look on a phone in
  0063. No automated check can sign in with Google, so this is the only test of the way the owner signs in.

**Consequences.** A setting changed on one site and forgotten on the other is found by the next deploy, before
learners see it, not by the owner. Changing a production setting now means changing staging's first. Replacing a
secret's value (`npx wrangler secret put`, as when one is rotated) deploys no code and needs no gate. The check
reads the configuration files on the Mac, not the dashboard: a deploy replaces dashboard edits to settings and
variables anyway, but a dashboard-only setting outside Wrangler's configuration is not compared. It costs a few
seconds of Wrangler calls per deploy. With sign-ups open on staging, a new account's first sign-in can be
tried there before a release; strangers who find staging's address can sign up there too.