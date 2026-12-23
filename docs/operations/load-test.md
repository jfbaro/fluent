# Measure a day of learner traffic

[Decision 0244](../decisions/0244-isolated-load-test.md) · [Architecture](../architecture/system-diagrams.md#local-load-test-0244) · [10k results](../quality/load-tests/10k.md) · [Crowd test](#check-many-learners-at-once)

Use a quiet Mac or Linux machine with the project dependencies installed
and the [k6 CLI](https://grafana.com/docs/k6/latest/set-up/install-k6/)
on PATH. The first run used Node 24.7.0 and k6 2.4.0. On macOS use
`brew install k6`. Run one size from the repository root.

```sh
npm run load-test -- 10k
npm run load-test -- 100k
npm run load-test -- 1m
```

The size is the number of distinct accounts in one simulated day. Sixteen
[concurrent k6 clients](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/shared-iterations/)
share the iterations. They skip the time a person spends studying. A slow
server slows the replay. Use it to compare code on the same machine.
It cannot establish how many people the live service can serve at once.
The disk check reserves room for 2 GB plus 100 KB per account. Allow
at least 3 GB, 12 GB or 102 GB in the temporary folder, respectively.

The command builds with test recordings, bundles the Worker with local
counters, applies the migrations to fresh D1 and prepares one SQLite
Durable Object per account. It uses a random loopback port and secrets,
blocks external Worker requests, disables redirects and k6 usage reporting
and accepts no target URL. Sessions, R2, cache and databases are temporary.
On exit, including an ordinary interruption, it stops the Worker and removes
its own directory. A hard kill or power loss can leave a `fluent-load-`
directory in the system temporary folder. Verify the run has stopped and
the directory belongs to it before removing it. The normal build output
remains under `build/`. No production or staging credential is required.

## What is replayed

- On 18 December 2026 the local browser database held 233 uploaded study
  days with at least one rating. There were 508 launches, 72 offline, and
  378 ratings. The platform counts were 127 iOS, 102 Android and four other.
  These counts came from scripted browser journeys. No production
  behaviour was sampled. The test runs are short and overrepresent setup.
- Nine in ten accounts replay the observed pairs of online launches and
  ratings. The frequency table in [profile.mjs](../../tools/quality/load/profile.mjs)
  counts each install-day once, using `launch.count` less `launch.offline`
  and `ratingsIn(counters)`. Offline launches add no requests. The payloads,
  identifiers, counters and timings sent in the test are synthetic.
- Each online launch checks HTML once and the service worker twice, as measured in
  [Scale section 2](scale.md#2-what-one-learner-costs-measured). The app
  checks the account once a day and uploads one usage summary. For a short
  day assume an initial sync, a save on leaving and the three clips for
  one new card. One account in 100 signs in again by code. The local
  relay takes the place of the inbox. The test includes the relay lookup
  in elapsed time and excludes it from D1 charges.
- Every tenth learner follows [PR #140](https://github.com/jfbaro/fluent/pull/140),
  [section 9.1](scale.md#91-what-one-hour-costs). One launch, 100 ratings,
  15 sync rounds including 14 uploads, 30 recordings and one usage upload.
  With the daily account check that makes 50 requests. This share is a test
  choice. It gives a separate hour for the cost comparison.
- A previous-day session and completed migration put the hourly visit in
  the measured traffic. Each upload checks the returned batch ID, sequence
  and cursor. A clip uses the real pass and cache logic. Synthetic tones
  have separate digests for every Study recording. The single cache starts
  cold. A site's hit rate depends on where people are and which clips they
  need. This run excludes installation, external providers, scheduled jobs,
  multi-phone conflicts and the [live launch rehearsal](scale.md#147-proving-it-on-staging-before-a-launch).
  The [crowd test](#check-many-learners-at-once) covers the jobs, sign-in email and phones.

## Use an existing usage export

For a sample from actual learners, keep an authorised Admin usage JSON file
outside the repository. It contains email addresses and install IDs. Set
`FLUENT_LOAD_USAGE` to its local path for that run only.

```sh
FLUENT_LOAD_USAGE="$HOME/private/usage.json" npm run load-test -- 10k
```

The reader keeps only pairs of online launches and rating counts from
days that have both. It caps these at 10 and 100 respectively, sorts
them and gives k6 only the pairs. It assumes one push per eight ratings
or part thereof and about three clips per ten ratings, with at least three.
The platform mix, sign-in share and separate hour stay fixed. Only the
source label and aggregate measurements enter the report. No command
retrieves an export or contacts a live site.

## Read a result

Keep the UTC-stamped JSON and the size's Markdown report in
`docs/quality/load-tests/`. The first run sets a baseline. Each subsequent
report shows the previous result of the same size and signed differences.
Check the revision, machine, tool versions and workload before interpreting
changes. k6 supplies request duration percentiles and maxima in milliseconds.
For the proposed [launch targets](scale.md#147-proving-it-on-staging-before-a-launch), check 5xx errors, sync p95 under
1,000 ms and clip p95 under 300 ms separately.

Failed responses and invalid acknowledgements count as errors. A completed
k6 run with errors, missing work or incomplete measurements saves the
failure and exits unsuccessfully without pricing it. The check reconciles
k6 and Worker counts, each route and the number of accounts with stored
usage. Setup and teardown sit outside the measured interval.

The [first 10k replay](../quality/load-tests/10k.md) measured 163,720 requests
and 252,005 D1 rows written. These exceed the daily free allowances used in
the December 2026 model for both
[Worker requests](https://developers.cloudflare.com/workers/platform/pricing/)
and [D1 writes](https://developers.cloudflare.com/d1/platform/pricing/).
Keep load tests local even when preparing for a site release.

## Monthly cost in US dollars

Project 30 such days for the same population on Workers Paid. Divide the
monthly total by the number of daily learners. Compare the hour separately
with the old model's 50 requests, 50 CPU ms, 160 D1 reads, 64 D1 writes
and 31 R2 reads at today's rates. PR #140's headline US$220 was for
100,000 daily learners. The included allowances make a simple division
misleading at smaller populations.

- [Workers](https://developers.cloudflare.com/workers/platform/pricing/)
  costs $5 plus $0.30 per million requests above 10 million and $0.02 per
  million CPU ms above 30 million. CPU is the change in process CPU time
  for local workerd, including the simulator, storage and instrumentation.
  Allocate it to the hour in proportion to requests. Cloudflare measures
  billed CPU separately.
- [D1](https://developers.cloudflare.com/d1/platform/pricing/) and
  [SQLite Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/)
  each include 25 billion rows read and 50 million written. Count $0.001
  and $1 per additional million respectively. Use D1 statement metadata
  and the SQLite cursors after consumption. Count Durable Object calls
  at $0.15 per million above one million. Estimate duration from total
  local call time at 128 MB, $12.50 per million GB-seconds above 400,000.
  Round excess object units up. Local round trips include scheduling.
- [R2 Standard](https://developers.cloudflare.com/r2/pricing/) includes
  ten million reads and one million writes. Round excess operations up to
  millions at $0.36 and $4.50. The learner should make no writes.

These are planning estimates before retained storage, email, logging and
maintenance. No plan changes. Recheck prices before a spending decision.

## Check many learners at once

The k6 replay measures speed and cost. The crowd test
([0263](../decisions/0263-crowd-test.md)) checks that nobody's progress is
lost, duplicated or mixed with another account's while many learners save at
once. It needs no k6. Run one size from the repository root.

```sh
npm run test:crowd -- 50
npm run test:crowd -- 1k
```

`50` takes about one and a half minutes, `1k` about eight minutes on four cores.
The run uses a fixed seed, so the same commit draws the same learners and
actions. The order of requests still varies with timing.

- Each learner has one to three phones that run the app's own progress code
  in Node with an in-memory IndexedDB. A person studies on one phone at a
  time, 18 to 25 days each, and the phones save whenever they like. One save
  in ten loses its answer, is sent twice or never arrives.
- Seven in ten accounts exist before the run, two in ten sign up in a burst
  two seconds in, and one in ten has an old D1 history and an old cookie.
  A fifth of those never come back, so only the nightly copy moves them.
  About one learner in eight takes a new phone midway.
- While the crowd studies, the cleanup and copy job runs every five seconds,
  the minute tick every minute, two learner stores restart every 1.5 seconds, the object
  that adds up statistics restarts every four seconds
  and the whole Worker restarts once. Everyone ends the run offline for two
  days and comes back at the same moment.
- A stand-in Resend on the same machine refuses more than ten requests a
  second, answers a repeated key without a second email, fails one send in
  twenty and loses three replies in a hundred after taking the email. Any other host
  is refused and counted.

When everyone has saved, the run compares every phone and a fresh phone per
account with what the learner did, reads each account's store, counts
every day's statistics and every person's study days again from what the phones reported, and runs the jobs 31 days later so the old D1
progress is retired. The report in `docs/quality/load-tests/crowd-<size>.md` (kept: [50](../quality/load-tests/crowd-50.md) and [1k](../quality/load-tests/crowd-1k.md))
starts with the "Must be zero" table. The run fails unless every number
there is zero, every failed request fell inside a planned restart, every
code signed in once and never twice, and quiet codes left before the answer.

The test bundle wraps the Worker with a learner store that restarts and
reports on request, and with routes that prepare accounts. They need a
random secret and never ship. Like the k6 replay, the run uses a random
loopback port, temporary storage and no site credential, and removes its
directory on exit or interruption. Timings are from one machine. They show
where the code waits, not what Cloudflare would answer.
