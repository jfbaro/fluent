# 0110 New cards go on while the next days have room

**Current scope.** The room check for a manual round is superseded by [0148](0148-extra-rounds.md). Learn 10
more works even at a zero goal. The seven-day guard still applies to automatic rounds.

**Status.** Accepted. Recorded on 14 December 2026. Amends [0057](0057-studying-never-stops-to-wait.md) (Learn 10
more becomes Keep going) and [0070](0070-a-round-then-the-missed-cards.md) (what the ring at the top shows).

**Context.** The owner asked for study that does not stop when the day's new cards run out, with reminders only on
request, and asked that it follow good practice from the Anki world. Anki's manual
([deck options](https://docs.ankiweb.net/deck-options.html)) keeps a set number of new cards a day (20 by default),
because each new card brings reviews on the days after: learning 20 a day leads to about 200 reviews a day. It shows
due reviews before new cards, and advises stopping new cards while reviews are behind. Endless new cards with no
check is not Anki practice: a learner who learned 150 cards on a Sunday would face a pile of reviews all week and
give up.

**Decision.**

- **The day still has a plan.** New cards per day stays (Your way: 5, 10 or 20; Settings: 0 to 30). Today's plan is
  the reviews due today, then that many new cards. The ring at the top fills as its cards are answered, whatever the
  rating ([0070](0070-a-round-then-the-missed-cards.md)), and turns into a check once the plan is done
  ([0111](0111-a-counter-for-each-gesture.md)). New cards per day at 0 means reviews only.
- **Keep going.** When the plan is done, All done offers Keep going in place of Learn 10 more. One tap brings a round
  of 10 new cards. From then on, until the end of the day, each time the plan runs out the next round comes by
  itself, without stopping at All done. The check stays, and the count goes on.
- **Room for the reviews.** A round comes only when no card due today is left unanswered (reviews are caught up
  first) and each of the next 7 days can take all 10 cards under the daily cap of 100 reviews, even if all 10 fell
  due on the same day. Otherwise All done shows no Keep going and says: "No more new cards today: the next few days
  already have plenty of reviews." Seven days because a new card comes back on the days after, not only tomorrow.
  100 because it is the cap the plan already uses, so no day of the next week gets more reviews than it can show.
  The check is `roomForMore` in `apps/learner/src/lib/study/scheduler.ts`.
- Reviews have no new limit: the cap of 100 a day stays as it was.

**Why not endless new cards.** It would go against what Anki recommends and pile reviews on the next days. The room
check keeps the learner's average near what Anki's 10 to 1 rule allows, on its own, without a number to choose.

**Usage statistics.** `study.more` counts Keep going taps, `study.round` the rounds that came on their own and
`study.noRoom` the days when the room check stopped new cards.

**Consequences.** A learner who wants more can study for as long as they like on most days, in rounds. One tap at
the end of the plan keeps the moment of "done for today", as Anki's "Congratulations" does, without a wall. Not
checked on a real phone yet.
