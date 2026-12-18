# 0108 Every release is rehearsed on old phones before production

**Current scope.** The original timing and retries are superseded by [0178](0178-release-on-demand.md),
[0198](0198-light-and-full.md) and [0207](0207-full-before-publish.md). Full rehearses each listed base in
both engines on the first attempt.

**Status.** Accepted. Recorded on 14 December 2026. Adds rules 55 to 57 to the
[commandments](../commandments.md#6-offline-first) and a condition to the release gate of
[0061](0061-quick-pull-requests-full-tests-before-a-release.md), [0063](0063-staging-before-production.md) and
[0081](0081-publish-to-production-from-staging.md).

**Context.** An installed Fluent updates itself: its service worker finds a new release, downloads it while the app
works from the phone, and opens it at the next launch ([0004](0004-lookahead-and-update-discovery.md),
[0039](0039-immutable-releases.md), [0055](0055-updates-reach-an-app-left-open.md)). That only works if every
release can be read and started by what phones already have: their service worker, their release records and
databases, their cookies. One release that breaks this would leave those phones on their old version for good, and
they would not know. After the audit of
[0106](0106-no-phone-stays-behind-in-silence.md), the owner asked for two things, firmly: that this be checked before
every release goes up, by a gate and not a checklist, and that offline first be a commandment of its own.

The tests so far ran each release on a fresh browser. None took a phone that had lived on an older release to the
new one.

**Decision.**

- **The update rehearsal.** `tools/release/rehearse-upgrade.mjs --from <commit> --project chrome|safari` checks out
  the commit of a release phones run, installs its packages, and with that commit's own Worker and test helpers has a
  learner sign in, study and go offline ready in a browser profile that is kept (`tests/upgrade/install-base.spec.ts`).
  Then it starts the commit under test over the same database, objects and secrets, as a deploy over production does,
  and the same profile must (`tests/upgrade/rehearsal.spec.ts`):
  1. open its release with no network right after the new one is out;
  2. keep working when the network goes away halfway through the download (Chrome holds a file to be sure);
  3. start the new release under its old service worker, if that worker takes it, before the new worker arrives;
  4. take the new worker by itself (no test code asks), then the new release within three launches, still signed in,
     with every rating, and open with no network after;
  5. with its session ended, go back to the base's release when it is republished;
  6. still with no session, come forward again when the new release is republished, so the base's page, which may not
     be able to ask for a sign-in, takes it ([0113](0113-releases-need-no-session.md));
  7. from the release production serves now: keep working when the Worker is rolled back to the previous `/sw.js`,
     and take the new worker again after.

  Every launch on the way must start the app.
- **Its bases.** `tools/release/upgrade-bases.json` lists every production generation phones may still run, with the
  commit it came from: generations 3 to 8 today (the `/sw.js` digests recorded at the time confirm 3 and 4). Only
  generations whose service worker or page differ are worth a base, but every production generation is listed, since
  each has its own page. A generation is never removed while a phone may still run it.
- **Where it runs.** `.github/workflows/rehearsal.yml` runs it for every base in both browsers, on main after every
  merge, on demand (Run workflow) and on pull requests that change how phones update. Each job runs in Playwright's
  own image, so Safari does not wait on installing WebKit's packages.
- **The gate.** `npm run deploy` (and the Publish to production button, which runs it) refuses production unless
  every `Update rehearsal / <browser> from generation <n>` job passed on the commit for every base listed in that
  commit, and production's live generation is one of the bases. After a production deploy, its generation and commit
  are added to the list; the next deploy refuses until they are. The staging admin's panel shows the same checks.
- **The commandments.** Offline first opens its section with what it means, and gains three rules: no network is the
  normal case (55); nothing deletes the learner's data to fix something (56); every release reaches every phone, and
  can leave it (57).

**Not done.** The rehearsal runs in Playwright's Chrome and Safari engines on Linux, not on an iPhone or an Android
phone: what only a real phone does (iOS closing the app, a real cellular network) is not in it. Generations 1 and 2
are not known by commit, so no base starts there; a phone that still runs them takes the newest release the way
generation 3 does, which has the same service worker protocol. A data change that an older release cannot read now
fails step 5; such a change needs a release that reads both first.

**What it found at once.** Its first run in Safari, from generation 3, caught a phone that would never take the new
release: generation 3's worker had marked a release whose download was cut off as refused, and the new worker kept
that refusal (R113, fixed in this change: only a release that started and failed stays refused).

**Consequences.** Twelve more jobs on every merge to main (six bases, two browsers), about ten minutes each, in
parallel. A production deploy waits for them, and for the list to name what production serves. Adding a base is one
line in a pull request.
