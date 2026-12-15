# 0057 Studying never stops to wait, and the daily limit is a goal

**Status.** Accepted, amended by [0070](0070-a-round-then-the-missed-cards.md) (missed cards come back after the round, spaced and at most 3 times a day; the count counts every answer). Amends [0035](0035-fsrs-on-the-phone.md) (learning steps) and
[0052](0052-two-grade-card-as-built.md) (a new card rated Knew it no longer comes back after 10 minutes). Learn 10 more became Keep going, with rounds that then come on their own, in [0110](0110-new-cards-go-on-while-the-next-days-have-room.md).

**Context.** On 13 December 2026 the owner studied on an iPhone with a new account. Knew it on a new card started a
10-minute learning step and Missed it a 1-minute one, so no card counted as done until it had been seen twice. After
ten ratings the count still said 0 / 10. Once the ten new cards had been seen, every card was waiting on a step, and
the study card showed "Next card in 1 min" between cards, with Review now. Studying felt stuck. The owner also found
that a learner who reaches the daily limit (at most 30 new cards) cannot keep going, and that changing the limit
during the day made the count start again from 0.

**Decision.**

- **One learning step of 10 minutes.** Knew it on a new card finishes it for today, and FSRS first brings it back
  in about two days. Missed it brings the card back after 10 minutes. Relearning keeps its one step of 10 minutes.
  The Anki manual advises keeping same-day steps to a minimum with FSRS: repeating a card several times in one day
  adds little to long-term memory.
- **No waiting.** The order stays: learning steps that are due, then due reviews, then new cards. When only steps
  that are not due yet are left today, the one due soonest comes at once, as Anki does when its learn-ahead limit
  covers the step. So a missed card comes back after the new ones, or among them once its 10 minutes have passed. A
  step due after midnight waits for tomorrow's plan.
- **The count moves with every finished card.** Knew it on a new or due card adds one at once. A missed card adds
  one when it is later rated Knew it, so All done comes exactly when the count is full.
- **The wait screen is gone**, with its copy and Review now. A step rated before its time is saved as early, as
  Review now's ratings were, and counts as `rate.early`. Progress and the learner profile count only scheduled
  recalls of learned cards, so these ratings never reached them and still do not.
- **The daily limit is a goal, not a wall.** All done offers Learn 10 more, which adds the next 10 new cards to
  today's plan; the count goes on from where it was (10 / 10 becomes 10 / 20). It can be pressed again after each
  round, until the library has no new cards left. Each press counts as `study.more`.
- **A plan made again on the same day keeps what was finished.** Changing the daily limit rebuilds today's plan; it
  keeps the cards already finished and the rounds of Learn more, so the count never goes back.
- **Cards already in the second of the old two steps** finish with Knew it, because the scheduler treats a step
  past the last one as the end of learning. Nothing stored on a phone needs to change.

**Consequences.** Ten new cards take ten ratings plus one for each miss, with no pause between them. A card missed
last comes straight back, front first. A card the learner already knew is not shown again ten minutes later, which
saves time but gives up that extra look; a learner who misses it at its first review relearns it as before.
