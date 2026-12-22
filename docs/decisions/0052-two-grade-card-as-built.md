# 0052 The two-grade study card as built

**Status.** Accepted, amended by [0057](0057-studying-never-stops-to-wait.md) (Knew it finishes a new card). Builds
[0030](0030-two-grade-study-card.md). Its front-face rules are superseded by [0059](0059-card-turns-both-ways.md).
Amends commandment 44 of
[0040](0040-engineering-commandments.md) (there is no Review sheet: every swipe has a button on the card and a key),
[0003](0003-mockups-are-the-visual-authority.md) (new Day mockups 03, 05 and 06; mockup 04 is gone),
[0012](0012-gestures.md) (no gesture guide over the first card) and [0020](0020-swipe-result.md) (the label that
rises says Knew it or Missed it).

**Context.** 0030 chose two grades and a card that turns over, without screens or copy. ChatGPT's handoff of
13 December 2026 drew the screens, wrote the copy in four languages and planned the change as an opt-in pilot
beside the old layout. Fluent keeps one layout, so the handoff's screens replace the old ones.

**Decision.**

- **Front.** The expression, its player and Show meaning. A tap on the card, Show meaning, Space or Enter, or a
  swipe to either side turns the card over like a coin ([0021](0021-card-turns-over.md)). The front never rates.
- **Back.** The meaning, the example and Translate, then two buttons placed as the learner's swipes are: Missed it
  (left by default, FSRS Again) and Knew it (right by default, FSRS Good). A swipe does the same, and the card
  slides away to that side. Hide card is a button under them, and on the front too. Keys: 1 Missed it, 2 Knew it,
  H hides, Z undoes, whichever side carries the rating.
- **Hints instead of a tutorial.** For a learner's first three ratings, the front says "Tap or swipe sideways to
  check." and the back asks "Did you remember it?". Show tips in the study menu brings them back for three more.
  Settings › Swipe guide explains both faces and swaps the two sides.
- **Learners who used the four swipes** see a short note once, on their next card. If their left swipe was
  Effortless, it says that left now means Missed it. Their saved four-way layout gives way to the default.
- **Names that fit.** Missed it and Knew it share one size that keeps both on one line, from 20 px down to 16 px
  ("No lo recordé" is the longest), with the fit-to-width action of the typography work (`lib/fit-text.ts`,
  [0048](0048-text-fits-instead-of-being-cut.md)). On the narrowest phones the arrows give way before a name wraps.
- **A swipe that starts on text** still moves the card. The scrolling part of the card leaves sideways drags to
  the card (`touch-action: pan-y`), and the card ignores the lost pointer capture that a child reports when the
  card takes over the touch.
- **Gone:** the Review sheet, the gesture guide, Effortless, Recalled, Really hard, and the up and down swipes.
- **Usage statistics.** `rate.knew` and `rate.missed` replace the three rating counters, `reveal.tap`,
  `reveal.swipe`, `reveal.button` and `reveal.key` say how cards are turned, and `tips.replayed` and
  `note.twoRatings` count the hints and the note. The old counters stay readable for earlier days.

**Consequences.** A new card rated Knew it comes back once, after its 10-minute learning step, before it counts
as done for today, as Recalled did. Progress counts Knew it as recalled, and ratings saved before this change stay
valid. The Night mockup still shows the old controls: for layout the Day mockups win, and Night takes its colours
from the tokens.
