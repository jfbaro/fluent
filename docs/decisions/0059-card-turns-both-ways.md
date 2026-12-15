# 0059 The card turns both ways and rates from either face

**Status.** Accepted, amended by [0070](0070-a-round-then-the-missed-cards.md) (down hides the card; Missed it on a front not turned yet shows the meaning first, until [0096](0096-missed-it-rates-from-the-front.md) superseded it) and [0072](0072-swipes-slide-away.md) (swipes slide the card away; only a turn between the faces is a coin); its Coin animations switch taken away by [0100](0100-the-face-flies-up.md), and the coin turn kept by [0125](0125-the-card-turns-like-a-coin-again.md) (no switch). Supersedes the front-face rules of [0030](0030-two-grade-study-card.md) and
[0052](0052-two-grade-card-as-built.md) (the front never rated, no vertical gestures). Keeps
[0021](0021-card-turns-over.md) (the card turns over like a coin) and two grades on the sides. Takes in Codex's
proposal 0056 from pull request 38 (one coin turn for every motion, and the Coin animations switch), which never got
a number on `main`. Amends [0003](0003-mockups-are-the-visual-authority.md) (study mockups 03, 05 and 06) and
commandment 32 of [0040](0040-engineering-commandments.md) (it now points here).

**Context.** On 13 December 2026 the owner tried the two-grade card on an iPhone and asked for a simpler model: a
tap turns the card and another tap turns it back; the back does not repeat the expression, so the meaning and the
example get the room; the same swipe does the same thing on both faces; and up should do something. Asked what up
should do, the owner chose "Know it by heart". The owner also asked for the expression and the meaning to be able
to play on their own, off by default.

**Decision.**

- **Tap turns the card**, front to back and back to front. Space or Enter does the same, and so does a Show
  meaning / Show expression button that only the keyboard and screen readers see.
- **The back** shows the meaning, the example and Translate. The expression stays on the front; a screen reader
  still hears it first on the back.
- **Both faces end with the same buttons**: Missed it and Knew it as the swipe layout places them, then Know it by
  heart and Hide card.
- **Swipes rate from either face.** Left Missed it (FSRS Again, key 1), right Knew it (FSRS Good, key 2), as the
  swipe layout says. **Up is Know it by heart** (FSRS Easy, key 3): the card comes back much later. Up is fixed:
  the swipe layout only swaps the sides. Down does nothing. While a face's text needs to scroll, up and down
  belong to the text and the Know it by heart button rates.
- **Motion.** The card turns like a coin around its middle under the finger: around the upright axis sideways,
  tipping back for up. It moves back as it turns, by as much as its near edge comes forward, so it never grows past
  its place. On release it carries on to edge-on while the rating is saved, then the next card turns in from the
  other edge; a failed save brings the same card back. Undo plays the motion backwards and returns the card to the
  face it was rated from. A tap turns a still copy of the face away while the other face turns in. Hide has no
  side and fades. Only transform and opacity move.
- **Coin animations** (Settings › Study) starts on. Off, every motion is a short slide and fade. Reduce Motion
  always wins and fades.
- **Play automatically** (Settings › Pronunciation): two switches, both off at first. The expression plays once
  when a card arrives; the meaning plays once when the back first shows. Turning the card back and forth, Undo or
  a visit to another screen never plays them again, and the play buttons stay. iPhones play sound that no tap
  started only after a tap has played some, so the first tap of a visit plays a moment of silence to allow it; the
  first card of a visit can stay quiet until then.
- **Usage statistics.** `rate.known`, `rate.front` (a rating given without turning the card), `turn.front`,
  `swipe.up`, `coin.turnedOn` and `coin.turnedOff`, `audio.auto` and `audio.autoRefused`, and the four
  `autoPlay.*` switch counts.

**Consequences.** A learner who already knows a card can rate it without turning it, and an easy card can leave
the plan for a long time in one gesture. Ratings saved before this change stay valid. The study mockups no longer
match the card: renders 03 to 06 show it, and the mockups still give its type, colours and spacing. The link
preview image now shows the front, as the back has no expression to show. Regression R9 keeps its point (a swipe
on the front never does nothing) but now expects a rating.
