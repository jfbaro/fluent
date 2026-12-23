# 0546 After the last card, the summary comes alone

Accepted on 23 December 2026, after the last card of a round was filmed on Safari. Amends
[0111](0111-a-counter-for-each-gesture.md) and [0470](0470-the-card-moves-itself-and-comes-up-from-the-stack.md).

Two things happened at the end of a round that never happen between two cards:

- A blank card lay where the next card would come up, while the last card left. Nothing came after it: the summary
  rose out of it a moment later.
- The label of the last swipe ("Knew it") popped up where the next card's front keeps its empty band, which on the
  summary is the middle of the Learn 10 more button, and flew to the header's count. The count read 9 of 10 under a summary
  that said 10 of 10, for nearly a second.

**Decision.**

- When the last card of a round has been answered, the blank card beneath goes at once. The summary comes up from the
  place where that card lay, as it did.
- The last swipe's label does not appear over the summary, with or without Reduce Motion. The header's count goes up as
  the summary arrives, with its usual small bump, and the toast says what the swipe did, as it does when no label
  flies.
- Between two cards, nothing changes: the card beneath, the label and the flight into the count stay as 0111 and 0470 have
  them.

**Why.** The label and the card beneath both stand for what comes next. After the last card, what comes next is the
summary, which says the count itself. Showing less keeps the screen calm, and nothing covers a button during the moment
a learner is most likely to tap one.

**Cost.** The last swipe of a round has no label flying into the count. The summary's own answer rows and the toast say
the same, and the count's bump marks the arrival.

**Check.** Two journeys in `tests/browser/gestures.spec.ts`: R519 (no label over the summary, the header's count agrees
with it) and R520 (no blank card lies beneath while the last card leaves).
