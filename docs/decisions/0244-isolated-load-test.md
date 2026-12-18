# 0244 Replay learner traffic on a temporary Worker

Accepted on 18 December 2026. Adds a local check to 0203. The live launch
rehearsal in 0154 and section 14.7 of the scale assessment stays separate.

Even a small run could exhaust the shared daily allowance. Use the open
source k6 CLI and Wrangler's local runtime on loopback with fresh D1, R2,
cache and SQLite learner stores. Give the command no remote target, mail
service or site credentials. Remove its state even on failure. No test
route or instrumentation ships in the Worker.

Count distinct synthetic learner days. Use anonymous counts from local
browser use or an existing Admin usage export. Read the export locally
and pass only online launch and rating counts to k6. Identify assumptions
separately. Keep the hour from PR #140 in the mix for comparison.
Save aggregate results by size, including
errors and the difference from the previous run. The first run sets a
baseline. A developer machine costs time and disk space. Its CPU and
response times cannot establish billed CPU, global capacity or real email
delivery.
