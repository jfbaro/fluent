# How many learners Fluent holds, and what limits it first

An assessment of the architecture as it is on 13 December 2026, on the plans it runs on today: Workers Free, D1 and
R2 within their free allowances ([0026](../decisions/0026-free-tiers-only.md)). Nothing in the app was changed for
it ([0043](../decisions/0043-scale-measure-before-changing.md)). Prices and limits were read from Cloudflare's pages
on 13 December 2026 (sources at the end).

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
- Progress is saved as `apps/learner/src/lib/progress-sync.ts` does it: a round 3 seconds after the app opens, at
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
R2 read.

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

### 9.7a Keeping only the latest position (the owner's proposal, 16 December 2026)

The owner proposed: once the server holds an account's most recent state, delete that account's older history and
keep only the latest position, since Fluent offers no way back in time. It is the right direction, and it is safe for
the most important thing, each card's schedule. It is not safe as it stands for six other things, because of one
fact: **the server's copy is what a new phone or a reinstall is rebuilt from.** The phone that studied keeps its whole
history in IndexedDB whatever the server deletes, so nothing changes on it; what changes is what a restored phone
shows. Checked against the code:

| What | Reads | With the latest position only | What must be kept |
| --- | --- | --- | --- |
| Each card's schedule ([0115](../decisions/0115-one-rule-for-progress-conflicts.md)) | The memory after the card's latest remaining answer | Safe | The latest answer per card |
| Undo | "An undo that removes the most recent answer brings back the one before it" (0115) | Breaks for an undo that reaches the server late (a phone that went offline right after an answer and its undo): the answer before is gone | The latest answer **with its `before`**, which is exactly the memory of the answer before it. No extra row needed |
| Undone answers stay undone | An undo is kept so a phone that still had the answer cannot bring it back (0115) | Breaks: an old phone sending everything again (the reset path) brings undone answers back | Every undo, as `(card, time)`: about 30 bytes each |
| Deleted expressions stay deleted | The deletion is the latest change (0115) | Breaks if the deletion is dropped: an old phone brings the expression back | Each deletion as a marker, and the latest of each hide and study setting |
| The learner's level ([0082](../decisions/0082-new-cards-at-the-learners-level.md)) | `levelFromHistory`: every card's **first** answer, in order | Breaks: a restored phone starts placement again at "very difficult" | Each card's first answer (card, time, grade): about 20 bytes each, at most one per catalog card |
| Progress (`progress.ts`) | Answers of the last 30 days at most (Today, 7 and 30 days, recall, days and time studied); Coming up reads the schedules; the estimates are their own changes | Breaks: the charts start empty | The raw answers of the last **35 days** (30 plus room for time zones and late phones) |
| Listen's misses and By heart, the profile, the share invitation | Per card: when it was last missed, how it was last rated, how often it was missed | Breaks: Listen's list starts empty | A small summary per card (misses, last miss, last grade), checked against `listen-selection.ts` and `profile.ts` when it is built |
| A second phone or a reinstall with an old cursor | The batch under its cursor (`cursorId`) | Today a missing cursor batch means the server lost data, so the phone **sends its whole history again**: storage grows back at once | A new answer, "folded": the phone merges the checkpoint and sends only what it has not sent. That is a new format (`PROGRESS_FORMAT` 2); a phone on format 1 stops at it and waits for the update, as it already does for any newer batch |

**The safe form: a checkpoint per account, then delete only old batches.**

1. **Who builds it.** The phone, which already merges by 0115's rule; the Worker keeps never merging. When nothing
   waits in its queue and it has read every batch up to its cursor, a phone sends a checkpoint: each card's latest
   answer (with `before`) and first answer, every undo, the latest hide, expression (or its deletion) and setting, the
   35-day answers it holds, the per-card summary, and `upTo`, the cursor it covers. Compressed, one row per account
   (several rows past D1's 2 MB per row).
2. **What the Worker checks.** The shape (as for any batch), that `upTo` is a batch it holds, and that the checkpoint
   is not smaller than the last one where it cannot be (fewer first answers, fewer undos, fewer deletions). A bug on
   one phone must never erase history.
3. **One transaction.** In one D1 `batch()`, which D1 runs as a single transaction: store the checkpoint, then delete
   the account's batches with `seq <= upTo` **and** older than 35 days. A batch another phone pushes meanwhile gets a
   higher `seq` and is never touched. The previous checkpoint is kept until the next one replaces it.
4. **How often.** At most once a week per account. Deleting a row costs a write for the row and each index entry, so
   folding writes each batch's three rows a second time: about +18 rows written per learner-day with proposal A of
   9.6 (6 rounds an hour), about +42 with today's 15.
5. **A new phone** reads the checkpoint first, then the batches after `upTo`, and merges both by 0115's rule; the
   same answer met twice is kept once.

**What it saves.** A learner's server copy stops growing with time: the last 35 days of batches (about 1.5 MB at an
hour a day, as stored today) plus a checkpoint of about 100 to 200 KB compressed once most of the catalog has been
seen. About **1.5 to 1.7 MB per active learner, bounded**, against about 16 MB more every year today. With the
smaller batches of step 1 the 35 days shrink about five times, to about 0.5 MB in all.

| Database size after a year | Today | Checkpoint, batches as today | Checkpoint plus step 1 |
| --- | ---: | ---: | ---: |
| Case A, 12,000 daily learners | about 95 GB | about 20 GB | **about 6 GB, 7 with usage days kept 30 days: one database is enough** |
| Case A with churn, about 3,000 (and 9,000 who stopped, about 100 KB each) | about 24 GB | about 6 GB | about 2.5 GB |
| Case B or C, about 100,000 | grows 4.4 GB a day | about 165 GB | about 50 GB: still needs step 3 |

So the owner's idea, in this form, carries case A through its first year on one database at no extra cost, and makes
every later case bounded instead of growing forever. It changes 0114's "every answer kept for as long as the account
exists" to "every answer of the last 35 days, and what each card's schedule, level and Listen need from the older
ones", which needs a decision record. Nothing is lost on the phone that studied.

### 9.8 What to do, and when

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
| D1 at 250 MB, or about 1,000 daily learners of an hour (writes at 64% of free) | Workers Paid (amends [0026](../decisions/0026-free-tiers-only.md)); proposal A of 9.6; the cleanup of section 12 (usage kept 30 days, [0140](../decisions/0140-data-kept-for-a-set-time-and-cleaned-every-night.md)) | about US$ 5 |
| D1 at 3 GB, or about 3,000 daily learners | Steps 1 and 2 of 9.7 (the checkpoint of 9.7a, with a decision record amending 0114) | about US$ 5 to 10 |
| D1 at 5 GB after steps 1 and 2, or about 15,000 daily learners | Start step 3 of 9.7; it has to be live before 10 GB | about US$ 10 to 30 |
| About 300 learners with reminders on | The reminder changes of section 6 | US$ 0 |
| D1 at about 300 queries a second at the busiest hour, or about 50,000 daily learners | Step 4 of 9.7 | lower |

