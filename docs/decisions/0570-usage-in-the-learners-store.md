# 0570 Each person's daily statistics live in their own store, and one object adds them up for Admin

Accepted on 23 December 2026, for the owner's goal of a million learners a month at about 20 lessons each. Builds the
step [0480](0480-spread-usage-uploads.md) left for later, without its queue. Amends [0011](0011-usage-statistics.md),
[0236](0236-daily-cleanup.md) (a day is no longer closed), [0237](0237-admin-analytics.md),
[0400](0400-health-from-day-totals.md) and [0482](0482-person-last-7-days.md) in where reports are kept. What a phone
counts and sends, what Admin shows and how long each thing is kept stay the same.

## Why now

A million learners a month who study on 8 to 20 days are 270,000 to 670,000 learners on a day. Each sends one report a
day, and Fluent keeps it for 31 days in the one D1 database every account shares.

| | 270,000 a day | 670,000 a day | The limit |
| --- | --- | --- | --- |
| Space those reports take, 2.4 KB each in D1 (measured) | 20 GB | 50 GB | 10 GB a database, and it cannot be raised |
| Rows written to D1 a month, 26 an upload (0400) | 210 million | 520 million | 50 million included, then US$ 1 a million |

At the limit D1 refuses every write, sign-ins and new accounts included. So this is the first wall on the way to the
goal, reached at about 130,000 learners a day.

## Decision

- **A person's reports go to their own learner store** (`usage-store.ts`), the SQLite object that already holds their
  sessions and progress ([0234](0234-learner-store.md)). One store holds at most a month of one person's phones. In one
  transaction it keeps the report and works out what it changes in Admin's groups: the new report's counts minus those
  of the one it replaces.
- **Each change has a number and waits in the store until it is confirmed.** One object, `UsageTally`, takes the
  changes of every store and remembers the last number of each, so a change sent again is not counted again. If the
  tally does not answer, the phone still gets its answer and the store offers the change again within the hour.
- **The tally brings the sum to D1 in slices**: after 500 changes, after ten minutes, or the moment an administrator
  opens Usage or Health. A slice is one transaction that starts with "only if the last one ended
  here" (`usage_settled`), so one whose answer was lost cannot count twice.
- **Admin reads the same groups as before.** Only a person's own line (Usage › Learners, People's last 7 days, the
  export) asks that person's store, for one page of people at a time. A store that does not answer is an error on the
  screen, never a person shown with nothing.
- **A day is never closed.** Deleting an old report no longer changes a total, so the totals simply stay 13 months. A
  store forgets reports after 31 days with its own alarm, the same one that ends its sessions.

## The move

Migration 0022 deletes nothing. The Worker running before it goes on writing to D1 while the new one is deployed. The
first time a person's phone reports, or Admin opens their line, their store copies their reports from D1, once and
resumable. From the first row of that copy D1 refuses to change them (`usage_moves`), so the older Worker cannot add
to what was already copied; its phone gets an error and sends the same days again later, as after any failed upload.
Installed older versions of the app send what they always sent. Reports of people who do not come back leave D1 with
the daily cleanup after 31 days. A later migration drops the three empty tables once both sites have run this for 31
days ([backlog](../backlog.md)).

Two numbers change on purpose. A phone that two accounts share counts once for each of them; D1 counted it once, for
whoever reported last. And when an account is deleted, the anonymous totals of its days stay, as they already did for
closed days.

## No way back

A site that has run this cannot return to the Worker before it. Cloudflare
[refuses a rollback](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/#limits) past a new
Durable Object class, and `usage-v1` is one. Wrangler also refuses to deploy an older commit, because the site's file
names a class that commit does not have. A problem is fixed with a new version ([what to do](../operations/deploy.md#rollback)).

This is not new. `learner-v1` ([0234](0234-learner-store.md)) already closed the way back, and production, whose
Worker is from before both, passes the two at its next publish.

The tables themselves are not the obstacle. The Worker before works on them until the new one takes over, or for as
long as a stopped deploy takes. Only after an account has moved would it be refused that account's statistics.

## Why not the queue of 0480

Cloudflare Queues' free plan allows 10,000 operations a day, about 3,300 uploads, so Fluent would need the paid plan
sooner than it does now. A queue also delivers a message at least once, so its reader would need the same numbering to
count each report once. The tally does both jobs inside what the free plan already includes, with one more object and
no new service.

Analytics Engine alone was also considered. It samples when busy and cannot replace a day that a phone corrects.

## What it costs at the goal

An upload now writes about 3 rows to D1 and 7 to 8 to the person's store and the tally. At 670,000 learners a day that is about
US$ 100 a month, where D1 alone would have cost about US$ 470 if it could have held the data at all. On the free plan of today, an
upload writes fewer rows than before, and a normal day has one upload.

One tally is enough: 670,000 uploads a day are about 60 a second in the busiest minute, and one object answers about
1,000 simple requests a second. When it is late or away, only Admin's numbers wait.

The Worker's file grows from 405 to 416 KB, so its budget goes from 415 to 417 KB, and to 418 KB with the
settings that came into `main` meanwhile ([0536](0536-the-worker-leaves-certificates-out.md)).
Opening Admin › Security or Health reads 14 rows instead of 10, because they read the owner's choices together
([0571](0571-a-day-asks-d1-three-times.md)); a first sign-in reads 201 rows instead of 355 and Usage 119 instead of 137.

## How it was checked

- A property test (`tests/properties/usage-totals.test.ts`) writes stories of uploads, corrections, repeats, lost
  answers, D1 or the tally away, restarts and the older Worker still writing, and compares every total with a second
  database that counts each report the old way. Five bugs planted on purpose were all found.
- `tools/quality/usage-in-stores.test.mjs` holds the edges with their numbers: a shared phone, a copy too long for one
  request, the limit of 48 uploads, a deleted account, D1 restored to an earlier moment.
- The crowd test ([0263](0263-crowd-test.md)) recounts every day and every person after restarting stores, the tally and the Worker in
  Cloudflare's own runtime.
- The 232 server tests of the Worker before (`main` at c29a7b98) ran on a database with migration 0022: 231 pass. The other
  one deletes an account and expects its days to leave the totals, which changes here on purpose.
- Not checked: Cloudflare's network at this load. A test there costs money and waits for the owner.
