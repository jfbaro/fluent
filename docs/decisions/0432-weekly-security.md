# 0432 Require staging evidence and review security every week

Accepted on 20 December 2026. Amends 0025, 0205, 0246 and 0247.

A missing marker used to leave a green job even when neither account had
been checked. Both Full and Weekly security now require the same read-only
staging evidence. Missing access, a failed check or a missing result stops
the review. This can hold a release while a test session needs renewal.
Never grant access through a special sign-in path or a firewall exception.

Every Monday at 06:17 UTC the default branch runs the repository checks,
including CodeQL and OSV, and local account and privacy tests. A separate
job checks public staging policies and the release manifest even when the
two sessions are unavailable. The summary requires matching generations.
It reports the observed release separately from the commit under test.
A failed review is visible in Actions. A configured owner Telegram channel
also receives the run link. Monitor missed runs independently of Actions.

Neither review deploys. Full still runs on the exact main commit before
staging changes. At deploy, the existing outside check now verifies that
the learner's save forbids storage. Before recording a staging pass, the
deployer matches the served generation, release ID and manifest digest
to the published build and rechecks the checkout. The earlier authenticated
sample cannot stand in for this check. The production approval stays in place.
