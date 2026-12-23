# 0370 End a round with a summary; missed cards come back when the learner asks

Accepted on 20 December 2026; its first study plan ended on 23 December by [0538](0538-study-starts-right-after-sign-in.md). Amends [0070](0070-a-round-then-the-missed-cards.md) (missed cards no longer
come back on their own), [0057](0057-studying-never-stops-to-wait.md) (what All done shows) and the first study plan
in [0079](0079-a-welcome-your-way-and-a-guided-first-card.md), [0093](0093-translate-follows-the-browsers-language.md)
and [0332](0332-first-study-plan.md) (no meaning language question). Keeps 0110, 0111, 0118 and 0148.

**Context.** The first outside tester, on Android, finished his 5 cards and saw the first ones again, "forever".
We could not make it loop on his release or on main, in Chrome or in his Firefox 162. What he saw is 0070 working:
each card he missed came back after the round, up to 3 times, with nothing on screen saying why. He asked for a
screen at the end that says what he did, links to Progress and offers to study again. He also asked for meanings in
English with a link to his language. That is Translate on the card's back (0093, 0118), but the first study plan still
asked him to pick English or Portuguese.

**Decision.**

- When every card of the plan has had its turn, Study stops and shows a summary: today's answers, each with its
  swipe's arrow and count (the rows of Today's plan, Hide only when used), Learn 10 more and See your progress.
- With missed cards that may still come back today, the title is "Round complete" and the first button is "Review
  the one you missed" or "Review the N you missed". A tap brings each of them once, the oldest miss first, so the
  card missed last comes last. Those missed again wait on the summary for the next tap, up to 3 times a day as
  before. Without them the title stays "All done for today" with the next review time.
- A missed card no longer comes back on its own, on a later visit either. The 4-card gap of 0070 is now the round
  itself; the learner chose the review, so a single missed card can come straight back.
- Rounds after Keep going still come on their own while no missed card waits (0110).
- The first study plan asks only for new cards a day. Meanings stay in English; on a phone with its own language one
  line says Translate shows it (in English: where to turn on Translation assistance). Settings keeps the choice.
- Counter `study.reviewMissed` counts the taps.

**Consequences.** The learner always sees the end of a round and decides what comes next. Tests that expected missed
cards to come back on their own now tap Review (R55, R68, R35). The meaning choice that R357 guarded is gone, so R357 now checks that the
first study plan's own notes keep Start studying still. R380 covers the summary.

The summary and the review on request add 0.5 KB to the launch scripts and 0.34 KB to all learner scripts, which
were already at their limits after the UX round. The budgets rise from 137 to 137.5 KB and from 206.5 to 207 KB rather
than hold back a screen Jean asked for; a later pass can win the bytes back.

At triple text in French the answer names ("Retrouvé") and See your progress get smaller before they wrap, like
every other label (0048), so the summary still fits the phone as R336 asks.
