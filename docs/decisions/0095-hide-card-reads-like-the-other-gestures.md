# 0095 Hide card reads like the other gestures

**Status.** Accepted. Recorded on 14 December 2026. Amends [0003](0003-mockups-are-the-visual-authority.md) (mockup 05
draws Hide card grey with an eye) and [0070](0070-a-round-then-the-missed-cards.md) (how the swipe down is shown).

**Context.** Since 0070 a swipe down hides the card, as the Hide card button does. The card still drew Hide card as
mockup 05 had it before down was a swipe: grey, lighter, with a crossed-out eye, while Missed it, Knew it and Know it
by heart are blue and show the arrow of their swipe. The label that names a drag down and the "Card hidden" that rises
after it used the eye too. Know it by heart and Hide card sat side by side when both fitted and one above the other when
not, so Spanish had them on one line and the other languages on two, each centred on its own. On 14 December 2026 the
owner found Hide card out of step with the other gestures.

**Decision.**

- Hide card is named the way every gesture is: the arrow of its swipe (down) before its name, on its button, on the
  label of a drag down and on "Card hidden". One snippet in `Study.svelte` draws all of them, from `exitLabel()` and
  `SWIPE_ICONS` in `lib/study/gestures.ts`.
- Know it by heart and Hide card share one type: the subhead size, weight 600, the accent colour.
- They stand one above the other in every language, up above down as the swipes go, in one column centred under the
  ratings, so both arrows line up and both names start at the same place. A name too long for the line wraps between
  words.
- The crossed-out eye stays where a card is hidden rather than swiped: the Library's hidden cards and an expression's
  page.

**Consequences.** The four gestures look alike on both faces, in all four languages, and the card teaches the swipe
down as it teaches the others. Hide card is as easy to see as Know it by heart; it still asks first (unless the learner
chose not to be asked) and Undo brings the card back. In Spanish the two links now take two lines, as they already did
in English, Portuguese and French. The renders, the two install screenshots and the link preview show the new card;
the link preview script now puts the first card's tips away first, as a new account opens on them since 0079.
Regression test R99.
