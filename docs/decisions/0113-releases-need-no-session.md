# 0113 Releases need no session

**Status.** Accepted. Recorded on 14 December 2026. Changes part of
[0106](0106-no-phone-stays-behind-in-silence.md); found by the audit of
[0108](0108-every-release-is-rehearsed-on-old-phones.md).

**Context.** 0106 made a phone whose session ended say so and offer Sign in again, but only from the release that
carries 0106. A phone still on an earlier release (every production generation up to 8) has no way to ask. The Worker
served release manifests and catalog text only to a signed-in phone, so a phone on such a release whose cookie ran
out before it ever opened online after the next production release would be refused that release forever, and keep
the release that cannot ask (R112). Such a release never renews its cookie, so it runs out 180 days after sign-in: a learner who signed in in mid-December 2026 and did not open the app online between the next production release and mid-June 2027 would have stayed on December's Fluent for good.

Nothing in those files needs protecting: the learner code (`/assets/`) was already public, and the release manifests
and catalog text are built from the public repository. Only the recordings cost money to serve.

**Decision.**

- The Worker serves `/releases/` and `/content/` to anyone, like `/assets/`, with the same immutable, public caching.
  `/audio/` still needs a session (decision 0019 limits what recordings may cost).
- So every phone, signed in or not, takes every new release. A phone whose session ended takes the release that
  carries 0106, which then asks it to sign in again (once a day, online, after the first card), for recordings and
  sync.
- The service worker no longer relies on the Worker's refusal to keep a visitor from downloading: a phone with nothing
  installed starts its first setup only when the signed-in app asks (the `setup` message after the first card). A
  setup that stopped halfway, and every update, go on at any look. Someone who opens the welcome and never signs in
  downloads no release.
- The worker still says "waits for a sign-in" when a Worker refuses a release, as one rolled back to before this
  decision would.

**Considered.** Asking the old phones to sign in from the new service worker (it reaches every phone, since `/sw.js`
is public): it could only do it by sending a launch to the sign-in screen, which would put the network before the
first card, against offline first. Renewing cookies from the service worker's requests: an expired cookie is never
sent, so it cannot be renewed.

**Consequences.** Tests: `worker/src/release/objects.test.ts` (what a phone without a session gets, R112) and
`tests/browser/updates.spec.ts` (a phone whose session ended still takes every new release and asks to sign in again;
someone who has not signed in downloads no release; Check for updates when a Worker refuses a release). Anyone can
download a release's manifest and catalog text, as anyone could already read them in the repository; each file is
one R2 read, as for `/assets/`.
