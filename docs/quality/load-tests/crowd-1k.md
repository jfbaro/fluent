# Crowd test, 1k learners

[Decision 0263](../../decisions/0263-crowd-test.md) · [How to run it](../../operations/load-test.md#check-many-learners-at-once) · Raw: [crowd-1k-2026-12-18T22-30-17.931Z.json](crowd-1k-2026-12-18T22-30-17.931Z.json)

**Passed.** 2026-12-18T22:30:17.931Z, commit `5acecd0`, seed 20261218, 7.9 minutes on
Intel(R) Xeon(R) Processor @ 2.10GHz (4 cores), linux 6.18.44-fc-v2836 x64, Node v22.23.5. Local workerd on loopback:
the timings compare code on one machine and are not Cloudflare's. Previous run: 2026-12-18T22:15:00.022Z, failed.

## Who took part

1,000 learners on 2,232 phones: 705 with accounts from before,
193 signing up during the run, 102 with a history in the old D1 table and old
cookies (20 of them never came back). 225 phones signed in and restored
while the learner's other phones kept saving.

## Must be zero

| Check | Found | Zero |
| --- | --- | --- |
| Differences between a phone and what its learner did (469,758 comparisons) | 0 | yes |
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

1,000 accounts checked. 880 folded old answers into a checkpoint during the run
(1,609 proposals sent, 968 checkpoint pages read). 102 of
102 legacy histories were copied and verified, 1,388 old D1 rows before retirement.
350 store restarts and 1 restart of the whole Worker during study gave
3,609 failed requests, all retried. Maintenance ran 71 times during traffic.
2,160 phones' usage days were checked (14 sent again after an upload got no answer) and
6 old days were closed into totals.

## Sign-in codes

Busiest second at Resend: 7 requests (at most 7). 151 requests carried
421 emails in 6 batches. On purpose, 8 attempts failed and
3 replies were lost after Resend took the email; 3 repeats were
answered without a second email.

| When | Codes | Signed in | Waited in line | Email before the answer | Email p50 / p95 / p99 ms | Code used twice |
| --- | --- | --- | --- | --- | --- | --- |
| quiet | 5 | 5 | 0 | 5 | 129 / 173 / 173 | 0 |
| sign-up burst | 188 | 188 | 181 | 7 | 5,224 / 5,407 / 5,408 | 0 |
| new phone | 225 | 225 | 136 | 109 | 1,405 / 17,875 / 18,405 | 0 |

## Requests

141,342 requests. Phases in seconds: study 370.2, burst 20.9, herd 13, check 52.2.

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| code | 846 | 1,115.2 | 1,313.9 | 1,839.9 | 1,947.2 | no answer: 7, 200: 839 |
| reuse | 418 | 462.4 | 668.9 | 716.9 | 862.1 | no answer: 4, 401: 414 |
| sync | 129,476 | 515.1 | 829.7 | 1,190 | 1,495 | no answer: 3,461, 200: 126,001, 500: 14 |
| usage | 10,602 | 534.3 | 753.7 | 944.1 | 1,315.7 | no answer: 126, 200: 10,475, 500: 1 |

While the sign-up burst lasted:

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| sync | 5,600 | 445.8 | 1,374.3 | 1,429 | 1,464 | 200: 5,599, 500: 1 |
| code | 376 | 1,151.9 | 1,313.9 | 1,850.8 | 1,852.1 | 200: 376 |
| usage | 377 | 448.2 | 1,186.8 | 1,314.7 | 1,315.7 | 200: 377 |
| reuse | 188 | 432.8 | 516.2 | 523 | 523 | 401: 188 |

When everyone came back online at once:

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| sync | 2,856 | 800.3 | 1,372.6 | 1,437.5 | 1,467.9 | 200: 2,856 |
