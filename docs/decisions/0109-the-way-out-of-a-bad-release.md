# 0109 The way out of a bad release

**Status.** Accepted. Recorded on 14 December 2026. Builds on [0039](0039-immutable-releases.md),
[0055](0055-updates-reach-an-app-left-open.md) and [0108](0108-every-release-is-rehearsed-on-old-phones.md).

**Context.** The owner's fear, in their words: if a broken version gets in, it is over. A phone that cannot leave a bad
release is worse than one that never took it. The way out must not depend on the bad release's own code working, and,
because Fluent is offline first, it must never cost the learner their history, and must leave a phone with no network
on the version that works.

**Decision.** There are two kinds of bad release, and each has a way out that the bad code cannot block.

- **A bad page (the learner app of one release).** Releases are immutable, so a fix is always a newer generation.
  - If it does not start, the service worker rolls back by itself: a release that has not said it started after two
    launches is set aside and the one before it comes back (tested in `updates.spec.ts`).
  - If it starts but is wrong, the owner presses **Republish** on the release before it in the admin. That publishes it
    again as a newer generation, which every phone takes at its next launches. The update rehearsal proves this back
    and forth for every commit before production takes it (0108, step 5).
  - A page that never says it started cannot hold the phone: it is rolled back to the one before, which looks for
    new releases at every launch.
- **A bad service worker.** `/sw.js` has one address, is public, is never cached and never redirected, and is
  registered with `updateViaCache: 'none'`. The browser itself looks for a new one when the app is opened, without
  any of the page's code: a test opens the app with scripts switched off and a repaired `/sw.js` served, and the
  browser installs it on that launch, in Chrome and Safari (`updates.spec.ts`, "escape hatch"). The new worker takes
  over at once (`skipWaiting`, `clients.claim`) and reads the same records. So the way out of a bad worker is to deploy
  a fixed one; the page's own check five seconds after a launch only makes it sooner.

**What the way out never does.** It never deletes or rewrites the learner's IndexedDB (history, settings, work not yet
sent), never sends `Clear-Site-Data`, never unregisters the service worker, and never sends a phone to the network
for a page it already has: with no network, a phone keeps the release that works. A switch on the server that wipes
phones was considered and rejected: one mistake in it would destroy what Fluent promises to keep, and replacing
`/sw.js` already is a switch on the server that the browser runs.

**What it costs.** A bad worker is fixed by a deploy, and a deploy goes through staging and the gate, so it takes as
long as one (about forty minutes). Republish takes effect at once. Both need the phone to open Fluent with a network.