### 9.9 How these numbers were made, and what was not checked

- Requests and D1 work per round were counted from the code (`apps/learner/src/lib/progress-sync.ts`,
  `worker/src/progress.ts`, `worker/src/auth.ts`, `worker/src/objects.ts`), not measured on the live site. Launches,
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

The owner's goals: heavy, legitimate use goes unnoticed by learners; nothing is lost unless the app is deleted; and
the server is never hammered. The owner's proposal: a refused or failed upload keeps its data for the next try, and
after three failures in a row the phone stops trying for 12 hours (a circuit breaker). This section compares it with
what `main` does and proposes a refinement. Nothing is changed now.

### 10.1 What `main` does today

| Upload | Normal pace | After a failure | What the phone keeps |
| --- | --- | --- | --- |
| Progress rounds ([0114](../decisions/0114-progress-is-kept-in-the-learners-account.md)) | About every 4 minutes in use | 30 seconds, doubling up to 15 minutes, for as long as the app is open. `429` waits the server's `Retry-After` (at least 60 seconds); `400`, `409` and `413` wait an hour; `401` stops until the learner signs in; offline waits for the connection | Every change, in IndexedDB, until the server confirms it. No limit |
| Usage statistics and faults ([0011](../decisions/0011-usage-statistics.md), [0116](../decisions/0116-faults-reach-admin-health.md)) | Once a day; a fault an hour after the last upload | 2, 4, 8 minutes and so on, up to 6 hours. `429` is treated like any failure, its `Retry-After` unread; `401` waits an hour, `409` a day. Android also retries after the app closes (Background Sync) | Unsent days for 45 days, every day for 90 |
| The Worker | | A D1 error, including D1's free daily limit, becomes a plain `500` with no `Retry-After`. The per-network limiter answers `429` with `Retry-After: 60`. Past the free 100,000 requests, Cloudflare answers with its own error 1027 | |

So the second goal is met today: a failure never drops data (usage days only after 45 days). The gaps: no random
spread in any wait; progress retries every 15 minutes for as long as the app stays open; usage ignores `Retry-After`;
and the Worker never tells phones how long to wait when D1 is out, which is the most likely outage on the free plan
and lasts until 00:00 UTC.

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

Today Settings › About › Report an issue opens a new issue on GitHub with the phone, the release and the browser
filled in ([0044](../decisions/0044-share-fluent.md)). Nothing reaches the server, so the owner cannot match an issue
to the statistics and faults of the learner who wrote it. The GitHub repository is public: nothing that names the
learner may go there.

Proposal (backlog item 9a; it needs its own decision record, a migration and copy in the four languages):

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

Sending statistics every 5 minutes is not recommended: one upload a day costs one request and about 5 rows written,
while every 5 minutes would add about 12 requests and 60 rows written per learner per day, doubling D1's writes (9.1)
for numbers that are read a day at a time. The flush when a learner reports an issue (11.1) covers the moment the
owner needs them at once. Admin › Usage itself needs Workers Paid or sums in SQL past about 15 daily learners
(section 5).

## 12. Data that stops growing: how long each thing is kept, and the nightly cleanup (16 December 2026)

The owner asked how each learner's history can stop growing forever while a new phone can still restore what it
needs, and decided how long the rest is kept: **usage statistics (with their faults) 30 days, issue reports 3
months.** Recorded in [0140](../decisions/0140-data-kept-for-a-set-time-and-cleaned-every-night.md). The design below
is a proposal; the owner decides before it is built.

### 12.1 What is kept for each learner, at any age

