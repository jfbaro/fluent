# 0580 Each optimisation names the check that keeps it

**Accepted** on 23 December 2026. Extends [0203](0203-action-costs.md), [0510](0510-the-rule-of-done.md) and
[0514](0514-the-contract.md).

**Why.** The owner asked that every improvement made so far stays, before a review that will move a lot of code. An
optimisation is easy to lose: the app still works without it, only slower, heavier or dearer, so no journey fails.

**What we found.** We removed 43 optimisations on purpose, one at a time. The unit tests caught 23, and a journey, a
size budget or the header check caught 7. Thirteen had no check of their own: six downloads at once with two places
kept for the card on screen, the order of the downloads, the copies the browser already holds, one look a minute for a
release, how often a download reports its progress, sixteen library packs at once, a window of 128 files, the idle
start, Listen's short first recording, the learner page's 304 without a read of R2, the two seconds the newest release
is remembered, the edge cache in the Worker's own settings, and a delayed sign-in code that leaves by itself.

**Decision.** [One list](../quality/optimisations.md) says what must stay, which decision made it, and which test, size
budget or cost budget fails when it goes. `tools/quality/optimisations.test.mjs` checks on every pull request that each
of them exists. Each of the thirteen now has a test, seen to fail with the loss in place.

The service worker is tested whole, in Node, with its own storage and a site whose answers the test holds back
(`tools/quality/support/service-worker.mjs`). A browser cannot show how many requests wait for each other. This can, in
about a second, and it is the safety net for changing that file.

**What it does not do.** It does not prove speed on a phone: [the protocol](../quality/performance-protocol.md) does.
It does not run the losses again. Whoever changes a row repeats that by hand, for that row.
