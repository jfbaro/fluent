# 0112 Reminders only when asked: after a day without studying, or weekly

**Status.** Accepted, amended by [0139](0139-dates-colours-states-and-motion-that-hold-up.md) (what Reminders says when they cannot be on). Recorded on 14 December 2026. Amends [0024](0024-home-screen-and-reminders.md) (reminders).

**Context.** The owner asked that reminders come only when a learner asks for them. All done offered a weekly reminder
once per phone, and Settings › Reminders had Every day, Every week and Every month. A daily reminder that comes even
on days the learner already studied is noise.

**Decision.**

- Reminders are off until the learner turns them on in Settings › Reminders. All done never offers them.
- Settings › Reminders offers **Off**, **After a day without studying** and **Every week**, with a line that says
  how the first works.
- **After a day without studying.** Each study, at most once an hour, moves the next reminder to a day from now, so
  a learner who studies every day never gets one. If the learner stops, a reminder comes each day, as Every day
  did. The phone sends this only after a rating, never before the first card, and a phone offline tries again at its
  next study. The server keeps the same row as before (frequency `daily` and the next time), never a rating
  ([0002](0002-learning-history-stays-on-the-device.md)).
- **Every week** stays as it was.
- Every month is no longer offered. A phone that had it moves to Every week at its next launch online, and says
  Every week in Settings meanwhile. The server still accepts monthly from phones on older releases.
- Phones that had Every day keep it, now as After a day without studying.

**Usage statistics.** `reminders.monthlyMoved` counts the phones moved from monthly; `reminders.asked` and
`reminders.notNow` are no longer counted.
