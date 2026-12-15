# 0021 Show meaning turns the card over

**Status.** Accepted, extended by [0059](0059-card-turns-both-ways.md) (a tap turns it back). Its motion was replaced
by [0100](0100-the-face-flies-up.md) (words that fly up) and restored by
[0127](0127-the-card-turns-like-a-coin-again.md) (the coin turn, with no Coin animations switch).

**Decision.** Show meaning (or Space) turns the study card over like a paper card. The front, with only the
expression and its player, folds away around the vertical axis in 190 ms; the answer face (meaning, example,
Translate and Review) then unfolds in 190 ms. Only `transform` moves: a still copy of the front is laid over the
card for the first half and removed after it, so the answer face renders at once and the study state never
waits for the animation. A swipe, key or Review action that arrives during the turn lands it at once and goes
ahead. With Reduce Motion the front fades out in 160 ms instead.

**Amends.** [0003](0003-mockups-are-the-visual-authority.md): mockups 03 and 05 still decide both faces; only the
change between them is new.

**Why.** The owner asked for the answer to appear with a flip. Two layouts were offered: the meaning on the front
with a flip to the examples, or the front kept to the expression with a flip to meaning and example. The owner
chose the second, so the card still tests recall of the meaning.

**Measured.** `tests/browser/study.spec.ts` checks that the card turns, that no copy is left behind and that a
rating key pressed mid-turn still rates, in Chrome and Safari. Feel and frame pacing on a real iPhone are not yet
verified.
