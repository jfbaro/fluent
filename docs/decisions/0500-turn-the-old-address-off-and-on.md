# 0500 Turn an old workers.dev address off and on with one command

Accepted on 22 December 2026. Jean asked on 15 December for the old addresses to go off, and on 22 December said that
no real learner uses them, since Fluent has not been launched, so there is nothing to wait for. Amends point 2 of
[0123](0123-fluent-has-its-own-address-and-the-old-one-stays.md) ("never turned off") and the second paragraph of
[0225](0225-moved-release.md) ("keep both Workers"). This change turns nothing off.

**Decision.**

1. **One deliberate command per site.** `npm run setup:cloudflare -- --staging --old-address off` writes
   `workers_dev: false`, records the day in the site's record, deploys, and waits until the old address no longer
   serves Fluent. Then the same without `--staging` for production, which asks what any production setup asks (main,
   green, passed on staging). Staging goes first, so the command is seen working before production.
2. **The way back.** `--old-address on` writes `workers_dev: true`, clears the record and waits until Fluent answers
   there again. Cloudflare gives back the same address while the Worker's name and the account's subdomain stay, so a
   copy that was left behind updates as before.
3. **Deploys keep what setup recorded.** `npm run deploy` accepts `workers_dev: false` only when the site's record says
   setup turned it off, and refuses a hand edit either way. Parity treats `workers_dev` as each site's own value,
   because staging goes first.
4. **After production's address is off,** the owner removes the two workers.dev Google redirect URIs and the old
   Turnstile host names, and the docs stop naming the old addresses. [deploy.md](../operations/deploy.md) lists the
   steps.

**Why no waiting.** The first plan counted the days since a browser last used each old address and refused until a
week (staging) or a month (production) had passed. Only the owner's own test phones ever used them, so the count would
protect no one. It was dropped before it reached main.

**What a copy left on the old address does.** It still opens and studies with what it saved, but it no longer updates.
Its saved page keeps the move notice of 0225, which offers the new address (expected from how the page and scripts
are kept offline, [0455](0455-smaller-launch.md); no real phone has tried it yet). Progress saved to the account comes back
when the learner signs in at the new address ([0114](0114-progress-is-kept-in-the-learners-account.md)). A copy with
reminders on keeps its push subscription until the learner turns reminders off there.

**Limits.** Checked in the cloud workspace with unit tests and with stand-ins for Cloudflare and the addresses. The
command has not run on Cloudflare; staging is where it runs first.
