# 0035 Scheduling with FSRS-6 on the phone

**Current scope.** Scheduling remains local. The device-only storage premise was superseded by [0114](0114-progress-is-kept-in-the-learners-account.md).
See [0233](0233-phone-checkpoints.md) for the history a new phone receives.

**Status.** Accepted. Recorded on 13 December 2026; the choice predates the decision records. Grades change with
[0030](0030-two-grade-study-card.md); learning steps change with [0057](0057-studying-never-stops-to-wait.md); the order of new cards and when a missed card
comes back change with [0070](0070-a-round-then-the-missed-cards.md); which new cards come, at the learner's level, changes with
[0082](0082-new-cards-at-the-learners-level.md).

**Context.** Spaced repetition is the core of Fluent. Learning history must stay on the phone
([0002](0002-learning-history-stays-on-the-device.md)), so the scheduler must run there too.

**Decision.** FSRS-6 through the `ts-fsrs` library, on the phone. Defaults: 90% desired retention, 365-day maximum
interval, learning steps of 1 and 10 minutes, relearning step of 10 minutes. Advanced settings offer 85, 90 or 95%
retention and 180, 365 or 36,500 days. The daily plan puts due cards first, then up to 10 new cards a day (0 to 30).

**Consequences.** Scheduling works offline and the server never sees a rating. Changing the algorithm or its
defaults needs a new decision.
