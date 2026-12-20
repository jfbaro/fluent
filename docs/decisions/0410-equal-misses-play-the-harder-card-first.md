# 0410 Missed expressions with the same record play the harder card first

**Status.** Proposed, 20 December 2026. Amends [0099](0099-listen-plays-missed-expressions-then-the-whole-catalog.md)
("hardest first").

**Context.** The owner found that Listen does not seem to start with the hardest expressions. The missed expressions
are ranked by their record: the share of recent study days with a miss, then the number of misses, then the latest
miss. Most missed cards are new, missed once, so their record is the same (1 of 1). Among them the latest miss came
first, whatever the card's difficulty: a difficult card missed this morning played before a very difficult card
missed yesterday.

**Decision.** Among missed expressions with the same record, the catalog's own difficulty decides before the latest
miss: very difficult, then difficult, medium, basic. A card with a worse record still plays first. Only Listen's
order changes; Progress and Study keep their own ranking. No text, no setting and no count changes.

**Consequences.**

- The start of a pass is the hardest cards the learner missed, as 0099 says. Estimated from the ranking rules and a
  simulated history, not measured on a phone.
- This does not bring back expressions that have no Portuguese or Spanish meaning recording yet: Listen still leaves
  those out (0086, 0099), and in the current catalog that is 405 of the 718 very difficult cards and 312 of the 1,321
  difficult ones.
