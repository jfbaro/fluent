# 0432 Review security every week

**Current scope.** [0488](0488-staging-browser-checks.md) adds a protected browser sample for Mac dispatches. The Monday schedule uses [dedicated sessions](0489-weekly-staging-sessions.md) that renew with use.

Accepted on 20 December 2026. Amends 0025, 0205, 0246 and 0247.

Require the two authenticated samples for a weekly pass. Missing access,
a failed check or a missing result stops the review. Never grant access
through a special sign-in path or a firewall exception.

Every Monday at 06:17 UTC the default branch runs the repository checks,
including CodeQL and OSV, and local account and privacy tests. A separate
job checks public staging policies and the release manifest even when the
two sessions are unavailable. The summary requires matching generations.
It reports the observed release separately from the commit under test.
A failed review is visible in Actions. A configured owner Telegram channel
also receives the run link. Monitor missed runs independently of Actions.

Keep the three secrets in the main-only environment. Both callers
[pass only their names](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows#using-inputs-and-secrets-in-a-reusable-workflow).
Only the capture step uses them. The workflow also checks for empty values.

## Release checks

The initial rollout enabled Weekly security first, leaving Full under
[0246](0246-staging-response-checks.md). Full now requires both samples
as well. A missing marker, an expired session or a failed check stops
publication. Check the test accounts before requesting Full.

Neither review deploys. Full still runs on the exact main commit before
staging changes. At deploy, the existing outside check now verifies that
the learner's save forbids storage. Before recording a staging pass, the
deployer matches the served generation, release ID and manifest digest
to the published build and rechecks the checkout. The earlier authenticated
sample cannot stand in for this check. The production approval stays in place.
