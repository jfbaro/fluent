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

The weekly review cannot publish or approve a release. Keep the existing
manual Full policy in [0246](0246-staging-response-checks.md) until two
dedicated staging accounts are ready. A skipped sample in Full provides
no evidence for the weekly result. The separate change in
[PR 346](https://github.com/jfbaro/fluent/pull/346) requires that evidence
for releases too.
