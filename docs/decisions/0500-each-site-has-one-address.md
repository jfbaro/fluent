# 0500 Each site has one address

Accepted on 22 December 2026. Fluent has not been launched and no learner uses the first `workers.dev` addresses.
Jean asked for them to go off and for everything built around them to be removed. Supersedes
[0225](0225-moved-release.md) and points 2 to 4 of
[0123](0123-fluent-has-its-own-address-and-the-old-one-stays.md).

**Decision.**

1. **Fluent answers only at its own address.** Production is `https://fluent.barolab.dev`, staging is
   `https://staging.fluent.barolab.dev`. The free `workers.dev` address serves a site only while it has no domain, or
   until its domain has answered once. `onWorkersDev` in `tools/release/domain.mjs` decides, for setup and for every
   deploy.
2. **Each site's next deploy turns its old address off.** There is no command to run. Staging goes first because it
   always does ([0063](0063-staging-before-production.md)). Production follows at its next publish, which waits for the
   owner as usual. Parity lets the two differ in between.
3. **What the old address needed is gone:** the notice that Fluent moved, its text in four languages, its marker in
   the learner page and its counter. The app shares the address it is open at, which is now the only one.

**What happens to a copy installed from an old address.** It still opens and studies offline with what it saved, but it
never updates or saves to the account again. Install Fluent from the new address and sign in: progress already saved to
the account comes back ([0114](0114-progress-is-kept-in-the-learners-account.md)). For anything not saved, make a
backup file in the old copy and restore it in the new one.

**The way back.** In the Cloudflare dashboard, enable `workers.dev` under the Worker's Domains & Routes. The same
address returns while the Worker keeps its name. The next deploy turns it off again, so a lasting return changes
`onWorkersDev`.

**Later moves.** This is not a rule for launched addresses. Once real learners use Fluent, an address with installed
phones on it must keep serving, because a phone cannot follow a redirect to a new one (the reasons in 0123 still hold).

**Checked** with unit tests in the cloud workspace. Nothing has run on Cloudflare yet: the next staging deploy is the
first to do it.
