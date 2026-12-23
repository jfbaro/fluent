# How many learners Fluent holds, and what limits it first

## What the measurements support

The [18 December replay](../quality/load-tests/10k.md) exercised 10,000 synthetic
accounts on one machine. All 163,720 requests succeeded. The 95th percentile
was 26 ms for sync and 40 ms for a clip. That run read 3,230,935 D1 rows,
wrote 252,005 and made 53,200 Durable Object calls. It used 9,696 R2 reads
and no R2 writes. These figures compare local builds. They cannot establish
a safe peak on either live site.

| Question | Use this evidence |
| --- | --- |
| Where do progress, sessions and Admin counts live? | [Current design](#15-account-storage-and-admin-totals), [Admin measurements](#154-admin-totals-step-b) and [diagrams](../architecture/system-diagrams.md) |
| What survives a failed save or cleanup? | Sections 10.1, 12 and 15.2 |
| What limits sign-in, bulk downloads and mail? | Sections 14.2 to 14.6 and the [operating guide](deploy.md) |
| Does it hold a million learners a month? | [Section 16](#16-a-million-learners-a-month-23-december-2026): every shared limit at that load, and what changed for it |
| What remains untested on a live service? | [Local test boundaries](load-test.md) and the proposed rehearsal in section 14.7 |

## Earlier forecasts

Sections 1 to 9 and 13 preserve the assumptions of 13 and 16 December 2026.
In these forecasts “today” means the date of the estimate. They model the
earlier D1 architecture. Their prices, thresholds and proposed actions are
historical. Use the sections above for the code on main and check actual
quotas before a launch. The [original analysis](https://github.com/jfbaro/fluent/blob/d2934b290b1637b856188b3dbe46cb8a7bc53a64/docs/operations/scale.md)
preserves the detailed alternatives and calculations.

"Learner" here means someone who opens the app **4 times a day, every day**. Studying itself happens on the phone
and costs the server nothing; what costs is what the app asks the Worker for around it, now including the copy of
the progress kept in the account ([0114](../decisions/0114-progress-is-kept-in-the-learners-account.md): about four
rows written per round that sends something, ten to thirty such rounds a day).

## 1. The answer

| Question | Answer |
| --- | --- |
| Learners the free daily request limit allows | **About 7,500** (6,600 on a day a new release goes out) |
| Learners the free database holds for a whole year | **About 700**, because usage statistics are kept forever and fill the 500 MB database |
| First thing to break as Fluent grows | Admin › Usage, at **about 15 daily learners** (CPU limit of one request); learners do not notice |
| A few dozen learners in the first year | Fine everywhere, except Admin › Usage (above) and the Google sign-in cap of 100 test users while the Google client stays in Testing ([0028](../decisions/0028-google-testing-until-privacy-page.md)) |

App updates are not a bottleneck: a new release costs each learner two extra requests (section 3).

**Learners who use Fluent for an hour a day change this answer.** Section 9 (16 December 2026) counts what saving
progress to the account costs at that use: the free database is full after about 11,000 such learner-days, and the
10 GB a paid database can hold after about 226,000. Saving progress is the one part of today's design that does not
grow by paying more.

## 2. What one learner costs (measured)

Measured on 13 December 2026 against the local Worker (`npm run dev`) with a Playwright Chrome phone: sign in by
code, study, open the app again three times, publish a code release, open twice more. Every request the Worker
received was counted from its log.

| Moment | Worker requests | What they are |
| --- | ---: | --- |
| First install on a phone (once) | 36 | Sign-in, the release manifest, 15 objects of about 2.5 MB, the first usage upload. Code and the catalog are fetched by the page before the service worker takes over, then checked again by the service worker to keep a verified copy; since [0073](../decisions/0073-getting-the-most-from-http3.md) that second request is a `304` with no body |
| Each later launch | 3 | `GET /` (the update check) and `GET /sw.js` twice (the browser's own check when the app opens, and the app's `update()` call 5 seconds later) |
| Once a day | 1 | `POST /api/v1/usage` |
| First launch after a code release | +2 | The new manifest and the one changed script (about 210 KB) |
| Next launch, which switches to it | 0 extra | Same 3 as any launch |
| A catalog change (estimated from the manifest) | about +5 | Manifest, catalog and the three translation shards: about 2.1 MB |

So a learner who opens Fluent 4 times a day costs **13 requests a day**, and 15 on the day a release reaches them.

Behind those requests:

| Store | Per learner per day | Where |
| --- | --- | --- |
| D1 rows written | about 7 | Session touch (2, at most once an hour), the upload's rate-limit counter (1), today's usage row (1 plus 2 index entries) and yesterday's final revision (1) |
| D1 rows read | about 10 | One for each update check (the current publication), the rest during the upload |
| D1 storage | about 2 KB | One `usage_days` row per learner per day: about 0.7 to 1.6 KB of JSON, about 2.2 KB on disk with its keys and index (measured in SQLite with the same table) |
| R2 reads | about 4 | The update check read the learner HTML from R2 at every launch, because Cloudflare's weakened ETag never matched (R71). Since [0073](../decisions/0073-getting-the-most-from-http3.md) it answers `304` without reading R2, and a whole file takes one read instead of two, so this is now lower |

## 3. Updates

The question was whether publishing a release makes every phone download everything at once. It does not:

- Each phone already asks for `/` at every launch, so an update adds no extra check.
- Files are named by their content, so a phone downloads only files it does not have. A code release measured
  **+2 requests** per learner, on their first launch after it. A catalog change is about **+5 requests and 2.1 MB**.
- Bandwidth is free on Cloudflare, so the 2.1 MB costs nothing. What counts is requests, and an update day moves a
  learner from 13 to 15.

What does cost is **new phones**: 36 requests each. A day with 1,000 sign-ups uses 36,000 requests, more than a
third of the daily limit, before anyone studies.

## 4. Every limit, at 4 launches a day

| Free limit | Use per learner per day | Learners it allows | When it is passed |
| --- | --- | ---: | --- |
| Workers: 100,000 requests a day | 13 | about 7,500 | Every request gets Cloudflare error 1027 until 00:00 UTC (21:00 in Brasília) |
| D1: 100,000 rows written a day | about 7 | about 14,000 | Writes fail until 00:00 UTC: sign-ins and uploads fail |
| D1: 5 million rows read a day | about 10 | about 500,000 | Reads fail until 00:00 UTC |
| D1: 500 MB per database | about 2 KB, never deleted | about 700 for one year | Writes fail until data is deleted |
| R2: 10 million reads a month | about 4 | about 80,000 | Billed ([0019](../decisions/0019-cost-ceiling.md) keeps it under: at most 2 reads per request) |
| Workers Logs: 0.5 GB a day | 1.3 sampled events (10% sample) | far more than the request limit | Logging stops for the day |
| CPU: 10 ms per request | Admin › Usage: about 23 µs per stored day | about 15 daily learners for a 30-day report, 5 for 90 days | Error 1102 on that page |
| Cron: 40 reminders every 10 minutes | 1, if reminders are on | 5,760 a day, 240 an hour, possibly fewer (below) | Reminders arrive late |
| 1,000 calls to R2 or D1 in one request | Publishing only | Not per learner | Publishing fails; batches of 100 keep it under (below) |

While the Worker is stopped, installed phones keep studying offline. New installs, sign-ins, updates, statistics
uploads and reminders wait for the next UTC day.

**How long the 500 MB lasts** depends on how long usage statistics are kept. Nothing deletes them today; the
[backlog](../backlog.md) plans a cleanup at 13 months (item 4).

| Statistics kept | Daily learners the free database holds |
| --- | ---: |
| Forever (today), after one year | about 700 |
| 13 months (backlog item 4) | about 630 |
| 90 days | about 2,800 |
| 30 days | about 8,300 |

## 5. The bottlenecks, in the order they arrive

1. **Admin › Usage, at about 15 daily learners.** The report reads every stored day of the period and adds them up
   in the Worker. Measured at about 23 µs of CPU per stored day (Node, same code), so the free 10 ms covers about
   430 learner-days: 15 learners for 30 days. Cloudflare lets an isolate run over now and then, so it may work for
   a while before it fails with error 1102. The export has the same cost. Learners are not affected.
2. **Signing in.** Not Cloudflare: while the Google client is in Testing only its 100 listed test users can use
   Google, and email codes are relayed by hand in `admin-relay` mode ([0008](../decisions/0008-sign-in-code-delivery.md)).
3. **The 500 MB database, at about 700 daily learners over a year**, filled by usage statistics.
4. **Reminders, at about 240 an hour.** The cron sends 40 every 10 minutes (the free plan's 50 outgoing requests
   per run). Learners choose their time, so reminders bunch at popular hours: with 1,000 learners at 20:00, the
   last ones arrive about 4 hours late. Each message also costs about 0.9 ms of CPU for its encryption and its own
   VAPID signature (measured in Node), so 40 of them may pass the 10 ms CPU limit; the Cloudflare dashboard shows
   the cron's CPU time.
5. **Worker requests, at about 7,500 daily learners.** Two of the three requests per launch are the service worker
   script being checked twice.
6. **D1 writes, at about 14,000 daily learners.**

**Recorded audio will change this order.** No recordings are published yet (the phone's voice reads cards,
[0006](../decisions/0006-device-voice-until-recordings-exist.md)). When they are:

- Each clip is one Worker request, one D1 session lookup and one R2 read (two before [0073](../decisions/0073-getting-the-most-from-http3.md)). Studying 10 new cards a day fetches
  about 30 clips, so a learner costs about 43 requests a day: **about 2,300 learners**.
- Offline downloads › Full library fetches every clip: about 8,000 requests for English alone (three clips for each
  of about 2,700 cards), more with Listen. **About 12 full downloads use up the whole day** for everyone.
- Publishing: `publish.mjs` asked the Worker about 2,000 objects per call and the Worker checks each one in R2, but
  the free plan allows 1,000 calls to R2 and D1 in one request. Fixed with the audio work: batches of 500, and the
  Worker refuses more (pull request 23, regression R25). On 14 December 2026, with 8,439 clips, a batch of 500 went
  over the 10 ms of CPU a request may use (error 1102) and the staging deploy stopped: batches are now 100, and a
  check the Worker still refuses is asked again in halves, down to 25 (regression R87).

## 6. What to change, and when

None of this is done now ([0043](../decisions/0043-scale-measure-before-changing.md)). Each item starts when its
trigger is reached, and gets its own decision record.

| Trigger | Change | Effect |
| --- | --- | --- |
| Admin › Usage fails, or about 10 daily learners | Add the report up in D1 (SQL sums) or from one precomputed row per day, not row by row in the Worker | The report stays inside 10 ms at any size |
| Before recorded audio reaches learners | Serve the immutable files (code, catalog, audio) as Workers Static Assets, which Cloudflare serves free and without limit when the Worker does not run first, and keep R2 behind them for older releases. Or pack each card's clips into one file | Audio costs no Worker request, no D1 read and no R2 read |
| D1 passes 250 MB, or about 300 daily learners | Delete usage days older than 30 to 90 days, or keep one summary row per day | The database stops growing with time |
| About 300 learners with reminders on | Send every minute instead of every 10, claim each batch in one statement so runs never overlap, sign the VAPID token once per push service per run | About 2,400 an hour on the free plan |
| About 4,000 daily learners (half the request limit) | Check `/sw.js` once per launch, not twice, or serve it as a static asset; touch sessions once a day, not once an hour | 1 to 2 requests per launch, about 4 D1 writes a day |
| Past that | Workers Paid (US$ 5 a month), which needs its own decision ([0026](../decisions/0026-free-tiers-only.md)) | Section 7 |

**What to watch** (Cloudflare dashboard, once a month while Fluent is small): Workers requests per day, D1 database
size, D1 rows written per day, and the cron's CPU time. Admin › Usage shows daily learners.

## 7. If Fluent grows to 100,000 or 1,000,000 learners

Rough monthly cost on Workers Paid, with today's design and no recorded audio, at 13 requests and 7 D1 writes per
learner per day. CPU assumed at about 1 ms per request (Cloudflare's average Worker uses 2.2 ms).

| Item (Workers Paid) | Included | 100,000 learners | 1,000,000 learners |
| --- | --- | ---: | ---: |
| Base | | US$ 5 | US$ 5 |
| Requests, US$ 0.30 per million | 10 million | about 40 million: US$ 9 | about 395 million: US$ 116 |
| CPU, US$ 0.02 per million ms | 30 million ms | US$ 0.20 | US$ 7 |
| D1 rows written, US$ 1 per million | 50 million | about 21 million: US$ 0 | about 213 million: US$ 163 |
| R2 reads, US$ 0.36 per million | 10 million | about 12 million: US$ 1 | about 122 million: US$ 40 |
| **Total** | | **about US$ 15 a month** | **about US$ 330 a month** |

Two things in today's design do not scale even when paid for:

- **Usage statistics.** One row per learner per day passes D1's 10 GB maximum per database in about 50 days at
  100,000 learners. They need short retention and daily summaries, or sampling, before then.
  (Solved on 23 December 2026: section 16.)
- **Recorded audio through the Worker.** At 30 clips a day it adds about US$ 95 a month at 100,000 learners and
  about US$ 930 at 1,000,000, almost all requests and R2 reads. Served as static assets it adds nothing.

With the changes in section 6 (static assets, one request per launch, fewer writes), a million learners would cost
roughly US$ 100 to 150 a month.

## 8. How the numbers were made, and what was not checked

- Requests per install, launch and update: measured with a temporary Playwright script against `npm run dev` in
  Chrome (Android phone profile), counting the Worker's log lines. Safari was not measured; WebKit cannot run in
  the cloud workspace. Safari may check `/sw.js` a different number of times.
- Row size: 20,000 rows of real-shaped usage days inserted into a SQLite table with the same keys and index.
- CPU: the report's parse and merge code and Web Push's WebCrypto steps timed in Node 22. The Worker runs the same
  JavaScript engine; its crypto library differs, so push may be faster there.
- Not checked on the live Worker (the cloud workspace cannot reach `workers.dev`): whether the update check answers
  `304` there, and real CPU times.
- D1 writes and reads are counted from the SQL each route runs, not from D1's own counters.

## 9. One hour a day, with progress saved to the account (16 December 2026)

The owner asked what happens if Fluent suddenly becomes popular: where the first bottlenecks are, what to pay for
first, and whether the architecture would have to change. This section answers for three cases, with the code on
`main` at f1f5fe0 (progress saved to the account since [0114](../decisions/0114-progress-is-kept-in-the-learners-account.md),
recordings served by the Worker from R2, sign-in codes by email through Resend, Google sign-in). Nothing in the app
was changed for it ([0043](../decisions/0043-scale-measure-before-changing.md)). Prices and limits were read from
Cloudflare's and Resend's pages on 16 December 2026 (sources at the end).

### 9.1 What one hour costs

What a learner does here (an assumption; everything below that depends on study grows in proportion to it):

- Opens Fluent **once a day** and uses it **for an hour**: about 40 minutes of cards (about **100 ratings**, one every
  24 seconds: 10 new cards and their reviews, or Learn 10 more) and 20 minutes of Listen.
- Plays about **30 recordings a day that the phone does not have yet**. The service worker keeps every clip it has
  fetched and answers byte ranges itself, so a clip costs one request, once. A learner who listens a lot fetches more in
  the first weeks and fewer later.
- Progress is saved as `apps/learner/src/lib/progress/progress-sync.ts` does it: a round 3 seconds after the app opens, at
  most 4 minutes after a change, every 5 minutes while the app is in use, and one as it leaves the screen. While the
  learner answers cards a change is always waiting, so a round runs about every 4 minutes: **about 15 rounds in an
  hour**, 14 of them sending a batch. A round with nothing to send is still a request: it asks for what other phones
  sent.

| Per learner per day | Worker requests | D1 rows written | D1 rows read | Added to D1 | R2 reads |
| --- | ---: | ---: | ---: | ---: | ---: |
| Launch (`GET /`, `/sw.js` twice) | 3 | 0 | about 3 | | 0 |
| Saving progress, 15 rounds | 15 | about 56 (4 per batch: the row, its 2 index entries, the upload counter) | about 90 | about 42 KB | 0 |
| Session touch, once an hour | 0 | 2 to 4 | | | |
| Usage upload | 1 | about 5 | about 10 | about 2.2 KB | 0 |
| 30 recordings | 30 | 0 | about 60 (the session, for each clip) | | 30 |
| **Total** | **about 50** | **about 64** | **about 160** | **about 44 KB** | **about 31** |

Measured for this section:

- **A rating takes about 420 bytes in D1**: 395 bytes of JSON in its batch, plus the table's keys and its two
  indexes. 10,000 batches of 12 and of 25 ratings were inserted into SQLite 3.53 with the schema of migration 0009;
  both gave 415 to 420 bytes per rating. That agrees with 0114's measured first upload (20,000 ratings in about 7 MB).
- **The Worker's work in a round is small**: reading, checking and writing out a batch of 12 ratings took 0.09 ms in
  Node 22 (0.7 ms for a full 59 KB batch). With the session check a round is about 1 ms of CPU.

How sure these are: the code fixes the rounds; the learner fixes the rest. A lighter and a heavier hour give this range
(all of 9.2 to 9.5 uses the middle column):

| Per learner per day | Light hour (50 ratings, 15 new clips) | Middle (100 ratings, 30 new clips) | Heavy hour (150 ratings, 60 new clips) |
| --- | ---: | ---: | ---: |
| Worker requests | about 35 | about 50 | about 80 |
| D1 rows written (set by the rounds, not the ratings) | about 60 | about 64 | about 68 |
| Added to D1 | about 23 KB | about 44 KB | about 65 KB |
| Free 500 MB lasts | 21,000 learner-days | 11,000 | 7,700 |
| Paid 10 GB lasts | 430,000 learner-days | 226,000 | 150,000 |
| Free requests allow | 2,900 daily learners | 2,000 | 1,250 |

So **saving progress, not usage statistics, is now the largest thing on the server**. A learner who studies an hour a
day adds about 44 KB a day to D1, twenty times what section 2 counted, and nothing removes it: 0114 keeps every
answer for as long as the account exists.

A new phone still costs 36 requests (section 2). A learner who taps Download library fetches every clip once: 9,696
card clips (about 290 MB) and 4,944 Listen clips (about 190 MB), each one a Worker request, a D1 session read and an
R2 read. Since 0351 the card clips come in about 256 library packs, so a full card download costs about 260 requests.

### 9.2 Every limit, for learners of an hour a day

| Limit | Plan | Allows | When it is passed |
| --- | --- | ---: | --- |
| D1: 500 MB per database | Free | **about 11,000 learner-days in all**: 370 learners for a month, 30 for a year | Writes fail until data is deleted |
| D1: 100,000 rows written a day | Free | about 1,550 daily learners | Saving, sign-ins and uploads fail until 00:00 UTC |
| Workers: 100,000 requests a day | Free | about 2,000 daily learners (5,000 if recordings cost no request) | Error 1027 for everyone until 00:00 UTC |
| Resend: 100 emails a day, 3,000 a month | Free | about 75 sign-ups by email code a day | Codes stop until 00:00 UTC |
| D1: 5 million rows read a day | Free | about 30,000 daily learners | Reads fail until 00:00 UTC |
| D1: 10 GB per database, the maximum, not raised by paying | Paid | **about 226,000 learner-days in all**: 620 learners for a year, 7,500 for a month | Writes fail |
| D1: one database runs one query at a time, about 1,000 a second at 1 ms each | Any | roughly 100,000 to 170,000 daily learners, if half of the day's use falls in three evening hours | Slower answers, then errors at the busiest hour |
| Workers: requests a second | Paid | No limit | |

The free limits all reset at 00:00 UTC (21:00 in Brasília). While they are passed, installed phones keep studying
offline, and every saved change waits on the phone until a round goes through.

### 9.3 Case A: 1,000 new learners a month

If nobody stops, there are 12,000 daily learners after a year. Most apps keep far fewer: if a quarter of each
month's sign-ups keep studying every day, it is about 3,000.

| | Month 2 (2,000 daily) | Month 12 (12,000 daily) |
| --- | ---: | ---: |
| Worker requests a day | 98,000 | 590,000 |
| At the busiest hour (half the day in 3 hours) | 5 a second | 27 a second |
| D1 rows written a day | 128,000 | 770,000 |
| D1 queries a second at the busiest hour | 12 | 70 |
| Added to D1 a day | 90 MB | 530 MB |
| Plan | Workers Paid | Workers Paid |
| Cost a month, before storage | US$ 5 | about US$ 8 |

What breaks, in order:

1. Admin › Usage at about 15 daily learners (section 5). Only the admin notices.
2. **The free 500 MB database after about 26 days.**
3. Free D1 writes and Worker requests during month 2 (1,550 and 2,000 daily learners). Workers Paid fixes both.
4. **The 10 GB database after about 4 months** (117 days), on any plan. This needs the change in 9.7.

Email: about 900 code emails a month if half the learners use Google (1,800 if none do), inside Resend Free's 3,000.
A day with more than about 75 sign-ups by email passes Free's 100 a day.

### 9.4 Case B: 10,000 new learners a month

| | Month 1 (5,000 daily on average) | Month 6, a quarter stay (about 30,000) | Month 12, nobody stops (120,000) |
| --- | ---: | ---: | ---: |
| Worker requests a day | 245,000 | 1.5 million | 5.9 million |
| At the busiest hour | 11 a second | 68 a second | 270 a second |
| D1 rows written a day | 320,000 | 1.9 million | 7.7 million |
| D1 queries a second at the busiest hour | 29 | 170 | 690 |
| Added to D1 a day | 220 MB | 1.3 GB | 5.3 GB |
| Cost a month, before storage | US$ 5 | about US$ 30 | about US$ 275 |

The free plan stops in the **first week** (requests and writes on about day 6, the 500 MB on about day 8). On Workers
Paid the **10 GB database is full after about 37 days**.

**Is Resend Pro enough? Yes, for email.** Assumed: half the learners sign in with Google; an address signing up by
code needs 1.3 emails (a second code, a typo); 3% of active learners sign in again each month (a new phone, a cleared
browser). That is about 8,800 emails a month, about 300 a day, or 17,700 if nobody uses Google. Free (100 a day) is
passed on day 1. **Pro at US$ 20 a month has 50,000 emails and no daily limit**, so it holds up to about 38,000
sign-ups by email a month; over that it charges US$ 0.90 per 1,000, up to 5 times the plan. Resend's API takes 10
requests a second per account, 36,000 an hour, far more than any rush of sign-ups. Reminders are Web Push, not email,
and cost Resend nothing. But email is not what limits case B: Cloudflare is, in its first week (Workers Paid) and its
second month (the database).

### 9.5 Case C: 100,000 learners every day, an hour each, saving every 5 minutes

| | Per day | At the busiest hour (16,700 learners at once) |
| --- | ---: | ---: |
| Worker requests | 4.9 million (1.5 million are progress rounds) | about 230 a second, 70 of them rounds; bursts about twice that |
| D1 rows written | 6.4 million | about 300 a second |
| D1 rows read | 16 million | |
| D1 queries | | **about 580 a second** (a round makes about 6: session, upload counter, cursor check, insert, confirmation, what is new; a clip makes 1) |
| Added to D1 | **4.4 GB** | |
| Recordings | 3 million clips, about 90 GB sent | |

| Cost a month on Workers Paid | |
| --- | ---: |
| Base | US$ 5 |
| Requests: 147 million, 10 million included, US$ 0.30 per million | US$ 41 |
| CPU: about 1 ms a request, 30 million ms included, US$ 0.02 per million ms | US$ 2 |
| D1 rows written: 191 million, 50 million included, US$ 1 per million | US$ 141 |
| D1 rows read: about 490 million, 25 billion included | US$ 0 |
| R2 reads: 93 million, 10 million included, US$ 0.36 per million | US$ 30 |
| Bandwidth for recordings (R2 and Workers have no egress fee) | US$ 0 |
| **Total, before storage** | **about US$ 220** |

**Does it hold?**

- **The Worker: yes.** Workers Paid has no limit on requests a second; 230 to 500 a second is small for Cloudflare.
  A round is about 1 ms of CPU, against 30 seconds allowed.
- **R2 and recordings: yes.** About US$ 30 a month in reads; the bandwidth is free.
- **D1 storage: no, after about 2 days.** 4.4 GB a day fills the 10 GB database, and paying does not raise it. The
  account's 1 TB of D1 would last under 8 months even across many databases.
- **One D1 database at the busiest hour: at its edge.** About 580 queries a second is close to the 1,000 a second
  Cloudflare gives for a database whose queries take 1 ms, and its page warns that the overhead of each request lowers
  that. Bursts would make answers slow and then fail. Saving progress makes about 70% of those queries.
- **Reminders: no, if many turn them on.** The cron sends at most 40 every 10 minutes, 5,760 a day. If a third of the
  learners want one, most arrive hours late. On Workers Paid a run may make 10,000 outgoing requests and use 30
  seconds of CPU, so a larger batch fixes it (a code change, section 6).
- **Sign-up by email: Resend Pro.** Keeping 100,000 daily learners means new ones every month; at 10,000 sign-ups a
  month, all by code, plus 3% of the learners signing in again, it is about 17,000 emails a month, inside Pro's 50,000.

### 9.6 Should the 5-minute save change?

At case C the save is about 30% of the requests, 87% of the rows written and 70% of the database's queries at the
busiest hour. How often it runs does not change the storage: a rating takes the same bytes in a big batch or a small
one. Proposals, none of them made now:

| Proposal | Rounds in an hour | Case C: requests a day | D1 rows written a day (cost a month) | D1 queries a second at the busiest hour | What the learner gives up |
| --- | ---: | ---: | ---: | ---: | --- |
| Today: at most 4 minutes after a change, every 5 minutes in use | about 15 | 4.9 million | 6.4 million (US$ 141) | about 580 | Nothing |
| **A. No look for news every 5 minutes, and send when 50 changes wait or 15 minutes after the first**, plus at opening, on return and as the app leaves the screen (both as today) | about 6 | 4.0 million | 3.0 million (US$ 41) | about 330 | An iPhone that the system closes without the app leaving the screen keeps up to 15 minutes of answers on the phone until the next opening (today 4). They are lost only if the phone is also lost then |
| B. Only at opening, on return and as the app leaves the screen | about 3 | 3.7 million | 1.9 million (US$ 8) | about 250 | The same, for a whole session |

The 5-minute look for news exists so that a second phone sees what the first did. The owner chose to show the account
copy as a **backup for changing phones**, not as syncing between phones (0114), so looking at opening and on return to
the screen is enough. **Recommended: A, when the trigger in 9.8 is reached.** It keeps every answer, keeps the
recovery point within 15 minutes, and halves the cost of saving.

Two smaller savings in each batch: the upload counter is one write in four (a per-day counter in the session row, or
a count only after the first 100 uploads of a day, would remove most of it), and the index that finds a batch by its id
is another.

### 9.7 Does the architecture have to change?

**Not for the Worker, R2, static assets, sessions, releases or email.** They grow by paying: Workers Paid at US$ 5 a
month, Resend Pro at US$ 20, then usage-based prices that stay near US$ 220 a month at 100,000 daily learners.

**Yes for where the progress history lives.** Today it is one append-only table in the one D1 database, growing about
420 bytes per rating forever. In order:

1. **Make it smaller.** A rating's `before` is the previous rating's `after`, so it need not be stored twice; older batches can be kept compressed (gzip turned 397 bytes of rating JSON into 77); usage days are kept 30 days (the owner's choice, section 12). About 5 times more learners per database: 10 GB holds about a million learner-days.
2. **Fold old batches.** Keep each account's latest position in one checkpoint and delete batches older than 35
   days (the owner's proposal; what must survive for it to be safe is in 9.7a). Storage stops growing with time.
3. **Take progress out of the shared database.** One SQLite Durable Object per learner (each its own small database
   with one writer: no shared hot spot and no 10 GB for everyone; on Paid, 1 million requests included then US$ 0.15
   per million, storage US$ 0.20 per GB-month against D1's US$ 0.75), or the compressed history in R2 per learner and
   month. D1 keeps accounts, sessions, releases and usage. This removes both the 10 GB limit and the one-database
   limit for progress, and the progress endpoint keeps its contract, so phones need no change.
4. **Recordings without a session lookup.** Each clip reads the session from D1: 60 reads per learner-day and one
   query per clip at the busiest hour. Serving clips as static assets (section 6) or with a short-lived signed address
   removes it.

When each is needed: with steps 1 and 2 (9.7a) one database holds about 20,000 learners of an hour a day, so case A
stays on it through its first year, with or without churn. Case B passes 20,000 in month 2 without churn and in about
month 6 with it, and needs step 3 then; case C needs it from the start.

### 9.7a What a checkpoint must preserve

> The table explains the design risks. [0233](../decisions/0233-phone-checkpoints.md)
> implements a bounded, verified checkpoint proposed by a phone. Only checkpoint
> pages use format 2. Ordinary batches stay readable on older phones. The
> account store verifies positions and advances the cursor atomically. The
> original phone retains its full local history. See sections 12 and 15.

The owner proposed: once the server holds an account's most recent state, delete that account's older history and
keep only the latest position, since Fluent offers no way back in time. It is the right direction, and it is safe for
the most important thing, each card's schedule. It is not safe as it stands for six other things, because of one
fact: **the server's copy is what a new phone or a reinstall is rebuilt from.** The phone that studied keeps its whole
history in IndexedDB whatever the server deletes, so nothing changes on it; what changes is what a restored phone
shows. Checked against the code:

| What | Reads | With the latest position only | What must be kept |
| --- | --- | --- | --- |
| Each card's schedule ([0115](../decisions/0115-one-rule-for-progress-conflicts.md)) | The memory after the card's latest remaining answer | Safe | The latest answer per card |
| Undo | "An undo that removes the most recent answer brings back the one before it" (0115) | Breaks for an undo that reaches the server late (a phone that went offline right after an answer and its undo): the answer before is gone | The last 21 answers with their schedules, so 20 consecutive Undos have a predecessor |
| Undone answers stay undone | An undo is kept so a phone that still had the answer cannot bring it back (0115) | Breaks: an old phone sending everything again (the reset path) brings undone answers back | Every undo, as `(card, time)`: about 30 bytes each |
| Deleted expressions stay deleted | The deletion is the latest change (0115) | Breaks if the deletion is dropped: an old phone brings the expression back | Each deletion as a marker, and the latest of each hide and study setting |
| The learner's level ([0082](../decisions/0082-new-cards-at-the-learners-level.md)) | `levelFromHistory`: every card's **first** answer, in order | Breaks: a restored phone starts placement again at "very difficult" | Each card's first answer (card, time, grade): about 20 bytes each, at most one per catalog card |
| Progress (`progress.ts`) | Answers of the last 30 days at most (Today, 7 and 30 days, recall, days and time studied); Coming up reads the schedules; the estimates are their own changes | Breaks: the charts start empty | The raw answers of the last **35 days** (30 plus room for time zones and late phones) |
| Listen's misses and By heart, the profile, the share invitation | Per card: when it was last missed, how it was last rated, how often it was missed | Breaks: Listen's list starts empty | The last miss, latest rating and first rating of each of the last five rated days |
| A second phone or a reinstall with an old cursor | The batch under its cursor and when it was saved (`cursorId`, 0574) | Today a missing cursor batch means the server lost data, so the phone **sends its whole history again**: storage grows back at once | A new answer, "folded": the phone merges the checkpoint and sends only what it has not sent. That is a new format (`PROGRESS_FORMAT` 2); a phone on format 1 stops at it and waits for the update, as it already does for any newer batch |

**Implemented on 18 December.** See [0233](../decisions/0233-phone-checkpoints.md)
and [0234](../decisions/0234-learner-store.md).

1. A caught-up phone asks for a small contiguous range of confirmed batches older
   than 35 days. The store includes earlier checkpoint entries for the same keys.
   The age test uses receipt time, so a phone coming back from a long absence
   gets the full window on what it has just sent.
2. The phone applies 0115 and returns positions in that exact range. Keep first
   answers, recent answers, the last miss, the first rating on each of the last
   five rated days, every Undo, the latest settings, hides and expressions,
   including deletions. Keep the last 21 answers per card for 20 possible Undos.
   Preserve the schedule before and after each retained answer.
3. The account store checks the source, cursor, batch id, dates and exact selection
   again. In one SQLite transaction it writes the affected parts and the new head
   and deletes only the covered old rows. A stale proposal changes nothing. A
   failed write leaves the previous head and its source intact.
4. A proposal covers up to 128 batches. Catch up in parts, then wait a week
   before offering more. Without a verified proposal a learner keeps every
   remaining batch. Nothing on the original phone is pruned.
5. A phone behind the head merges the pages of the checkpoint before reading
   later batches. The cursor advances after the last page. An older reader can
   keep studying, send ordinary format 1 batches and install an update to read
   format 2. A failed optional checkpoint never cancels a completed save.

**Original planning estimate.** With regular saves, the working set consists of the last 35 days of batches (about 1.5 MB at an
hour a day, as stored today) plus a projected checkpoint of about 100 to 200 KB compressed once most of the catalog has been
seen. About **1.5 to 1.7 MB per active learner in this model**, against about 16 MB more every year today. With the
smaller batches of step 1 the 35 days shrink about five times, to about 0.5 MB in all.

| Database size after a year | Today | Checkpoint, batches as today | Checkpoint plus step 1 |
| --- | ---: | ---: | ---: |
| Case A, 12,000 daily learners | about 95 GB | about 20 GB | **about 6 GB, 7 with usage days kept 30 days: one database is enough** |
| Case A with churn, about 3,000 (and 9,000 who stopped, about 100 KB each) | about 24 GB | about 6 GB | about 2.5 GB |
| Case B or C, about 100,000 | grows 4.4 GB a day | about 165 GB | about 50 GB: still needs step 3 |

This was the 16 December estimate for the shared database. The running
design also keeps the Undo window and uses one store per account (section 15).
The phone that studied keeps its history.

### 9.8 Original cost scenarios before Step A

The cheapest path, in order: stay free while small (US$ 0); **Workers Paid** the moment a limit comes close (US$ 5 a
month, no code: it removes the daily request limit, raises D1 to 10 GB and 50 million writes a month, and gives every
request 30 seconds of CPU, which also fixes Admin › Usage); **Resend Pro** when email sign-ups pass the free 100 a day
(US$ 20); then three code changes that cost nothing to run (proposal A of 9.6, the cleanup of section 12 with usage kept 30 days, larger reminder batches); then a smaller progress history (steps 1 and 2 of 9.7); and only past about 15,000 daily learners of an hour, progress in a database per learner (step 3). At 10,000 daily learners that path costs about US$ 30 to 40 a
month in all, Resend included; at 100,000, about US$ 150 to 250.

None of this is done now (0043). Each row starts at its trigger and gets its own decision record. D1's size and rows
written are on the Cloudflare dashboard; Admin › Usage shows daily learners.

| Trigger | Do | Cost after |
| --- | --- | --- |
| **Before any public launch** (press, a post that may spread) | Google client out of Testing ([0028](../decisions/0028-google-testing-until-privacy-page.md)); Workers Paid, ready to switch on; a daily sign-up cap set in Admin › Overview ([0045](../decisions/0045-sign-up-red-button.md)) as a brake | US$ 0 to 5 |
| More than about 50 sign-ups by email in a day, or 2,500 in a month | Resend Pro | US$ 20 |
| D1 at 250 MB, or about 1,000 daily learners of an hour (writes at 64% of free) | Workers Paid (amends [0026](../decisions/0026-free-tiers-only.md)); proposal A of 9.6; the cleanup of section 12 (implemented, usage kept 30 days, [0140](../decisions/0140-data-kept-for-a-set-time-and-cleaned-every-night.md)) | about US$ 5 |
| D1 at 3 GB, or about 3,000 daily learners | Steps 1 and 2 of 9.7 (the checkpoint of 9.7a, with a decision record amending 0114) | about US$ 5 to 10 |
| D1 at 5 GB after steps 1 and 2, or about 15,000 daily learners | Start step 3 of 9.7; it has to be live before 10 GB | about US$ 10 to 30 |
| About 300 learners with reminders on | The reminder changes of section 6 | US$ 0 |
| D1 at about 300 queries a second at the busiest hour, or about 50,000 daily learners | Step 4 of 9.7 (done, 0235 and 0239). The day's own queries went from 10 to 3 on 23 December 2026, section 16 | lower |

### 9.9 How these numbers were made, and what was not checked

- Requests and D1 work per round were counted from the code (`apps/learner/src/lib/progress/progress-sync.ts`,
  `worker/src/progress/progress.ts`, `worker/src/sign-in/auth.ts`, `worker/src/release/objects.ts`), not measured on the live site. Launches,
  installs and usage uploads are section 2's measurements.
- Bytes per rating: synthetic ratings shaped like `ReviewChange` (random cards, memories and times) in SQLite with
  migration 0009's schema. Real ratings may compress a little better.
- CPU: the shared `parseBatch` and the JSON work timed in Node 22, not on the Worker.
- The busiest hour assumes half of each day's use in three evening hours, as for a mostly Brazilian audience. A
  spread across time zones lowers every per-second number.
- 100 ratings and 30 new clips a day are assumptions. D1 writes and storage grow in proportion to ratings: at 50
  ratings a day, every date in 9.3 to 9.5 that depends on storage is about twice as far away.
- The ~1,000 queries a second for one database is Cloudflare's rule for 1 ms queries; Fluent's real query times on D1
  were not measured.
- No learner data was read for this section: every size comes from synthetic data.

## 10. When the server says no: how phones try again (16 December 2026)

### 10.1 What `main` does today

| Upload | Schedule when enabled | Handling a failure |
| --- | --- | --- |
| [Account progress](../../apps/learner/src/lib/progress/progress-sync.ts) | Three seconds after launch, within four minutes of a change, every five minutes in use and on return or hide. High load can request a 15-minute interval after a completed save. | Start at 30 seconds and double to 15 minutes. A 429 uses Retry-After with a minimum minute. A 400, 409 or 413 waits an hour. A 401 waits for sign-in. Offline waits for a connection. |
| [Usage](../../apps/learner/src/lib/usage/usage-store.ts) | Daily. A fault can bring an upload forward after an hour. | Start at two minutes and double to six hours. A 401 waits an hour and a 409 a day. A 429 follows ordinary backoff. Background Sync can help where available. |

Pending answers remain in IndexedDB until confirmed. Automatic saving off
leaves Save now available. Usage has a 30-day upload window and a 90-day
local profile. Local-only days stay private. The next two subsections
compare a **proposed** common policy with the earlier design. There is
no shared three-failure pause in either uploader.

### 10.2 The proposal's risks

| Risk | Why | Answer |
| --- | --- | --- |
| 12 hours is too long for progress | The account copy is the backup. With today's 30, 60 and 120 seconds, three failures take three and a half minutes, so a five-minute problem after a release would stop every backup for 12 hours | 12 hours suits usage statistics, which go once a day anyway. For progress, pause about an hour, and try once more at the next opening and on Save now |
| Everyone comes back at once | An outage that starts for everyone at the same moment (a bad release, D1's daily limit) opens every phone's breaker within the same minutes, and 12 hours later they all try together: the rush that caused it | Spread every wait at random: 10 to 14 hours for usage, 45 to 75 minutes for progress, and a random part in each backoff step |
| Not every failure is the server's | Offline is not a failure of the server. `400` means this release's batch is refused, which only a new release fixes. `401` means signing in. `429` and `503` say when to come back | Count only `5xx`, `429` and timeouts toward the three. Never count offline. `400`, `409` and `413` keep the batch and wait for a new release. Always obey `Retry-After`, plus a random part |
| D1's free limit resets at 00:00 UTC, which is 21:00 in Brasília, inside the evening peak | Once the day's writes are used, every save fails until 21:00, and phones cannot tell | The Worker recognises D1's limit error and answers `503` with `Retry-After` until 00:00 UTC plus a random 0 to 30 minutes; phones obey it, so nobody has to guess |
| A release with a bug refuses good batches | Each phone tries the refused batch again every hour | Keep the batch (as today); the fixed release sends it. A `400` never opens a long pause |
| Storage on the phone grows during a pause | Progress: about 420 bytes per rating, about 40 KB for a 12-hour pause, about 1.3 MB for a month offline. Usage: about 2 KB a day | No limit for progress: a limit would lose answers. Usage keeps its 45 days |
| iOS deletes the storage | Safari deletes a website's storage after 7 days without use; a Home Screen app is exempt | The waiting changes go with the whole history, like an uninstall. That is why progress is kept in the account. The phone already records whether its storage is persistent |
| The learner cannot tell a pause from a save | A pause must never look like "saved" | Settings › Account & backup shows Last saved and when the next try is; after a week without saving, the backup reminder ([0089](../decisions/0089-a-backup-reminder-on-all-done.md)) appears, as today |
| A stored pause with a wrong clock never ends | A "next try" saved far in the future by a wrong clock | Treat a next try more than a day away as now (usage already does, in `due()`) |

### 10.3 Recommended rules

One small module for every upload (progress, usage, faults, a report), so the rules are the same everywhere:

1. **Keep everything until the server confirms it**, as today.
2. **Read the answer before counting it**: offline waits for the connection; `401` waits for sign-in; `400`, `409`,
   `413` keep the data and wait for a new release; `429` and `503` wait `Retry-After` plus up to 20% more at random;
   `5xx` and timeouts count as failures.
3. **Back off with a random spread.** Progress: 30 seconds doubling to 15 minutes; after three failures in a row,
   pause 45 to 75 minutes; the next opening and Save now try once. Usage and faults: 2 minutes doubling to 6 hours;
   after three failures in a row, pause 10 to 14 hours, as the owner proposed.
4. **A brake on the server.** The Worker answers `503` with `Retry-After` when D1 reports its daily limit, and when
   the owner sets a Worker variable that pauses uploads (one command, no release). This is the only brake that works
   for every phone at once.
5. **Count the pauses.** `sync.paused` and `usage.paused` counters show in Admin › Health how often breakers open.

What it saves at case C during a full outage: about 17,000 learners in the busiest hour, trying every 15 minutes
today, send about 70,000 requests an hour that cannot succeed. With the pause and the server's `Retry-After`, about
17,000 an hour and then almost none. Neither number is a danger to Cloudflare; the gain is that the database is not
asked again the minute it comes back.

## 11. Report an issue with details, and what the statistics show (proposal, 16 December 2026)

### 11.1 Report an issue

Settings records the tap as described in [0150](../decisions/0150-issue-attempts.md).
With sharing on it also asks for an immediate upload. Send report sends a
separate private message to Health ([0462](../decisions/0462-private-issue-reports.md)).

**Earlier proposal, backlog 9a.** The GitHub handoff below was replaced by 0462.
The proposed history of actions and extra controls are separate from the message.

- **On the tap**, before GitHub opens: the phone stores and sends its waiting usage statistics and faults at once,
  then sends one report, `POST /api/v1/reports`. The Worker stores it under the account and answers a short random
  report id, such as `R-7K4Q`, which goes into the GitHub form. Offline, the phone makes the id itself and sends the
  report with the next upload. Two requests per report, about three rows written.
- **What a report holds: the last 5 minutes**, kept only in the page's memory (at most 300 events), never sent
  unless the learner reports:
  - the screens visited, with times (study, Listen, Library, Settings › Appearance);
  - the controls used, by name (`listen.play`, `settings.appearance`); an answer as "answered", never its grade;
  - faults as 0116 records them (kind, name, place in the code, release) and each one's stack as file and line,
    without the error's message, which can hold the learner's own text;
  - the phone: user agent, screen and text size, language, Day or Night, Home Screen app or browser, online or not,
    storage used, the service worker's state, the release, the last save to the account and how many changes wait,
    the audio's state;
  - what the learner saw: the screen's name and, on Study, the catalog card's id (catalog cards are public).
- **Never in a report**: a rating, a card's memory, a personal expression or its note (the rule in `AGENTS.md` and
  0114), the email address, or a screenshot. A web app cannot take one without asking the learner on most phones, and
  one would show private notes.
- **Limits**: 32 KB per report, 5 reports a day per account, kept 3 months (the owner's choice, 12), deleted with the account. Admin › Health
  lists reports and finds one by its id, next to that learner's faults.
- **Consent**: the report screen says what is sent, with a switch "Send technical details", on by default. It does not
  depend on Share usage statistics (0044, 0116), because the learner is asking for help at that moment. With it off,
  only the id and the release go. The privacy page says so in the four languages.

Cost: nothing on a normal day. A report costs less than one learner's five minutes of saving progress.

### 11.2 What the statistics already show, and a heat map

Today each phone counts about 117 named events a day ([`usage-notes.ts`](../../packages/shared/src/usage-notes.ts)):
answers by grade and by swipe, button or key, cards turned, clips played, Listen's actions, every setting changed,
installs, shares, backups, reminders, plus timings (thinking time, slow frames, launch) and faults. Admin › Usage adds
them up per day and platform, so it already says which study, Listen and settings features are used most. It does
not count which screens are opened or every button.

A heat map, cheaply: count `screen.<route>` (each screen opened) and `tap.<control>` (each named control) in the
same daily row as the other counters. No new request and no new table; about 40 more names, a few hundred bytes a
day. Admin › Usage shows them ranked per screen. Tap positions (x and y) are not recommended: they differ with every
phone size, take more room, and can tell what was on the screen.

Built in [0483](../decisions/0483-hot-spots.md) as `path.<from>.<to>`, `tap.<screen>.<control>` and `exit.<screen>`,
at most 64 different ones per phone a day, shown in Admin › Usage › Hot spots.

Sending statistics every 5 minutes is not recommended: one upload a day costs one request and about 5 rows written,
while every 5 minutes would add about 12 requests and 60 rows written per learner per day, doubling D1's writes (9.1)
for numbers that are read a day at a time. The flush when a learner reports an issue (11.1) covers the moment the
owner needs them at once. Admin › Usage itself needs Workers Paid or sums in SQL past about 15 daily learners
(section 5).

## 12. Retention and daily cleanup

Implemented 18 December 2026. See [0140](../decisions/0140-data-kept-for-a-set-time-and-cleaned-every-night.md)
and [0236](../decisions/0236-daily-cleanup.md). Since 23 December usage reports live in each learner's store
([0570](../decisions/0570-usage-in-the-learners-store.md)), so a day no longer has to be closed.

### 12.1 What stays

| Data | Retention |
| --- | --- |
| Saved progress | One checkpoint plus 35 days and any remaining batches until a verified checkpoint covers them. See 9.7a. |
| Old D1 batches | At least 30 days from verified transfer, indefinitely while unverified. See 15. |
| Usage statistics and faults | Accept uploads up to 30 UTC days old. One extra day protects late uploads. Each learner's store deletes days older than 31 days with its own alarm. The phone keeps local profile summaries for 90 days. |
| Anonymous daily totals | 13 calendar months, without install ids, accounts, messages or fault locations. |
| Coming back | The last study day, the latest reported day and the count of study days stay with the account. Who came back after one, seven and 30 days is counted by sign-up day, without names. |
| Issue attempts and reports | Three calendar months in Fluent, with the cutoff clamped to the last day of the month. Deleting an account also removes its messages. |
| Ended sessions | 30 days after revocation or expiry. An alarm works even if the account never returns. |
| Other records | Rate limits three days, expired challenges one day, sign-in counts, unused invitations and cleanup history 90 days. Clear the invitation network fingerprint after an hour. |

A learner who turns off automatic saving can still save by hand. Nothing in
the cleanup sends anything from a phone. Undos, personal expressions and
unfolded batches can grow. The size estimates assume a typical active learner.

### 12.2 The reports

A daily total preserves counts, timing buckets by platform, daily learner
counts, plan reach and faults by release. Usage and Health read those totals
(section 15.4), which do not change when a report is deleted. The 90-day report keeps its
daily series. Account and device breakdowns and JSON exports cover up to 30
days, from each person's own store. The 26 sign-up weeks add up the counts of their sign-up days. The
stopped list includes the last visit and count of study days.

### 12.3 The ten-minute cron

Reminders have their own run every minute ([0572](../decisions/0572-reminders-every-minute.md)). This trigger works through account removals, dormant
moves and retirement of verified D1 copies. It also clears expired network
fingerprints. From 06:00 UTC the Worker tries a slice of daily cleanup until
the run finishes. No new trigger or external service is needed.

One slice claims a one-minute lease for the UTC day and is one transaction. A
delete handles at most 500 rows of a table, or 5,000 of the three with the small
rows every sign-in leaves ([0573](../decisions/0573-long-lists-in-slices.md)).
The next tick catches up by age, even after several missed days.

Write the deletes and row counts in one batch. Record `changes()` after
each delete. A full page or a full delete leaves the run open for another
slice. Health shows when the last run finished and a breakdown of removals.
After 48 hours it warns the owner. Check `cleanup_runs` and the log entry for
the day. A failure reveals no learner data. See [Health](health.md).

### 12.4 Why retrying is safe

1. A usage report older than 31 days can be removed at any moment, because
   deleting one changes no total.
2. A learner's store numbers what each report changes. The tally and D1 take a
   number once, so a repeat after a lost answer adds nothing (0570).
3. Each account has one checkpoint head. Only a higher verified cursor advances it.
4. Only older covered batches go. The SQLite transaction includes the new parts
   and head. The cron never reads an answer.
5. Every stale reader gets the checkpoint first. A page may be replayed.
6. D1 foreign keys remove linked rows with their account. An account deletion
   also queues the private object purge in the same transaction. A failed
   purge retries. Anonymous totals contain no account reference.
7. Audit counters commit with the deletes. Competing claims skip a live
   lease. A delayed batch that lost the lease fails before its first delete.

**Local checks.** `tools/quality/cleanup.test.mjs` seeds 100 days through the
real migrations, including a day with over 500 rows. It checks the cutoffs,
anonymity, account cascade, foreign keys and reports. It
compares hashes of every table after a complete run, overlapping runs, a
repeat and interruptions at every statement of a full batch. It also checks
expired and stolen leases and that the alert checks still run after a failed cleanup.
`tools/quality/progress-sync-server.test.mjs` covers simultaneous proposals,
invalid selections, stale pages, interrupted imports and the 30-day copy.
`tests/browser/account-progress.spec.ts` restores a save without the original phone.

## 13. The limits of this architecture, all in one place (16 December 2026)

> Historical sizing before Step A. The D1 progress ceiling and per-clip D1
> session estimates no longer describe the running code. Measure actual
> object requests, rows and CPU before increasing the audience.

The owner asked, with the checkpoint and the cleanup of sections 9.7a and 12 in place: how many active learners,
how many new ones a month, what else is hidden, and whether a sudden day of 100,000 sign-ins (Fluent on CNN, a craze
among executives) would work, Google sign-in included. Everything below assumes Workers Paid; section 9.2 has the
free limits.

### 13.1 How many learners one Worker and one D1 database hold

| | Learners of an hour a day | Learners of 15 minutes a day | What sets it |
| --- | ---: | ---: | --- |
| Today, nothing deleted | about 620 for a year | about 2,000 for a year | D1's 10 GB fill with progress |
| Checkpoint and cleanup (9.7a, 12) | about 6,000 daily | about 15,000 daily | The last 35 days of batches as stored today |
| Plus smaller batches (step 1 of 9.7) | **about 20,000 daily** | **about 45,000 daily** | D1's 10 GB |
| Plus progress in a database per learner (step 3 of 9.7) | about 100,000 to 170,000 daily | more | One D1's queries a second at the busiest hour (sessions, clips) |
| Past that | Hundreds of thousands | | Clips without a session lookup (step 4), D1's read replicas for reads; the Worker itself has no limit |

**Accounts in total are not the limit.** A learner who stopped keeps only a checkpoint (about 20 KB after a few weeks
of study, at most about 150 KB) and an account row: 10 GB holds, for example, 15,000 daily learners of an hour and
more than 100,000 who stopped.

### 13.2 How many new learners a month email allows

Sessions last 180 days and every use renews them, on the server and in the cookie
([0106](../decisions/0106-no-phone-stays-behind-in-silence.md) and `SESSION_TTL_MS` in `worker/src/sign-in/auth.ts`). So a learner signs
in once per phone: a code is needed again only for a new phone, a reinstall, a browser that cleared its storage, a
sign-out or 180 days away. Assumed: 2% of active learners a month; 1.3 emails per sign-up by code (a second code, a
typo). Executives often sign up with a work address on Microsoft 365, which cannot use Google sign-in, so the share by
code may be higher than among consumers: 50% to 70% is assumed.

| Resend plan | Emails | New learners a month, 50% by code | 70% by code | Limit on a single day |
| --- | --- | ---: | ---: | --- |
| Free | 3,000 a month, 100 a day | about 4,000 | about 3,000 | about 75 sign-ups by code |
| **Pro, US$ 20** | 50,000 a month, no daily limit | **about 75,000** | **about 54,000** | None; overage US$ 0.90 per 1,000 up to 5 times the plan |
| Pro, US$ 35 | 100,000 a month | about 150,000 | about 110,000 | Same |

Re-sign-ins barely count: 2% of 20,000 active learners is about 500 emails a month.

### 13.3 One day of 100,000 sign-ins

Assumed: a quarter of the day in its busiest hour (25,000 sign-ins, about 7 a second), half by code, each new phone
doing the first install of section 2 (36 requests, about 2.5 MB). Read in order: the first rows stop it first.

| Part | Its limit | That day | What the learner sees when it is passed | Cheapest fix |
| --- | --- | --- | --- | --- |
| **Workers Free** | 100,000 requests a day | 3.6 million for installs alone | After about 2,700 new phones, **every request fails for everyone** until 21:00 in Brasília; installed phones keep studying offline | **Workers Paid before any launch** (US$ 5). The day then costs about US$ 1 in requests |
| **D1 Free** | 100,000 rows written a day | About 12 per sign-up with Google, about 25 by code: about 1.8 million | Sign-ins fail after about 5,500 | Workers Paid; the day costs about US$ 2 |
| **Fluent's own daily cap** on codes to new addresses ([0045](../decisions/0045-sign-up-red-button.md)) | 200 a day unless the owner changes it (up to 100,000) | 50,000 | A kind "sign-ups paused for today" screen; the owner gets an email; **Google sign-up is not capped** | Raise it in Admin › Overview before a launch. It is the brake that works: the red button pauses all sign-ups |
| **Fluent's per-network limits** ([0014](../decisions/0014-open-sign-up-and-abuse-protection.md)) | 10 new addresses and 30 codes an hour per network; 20 sign-in requests a minute per network at each Cloudflare location | An office of executives behind one address, or a mobile carrier sharing one IPv4 address among many phones | A wait screen for some people on that network | Keep them (they stop abuse); if a launch is planned, raise the new-address limit, since Turnstile already proves a person |
| **Google sign-in** | No "unverified app" screen or 100-user cap for the basic scopes Fluent asks (the cap is for sensitive scopes). But every app has a **new-user authorization rate limit** that depends on "application history, developer reputation, and riskiness"; past it Google shows `Error 403: rate_limit_exceeded` | 50,000 new Google sign-ins in a day, from a young app | Google's error page for some; signing in by code still works | Publish the Google client to "In production" (0028) early, watch the grant rate on Google's OAuth consent screen page, and ask Google for more (about 5 business days) before a planned launch |
| **Resend** | 10 API requests a second per account; Pro 50,000 a month with overage up to 5 times | About 65,000 emails, about 4.5 a second in the busiest hour, more in its busiest minutes | A few codes wait for the one retry (`worker/src/mail/resend.ts`); "Send again" works | Pro, and ask Resend for a higher rate before a launch |
| **Email reaching the inbox** | Not a number: Gmail and Microsoft 365 slow down or file as spam a new domain that suddenly sends tens of thousands | 65,000 codes from `fluent.barolab.dev`, which sends a few dozen today | Codes arrive late or in spam, the most likely failure that day | Send steadily from now on so the domain has a history; check SPF, DKIM and DMARC; Resend's dedicated address (Scale plan) only if it happens |
| Turnstile | Free plan: unlimited challenges | 100,000 | | |
| Worker CPU | 30 seconds a request on Paid | Sign-in is HMACs and one call to Google: about a millisecond | | |
| R2 and bandwidth | No egress fee; 10 million reads a month included | About 1.5 million reads, 250 GB sent | | If a tenth download the whole library: about 146 million clip requests, about US$ 95 that month |
| D1 throughput | About 1,000 queries a second | About 150 a second in the busiest hour | | |
| D1 storage | 10 GB | About 2 KB per account and session: 200 MB | | |

So **on Workers Free a CNN day stops Fluent for everyone within minutes**; on Workers Paid, with the cap raised, it
works and costs a few dollars, and the real risks are Google's rate limit for a young app and emails landing in spam.

### 13.4 Other limits that hide

| Where | Limit | When it shows | What happens | Cheapest fix |
| --- | --- | --- | --- | --- |
| Admin › Usage and Coming back | They read every learner's usage rows in the Worker | Free: about 15 daily learners. Paid: tens of seconds and very large answers at about 100,000 accounts | The admin page fails; learners see nothing | The daily totals and return dates of section 12 |
| Admin › People | Showed the newest 1,000 accounts | Past 1,000 accounts | Older accounts could not be found | Done in 0401: a search by address on the server and pages of 50 (a rare search reads every address once) |
| Reminders | 40 every 10 minutes: 240 an hour | More than about 240 learners asking for the same hour | Reminders arrive late | Larger batches on Paid (section 6) |
| Web Push services | Apple and Google publish no limit for this volume | | | |
| Workers Logs | Free 0.5 GB a day; Paid 50 GB a month, then US$ 0.25 per GB | At 10% sampling, a day of 100,000 sign-ins writes 1 to 2 GB | Logging stops for the day on Free; learners see nothing | Paid |
| Migrations on a large database | Each D1 query runs at most 30 seconds | A migration that copies a big table, as `0004_open_sign_up.sql` did | The deploy fails halfway | Only add tables, columns and indexes; move data in slices with the cleanup's cron |
| Restoring the database | Time Travel: any minute of the last 30 days on Paid (7 on Free), free of charge, and it overwrites the whole database | After a bad migration or delete | Every learner's server copy goes back in time; phones see the changed cursor and send again what they have (0114's reset), so nothing is lost on phones. The publications go back too, and phones ignore a generation lower than one they saw: Republish the live release until its generation is at least the highest one before the restore (0280) | Keep the reset path tested; export to R2 for older copies |
| Rows every sign-in updates | Today's counter of new-address codes and the day's sign-in counters | Every sign-in writes the same few rows | D1 runs one query at a time anyway, so a shared row costs no more than another until about 1,000 a second | Nothing |
| Full library downloads | About 14,600 requests per phone that downloads everything | Free: 7 phones use up the day | On Free, everyone stops; on Paid, about 1 cent per phone | Serve clips as static assets (section 6) |

### 13.5 The order to do things in, if a launch is coming

1. **Workers Paid** (US$ 5 a month). It removes the daily stop for everyone, the 10 ms CPU limit and the free D1
   limits.
2. **Google client "In production"**, and a look at its grant rate; ask Google for more before a planned launch.
3. **Resend Pro** (US$ 20), the daily cap raised in Admin › Overview, and steady sending from the domain until then.
4. **The cleanup and the checkpoint** (section 12), and the smaller batches: one database then holds about 20,000
   daily learners of an hour.
5. **Progress in a database per learner** once past about 15,000 daily learners.

The Worker, R2, Turnstile and the static files never need to change; what changes is where progress is kept, and how
many requests and queries each learner costs.

## 14. A sudden traffic spike

The design in 0154 and 0155 is implemented by 0238 to 0243. The original
provider limits in 14.1 are dated estimates. Check the actual accounts.
Sections 14.2 to 14.6 describe the Worker. Section 14.7 remains a proposal.

### 14.1 The hard limits, checked

| Part | Hard limit | Source | What it means on a spike |
| --- | --- | --- | --- |
| Workers requests | Paid: no limit a second, US$ 0.30 per million past 10 million a month. Free: 100,000 a day, then every request fails | Verified 16 Dec | Paid absorbs any wave; Free stops everyone after about 2,700 new phones (13.3) |
| Workers CPU | Paid: 30 s a request by default, up to 5 min. Free: 10 ms | Verified 16 Dec | Sign-in takes about 1 ms |
| Workers subrequests and connections | Paid: 10,000 subrequests a request; 6 connections open at once per request | Verified 16 Dec | Not reached (a sign-in makes one call to Resend or Google) |
| Workers Static Assets | Free and unlimited when the Worker does not run first | Verified 16 Dec | Fluent runs the Worker first (`run_worker_first`), so its files do not get this |
| Workers Cache (new in July 2026) | A cache in front of the Worker. GET and HEAD only; a response that sets a cookie, or a request with `Authorization`, is never cached; hits cost a request but no CPU; size limits of the Free zone cache at launch; keyed by path and Worker version | Verified 16 Dec | The way to serve code and catalog from Cloudflare's edge (14.5) |
| Cache API (`caches.default`) | Works on a custom domain such as fluent.barolab.dev; one data center at a time; does not merge simultaneous misses | Verified 16 Dec | Useful for clips after the Worker checks the learner (14.5) |
| D1 | 10 GB a database, cannot be raised; one query at a time, so about 1,000 queries a second at 1 ms each; 30 s a query; 1,000 queries a request on Paid | Verified 16 Dec | The shared resource every flow touches. Normal day: far below. A spike of 25,000 sign-ins an hour: about 150 queries a second (13.3) |
| Durable Objects | About 1,000 requests a second for one object (soft); 10 GB each on Paid; no limit on how many | Verified 16 Dec | Not needed for the spike; for progress per learner later (9.7) |
| R2 | No limit on reads or writes a second per bucket; 1 write a second to the same key; no fee for bytes sent; class B reads US$ 0.36 per million | Verified 16 Dec | Serving files is not the limit; latency to the bucket is (14.5) |
| Queues | 5,000 messages a second per queue; 128 KB a message; batches of up to 100; up to 250 consumers at once (or fixed to 1); delays up to 24 h; kept 14 days on Paid, 24 h on Free; 1 million operations a month included, then US$ 0.40 per million (about 3 operations a message); on Free 10,000 operations a day | Verified 16 Dec | The overflow for emails (14.2) costs nothing on a normal day and well under US$ 1 on a spike |
| Fluent's own rate limits | 20 sign-in requests and 600 requests a minute per network at each Cloudflare location; codes per address, per network and the daily cap ([0014](../decisions/0014-open-sign-up-and-abuse-protection.md), [0045](../decisions/0045-sign-up-red-button.md)) | Our code (`worker/wrangler.jsonc`, `worker/src/sign-in/auth.ts`) | The daily cap (200 by default) is the first thing a spike hits |
| Resend | 10 requests a second per team, no burst; the 11th in a second gets 429; higher on request to support, ideally before a planned spike. The batch call sends up to 100 emails and counts as one request. Pro: 50,000 a month; overage only after an admin turns on "Transactional pay-as-you-go", limit 100% to 1,000% of the plan (default 400%), then sending pauses until the next cycle. Its test addresses (`delivered@resend.dev`) count toward the quota | Verified 16 Dec | 10 a second is 36,000 single emails an hour: above the spike's 12,500 codes an hour, but a busy second still bursts past 10. To match the owner's US$ 400 a month: overage limit 800% (400,000 more emails, US$ 360) |
| Inbox providers | Gmail and Microsoft 365 publish no number; they slow or file as spam a young domain that suddenly sends a lot | Inferred | The most likely cause of late codes on a spike, and nothing on Fluent's side can make them faster |
| Google sign-in | No 100-user cap for Fluent's basic scopes; every app has a new-user rate limit set by its history and reputation, past which Google shows `Error 403: rate_limit_exceeded`; an increase is asked through Google (about 5 business days) | Verified 16 Dec | The fast path for new people, until Google's limit for a young app |
| Turnstile | Free plan: unlimited challenges, 20 widgets | Verified 16 Dec. No published limit on the server check | Not a limit |
| Web Push (Apple, Google, Mozilla) | No published limit a sender for this volume | Inferred | Reminders only; not on the spike's path |
| Workers Logs | Paid: 50 GB a month included, then US$ 0.25 per GB | Verified 16 Dec | A spike day writes 1 to 2 GB at 10% sampling |

### 14.2 Email delivery

[0240](../decisions/0240-paced-mail.md) stores the challenge and encrypted
pending message in D1. Each attempt, including a retry, reserves a permit.
Production has seven and staging one. A permit stays held through the reply
and for one more second. Eight is a ceiling. Actual throughput depends
on latency. A leased consumer takes up to 100 messages at a time. A minute
trigger recovers interrupted work. No delivery bypasses the permits.

A repeat request keeps its place. The ten-minute life of an emailed code
begins on provider acceptance. The two latest live codes share the attempt
cost of each guess. A success closes both. See [mail admission](deploy.md#mail-admission-0240)
for keys, retries, quotas and rollback.

### 14.3 Letting new people in without hurting learners who are already here

The three sign-up modes, the shared cap on codes to new addresses and the
site's optional pace are separate controls. The rolling minute applies at
account creation by Google or code. Zero disables this limit. An existing
account bypasses it. A refusal spends no invitation seat and does not
extend a code's expiry (0243).

### 14.4 High load mode

Off, On and Automatic are site choices. Automatic engages when a new
address waits over a minute. It clears after 15 minutes below 15 seconds.
Allow two minutes between code requests. Pause marked Full library
requests for an hour. The server can ask for 15 minutes between completed
automatic saves. Study requests, verified downloads, Save now, restores,
unfinished transfers and ambiguous requests from old phones stay usable
(0241). Clients learn the timing without an extra check before Study.

### 14.5 Serving the app and the audio to thousands of new phones a minute

Shared caching covers successful immutable public files. HTML stays private.
After a session or a site-bound five-minute pass check, an unconditional
whole recording can use the separate audio cache. Ranges and HEAD use
the original R2 path. Blocking stops new account requests immediately.
An existing clip pass can last up to five minutes. Previously downloaded
recordings still work (0238, 0239). Verify live cache hits separately.

### 14.6 Alerts that do not depend on email

[Health](health.md#owner-alerts) keeps the latest incident even when no delivery
channel is configured. The owner can register up to three push devices with
Google sign-in. Telegram and an independent scheduled watcher need separate
configuration. Warnings can repeat after an hour. A clear reading sends one
recovery. These controls cannot change spending, access or the release (0242).

### 14.7 Proving it on staging before a launch

The [local replay](load-test.md) is implemented in 0244. It cannot target a
live site. The proposed launch rehearsal would measure new installations,
mail delivery, existing account saves and recording requests under concurrent
load. Proposed acceptance thresholds are no 5xx, sync p95 under one second
and clip p95 under 300 ms. This needs its own approval, traffic budget,
synthetic identities and monitored stopping conditions. Keep protections
on. The five passive reads in Full cover a different question.

### 14.8 A spike with no warning, while the owner sleeps

The running Worker can pace mail, adjust timing in Automatic and notify
the owner. It cannot raise a provider quota, change a plan or lift the
daily cap. Check service and delivery incidents separately. Existing
installations can study offline and keep pending progress locally.

### 14.9 Order, if a launch is planned

Check the configured provider quotas, admission settings, alert delivery,
actual edge hits, migrations and the cost of a representative workload.
Record observations by site and time in UTC. Review the gap between local
and live measurements before changing any limit. Follow the ordinary
[release process](deploy.md#routine-release) for any change to the app.

## 15. Account storage and Admin totals

**Implemented 18 December 2026.** Decisions [0234](../decisions/0234-learner-store.md)
and [0235](../decisions/0235-session-routing.md) replace the initial proposal to
start with an empty store. A learner who has lost a phone or stopped automatic
saving may have no other copy. A reset cannot migrate that account.

### 15.1 What a save does

The Worker verifies a signature over the account id and a random session token.
Only the fingerprint and account route reach `LearnerStore`. The same private
call checks the session and saves the batches. After reading an upload the
store checks the session again. A routine save after migration and before
renewal needs no D1 session lookup. Signing out everywhere or blocking revokes
sessions immediately, including old cookies still held only in D1.

A token-only cookie finds the account in D1. The store checks it again while
holding the account lock and adopts it. At the hourly renewal the phone receives
a signed route. A lost response can retry. D1 remains authoritative for account
status, administrative roles, sign-in challenges and hourly activity.

### 15.2 Migration and rollback

- Apply migration 0012 and configure the site’s own `LEARNERS` binding and
  `learner-v1` SQLite class migration. Apply 0013 for daily cleanup. Staging
  and production have separate namespaces.
- At the first save or a background copy, freeze legacy writes for this
  account and record the last sequence. Copy pages of 16 batches in order.
  Keep ids, sequence, format, times, counts and values. A missing row or
  mismatch stops the transfer. Resume from the last committed page. Serve
  no partial history.
- Wait for durable storage before marking the copy verified. The rollback
  window starts at verification. Keep the D1 source at least 30 days. Delete
  only rows at or below that verified boundary in groups of at most 500.
- The Worker cannot go back past this change ([Rollback](deploy.md#rollback)).
  Keep the account store and its session reader in every later version.
  The D1 copy lacks later saves. Recover and reconcile the object before
  reopening a damaged account. Never replace newer progress with that copy.
  The ordinary cursor reset remains a recovery mechanism for a genuine
  mismatch. See [deployment](deploy.md).
- Block an account before deletion. D1 queues object removal. A later
  maintenance run retries until private storage is gone. The only test
  reset is restricted to the fixed staging check account and publish token.

### 15.3 Capacity after Step A

Each account now has its own writer, save limit, checkpoint and session
table. This removes the shared D1 size ceiling for new progress. The old
copy temporarily costs extra space. Including ordinary session checks
increases object requests. The 16 December costs in sections 9 and 13 are
planning figures. Do not treat the old D1 estimates as a new capacity test.

Email pacing, traffic controls, clip access and owner alerts remain separate
proposals in section 14. No decision here changes a service plan.

### 15.4 Admin totals (Step B)

Implemented on 18 December 2026 ([0237](../decisions/0237-admin-analytics.md)).
Deployment and credentials are separate. The 2,003-row Overview budget was
mostly a count of accounts by status. The old Usage report also read each
learner and each recent phone report to calculate Coming back.

Migration 0014 seeds counts from existing rows. A change to a report removes
the previous contribution before adding the new one. Each sign-up day counts
learners who reported a session one, seven and 30 days or more after joining.
Group those dates into the latest 26 sign-up weeks at read time. Only learners
old enough on that UTC day enter each denominator.

The ten-minute cron publishes anonymous groups to Workers Analytics Engine
after maintenance. The SQL API returns the latest parts for this site's report.
Verify their digest, then replace changed groups with their current D1 values.
An old, sampled, partial or unavailable answer uses compact D1 counts. The
Worker still checks access. D1 also supplies the current release, invitation
events and the 50 most recent people who stopped. Over 100 learners sharing,
Admin requests names separately in pages of 100. A ranked page can still sort
all recent reports. Health and JSON exports have their own costs.

Three local runs on the same Cloudflare binding with 1,000 accounts, no
phone uploads and one Admin session gave these D1 rows per request.

| Endpoint | Previous | Verified snapshot | Local fallback |
| --- | ---: | ---: | ---: |
| Overview | 2,002 | 3 | 4 |
| Usage including Coming back | 1,006 | 106 | 113 |

With the first phone upload in the action cost test, the original and fallback
Usage reads were 1,008 and 147. First install rose from 32 reads and 31 writes
to as many as 237 reads and 53 writes, including the upload. Recheck the D1
write allowance before increasing sign-ups. Opening the study card offline
still makes no request. Health's day groups ([0400](../decisions/0400-health-from-day-totals.md)) raise that first install to 352 reads and 56 writes, and keep Health at 10 rows read at any size.

A separate local test used one million learner accounts across 365 sign-up
dates and one administrator. Every learner had one phone reporting three
sessions on the same day. It verified one million active learners and three
million sessions. These are milliseconds across 20 warm samples on an Apple
M1, macOS 15.7.3, Node 24.7.0, in-memory SQLite and a local Analytics Engine
stand-in. The old query alone excludes the rest of its handler.

| Work | Median | p95 | Worst |
| --- | ---: | ---: | ---: |
| Original Overview account query | 183.82 | 185.01 | 199.30 |
| New Overview handler | 0.87 | 1.27 | 4.41 |
| New Usage handler with Coming back | 1.38 | 1.84 | 9.88 |

The grouped backfill took 20.17 seconds locally. Check a representative copy
before a large migration. D1 has a [30-second limit](https://developers.cloudflare.com/d1/platform/limits/)
and more days and counters add work. Split a large import into bounded batches
before switching traffic if it would exceed that limit. The test covers reads
on a populated database. It excludes remote latency, real ingestion, concurrent
uploads and the storage and write limits of one D1 database. It establishes
no service capacity or new free tier allowance.

## 16. A million learners a month (23 December 2026)

The owner's goal: a million people a month, most of them doing about 20 lessons. On 8 to 20 days of study each, that is
**270,000 to 670,000 learners on a day**. Nothing here was measured on Cloudflare. Rows, bytes and trips were counted in
the local tests named below; limits and prices were read from Cloudflare's pages on 23 December 2026. The busiest hour
is taken as 15% of a day and its busiest minute as 1.5 times the hour's average, as in
[0480](../decisions/0480-spread-usage-uploads.md).

### 16.1 Every shared limit at that load

"Shared" is what does not grow by itself with the number of learners. What each learner has alone (their store, the
files at the edge) grows with them.

| Shared | At 670,000 a day, before | Now | Limit | Holds? |
| --- | --- | --- | --- | --- |
| Space in D1: daily statistics | 50 GB | 0, in each learner's store ([0570](../decisions/0570-usage-in-the-learners-store.md)) | 10 GB, cannot be raised | Yes. It was the first wall, at about 130,000 a day |
| Space in D1: accounts, limits, push addresses, totals | about 1 KB an account | the same: about 3 GB at 3 million accounts | 10 GB | Yes. Look again at 5 GB |
| Requests to D1 in the busiest minute | about 420 a second | about 130 a second ([0571](../decisions/0571-a-day-asks-d1-three-times.md)) | about 1,000 a second at 1 ms each | Yes |
| Rows written to D1 for statistics | 520 million a month | about 60 million | price only | Yes |
| The tally object | none | about 60 changes a second in the busiest minute | about 1,000 requests a second | Yes. When it is late, only Admin waits |
| Reminders | 240 an hour | every one due in its minute ([0572](../decisions/0572-reminders-every-minute.md)) | Free: 50 sends a run. Paid: 10,000 | Yes, on Paid. Free sends about 2,400 to 3,000 an hour |
| Sessions | in each learner's store since 0235 | the same | none shared | Yes |
| Sign-in by code | paced queue ([0240](../decisions/0240-paced-mail.md)) | the same | Resend: 10 requests a second, up to 100 emails each, and the plan's quota | Yes with the plan raised. A setting, not code |
| New accounts | daily cap, 200 by default | the same | the owner's choice in Overview | Raise it when the time comes |
| Daily cleanup | 500 rows of a table every ten minutes, 54,000 a day | 5,000 of the small rows, 540,000 a day ([0573](../decisions/0573-long-lists-in-slices.md)) | D1's 30 s a query | Yes. Sign-ins leave far fewer |
| People search in Admin | one query over every account, near 30 s with millions | slices of 20,000 accounts | D1's 30 s a query | Yes |
| Overview, Usage, Health | one group a day | the same, at most 3,000 counts a group | 2 MB a row | Yes |
| Publishing a release | phones fetch the changed files from the edge | the same | none found | Yes |
| Requests to the Worker | 100,000 a day free | the same | Free: 100,000 a day. Paid: no limit | **No on Free**: about 7,500 learners a day (section 4) |

### 16.2 What it needs from the plan

The code works on today's free plan with the same or lower use. The free plan itself stops at 100,000 requests a day.
Long before a million learners a month, Fluent needs Workers Paid (from US$ 5 a month, usage on top) and a larger
Resend plan. Both are the owner's decision when the numbers in [the Cloudflare guide](cloudflare.md) come close.

### 16.3 What the statistics cost at the goal

Counted alone, for 670,000 uploads a day: about 60 million D1 rows a month, against 520 million before, and about 160 million rows in the
stores and the tally. On Workers Paid that is about **US$ 10 plus US$ 110 a month**, where D1 alone would have asked for
about US$ 470 and refused the data. At 270,000 a day: under US$ 20.

### 16.4 How it was checked, and what was not

- `npm run test:crowd` runs the whole of it in Cloudflare's own runtime on one machine: phones, stores, the tally, D1,
  with restarts on purpose, and compares every total with what the phones did.
- `tools/quality/daily-queries.test.mjs`, `usage-in-stores.test.mjs`, `reminders.test.mjs`, `admin-lists.test.mjs` and
  `tests/properties/usage-totals.test.ts` hold the numbers above in every pull request.
- **Not checked**: Cloudflare's own network at this load, D1's real time a query under it, and the real quotas. The local
  replay of a million learners (`npm run load-test -- 1m`) compares builds, not limits. A test on staging costs money and
  is proposed to the owner with its price before anyone runs it.

## Sources

- Workers limits: <https://developers.cloudflare.com/workers/platform/limits/>
- Workers pricing: <https://developers.cloudflare.com/workers/platform/pricing/>
- Static assets billing and `run_worker_first`: <https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/>,
  <https://developers.cloudflare.com/workers/static-assets/binding/>
- D1 pricing and limits: <https://developers.cloudflare.com/d1/platform/pricing/>,
  <https://developers.cloudflare.com/d1/platform/limits/>
- D1 free limits enforced from 1 September 2026:
  <https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/>
- R2 pricing: <https://developers.cloudflare.com/r2/pricing/>
- Workers Logs: <https://developers.cloudflare.com/observability/pricing/>
- Read again on 16 December 2026 for section 9: D1 pricing and limits (above, including "each individual D1 database
  is inherently single-threaded"), Workers pricing and limits (above), R2 pricing (above; its storage price rises on
  1 January 2027), Durable Objects pricing: <https://developers.cloudflare.com/durable-objects/platform/pricing/>
- Resend plans and limits, read on 16 December 2026: <https://resend.com/docs/knowledge-base/what-is-resend-pricing>,
  <https://resend.com/docs/knowledge-base/account-quotas-and-limits>
- Read on 16 December 2026 for section 13: Google's OAuth application rate limits
  <https://support.google.com/cloud/answer/9028764> and unverified apps <https://support.google.com/cloud/answer/7454865>;
  Turnstile plans <https://developers.cloudflare.com/turnstile/plans/>; D1 Time Travel
  <https://developers.cloudflare.com/d1/reference/time-travel/>; Workers Logs (above).
- Read on 16 December 2026 for section 14: Durable Objects limits
  <https://developers.cloudflare.com/durable-objects/platform/limits/>; R2 limits
  <https://developers.cloudflare.com/r2/platform/limits/>; Queues limits, pricing, batching and consumer concurrency
  <https://developers.cloudflare.com/queues/platform/limits/>, <https://developers.cloudflare.com/queues/platform/pricing/>,
  <https://developers.cloudflare.com/queues/configuration/batching-retries/>,
  <https://developers.cloudflare.com/queues/configuration/consumer-concurrency/>; Workers Cache
  <https://developers.cloudflare.com/workers/cache/>, <https://developers.cloudflare.com/workers/cache/limitations/>,
  <https://blog.cloudflare.com/workers-cache/>; Cache API <https://developers.cloudflare.com/workers/runtime-apis/cache/>;
  Resend batch call <https://resend.com/docs/api-reference/emails/send-batch-emails>, test addresses
  <https://resend.com/docs/dashboard/emails/send-test-emails>, quotas and limits (above); Telegram bots
  <https://core.telegram.org/bots/faq>; WhatsApp pricing <https://developers.facebook.com/docs/whatsapp/pricing/>;
  Pushover <https://pushover.net/pricing>; ntfy <https://docs.ntfy.sh/publish/>.
- Read on 16 December 2026 for section 15: Durable Objects pricing (above, including the Free plan's SQLite limits) and
  SQLite storage with point-in-time recovery <https://developers.cloudflare.com/durable-objects/api/sql-storage/>.

- Checked 18 December 2026 for Step B. Cloudflare documents
  [sampling](https://developers.cloudflare.com/analytics/analytics-engine/sampling/),
  [retention and write limits](https://developers.cloudflare.com/analytics/analytics-engine/limits/),
  [the SQL API](https://developers.cloudflare.com/analytics/analytics-engine/sql-api/) and
  [plan allowances](https://developers.cloudflare.com/analytics/analytics-engine/pricing/).
