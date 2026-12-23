# 0480 Spread the daily statistics uploads, and let a busy site ask phones to wait

Accepted on 21 December 2026. Amends [0011](0011-usage-statistics.md) (when a day is uploaded). Keeps
[0116](0116-faults-reach-admin-health.md) (a fault still goes an hour after the last upload), R123 and the High load
mode of [0154](0154-a-spike-never-slows-a-normal-day.md). The step it leaves for later is built, without a queue, by
[0570](0570-usage-in-the-learners-store.md).

**Context.** The owner asked what happens when a million learners send their statistics at the same moment, for
example all opening Fluent in the evening. A phone sent its day 24 hours after its last upload, at the next chance it
had, so uploads followed each learner's own hours. On an iPhone that chance is almost always the moment the app opens,
because Safari runs nothing in the background, so uploads gather where opens gather. A failed upload waited 1, 2, 4,
8 minutes and so on, the same for every phone, so after an outage every phone came back together. The Worker had no
way to say "later".

A fixed minute of the UTC day per phone was considered and dropped: it spreads only phones that are open at their
minute, which on an iPhone is rare, and it delays a day's numbers by up to 25 hours.

**What one upload costs, and what breaks first.** Assumed: one upload a learner a day; the busiest evening hour holds
15% of a day's opens, its busiest minute 1.5 times the hour's average; about 50 requests a learner a day in all,
mostly saving progress, which goes to each learner's own store ([0234](0234-learner-store.md)) and scales without a shared bottleneck. An
upload writes about 26 rows to the one D1 database ([0400](0400-health-from-day-totals.md)).

| Daily learners | 1,000 | 100,000 | 1,000,000 |
| --- | --- | --- | --- |
| Statistics uploads a second, busiest minute | 0.06 | 6 | 63 |
| All requests a second, busiest minute | 3 | 310 | 3,100 |
| D1 rows written a day for statistics | 26,000 | 2.6 million | 26 million |
| Statistics' cost a month, as built | free | about US$ 28 | about US$ 730 |

The peak per second is not what breaks: 63 uploads a second is little for the Worker and about a fifth of one D1 if an
upload takes 3 ms there. What grows is the writing to one database: its cost, and the raw days per person, which pass
D1's fixed 10 GB.

**Decision.**

- **A moment drawn in the session.** A phone that has uploaded before sends its due day at a moment drawn between 30
  seconds and 10 minutes after the app opens (`USAGE_UPLOAD_SPREAD_MS`), or as the app is put away if that comes
  first. A moment drawn in an earlier session that has passed is drawn again. A first upload, a day with a fault, the
  service worker's background sync and Report an issue go as before. Every waiting day still goes in one request.
- **Waits after a failure are drawn** between half and all of the doubling wait, up to six hours, so phones that
  failed together return apart.
- **A busy site asks for later.** While High load mode is on ([0154](0154-a-spike-never-slows-a-normal-day.md)), or when D1 says it is overloaded, `POST
  /api/v1/usage` answers 503 `BUSY` with a Retry-After drawn between 30 minutes and 2 hours (`USAGE_BUSY_RETRY_S`),
  before it reads the session or the database. The phone waits at least that long. Statistics can wait best, so they
  wait first. A `BUSY` answer is not counted as a server error; an overloaded database still alerts the owner.
- **Later, at a trigger.** Past about 50,000 daily learners, or when D1 passes half its time or its space, the upload
  goes through a Cloudflare Queue: the Worker accepts it at once and a consumer writes batches of 100, adding the Admin
  counts in memory first (about 3 rows written an upload instead of 26, about US$ 36 a month of queue at a million
  daily learners against about US$ 680 saved), and each person's raw days move from D1 to their own learner store for
  30 days. That change gets its own record.
- **Not chosen.** Sending statistics with the progress sync request: it would save one request of about 50 a day and
  tie the learner's private progress to the shared database, so a slow D1 would slow saving progress.

**Consequences.** A returning learner's day reaches Admin within the session it became due in, not at the open. No
migration, no change on the learner's screens. A phone left open past its moment in the background on Android may send
it a little later, when the page wakes.
The drawn retry wait and Retry-After also run in the service worker's background upload, so its budget goes from 12 to
12.1 KB gzipped (about 50 bytes used). The drawn moment and the busy wait in the app take all learner
scripts from 211.5 to 211.75 KB (about 310 bytes used).
