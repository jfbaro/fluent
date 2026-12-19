# 0023 Collection never stops, and a learner profile stays on the phone

**Current scope.** The profile still stays on the phone. The separate account copy follows [0114](0114-progress-is-kept-in-the-learners-account.md).
See [0150](0150-issue-attempts.md) for anonymous issue taps and [0236](0236-daily-cleanup.md) for upload and retention windows.

**Decision.** The learner app always records usage statistics while an account is open, and builds a learner
profile on the phone that is never uploaded. Share usage statistics controls only whether days are uploaded.

- **Collection never stops.** With Share usage statistics off, days are still recorded in IndexedDB
  `fluent-usage` but marked local-only. A local-only day is never uploaded, even after sharing is switched back
  on, so nothing recorded while sharing was off ever leaves the phone. Switching sharing off also marks every
  day not yet confirmed by the server as local-only.
- **Kept longer on the phone.** Every day stays on the phone for 90 days (it was 7 days after upload), so the
  profile can read it. A day still unsent after 45 days is no longer uploaded; it is counted in
  `usage.droppedDays` as before.
- **New uploaded statistics**, still with no card or text in them: time to recall (card on screen to Show
  meaning, histogram `thinkMs`), session length (`sessionMs`), real recall on due learned cards
  (`recall.reviewed`, `recall.forgotten`, to compare with the retention target), when sessions start
  (`daypart.morning|afternoon|evening|night` in local time, never the exact hour), and with the day's context
  the plan size, cards overdue and cards learned (`planSize`, `overdue`, `learned`).
- **Learner profile** (`apps/learner/src/lib/progress/profile.ts`), built once per launch when the phone is idle from the
  review log and the stored days of the last 30 days, kept in the learner's database (meta `profile`): study
  days, ratings per study day, real recall against the target, seconds per card, the hour the learner usually
  studies, the share of days the plan was finished, and a suggested number of new cards per day (5 more when the
  plan is finished on 80% of days and recall is within 2 points of the target, 5 fewer when it is finished on
  fewer than half the days or recall is more than 5 points below). Nothing is suggested before 7 study days.

**Not chosen.** A raw event stream to the server. It would move learning history off the phone
([0002](0002-learning-history-stays-on-the-device.md)) and use up D1's free daily writes as learners grow. Daily
summaries answer the product questions; per-learner adaptation needs no server.

**Next.** Show the profile to the learner (actual recall beside the target, the suggested daily limit) once a
mockup exists, and let reminders ([backlog](../backlog.md) item 8) default to the usual hour.

**Amends.** [0011](0011-usage-statistics.md): the switch no longer stops collection or deletes days; days stay on
the phone 90 days.

**Why.** The owner asked for metrics that improve the app for everyone and adapt it to each learner, stored on
the phone, synced only with a connection, and never stopped.
