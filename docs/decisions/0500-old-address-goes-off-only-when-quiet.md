# 0500 Turn an old workers.dev address off only when no browser uses it

Accepted on 21 December 2026. Jean asked on 15 December for the old addresses to go off once no installed phone
depends on them, and approved the plan for it the same day. Amends point 2 of
[0123](0123-fluent-has-its-own-address-and-the-old-one-stays.md) ("never turned off") and the second paragraph of
[0225](0225-moved-release.md) ("keep both Workers"). This change turns nothing off.

**Why it waits.** An installed copy keeps its study, its service worker, its sign-in and its reminders under the
address it came from. If that address goes away, the copy still opens with what it saved, but it never updates again
and cannot hear about the move. So the address goes off only after no browser has used it for a while, and it can come
back unchanged.

**Decision.**

1. **The Worker notes the last day a browser used the old address.** Only the two pairs in
   `packages/shared/src/old-address.ts` count. A request counts when it is the service worker's own check of `/sw.js`,
   which every online launch makes, or when it carries fetch metadata (`Sec-Fetch-Site`). Scanners and link previews
   send neither, and the admin pages do not count. Each Worker instance writes at most once a day, to `app_settings`
   key `oldAddressLastUse`, and the later day always wins. The first scheduled run writes the day the watch begins, so
   the quiet days never count from before the Worker could see a phone. Nothing about the person is kept, and no
   migration is needed.
2. **Admin › Releases shows it:** the old address, whether it is on, the day since which it is quiet, from when it may
   go off, and the command.
3. **Quiet days.** Staging waits 7 whole UTC days with no browser, which is a week with the owner's test phones moved.
   Production waits 30.
4. **One deliberate command turns it off:** `npm run setup:cloudflare -- --staging --old-address off`, then the same
   without `--staging`. It refuses before the quiet days are over. Production also refuses until staging's old address
   is off and has been turned back on once and answered, so the way back is proven before production needs it. The
   command writes `workers_dev: false` and `OLD_ADDRESS: off`, records the day in the site's record, deploys, and waits
   until the old address no longer serves Fluent.
5. **The way back.** `--old-address on` writes `workers_dev: true`, waits until Fluent answers there again and records
   the day. Cloudflare gives back the same address while the Worker's name and the account's subdomain stay, so a phone
   that was left behind updates as if nothing had happened. In a hurry, enable workers.dev under the Worker's Domains &
   Routes in the dashboard. The next deploy then refuses until setup records it, so a deploy never turns the address off
   again unnoticed.
6. **Deploys keep the recorded state.** `npm run deploy` accepts `workers_dev: false` only when the site's record says
   setup turned it off, and refuses a hand edit either way. Parity treats `workers_dev` and `OLD_ADDRESS` as each site's
   own values, because staging goes first.
7. **After production's address is off,** the owner removes the two workers.dev Google redirect URIs and the old
   Turnstile host names, and the docs stop naming the old addresses. [deploy.md](../operations/deploy.md) lists the
   steps.

**What stays as it was.** The move notice of 0225: an online launch on the old address offers the new one, and the copy
stays usable. Nothing is redirected. The saved page keeps the notice's marker and every script of the release is kept
offline ([0455](0455-smaller-launch.md)), so the notice should still show once the address is off; no real phone has
tried that yet.

**Reminders.** The server cannot tell which address a reminder subscription came from. A learner who moved and kept
reminders on in the old copy gets them twice until they turn them off there. Once the old address is off, such a
reminder opens the saved copy, which offers the move. Recording each subscription's address needs a D1 migration, which
waits for the owner's yes.

**Limits.** The count sees only browsers that come online. A phone that never opens the old copy again is not seen: the
quiet days are the measure, not a guarantee, and the way back is the safety net. Checked in the cloud workspace with
unit tests against the real schema and with stand-ins for Cloudflare and the addresses. The commands have not run on
Cloudflare; staging is where they run first.
