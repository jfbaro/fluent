# 0066 The admin shows who comes back, who stopped, and the statistics of 0064 and 0065

**Current scope.** Unbounded named history is superseded by [0236](0236-daily-cleanup.md). See
[0237](0237-admin-analytics.md) for exact totals and paged names, and [0230](0230-usage-labels.md) for
generation labels.

**Status.** Accepted, 13 December 2026. Amends [0011](0011-usage-statistics.md).

**Context.** The owner asked what Fluent should measure to learn how it is used and what to improve. The first
question for a new app is whether people come back, and the admin could not answer it: Usage showed activity in a
period, not what happened to the learners who signed up. Decisions [0064](0064-more-usage-statistics-and-listen-counts.md)
and [0065](0065-progress-shows-the-learner-their-own-use.md) also added counters that no admin screen showed, and the
redesigned admin ([0062](0062-the-admin-looks-like-fluent.md)) only shows the counters a screen places.

**Decision.** Admin › Usage gains, with no new data collected and no change to the database:

- **Coming back.** Learners by the UTC week they signed up (Monday to Sunday), all time, newest first, up to 26 weeks:
  how many signed up, how many share usage statistics, and of those who share, the share who studied again on a
  later day, a week or more after signing up, and a month or more after. A learner counts toward a column only once
  they signed up that long ago; with nobody old enough the column shows a dash. A study day is a day the phone
  reported a session. Administrators and invitations never accepted are left out.
- **Who stopped.** Learners neither seen by the server nor reported studying for 7 days or more, the most recent
  first, up to 50: when they signed up, their last active day and how many days they studied. Blocked learners are
  left out. A learner who does not share statistics is still listed, from the server's last sight of them.
- **How far the day's plan got**, from the plan numbers of 0064: each phone's days with a plan, as finished, three
  quarters or more, half or more, less than half, or none done.
- **Listen** (opened, while locked, lists started, resumed, played to the end, time playing), **choices changed**
  (by Settings' names, the most changed first), **tap to next frame** per platform beside the other speeds, and the
  **new-cards suggestion** (shown, taken, put off).

The report is worked out on each visit from `users` and `usage_days` (`worker/src/usage/usage-counts.ts` since 0237). The database reads
the session count out of each stored day, so the Worker only sorts dates; that costs little next to parsing the
period's days, which stays the page's limit ([scale](../operations/scale.md)).

**Not chosen.** A table of retention snapshots kept by a scheduled job: nothing to keep in step, and the numbers are
cheap to work out at this size. Day 1 and day 7 counted on exactly that day: with few learners, "a day or more after"
says more than one exact day, and it never goes down as days pass. Asking stopped learners why from the admin: email
codes do not send (no domain), so the admin lists addresses for the owner to write to.

**Consequences.** Coming back counts only learners who share statistics, so it may read better or worse than all
learners; the table shows how many share. "Who stopped" lists email addresses the admin already sees under Learners
and People.
