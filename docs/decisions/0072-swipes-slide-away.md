# 0072 Swipes slide the card away; only a turn between the faces is a coin

**Status.** Accepted. Amends [0059](0059-card-turns-both-ways.md) (its Motion and Coin animations rules) and keeps
[0021](0021-card-turns-over.md) (the card turns over like a coin). Builds on
[0070](0070-a-round-then-the-missed-cards.md) (down hides the card).
[0096](0096-missed-it-rates-from-the-front.md) supersedes its front turn: a swipe never turns the card.
[0100](0100-the-face-flies-up.md) replaced the coin of a turn with words that fly up and took the Coin animations
switch away; [0125](0125-the-card-turns-like-a-coin-again.md) brings the coin back for a turn (the switch stays gone).

**Context.** On 13 December 2026 the owner tried generation 6 on an iPhone. Every swipe turned the card like a coin,
the same motion as a tap, so rating a card looked like turning it over. The owner asked for the sides, up and down to
be a natural motion that slides the card away, and for only the tap turn to be a coin.

**Decision.**

- **A rating or a hide slides the card away**, the way its swipe goes: left, right, up or down. Under the finger the
  card stays flat on the screen. Sideways it follows the finger one to one and tilts a little toward it, at most 7
  degrees, as a card held in the hand does. Up and down it stays level; dragged up, it slows as its top nears the top
  of the screen, so the label at its top (Know it by heart, Release to rate) never leaves it. Let go far or fast enough, it carries on off the screen
  at the speed the finger left it (between 140 and 320 ms), while the rating is saved. The next card then rises in
  from beneath: from 95% of its size and transparent to full size, in 220 ms. A failed save brings the same card
  back. A short, reversed or interrupted drag springs back to rest.
- **Buttons and keys** move the card the same way as their swipe: Missed it and Knew it to their sides, Know it by
  heart up, Hide card down. Hide no longer fades: it has a side now.
- **Undo** slides the card back in from where it left, over the card it replaces, which sinks back beneath.
- **A turn between the faces stays a coin**: a tap, Space or Enter, and Missed it on a front not turned yet (0070).
  For that last one the card turns from where the finger held it and comes back to the middle as it turns.
  (Superseded by [0096](0096-missed-it-rates-from-the-front.md): Missed it rates from the front, so no swipe turns
  the card.)
- **Coin animations** (Settings › Study) now only changes the turn between the faces: off, it is a short slide and
  fade. Swipes slide whatever the switch says. **Reduce Motion** fades every motion, as before.
- Only transform and opacity move; a drag writes one `transform` per frame (commandment on sustained performance).

**Consequences.** A rating and a turn no longer look alike, so the learner can tell at a glance that a card was
rated. Regression R70 swipes each way and checks that no frame turns like a coin, that the card leaves the screen
the way the finger went, that the next card rises in, and that Undo brings the card back from the same side.
Renders at rest do not change.
