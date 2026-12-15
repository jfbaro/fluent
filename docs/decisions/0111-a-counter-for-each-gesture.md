# 0111 A counter for each gesture, and the result flies into it

**Status.** Accepted, amended by [0134](0134-study-keeps-the-answer-in-sight-and-says-what-it-counts.md) (a tap on the
counter opens Today's plan). Recorded on 14 December 2026. Amends [0020](0020-swipe-result.md) (where the result goes),
[0070](0070-a-round-then-the-missed-cards.md) (the count at the top) and
[0003](0003-mockups-are-the-visual-authority.md): mockups 03, 05, 06, 30, 31 and 32 still show "6 / 20"; for the
top of Study the renders win.

**Context.** The top of Study showed the plan as "6 / 20" beside its ring, and a small number of missed cards coming
back. The owner asked for one count for each of the four gestures, and for the result of a swipe to fly into its
count, like a game, provided it suits professionals and can be turned off. The owner saw it in a recording before
it was built into a pull request.

**Decision.**

- **The counter.** At the top of Study: the plan's ring ([0110](0110-new-cards-go-on-while-the-next-days-have-room.md)),
  a check once the plan is done, then four counts of today's answers: the left swipe's rating, Know it by heart (up),
  the right swipe's rating, and Hide card (down). Each shows the arrow of its swipe in the learner's layout, in the
  tone of its result (`--act-missed`, `--act-knew`, `--act-hide`). Every answer counts, a missed card answered three
  times counts three times; each hide counts. Undo takes one back. The counts come from today's saved ratings and
  hides, so they survive a reload.
- **The fly.** The label of what a swipe did ([0020](0020-swipe-result.md)) pops in where it always did, holds a
  moment, then flies into its count, shrinking and speeding up, in 820 ms (`--dur-fly`). The count goes up only when
  it lands, with a short bump (`--dur-bump`, 260 ms). Only transform and opacity move. No sound, no points, no
  confetti: it confirms where the answer went, which helps after a quick swipe.
- **Turning it off.** The existing switch, Settings › Study › "Show what each swipe did", turns the label off, and
  then the count just goes up. With Reduce Motion the label fades where it is, as before, and the count goes up at
  once.
- **For screen readers.** The ring says "6 of 20 cards done today", with "Today's plan is done" first once it is,
  and how many come back today. Each count says its name and number ("Missed it: 4", "Hidden: 1"). The visible
  "coming back" number is gone: the left count and the ring's label carry it.

**Sizes.** The counter fits at 320 points wide. Counts of three digits on that width, or with large text, set the
numbers and the space between them up to 40% smaller rather than cut them
([0048](0048-text-fits-instead-of-being-cut.md)); the arrows keep their size. Checked also on the iPhone Duo's two
screens (about 466 x 678 points closed, 626 x 890 open) and in Chrome at an Android phone's size; the fly measures
where the count is when it starts, so any screen works.

**Size.** With Keep going's rounds and the new reminder choices ([0110](0110-new-cards-go-on-while-the-next-days-have-room.md),
[0112](0112-reminders-only-when-asked.md)), the counter and its flight add about 1.5 KB gzipped to the learner scripts;
`tools/quality/budgets.json` moves them from 164 to 166 KB. The launch scripts stay under their 120 KB.
