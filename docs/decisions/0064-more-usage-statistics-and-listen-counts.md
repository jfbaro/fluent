# 0064 More usage statistics: choices changed, how far the plan got, tap response, and Listen's own counts

**Status.** Accepted, 13 December 2026. Amends [0011](0011-usage-statistics.md) and
[0050](0050-listen-on-the-phone.md). Listen's counts are counted per pass since [0071](0071-listen-plays-one-long-playlist.md).

**Context.** The owner asked what else Fluent should record to learn how people use it and what to improve. Most of
what matters was already recorded ([0011](0011-usage-statistics.md), [0023](0023-learner-profile-on-the-phone.md)).
Four questions had no answer: which settings people actually change, how far into the day's plan they get when they
do not finish it, whether a tap answers quickly on an iPhone (long frames are only measured in Chrome), and whether
anyone uses Listen, which recorded nothing at all. The owner chose to record all four, Listen included.

**Decision.** Four additions to the daily summary, with no card, text or list in any of them:

- **Choices changed.** `setting.<preference>` counts each change of a learner's choice to a new value: appearance,
  languages, accent, speed, new cards per day, Ask before hiding, retention, maximum interval, downloads, Share usage
  statistics and Listen's three choices. Choosing the value already chosen is not counted. A preference is counted
  once it is listed in `COUNTED_CHOICES` (`packages/shared/src/usage.ts`) with a note in `usage-notes.ts`; choices with their own counters (swipe
  layout, the rising label) keep them, and Fluent's own records (hints left, notes already shown) are not choices.
- **How far the plan got.** The day's context gains `planDone` and `planTotal`: the progress ring's two numbers,
  the last time they changed that day. With `study.done`, they show how far learners get on days they stop early.
- **Tap response.** Histogram `tapMs`: each tap, click or key to the next frame painted, at its slowest part, from
  the browser's Event Timing. Chrome, Android and Safari 26.2 or later report it, so iPhones are measured too.
- **Listen's own counts.** `listen.opened`, `listen.locked` (opened before it unlocks), `listen.started` (including
  Play again), `listen.resumed` (from a saved place), `listen.finished` (played to the end) and `listen.playMs`
  (time playing, pauses left out), plus changes to Listen's three choices. Everything else stays paused while Listen
  is open, as 0050 decided: no other counter, timing or error, and its time stays out of session length.

A day may now hold up to 256 distinct counters (it was 160), so a busy day is never refused by the server.

**Not chosen.** Per-session stop points (how much of the plan was done when each session ended): the day's numbers
answer the same question with less code. Which screen a session ended on, and a raw event stream (0023 explains why
not). Listen's list size, positions or expressions: they would describe the learner's misses.

**Amends.** [0050](0050-listen-on-the-phone.md): Listen now keeps the counters above; it still sends no list, order,
position or count of expressions. [0011](0011-usage-statistics.md): the summary gains the fields above.

**Consequences.** The admin shows these once it has rows for them: the redesigned Admin › Usage (decision 0062)
lists only the counters a screen places, so its next change adds them with the retention view. The upload switch, local-only days and the 90-day local keep work as before.
