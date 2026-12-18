# 0015 Server time is UTC

**Current scope.** Study dates still follow the phone. The device-only premise was superseded by [0114](0114-progress-is-kept-in-the-learners-account.md).
The account copy preserves study events. Usage days and server schedules stay in UTC.

**Decision.** Everything the server stores, counts or schedules is in UTC. Only the learner app turns time into
the learner's own time zone. Amends [0011](0011-usage-statistics.md): usage days are UTC days.

**On the server.**

- Timestamps are epoch milliseconds (`created_at`, `expires_at`, `last_seen_at` and the rest), which carry no
  time zone.
- A day is a UTC calendar day written `YYYY-MM-DD`, from `utcDay` in `packages/shared/src/time.ts`. This
  applies to usage days (`usage_days`), sign-in activity (`security_days`), the daily cap on codes to new
  addresses and the once-a-day owner alert.
- Scheduled jobs run on UTC times. Cloudflare's scheduled triggers are UTC anyway.
- Dates from outside, such as Ko-fi's payment time, are converted to epoch milliseconds when they arrive.

**In the admin console.** Times show in UTC with "UTC" after them, in 24-hour form. The day tables are UTC days,
so a sign-up at 22:00 in São Paulo appears on the next day in both the People list and the daily counts.

**On the phone.** The learner's study day stays local: what is due today and the Progress charts follow the
learner's midnight, because that is the day they live. That history never reaches the server
([0002](0002-learning-history-stays-on-the-device.md)). Usage statistics are the exception: the phone files them
under UTC days, because the server keeps them. Dates the learner sees, including the backup file name, are local.

**Why.** One clock on the server means counts from different time zones add up without conversion, limits reset
for everyone at the same moment, and a log line, a database row and the admin console always agree on the time.
The server also never needs to know a learner's time zone.

**Consequence for planned work.** A reminder the learner sets for a local time is sent to the server as a UTC slot
(weekday and hour) worked out by the phone. The phone sends a new slot when its UTC offset changes, for example
when summer time starts or the learner travels, so the reminder keeps its local time and the server never stores
a time zone.
