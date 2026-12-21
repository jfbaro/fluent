# 0454 Measure each installed launch in a fresh browser

**Accepted.** Refines [0025](0025-quality-and-security-checks.md).

[Progress failed](https://github.com/jfbaro/fluent/actions/runs/50710622406/job/156480056417)
at 513 ms of blocking time. The longest task ended before the first page script
was requested. Local Chrome traces showed debugger and garbage collection work
before the new document loaded. In two groups of three launches, reusing the
browser gave 105, 171, 212 ms and 0, 0, 0 ms. Reopening it gave 3, 4, 7 ms
and 24, 6, 59 ms. A restart can cost time too.

Close Chrome after signing in. For each installed sample reopen the same
profile so the account, library and service worker survive. Reject the sample
if the worker did not serve the requested page or the app went elsewhere.
Keep all three samples, the median by performance score, the same throttling
and the 500 ms limit. Signing in and the app on the phone are unchanged.