| What | Kept | Size per learner, every day of the year |
| --- | --- | ---: |
| Progress: the checkpoint (9.7a): each card's latest answer with its `before`, each card's first answer, the first rating of each card's last five rated days (Listen), every undo, the latest hide, expression or deletion, and setting | For as long as the account exists, replaced by each newer one | about 100 to 200 KB compressed once most of the catalog has been seen; it cannot grow past the catalog and the learner's own expressions |
| Progress: the batches of the last 35 days | 35 days, then folded into the checkpoint | about 1.5 MB at an hour a day as stored today, about 0.3 MB with step 1 of 9.7 |
| Usage statistics and faults (`usage_days`) | **30 days** (the owner's choice) | about 66 KB |
| Issue reports (11.1) | **3 months** (the owner's choice) | a few KB, only for learners who report |
| Account, sessions, reminders | As today; ended sessions 30 days (backlog item 4) | under 2 KB |
| **Total** | | **about 0.5 MB with step 1 (1.7 MB without), the same in year one and year five** |

A new phone restores the checkpoint and the last 35 days, and shows what the old one showed: every schedule, the
level, Progress (which never reads more than 30 days: `progress.ts`, `profile.ts`), Listen's misses, expressions,
hidden cards and settings. What it no longer gets is each answer older than 35 days one by one, which no screen shows.
The phone that studied keeps its own full history; the server never deletes anything from a phone.

### 12.2 What the admin loses at 30 days, and how to keep it

| Admin screen | Reads today | At 30 days of usage statistics | Keep it with |
| --- | --- | --- | --- |
| Usage, 7 / 30 / 90 days | Every learner's daily row in the period | The 90-day view has 30 days | **A daily total**: before a day is deleted, the cleanup adds that day's rows into one row for all learners together (counters, timings, faults by release, platform). About 20 KB a day whatever the number of learners, kept 13 months, anonymous by construction. The report then reads totals for older days, which also ends the 10 ms problem of section 5 |
| Coming back (0066): sign-up weeks for 26 weeks, back after 1, 7 and 30 days, who stopped | Each learner's study days from usage rows | Weeks older than a month lose their returns | **Three dates per learner** (back after 1, 7 and 30 days), set when an upload first shows it; one small row per learner, kept with the account. "Stopped" uses `last_seen_at`, as today |
| Health (faults by release) | Usage rows, 30 days by default | Unchanged | Older releases from the daily totals |
| Usage export | Rows in the period | 30 days | Nothing: the export is of recent days |
| The phone | Keeps unsent days 45 days | Would send days the server then deletes | Phones keep unsent days 30 days, and the Worker refuses days older than 30 (no new row to delete again) |

### 12.3 The cleanup: automatic, small steps, safe to repeat

**When.** The Worker's cron already runs every 10 minutes for reminders. After the reminders, the same run does one
slice of cleanup when the day's cleanup is not finished, starting at 06:00 UTC (03:00 in Brasília, the quietest hour).
No new trigger and no new service.

**What one slice does**, in this order, stopping at whichever comes first: 40 statements (Free allows 50 per run,
Paid 1,000), about 5 seconds, or nothing left. Each delete removes at most 500 rows
(`DELETE FROM t WHERE rowid IN (SELECT rowid FROM t WHERE <older than the cutoff> LIMIT 500)`).

1. Daily totals: for each usage day more than 31 days old that has no total yet, write its total (it replaces, so a
   repeat writes the same row). The extra day keeps the total clear of a phone's last upload at 30 days.
2. Usage days more than 31 days old, only for days whose total exists.
3. Progress batches older than 35 days with `seq` at or below the account's checkpoint (9.7a). An account with no
   checkpoint keeps every batch: the safe default.
4. Issue reports older than 3 months.
5. What `tidy()` already removes now and then after a sign-in (rate-limit windows, used codes, sign-in activity), and
   sessions 30 days after they end.

**Why it is safe to repeat and to miss.** Every delete is "older than a date", never "yesterday's rows": a second
run finds nothing, and a run that missed days (the Worker was down, D1's daily limit, a failed deploy) catches up the
next time, 500 rows at a time. A slice cut off halfway leaves the tables as a correct earlier state. Totals are
written before their rows go, and rows go only when their total exists.

**What it costs.** Deleting a row costs D1 a write for the row and one for each index entry, so the cleanup writes
about as much as the day's inserts it removes: for usage days about +3 rows a learner a day; for progress see 9.7a.
At 1,000 learners of an hour that is far inside both plans. CPU is small (D1's time is not the Worker's CPU); the
totals are the only real work, done once per day.

**Seen in Admin › Health.** One row per day in a new `cleanup_runs` table (day, started, finished, rows deleted per
table, slices, last error), kept 90 days. Health shows the last finished run, what it deleted, and a warning when the
last finished run is more than 48 hours old. Each slice also writes one line to Workers Logs.

**Tested.** A test in `tools/quality` with SQLite and the real migrations: rows across 100 days in every table; the
cleanup run slice by slice; then every row older than its cutoff is gone and none newer is touched; the daily totals
equal the sum of the rows they replaced; a second run deletes nothing; a run stopped after any slice and started again
ends the same; an account with no checkpoint loses no batch; a day without its total loses no row. A Worker test
checks that the cron reaches the cleanup after the reminders and that a cleanup failure never stops reminders.

**Safe to repeat** is spelled out in 12.4.

**What it needs when built.** A migration (daily totals, return dates, `cleanup_runs`, issue reports), the cron
step, the Health line, the phone's 30 days, the refusal of older days, 0066's screen reading return dates, and the
privacy page saying how long each thing is kept, in the four languages.

### 12.4 Safe to run any number of times, with no garbage left

The owner's requirement: the cleanup and the progress checkpoint must be safe to run again, twice at once, or after a
crash halfway, and must never leave garbage (an orphan checkpoint, a half-folded account, a total without its day, a
row without its account). The design rests on three facts: every D1 `batch()` is one transaction (all of it is
written or none), the database runs one transaction at a time, and every delete names what to delete by a rule
("older than", "covered by"), never by a list of rows seen earlier.

**What is always true** (checked by the test after every single step):

1. A usage day is deleted only when its total exists and the day is more than 31 days old. The Worker refuses uploads
   older than 30 days, so a day's rows no longer change once its total is made.
2. A day's total is computed from that day's rows only, in D1 itself (sums over `json_each`), and written by
   replacing, never by adding. Made twice, it is the same row.
3. An account has at most one checkpoint (its key is the account) and it only moves forward: a checkpoint whose
   `upTo` is not above the stored one is ignored. A late or repeated upload cannot move it back or make a second one.
4. A batch is deleted only when the account's checkpoint covers it (`seq` at or below `upTo`) and it is more than 35
   days old.
5. A phone whose cursor is below the checkpoint's `upTo` reads the checkpoint first, never the batches under it. So a
   range that is half deleted is never read, and a pause between two slices is invisible to every phone.
6. Nothing outlives its account: checkpoints, totals' sources, return dates and reports go with the account (foreign
   keys with `ON DELETE CASCADE`, which D1 enforces), and the cleanup also removes any row whose account is gone.
7. Each slice writes its own line in `cleanup_runs` in the same `batch()` as its deletes (`changes()` read right
   after each delete), so the log never says a slice ran that did not, or the other way round.

**Each step, and why repeating it changes nothing:**

| Step | One transaction | Run again, or by two runs at once |
| --- | --- | --- |
| Store a checkpoint (the phone's request) | Insert or replace the account's one row, only if `upTo` is higher | The same or an older one is ignored |
| Make a day's total | One statement that computes and replaces the row | Same row |
| Delete usage days, batches, reports, sessions | `DELETE ... WHERE rowid IN (SELECT ... <rule> LIMIT 500)` plus its log line | Finds only what is still there; finds nothing once done |
| Remove rows whose account is gone | Same shape | Same |

**Two runs at once.** The cron fires every 10 minutes and a slice lasts a few seconds, so overlap is rare, but it is
allowed: a run first claims the day with a lease (`UPDATE cleanup_runs SET lease_until = ? WHERE day = ? AND
lease_until < now`); one that gets no row skips this time. The lease only saves work: without it the two runs would
still be correct, because every statement above is safe to repeat.

**A crash halfway.** Whatever was committed is a correct state (the list above holds after every transaction), and the
next run, 10 minutes later, goes on from there. Days missed are caught up the same way, 500 rows at a time.

**The test proves it** (`tools/quality`, SQLite with the real migrations, seeded random data across 100 days):

- Run the cleanup to the end and record a hash of every table.
- Start again from the same data and stop it after a random statement, many times over, then let it finish: the
  same hash.
- Run two cleanups interleaved statement by statement: the same hash.
- Run it once more after it finished: nothing deleted, the same hash.
- After every transaction, check the seven points above, and that these "garbage" queries all return nothing: usage
  rows past 31 days whose total exists, batches covered by a checkpoint and past 35 days (once a run has finished), a
  checkpoint, return date or report without its account, a day's total that differs from a fresh computation of it.
- Send a checkpoint twice, an older one after a newer one, and two at once from two phones: one row, the newest.

## 13. The limits of this architecture, all in one place (16 December 2026)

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
([0106](../decisions/0106-no-phone-stays-behind-in-silence.md) and `SESSION_TTL_MS` in `worker/src/auth.ts`). So a learner signs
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
| **Resend** | 10 API requests a second per account; Pro 50,000 a month with overage up to 5 times | About 65,000 emails, about 4.5 a second in the busiest hour, more in its busiest minutes | A few codes wait for the one retry (`worker/src/resend.ts`); "Send again" works | Pro, and ask Resend for a higher rate before a launch |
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
| Admin › People | Shows the newest 1,000 accounts | Past 1,000 accounts | Older accounts cannot be found by scrolling | A search by address (small change) |
| Reminders | 40 every 10 minutes: 240 an hour | More than about 240 learners asking for the same hour | Reminders arrive late | Larger batches on Paid (section 6) |
| Web Push services | Apple and Google publish no limit for this volume | | | |
| Workers Logs | Free 0.5 GB a day; Paid 50 GB a month, then US$ 0.25 per GB | At 10% sampling, a day of 100,000 sign-ins writes 1 to 2 GB | Logging stops for the day on Free; learners see nothing | Paid |
| Migrations on a large database | Each D1 query runs at most 30 seconds | A migration that copies a big table, as `0004_open_sign_up.sql` did | The deploy fails halfway | Only add tables, columns and indexes; move data in slices with the cleanup's cron |
| Restoring the database | Time Travel: any minute of the last 30 days on Paid (7 on Free), free of charge, and it overwrites the whole database | After a bad migration or delete | Every learner's server copy goes back in time; phones see the changed cursor and send again what they have (0114's reset), so nothing is lost on phones | Keep the reset path tested; export to R2 for older copies |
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

## 14. A sudden traffic spike: staying up without slowing a normal day (proposal, 16 December 2026)

The owner asked what Fluent can do on its own side when a sudden wave of new people arrives (the Slashdot effect, or
"hug of death": Fluent on CNN, a post that spreads among executives), so that learners already studying stay happy and
new ones get in, slower if need be, but never meet an error. The owner's rule
([0154](../decisions/0154-a-spike-never-slows-a-normal-day.md)): **nothing here may slow Fluent down on a normal day.**
Every protection below either costs nothing until a limit is near, or makes a normal day faster too.

Each limit is marked **verified** (read on the official page on the date given) or **inferred** (our reading or
estimate, not a published number).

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
| Fluent's own rate limits | 20 sign-in requests and 600 requests a minute per network at each Cloudflare location; codes per address, per network and the daily cap ([0014](../decisions/0014-open-sign-up-and-abuse-protection.md), [0045](../decisions/0045-sign-up-red-button.md)) | Our code (`worker/wrangler.jsonc`, `worker/src/auth.ts`) | The daily cap (200 by default) is the first thing a spike hits |
| Resend | 10 requests a second per team, no burst; the 11th in a second gets 429; higher on request to support, ideally before a planned spike. The batch call sends up to 100 emails and counts as one request. Pro: 50,000 a month; overage only after an admin turns on "Transactional pay-as-you-go", limit 100% to 1,000% of the plan (default 400%), then sending pauses until the next cycle. Its test addresses (`delivered@resend.dev`) count toward the quota | Verified 16 Dec | 10 a second is 36,000 single emails an hour: above the spike's 12,500 codes an hour, but a busy second still bursts past 10. To match the owner's US$ 400 a month: overage limit 800% (400,000 more emails, US$ 360) |
| Inbox providers | Gmail and Microsoft 365 publish no number; they slow or file as spam a young domain that suddenly sends a lot | Inferred | The most likely cause of late codes on a spike, and nothing on Fluent's side can make them faster |
| Google sign-in | No 100-user cap for Fluent's basic scopes; every app has a new-user rate limit set by its history and reputation, past which Google shows `Error 403: rate_limit_exceeded`; an increase is asked through Google (about 5 business days) | Verified 16 Dec | The fast path for new people, until Google's limit for a young app |
| Turnstile | Free plan: unlimited challenges, 20 widgets | Verified 16 Dec. No published limit on the server check | Not a limit |
| Web Push (Apple, Google, Mozilla) | No published limit a sender for this volume | Inferred | Reminders only; not on the spike's path |
| Workers Logs | Paid: 50 GB a month included, then US$ 0.25 per GB | Verified 16 Dec | A spike day writes 1 to 2 GB at 10% sampling |

### 14.2 Emails: a steady 8 a second, with a queue that never turns anyone away

**Today** a Send code request writes the code, calls Resend inside the request (6 s at most, one retry 1.1 s later)
and answers. On a spike, a busy second gets a 429 from Resend, the one retry can get another, and the person sees "We
cannot send codes right now" (503). That error is the failure the owner wants to avoid.

**Proposal (the owner's rule, 16 December 2026): Fluent itself never sends more than 8 requests a second to Resend**,
below Resend's 10, and whatever is above that waits in a queue instead of being refused.

**One mail module, nearly invisible to the rest of the app** (the owner's rule). Sign-in and the owner's notes keep
calling one function, as they call `sendEmail` today; the pace, the queue, retries, the batch call and the wait that
High load mode reads all live behind it. The caller gets back one of three answers:

```ts
deliver(env, email, { key, kind, ref }): Promise<
  | { status: 'sent' }                      // went out now, as today
  | { status: 'queued'; waitSeconds: number } // in line; the screen shows the wait
  | { status: 'later'; retryAfterSeconds: number; reason: 'quota' } // Resend's monthly limit reached
>
```

`kind` and `ref` (for a code: `'sign-in-code'` and the code's id) let the module ask the sign-in code two small
questions it registers once: "is this email still wanted?" before sending, and "it went out now" after, which starts
the code's 10 minutes. Nothing else in the app knows a queue exists.

1. **A pace of 8 a second, counted in D1.** A second is cut into 8 slots of 125 ms, and each request to Resend takes
   one slot: a row in the existing `rate_limits` table. D1 runs one statement at a time, so the count is exact for the
   whole world, with no extra service. In any second at most 9 slots can fall (a second can straddle two slot edges),
   still under Resend's 10. The same statement reads how long the queue's last email waited.
2. **A free slot and an empty queue: the email goes out at once**, as today. **Added time on a normal day: one short
   D1 round trip** before the call to Resend (a few milliseconds near the database, a few tens far from it; inferred,
   to measure in 14.7), small beside Resend's own answer and invisible to the person. The only other normal-day
   difference: two codes asked for in the same eighth of a second, where the second leaves through the queue about a
   second later.
3. **No free slot, or people already waiting: the email joins a Cloudflare queue** (a few milliseconds) and the
   answer says "on its way" with the expected wait. Joining the queue keeps the order fair. If the queue itself cannot
   be reached, the Worker sends at once as today, so this is never worse than today.
4. **One consumer sends the queue** (concurrency fixed to 1), taking a slot from the same pace for every request. With
   one email waiting it sends it alone; with more, it uses **Resend's batch call: up to 100 emails in one request**,
   which Resend counts as one request. So 8 requests a second carry up to 800 emails a second: 48,000 a minute.
5. Before sending, the consumer drops a code already used or replaced, and **starts the code's 10 minutes when the
   email actually goes out** (one update in the same step), so a code that waited never arrives expired.
6. A refused send waits and tries again with a growing, randomised pause. An email still not sent after an hour is
   dropped (the person has left or used Google), counted as an `email.failed` fault in Admin › Health, and raises an
   alert (14.6). Each email keeps an idempotency key: alone, the per-code key of today; in a batch, one key made from
   the codes in it. A batch that Resend accepted but whose answer was lost may send those codes twice: the same code,
   harmless.
7. The queued message holds the address and the code, so it is encrypted with a key only the Worker holds (AES-GCM, a
   new secret on both sites); it is deleted once sent.
8. The consumer records how long the last email waited, at most once every 10 seconds, in the `app_settings` row Send
   code already reads. That number is the wait the code screen shows, how Send code knows people are waiting, and what
   turns High load mode on by itself (14.4).

**Is it a perfect queue?** On Fluent's side, yes: a Cloudflare queue takes 5,000 messages a second and keeps them up
to 14 days, far beyond any spike Fluent can meet, so the queue never refuses a code. With the batch call, a spike of
25,000 sign-ups in an hour (13.3) waits seconds, not minutes. **The only times a new person is told to try later are
the limits the owner set or pays for**: the daily cap and the red button ([0045](../decisions/0045-sign-up-red-button.md)),
the optional pace for new accounts (14.3), and Resend's monthly limit once pay-as-you-go reaches the cap the owner
chose. Then the calm screen offers Google, which needs no email. Inbox providers that slow a young domain (14.1) can
still delay what Resend has sent; no pace on Fluent's side changes that.

**Send again changes in one way.** Today it kills the previous code. With emails that may arrive late, the person
could type the code from the first email after asking for a second. So **the last two codes both work** until they
expire; each still allows 5 tries, so guessing stays at 10 guesses in a million. While the first email is still in the
queue, Send again sends nothing new and says it is on its way.

**Cost.** About 3 queue operations an email: 100,000 emails use 300,000 of the 1 million included on Paid. Queues also
exist on Free (10,000 operations a day), well above Resend Free's 100 emails a day. The slots add one small row per
email to D1, removed by the existing tidy-up.

**Considered.** One Durable Object as the counter: also exact, but every code would add a trip to wherever the object
lives (tens of milliseconds far from it, inferred), and it is one more kind of thing to run. Every email through the
queue: simplest to reason about, but it adds the queue's delay to every sign-in on a normal day, which the owner ruled
out. Reacting only to Resend's 429: it lets Fluent go over Resend's limit first, which the owner did not want.

### 14.3 Letting new people in without hurting learners who are already here

Every learner already signed in keeps everything: launch, study, saving progress, clips. None of the controls below
applies to an existing session. They act only on new sign-ups, in this order, each one automatic and visible in
Admin:

1. **A wait shown, not an error.** When the queue has a wait, the code screen says so (14.4) and offers Google as the
   faster way.
2. **A long wait is said, not refused.** If the wait ever passes 5 minutes (only if Resend is slow or down, since
   the batch call clears thousands a minute), the code screen gives the time the code should arrive ("about 14:40"),
   keeps the person's place in the queue, and offers Google as the faster way.
3. **A pace for new accounts**, set by the owner in Admin › Overview, off by default: at most N new accounts a minute,
   by code and by Google. It is one more counter in the same D1 statement as today's daily cap, so it adds no time on a
   normal day. Past it, the same calm screen with a time a minute later. It keeps D1 free for existing learners.
4. **Google's own limit** (`rate_limit_exceeded`) comes back to the callback as an error: Fluent shows its calm screen
   and offers the code instead, rather than Google's error page.
5. **The red button** ([0045](../decisions/0045-sign-up-red-button.md)) still pauses all new sign-ups at once.

Phones that save progress and statistics already slow down when the server answers 429 or 503 with a Retry-After
(section 10), so the Worker can ask them to wait if D1 itself gets busy.

### 14.4 High load mode

The owner asked for a switch that tells new people codes are slow because of high traffic. It is **simple and safe**: it changes only waiting times and words on the sign-in screens, never a
learner's data, and installed phones without the new words keep working because the server enforces every time.

| | Normal | High load mode |
| --- | --- | --- |
| How long a code works | 10 minutes | 10 minutes, counted from when the email goes out (14.2) |
| Send again | after 60 s | after 120 s, and the previous code keeps working |
| Code screen | as today | a calm note with the expected wait (below) |
| Sign-in screen | as today | "Continue with Google" first, marked as the fastest way right now |
| Full library downloads | as today | wait an hour and continue; the clips of the cards on screen always come at once |
| Saving progress | about every 4 to 5 minutes in use | every 15 minutes (the server asks phones to wait; nothing is lost) |

**The code window stays 10 minutes** (the owner's choice, 16 December 2026). It is enough because the 10 minutes start
when the email is sent, not when it was asked for, and the batch call clears the queue in seconds (14.2).

**Turning it on.** Admin › Overview gets a card with three choices: Off, On, Automatic (the default). Automatic turns
it on when a new-address email waited more than 60 seconds, and off after 15 minutes under 15 seconds, so it does not
flicker. The owner gets an alert when it turns on (14.6). It is stored in `app_settings` like the red button (no
migration).

**The note on the code screen**, to be fitted to each language's tone (drafts):

- English: "Lots of people are joining Fluent right now, so your code may take a few minutes to arrive. It's on its
  way, and it works for 10 minutes once it arrives."
- Português (Brasil): "Muita gente está entrando no Fluent agora, então seu código pode levar alguns minutos para
  chegar. Ele já está a caminho e vale por 10 minutos depois que chegar."
- Español: "Mucha gente se está uniendo a Fluent en este momento, así que tu código puede tardar unos minutos en
  llegar. Ya va en camino y es válido durante 10 minutos desde que llegue."
- Français : « Beaucoup de personnes rejoignent Fluent en ce moment : votre code peut mettre quelques minutes à
  arriver. Il est en route et restera valable 10 minutes après son arrivée. »

When the queue gives an estimate, a second line says "About 4 minutes" (in each language). Without the queue, the
note still helps, since late codes on a spike come mostly from inbox providers (14.1).

### 14.5 Serving the app and the audio to thousands of new phones a minute

**Today.** A new phone makes 36 requests, about 2.5 MB (section 2): the page and `/sw.js` (the only mutable ones) and
34 immutable, content-addressed files read from R2. Every one runs the Worker, because `run_worker_first` is on, and
reads R2 once (decision [0073](../decisions/0073-getting-the-most-from-http3.md)). Audio is already lazy: the study
screen fetches the clips of the card on screen and the next two (three clips a card), and Full library is off by
default. Each clip runs the Worker, reads the session from D1 and reads R2.

**At 3,000 new phones a minute** (50 a second): about 1,800 requests a second and 125 MB a second for code and catalog;
if each new learner fetches about 45 clips in the first hour, 25,000 learners in the busiest hour add about 300 clip
requests a second, each one a D1 read. Cost of 100,000 new phones: about 3.6 million requests (US$ 1.10), 3.6 million
R2 reads (US$ 1.30), and clips about US$ 3. Workers has no limit a second and R2 none a bucket, so **this holds**.
Two things are weak (inferred from the limits above):

- **Every file is a trip to the R2 bucket's region**, because nothing is cached at Cloudflare's edge. It holds, but
  each new phone far from the bucket waits longer than it needs to, every day, not only on a spike.
- **Each clip reads D1 for the session.** About 300 a second on a spike day sits beside sign-ups and progress on the
  one database (about 1,000 a second). One person's Full library download is 14,600 requests; a few hundred of them
  at once could take D1 to its limit and slow sign-in and saving for everyone.

**Steps, each one faster on a normal day too:**

1. **Workers Cache for the immutable files.** They already answer `public, max-age=31536000, immutable`, so turning on
   `cache.enabled` serves them from Cloudflare's tiered cache without running the Worker or reading R2. The page,
   `/sw.js` and every API answer must say `no-store` or `private` first: `npm run check:headers` gets a rule for it,
   since a cached API answer would be a privacy fault. Each deploy starts with a cold cache (the key holds the Worker
   version); the files are immutable, so it is only a first slower read.
2. **Clips without a D1 read** (step 4 of 9.7): a short signed clip pass (a cookie with the account and an expiry,
   checked with an HMAC in microseconds), renewed whenever the phone already talks to the server. After the check, the
   Cache API on fluent.barolab.dev keeps the clip at that data center, so popular clips stop reading R2. A blocked
   account loses clips when its pass expires (a day at most): a small choice for the owner.
3. **Full library waits in High load mode** (14.4): the service worker marks those requests as bulk, and the Worker
   answers them 503 with a Retry-After of an hour; the clips of the cards being studied are never refused.

Static Assets (section 6) would make the files free, but they are public and would drop the clip gate; recordings are
server data ([0146](../decisions/0146-recordings-are-server-data.md)). Workers Cache keeps the R2 publication design
and its guarantees as they are.

### 14.6 Alerts that do not depend on email

The owner asked for alerts on problems, not only by email, since email may be what is broken
([0155](../decisions/0155-alerts-reach-the-owner-off-email.md)).

**Channels** (read 16 December 2026):

| Channel | Cost | Setup | Fit |
| --- | --- | --- | --- |
| **Telegram bot** | Free (bots message their users at no cost; about 1 message a second per chat) | Create a bot with BotFather, start a chat, put the token and chat id in two Worker secrets; one HTTPS call per alert | **Chosen as the backup**: free, minutes to set up, independent of email and of Apple's push |
| WhatsApp (Meta Cloud API) | Every message a business starts is charged since July 2025 and needs an approved template and the person's opt-in; 1,000 free service messages a month only inside a 24-hour window the person opened | A Meta business account, a phone number for the business, a template approved by Meta | Works, but heavy to set up and not free; through Twilio it adds Twilio's fee |
| Pushover | US$ 4.99 once per platform, 30-day trial, 10,000 messages a month | An app token and a user key | Good, small one-time cost |
| ntfy.sh | No sign-up; the topic name is the password | One HTTPS call | Simple, but anyone who guesses the topic reads it, and the free server's limits were not found |
| **Web Push to the owner's iPhone** | Free, Fluent already sends reminders this way (VAPID keys, `worker/src/web-push.ts`) | The admin added to the Home Screen and allowed to notify | **Chosen as the main channel** (the owner's preference) |

**Decided by the owner (16 December 2026): both, push first and Telegram as the backup**, as long as it stays simple
and reliable ([0155](../decisions/0155-alerts-reach-the-owner-off-email.md)). The smallest design:

- One function, `notify(env, alert)`, sends the same short message to both channels at once and waits for neither
  (`Promise.allSettled`). A failure on one never stops the other, so if Apple's push is down, silenced by a Focus
  mode or the subscription expired, Telegram still arrives. If the push service says the subscription is gone (404 or
  410), it is removed and the Telegram message adds "turn alerts on again in Admin".
- **Push**: the admin, added to the iPhone's Home Screen, gets an "Alerts on this iPhone" switch. iPhone sends Web Push
  only to a Home Screen web app, and the admin has no service worker today, so it gets a tiny one that only shows the
  notification and opens Admin › Health on a tap (no caching, so the admin stays online-only). The subscription is
  kept in `app_settings` (at most three devices, no migration), reusing `sendPush` and the VAPID keys reminders use.
- **Telegram**: two new Worker secrets, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`, on both sites (staging's messages
  start with "Staging"); one HTTPS call to `sendMessage`.
- No new service, database table or paid plan.

**What raises an alert.** An event the Worker sees as it happens (a cap reached, Resend's quota, Google's limit, D1
refusing, High load mode switching) alerts at once, sent with `waitUntil` after the answer. Rates (a spike beginning,
faults, deliverability) are checked in the 10-minute cron from counters the Worker already keeps. No extra cost on a
request:

- Emails: Resend refusing (5 or more failures in 10 minutes, or anything in the dead-letter queue), quota reached,
  80% of the month's quota used, an email wait over 5 minutes.
- Deliverability: at least 50 codes sent in an hour but fewer than 30% used, the sign that codes land in spam.
- Sign-in: a spike beginning (new accounts in 10 minutes above ten times the usual), Google's
  `rate_limit_exceeded`, the daily cap reached (already emailed today), High load mode turned on or off by itself.
- The server: D1 refusing (limits, busy, full above 80% of 10 GB), Worker errors (5xx) above a threshold.
- Phones: faults in Admin › Health above three times their usual rate.
- Upkeep: the cleanup without a finished run in 48 hours (0140), a deploy check that failed.

**Fluent cannot report its own outage**, so a watcher outside it is needed: a scheduled GitHub Actions workflow (free
on the public repository) that opens the site and `/api/v1/health` every 15 minutes and sends the same Telegram
message when either fails (the outside watcher cannot use Fluent's push). GitHub's schedules can run a few minutes late (inferred), which is fine for this.

**No alert storm.** Each kind of alert is sent at most once an hour (one counter row, like the daily-cap email), a
"back to normal" message follows when the condition clears, and every alert is also listed in Admin › Health. An
alert never carries an address, a code or learner data: only the kind, the count and a link to Admin.

### 14.7 Proving it on staging before a launch

| | |
| --- | --- |
| Tool | [k6](https://grafana.com/docs/k6/) (open source, scripts in JavaScript), in a manual GitHub Actions workflow aimed only at staging.fluent.barolab.dev; several runners at once for more load |
| Scenario 1: new phones | 0 to 50 new phones a second over 10 minutes: the page, `/sw.js`, the release and every file it lists. Measure the 95th-percentile time, errors and `Cf-Cache-Status` |
| Scenario 2: sign-ups | 10 code sign-ups a second for 10 minutes to `delivered+N@resend.dev`, at once and through the queue; check that Resend never sees more than 8 requests a second, and measure how long the emails wait and whether the estimate was right |
| Scenario 3: learners already here | 2,000 signed-in test learners saving progress every 4 minutes and fetching clips, while 1 and 2 run. Pass: no 5xx, saving under 1 s and a clip under 300 ms at the 95th percentile |
| Scenario 4: the ceiling | Raise scenario 3 until D1 refuses, to learn staging's real number |
| Needed first | Fluent's own per-network limits would stop a test from a few addresses, and Turnstile would refuse a script. A staging-only secret lets a test request skip them (like `GITHUB_PROMOTE_TOKEN`, only staging holds it), and Turnstile's published test keys are used for the test window only. Test accounts use a test domain and are deleted afterwards |
| Cost of one full run | About 1 million Worker requests and R2 reads (under US$ 1), a few cents of D1, about 6,000 test emails inside Resend Pro's quota, GitHub Actions free. **Under US$ 5 a run, on Workers Paid** (staging on Free would stop after 100,000 requests) |

### 14.8 A spike with no warning, while the owner sleeps

The owner asked whether this holds with no warning and nobody awake. Below, a sudden wave of **50,000 sign-ups an
hour** (14 a second, half by code: about 7 code emails a second, 9 with Send again), each new phone installing and then
studying. It assumes the proposals of this section are built and Workers Paid, Resend Pro with pay-as-you-go on;
where a default of today changes the story, it says so.

| When | What happens by itself | What reaches the owner's phone |
| --- | --- | --- |
| 0 to 1 minute | About 500 requests a second for new phones, served from Cloudflare's cache (14.5). Code emails go out at once while a slot is free; the excess waits seconds in the queue and leaves in batches. Existing learners notice nothing | Nothing yet |
| About 30 seconds | **With today's daily cap of 200 codes to new addresses, it is reached here**: every later new address sees "sign-ups paused for today" and Google offered. Google sign-ups go on (they are not capped) | Push and Telegram at once: "daily cap reached" |
| 1 to 10 minutes | If Google's new-user rate limit for a young app is reached, those people get Fluent's calm screen offering the code (which the cap may have closed). If emails ever wait more than 60 s, **High load mode turns on by itself** | Push and Telegram at once for each: Google's limit, High load on. Within 10 minutes: "a spike began" (new accounts in 10 minutes above ten times the usual) |
| 30 minutes | About 25,000 new people, many studying. Saving progress and clips weigh on D1 more than sign-in does | Only new kinds of alerts; each kind at most once an hour |
| 60 to 120 minutes | **D1, the one database, is the limit that bites.** 50,000 people studying at once would make about 185 progress rounds a second (6 queries each) and 600 clip lookups a second: past D1's roughly 1,000 queries a second. High load mode's two levers keep it under: progress saved every 15 minutes instead of about every 5 (about 330 queries a second), and clips checked without D1 (14.5). With those, D1 runs near half its limit | If D1 refuses anyway: push and Telegram at once. Learners keep studying on the phone (it works offline); saves wait and go later; nothing is lost |
| About 2 hours | Resend Pro's 50,000 emails are used. With pay-as-you-go on, sending continues up to the limit the owner chose (800%: about 18 more hours at this rate); with it off, code sign-ups stop and Google is offered | Push and Telegram at 80% and at 100% of the month's emails |

**Hard limits no automatic action can pass**, so each needs the owner once, ahead of time:

- **Workers Free**: 100,000 requests a day stop everything for everyone in about 3 minutes of this wave. Only Workers
  Paid (US$ 5) removes it.
- **The daily cap**: at 200 it closes code sign-ups in about 30 seconds. Set it to the most the owner is willing to pay
  for in a day (for example 5,000 codes, about US$ 4.50 of emails) so it stays a brake, not a wall.
- **Resend's monthly emails**: pay-as-you-go on, with the limit the owner chose.
- **Google's new-user rate**: only Google raises it, on request (about 5 business days).
- **D1's 1,000 queries a second**: High load mode's lighter saving and the clip pass keep a wave of this size under
  it; much larger waves need progress in a database per learner (9.7).

**What the app may do by itself, and what stays with the owner.** Automatic actions are allowed only if they are
reversible, change no learner data, and switch back by themselves when the wave passes:

| By itself (safe) | Only the owner |
| --- | --- |
| Pacing emails and queueing them | Raising the daily cap or Resend's spending limit (money, and abuse protection) |
| High load mode on and off: the note, Send again after 120 s, Google first | The red button: pausing every new sign-up |
| Pausing Full library downloads | Changing plans, blocking accounts, deleting anything |
| Saving progress every 15 minutes instead of about 5 (local first: nothing is lost, the backup is a little older) | Deploying, or rolling back a release |
| Alerts | |

**Being woken up.** An iPhone in Sleep or another Focus silences notifications from apps not on its allowed list.
To be woken, the owner adds the admin web app on the Home Screen and Telegram to the Sleep Focus's allowed apps (a
Home Screen web app appears among the apps since iOS 16.4; inferred, to check on the owner's iPhone).

**Where the pace is counted.** The pace of 14.2 adds at most 8 small writes a second to D1, under 1% of D1's work in
the table above, and a code cannot be sent without D1 anyway (the code is saved there first), so a counter elsewhere
would not let sign-in survive D1 being overloaded. One Durable Object as a token bucket would save those writes but
add a second service the sign-in depends on. So the pace stays in D1, and because it sits behind the mail module, it
can move to a Durable Object later without any caller changing.

### 14.9 Order, if a launch is planned

1. Workers Paid; Resend Pro with pay-as-you-go turned on (800% matches US$ 400) and a higher rate asked of Resend;
   Google client in production and a higher rate asked; the daily cap raised (13.5).
2. Telegram alerts and the outside watcher (14.6): small, and useful every day.
3. High load mode (14.4): one small change.
4. The 8-a-second pace with its queue and the batch call (14.2), and the pace for new accounts (14.3).
5. Workers Cache and the clip pass (14.5): faster every day, and the end of the D1 read per clip.
6. The staging test (14.7) before the launch, and again after any of the above.

Steps 2 to 5 each need their own decision record when built; 0154 and 0155 hold the rules they must keep.

## 15. Progress in a store per learner from the start? (16 December 2026)

The owner asked why progress does not move to a small database per learner (a SQLite Durable Object) now, instead of
at about 12,000 daily learners (step 3 of 9.7, "step A" in the cost deck). Facts read on 16 December 2026: SQLite
Durable Objects exist on Workers Free (100,000 requests, 100,000 rows written a day, 5 GB in all) and on Paid
(1 million requests, 50 million rows written, 5 GB included, then the prices of section 9); each object restores to
any moment of the last 30 days on its own; there is no query across objects.

**What the move is.** The server side of saving progress is small: `worker/src/progress.ts` (128 lines, four
queries on `progress_batches`). The same queries run inside a `ProgressStore` object named after the account, without
the `user_id` column; the Worker checks the session in D1 as today and passes the request to the learner's object. The
phone, the format (`packages/shared/src/progress-sync.ts`) and decisions 0114 and 0115 do not change.

**Moving needs no data migration.** A phone already handles a server that lost its history: when the batch at its
cursor is missing, the server answers with a reset and the phone sends everything again (0114). A new, empty object
gives exactly that answer, so every phone refills its own store by itself, at its next save. Today only testers have
progress on the server, so now is the cheapest moment; with real learners it still works, but every phone re-sends
its whole history on the same day.

| | Shared D1 (today) | A store per learner |
| --- | --- | --- |
| Size limit | 10 GB for everyone: about 12,000 daily learners of an hour, even with the checkpoint | 10 GB per learner; no shared wall |
| Writers | One for all learners (about 1,000 queries a second) | One per learner; learners never wait for each other |
| Checkpoint and 35 days (9.7a) | A nightly cron in slices with a lease, for all learners at once (12) | Done inside the learner's own object as it saves: no cron, no lease, no slices for progress |
| Daily limit of 400 saves | A counter row in D1 for each save | Kept in the object: one write less a save |
| Deleting an account | `ON DELETE CASCADE` | One call to the object to delete all its storage, in the account deletion step (safe to repeat) |
| Restoring | Time Travel: the whole database, every learner, any minute of 30 days | Any one learner, any moment of 30 days; the phone's reset path handles either |
| Changing the table later | One migration file for all | Each object updates its own table when it next opens (a small versioned step in the object's code) |
| Tests and local work | Node tests on SQLite; one browser test reads D1 directly | The same SQL can be tested the same way; that browser test and the staging check (`tools/release/check-account.mjs`, which clears the test learner's progress) need a small staging-only route instead of SQL on D1 |
| Looking across learners | Possible, but forbidden for progress (0114) | Impossible, which matches the rule |
| Cost | Included up to about 10,000 daily learners | The same: included up to about 10,000; at scale each row written costs the same US$ 1 per million |
| On Workers Free | Progress fills the 500 MB database at about 700 learners of an hour | Progress gets 5 GB; the free requests (100,000 a day, about 2,500 learners of an hour) become the first limit |

**Effort.** About 3 to 5 days of careful work for progress (rough), 5 to 7 with sessions: the object, its versioned
table, moving the checkpoint of 9.7a into it, account deletion, the staging route, the tests, and a decision record amending 0114. Done later, the
same work plus the day every phone re-sends its history, and the checkpoint and cleanup built once for D1 and then
again for the object.

**Sign-in sessions belong in the same object; usage statistics do not.** Each request today reads the session from
D1 (`getUser` in `worker/src/auth.ts`), which at about 100,000 daily learners is the shared database's busiest read.
The session cookie can carry the account id beside its random token, so the Worker goes straight to that learner's
object, which holds the session rows: a save then checks the session and stores the batch in one call, and nothing
reads D1 per request. Revoking stays instant (sign out everywhere, and blocking in Admin, which today updates
`sessions` in `worker/src/admin.ts`, call the object), unlike a signed token checked with no lookup, which cannot be
taken back before it expires. The account's status and the hourly "last seen" stay in D1 for the admin. Cookies issued
before the change have no account id: they are looked up in D1 once more and re-issued in the new form at the hourly
renewal of [0106](../decisions/0106-no-phone-stays-behind-in-silence.md), so `sessions` in D1 is read only until the
last old cookie is renewed or expires. Usage statistics cannot move there: Admin › Usage, Coming back and Health need
totals across all learners, and adding up a million objects is not practical. So step B shrinks to one thing: daily
usage totals counted in Workers Analytics Engine as phones upload, at about 100,000 daily learners. Adding sessions to
the work above: about 2 more days (rough).

**Rolling back and timing.** Going back to D1 is the same reset seen from the other side: phones find their cursor
missing and send again, and batch ids keep a re-sent batch from being stored twice. Leave `progress_batches` in D1
untouched (read by nothing) for 30 days after the move, for a learner whose automatic saving is off. Open pull
request 129 changes 0114's record, `tests/browser/account-progress.spec.ts` and
`tools/quality/progress-sync-server.test.mjs`, and 127 and 137 change `tests/perf/progress-sync.mjs`; no open pull
request touches `worker/src/progress.ts` or `wrangler.jsonc`. So the work starts after those merge.

**Recommendation: build it before the public launch, together with the checkpoint (9.7a).** Building the
checkpoint on D1 first and moving it later is the same work twice. It removes step A from the roadmap: the only
architecture change left before 1,000,000 daily learners is step B (usage totals out of D1, at about 100,000). Accounts, sign-in codes, usage statistics and issue reports stay in D1, where the admin needs to see across
accounts. It goes against the owner's earlier rule of no app changes for scale (13 December), so it is the
owner's choice.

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
