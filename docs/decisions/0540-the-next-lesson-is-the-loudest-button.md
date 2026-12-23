# 0540 The next lesson is the loudest button on All done

Accepted on 23 December 2026, after a first-time review of the app. Amends
[0075](0075-first-open-like-a-finished-app.md) and [0370](0370-round-summary.md).

At the end of a first round in a browser tab, the only filled blue button on All done was the Home Screen offer ("Show
me"), cut off at the foot of the screen. Learn 10 more, the next lesson, was the gray one above it. The loudest thing was
not the one that matters.

**Decision.**

- An offer on All done (Home Screen, reminder, backup, share, sign in again) has a quiet button, the tinted kind
  (`btn-secondary`), with Not now beneath it. The offer is still one at a time and still comes after the card, never over
  it.
- Learn 10 more is the filled button when it is the next step. When missed cards wait, Review missed is the filled
  button and Learn 10 more stays quiet, as 0370 has it.
- A disabled tinted button dims as a filled one does (the backup offer's Save while it works).

**Why.** Apple's guidance for buttons is one or two prominent buttons in a view, and the main action is the prominent
one. For this audience the next lesson is the main action of the screen. An offer is a favour to the learner, not the
point of the screen.

**Cost.** A learner who wants Add to Home Screen sees a gray button, not a blue one, so fewer may tap it on a first round.
The welcome, the Settings Add to Home Screen row and the Reminders screen still carry it, and the install counters
(`install.*`, decision 0119) will show if the rate falls.
