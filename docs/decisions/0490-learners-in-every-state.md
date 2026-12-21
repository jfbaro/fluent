# 0490 Test Fluent as the people who use it, from the first visit to a month away

Accepted on 21 December 2026, at the owner's request. Adds to [0061](0061-quick-pull-requests-full-tests-before-a-release.md),
[0198](0198-light-and-full.md) and [0380](0380-property-tests.md). Changes no behaviour of the app.

Jean asked whether the journeys cover someone new and someone with things under way. They did not cover either well.
Each journey starts from a new account, and the test fixtures answer the first-use screens for it: Your way is skipped
and the hand counts as seen. So no journey followed a newcomer who had answered nothing, and learners with a history
appeared only in the few tests about that history.

**Decision.**

- **Someone who has never seen Fluent.** The `newcomer` fixture is a phone on which nothing was answered. One journey
  follows it from the welcome through sign-in, Your way and the hand to the end of a first round, then opens Fluent
  again. It carries `@smoke`, so every pull request and Light run it in Chrome and Safari.
- **Learners in each state.** `tests/support/learners.ts` names them: just signed in, in the middle of a round, finished
  today, with their own expressions and notes, with a month of history, back after a month away, with every card met or
  hidden, and with answers given offline. `tests/browser/learners.spec.ts` opens every main screen for each, online and
  with no network, answers a card, undoes it and checks that the saved study is as it was. A new kind of learner is one
  entry there. Phones on old releases stay with the update rehearsal ([0108](0108-every-release-is-rehearsed-on-old-phones.md)).
- **Days nobody planned.** `tests/browser/random-days.spec.ts` draws what a learner does with fast-check, and the real app
  does it: answers by key and by swipe, Undo, hides, other tabs, Fluent closed and opened again, no network, another app
  in front. After each step the phone must hold exactly what the learner did. At the end a new phone must get the same
  from the account. Full runs three days from a fixed seed in each browser. `FLUENT_WALK_MINUTES=120` plays new days for
  two hours on a Mac, and a failure prints the seed and path that replay it.

**Cost.** About three minutes more for each browser in Full, spread over its four parts, and about 20 seconds in the
smoke journeys. The long run stays on the Mac. Emulated browsers cannot show how a real phone feels.
