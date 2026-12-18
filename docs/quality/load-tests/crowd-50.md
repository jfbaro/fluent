# Crowd test, 50 learners

[Decision 0263](../../decisions/0263-crowd-test.md) · [How to run it](../../operations/load-test.md#check-many-learners-at-once) · Raw: [crowd-50-2026-12-18T21-38-48.985Z.json](crowd-50-2026-12-18T21-38-48.985Z.json)

**FAILED.** 2026-12-18T21:38:48.985Z, commit `4f0ecf5`, seed 20261218, 2.3 minutes on
Intel(R) Xeon(R) Processor @ 2.10GHz (4 cores), linux 6.18.44-fc-v2836 x64, Node v22.23.5. Local workerd on loopback:
the timings compare code on one machine and are not Cloudflare's. Previous run: 2026-12-18T21:33:45.403Z, failed.

## Who took part

50 learners on 116 phones: 34 with accounts from before,
8 signing up during the run, 8 with a history in the old D1 table and old
cookies (0 of them never came back). 10 phones signed in and restored
while the learner's other phones kept saving.

## Must be zero

| Check | Found | Zero |
| --- | --- | --- |
| Differences between a phone and what its learner did (25,675 comparisons) | 4 | **NO** |
| Failed requests not caused by a planned restart | 0 | yes |
| Gaps in an account’s batch numbers | 0 | yes |
| Batches in an account that its phones never sent | 0 | yes |
| Confirmed batches missing or renumbered | 0 | yes |
| Usage uploads not stored as last accepted | 1 | **NO** |
| Closed usage days with wrong totals | 0 | yes |
| Raw usage rows left after closing | 0 | yes |
| Old D1 progress rows left 30 days after each verified copy | 0 | yes |
| Emails sent twice for one code | 0 | yes |
| Requests Resend refused for pace | 0 | yes |
| Requests to any host but Resend | 0 | yes |

First differences:

- learner 12: phone 2: cards (missing ["{\"id\":\"u-12-a\",\"hidden\":false,\"memory\":\"{\\\"s\\\":30.08119912,\\\"d\\\":5.29774065,\\\"due\\\":1802296536015,\\\"last\\\":1799445336015,\\\"st\\\":2,\\\"ss\\\":\\\"review\\\",\\\"reps\\\":6,\\\"lapses\\\":1,\\\"sd\\\":33,\\\"ls\\\":0}\"}"], extra [])
- learner 12: phone 3: cards (missing ["{\"id\":\"u-12-a\",\"hidden\":false,\"memory\":\"{\\\"s\\\":30.08119912,\\\"d\\\":5.29774065,\\\"due\\\":1802296536015,\\\"last\\\":1799445336015,\\\"st\\\":2,\\\"ss\\\":\\\"review\\\",\\\"reps\\\":6,\\\"lapses\\\":1,\\\"sd\\\":33,\\\"ls\\\":0}\"}"], extra [])
- learner 12: phone 4: cards (missing ["{\"id\":\"u-12-a\",\"hidden\":false,\"memory\":\"{\\\"s\\\":30.08119912,\\\"d\\\":5.29774065,\\\"due\\\":1802296536015,\\\"last\\\":1799445336015,\\\"st\\\":2,\\\"ss\\\":\\\"review\\\",\\\"reps\\\":6,\\\"lapses\\\":1,\\\"sd\\\":33,\\\"ls\\\":0}\"}"], extra [])
- learner 12: u-12-a: a deleted expression has no card (true instead of false)

## Learner stores

50 accounts checked. 44 folded old answers into a checkpoint during the run
(85 proposals sent, 53 checkpoint pages read). 8 of
8 legacy histories were copied and verified, 126 old D1 rows before retirement.
86 store restarts and 1 restart of the whole Worker during study gave
138 failed requests, all retried. Maintenance ran 13 times during traffic.

## Sign-in codes

Busiest second at Resend: 3 requests (at most 7). 19 requests carried
19 emails in 0 batches. On purpose, 0 attempts failed and
0 replies were lost after Resend took the email; 0 repeats were
answered without a second email.

| When | Codes | Signed in | Waited in line | Email before the answer | Email p50 / p95 / p99 ms | Code used twice |
| --- | --- | --- | --- | --- | --- | --- |
| quiet | 5 | 5 | 0 | 5 | 128 / 176 / 176 | 0 |
| sign-up burst | 3 | 3 | 0 | 3 | 363 / 390 / 390 | 0 |
| new phone | 11 | 10 | 0 | 11 | 158 / 325 / 325 | 0 |

## Requests

7,427 requests. Phases in seconds: study 65.7, burst 0.9, herd 0.9, check 3.5.

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| code | 38 | 129.6 | 634.4 | 634.4 | 634.4 | no answer: 1, 200: 37 |
| reuse | 18 | 6.1 | 148.2 | 148.2 | 148.2 | 401: 18 |
| sync | 6,804 | 144.9 | 258.5 | 562.8 | 607.7 | no answer: 124, 200: 6,674, 500: 6 |
| usage | 567 | 130.1 | 222 | 293.6 | 371 | no answer: 6, 200: 560, 500: 1 |

While the sign-up burst lasted:

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| sync | 212 | 201.1 | 281.9 | 292.5 | 304.9 | 200: 212 |
| usage | 17 | 201.2 | 304.3 | 304.3 | 304.3 | 200: 17 |
| code | 6 | 229.3 | 634.4 | 634.4 | 634.4 | 200: 6 |
| reuse | 3 | 25.9 | 148.2 | 148.2 | 148.2 | 401: 3 |

When everyone came back online at once:

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| sync | 145 | 556.3 | 570.7 | 580.2 | 582.2 | 200: 145 |
