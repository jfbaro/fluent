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
