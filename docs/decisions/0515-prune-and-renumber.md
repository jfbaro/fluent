# 0515 Shorter commandments in order, and no silent skips

**Accepted** on 22 December 2026. Amends [0040](0040-engineering-commandments.md) and
[0308](0308-code-by-context.md). Part of the stability plan the owner approved on 21 December.

**Why.** New rules took the next free number wherever they belonged, so rule 63 sat between 15 and 16 and
rule 58 between 19 and 61. Several rules said the same thing twice. Five decisions in use since 19 December
were still listed as Proposed. Six browser tests could skip themselves when a fixture went missing, and the
run stayed green with nothing proved.

**The commandments.** 66 rules become 59, numbered in the order they are read. Six groups that
repeated each other are now one rule each: what they ask stays, the repeated sentences went. The two performance sections are one, and
documentation has its own. Every citation in the code and the documents was changed, including in older
records, because a link to the wrong rule is worse than an edited one. This table finds the rule an old pull
request or message meant.

| Was | Is | Was | Is | Was | Is |
| --- | --- | --- | --- | --- | --- |
| 7, 8, 9 | 7 | 23 | 25 | 31 | 43 |
| 10 | 8 | 24 | 26 | 32 | 44 |
| 11 | 9 | 25 | 27 | 33 | 45 |
| 12 | 10 | 55 | 28 | 59 | 46 |
| 13 | 11 | 56 | 29 | 34 | 47 |
| 14 | 12 | 57 | 30 | 35 | 48 |
| 15 | 13 | 26, 53 | 31 | 36 | 49 |
| 63 | 14 | 27 | 32 | 37 | 50 |
| 16 | 15 | 60 | 33 | 38 | 51 |
| 17 | 16 | 28, 47 | 34 | 39 | 52 |
| 18 | 17 | 64 | 35 | 40 | 53 |
| 19 | 18 | 45, 52 | 36 | 41 | 54 |
| 58 | 19 | 46 | 37 | 42 | 55 |
| 61 | 20 | 48 | 38 | 43 | 56 |
| 62 | 21 | 49 | 39 | 44 | 57 |
| 20 | 22 | 50, 51 | 40 | 54, 65 | 58 |
| 21 | 23 | 29 | 41 | 66 | 59 |
| 22 | 24 | 30 | 42 |  |  |

**Skipped tests.** A browser test is skipped only where Safari cannot do what the test needs. The line says what
Chrome alone can do and the day someone last checked. There are eight. A missing recording or missing lock screen
controls now fail the test. In the
[Full run of 22 December](https://github.com/jfbaro/fluent/actions/runs/50944279482) those six guards skipped
nothing in either browser, so they hid no failure that day.

**Code only tests use.** The row by row usage reports that [0237](0237-admin-analytics.md) replaced still sat in the Worker,
because the tests compare the new totals with them. They now live beside those tests, so what the Worker holds is what it runs. A function only its own unit test called
is gone from the learner.

**Removed, with the owner's yes.** The one-time note "Two ratings now", for phones last opened on a version from 13
December or before, with its copy in four languages and its two tests: the card itself names both ratings. A four-way
layout from before [0030](0030-two-grade-study-card.md) still starts at the default. The test that Settings has no Coin
animations switch, gone since [0100](0100-the-face-flies-up.md). Two test commands nobody used. The counter
`note.twoRatings` keeps its meaning for the days it was counted. No regression test was removed.

**Decisions.** [0303](0303-library-download.md), [0304](0304-email-to-code.md),
[0305](0305-refuse-the-intended-write.md), [0307](0307-code-before-disabled-button.md) and
[0309](0309-check-the-installed-worker.md) are built and tested, so they are Accepted.
[0280](0280-retire-a-recording-on-phones.md) stays Proposed: the owner chose not to build it yet.

**Costs.** Someone who knows a rule by its old number needs the table. A new rule in the middle of the list
changes citations after it; a test checks the numbering and the section each link leads to.
