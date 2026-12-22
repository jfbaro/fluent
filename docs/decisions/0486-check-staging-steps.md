# 0486 Check the individual staging steps before publishing

**Accepted.** Tightens [0207](0207-full-before-publish.md). The skip allowed by
[0246](0246-staging-response-checks.md) cannot authorise publication. [0513](0513-verify-the-code-verify-staging.md) asks for the steps in Verify staging.

[Full for generation 35](https://github.com/jfbaro/fluent/actions/runs/50717232122/job/156501074489)
passed with both tools and the report upload skipped. A successful job alone
cannot tell us whether they ran.

Before either site changes, check the steps GitHub already returns for
the first Full attempt. Require one successful capture, ZAP check, Nuclei
check, report upload and final evidence check. A missing or renamed step
blocks publication. Test the names against the workflow so a rename is
caught in the pull request. This adds no network calls or credentials.
