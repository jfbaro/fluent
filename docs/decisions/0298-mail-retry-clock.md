# 0298 Test both sides of the mail retry time

Accepted on 18 December 2026. Keep the queue rule in [0262](0262-codes-leave-at-once.md).

[The first failure on 53298b3](https://github.com/jfbaro/fluent/actions/runs/50424427427/job/155582381560)
was a time assumption in R270. A failed delivery waits between 1,000 and 2,000 ms.
After 1,001 ms the retry might already be due. It then deserves its place in line.

Set the delay in the test only. Check that a future retry lets a new code through
and a due retry keeps its place. Leave delivery, the clock in the Worker and
the test limits alone.
