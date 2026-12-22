# 0198 Light between batches, Full before publishing

**Accepted**, amended by [0513](0513-verify-the-code-verify-staging.md). This amends [0178](0178-release-on-demand.md), [0025](0025-quality-and-security-checks.md) and [0108](0108-every-release-is-rehearsed-on-old-phones.md). Keep quick checks, security and smoke on pull requests. Keep their speed. Add a real backup file round trip to the core journeys for Light. Use the same selection locally and on GitHub.

Keep CI as the manual Full workflow. A separate Light workflow cannot displace its result. The Full command sends the clean main commit to GitHub and follows that run. This costs runner time, but uses the same clean databases, browsers and old releases as the publish check. A local run cannot prove what GitHub tested.

Require one successful run with all parts, all listed generations, quality, security, dependency licences and action costs. Check it even at the remote publishing entry point. Keep local fixtures, emergency rollback and the staging pass for production (0063, 0081). Do not retry a failed journey, even during old phone setup. Keep the first failure and diagnose it.

Measure costs with synthetic accounts and local bindings. Keep actual database counts separate from local CPU estimates. Review tools used only during development separately from libraries distributed with Fluent (0122). No blanket exception for development dependencies.

Keep access controls under test locally. Repository checks do not need a deployed admin session, a WAF exception or a production target. They cannot certify a live authenticated scan. A release candidate has not reached staging yet, so a check of the current staging site alone would examine the previous code.
