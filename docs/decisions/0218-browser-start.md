# 0218 Start browser journeys when the learner page is available

**Accepted.** On a fresh local Worker the sign-in API answered before the first publication.
Chrome opened a 503 page and waited for Welcome until the test expired (R233).

Use the learner root as Playwright’s readiness check for browser journeys. It can take a few
extra local requests during setup. Keep the first navigation and every timeout unchanged.
An upgrade rehearsal starts with a working older release and still checks the new manifest
itself ([0108](0108-every-release-is-rehearsed-on-old-phones.md)).
