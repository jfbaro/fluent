# 0140 Data kept for a set time, and cleaned every night

**Status.** Accepted in part. Recorded on 16 December 2026. Decided by the owner: usage statistics kept 30 days,
issue reports kept 3 months, and a cleanup that runs by itself, is safe to run again and leaves no garbage. Still
proposed: the progress checkpoint and the exact design of the cleanup below, which the owner approves before they are
built. When built, it amends
[0114](0114-progress-is-kept-in-the-learners-account.md) (every answer kept for as long as the account exists),
[0011](0011-usage-statistics.md) and [0066](0066-admin-shows-who-comes-back.md), and does backlog item 4 for these
tables.

**Context.** Nothing on the server is deleted today except short-lived sign-in records. At an hour of study a day,
each learner adds about 44 KB a day to D1, mostly progress ([scale](../operations/scale.md), section 9): the free
database is full after about 11,000 learner-days and a paid one, whose 10 GB cannot be raised, after about 226,000.
The owner asked how each learner's history can stop growing forever while a new phone still restores what it needs,
how long the rest should be kept, and for a cleanup that is automatic and reliable.

**Decision.**

- **Usage statistics, with their faults: 30 days** (the owner's choice). Before a day is deleted, its rows are added
  into one total for all learners, kept 13 months, so Admin › Usage keeps its 90-day view. Each learner keeps three
  dates (back after 1, 7 and 30 days) so Coming back keeps its 26 weeks. Phones keep unsent days 30 days, and the
  Worker refuses older ones.
- **Issue reports: 3 months** (the owner's choice), for the reports proposed in [scale](../operations/scale.md)
  section 11.
- **Progress: a checkpoint and the last 35 days.** The phone, which already merges by
  [0115](0115-one-rule-for-progress-conflicts.md)'s rule, sends a checkpoint of everything a new phone needs (each
  card's latest answer with the memory before it, each card's first answer, the last five rated days of each card,
  every undo, the latest hide, expression or deletion and setting); batches older than 35 days and covered by it are
  then deleted. An account with no checkpoint keeps its batches. What must survive and why is in
  [scale](../operations/scale.md) section 9.7a.
- **One cleanup, in the cron that already runs every 10 minutes**, from 06:00 UTC: small slices of at most 500 rows,
  every delete "older than a date", totals written before their rows go, a row per day in `cleanup_runs`, and a
  warning in Admin › Health when the last finished run is more than 48 hours old. Every step is one D1 transaction or safe
  to repeat, so a second run, two at once or a crash halfway leave no garbage (section 12.4). Details in
  [scale](../operations/scale.md) section 12.

**Considered.** Keeping only each card's latest position (the owner's first idea): safe for schedules, but a new phone
would lose the level, Progress, Listen and undo (9.7a). Deleting in one statement a night (passes D1's limits per run
and cannot resume). A separate scheduled Worker (a second thing to deploy and watch). Keeping usage 90 days (the
owner chose 30).

**Consequences.**

- Each learner's server data stops growing with time: about 0.5 MB with smaller batches, 1.7 MB as stored today. One
  database then holds about 20,000 learners of an hour a day.
- Deleting costs D1 a write per row and index entry, about as much as the inserts it removes.
- Needs, when built: a migration, a new progress format (`PROGRESS_FORMAT` 2, for phones whose cursor was folded), the
  privacy page in four languages, a cleanup test in `tools/quality`, and the Health line.
