# 0488 Keep interactive staging sessions on the Mac

**Accepted.** Extends [0206](0206-full-command.md), [0246](0246-staging-response-checks.md)
and [0432](0432-weekly-security.md). The five steps in [0486](0486-check-staging-steps.md)
still have to pass in one attempt, of Verify staging since
[0513](0513-verify-the-code-verify-staging.md).

Changing accounts by signing out revoked the copy of the session in Actions.
The owner also needs to check the two existing staging accounts without giving
a hosted job access to the owner's Google or Fluent session.

The Mac starts Full or a manual weekly review from clean main. Check each
configured address, its role and Admin access in a separate private Chrome
profile. Chrome performs sign-in and renewal. A signed-out profile gets one
interactive sign-in. No credentials, session exports, account data or response
bodies leave the Mac for GitHub. No special Worker login is allowed.

The trusted Mac makes the same five marked reads as the hosted check and
sends selected policy headers through the main-only environment. The random
marker labels requests and grants no access. Trust in the collector comes
from permission to set that environment's secrets. The digest in the dispatch
identifies the sample. It grants no access. Verify the digest, workflow, run number, first
attempt, commit, age, generation and public manifest in Actions. Rebuild the
offline inputs there. An absent or invalid requested sample stops the job.
A concurrent write can invalidate a waiting check. Run one at a time.

This needs an unlocked Mac and occasional interactive sign-in. A hosted
schedule cannot open a Mac profile. It retains the original dedicated test
account path and fails without valid access. The [runbook](../operations/deploy.md#security-scope-and-cloudflare-waf)
describes both paths.
