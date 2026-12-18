# 0140 Keep recent details and clean up automatically

Accepted on 16 December 2026. Implemented on 18 December in [0233](0233-phone-checkpoints.md),
[0234](0234-learner-store.md), [0235](0235-session-routing.md) and
[0236](0236-daily-cleanup.md). Amends [0011](0011-usage-statistics.md),
[0066](0066-admin-shows-who-comes-back.md) and [0114](0114-progress-is-kept-in-the-learners-account.md).

A new phone needs the right schedule, recent activity, Listen, Undo and private
expressions. The latest answer alone loses some of that information. Keeping
every change in the shared database would eventually fill it.

- Keep the last 35 days and a checkpoint selected by the phone. Include the
  20-step Undo history, first answers, recent rated days and last misses,
  all Undos, hidden cards, expressions, deletions and settings. Delete only
  batches a verified checkpoint covers. Keep the original phone's history.
- Give each account a private store for progress and sessions. Keep the old
  D1 batches at least 30 days after verifying their copy. A lost phone must
  never be the only way to recover an account.
- Limit usage uploads to 30 days. After the safety interval, close days older
  than 31 days and remove their raw rows. Anonymous totals last 13 months.
  Keep return dates with the account so Coming back still covers 26 weeks.
- Remove issue attempts after three calendar months. GitHub handles the
  reports submitted there.
- After reminders, use the existing ten-minute cron from 06:00 UTC. Delete
  at most 500 rows per table in a slice. Record each slice with its deletes
  and warn in Health after 48 hours without a finished run.

A missed run catches up by age. A repeat cannot add the same day twice.
Storage still depends on personal expressions, Undos and how often a phone
can finish a save. See [scale](../operations/scale.md) sections 9.7a, 12 and 15.
