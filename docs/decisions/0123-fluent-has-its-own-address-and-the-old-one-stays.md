# 0123 Fluent has its own address, and the old one stays

**Current scope.** The proposed move is superseded by [0225](0225-moved-release.md). Keep both addresses
working until [0500](0500-old-address-goes-off-only-when-quiet.md) lets one go off, after no browser has used it for
its quiet days. Sign-in can now restore account progress ([0114](0114-progress-is-kept-in-the-learners-account.md)).

**Status.** Accepted. Recorded on 15 December 2026. Supersedes [0027](0027-workers-dev-address.md). Amends
[0001](0001-one-worker-at-one-address.md): still one Worker per site, now answering on two addresses.

**Context.** The owner now has a domain, `barolab.dev`, in the same Cloudflare account as Fluent. Decision 0027 kept
the free `workers.dev` address and said that a domain later would change the address of the installed app. That is
the hard part. A phone keeps everything of an installed Fluent under the address it came from: the study history in
IndexedDB, the service worker, the sign-in cookie and the reminder subscription. A new address is a new, empty app. A
redirect from the old address does not carry any of it over, and it stops every installed phone from updating for good,
because the service worker refuses a redirected page and a redirected `/sw.js` ([0106](0106-no-phone-stays-behind-in-silence.md),
[0109](0109-the-way-out-of-a-bad-release.md)).

**Decision.**

1. **Each site gets an address in the owner's domain.** Production is `https://fluent.barolab.dev`, staging is
   `https://staging.fluent.barolab.dev`. Each is added to its own Worker as a Cloudflare Custom Domain
   (`npm run setup:cloudflare -- --staging --domain staging.fluent.barolab.dev`, then the same for production without
   `--staging`). It is the same Worker, the same database, bucket, accounts and releases, so the two addresses always
   serve the same Fluent. Custom Domains and their certificates cost nothing, staging's second-level name included.
2. **The `workers.dev` addresses keep serving, as they are.** They are never redirected and never turned off. Setup
   always writes `workers_dev: true`, and `npm run deploy` refuses a configuration that says otherwise. A phone
   installed from `fluent.jfbaro.workers.dev` goes on opening offline, updating and studying for as long as anyone
   uses it.
3. **Everything Fluent says about itself names the new address.** Each Worker has a setting, `PUBLIC_ORIGIN`, written
   by `--domain`. The learner page's link preview tags carry it, whichever address the page was asked on, and the app
   reads it back from the page for the link it shares, the link it copies for Safari and the address it shows on a
   computer. So a learner on the old address already sends friends to the new one, and nobody new lands on the old one
   by our doing. Without the setting (local development, tests) the address the page was asked on is used, as before.
4. **A learner moves when they choose, and nothing moves them.** There is no redirect, no forced update, no message in
   the app for now. To move today: Account and backup, Save backup; open the new address; sign in with the same
   account; Add to Home Screen; Restore (a backup restores into any copy of the same account, whatever address it
   runs at). When the progress backup on the server ships (decision 0114, in progress), signing in at the new address
   brings the progress back by itself. An invitation inside the app waits until then, and for a count of how many
   learners are still on the old address, because every line of copy costs the reader's time
   ([0120](0120-who-fluent-is-for.md)).
5. **Production and staging stay alike** ([0077](0077-staging-runs-like-production.md)). Each site has its own address,
   so `routes` and `PUBLIC_ORIGIN` are values each site keeps for itself, and a site that has one while the other does
   not stops the production deploy. Staging gets its domain first, production after staging has passed again.

**What changes for people.**

- Signing in is needed once at the new address: the cookie belongs to the address it was set on. Google sign-in needs
  the new callback address added to the OAuth client (`https://fluent.barolab.dev/api/v1/auth/google/callback` and the
  staging one); the old callbacks stay, because a sign-in begun on the old address returns to it.
- Google's Branding page can take Fluent's own domain and privacy page now, which `workers.dev` could not (0027).
  Whether the consent screen then shows the name Fluent is for the owner to look at; it is not promised here.
- A learner who runs Fluent from both addresses has two separate apps. They stay apart until a backup is restored, and
  reminders come from each that has them turned on, so a learner who moved should turn them off in the old copy.
- The email sender (an address at `fluent.barolab.dev`, decision 0107) is not touched: its records live under `send.fluent` and
  `resend._domainkey.fluent`, and the Custom Domain adds one record named `fluent`. Cloudflare refuses to add the
  domain if that name already has a CNAME, and the setup stops with its message.

**Why not the alternatives.**

- *Redirect `workers.dev` to the new address.* Strands every installed phone, with its progress on it. It is the one
  thing the update rules forbid.
- *Move everyone at once with a banner.* The audience is a few dozen executives, each of whom would have to save and
  restore a backup. Sync makes this one sign-in later; waiting costs nothing, because the old address keeps working.
- *Serve only the new address and let `workers.dev` lapse.* Same stranding as a redirect, with no way back.

**Rollback.** Remove `routes` and `PUBLIC_ORIGIN` from the site's configuration and deploy: the Worker is back on
`workers.dev` alone, and no installed phone has noticed. The two certificates and DNS records can then be deleted in
the dashboard.

**Not checked from the cloud workspace.** That the new names answer: setup waits for each address to serve Fluent's
`robots.txt` before it publishes, and the outside check runs against the new address. An installed phone's behaviour
on the old address is covered by the update rehearsal ([0108](0108-every-release-is-rehearsed-on-old-phones.md)),
which does not depend on the address.

**Amendment, 15 December 2026: the outside check skips Cloudflare's analytics beacon.** On staging's new address the
check failed "learner sign-in on a phone, with no script error". Cloudflare adds its Web Analytics beacon at the edge
to a name that goes through its proxy, never to workers.dev, and Fluent's Content Security Policy refuses that script.
The policy stays as it is, and so does the app: the refusal is the policy doing its job. `tools/release/check-site.mjs`
now skips that one console line, the refusal of `https://static.cloudflareinsights.com/beacon.min.js` (with or without
the version or token after it, and in either wording Chrome uses for a blocked script), and prints that it did. Every other script error, other refused script and other
policy refusal still fails the check (R161). Turning off Web Analytics' automatic setup in the dashboard is the lasting
fix and is listed in [deploy.md](../operations/deploy.md); the check does not depend on it.
