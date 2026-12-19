# 0055 Updates reach an app left open

**Current scope.** A session is no longer required for release files
([0113](0113-releases-need-no-session.md)). The first setup still follows sign-in. See
[0106](0106-no-phone-stays-behind-in-silence.md) for recovery and [0145](0145-settings-groups-by-subject.md)
for About Fluent.

**Amended by** [0106](0106-no-phone-stays-behind-in-silence.md): Check for updates says what a found release waits
for (its download, a sign-in or room on the phone), and an ended session offers Sign in again on All done.

**Status.** Accepted. Amends [0004](0004-lookahead-and-update-discovery.md) and
[0039](0039-immutable-releases.md).

**Context.** On 13 December 2026 the owner saw a phone browser stay on an old version of Fluent. Part of it was that
nothing new had been published yet, but the code also had three ways to keep a phone on an old version:

- 0004 says the app looks for a new release "after launch and when the app resumes". It only looked at launch. A
  phone rarely launches Fluent again: the Home Screen app and the browser tab usually come back from the background
  with the old page still loaded.
- A new release is staged before it is used. If reading it failed for a moment (a dropped connection while the list
  of recordings loaded), the service worker refused that release for good, and the phone waited for the next
  publication. The same happened to a release made for a newer service worker, even after that worker arrived.
- A new release counts as healthy once the first card is on screen. A learner who was signed out never reached the
  first card, so after three opens the release was rolled back as if it had failed to start.

**Decision.**

- The app asks the service worker to look for a new release when it comes back to the front and when it comes back
  online, as well as at launch. The worker still looks at most once a minute unless the learner taps Check for
  updates.
- A release that is ready opens when the learner comes back to the study card after five minutes or more away, the
  same time away that starts a new session in usage statistics (`lib/usage/session.ts`). The page loads again from the
  phone, with no network wait. It does not happen on any other screen (a typed expression or Listen could be lost),
  after a shorter time away, or if the learner touches the screen before the worker answers.
- A release that cannot be staged yet stays the candidate and is tried again at the next check. A release that needs
  a newer service worker asks the browser for it. Only a release that fails to start twice is refused for good.
- Sign in on screen counts as a good start, as the first card does. A failure to read the account on the phone
  still does not.

**Consequences.** A phone that is online moves to a new release the next time the learner comes back to study after
a break, without closing the app. Learners do nothing. A release can still be rolled back: by the owner, as a new
publication, or by the phone after two failed starts. Each return to the app costs one small request for the
learner page, at most once a minute.
