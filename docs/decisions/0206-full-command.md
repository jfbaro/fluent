# 0206 Dispatch one Full run and report every required job

**Accepted.** Amend 0178. Keep the manual CI workflow for Full and make the npm command follow its exact run URL. Compare the clean checkout with remote main before dispatch and check the returned run’s commit afterwards. Never follow the most recent run by time alone. A separate Light workflow cannot produce this summary.

Keep four parts per browser and one job per browser and release generation. Give each browser part an hour for the extra journeys. Finish with one required summary, even on failure. A missing, skipped or failed group blocks it. Keep the existing informational performance samples. Use the same self-repository prefix (`$/`) as main and check that each file exists. The previous draft used `./`, which the workflow scan rejected. This follows [GitHub’s workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax).
