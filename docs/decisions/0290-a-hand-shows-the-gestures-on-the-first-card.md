# 0290 A hand shows the gestures on the first card

Accepted on 18 December 2026. Replaces the guided first card of 0079 (its three
tips) and the tip wording of 0176.

Jean asked for something very simple and quick, and refined, to teach the card:
a light hand that shows the gestures the first time, in place of the tips. Of
three concepts drawn from the real study screen (a one-time tour, a hand that
appears when the learner hesitates, and the same with one line of text), Jean
chose the one-time tour. Jean then chose the hand drawn as an outline in the
app's accent blue, on the icons' 24-point grid and line, over the first drawing
(too heavy, off the app's look).

- On a phone's first card, about half a second after it settles, a hand taps
  the card so it turns, pulls it toward each swipe so the card's own label names
  what that swipe does, and taps it back to its front. It takes about ten
  seconds.
- The swipes come from the learner's swipe layout (0130), in a fixed order of
  actions: Knew it, Missed it, Mastered, Hide card. While the text scrolls, up
  and down are the text's (0059), so only the sideways swipes are shown (0176).
- It acts on nothing. The turn is only visual: nothing is revealed to the
  session, rated, hidden or counted as study. The card ends on its front.
- A touch anywhere, any key or Skip stops it at once. Skip stands where ⋯ is
  while it plays. The card and its label go back to rest quickly, as a short
  drag let go does.
- It plays once per phone. The phone keeps that it played with the other
  per-phone prompts (`fluent.prompts`, `gestureDemoShown`), not in the synced
  settings. It never plays for a phone that has studied before, so learners who
  already use the card are not shown it after the update.
- Show the gestures, in the study menu and in the Swipe guide, plays it again.
  It replaces Show tips.
- With Reduce Motion nothing travels: the touch shows where it is and each name
  fades in and out.
- It moves only `transform` and `opacity`, with the motion tokens, and the hand,
  the card and the label of one step share one timeline. The hand is hidden from
  assistive technology; a screen reader hears the card and its buttons as always.
- Its component loads only when it plays, so the launch scripts do not grow. It
  imports the study card's motion from the shared script, not from the main
  one, so a new release does not download it again. All learner scripts grow
  by about half a kilobyte (budget 205.5 to 206 KB) and the admin's by its
  three counter notes (75.5 to 75.75 KB).
- The component is one more file kept for offline use, so a new phone's first
  setup reads one more object from R2, once (0203, limit 60 to 61).
- Usage counts `gestures.demoWatched`, `gestures.demoStopped` and
  `gestures.demoReplayed`. The `tips.*` counters stay readable for old days.

The tips' code (CoachTip, the front fitting of R94 and R103, `tipsLeft`) is
gone. The regression tests R91, R94, R103 and R145 keep what they protect
without a tip: the front and the meaning still fit on small phones. Renders 30
and 31 show the demonstration on the front and in the middle of a swipe.
