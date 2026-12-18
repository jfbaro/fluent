# Crowd test, 1k learners

[Decision 0263](../../decisions/0263-crowd-test.md) · [How to run it](../../operations/load-test.md#check-many-learners-at-once) · Raw: [crowd-1k-2026-12-18T22-15-00.022Z.json](crowd-1k-2026-12-18T22-15-00.022Z.json)

**FAILED.** 2026-12-18T22:15:00.022Z, commit `151cf87`, seed 20261218, 9.6 minutes on
Intel(R) Xeon(R) Processor @ 2.10GHz (4 cores), linux 6.18.44-fc-v2836 x64, Node v22.23.5. Local workerd on loopback:
the timings compare code on one machine and are not Cloudflare's. Previous run: 2026-12-18T22:02:02.074Z, failed.

## Who took part

1,000 learners on 2,182 phones: 705 with accounts from before,
193 signing up during the run, 102 with a history in the old D1 table and old
cookies (20 of them never came back). 175 phones signed in and restored
while the learner's other phones kept saving.

## Must be zero

| Check | Found | Zero |
| --- | --- | --- |
| Differences between a phone and what its learner did (446,329 comparisons) | 0 | yes |
| Failed requests not caused by a planned restart | 81 | **NO** |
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

Unexpected answers: {"code 401":81}

## Learner stores

919 accounts checked. 808 folded old answers into a checkpoint during the run
(1,499 proposals sent, 899 checkpoint pages read). 102 of
102 legacy histories were copied and verified, 1,388 old D1 rows before retirement.
480 store restarts and 1 restart of the whole Worker during study gave
4,820 failed requests, all retried. Maintenance ran 91 times during traffic.
2,020 phones' usage days were checked (19 sent again after an upload got no answer) and
6 old days were closed into totals.

## Sign-in codes

Busiest second at Resend: 7 requests (at most 7). 146 requests carried
370 emails in 7 batches. On purpose, 8 attempts failed and
2 replies were lost after Resend took the email; 3 repeats were
answered without a second email.

| When | Codes | Signed in | Waited in line | Email before the answer | Email p50 / p95 / p99 ms | Code used twice |
| --- | --- | --- | --- | --- | --- | --- |
| quiet | 5 | 5 | 0 | 5 | 126 / 175 / 175 | 0 |
| sign-up burst | 188 | 107 | 181 | 7 | 3,354 / 9,684 / 9,686 | 0 |
| new phone | 176 | 175 | 101 | 112 | 740 / 5,118 / 6,106 | 0 |

## Requests

133,416 requests. Phases in seconds: study 470.8, burst 21, herd 14.2, check 54.8.

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| code | 744 | 1,095.7 | 1,437 | 2,089.2 | 2,143.8 | no answer: 6, 200: 657, 401: 81 |
| reuse | 287 | 542.3 | 733.8 | 1,058.7 | 1,124.5 | no answer: 1, 401: 286 |
| sync | 122,647 | 555.9 | 881.7 | 1,197 | 1,898.7 | no answer: 4,680, 200: 117,942, 500: 25 |
| usage | 9,738 | 576.1 | 827.2 | 1,034.9 | 1,475.4 | no answer: 107, 200: 9,629, 500: 2 |

While the sign-up burst lasted:

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| sync | 5,224 | 534.9 | 1,220.3 | 1,460.8 | 1,509.9 | 200: 5,222, 500: 2 |
| code | 376 | 1,258.4 | 1,437 | 2,142.7 | 2,143.8 | 200: 295, 401: 81 |
| usage | 328 | 527.4 | 790.1 | 1,438.4 | 1,475.4 | 200: 327, 500: 1 |
| reuse | 107 | 410.3 | 579.7 | 579.8 | 579.8 | 401: 107 |

When everyone came back online at once:

| Route | Requests | p50 ms | p95 ms | p99 ms | Max ms | Answers |
| --- | --- | --- | --- | --- | --- | --- |
| sync | 2,678 | 866.8 | 1,326.2 | 1,399.7 | 1,461.3 | 200: 2,678 |
