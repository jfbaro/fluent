# Crowd test, 50 learners

[Decision 0263](../../decisions/0263-crowd-test.md) · [How to run it](../../operations/load-test.md#check-many-learners-at-once) · Raw: [crowd-50-2026-12-23T04-33-26.664Z.json](crowd-50-2026-12-23T04-33-26.664Z.json)

**Passed.** 2026-12-23T04:33:26.664Z, commit `f5e7f2e`, seed 20261218, 1.4 minutes on
Intel(R) Xeon(R) Processor @ 2.10GHz (4 cores), linux 6.18.44-fc-v5705 x64, Node v22.24.0. Local workerd on loopback:
the timings compare code on one machine and are not Cloudflare's. Previous run: 2026-12-23T03:26:44.538Z, passed.

## Who took part

50 learners on 117 phones: 34 with accounts from before,
8 signing up during the run, 8 with a history in the old D1 table and old
cookies (0 of them never came back). 11 phones signed in and restored
while the learner's other phones kept saving.

## Must be zero

| Check | Found | Zero |
| --- | --- | --- |
| Differences between a phone and what its learner did (25,278 comparisons) | 0 | yes |
| Failed requests not caused by a planned restart | 0 | yes |
| Gaps in an account’s batch numbers | 0 | yes |
| Batches in an account that its phones never sent | 0 | yes |
| Confirmed batches missing or renumbered | 0 | yes |
| Usage uploads not stored as last accepted | 0 | yes |
| Days or people with wrong usage totals | 0 | yes |
| Usage reports over a month old left in D1 | 0 | yes |
| Old D1 progress rows left 30 days after each verified copy | 0 | yes |
| Emails sent twice for one code | 0 | yes |
| Requests Resend refused for pace | 0 | yes |
| Requests to any host but Resend | 0 | yes |

## Learner stores

50 accounts checked. 44 folded old answers into a checkpoint during the run
(87 proposals sent, 54 checkpoint pages read). 8 of
8 legacy histories were copied and verified, 126 old D1 rows before retirement.
90 store restarts, 17 restarts of the usage tally and
1 of the whole Worker during study gave 167 failed requests, all retried.
Maintenance ran 13 times during traffic. 528 phones' usage days were checked
(0 sent again after an upload got no answer), 12 older reports had moved from D1 into
their stores, and the totals of 63 days were added up again.

## Sign-in codes

Busiest second at Resend: 3 requests (at most 7). 20 requests carried
20 emails in 0 batches. On purpose, 0 attempts failed and
0 replies were lost after Resend took the email; 0 repeats were
answered without a second email.

| When | Codes | Signed in | Waited in line | Email before the answer | Email p50 / p95 / p99 ms | Code used twice |
| --- | --- | --- | --- | --- | --- | --- |
| quiet | 5 | 5 | 0 | 5 | 130 / 175 / 175 | 0 |
| sign-up burst | 3 | 3 | 0 | 3 | 747 / 770 / 770 | 0 |
| new phone | 11 | 11 | 0 | 11 | 119 / 525 / 525 | 0 |

## Requests

7,300 requests. Phases in seconds: study 69.7, burst 2, herd 0.8, check 2.4.

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| code | 40 | 125.7 | 862.4 | 902.1 | 902.1 | no answer: 1, 200: 39 |
| reuse | 19 | 8.9 | 280.5 | 280.5 | 280.5 | 401: 19 |
| sync | 6,713 | 72.6 | 495.7 | 662.6 | 1,275.1 | no answer: 149, 200: 6,548, 500: 16 |
| usage | 528 | 78.9 | 275 | 453.5 | 570 | no answer: 1, 200: 527 |

While the sign-up burst lasted:

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| sync | 669 | 95 | 575 | 608.6 | 632.9 | 200: 669 |
| usage | 55 | 96.9 | 262.8 | 280.4 | 280.4 | 200: 55 |
| code | 7 | 819.3 | 902.1 | 902.1 | 902.1 | 200: 7 |
| reuse | 3 | 259.7 | 280.5 | 280.5 | 280.5 | 401: 3 |

When everyone came back online at once:

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| sync | 140 | 302.6 | 461.6 | 470.4 | 470.8 | 200: 140 |
