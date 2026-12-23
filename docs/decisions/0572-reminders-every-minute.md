# 0572 Reminders leave in their minute, all of them, and at most once

Accepted on 23 December 2026, for the same goal as [0570](0570-usage-in-the-learners-store.md). Amends
[0024](0024-home-screen-and-reminders.md) in when reminders are sent.

**Context.** Reminders went out with the ten-minute upkeep, 40 at a time: 240 an hour. With more than that due, the rest
waited, and past about 5,700 learners with a reminder some never got theirs that day. A reminder asked for at 19:00
could also come at 19:09. And the next date was written after sending, so a run cut short could remind the same people
again.

**Decision.**

- **Every minute**, in the run that also drains the mail queue, Fluent sends every reminder that is due, in batches of
  40, until none is left, 50 seconds have passed, or Cloudflare allows no more requests in this run. The minute after
  goes on from there.
- **The next date is written before sending.** One transaction reads who is due and moves them a day on. A run cut
  short, or two runs at once, can then skip someone's reminder for a day but never send it twice. A reminder nobody got
  is a small loss; two are a nuisance that makes people turn them off.
- **A push service gets one signature a run**, not one a phone. Signing was most of the processor time.
- A phone whose request was never tried because the run was out of requests goes back to its time and is taken by the
  next minute.

**The pace.** The free plan allows 50 outside requests a run, so about 40 to 50 reminders a minute, 2,400 to 3,000 an
hour. The paid plan allows 10,000 a run; the 50 seconds are then what limits a minute. Everyone's reminder is due at
their own usual time of study, so there is no one minute when all of them are.

**Checked** in `tools/quality/reminders.test.mjs`: hundreds due at once, two runs together, a run cut short, a phone
that is gone, and mail that fails without holding the reminders back.
