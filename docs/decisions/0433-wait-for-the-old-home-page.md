# 0433 Wait for the old home page before opening the phone

**Accepted.** Apply [0218](0218-browser-start.md) to the first half of
[0108](0108-every-release-is-rehearsed-on-old-phones.md). Keep [0430](0430-old-phone-install.md).

The [Chrome trace for generation 4](https://github.com/jfbaro/fluent/actions/runs/50695808322/job/156433295664)
shows a 200 from the sign-in API, a 503 on the first navigation, then the local publication.
The phone waited for sign-in on a page that could never navigate there. It had not reached the
service worker stall in R54. We have no trace to establish what happened on generations 5 and 9.

All seven old configurations checked the API. Use the learner root as Playwright’s readiness
check for the old release. Keep its code, first navigation, browser settings and time limits.
The candidate still has to replace an existing release and prove that its own manifest arrived.
