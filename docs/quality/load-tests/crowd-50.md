# Crowd test, 50 learners

[Decision 0263](../../decisions/0263-crowd-test.md) · [How to run it](../../operations/load-test.md#check-many-learners-at-once) · Raw: [crowd-50-2026-12-18T22-00-28.537Z.json](crowd-50-2026-12-18T22-00-28.537Z.json)

**Passed.** 2026-12-18T22:00:28.537Z, commit `6b63c5d`, seed 20261218, 1.4 minutes on
Intel(R) Xeon(R) Processor @ 2.10GHz (4 cores), linux 6.18.44-fc-v2836 x64, Node v22.23.5. Local workerd on loopback:
the timings compare code on one machine and are not Cloudflare's. Previous run: 2026-12-18T21:38:48.985Z, failed.

## Who took part

50 learners on 117 phones: 34 with accounts from before,
8 signing up during the run, 8 with a history in the old D1 table and old
cookies (0 of them never came back). 11 phones signed in and restored
while the learner's other phones kept saving.

## Must be zero

| Check | Found | Zero |
| --- | --- | --- |
| Differences between a phone and what its learner did (25,353 comparisons) | 0 | yes |
| Failed requests not caused by a planned restart | 0 | yes |
| Gaps in an account’s batch numbers | 0 | yes |
| Batches in an account that its phones never sent | 0 | yes |
| Confirmed batches missing or renumbered | 0 | yes |
| Usage uploads not stored as last accepted | 0 | yes |
| Closed usage days with wrong totals | 0 | yes |
| Raw usage rows left after closing | 0 | yes |
| Old D1 progress rows left 30 days after each verified copy | 0 | yes |
| Emails sent twice for one code | 0 | yes |
| Requests Resend refused for pace | 0 | yes |
| Requests to any host but Resend | 0 | yes |

## Learner stores

50 accounts checked. 47 folded old answers into a checkpoint during the run
(93 proposals sent, 58 checkpoint pages read). 8 of
8 legacy histories were copied and verified, 126 old D1 rows before retirement.
84 store restarts and 1 restart of the whole Worker during study gave
124 failed requests, all retried. Maintenance ran 13 times during traffic.
114 phones' usage days were checked (0 sent again after an upload got no answer) and
6 old days were closed into totals.

## Sign-in codes

Busiest second at Resend: 3 requests (at most 7). 19 requests carried
19 emails in 0 batches. On purpose, 0 attempts failed and
0 replies were lost after Resend took the email; 0 repeats were
answered without a second email.

| When | Codes | Signed in | Waited in line | Email before the answer | Email p50 / p95 / p99 ms | Code used twice |
| --- | --- | --- | --- | --- | --- | --- |
| quiet | 5 | 5 | 0 | 5 | 131 / 177 / 177 | 0 |
| sign-up burst | 3 | 3 | 0 | 3 | 322 / 344 / 344 | 0 |
| new phone | 11 | 11 | 0 | 11 | 157 / 284 / 284 | 0 |

## Requests

7,519 requests. Phases in seconds: study 65.3, burst 1, herd 1.3, check 3.3.

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| code | 38 | 133.2 | 670.2 | 670.3 | 670.3 | 200: 38 |
| reuse | 19 | 10.2 | 165.2 | 165.2 | 165.2 | 401: 19 |
| sync | 6,865 | 145.5 | 276.2 | 503.9 | 589.2 | no answer: 111, 200: 6,750, 500: 4 |
| usage | 597 | 138.9 | 227.3 | 290.9 | 338.6 | no answer: 9, 200: 588 |

While the sign-up burst lasted:

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| sync | 228 | 252.9 | 408.3 | 422.3 | 425.6 | 200: 228 |
| usage | 16 | 155.7 | 338.6 | 338.6 | 338.6 | 200: 16 |
| code | 6 | 339.8 | 670.3 | 670.3 | 670.3 | 200: 6 |
| reuse | 3 | 84.4 | 85.1 | 85.1 | 85.1 | 401: 3 |

When everyone came back online at once:

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| sync | 151 | 480.6 | 506.8 | 510.8 | 516.9 | 200: 151 |
